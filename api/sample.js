// Gọi Claude (Anthropic Messages API) thay cho window.claude.use('sample') của artifact.
// Khoá ANTHROPIC_API_KEY chỉ nằm ở máy chủ. Chỉ người đã đăng nhập Supabase mới gọi được.
export const config = { maxDuration: 300 };

const MODELS = {
  quick: process.env.MODEL_QUICK || 'claude-haiku-5-5',
  default: process.env.MODEL_DEFAULT || 'claude-sonnet-5-5',
  complex: process.env.MODEL_COMPLEX || 'claude-opus-5-5'
};
const MAX_TOKENS = Number(process.env.MAX_TOKENS || 16000);

async function authUser(req) {
  const h = req.headers.authorization || '';
  const token = h.startsWith('Bearer ') ? h.slice(7) : '';
  if (!token || token === 'undefined') return null;
  const r = await fetch(process.env.SUPABASE_URL + '/auth/v1/user', {
    headers: { authorization: 'Bearer ' + token, apikey: process.env.SUPABASE_ANON_KEY }
  });
  return r.ok ? r.json() : null;
}

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Chỉ nhận POST' });
  if (!process.env.ANTHROPIC_API_KEY) return res.status(500).json({ code: 'not_configured', error: 'Máy chủ chưa có ANTHROPIC_API_KEY' });
  const u = await authUser(req).catch(() => null);
  if (!u || !u.id) return res.status(401).json({ code: 'unauthenticated', error: 'Cần đăng nhập' });

  const body = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : (req.body || {});
  const { tier, system, messages, tools } = body;
  if (!Array.isArray(messages) || !messages.length) return res.status(400).json({ error: 'Thiếu messages' });

  const payload = {
    model: MODELS[tier] || MODELS.default,
    max_tokens: MAX_TOKENS,
    messages,
    metadata: { user_id: u.id }
  };
  if (system) payload.system = system;
  if (Array.isArray(tools) && tools.length) payload.tools = tools;

  try {
    const r = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-api-key': process.env.ANTHROPIC_API_KEY,
        'anthropic-version': '2023-06-01'
      },
      body: JSON.stringify(payload)
    });
    const j = await r.json();
    if (!r.ok) {
      const msg = (j && j.error && j.error.message) || ('Anthropic API lỗi ' + r.status);
      return res.status(r.status === 429 ? 429 : 502).json({ code: (j && j.error && j.error.type) || 'ai_error', error: msg });
    }
    return res.status(200).json({ content: j.content, stop_reason: j.stop_reason, usage: j.usage, model: j.model });
  } catch (e) {
    return res.status(502).json({ code: 'ai_error', error: String((e && e.message) || e) });
  }
}
