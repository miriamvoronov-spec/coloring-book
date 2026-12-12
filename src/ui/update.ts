/**
 * "🔄 עדכון עכשיו": fetch the newest published version right away, without waiting
 * for the automatic check (main-pwa.ts checks at start, on return to the app, and
 * every 10 minutes). Library and colouring live in IndexedDB and are not touched.
 */

/** When this copy of the app was built, as a short Hebrew date and time. */
export function buildLabel(): string {
  const d = new Date(__BUILD_TIME__);
  return isNaN(d.getTime()) ? '' : d.toLocaleString('he-IL', { dateStyle: 'short', timeStyle: 'short' });
}

const RELOAD_FLAG = 'mcb-updated';

/** After a reload started by updateNow(), say whether the version changed. */
export function afterUpdateMessage(): string | null {
  const before = sessionStorage.getItem(RELOAD_FLAG);
  if (before === null) return null;
  sessionStorage.removeItem(RELOAD_FLAG);
  return before === __BUILD_TIME__ ? 'יש לך כבר את הגרסה הכי חדשה ✓' : 'האפליקציה עודכנה לגרסה החדשה ✨';
}

export async function updateNow(onStatus: (text: string) => void): Promise<void> {
  onStatus('בודקת אם יש גרסה חדשה…');
  sessionStorage.setItem(RELOAD_FLAG, __BUILD_TIME__);
  const reload = () => location.reload();
  const sw = 'serviceWorker' in navigator ? navigator.serviceWorker : null;
  const reg = sw ? await sw.getRegistration().catch(() => undefined) : undefined;
  if (!sw || !reg) { reload(); return; } // claude.ai link: a fresh load is the newest version
  // The new worker takes over by itself (autoUpdate); reload as soon as it does.
  sw.addEventListener('controllerchange', reload, { once: true });
  try { await reg.update(); } catch { /* offline: fall through to a plain reload */ }
  const next = reg.installing ?? reg.waiting;
  if (next) {
    onStatus('מורידה את הגרסה החדשה…');
    next.postMessage({ type: 'SKIP_WAITING' });
    setTimeout(reload, 15000); // safety net if the switch is slow
    return;
  }
  reload();
}
