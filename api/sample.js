// Gọi mô hình AI thay cho window.claude.use('sample') của artifact.
// Hỗ trợ Anthropic (Claude) hoặc OpenAI (GPT). Khoá API chỉ nằm ở máy chủ (biến môi trường Vercel).
// Chọn nhà cung cấp: AI_PROVIDER=anthropic|openai; không đặt thì dùng khoá nào có sẵn (ưu tiên Anthropic).
// Định dạng trao đổi với trình duyệt luôn là kiểu Anthropic Messages (content blocks); OpenAI được chuyển đổi qua lại.
export const config = { maxDuration: 300 };

const MAX_TOKENS = Number(process.env.MAX_TOKENS || 16000);
const PROVIDER = (process.env.AI_PROVIDER || (process.env.ANTHROPIC_API_KEY ? 'anthropic' : process.env.OPENAI_API_KEY ? 'openai' : '')).toLowerCase();

const MODELS = {
  anthropic: {
    quick: process.env.MODEL_QUICK || 'claude-haiku-5-5',
    default: process.env.MODEL_DEFAULT || 'claude-sonnet-5-5',
    complex: process.env.MODEL_COMPLEX || 'claude-opus-5-5'
  },
  openai: {
    quick: process.env.MODEL_QUICK || 'gpt-6-luna',
    default: process.env.MODEL_DEFAULT || 'gpt-6.1-terra',
    complex: process.env.MODEL_COMPLEX || 'gpt-6.2-astra'
  }
};

async function authUser(req) {
  const h = req.headers.authorization || '';
  const token = h.startsWith('Bearer ') ? h.slice(7) : '';
  if (!token || token === 'undefined') return null;
  const r = await fetch(process.env.SUPABASE_URL + '/auth/v1/user', {
    headers: { authorization: 'Bearer ' + token, apikey: process.env.SUPABASE_ANON_KEY }
  });
  return r.ok ? r.json() : null;
}

/* ---------- Anthropic ---------- */
async function callAnthropic({ model, system, messages, tools, userId }) {
  const payload = { model, max_tokens: MAX_TOKENS, messages, metadata: { user_id: userId } };
  if (system) payload.system = system;
  if (tools && tools.length) payload.tools = tools;
  const r = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-api-key': process.env.ANTHROPIC_API_KEY, 'anthropic-version': '2023-06-01' },
    body: JSON.stringify(payload)
  });
  const j = await r.json();
  if (!r.ok) throw Object.assign(new Error((j.error && j.error.message) || 'Anthropic API lỗi ' + r.status), { status: r.status, code: j.error && j.error.type });
  return { content: j.content, stop_reason: j.stop_reason, usage: j.usage, model: j.model };
}

/* ---------- OpenAI (Responses API) ----------
   Model có suy luận (vd gpt-6.x) không cho dùng function tools trên /v1/chat/completions, nên dùng /v1/responses.
   Chạy không lưu phía OpenAI (store: false); các mục suy luận được mã hoá trả về và gửi lại ở lượt sau
   (OpenAI yêu cầu gửi lại reasoning items cùng kết quả công cụ). Trình duyệt giữ chúng trong khối { type: 'openai_output' }. */
const blocks = (c) => (typeof c === 'string' ? [{ type: 'text', text: c }] : c || []);
function toResponsesInput(messages) {
  const input = [];
  for (const m of messages) {
    const bs = blocks(m.content);
    if (m.role === 'assistant') {
      const raw = bs.find((b) => b.type === 'openai_output');
      if (raw && Array.isArray(raw.items)) { raw.items.forEach((it) => input.push(it)); continue; }
      const text = bs.filter((b) => b.type === 'text').map((b) => b.text).join('');
      if (text) input.push({ role: 'assistant', content: text });
      bs.filter((b) => b.type === 'tool_use').forEach((b) => input.push({ type: 'function_call', call_id: b.id, name: b.name, arguments: JSON.stringify(b.input || {}) }));
      continue;
    }
    bs.filter((b) => b.type === 'tool_result').forEach((b) => input.push({ type: 'function_call_output', call_id: b.tool_use_id, output: typeof b.content === 'string' ? b.content : JSON.stringify(b.content) }));
    const parts = [];
    bs.forEach((b) => {
      if (b.type === 'text') parts.push({ type: 'input_text', text: b.text });
      else if (b.type === 'image' && b.source) parts.push({ type: 'input_image', image_url: b.source.type === 'url' ? b.source.url : 'data:' + b.source.media_type + ';base64,' + b.source.data });
    });
    if (parts.length) input.push({ role: 'user', content: parts });
  }
  return input;
}
async function callOpenAI({ model, system, messages, tools, userId }) {
  const payload = {
    model,
    input: toResponsesInput(messages),
    max_output_tokens: Number(process.env.OPENAI_MAX_OUTPUT_TOKENS || Math.max(MAX_TOKENS, 32000)),
    store: false,
    include: ['reasoning.encrypted_content'],
    user: userId
  };
  if (system) payload.instructions = typeof system === 'string' ? system : blocks(system).map((b) => b.text || '').join('\n');
  if (tools && tools.length) payload.tools = tools.map((t) => ({ type: 'function', name: t.name, description: t.description || '', parameters: t.input_schema || { type: 'object', properties: {} }, strict: false }));
  if (process.env.OPENAI_REASONING_EFFORT) payload.reasoning = { effort: process.env.OPENAI_REASONING_EFFORT };
  const r = await fetch('https://api.openai.com/v1/responses', {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: 'Bearer ' + process.env.OPENAI_API_KEY },
    body: JSON.stringify(payload)
  });
  const j = await r.json();
  if (!r.ok) throw Object.assign(new Error((j.error && j.error.message) || 'OpenAI API lỗi ' + r.status), { status: r.status, code: j.error && (j.error.code || j.error.type) });
  const out = Array.isArray(j.output) ? j.output : [];
  const content = [{ type: 'openai_output', items: out }];
  const text = out.filter((it) => it.type === 'message').flatMap((it) => it.content || []).filter((c) => c.type === 'output_text').map((c) => c.text).join('');
  if (text) content.push({ type: 'text', text });
  const calls = out.filter((it) => it.type === 'function_call');
  calls.forEach((c) => {
    let input = {};
    try { input = JSON.parse(c.arguments || '{}'); } catch (e) { input = {}; }
    content.push({ type: 'tool_use', id: c.call_id, name: c.name, input });
  });
  const stop = calls.length ? 'tool_use'
    : (j.status === 'incomplete' && j.incomplete_details && j.incomplete_details.reason === 'max_output_tokens') ? 'max_tokens' : 'end_turn';
  return { content, stop_reason: stop, usage: j.usage, model: j.model };
}

export default async function handler(req, res) {
  // GET: cho trang biết đang chạy nhà cung cấp và model nào (để hiện đúng nhãn). Không có thông tin bí mật.
  if (req.method === 'GET') return res.status(200).json({ provider: PROVIDER || null, models: PROVIDER ? MODELS[PROVIDER] : null });
  if (req.method !== 'POST') return res.status(405).json({ error: 'Chỉ nhận POST hoặc GET' });
  if (!PROVIDER || (PROVIDER === 'anthropic' && !process.env.ANTHROPIC_API_KEY) || (PROVIDER === 'openai' && !process.env.OPENAI_API_KEY)) {
    return res.status(500).json({ code: 'not_configured', error: 'Máy chủ chưa có khoá AI (ANTHROPIC_API_KEY hoặc OPENAI_API_KEY)' });
  }
  const u = await authUser(req).catch(() => null);
  if (!u || !u.id) return res.status(401).json({ code: 'unauthenticated', error: 'Cần đăng nhập' });

  const body = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : (req.body || {});
  const { tier, system, messages, tools } = body;
  if (!Array.isArray(messages) || !messages.length) return res.status(400).json({ error: 'Thiếu messages' });

  const set = MODELS[PROVIDER] || MODELS.anthropic;
  const args = { model: set[tier] || set.default, system, messages, tools, userId: u.id };
  try {
    const out = PROVIDER === 'openai' ? await callOpenAI(args) : await callAnthropic(args);
    return res.status(200).json(Object.assign(out, { provider: PROVIDER }));
  } catch (e) {
    return res.status(e.status === 429 ? 429 : 502).json({ code: e.code || 'ai_error', error: String(e.message || e) });
  }
}
