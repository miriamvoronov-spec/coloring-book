/**
 * The app's only door to OpenAI. The OpenAI key lives here as a Supabase
 * secret (OPENAI_API_KEY) and never reaches the app or the browser.
 *
 *  - Only signed-in people may call it (their Supabase session is checked).
 *  - Each person has a daily limit (AI_DAILY_IMAGES, AI_DAILY_TEXTS), so a
 *    mistake or a shared account cannot run up the OpenAI bill.
 *  - AI_ALLOWED_EMAILS (optional, comma separated): only these accounts may use it.
 *
 * Actions (POST JSON):
 *   { action: 'image', prompt, size? }                  → { b64 }
 *   { action: 'edit',  prompt, image, mask?, size? }    → { b64 }   (image/mask: base64 PNG)
 *   { action: 'text',  prompt, json? }                  → { text }   (json: answer is one JSON object)
 *   { action: 'status' }                                → { ok, images, texts, limits }
 */
import { createClient } from 'npm:@supabase/supabase-js@2';

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });
const fail = (code: string, status: number) => json({ error: code }, status);

const env = (k: string, d = '') => Deno.env.get(k) ?? d;
const IMAGE_MODEL = () => env('OPENAI_IMAGE_MODEL', 'gpt-image-1');
const TEXT_MODEL = () => env('OPENAI_TEXT_MODEL', 'gpt-5-mini');
const LIMITS = () => ({ images: Number(env('AI_DAILY_IMAGES', '30')), texts: Number(env('AI_DAILY_TEXTS', '200')) });
const SIZES = new Set(['1024x1024', '1024x1536', '1536x1024', 'auto']);
const MAX_PROMPT = 8000;
const MAX_IMAGE_B64 = 12 * 1024 * 1024;

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  if (req.method !== 'POST') return fail('method', 405);

  const key = env('OPENAI_API_KEY');
  if (!key) return fail('no_key', 503);

  // who is asking
  const url = env('SUPABASE_URL'), service = env('SUPABASE_SERVICE_ROLE_KEY');
  const admin = createClient(url, service, { auth: { persistSession: false } });
  const token = (req.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '');
  if (!token) return fail('signin', 401);
  const { data: u, error: ue } = await admin.auth.getUser(token);
  if (ue || !u?.user) return fail('signin', 401);
  const user = u.user;
  const allowed = env('AI_ALLOWED_EMAILS').split(',').map((s) => s.trim().toLowerCase()).filter(Boolean);
  if (allowed.length && !allowed.includes((user.email ?? '').toLowerCase())) return fail('not_allowed', 403);

  let body: Record<string, unknown>;
  try { body = await req.json(); } catch { return fail('bad_request', 400); }
  const action = String(body.action ?? '');
  const kind = action === 'text' ? 'texts' : action === 'image' || action === 'edit' ? 'images' : action === 'status' ? null : 'bad';
  if (kind === 'bad') return fail('bad_request', 400);

  // daily limit (counted before the call, so parallel requests cannot slip past)
  const limits = LIMITS();
  if (kind === null) {
    const { data } = await admin.from('ai_usage').select('images,texts').eq('user_id', user.id).eq('day', new Date().toISOString().slice(0, 10)).maybeSingle();
    return json({ ok: true, images: data?.images ?? 0, texts: data?.texts ?? 0, limits });
  }
  const { data: used, error: le } = await admin.rpc('ai_count', { p_user: user.id, p_kind: kind });
  if (le) return fail('setup', 500); // ai.sql was not run yet
  if (Number(used) > limits[kind]) return fail('daily_limit', 429);

  const prompt = String(body.prompt ?? '').slice(0, MAX_PROMPT);
  if (!prompt) return fail('bad_request', 400);
  const size = SIZES.has(String(body.size)) ? String(body.size) : '1024x1536';

  try {
    if (action === 'text') {
      const r = await fetch('https://api.openai.com/v1/responses', {
        method: 'POST', headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model: TEXT_MODEL(), input: prompt,
          ...(/^(gpt-5|o\d)/.test(TEXT_MODEL()) ? { reasoning: { effort: 'low' } } : {}),
          ...(body.json ? { text: { format: { type: 'json_object' } } } : {}),
        }),
      });
      const j = await r.json();
      if (!r.ok) return openaiFail(r.status, j);
      const text = j.output_text ?? (j.output ?? []).flatMap((o: { content?: { text?: string }[] }) => o.content ?? []).map((c: { text?: string }) => c.text ?? '').join('');
      return json({ text });
    }
    if (action === 'image') {
      const r = await fetch('https://api.openai.com/v1/images/generations', {
        method: 'POST', headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ model: IMAGE_MODEL(), prompt, size, n: 1 }),
      });
      const j = await r.json();
      if (!r.ok) return openaiFail(r.status, j);
      return json({ b64: j.data?.[0]?.b64_json ?? '' });
    }
    // edit
    const image = String(body.image ?? ''), mask = String(body.mask ?? '');
    if (!image || image.length > MAX_IMAGE_B64 || mask.length > MAX_IMAGE_B64) return fail('bad_request', 400);
    const png = (b64: string) => new Blob([Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))], { type: 'image/png' });
    const fd = new FormData();
    fd.append('model', IMAGE_MODEL()); fd.append('prompt', prompt); fd.append('size', size);
    fd.append('image', png(image), 'page.png');
    if (mask) fd.append('mask', png(mask), 'mask.png');
    const r = await fetch('https://api.openai.com/v1/images/edits', { method: 'POST', headers: { Authorization: `Bearer ${key}` }, body: fd });
    const j = await r.json();
    if (!r.ok) return openaiFail(r.status, j);
    return json({ b64: j.data?.[0]?.b64_json ?? '' });
  } catch {
    return fail('network', 502);
  }
});

function openaiFail(status: number, j: { error?: { code?: string; message?: string } }) {
  const c = `${j?.error?.code ?? ''} ${j?.error?.message ?? ''}`.toLowerCase();
  if (c.includes('policy') || c.includes('safety') || c.includes('moderation')) return fail('refused', 400);
  if (status === 401 || status === 403) return fail('bad_key', 502);
  if (status === 429) return fail(c.includes('quota') || c.includes('billing') ? 'quota' : 'busy', 429);
  return fail('openai', 502);
}
