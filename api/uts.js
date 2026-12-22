// /api/uts — cầu nối bản web tới Uts MCP (dữ liệu back-office, chỉ đọc) thay cho connector của claude.ai.
// Cấu hình trên Vercel: UTS_MCP_URL (địa chỉ máy chủ MCP, kiểu Streamable HTTP) và UTS_MCP_TOKEN (khoá, gửi dạng Bearer; bỏ trống nếu máy chủ không cần).
// Chỉ người đã đăng nhập (hoặc worker có x-worker-secret, để kiểm tra); chỉ các công cụ chỉ đọc trong ALLOW. tool '__list' trả danh sách công cụ máy chủ MCP đang có.
import { MailError, authUser } from '../lib/mail.js';

export const config = { maxDuration: 60 };
const ALLOW = new Set(['corporate_terms', 'corporate_pricing', 'corporate_statement_periods', 'flight_statement', 'hotel_statement',
  'mobility_statement', 'ride_report', 'list_corporates', 'list_ride_partners']);

let sess = null; // mã phiên MCP giữ giữa các lần gọi trong cùng một instance
async function rpc(url, token, body, sid) {
  const headers = { 'content-type': 'application/json', accept: 'application/json, text/event-stream' };
  if (token) headers.authorization = 'Bearer ' + token;
  if (sid) headers['mcp-session-id'] = sid;
  const r = await fetch(url, { method: 'POST', headers, body: JSON.stringify(body) });
  const ns = r.headers.get('mcp-session-id');
  const text = await r.text();
  if (!r.ok) throw new MailError('uts_http', 'Uts MCP trả lỗi ' + r.status + ': ' + text.slice(0, 200), 502);
  if (!text) return { sid: ns || sid, msg: null };
  // trả JSON thẳng hoặc luồng SSE (các dòng "data: {...}")
  let msg = null;
  if (/^\s*[{[]/.test(text)) msg = JSON.parse(text);
  else for (const line of text.split('\n')) { const m = /^data:\s*(.*)$/.exec(line); if (m && m[1].trim()) { try { const j = JSON.parse(m[1]); if (j.id === body.id) msg = j; } catch (e) { /* bỏ dòng hỏng */ } } }
  return { sid: ns || sid, msg };
}
async function session(url, token) {
  if (sess) return sess;
  const a = await rpc(url, token, { jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-03-26', capabilities: {}, clientInfo: { name: 'hdbk-web', version: '1' } } });
  await rpc(url, token, { jsonrpc: '2.0', method: 'notifications/initialized' }, a.sid).catch(() => {});
  sess = a.sid || ''; return sess;
}
async function mcpCall(method, params) {
  const url = process.env.UTS_MCP_URL; const token = process.env.UTS_MCP_TOKEN || '';
  if (!url) throw new MailError('uts_not_configured', 'Bản web chưa cấu hình Uts MCP (thiếu UTS_MCP_URL trên Vercel).', 503);
  for (let attempt = 0; attempt < 2; attempt++) {
    const sid = await session(url, token);
    try { const { msg } = await rpc(url, token, { jsonrpc: '2.0', id: 3, method, params: params || {} }, sid); if (!msg) throw new MailError('uts_empty', 'Uts MCP không trả kết quả', 502); if (msg.error) throw new MailError('uts_error', String(msg.error.message || 'Uts MCP lỗi'), 502); return msg.result || {}; }
    catch (e) { if (attempt === 0 && /40[04]/.test(String(e.message))) { sess = null; continue; } throw e; }
  }
}
async function callTool(tool, input) {
  const url = process.env.UTS_MCP_URL; const token = process.env.UTS_MCP_TOKEN || '';
  if (!url) throw new MailError('uts_not_configured', 'Bản web chưa cấu hình Uts MCP (thiếu UTS_MCP_URL trên Vercel). Tải file gốc thay thế, hoặc dùng bản claude.ai.', 503);
  for (let attempt = 0; attempt < 2; attempt++) {
    const sid = await session(url, token);
    try {
      const { msg } = await rpc(url, token, { jsonrpc: '2.0', id: 2, method: 'tools/call', params: { name: tool, arguments: input || {} } }, sid);
      if (!msg) throw new MailError('uts_empty', 'Uts MCP không trả kết quả', 502);
      if (msg.error) throw new MailError('uts_error', String(msg.error.message || 'Uts MCP lỗi'), 502);
      const r = msg.result || {}; const t = ((r.content || []).find((c) => c.type === 'text') || {}).text;
      if (r.isError) throw new MailError('uts_tool_error', String(t || 'Uts MCP lỗi').slice(0, 300), 400);
      if (r.structuredContent) return r.structuredContent;
      try { return JSON.parse(t); } catch (e) { return { text: t }; }
    } catch (e) { if (attempt === 0 && /40[04]/.test(String(e.message))) { sess = null; continue; } throw e; }
  }
}

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Chỉ nhận POST' });
  const body = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : (req.body || {});
  try {
    const worker = !!process.env.GATE_WORKER_SECRET && (req.headers || {})['x-worker-secret'] === process.env.GATE_WORKER_SECRET;
    const u = worker ? null : await authUser(req);
    if (!worker && !u) throw new MailError('unauthenticated', 'Cần đăng nhập.', 401);
    const tool = String(body.tool || '');
    if (tool === '__list') { const r = await mcpCall('tools/list'); return res.status(200).json({ payload: { tools: (r.tools || []).map((t) => ({ name: t.name, allowed: ALLOW.has(t.name), description: String(t.description || '').slice(0, 400), input: Object.keys(((t.inputSchema || {}).properties) || {}) })) } }); }
    if (!ALLOW.has(tool)) throw new MailError('unsupported_tool', 'Công cụ không được phép: ' + tool, 400);
    const out = await callTool(tool, body.input || {});
    return res.status(200).json({ payload: out });
  } catch (e) {
    const st = e.status || 500; return res.status(st).json({ code: e.code || 'uts_error', error: e.message || 'Lỗi Uts' });
  }
}
