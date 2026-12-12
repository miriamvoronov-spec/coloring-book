/**
 * A demo of the OpenAI features with no connection at all: no key, no server.
 * The "answers" from OpenAI are fixed samples written here; everything else
 * (drawing the page, playing music and sounds, the animation) is the app's
 * real code.
 */
import { prefs } from '../src/app/store';
import { makePage } from '../src/app/creator';
import { drawNumbers } from '../src/coloring/engine';
import { playAnimation, renderMusic, renderSound, type AnimSpec } from '../src/app/aigen';

const $ = <T extends HTMLElement>(s: string) => document.querySelector(s) as T;
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
async function fakeOpenAI(status: HTMLElement, what: string) {
  status.textContent = `OpenAI ${what}…`;
  status.classList.add('busy');
  await wait(1400);
  status.classList.remove('busy');
}

// ───── samples, as if OpenAI wrote them ─────
const arp = (root: number, at: number) => [0, 4, 7, 12, 16, 12, 7, 4].map((d, i) => ['harp', at + i * 0.5, root + d, 0.5, 0.55]);
const MUSIC = {
  title: 'Snow Castle Music Box', bpm: 88, reverb: 0.45,
  instruments: {
    bell: { wave: 'sine', attack: 0.005, decay: 0.6, sustain: 0.15, release: 1.2, gain: 0.35, filter: 9000, vibrato: 0.2 },
    harp: { wave: 'triangle', attack: 0.005, decay: 0.4, sustain: 0.1, release: 0.8, gain: 0.22, filter: 6000 },
    strings: { wave: 'sawtooth', attack: 0.6, decay: 0.5, sustain: 0.7, release: 1.2, gain: 0.08, filter: 1400, vibrato: 0.4, detune: 8 },
    bass: { wave: 'sine', attack: 0.02, decay: 0.3, sustain: 0.6, release: 0.5, gain: 0.35, filter: 800 },
  },
  sections: {
    A: { beats: 16, notes: [
      ...arp(60, 0), ...arp(57, 4), ...arp(53, 8), ...arp(55, 12),
      ['bell', 0, 76, 1.5, 0.8], ['bell', 1.5, 74, 0.5, 0.7], ['bell', 2, 72, 2, 0.8], ['bell', 4, 72, 1, 0.7], ['bell', 5, 76, 1, 0.7], ['bell', 6, 79, 2, 0.8],
      ['bell', 8, 81, 1.5, 0.8], ['bell', 9.5, 79, 0.5, 0.7], ['bell', 10, 77, 2, 0.7], ['bell', 12, 76, 1, 0.7], ['bell', 13, 74, 1, 0.7], ['bell', 14, 79, 2, 0.8],
      ['strings', 0, 64, 4, 0.6], ['strings', 4, 64, 4, 0.6], ['strings', 8, 65, 4, 0.6], ['strings', 12, 67, 4, 0.6],
      ['bass', 0, 48, 4, 0.7], ['bass', 4, 45, 4, 0.7], ['bass', 8, 41, 4, 0.7], ['bass', 12, 43, 4, 0.7],
    ] },
    B: { beats: 16, notes: [
      ...arp(53, 0), ...arp(55, 4), ...arp(57, 8), ...arp(55, 12),
      ['bell', 0, 77, 2, 0.7], ['bell', 2, 81, 2, 0.8], ['bell', 4, 79, 3, 0.8], ['bell', 8, 76, 2, 0.7], ['bell', 10, 72, 2, 0.7], ['bell', 12, 74, 4, 0.8],
      ['strings', 0, 65, 4, 0.6], ['strings', 4, 67, 4, 0.6], ['strings', 8, 69, 4, 0.6], ['strings', 12, 67, 4, 0.6],
      ['bass', 0, 41, 4, 0.7], ['bass', 4, 43, 4, 0.7], ['bass', 8, 45, 4, 0.7], ['bass', 12, 43, 4, 0.7],
    ] },
  },
  form: ['A', 'A', 'B', 'A'],
};
const SOUNDS: Record<string, unknown> = {
  flip: { reverb: 0.1, layers: [
    { wave: 'noise', start: 0, length: 0.12, freq: 600, freqEnd: 2500, gain: 0.35, attack: 0.02, decay: 0.08, sustain: 0.4, release: 0.08 },
    { wave: 'noise', start: 0.1, length: 0.25, freq: 2500, freqEnd: 900, gain: 0.45, attack: 0.03, decay: 0.15, sustain: 0.3, release: 0.12 },
    { wave: 'noise', start: 0.34, length: 0.06, freq: 300, freqEnd: 200, gain: 0.3, attack: 0.005, decay: 0.05, sustain: 0, release: 0.05 } ] },
  sparkle: { reverb: 0.5, layers: [1568, 2093, 2637, 3136, 3520, 4186, 3136, 4699].map((f, i) => ({ wave: 'sine', start: i * 0.07, length: 0.15, freq: f, gain: 0.25, attack: 0.005, decay: 0.3, sustain: 0.1, release: 0.6 })) },
  finish: { reverb: 0.4, layers: [
    ...[523, 659, 784].map((f, i) => ({ wave: 'triangle', start: i * 0.15, length: 0.14, freq: f, gain: 0.35, attack: 0.01, decay: 0.1, sustain: 0.6, release: 0.1 })),
    ...[523, 659, 784, 1047].map((f) => ({ wave: 'triangle', start: 0.5, length: 1.2, freq: f, gain: 0.25, attack: 0.02, decay: 0.3, sustain: 0.6, release: 0.8 })),
    ...[2093, 2637, 3136].map((f, i) => ({ wave: 'sine', start: 0.55 + i * 0.12, length: 0.1, freq: f, gain: 0.12, attack: 0.005, decay: 0.3, sustain: 0, release: 0.4 })) ] },
};
const rnd = (a: number, b: number) => a + Math.random() * (b - a);
const ANIM: AnimSpec = {
  duration: 4,
  shapes: [
    ...Array.from({ length: 16 }, (_, i) => ({ type: i % 4 === 0 ? 'heart' : 'star', x: rnd(30, 370), y: rnd(300, 390), size: rnd(14, 34), fill: ['#f5c542', '#ffd97a', '#e46aa0', '#b98cf0', '#7fd1c7'][i % 5], stroke: '#fff7d6', strokeWidth: 1,
      delay: rnd(0, 3), easing: 'ease-out', keyframes: [{ offset: 0, dy: 0, scale: 0.2, opacity: 0 }, { offset: 0.3, dy: -90, scale: 1, opacity: 1, rotate: 40 }, { offset: 1, dy: -320, scale: 0.6, opacity: 0, rotate: 200 }] })),
    ...Array.from({ length: 10 }, (_, i) => ({ type: 'circle', x: rnd(20, 380), y: rnd(20, 380), size: rnd(4, 9), fill: '#fff3c4', delay: i * 0.35, easing: 'ease-in-out', keyframes: [{ offset: 0, scale: 0, opacity: 0 }, { offset: 0.5, scale: 1.6, opacity: 1 }, { offset: 1, scale: 0, opacity: 0 }] })),
  ],
};

// ───── 1. a page from an idea ─────
$('#page-go').addEventListener('click', async () => {
  const idea = ($('#idea') as HTMLTextAreaElement).value.trim() || 'ינשוף קוסם על ענף עם ירח';
  const st = $('#page-status'), out = $('#page-out');
  const btn = $('#page-go') as HTMLButtonElement; btn.disabled = true;
  out.replaceChildren();
  try {
    await fakeOpenAI(st, 'מצייר');
    st.textContent = 'מסדרת קווים, אזורים ומספרים…';
    prefs.set('imgProvider', 'local');
    const pg = await makePage('demo', idea, idea, { level: 1, colors: 8 });
    const lines = await createImageBitmap(pg.image);
    const c = document.createElement('canvas'); c.width = pg.width; c.height = pg.height;
    const x = c.getContext('2d')!; x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.drawImage(lines, 0, 0); drawNumbers(x, pg.labels);
    const sol = document.createElement('img'); sol.src = URL.createObjectURL(pg.solution!); sol.className = 'page sol'; sol.hidden = true;
    c.className = 'page';
    const legend = document.createElement('div'); legend.className = 'legend';
    for (const l of pg.legend) { const s = document.createElement('span'); s.innerHTML = `<i style="background:${l.color}"></i>${l.label}`; legend.append(s); }
    const tog = document.createElement('button'); tog.className = 'btn ghost'; tog.textContent = '👁️ הצג פתרון';
    tog.onclick = () => { sol.hidden = !sol.hidden; c.hidden = !sol.hidden; tog.textContent = sol.hidden ? '👁️ הצג פתרון' : '✏️ חזרה לדף הצביעה'; };
    out.append(c, sol, legend, tog);
    // the finish screen shows this page, coloured
    const sheet = $('#fin .sheet'); sheet.replaceChildren(); const fimg = document.createElement('img'); fimg.src = sol.src; fimg.style.cssText = 'width:100%;height:100%;object-fit:contain'; sheet.append(fimg);
    st.textContent = `✓ דף חדש: "${idea}" (${pg.labels.length} אזורים ממוספרים)`;
  } catch (e) { st.textContent = 'משהו השתבש: ' + (e as Error).message; }
  btn.disabled = false;
});

// ───── 2. music, sounds, animation ─────
let ac: AudioContext | null = null;
let current: AudioBufferSourceNode | null = null;
async function play(blob: Blob) {
  ac ??= new AudioContext(); await ac.resume();
  current?.stop();
  const src = ac.createBufferSource(); src.buffer = await ac.decodeAudioData(await blob.arrayBuffer());
  src.connect(ac.destination); src.start(); current = src;
}
const cache = new Map<string, Blob>();
const music = $('#music') as HTMLButtonElement;
music.addEventListener('click', async () => {
  const st = $('#ai-status');
  if (current) { current.stop(); current = null; music.textContent = '🎵 שיר חדש לערוץ "אגדה קסומה"'; st.textContent = ''; return; }
  music.disabled = true;
  if (!cache.has('music')) { await fakeOpenAI(st, 'מלחין'); st.textContent = 'מנגנת את התווים…'; cache.set('music', (await renderMusic(MUSIC)).blob); }
  await play(cache.get('music')!);
  st.textContent = `♪ "${MUSIC.title}": שיר חדש נוסף לנגן ✓`;
  music.textContent = '⏹ עצירה'; music.disabled = false;
  current!.onended = () => { current = null; music.textContent = '🎵 שיר חדש לערוץ "אגדה קסומה"'; };
});
for (const k of ['flip', 'sparkle', 'finish']) {
  $(`#snd-${k}`).addEventListener('click', async () => {
    const st = $('#ai-status');
    if (!cache.has(k)) { await fakeOpenAI(st, 'מעצב צליל'); cache.set(k, await renderSound(SOUNDS[k] as Record<string, unknown>)); }
    await play(cache.get(k)!);
    st.textContent = 'הצליל החדש נבחר ✓';
  });
}
let stop = () => {};
$('#anim').addEventListener('click', async () => {
  const st = $('#ai-status');
  stop();
  await fakeOpenAI(st, 'מעצב אנימציה');
  stop = playAnimation(ANIM, $('#anim-box'));
  st.textContent = 'האנימציה תופיע כשמסיימים דף ✓';
});
$('#finish').addEventListener('click', async () => {
  const f = $('#fin'); f.hidden = false;
  const s = playAnimation(ANIM, $('#fin-anim'));
  if (!cache.has('finish')) cache.set('finish', await renderSound(SOUNDS.finish as Record<string, unknown>));
  void play(cache.get('finish')!);
  $('#fin-x').onclick = () => { s(); f.hidden = true; };
});

// ───── 3. a free request (in the demo, a few words decide what it is) ─────
$('#free-go').addEventListener('click', async () => {
  const ask = ($('#free') as HTMLTextAreaElement).value.trim();
  const st = $('#free-status'), out = $('#free-out');
  if (!ask) { ($('#free') as HTMLTextAreaElement).focus(); return; }
  out.replaceChildren();
  await fakeOpenAI(st, 'קורא את הבקשה');
  const has = (...w: string[]) => w.some((x) => ask.includes(x));
  const audio = (b: Blob) => { const a = document.createElement('audio'); a.controls = true; a.src = URL.createObjectURL(b); a.style.width = '100%'; out.append(a); void a.play().catch(() => {}); };
  if (has('שיר', 'מוזיק', 'מנגינ', 'ערש')) {
    await fakeOpenAI(st, 'מלחין'); st.textContent = 'מנגנת את התווים…';
    audio((await renderMusic(MUSIC)).blob); st.textContent = '✓ שיר חדש. באפליקציה יש כפתור "➕ להוסיף לנגן"';
  } else if (has('צליל', 'סאונד', 'פעמון')) {
    await fakeOpenAI(st, 'מעצב צליל');
    audio(await renderSound(SOUNDS.sparkle as Record<string, unknown>)); st.textContent = '✓ צליל חדש. באפליקציה בוחרים: לדפדוף, לניצוצות או לסיום';
  } else if (has('אנימצ', 'תנועה', 'מונפש')) {
    await fakeOpenAI(st, 'מעצב אנימציה');
    const box = document.createElement('div'); box.id = 'anim-box'; box.style.position = 'relative'; out.append(box); playAnimation(ANIM, box);
    st.textContent = '✓ אנימציה חדשה. באפליקציה יש כפתור "🎬 לאנימציית הסיום"';
  } else if (has('דף', 'צביע', 'צייר', 'ציור')) {
    ($('#idea') as HTMLTextAreaElement).value = ask; st.textContent = 'זה דף צביעה, מציירת אותו בחלק הבא ⬇'; $('#page-go').click(); $('#page-go').scrollIntoView({ behavior: 'smooth' });
  } else {
    const p = document.createElement('p'); p.style.cssText = 'white-space:pre-wrap;background:rgba(0,0,0,.2);padding:12px;border-radius:12px;margin:0';
    p.textContent = 'הנה כמה רעיונות (בדמו זו תשובה קבועה):\n1. ינשוף קוסם בספרייה עתיקה\n2. כפר כיפות שלג עם פנסים\n3. חתול אופה עוגת כוכבים\n4. רכבת קסומה בין עננים\n5. גן פרחים בתוך קופסת נגינה';
    out.append(p); st.textContent = '✓ תשובה';
  }
});
