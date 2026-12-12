/**
 * Music, sounds and animations made by OpenAI, through her own server.
 *
 * OpenAI does not send audio or video here. It writes a small recipe as JSON
 * (notes and instruments, a sound's layers, shapes and their movements), and
 * the app plays it: music and sounds are rendered to WAV with the browser's
 * own synthesizer, animations are built as SVG and moved with the Web
 * Animations API. No code written by the model is ever run: every field is
 * checked against a fixed list and clamped to a safe range.
 */
import { serverJson, serverReady } from './aiserver';
import { prefs, store } from './store';

// ───────── checking helpers ─────────
const num = (v: unknown, lo: number, hi: number, d: number) => { const n = Number(v); return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : d; };
const pick = <T extends string>(v: unknown, list: readonly T[], d: T): T => (list.includes(v as T) ? (v as T) : d);
const arr = (v: unknown, max: number): unknown[] => (Array.isArray(v) ? v.slice(0, max) : []);
const COLOR = /^#[0-9a-f]{3,8}$/i;
const color = (v: unknown, d: string) => (typeof v === 'string' && COLOR.test(v) ? v : d);
const str = (v: unknown, max: number, d = '') => (typeof v === 'string' ? v.slice(0, max) : d);

// ───────── audio rendering ─────────
const WAVES = ['sine', 'triangle', 'square', 'sawtooth', 'noise'] as const;
type Wave = (typeof WAVES)[number];
const RATE = 32000;

interface Voice { wave: Wave; a: number; d: number; s: number; r: number; gain: number; cutoff: number; vibrato: number; detune: number }
function voice(v: Record<string, unknown>): Voice {
  return {
    wave: pick(v.wave, WAVES, 'sine'), a: num(v.attack, 0.001, 2, 0.01), d: num(v.decay, 0.01, 4, 0.3),
    s: num(v.sustain, 0, 1, 0.5), r: num(v.release, 0.01, 6, 0.4), gain: num(v.gain, 0, 1, 0.3),
    cutoff: num(v.filter, 80, 18000, 12000), vibrato: num(v.vibrato, 0, 1, 0), detune: num(v.detune, 0, 50, 0),
  };
}
const midiHz = (m: number) => 440 * 2 ** ((m - 69) / 12);

let noiseBuf: AudioBuffer | null = null;
function noise(c: BaseAudioContext): AudioBuffer {
  if (noiseBuf && noiseBuf.sampleRate === c.sampleRate) return noiseBuf;
  const b = c.createBuffer(1, c.sampleRate * 2, c.sampleRate);
  const d = b.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  return (noiseBuf = b);
}

/** One note through an envelope and a low-pass filter. */
function note(c: OfflineAudioContext, out: AudioNode, v: Voice, t: number, len: number, hz: number, vel: number, hzEnd?: number): void {
  const g = c.createGain();
  const peak = v.gain * vel;
  g.gain.setValueAtTime(0, t);
  g.gain.linearRampToValueAtTime(peak, t + v.a);
  g.gain.linearRampToValueAtTime(peak * v.s + 0.00001, t + v.a + v.d);
  g.gain.setValueAtTime(peak * v.s + 0.00001, t + Math.max(len, v.a + v.d));
  g.gain.exponentialRampToValueAtTime(0.00001, t + Math.max(len, v.a + v.d) + v.r);
  const f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = v.cutoff;
  g.connect(f).connect(out);
  const end = t + Math.max(len, v.a + v.d) + v.r + 0.05;
  const srcs: AudioScheduledSourceNode[] = [];
  if (v.wave === 'noise') {
    const n = c.createBufferSource(); n.buffer = noise(c); n.loop = true; n.connect(g); srcs.push(n);
    f.frequency.setValueAtTime(Math.min(18000, hz * 4), t);
    if (hzEnd) f.frequency.exponentialRampToValueAtTime(Math.min(18000, Math.max(80, hzEnd * 4)), t + len);
  } else {
    for (const det of v.detune ? [-v.detune, v.detune] : [0]) {
      const o = c.createOscillator(); o.type = v.wave; o.frequency.setValueAtTime(hz, t); o.detune.value = det;
      if (hzEnd) o.frequency.exponentialRampToValueAtTime(Math.max(20, hzEnd), t + len);
      if (v.vibrato) { const l = c.createOscillator(); l.frequency.value = 5.5; const lg = c.createGain(); lg.gain.value = hz * 0.006 * v.vibrato; l.connect(lg).connect(o.frequency); l.start(t); l.stop(end); }
      o.connect(g); srcs.push(o);
    }
  }
  for (const s of srcs) { s.start(t); s.stop(end); }
}

/** A soft room, so synthesized notes do not sound dry. */
function room(c: OfflineAudioContext, wet: number): AudioNode {
  const dry = c.createGain(); dry.connect(c.destination);
  if (wet <= 0) return dry;
  const len = Math.round(c.sampleRate * 2.2);
  const ir = c.createBuffer(2, len, c.sampleRate);
  for (let ch = 0; ch < 2; ch++) { const d = ir.getChannelData(ch); for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len) ** 3; }
  const conv = c.createConvolver(); conv.buffer = ir;
  const wg = c.createGain(); wg.gain.value = wet;
  dry.connect(conv).connect(wg).connect(c.destination);
  return dry;
}

function wav(buf: AudioBuffer): Blob {
  const chs = buf.numberOfChannels, n = buf.length;
  const data = new DataView(new ArrayBuffer(44 + n * chs * 2));
  const w = (o: number, s: string) => { for (let i = 0; i < s.length; i++) data.setUint8(o + i, s.charCodeAt(i)); };
  w(0, 'RIFF'); data.setUint32(4, 36 + n * chs * 2, true); w(8, 'WAVE'); w(12, 'fmt ');
  data.setUint32(16, 16, true); data.setUint16(20, 1, true); data.setUint16(22, chs, true); data.setUint32(24, buf.sampleRate, true);
  data.setUint32(28, buf.sampleRate * chs * 2, true); data.setUint16(32, chs * 2, true); data.setUint16(34, 16, true);
  w(36, 'data'); data.setUint32(40, n * chs * 2, true);
  let peak = 0.0001; for (let c = 0; c < chs; c++) for (const x of buf.getChannelData(c)) peak = Math.max(peak, Math.abs(x));
  const k = Math.min(1, 0.9 / peak);
  const cd = Array.from({ length: chs }, (_, c) => buf.getChannelData(c));
  let o = 44;
  for (let i = 0; i < n; i++) for (let c = 0; c < chs; c++) { data.setInt16(o, Math.max(-1, Math.min(1, cd[c][i] * k)) * 32767, true); o += 2; }
  return new Blob([data], { type: 'audio/wav' });
}

// ───────── music ─────────
const MOODS: Record<string, string> = {
  focus: 'calm ambient music for concentration: slow, soft pads and gentle piano-like notes, no drums',
  fairy: 'a magical orchestral fairy-tale piece, like a classic animated film: strings, harp arpeggios, celesta, a warm memorable melody',
  playful: 'light, playful and cheerful music for coloring: plucky melody, bouncy bass, light percussion made from short noise hits',
};

const MUSIC_PROMPT = (mood: string, idea: string) => `You are a composer. Write an original instrumental piece: ${mood}.${idea ? ` Inspiration: ${idea}.` : ''}
Answer with one JSON object only, in this exact shape:
{"title": short English title, "bpm": 50-150, "reverb": 0-0.6,
 "instruments": {"<name>": {"wave": "sine"|"triangle"|"square"|"sawtooth"|"noise", "attack": s, "decay": s, "sustain": 0-1, "release": s, "gain": 0-1, "filter": low-pass Hz, "vibrato": 0-1, "detune": cents 0-20}},
 "sections": {"A": {"beats": 16|32, "notes": [[instrument name, start beat, MIDI note 24-100, length in beats, velocity 0-1], ...]}, "B": {...}},
 "form": ["A","A","B","A", ...]}
Use 3 to 5 instruments, 2 or 3 sections with a clear melody, harmony and bass, and a form of 60 to 120 seconds. Keep each section under 160 notes.`;

/** Turn a checked recipe into a WAV file. */
export async function renderMusic(spec: Record<string, unknown>): Promise<{ title: string; blob: Blob }> {
  const bpm = num(spec.bpm, 50, 160, 90), beat = 60 / bpm;
  const inst = new Map<string, Voice>();
  for (const [k, v] of Object.entries((spec.instruments ?? {}) as Record<string, unknown>).slice(0, 8)) if (v && typeof v === 'object') inst.set(k, voice(v as Record<string, unknown>));
  const sections = new Map<string, { beats: number; notes: [string, number, number, number, number][] }>();
  for (const [k, v] of Object.entries((spec.sections ?? {}) as Record<string, unknown>).slice(0, 6)) {
    const s = (v ?? {}) as Record<string, unknown>;
    const beats = num(s.beats, 1, 64, 16);
    const notes = arr(s.notes, 400).filter(Array.isArray).map((n) => n as unknown[])
      .filter((n) => inst.has(String(n[0])))
      .map((n) => [String(n[0]), num(n[1], 0, beats, 0), Math.round(num(n[2], 24, 108, 60)), num(n[3], 0.05, 16, 1), num(n[4], 0, 1, 0.7)] as [string, number, number, number, number]);
    sections.set(k, { beats, notes });
  }
  let form = arr(spec.form, 40).map(String).filter((k) => sections.has(k));
  if (!form.length) form = [...sections.keys()];
  if (!form.length || !inst.size) throw new Error('המוזיקה שהתקבלה ריקה. ננסה שוב?');
  // never longer than about two and a half minutes
  let total = 0; const plan: [string, number][] = [];
  for (const k of form) { const len = sections.get(k)!.beats * beat; if (total + len > 150) break; plan.push([k, total]); total += len; }
  const c = new OfflineAudioContext(1, Math.ceil((total + 4) * RATE), RATE); // mono: half the size on the device
  const out = room(c, num(spec.reverb, 0, 0.8, 0.3));
  for (const [k, at] of plan) for (const [i, st, m, len, vel] of sections.get(k)!.notes) note(c, out, inst.get(i)!, at + st * beat, len * beat, midiHz(m), vel);
  return { title: str(spec.title, 60, 'OpenAI'), blob: wav(await c.startRendering()) };
}

/** Compose new pieces for a music channel; they play after its 10 built-in pieces. */
export async function composeMusic(channel: 'focus' | 'fairy' | 'playful', count: number, idea = '', onStep?: (i: number) => void, signal?: AbortSignal): Promise<number> {
  const { addAiTracks } = await import('../ui/music');
  let made = 0;
  for (let i = 0; i < count; i++) {
    if (signal?.aborted) break;
    onStep?.(i);
    const spec = await serverJson<Record<string, unknown>>(MUSIC_PROMPT(MOODS[channel], idea), signal);
    const { title, blob } = await renderMusic(spec);
    await addAiTracks(channel, [new File([blob], `✨ ${title}.wav`, { type: 'audio/wav' })]);
    made++;
  }
  return made;
}

// ───────── sound effects ─────────
export type SoundKind = 'flip' | 'sparkle' | 'finish';
const SOUND_IDEAS: Record<SoundKind, string> = {
  flip: 'a soft, realistic page of a paper book being turned (filtered noise swoosh, about 0.5 seconds)',
  sparkle: 'a magical sparkle chime, like fairy dust (about 1.5 seconds)',
  finish: 'a short joyful fanfare for finishing a coloring page (about 2.5 seconds)',
};
const SOUND_PROMPT = (what: string) => `You are a sound designer working with a simple synthesizer. Design ${what}.
Answer with one JSON object only, in this exact shape:
{"reverb": 0-0.6, "layers": [{"wave": "sine"|"triangle"|"square"|"sawtooth"|"noise", "start": seconds, "length": seconds, "freq": Hz, "freqEnd": Hz or null, "gain": 0-1, "attack": s, "decay": s, "sustain": 0-1, "release": s, "filter": low-pass Hz}]}
Use 1 to 24 layers. Total length at most 4 seconds.`;

export async function renderSound(spec: Record<string, unknown>): Promise<Blob> {
  const layers = arr(spec.layers, 32).filter((l) => l && typeof l === 'object') as Record<string, unknown>[];
  if (!layers.length) throw new Error('הצליל שהתקבל ריק. ננסה שוב?');
  const c = new OfflineAudioContext(2, RATE * 6, RATE);
  const out = room(c, num(spec.reverb, 0, 0.8, 0.2));
  for (const l of layers) {
    const v = voice(l);
    const fe = l.freqEnd == null ? undefined : num(l.freqEnd, 20, 16000, 440);
    note(c, out, v, num(l.start, 0, 4, 0), num(l.length, 0.02, 4, 0.3), num(l.freq, 20, 16000, 440), 1, fe);
  }
  return wav(trimEnd(await c.startRendering()));
}
function trimEnd(b: AudioBuffer): AudioBuffer {
  const d = b.getChannelData(0); let z = d.length - 1;
  while (z > 0 && Math.abs(d[z]) < 0.0005) z--;
  const n = Math.min(d.length, z + Math.round(RATE * 0.1));
  const o = new AudioBuffer({ numberOfChannels: b.numberOfChannels, length: Math.max(1, n), sampleRate: b.sampleRate });
  for (let ch = 0; ch < b.numberOfChannels; ch++) o.copyToChannel(b.getChannelData(ch).slice(0, n), ch);
  return o;
}

/** A new sound from OpenAI, kept on the device and chosen at once. */
export async function designSound(kind: SoundKind, idea = '', signal?: AbortSignal, choose = true): Promise<void> {
  const spec = await serverJson<Record<string, unknown>>(SOUND_PROMPT(idea ? `${SOUND_IDEAS[kind]}. Character: ${idea}` : SOUND_IDEAS[kind]), signal);
  const blob = await renderSound(spec);
  if (kind === 'flip') { if (!choose) return; const { setOwnFlip } = await import('../ui/sound'); await setOwnFlip(blob); return; }
  await store.setKv('ai-sound-' + kind, blob);
  (await import('../ui/sound')).forgetSound('ai-sound-' + kind);
  if (kind === 'sparkle' && choose) prefs.set('sparkleSound', 'ai');
  prefs.set('aiSound.' + kind, true);
}
export async function aiSound(kind: SoundKind): Promise<Blob | undefined> { return store.kv<Blob>('ai-sound-' + kind); }

// ───────── animations ─────────
const SHAPES = ['circle', 'ellipse', 'rect', 'star', 'heart', 'path'] as const;
const EASE = ['linear', 'ease', 'ease-in', 'ease-out', 'ease-in-out'] as const;
const PATH = /^[MmLlHhVvCcSsQqTtAaZz0-9.,\s-]{1,2000}$/;
const ANIM_PROMPT = (what: string) => `You are a motion designer. Design a short looping animation: ${what}.
It may play over a finished coloring page, on a 400x400 canvas with a transparent background. Magical, warm, gold and jewel colours.
Answer with one JSON object only, in this exact shape:
{"duration": seconds 1-8, "shapes": [{"type": "circle"|"ellipse"|"rect"|"star"|"heart"|"path", "x": 0-400, "y": 0-400, "size": 2-200,
  "d": SVG path data (only for "path", drawn around 0,0), "fill": "#rrggbb", "stroke": "#rrggbb" or null, "strokeWidth": 0-10,
  "delay": seconds, "easing": "linear"|"ease"|"ease-in"|"ease-out"|"ease-in-out",
  "keyframes": [{"offset": 0-1, "dx": px, "dy": px, "scale": 0-4, "rotate": degrees, "opacity": 0-1}]}]}
Use 8 to 40 shapes with 2 to 5 keyframes each.`;

export interface AnimSpec { duration: number; shapes: Record<string, unknown>[] }

const starPath = (r: number) => { let d = ''; for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + i * Math.PI / 5, rr = i % 2 ? r * 0.45 : r; d += `${i ? 'L' : 'M'}${(Math.cos(a) * rr).toFixed(1)},${(Math.sin(a) * rr).toFixed(1)}`; } return d + 'Z'; };
const heartPath = (r: number) => { const k = r / 10; return `M0,${3 * k}C${-10 * k},${-4 * k} ${-4 * k},${-11 * k} 0,${-5 * k}C${4 * k},${-11 * k} ${10 * k},${-4 * k} 0,${3 * k}Z`; };

/** Build the animation as SVG (no HTML from the model) and start it. Returns a stop function. */
export function playAnimation(spec: AnimSpec, host: HTMLElement): () => void {
  const NS = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('viewBox', '0 0 400 400'); svg.setAttribute('class', 'ai-anim'); svg.setAttribute('aria-hidden', 'true');
  const dur = num(spec.duration, 1, 8, 3) * 1000;
  const anims: Animation[] = [];
  for (const s of arr(spec.shapes, 60) as Record<string, unknown>[]) {
    if (!s || typeof s !== 'object') continue;
    const type = pick(s.type, SHAPES, 'circle'), size = num(s.size, 2, 200, 12);
    const g = document.createElementNS(NS, 'g');
    g.setAttribute('transform', `translate(${num(s.x, 0, 400, 200)} ${num(s.y, 0, 400, 200)})`);
    let el: SVGElement;
    if (type === 'circle') { el = document.createElementNS(NS, 'circle'); el.setAttribute('r', String(size / 2)); }
    else if (type === 'ellipse') { el = document.createElementNS(NS, 'ellipse'); el.setAttribute('rx', String(size / 2)); el.setAttribute('ry', String(size / 3)); }
    else if (type === 'rect') { el = document.createElementNS(NS, 'rect'); el.setAttribute('x', String(-size / 2)); el.setAttribute('y', String(-size / 4)); el.setAttribute('width', String(size)); el.setAttribute('height', String(size / 2)); el.setAttribute('rx', String(size / 10)); }
    else {
      el = document.createElementNS(NS, 'path');
      const d = type === 'star' ? starPath(size / 2) : type === 'heart' ? heartPath(size / 2) : (typeof s.d === 'string' && PATH.test(s.d) ? s.d : starPath(size / 2));
      el.setAttribute('d', d);
    }
    el.setAttribute('fill', color(s.fill, '#f5c542'));
    if (s.stroke) { el.setAttribute('stroke', color(s.stroke, '#ffffff')); el.setAttribute('stroke-width', String(num(s.strokeWidth, 0, 10, 1))); }
    const inner = document.createElementNS(NS, 'g'); inner.append(el); g.append(inner); svg.append(g);
    const kfs = (arr(s.keyframes, 8) as Record<string, unknown>[]).filter((k) => k && typeof k === 'object')
      .map((k) => ({ offset: num(k.offset, 0, 1, 0), transform: `translate(${num(k.dx, -400, 400, 0)}px, ${num(k.dy, -400, 400, 0)}px) rotate(${num(k.rotate, -1080, 1080, 0)}deg) scale(${num(k.scale, 0, 4, 1)})`, opacity: num(k.opacity, 0, 1, 1) }))
      .sort((a, b) => a.offset - b.offset);
    if (kfs.length < 2) continue;
    kfs[0].offset = 0; kfs[kfs.length - 1].offset = 1;
    (inner as SVGGElement).style.transformBox = 'fill-box'; (inner as SVGGElement).style.transformOrigin = 'center';
    anims.push(inner.animate(kfs, { duration: dur, delay: num(s.delay, 0, 8, 0) * 1000, iterations: Infinity, easing: pick(s.easing, EASE, 'ease-in-out') }));
  }
  host.append(svg);
  return () => { anims.forEach((a) => a.cancel()); svg.remove(); };
}

/** A new celebration animation from OpenAI, kept on the device. */
export async function designAnimation(idea = '', signal?: AbortSignal): Promise<AnimSpec> {
  const spec = await serverJson<AnimSpec>(ANIM_PROMPT(idea || 'golden sparkles, stars and little hearts rising and twinkling'), signal);
  if (!Array.isArray(spec.shapes) || !spec.shapes.length) throw new Error('האנימציה שהתקבלה ריקה. ננסה שוב?');
  await store.setKv('ai-anim-finish', spec);
  return spec;
}
export async function finishAnimation(): Promise<AnimSpec | undefined> { return store.kv<AnimSpec>('ai-anim-finish'); }

// ───────── fully automatic: once, in the background ─────────
let autoRunning = false;
/**
 * When she is signed in and the server can draw, fill in what is missing by
 * itself: one celebration animation, the sparkle and finish sounds, and two
 * new pieces for each music channel. Each item is made only once.
 */
export async function autoCreate(): Promise<void> {
  if (autoRunning || !prefs.get('aiAuto', true) || !navigator.onLine) return;
  if (!(await serverReady())) return;
  autoRunning = true;
  const once = async (key: string, job: () => Promise<unknown>) => {
    if (prefs.get('aiDone.' + key, false)) return;
    try { await job(); prefs.set('aiDone.' + key, true); } catch { /* try again next time the app opens */ }
  };
  try {
    await once('anim', () => designAnimation());
    await once('sparkle', () => designSound('sparkle', '', undefined, false)); // offered in settings, not switched on by itself
    await once('finish', () => designSound('finish', '', undefined, false));
    for (const ch of ['fairy', 'focus', 'playful'] as const) await once('music.' + ch, () => composeMusic(ch, 2));
  } finally { autoRunning = false; }
}

// ───────── a free request: anything she writes ─────────
export type FreeKind = 'page' | 'image' | 'music' | 'sound' | 'animation' | 'answer';
export type FreeResult =
  | { kind: 'page'; title: string; idea: string }
  | { kind: 'image'; title: string; blob: Blob }
  | { kind: 'music'; title: string; blob: Blob; channel: 'focus' | 'fairy' | 'playful' }
  | { kind: 'sound'; title: string; blob: Blob }
  | { kind: 'animation'; title: string; spec: AnimSpec }
  | { kind: 'answer'; title: string; text: string };

const ROUTE_PROMPT = (ask: string) => `A person using a coloring-book app wrote this request (it may be in Hebrew): """${ask.slice(0, 1500)}"""
Decide what she wants made, and answer with one JSON object only:
{"kind": "page" (a numbered coloring page to color) | "image" (a finished picture) | "music" (a piece of music) | "sound" (a short sound effect) | "animation" (a short animation) | "answer" (words: ideas, names, a story, advice),
 "title": a short Hebrew title for the result,
 "idea": a clear English description of exactly what to make, with every detail she asked for,
 "channel": for music only, "focus" (calm) | "fairy" (magical, orchestral) | "playful" (light and cheerful),
 "answer": for "answer" only, the full answer in Hebrew}
If she asks for a drawing or picture to color, choose "page".`;

/** Anything she asks for: OpenAI decides what it is, then makes it. */
export async function freeRequest(ask: string, onStep?: (m: string) => void, signal?: AbortSignal): Promise<FreeResult> {
  onStep?.('OpenAI קורא את הבקשה…');
  const r = await serverJson<Record<string, unknown>>(ROUTE_PROMPT(ask), signal);
  const kind = pick(r.kind, ['page', 'image', 'music', 'sound', 'animation', 'answer'] as const, 'answer');
  const title = str(r.title, 80, 'מ-OpenAI');
  const idea = str(r.idea, 1500, ask);
  if (kind === 'answer') return { kind, title, text: str(r.answer, 6000, '') || 'לא התקבלה תשובה. ננסה לנסח אחרת?' };
  if (kind === 'page') return { kind, title, idea };
  if (kind === 'image') {
    onStep?.('OpenAI מצייר…');
    const { serverImage } = await import('./aiserver');
    const b64 = await serverImage(idea, '1024x1536', signal);
    if (!b64) throw new Error('השירות לא החזיר תמונה. ננסה שוב?');
    return { kind, title, blob: await (await fetch('data:image/png;base64,' + b64)).blob() };
  }
  if (kind === 'music') {
    const channel = pick(r.channel, ['focus', 'fairy', 'playful'] as const, 'fairy');
    onStep?.('OpenAI מלחין…');
    const spec = await serverJson<Record<string, unknown>>(MUSIC_PROMPT(MOODS[channel], idea), signal);
    onStep?.('מנגנת את התווים…');
    const m = await renderMusic(spec);
    return { kind, title, blob: m.blob, channel };
  }
  if (kind === 'sound') {
    onStep?.('OpenAI מעצב צליל…');
    return { kind, title, blob: await renderSound(await serverJson<Record<string, unknown>>(SOUND_PROMPT(idea), signal)) };
  }
  onStep?.('OpenAI מעצב אנימציה…');
  const spec = await serverJson<AnimSpec>(ANIM_PROMPT(idea), signal);
  if (!Array.isArray(spec.shapes) || !spec.shapes.length) throw new Error('האנימציה שהתקבלה ריקה. ננסה שוב?');
  return { kind, title, spec };
}

/** Keep a sound she made as one of the app's sounds. */
export async function useSoundAs(blob: Blob, kind: SoundKind): Promise<void> {
  if (kind === 'flip') { const { setOwnFlip } = await import('../ui/sound'); await setOwnFlip(blob); return; }
  await store.setKv('ai-sound-' + kind, blob);
  (await import('../ui/sound')).forgetSound('ai-sound-' + kind);
  if (kind === 'sparkle') prefs.set('sparkleSound', 'ai');
}
export async function useAnimation(spec: AnimSpec): Promise<void> { await store.setKv('ai-anim-finish', spec); }
