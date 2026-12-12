# השרת של OpenAI ב-Cloudflare

המפתח של OpenAI נשמר רק כסוד ב-Cloudflare. הוא לא נמצא באפליקציה, לא במכשיר ולא בצ'אט.
רק מי שמחוברת לחשבון באפליקציה יכולה להשתמש בו, ויש מכסה יומית לכל חשבון (נספרת ב-Supabase).
אפשר לעשות הכול מהטלפון.

1. **מפתח ב-OpenAI:** platform.openai.com ← API keys ← Create new secret key ← שם `coloring-book` ← מעתיקים (מתחיל ב-`sk-`). מומלץ גם להגדיר תקרת הוצאה ב-Settings ← Limits.
2. **טבלת המכסה ב-Supabase:** SQL Editor ← New query ← מדביקים את כל `supabase/ai.sql` ← Run.
3. **יצירת ה-Worker:** dash.cloudflare.com ← Workers & Pages ← Create ← Start with Hello World ← שם: `coloring-ai` ← Deploy.
4. **הקוד:** Edit code ← מוחקים הכול ← מדביקים את כל `cloudflare/ai-worker.js` ← Deploy.
5. **המפתח כסוד:** ב-Worker ← Settings ← Variables and Secrets ← Add ← Type: **Secret**, ‏Name: `OPENAI_API_KEY`, ‏Value: המפתח ← Deploy.
6. **הכתובת:** מעתיקים את כתובת ה-Worker (בצורה `https://coloring-ai.xxxx.workers.dev`). היא לא סוד: שולחים אותה לקלוד כדי שתיכנס לאפליקציה, או מדביקים בהגדרות ← "🤖 יצירה עם OpenAI" ← "כתובת השרת ב-Cloudflare".

הגדרות רשות (Settings ← Variables, מסוג Text): `AI_DAILY_IMAGES` (30), ‏`AI_DAILY_TEXTS` (200), ‏`AI_ALLOWED_EMAILS` (רק החשבונות האלה), ‏`OPENAI_IMAGE_MODEL`, ‏`OPENAI_TEXT_MODEL`.
