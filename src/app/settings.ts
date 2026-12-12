/** Personal settings: her name, the look of the app, sounds. Kept in prefs on this device. */
import { prefs } from './store';
import { hexToRgb, rgbToHex } from './raster';

export type ThemeId = 'walnut' | 'night' | 'rose' | 'forest' | 'cream' | 'custom';
export const THEMES: { id: ThemeId; name: string; swatch: [string, string] }[] = [
  { id: 'walnut', name: 'ספריית עץ ונרות', swatch: ['#4a2c19', '#e7b850'] },
  { id: 'night', name: 'לילה של כוכבים', swatch: ['#1b2350', '#cfd8ff'] },
  { id: 'rose', name: 'ארמון ורוד', swatch: ['#5a1f3d', '#f3b5c8'] },
  { id: 'forest', name: 'יער הפיות', swatch: ['#1d3a2c', '#e9d27a'] },
  { id: 'cream', name: 'נייר ושמנת', swatch: ['#f6ecd9', '#9c6b2f'] },
];

export const TITLE_FONTS: { id: string; name: string; css: string }[] = [
  { id: 'magic', name: 'קסם עגול (דיסני בעברית)', css: "'Waltograph', 'Miriam Magic', 'Suez One', serif" },
  { id: 'magicplay', name: 'קסם שובב (דיסני בעברית)', css: "'Waltograph', 'Miriam Magic Play', 'Suez One', serif" },
  { id: 'magichand', name: 'קסם בכתב יד (דיסני בעברית)', css: "'Waltograph', 'Miriam Magic Hand', 'Suez One', serif" },
  { id: 'suez', name: 'סואץ', css: "'Suez One', Georgia, serif" },
  { id: 'bellefair', name: 'בלפייר', css: "'Bellefair', Georgia, serif" },
  { id: 'secular', name: 'סקולר', css: "'Secular One', system-ui, sans-serif" },
  { id: 'amatic', name: 'כתב יד', css: "'Amatic SC', cursive" },
  { id: 'karantina', name: 'קרנטינה', css: "'Karantina', system-ui, sans-serif" },
  { id: 'miriam', name: 'מרים ליברה', css: "'Miriam Libre', system-ui, sans-serif" },
  { id: 'frank', name: 'פרנק רוהל', css: "'Frank Ruhl Libre', Georgia, serif" },
  { id: 'david', name: 'דוד', css: "'David Libre', Georgia, serif" },
  { id: 'varela', name: 'וראלה עגול', css: "'Varela Round', system-ui, sans-serif" },
  { id: 'bubbles', name: 'בועות', css: "'Rubik Bubbles', system-ui, sans-serif" },
  { id: 'doodle', name: 'שרבוט', css: "'Rubik Doodle Shadow', system-ui, sans-serif" },
  { id: 'wetpaint', name: 'צבע רטוב', css: "'Rubik Wet Paint', system-ui, sans-serif" },
  { id: 'gems', name: 'אבני חן', css: "'Rubik Gemstones', system-ui, sans-serif" },
  { id: 'moon', name: 'סלעי ירח', css: "'Rubik Moonrocks', system-ui, sans-serif" },
  { id: 'puddles', name: 'שלוליות', css: "'Rubik Puddles', system-ui, sans-serif" },
  { id: 'vinyl', name: 'ויניל', css: "'Rubik Vinyl', system-ui, sans-serif" },
];

/** Lettering for the app's name and for book names (Latin script; Hebrew letters fall back to the title font). */
export const SCRIPT_FONTS: { id: string; name: string; css: string }[] = [
  { id: 'walt', name: 'דיסני (Waltograph)', css: "'Waltograph'" },
  { id: 'waltmagic', name: 'דיסני + עברית קסומה', css: "'Waltograph', 'Miriam Magic'" },
  { id: 'waltplay', name: 'דיסני + עברית שובבה', css: "'Waltograph', 'Miriam Magic Play'" },
  { id: 'walthand', name: 'דיסני + עברית בכתב יד', css: "'Waltograph', 'Miriam Magic Hand'" },
  { id: 'vibes', name: 'Great Vibes', css: "'Great Vibes'" },
  { id: 'princess', name: 'Princess Sofia', css: "'Princess Sofia'" },
  { id: 'dancing', name: 'Dancing Script', css: "'Dancing Script'" },
  { id: 'parisienne', name: 'Parisienne', css: "'Parisienne'" },
  { id: 'pacifico', name: 'Pacifico', css: "'Pacifico'" },
  { id: 'lobster', name: 'Lobster', css: "'Lobster'" },
  { id: 'cinzel', name: 'Cinzel Decorative', css: "'Cinzel Decorative'" },
  { id: 'xmas', name: 'Mountains of Christmas', css: "'Mountains of Christmas'" },
];
/** Book names may be Hebrew: every title font is offered too. */
export const BOOK_FONTS = [...SCRIPT_FONTS, ...TITLE_FONTS];

/** Which side of the book's page has the rounded corners. */
export const CORNER_STYLES: { id: string; name: string }[] = [
  { id: 'auto', name: 'בצד הפתוח של החוברת' },
  { id: 'left', name: 'בצד שמאל' },
  { id: 'right', name: 'בצד ימין' },
  { id: 'all', name: 'בכל הפינות' },
  { id: 'none', name: 'בלי עיגול' },
];

/** Dark or light look, or follow the device's own setting. */
export type ModeId = 'dark' | 'light' | 'auto';
export const MODES: [ModeId, string][] = [['light', '☀️ בהיר'], ['dark', '🌙 כהה'], ['auto', '📱 לפי המכשיר']];

export interface Settings { name: string; theme: ThemeId; mode: ModeId; titleFont: string; sounds: boolean; sparkles: boolean; customBg: string; customAccent: string }

export function settings(): Settings {
  return {
    name: prefs.get('name', ''),
    theme: prefs.get<ThemeId>('theme', 'walnut'),
    mode: prefs.get<ModeId>('mode', 'dark'),
    titleFont: prefs.get('titleFont', 'suez'),
    sounds: prefs.get('sound', true),
    sparkles: prefs.get('sparkles', true),
    customBg: prefs.get('customBg', '#3b2a5c'),
    customAccent: prefs.get('customAccent', '#f2c4a0'),
  };
}

export function saveSettings(s: Partial<Settings>): void {
  for (const [k, v] of Object.entries(s)) prefs.set(k === 'sounds' ? 'sound' : k, v);
  applySettings();
}

const darkQuery = typeof matchMedia === 'function' ? matchMedia('(prefers-color-scheme: dark)') : null;
let watching = false;

/** The look in use now: 'light' or 'dark' (a cream theme is always light). */
export function effectiveMode(s = settings()): 'light' | 'dark' {
  if (s.theme === 'cream') return 'light';
  if (s.mode === 'auto') return darkQuery?.matches === false ? 'light' : 'dark';
  return s.mode;
}

export function applySettings(): void {
  const s = settings();
  const root = document.documentElement;
  root.dataset.theme = s.theme;
  const mode = effectiveMode(s);
  root.dataset.mode = mode;
  if (!watching && darkQuery) {
    watching = true;
    darkQuery.addEventListener?.('change', () => { if (settings().mode === 'auto') applySettings(); });
  }
  const vars = ['--wood-0', '--wood-1', '--wood-2', '--wood-3', '--gold', '--gold-hi', '--gold-deep', '--paper', '--paper-2', '--muted'];
  for (const v of vars) root.style.removeProperty(v);
  root.style.removeProperty('color-scheme');
  if (s.theme === 'custom') {
    const light = mode === 'light';
    // the chosen colour, made light enough (or dark enough) for the mode
    const bgLum = lum(s.customBg);
    const bgc = light ? (bgLum > 0.55 ? s.customBg : mix(s.customBg, '#ffffff', 0.82)) : (bgLum > 0.55 ? mix(s.customBg, '#000000', 0.7) : s.customBg);
    const set = (k: string, v: string) => root.style.setProperty(k, v);
    set('--wood-0', mix(bgc, light ? '#ffffff' : '#000000', light ? 0.1 : 0.62));
    set('--wood-1', mix(bgc, light ? '#ffffff' : '#000000', light ? 0.45 : 0.4));
    set('--wood-2', bgc);
    set('--wood-3', mix(bgc, light ? '#000000' : '#ffffff', 0.25));
    set('--gold', s.customAccent);
    set('--gold-hi', mix(s.customAccent, '#ffffff', 0.6));
    set('--gold-deep', mix(s.customAccent, '#000000', 0.3));
    if (light) {
      set('--paper', '#2c1d10'); set('--paper-2', '#4a3826'); set('--muted', mix(bgc, '#000000', 0.55));
      set('--gold-hi', mix(s.customAccent, '#000000', 0.15)); set('--gold', mix(s.customAccent, '#000000', 0.25));
      set('color-scheme', 'light');
    } else set('--muted', mix(bgc, '#ffffff', 0.6));
  }
  if (mode === 'light') root.style.setProperty('color-scheme', 'light');
  // tell the browser which look the page already has, so a tablet's "dark mode for websites" leaves it alone
  // (otherwise Samsung Internet re-darkens the gold and wood into maroon, and the tablet looks unlike the phone)
  let scheme = document.querySelector<HTMLMetaElement>('meta[name="color-scheme"]');
  if (!scheme) { scheme = document.createElement('meta'); scheme.name = 'color-scheme'; document.head.appendChild(scheme); }
  scheme.content = mode === 'light' ? 'only light' : 'dark light';
  // the browser's bar colour follows the look
  const bar = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
  if (bar) bar.content = getComputedStyle(root).getPropertyValue('--wood-1').trim() || '#2b1a10';
  const f = TITLE_FONTS.find((x) => x.id === s.titleFont) ?? TITLE_FONTS[0];
  root.style.setProperty('--font-display', f.css);
  root.classList.toggle('no-sparkles', !s.sparkles);
  root.dataset.corners = prefs.get('corners', 'auto');
  const app = SCRIPT_FONTS.find((x) => x.id === prefs.get('appFont', 'walt')) ?? SCRIPT_FONTS[0];
  root.style.setProperty('--font-script', `${app.css}, 'Brush Script MT', cursive`);
  const bk = BOOK_FONTS.find((x) => x.id === prefs.get('bookFont', 'walt')) ?? SCRIPT_FONTS[0];
  root.style.setProperty('--font-book', `${bk.css}, var(--font-display)`);
  // a background made of several colours blended together (any theme)
  const blend = prefs.get<string[]>('bgBlend', []);
  if (blend.length >= 2) {
    const stops = blend.map((c, i) => `${c} ${Math.round((i / (blend.length - 1)) * 100)}%`).join(', ');
    root.style.setProperty('--bg-blend', `radial-gradient(120% 90% at 50% 15%, rgba(255,255,255,.10), transparent 60%), linear-gradient(${prefs.get('bgAngle', 160)}deg, ${stops})`);
  } else root.style.removeProperty('--bg-blend');
}

/** Greeting by the hour of the day on this device. */
export function greeting(d = new Date()): string {
  const hr = d.getHours();
  const name = settings().name.trim();
  const g = hr >= 5 && hr < 12 ? 'בוקר טוב' : hr >= 12 && hr < 17 ? 'צהריים טובים' : hr >= 17 && hr < 21 ? 'ערב טוב' : 'לילה טוב';
  return name ? `${g}, ${name}` : g;
}

export function greetingIcon(d = new Date()): string {
  const hr = d.getHours();
  return hr >= 5 && hr < 12 ? '☀️' : hr >= 12 && hr < 17 ? '🌤️' : hr >= 17 && hr < 21 ? '🌅' : '🌙';
}

const LINES = [
  'איזה צבע ירגיש היום כמו קסם?',
  'כל קו שאת צובעת מוסיף קצת אור לעולם ✨',
  'הפיות כבר חידדו לך את העפרונות',
  'היום הוא יום מושלם לצבוע ארמון',
  'אין דבר כזה לצבוע מחוץ לקווים, יש רק סגנון',
  'קצת צבע, קצת שקט, הרבה קסם',
  'הדף מחכה לך, והוא מתרגש',
  'גם הכוכבים התחילו פעם מנקודה קטנה',
  'שבי בנוח, הקסם יעשה את השאר',
  'איזה עמוד יזכה היום לצבעים שלך?',
  'צבע אחד, נשימה אחת, ועוד צבע',
  'העפרונות התגעגעו אלייך',
  'כל ציור הוא הרפתקה קטנה',
  'זמן מצוין לזהב ולנצנצים',
  'הספרייה שלך מנצנצת היום במיוחד',
  'מותר להתחיל בכל פינה',
  'היום נצבע בלי למהר',
  'אולי היום תורו של הסגול?',
  'יש לך ידיים של קוסמת',
  'כל חוברת היא ממלכה קטנה שמחכה למלכה שלה',
];

const CALM = [
  'נשימה עמוקה, ועכשיו צבע אחד',
  'אין לאן למהר. הדף כאן בשבילך',
  'כל קו איטי הוא רגע של שקט',
  'מותר לעצור באמצע, הדף יחכה',
  'הצבעים מרגיעים את הראש והלב',
  'רק את, הצבעים, והרגע הזה',
  'תני ליד לזוז בקצב שלה',
  'שקט קטן בתוך יום גדול',
  'לצבוע זה לנשום בצבעים',
  'כל אזור שמתמלא מנקה מחשבה אחת',
  'הערב הוא בשבילך',
  'אין טעויות בצביעה, רק גוונים חדשים',
  'עפרון חד, כתפיים רפויות',
  'פשוט להתחיל, והשאר יבוא',
  'את בדיוק במקום הנכון',
];
const INSPIRE = [
  'יצירתיות היא אינטליגנציה שנהנית',
  'כל אמנית הייתה פעם מתחילה',
  'הצבע הוא המקלדת, העין היא הפטיש, הנשמה היא הפסנתר',
  'העולם צריך את הצבעים שלך',
  'אל תחכי להשראה, תתחילי והיא תגיע',
  'הדבר הכי יפה שאפשר ליצור הוא משהו שלך',
  'כל יצירה גדולה מתחילה בקו אחד קטן',
  'הדמיון שלך הוא הכלי הכי חזק בקופסה',
  'מה שעושים באהבה תמיד יוצא יפה',
  'היום את האמנית',
  'צבע אמיץ, לב אמיץ',
  'עשי את זה בדרך שלך',
  'כל דף הוא הזדמנות חדשה',
  'הקסם קורה כשמתחילים',
  'גם יצירות מופת נצבעו אזור אחרי אזור',
];
const FAIRY = [
  'היה היה פעם דף לבן, שחיכה לצבעים שלך',
  'מראה מראה שעל הקיר, איזה צבע הכי יפה היום?',
  'הנסיכה אמרה: עוד פרק אחד, ועוד צבע אחד',
  'בארמון הזה כל החדרים מחכים לצבע',
  'אבקת פיות נשפכה על העפרונות',
  'הדרקון הבטיח לשמור על הכתר עד שתסיימי',
  'בחצות הכול חוזר להיות דלעת, אז צובעים עכשיו',
  'בממלכה הזאת את המלכה',
  'משאלה אחת: עוד דף צבעוני',
  'כל כוכב בשמיים הוא צבע שעוד לא בחרת',
  'הקוסמת לוחשת: נסי את הזהב',
  'הפיה הטובה כבר מחכה בעמוד הבא',
  'מעבר לגבעה יש יער שרוצה צבע',
  'ויחיו באושר ובצבעים עד עצם היום הזה',
  'הסיפור של היום מתחיל בצבע הראשון',
];
export const LINE_SETS: { id: string; name: string; lines: string[] }[] = [
  { id: 'sweet', name: '✨ מתוק וקסום', lines: LINES },
  { id: 'calm', name: '🌿 שקט ורוגע', lines: CALM },
  { id: 'inspire', name: '🎨 השראה ליוצרת', lines: INSPIRE },
  { id: 'fairy', name: '🏰 מעולם האגדות', lines: FAIRY },
  { id: 'mix', name: '🎲 הכול מעורבב', lines: [...LINES, ...CALM, ...INSPIRE, ...FAIRY] },
];

/** A small sweet line that changes once a day, from the set she chose. */
export function dailyLine(d = new Date(), set?: string): string {
  const id = set ?? prefs.get<string>('lineSet', 'sweet');
  const lines = (LINE_SETS.find((x) => x.id === id) ?? LINE_SETS[0]).lines;
  const day = Math.floor((d.getTime() - d.getTimezoneOffset() * 60000) / 86400000);
  return lines[day % lines.length];
}

function mix(a: string, b: string, t: number): string {
  const x = hexToRgb(a), y = hexToRgb(b);
  return rgbToHex(Math.round(x[0] + (y[0] - x[0]) * t), Math.round(x[1] + (y[1] - x[1]) * t), Math.round(x[2] + (y[2] - x[2]) * t));
}
function lum(hex: string): number { const [r, g, b] = hexToRgb(hex); return (0.299 * r + 0.587 * g + 0.114 * b) / 255; }
