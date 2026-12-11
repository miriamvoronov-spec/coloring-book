/**
 * OpenAI through her own Supabase server (the "ai" Edge Function in
 * supabase/functions/ai). The OpenAI key is a server secret: the app only
 * sends the signed-in person's session, never a key.
 */
import { cloudConfig, session } from './cloud';

const HE: Record<string, string> = {
  signin: 'כדי לצייר עם OpenAI צריך להיכנס לחשבון (בהגדרות)',
  not_allowed: 'החשבון הזה לא מורשה להשתמש בציור דרך השרת',
  no_key: 'עוד לא הוספנו לשרת את המפתח של OpenAI',
  setup: 'השרת צריך עוד הגדרה אחת: להריץ את ai.sql ב-Supabase',
  daily_limit: 'הגענו למכסה היומית של ציורים. נמשיך מחר ✨',
  refused: 'השירות סירב לצייר את הרעיון הזה. ננסה רעיון אחר?',
  bad_key: 'המפתח של OpenAI בשרת לא התקבל. כדאי לבדוק אותו ב-Supabase',
  quota: 'נגמרה היתרה בחשבון OpenAI. אפשר להטעין ב-platform.openai.com',
  busy: 'יש עומס ב-OpenAI. ננסה שוב בעוד דקה',
};

/** Signed in to a server, so the server can draw. Does not check that the function exists. */
export async function serverReady(): Promise<boolean> {
  return !!cloudConfig() && !!(await session());
}

async function call<T>(body: Record<string, unknown>, signal?: AbortSignal): Promise<T> {
  const cfg = cloudConfig();
  const s = await session();
  if (!cfg || !s) throw new Error(HE.signin);
  let r: Response;
  try {
    r = await fetch(`${cfg.url}/functions/v1/ai`, {
      method: 'POST', signal,
      headers: { 'Content-Type': 'application/json', apikey: cfg.key, Authorization: `Bearer ${s.access_token}` },
      body: JSON.stringify(body),
    });
  } catch (e) {
    if ((e as Error).name === 'AbortError') throw e;
    throw new Error('אין חיבור לשרת כרגע. היצירה צריכה רשת');
  }
  if (r.status === 404) throw new Error('השרת עוד לא מוכן לציור (צריך להעלות את הפונקציה ai ל-Supabase)');
  const j = await r.json().catch(() => ({})) as T & { error?: string };
  if (!r.ok) throw Object.assign(new Error(HE[j.error ?? ''] ?? 'השרת החזיר שגיאה. ננסה שוב?'), { he: true });
  return j;
}

export async function serverImage(prompt: string, size: string, signal?: AbortSignal): Promise<string> {
  return (await call<{ b64: string }>({ action: 'image', prompt, size }, signal)).b64;
}
export async function serverEdit(prompt: string, image: string, mask: string, size: string, signal?: AbortSignal): Promise<string> {
  return (await call<{ b64: string }>({ action: 'edit', prompt, image, mask, size }, signal)).b64;
}
export async function serverText(prompt: string, signal?: AbortSignal): Promise<string> {
  return (await call<{ text: string }>({ action: 'text', prompt }, signal)).text;
}
/** Ask for one JSON object (the server turns on OpenAI's JSON mode). */
export async function serverJson<T>(prompt: string, signal?: AbortSignal): Promise<T> {
  const t = (await call<{ text: string }>({ action: 'text', prompt, json: true }, signal)).text;
  const m = t.match(/\{[\s\S]*\}/);
  if (!m) throw new Error('OpenAI לא החזיר תשובה מסודרת. ננסה שוב?');
  return JSON.parse(m[0]) as T;
}
