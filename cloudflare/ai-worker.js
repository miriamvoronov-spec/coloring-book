/**
 * Miriam's Coloring Books: the app's door to OpenAI, as a Cloudflare Worker.
 * Paste this whole file into the Worker editor (Cloudflare → Workers → Edit code).
 *
 * The OpenAI key is a Worker secret named OPENAI_API_KEY. It never reaches the app.
 *  - Only people signed in to the app may call it (their session is checked with Supabase).
 *  - Each person has a daily limit, counted in Supabase (supabase/ai.sql).
 *
 * Optional Worker variables: AI_DAILY_IMAGES (30), AI_DAILY_TEXTS (200),
 * AI_ALLOWED_EMAILS (comma separated; empty = everyone signed in),
 * OPENAI_IMAGE_MODEL (gpt-image-1), OPENAI_TEXT_MODEL (gpt-5-mini).
 */
const SUPABASE_URL = 'https://yeapzbqwncxmpkucafli.supabase.co';
const SUPABASE_KEY = 'sb_publishable_BnGJ07fksSG7o8SKd0MJkQ_vobNNJya'; // public by design

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });
const fail = (code, status) => json({ error: code }, status);
const SIZES = new Set(['1024x1024', '1024x1536', '1536x1024', 'auto']);
const MAX_PROMPT = 8000;
const MAX_IMAGE_B64 = 12 * 1024 * 1024;

export default {
  async fetch(req, env) {
    if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
    if (req.method !== 'POST') return fail('method', 405);
    const key = env.OPENAI_API_KEY;
    if (!key) return fail('no_key', 503);

    // who is asking: her app session, checked by Supabase
    const token = (req.headers.get('Authorization') || '').replace(/^Bearer\s+/i, '');
    if (!token) return fail('signin', 401);
    const sbh = { apikey: SUPABASE_KEY, Authorization: `Bearer ${token}` };
    const ur = await fetch(`${SUPABASE_URL}/auth/v1/user`, { headers: sbh });
    if (!ur.ok) return fail('signin', 401);
    const user = await ur.json();
    const allowed = String(env.AI_ALLOWED_EMAILS || '').split(',').map((s) => s.trim().toLowerCase()).filter(Boolean);
    if (allowed.length && !allowed.includes(String(user.email || '').toLowerCase())) return fail('not_allowed', 403);

    let body;
    try { body = await req.json(); } catch { return fail('bad_request', 400); }
    const action = String(body.action || '');
    const kind = action === 'text' ? 'texts' : action === 'image' || action === 'edit' ? 'images' : null;
    if (!kind) return fail('bad_request', 400);

    // daily limit (counted before the call)
    const limits = { images: Number(env.AI_DAILY_IMAGES || 30), texts: Number(env.AI_DAILY_TEXTS || 200) };
    const cr = await fetch(`${SUPABASE_URL}/rest/v1/rpc/ai_count_me`, { method: 'POST', headers: { ...sbh, 'Content-Type': 'application/json' }, body: JSON.stringify({ p_kind: kind }) });
    if (!cr.ok) return fail('setup', 500); // supabase/ai.sql was not run yet
    if (Number(await cr.json()) > limits[kind]) return fail('daily_limit', 429);

    const prompt = String(body.prompt || '').slice(0, MAX_PROMPT);
    if (!prompt) return fail('bad_request', 400);
    const size = SIZES.has(String(body.size)) ? String(body.size) : '1024x1536';
    const imageModel = env.OPENAI_IMAGE_MODEL || 'gpt-image-1';
    const textModel = env.OPENAI_TEXT_MODEL || 'gpt-5-mini';
    const oa = { Authorization: `Bearer ${key}` };

    try {
      if (action === 'text') {
        const r = await fetch('https://api.openai.com/v1/responses', {
          method: 'POST', headers: { ...oa, 'Content-Type': 'application/json' },
          body: JSON.stringify({
            model: textModel, input: prompt,
            ...(/^(gpt-5|o\d)/.test(textModel) ? { reasoning: { effort: 'low' } } : {}),
            ...(body.json ? { text: { format: { type: 'json_object' } } } : {}),
          }),
        });
        const j = await r.json();
        if (!r.ok) return openaiFail(r.status, j);
        const text = j.output_text ?? (j.output || []).flatMap((o) => o.content || []).map((c) => c.text || '').join('');
        return json({ text });
      }
      if (action === 'image') {
        const r = await fetch('https://api.openai.com/v1/images/generations', {
          method: 'POST', headers: { ...oa, 'Content-Type': 'application/json' },
          body: JSON.stringify({ model: imageModel, prompt, size, n: 1 }),
        });
        const j = await r.json();
        if (!r.ok) return openaiFail(r.status, j);
        return json({ b64: j.data?.[0]?.b64_json ?? '' });
      }
      const image = String(body.image || ''), mask = String(body.mask || '');
      if (!image || image.length > MAX_IMAGE_B64 || mask.length > MAX_IMAGE_B64) return fail('bad_request', 400);
      const png = (b64) => new Blob([Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))], { type: 'image/png' });
      const fd = new FormData();
      fd.append('model', imageModel); fd.append('prompt', prompt); fd.append('size', size);
      fd.append('image', png(image), 'page.png');
      if (mask) fd.append('mask', png(mask), 'mask.png');
      const r = await fetch('https://api.openai.com/v1/images/edits', { method: 'POST', headers: oa, body: fd });
      const j = await r.json();
      if (!r.ok) return openaiFail(r.status, j);
      return json({ b64: j.data?.[0]?.b64_json ?? '' });
    } catch {
      return fail('network', 502);
    }
  },
};

function openaiFail(status, j) {
  const c = `${j?.error?.code ?? ''} ${j?.error?.message ?? ''}`.toLowerCase();
  if (c.includes('policy') || c.includes('safety') || c.includes('moderation')) return fail('refused', 400);
  if (status === 401 || status === 403) return fail('bad_key', 502);
  if (status === 429) return fail(c.includes('quota') || c.includes('billing') ? 'quota' : 'busy', 429);
  return fail('openai', 502);
}
