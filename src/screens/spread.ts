import '../styles/royal-book.css';
import { sizes } from '../app/sizes';
/**
 * Browsing a book like a real one: two pages side by side on an old leather
 * binding, parchment pages, a page block whose thickness follows where you
 * are, and a 3D leaf that turns over the spine. Tapping a colouring page
 * opens it for colouring (the reader does that part).
 */
import { h, reducedMotion } from '../ui/dom';
import { paperFlip } from '../ui/sound';

export interface Leaf { key: string; entry: number; tappable: boolean }
/** first = the side you read first (right in a Hebrew book), second = the other side. */
interface Spread { first: number | null; second: number | null }

export interface SpreadHooks {
  render(leaf: Leaf): Promise<HTMLElement>;
  onOpen(leaf: Leaf): void;
  onChange(): void;
}

export class SpreadView {
  readonly el: HTMLElement;
  private tome: HTMLElement;
  private sides: { first: HTMLElement; second: HTMLElement };
  private edges: { first: HTMLElement; second: HTMLElement };
  private spreads: Spread[] = [];
  private cache = new Map<number, Promise<HTMLElement>>();
  index = 0;
  busy = false;

  constructor(private leaves: Leaf[], private rtl: boolean, private aspect: number, coverColor: string, private hooks: SpreadHooks) {
    // spread 0: the closed front cover; then pairs; last: the back cover
    const inner = leaves.map((_, i) => i).slice(1, -1);
    this.spreads.push({ first: null, second: 0 });
    for (let i = 0; i < inner.length; i += 2) this.spreads.push({ first: inner[i], second: inner[i + 1] ?? null });
    this.spreads.push({ first: leaves.length - 1, second: null });

    const mk = (cls: string) => h('div', { class: 'tome__side ' + cls });
    this.sides = { first: mk('tome__side--first'), second: mk('tome__side--second') };
    this.sides[rtl ? 'second' : 'first'].classList.add('is-left');
    this.edges = { first: h('div', { class: 'tome__edge tome__edge--first', 'aria-hidden': 'true' }), second: h('div', { class: 'tome__edge tome__edge--second', 'aria-hidden': 'true' }) };
    this.tome = h('div', { class: 'tome royal' + (rtl ? ' tome--rtl' : '') },
      h('div', { class: 'tome__board', 'aria-hidden': 'true' }, h('span'), h('span')),
      this.edges.first, this.edges.second,
      this.sides.first, this.sides.second,
      h('div', { class: 'tome__spine', 'aria-hidden': 'true' }),
      h('div', { class: 'tome__ribbon', 'aria-hidden': 'true' }));
    this.tome.style.setProperty('--cover', coverColor);
    this.el = h('div', { class: 'spreadview' }, this.tome);

    // swipe to turn, tap a page to colour it
    let sx = 0, sy = 0, st = 0;
    this.el.addEventListener('pointerdown', (e) => { sx = e.clientX; sy = e.clientY; st = Date.now(); });
    this.el.addEventListener('pointerup', (e) => {
      const dx = e.clientX - sx, dy = e.clientY - sy;
      if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy) * 1.3 && Date.now() - st < 700) {
        // a swipe toward the spine from the side you read next moves forward
        const forward = this.rtl ? dx > 0 : dx < 0;
        void this.flip(forward ? 1 : -1);
        return;
      }
      if (Math.hypot(dx, dy) > 12) return;
      const side = (e.target as HTMLElement).closest('.tome__side');
      if (!side || this.busy) return;
      const s = this.spreads[this.index];
      const li = side === this.sides.first ? s.first : s.second;
      if (li != null && this.leaves[li].tappable) this.hooks.onOpen(this.leaves[li]);
    });
  }

  get count(): number { return this.spreads.length; }
  get atEnd(): boolean { return this.index === this.spreads.length - 1; }
  /** The entries shown now, in reading order. */
  current(): Leaf[] { const s = this.spreads[this.index]; return [s.first, s.second].filter((x): x is number => x != null).map((i) => this.leaves[i]); }

  spreadOfEntry(entry: number): number {
    const li = this.leaves.findIndex((l) => l.entry === entry);
    const i = this.spreads.findIndex((s) => s.first === li || s.second === li);
    return Math.max(0, i);
  }

  private leafEl(i: number | null): Promise<HTMLElement | null> {
    if (i == null) return Promise.resolve(null);
    if (!this.cache.has(i)) this.cache.set(i, this.hooks.render(this.leaves[i]).then(async (el) => {
      el.classList.add('tpage');
      await Promise.all(Array.from(el.querySelectorAll('img'), img => img.decode().catch(() => undefined)));
      return el;
    }));
    return this.cache.get(i)!;
  }

  /** Forget a page's picture (after colouring it), so it is drawn again. */
  refresh(entry: number): void {
    this.leaves.forEach((l, i) => { if (l.entry === entry) this.cache.delete(i); });
  }

  layout(maxW: number, maxH: number): void {
    // two pages plus the binding around them
    // how big the open book appears is her choice for this kind of screen (settings → sizes)
    const k = sizes().book / 100;
    const ratio = Number.isFinite(this.aspect) && this.aspect > 0 ? this.aspect : 210 / 297;
    let ph = maxH * k / 1.13, pw = ph * ratio;
    if (pw * 2 > maxW * k / 1.1) { pw = (maxW * k / 1.1) / 2; ph = pw / ratio; }
    this.tome.style.setProperty('--pw', pw + 'px');
    this.tome.style.setProperty('--ph', ph + 'px');
  }

  private setEdges(i: number) {
    // the page block: more paper on the side still to read
    const total = Math.max(1, this.spreads.length - 1);
    const done = i / total;
    this.edges.first.style.setProperty('--thick', `calc(var(--pw) * ${.025 + done * .04})`);
    this.edges.second.style.setProperty('--thick', `calc(var(--pw) * ${.065 - done * .04})`);
    this.tome.classList.toggle('tome--closed', i === 0 || i === this.spreads.length - 1);
    this.tome.classList.toggle('tome--front', i === 0);
    this.tome.classList.toggle('tome--back', i === this.spreads.length - 1);
  }

  private async fill(side: HTMLElement, i: number | null) {
    const el = await this.leafEl(i);
    side.replaceChildren(...(el ? [el] : []));
    side.classList.toggle('is-empty', !el);
    side.classList.toggle('is-tappable', i != null && this.leaves[i].tappable);
  }

  async show(i: number): Promise<void> {
    this.index = Math.max(0, Math.min(this.spreads.length - 1, i));
    const s = this.spreads[this.index];
    await Promise.all([this.fill(this.sides.first, s.first), this.fill(this.sides.second, s.second)]);
    this.setEdges(this.index);
    this.hooks.onChange();
  }

  /** Turn one leaf. Returns 'end' or 'start' when there is nothing more that way. */
  async flip(d: 1 | -1): Promise<'ok' | 'end' | 'start' | 'busy'> {
    if (this.busy) return 'busy';
    const n = this.index + d;
    if (n < 0) return 'start';
    if (n >= this.spreads.length) return 'end';
    this.busy = true;
    const nu = this.spreads[n];
    // the leaf lifts from one side and lands on the other
    const fromSide = d === 1 ? 'second' : 'first';
    const toSide = d === 1 ? 'first' : 'second';
    try {
      if (reducedMotion()) {
        await this.show(n);
        return 'ok';
      }
      const [back] = await Promise.all([this.leafEl(nu[toSide]), this.leafEl(nu[fromSide])]);
      const front = this.sides[fromSide].cloneNode(true) as HTMLElement;
      const verso = this.sides[toSide].cloneNode(false) as HTMLElement;
      verso.classList.toggle('is-empty', !back);
      if (back) verso.append(back.cloneNode(true));
      const right = !front.classList.contains('is-left');
      const rigid = this.index === 0 || n === 0 || this.atEnd || n === this.count - 1;
      const turn = this.curl(front, verso, right, rigid);
      await this.fill(this.sides[fromSide], nu[fromSide]);
      if (this.index === 0 || this.atEnd) this.setEdges(n);
      try {
        paperFlip();
        await turn.play();
        await this.show(n);
      } finally {
        turn.remove();
      }
      return 'ok';
    } finally {
      this.busy = false;
    }
  }

  /** Integrate a curved sheet from the hinge outward. Each narrow strip
   * samples the same position on the recto and its reverse on the verso.
   * The free edge trails the hinge, then settles flat on the other side. */
  private curl(front: HTMLElement, back: HTMLElement, right: boolean, rigid: boolean) {
    const count = rigid ? 1 : 16;
    const sign = right ? 1 : -1;
    const layer = h('div', { class: 'royal-turn', 'aria-hidden': 'true' });
    const shadow = h('div', { class: 'royal-shadow' });
    layer.append(shadow);
    const strips = Array.from({ length: count }, (_, i) => {
      const faces = [front, back].map((template, side) => {
        const face = template.cloneNode(true) as HTMLElement;
        const column = (side === 0) === right ? i : count - 1 - i;
        face.style.left = `calc(var(--pw) * ${-column / count})`;
        return face;
      });
      const light = h('div', { class: 'royal-light' });
      const strip = h('div', { class: 'royal-strip' }, ...faces, light);
      strip.style.width = `calc(var(--pw) / ${count} + ${i === count - 1 ? 0 : 1.4}px)`;
      layer.append(strip);
      return { strip, faces, light };
    });
    this.tome.append(layer);
    const width = this.tome.getBoundingClientRect().width / 2;
    const draw = (t: number) => {
      const lift = Math.sin(Math.PI * t);
      const step = width / count;
      let x = 0, z = 0;
      strips.forEach(({ strip, faces, light }, i) => {
        const u = (i + .5) / count;
        const angle = Math.PI * t + (rigid ? 0 : 1.12 * lift * (.5 - u));
        const dx = sign * Math.cos(angle);
        const dz = Math.sin(angle);
        const reverse = angle > Math.PI / 2;
        if (faces[0].hidden !== reverse) faces[0].hidden = reverse;
        if (faces[1].hidden === reverse) faces[1].hidden = !reverse;
        const scale = Math.abs(dx);
        const left = x + Math.min(0, dx * step);
        const height = 1 + .105 * (z + dz / count / 2);
        const slope = rigid ? 0 : -.21 * dz * Math.sign(dx);
        const startZ = z + (dx < 0 && !rigid ? dz / count : 0);
        strip.style.transform = `matrix(${scale},${slope},0,${height},${left},${-startZ * width * .21})`;
        light.style.opacity = String(dz * .22);
        x += dx * step;
        z += dz / count;
      });
      shadow.style.opacity = String(lift * .46);
      shadow.style.transform = `translateX(${x * .65}px) scaleX(${.35 + lift})`;
    };
    draw(0);
    return {
      remove: () => layer.remove(),
      play: () => new Promise<void>(resolve => {
        let start: number | undefined;
        const tick = (now: number) => {
          start ??= now;
          const t = Math.min(1, (now - start) / 1250);
          draw(.55 * t + .45 * t * t * (3 - 2 * t));
          if (t < 1 && layer.isConnected) requestAnimationFrame(tick);
          else resolve();
        };
        requestAnimationFrame(tick);
      }),
    };
  }
}
