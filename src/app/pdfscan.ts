/**
 * Fast path for scanned books. Most bought books are PDFs where every page is
 * one big JPEG photo of the paper. pdf.js decodes those JPEGs in JavaScript,
 * which takes seconds per page on a tablet. Here the PDF's own index is read
 * (a few small slices of the file), each page's JPEG is located, and the
 * browser's built-in decoder opens it straight from the file, many times faster.
 *
 * Anything unusual (rotated pages, text, several images, CMYK, masks…) is left
 * to pdf.js: `scanIndex` returns null for the whole file, or null per page.
 */
import { unzlibSync } from 'fflate';

type Val = number | string | boolean | null | Ref | Str | Val[] | Dict;
interface Ref { r: number; g: number }
interface Str { s: string }
type Dict = Map<string, Val>;
const isRef = (v: unknown): v is Ref => typeof v === 'object' && v !== null && 'r' in v;
const isDict = (v: unknown): v is Dict => v instanceof Map;

/** Where a page's picture is in the file and where it is drawn on the page. */
export interface ScanPage {
  start: number; end: number;
  /** page box (points) */
  w: number; h: number;
  /** picture rectangle on the page, from the top-left (points) */
  x: number; y: number; iw: number; ih: number;
  /** the page also draws something else (like a stamped name), which only pdf.js can draw */
  extras: boolean;
}

const WS = new Set([0, 9, 10, 12, 13, 32]);
const DELIM = new Set([40, 41, 60, 62, 91, 93, 123, 125, 47, 37]);

class Lexer {
  constructor(public b: Uint8Array, public p = 0) {}
  ws() {
    const b = this.b;
    for (;;) {
      while (this.p < b.length && WS.has(b[this.p])) this.p++;
      if (b[this.p] === 37) { while (this.p < b.length && b[this.p] !== 10 && b[this.p] !== 13) this.p++; continue; }
      return;
    }
  }
  word(): string {
    this.ws();
    const s = this.p;
    while (this.p < this.b.length && !WS.has(this.b[this.p]) && !DELIM.has(this.b[this.p])) this.p++;
    return String.fromCharCode(...this.b.subarray(s, this.p));
  }
  value(): Val {
    this.ws();
    const b = this.b, c = b[this.p];
    if (this.p >= b.length) throw new Error('eof');
    if (c === 60 && b[this.p + 1] === 60) {
      this.p += 2;
      const d: Dict = new Map();
      for (;;) {
        this.ws();
        if (b[this.p] === 62 && b[this.p + 1] === 62) { this.p += 2; return d; }
        const k = this.value();
        if (typeof k !== 'string' || !k.startsWith('/')) throw new Error('key');
        d.set(k.slice(1), this.value());
      }
    }
    if (c === 91) {
      this.p++;
      const a: Val[] = [];
      for (;;) { this.ws(); if (b[this.p] === 93) { this.p++; return a; } a.push(this.value()); }
    }
    if (c === 47) { this.p++; return '/' + this.word(); }
    if (c === 40) {
      let depth = 1, s = '';
      this.p++;
      while (this.p < b.length && depth) {
        const ch = b[this.p++];
        if (ch === 92) { s += String.fromCharCode(b[this.p++]); continue; }
        if (ch === 40) depth++;
        if (ch === 41 && !--depth) break;
        s += String.fromCharCode(ch);
      }
      return { s };
    }
    if (c === 60) { const e = b.indexOf(62, this.p); const s = String.fromCharCode(...b.subarray(this.p + 1, e)); this.p = e + 1; return { s }; }
    const w = this.word();
    if (!w) throw new Error('token');
    if (/^[+-]?(\d+\.?\d*|\.\d+)$/.test(w)) {
      // "12 0 R" is a reference
      if (/^\d+$/.test(w)) {
        const save = this.p;
        const g = this.word();
        if (/^\d+$/.test(g) && this.word() === 'R') return { r: +w, g: +g };
        this.p = save;
      }
      return +w;
    }
    if (w === 'true') return true;
    if (w === 'false') return false;
    if (w === 'null') return null;
    return w; // an operator or keyword
  }
}

type Loc = { off: number } | { stm: number; idx: number };

class Pdf {
  xref = new Map<number, Loc>();
  cache = new Map<number, { v: Val; stream?: number }>();
  objStm = new Map<number, Map<number, Val>>();
  constructor(public file: Blob) {}

  async bytes(a: number, b: number): Promise<Uint8Array> { return new Uint8Array(await this.file.slice(a, b).arrayBuffer()); }

  async readXref(off: number, seen = new Set<number>()): Promise<Dict> {
    if (seen.has(off) || seen.size > 50) throw new Error('xref loop');
    seen.add(off);
    let buf = await this.bytes(off, off + 65536);
    const head = String.fromCharCode(...buf.subarray(0, 4));
    let trailer: Dict;
    if (head === 'xref') {
      // a classic table: sections of "first count", then 20-byte rows
      let lx = new Lexer(buf, 4);
      for (;;) {
        const save = lx.p;
        const w = lx.word();
        if (w === 'trailer') break;
        const first = +w, count = +lx.word();
        if (!Number.isFinite(first) || !Number.isFinite(count)) { lx.p = save; throw new Error('xref'); }
        lx.ws();
        const need = lx.p + count * 20 + 4096;
        if (need > buf.length) { buf = await this.bytes(off, off + need); lx = new Lexer(buf, lx.p); }
        for (let i = 0; i < count; i++) {
          const row = String.fromCharCode(...buf.subarray(lx.p, lx.p + 20));
          lx.p += 20;
          const m = /^(\d{10}) (\d{5}) ([nf])/.exec(row);
          if (!m) throw new Error('xref row');
          if (m[3] === 'n' && !this.xref.has(first + i)) this.xref.set(first + i, { off: +m[1] });
        }
      }
      const t = lx.value();
      if (!isDict(t)) throw new Error('trailer');
      trailer = t;
      const hybrid = t.get('XRefStm');
      if (typeof hybrid === 'number') await this.readXref(hybrid, seen);
    } else {
      // a cross-reference stream
      const { v, data } = await this.objectAt(off);
      if (!isDict(v) || v.get('Type') !== '/XRef' || !data) throw new Error('xref stream');
      trailer = v;
      const raw = await this.decode(v, data);
      const W = (v.get('W') as number[]).map(Number);
      const size = v.get('Size') as number;
      const index = (v.get('Index') as number[] | undefined) ?? [0, size];
      const row = W[0] + W[1] + W[2];
      let p = 0;
      const field = (n: number, dflt: number) => { if (!n) return dflt; let x = 0; for (let i = 0; i < n; i++) x = x * 256 + raw[p++]; return x; };
      for (let s = 0; s < index.length; s += 2) {
        for (let i = 0; i < index[s + 1]; i++) {
          if (p + row > raw.length) break;
          const type = field(W[0], 1), a = field(W[1], 0), b = field(W[2], 0);
          const num = index[s] + i;
          if (this.xref.has(num)) continue;
          if (type === 1) this.xref.set(num, { off: a });
          else if (type === 2) this.xref.set(num, { stm: a, idx: b });
        }
      }
    }
    const prev = trailer.get('Prev');
    if (typeof prev === 'number') await this.readXref(prev, seen);
    return trailer;
  }

  /** "n g obj <value> [stream]" at a file offset. `data` is where the stream bytes start. */
  async objectAt(off: number): Promise<{ v: Val; data?: number }> {
    for (let len = 8192; len <= 1 << 22; len *= 8) {
      const buf = await this.bytes(off, off + len);
      try {
        const lx = new Lexer(buf);
        lx.word(); lx.word();
        if (lx.word() !== 'obj') throw new Error('obj');
        const v = lx.value();
        const save = lx.p;
        if (lx.word() === 'stream') {
          if (buf[lx.p] === 13) lx.p++;
          if (buf[lx.p] === 10) lx.p++;
          return { v, data: off + lx.p };
        }
        lx.p = save;
        return { v };
      } catch (e) {
        if (len * 8 > 1 << 22 || (e as Error).message !== 'eof') throw e;
      }
    }
    throw new Error('object too big');
  }

  async get(v: Val | undefined): Promise<Val | undefined> {
    if (!isRef(v)) return v;
    return (await this.obj(v.r)).v;
  }

  async obj(num: number): Promise<{ v: Val; stream?: number }> {
    const hit = this.cache.get(num);
    if (hit) return hit;
    const loc = this.xref.get(num);
    if (!loc) throw new Error('missing object ' + num);
    let out: { v: Val; stream?: number };
    if ('off' in loc) { const o = await this.objectAt(loc.off); out = { v: o.v, stream: o.data }; }
    else {
      let objs = this.objStm.get(loc.stm);
      if (!objs) {
        const s = await this.obj(loc.stm);
        if (!isDict(s.v) || s.stream === undefined) throw new Error('objstm');
        const raw = await this.decode(s.v, s.stream);
        const n = s.v.get('N') as number, first = s.v.get('First') as number;
        const lx = new Lexer(raw);
        const pairs: [number, number][] = [];
        for (let i = 0; i < n; i++) pairs.push([+lx.word(), +lx.word()]);
        objs = new Map();
        for (const [k, o] of pairs) { lx.p = first + o; objs.set(k, lx.value()); }
        this.objStm.set(loc.stm, objs);
      }
      if (!objs.has(num)) throw new Error('missing object ' + num);
      out = { v: objs.get(num)! };
    }
    this.cache.set(num, out);
    return out;
  }

  /** Stream bytes with Flate (and PNG predictors) undone. */
  async decode(d: Dict, start: number): Promise<Uint8Array> {
    const len = await this.get(d.get('Length'));
    if (typeof len !== 'number') throw new Error('length');
    let data = await this.bytes(start, start + len);
    const f = await this.get(d.get('Filter'));
    const filters = (Array.isArray(f) ? f : f ? [f] : []) as Val[];
    if (filters.length > 1 || (filters.length && filters[0] !== '/FlateDecode')) throw new Error('filter');
    if (!filters.length) return data;
    data = unzlibSync(data);
    let parms = await this.get(d.get('DecodeParms'));
    if (Array.isArray(parms)) parms = parms[0];
    const pred = isDict(parms) ? (parms.get('Predictor') as number) ?? 1 : 1;
    if (pred < 10) { if (pred > 1) throw new Error('predictor'); return data; }
    const cols = (isDict(parms) && (parms.get('Columns') as number)) || 1;
    const colors = (isDict(parms) && (parms.get('Colors') as number)) || 1;
    const bpp = Math.max(1, colors), rowLen = cols * colors;
    const rows = Math.floor(data.length / (rowLen + 1));
    const out = new Uint8Array(rows * rowLen);
    for (let y = 0; y < rows; y++) {
      const ft = data[y * (rowLen + 1)], src = y * (rowLen + 1) + 1, o = y * rowLen;
      for (let x = 0; x < rowLen; x++) {
        const a = x >= bpp ? out[o + x - bpp] : 0, b = y ? out[o - rowLen + x] : 0, c = y && x >= bpp ? out[o - rowLen + x - bpp] : 0;
        const r = data[src + x];
        let v = r;
        if (ft === 1) v = r + a; else if (ft === 2) v = r + b; else if (ft === 3) v = r + ((a + b) >> 1);
        else if (ft === 4) { const p = a + b - c, pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c); v = r + (pa <= pb && pa <= pc ? a : pb <= pc ? b : c); }
        out[o + x] = v & 255;
      }
    }
    return out;
  }
}

const num = (v: Val | undefined) => (typeof v === 'number' ? v : NaN);

/** One page → where its JPEG is, or null when pdf.js should draw it. */
async function scanPage(pdf: Pdf, page: Dict, inh: Map<string, Val>): Promise<ScanPage | null> {
  const box = (await pdf.get(page.get('CropBox') ?? inh.get('CropBox') ?? page.get('MediaBox') ?? inh.get('MediaBox'))) as Val[] | undefined;
  const rot = num(await pdf.get(page.get('Rotate') ?? inh.get('Rotate') ?? 0));
  if (!Array.isArray(box) || box.length !== 4 || (rot || 0) % 360 !== 0) return null;
  const bb = await Promise.all(box.map((v) => pdf.get(v))) as number[];
  const [x0, y0, x1, y1] = [Math.min(bb[0], bb[2]), Math.min(bb[1], bb[3]), Math.max(bb[0], bb[2]), Math.max(bb[1], bb[3])];
  const res = await pdf.get(page.get('Resources') ?? inh.get('Resources'));
  if (!isDict(res)) return null;
  for (const k of ['Shading', 'Pattern']) {
    const v = await pdf.get(res.get(k));
    if (isDict(v) && v.size) return null;
  }
  // the page's drawing instructions must be just "place one picture"
  const cs = await pdf.get(page.get('Contents'));
  const parts = (Array.isArray(cs) ? cs : [page.get('Contents')]) as Val[];
  const chunks: Uint8Array[] = [];
  for (const ref of parts) {
    if (!isRef(ref)) return null;
    const o = await pdf.obj(ref.r);
    if (!isDict(o.v) || o.stream === undefined) return null;
    chunks.push(await pdf.decode(o.v, o.stream));
  }
  const all = new Uint8Array(chunks.reduce((n, c) => n + c.length + 1, 0));
  let at = 0; for (const c of chunks) { all.set(c, at); at += c.length + 1; all[at - 1] = 10; }
  const lx = new Lexer(all);
  const stack: (number | string)[] = [];
  let ctm = [1, 0, 0, 1, 0, 0];
  const saved: number[][] = [];
  let drawn: { name: string; m: number[] } | null = null;
  let extras = false;
  while (true) {
    lx.ws();
    if (lx.p >= all.length) break;
    const t = lx.value();
    if (typeof t === 'number') { stack.push(t); continue; }
    if (typeof t === 'string' && t.startsWith('/')) { stack.push(t); continue; }
    if (t === 'q') saved.push(ctm);
    else if (t === 'Q') ctm = saved.pop() ?? [1, 0, 0, 1, 0, 0];
    else if (t === 'cm') {
      const m6 = stack.slice(-6);
      if (m6.length < 6 || m6.some((x) => typeof x !== 'number')) return null;
      const [a, b, c, d, e, f] = m6 as number[];
      const [A, B, C, D, E, F] = ctm;
      ctm = [a * A + b * C, a * B + b * D, c * A + d * C, c * B + d * D, e * A + f * C + E, e * B + f * D + F];
    } else if (t === 'Do') {
      if (drawn) return null;
      const name = stack[stack.length - 1];
      if (typeof name !== 'string') return null;
      drawn = { name: name.slice(1), m: ctm };
    } else if (t === 'BT') {
      // text on top of the picture: fine for a thumbnail, pdf.js draws the full page
      extras = true;
      let w: Val;
      do { lx.ws(); if (lx.p >= all.length) return null; w = lx.value(); } while (w !== 'ET');
    } else if (['rg', 'RG', 'g', 'G', 'k', 'K', 'cs', 'CS', 'sc', 'SC', 'scn', 'SCN'].includes(t as string)) { /* colour for later text */ }
    else if (t === 'gs' || t === 'w' || t === 'J' || t === 'j' || t === 'M' || t === 'i' || t === 'ri') { /* state only, harmless */ }
    else return null;
    stack.length = 0;
  }
  if (!drawn) return null;
  const [a, b, c, d, e, f] = drawn.m;
  if (Math.abs(b) > 1e-6 || Math.abs(c) > 1e-6 || a <= 0 || d <= 0) return null;
  const xo = await pdf.get(res.get('XObject'));
  if (!isDict(xo)) return null;
  const ref = xo.get(drawn.name);
  if (!isRef(ref)) return null;
  const im = await pdf.obj(ref.r);
  if (!isDict(im.v) || im.stream === undefined) return null;
  const I = im.v;
  if (I.get('Subtype') !== '/Image') return null;
  const filt = await pdf.get(I.get('Filter'));
  const fl = Array.isArray(filt) ? filt : [filt];
  if (fl.length !== 1 || fl[0] !== '/DCTDecode') return null;
  if (I.has('SMask') || I.has('Mask') || I.has('Decode') || I.get('ImageMask') === true) return null;
  if (num(await pdf.get(I.get('BitsPerComponent') ?? 8)) !== 8) return null;
  let space = await pdf.get(I.get('ColorSpace'));
  if (Array.isArray(space) && space[0] === '/ICCBased') {
    const icc = await pdf.get(space[1]);
    const n = isDict(icc) ? num(await pdf.get(icc.get('N'))) : NaN;
    space = n === 3 ? '/DeviceRGB' : n === 1 ? '/DeviceGray' : '/other';
  }
  if (space !== '/DeviceRGB' && space !== '/DeviceGray') return null;
  const len = await pdf.get(I.get('Length'));
  if (typeof len !== 'number') return null;
  // a JPEG with a rotation tag would be turned by the browser but not by a PDF reader
  const head = await pdf.bytes(im.stream, im.stream + Math.min(len, 65536));
  if (head[0] !== 0xff || head[1] !== 0xd8 || exifRotated(head)) return null;
  return { start: im.stream, end: im.stream + len, w: x1 - x0, h: y1 - y0, x: e - x0, y: y1 - (f + d), iw: a, ih: d, extras };
}

/** True when a JPEG's EXIF orientation is anything but upright. */
function exifRotated(b: Uint8Array): boolean {
  let p = 2;
  while (p + 4 < b.length && b[p] === 0xff) {
    const m = b[p + 1], len = (b[p + 2] << 8) | b[p + 3];
    if (m === 0xda) return false;
    if (m === 0xe1 && String.fromCharCode(...b.subarray(p + 4, p + 8)) === 'Exif') {
      const t = p + 10, le = b[t] === 0x49;
      const u16 = (o: number) => (le ? b[t + o] | (b[t + o + 1] << 8) : (b[t + o] << 8) | b[t + o + 1]);
      const u32 = (o: number) => (le ? (u16(o) | (u16(o + 2) << 16)) : ((u16(o) << 16) | u16(o + 2))) >>> 0;
      const ifd = u32(4), n = u16(ifd);
      for (let i = 0; i < n; i++) { const e = ifd + 2 + i * 12; if (u16(e) === 0x112) return u16(e + 8) > 1; }
      return false;
    }
    p += 2 + len;
  }
  return false;
}

/** Read a PDF's index and find the picture of every page. Null when the file is not a simple scan. */
export async function scanIndex(file: Blob, numPages: number): Promise<(ScanPage | null)[] | null> {
  try {
    const pdf = new Pdf(file);
    const tail = await pdf.bytes(Math.max(0, file.size - 2048), file.size);
    const txt = String.fromCharCode(...tail);
    const m = /startxref\s+(\d+)/g; let off = -1, r: RegExpExecArray | null;
    while ((r = m.exec(txt))) off = +r[1];
    if (off < 0) return null;
    const trailer = await pdf.readXref(off);
    if (trailer.has('Encrypt')) return null;
    const root = await pdf.get(trailer.get('Root'));
    if (!isDict(root)) return null;
    const out: (ScanPage | null)[] = [];
    const walk = async (node: Val | undefined, inh: Map<string, Val>, depth: number): Promise<void> => {
      const n = await pdf.get(node);
      if (!isDict(n) || depth > 32) throw new Error('page tree');
      const next = new Map(inh);
      for (const k of ['Resources', 'MediaBox', 'CropBox', 'Rotate']) if (n.has(k)) next.set(k, n.get(k)!);
      if (n.get('Type') === '/Pages' || n.has('Kids')) {
        const kids = await pdf.get(n.get('Kids'));
        if (!Array.isArray(kids)) throw new Error('kids');
        for (const k of kids) await walk(k, next, depth + 1);
      } else {
        let p: ScanPage | null = null;
        try { p = await scanPage(pdf, n, inh); } catch { p = null; }
        out.push(p);
      }
    };
    await walk(root.get('Pages'), new Map(), 0);
    if (out.length !== numPages) return null;
    return out.some(Boolean) ? out : null;
  } catch (e) {
    console.warn('pdf fast path off:', e);
    return null;
  }
}

/**
 * Decode one scanned page with the browser's own JPEG decoder and draw it at `scale`
 * pixels per point. The picture is shrunk the way pdf.js shrinks it (halving steps,
 * then one smooth draw), so pages look exactly as they did before.
 */
export async function drawScan(file: Blob, p: ScanPage, ctx: CanvasRenderingContext2D, scale: number): Promise<void> {
  const blob = file.slice(p.start, p.end, 'image/jpeg');
  const bmp = await createImageBitmap(blob);
  try {
    let img: CanvasImageSource = bmp, pw = bmp.width, ph = bmp.height;
    let ws = Math.max(pw / (p.iw * scale), 1), hs = Math.max(ph / (p.ih * scale), 1);
    const tmp: HTMLCanvasElement[] = [document.createElement('canvas'), document.createElement('canvas')];
    let k = 0;
    while ((ws > 2 && pw > 1) || (hs > 2 && ph > 1)) {
      let nw = pw, nh = ph;
      if (ws > 2 && pw > 1) { nw = pw >= 16384 ? Math.floor(pw / 2) - 1 || 1 : Math.ceil(pw / 2); ws /= pw / nw; }
      if (hs > 2 && ph > 1) { nh = ph >= 16384 ? Math.floor(ph / 2) - 1 || 1 : Math.ceil(ph) / 2; hs /= ph / nh; }
      const t = tmp[k]; k ^= 1;
      t.width = nw; t.height = nh;
      t.getContext('2d')!.drawImage(img, 0, 0, pw, ph, 0, 0, nw, nh);
      img = t; pw = nw; ph = nh;
    }
    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(img, 0, 0, pw, ph, p.x * scale, p.y * scale, p.iw * scale, p.ih * scale);
    for (const t of tmp) t.width = t.height = 0;
  } finally { bmp.close(); }
}
