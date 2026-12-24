// /api/mlx-send — gửi bảng kê taxi MLX qua API gửi email của admin.
// Trang chỉ gửi mã bảng kê và file Excel. Người nhận, CC và mẫu thư do admin giữ theo từng công ty (corporate_id), web không quyết định.
// action: status (đã gắn API chưa) · send { doc, id, file (base64), resend }.
//
// GẮN API: đặt MLX_MAIL_API_URL và MLX_MAIL_API_KEY trên Vercel, rồi sửa callApi() bên dưới cho khớp địa chỉ, tên trường và kết quả trả về của API thật.
// Chưa đặt MLX_MAIL_API_URL thì status trả configured: false, trang khoá nút gửi và không có gì được gửi.
import { MailError, authUser } from '../lib/mail.js';
import { sb } from '../lib/gate.js';

export const config = { maxDuration: 60 };
const URL_ = () => process.env.MLX_MAIL_API_URL || '';
const low = (e) => String(e || '').trim().toLowerCase();

/* p: { request_id, corporate_id, company_name, period 'YYYY-MM', amount, file_name, file_base64, resend } → { id } hoặc ném lỗi */
async function callApi(p) {
  const headers = { 'content-type': 'application/json' }; if (process.env.MLX_MAIL_API_KEY) headers.authorization = 'Bearer ' + process.env.MLX_MAIL_API_KEY;
  let r;
  try { r = await fetch(URL_(), { method: 'POST', headers, body: JSON.stringify(p), signal: AbortSignal.timeout(50000) }); }
  catch (e) { throw new MailError('mail_api_unknown', 'API gửi email không trả lời, chưa rõ đã gửi hay chưa. Kiểm tra trên admin trước khi gửi lại.', 504); }
  const t = await r.text(); let j = {}; try { j = JSON.parse(t); } catch (e) { /* không phải JSON */ }
  if (!r.ok || j.ok === false || j.success === false) throw new MailError('mail_api_error', String(j.message || j.error || 'API gửi email báo lỗi ' + r.status).slice(0, 300), 502);
  return { id: String(j.id || j.message_id || '') };
}

async function docOf(path) { const rows = await sb('/rest/v1/docs?select=data&path=eq.' + encodeURIComponent(path)); return rows && rows[0] ? rows[0].data || {} : null; }
async function mayUse(u) {
  if (u.isAdmin) return true; const wf = await docOf('mlxwf/main'); if (!wf) return false; const me = (p) => (!!p.uid && p.uid === u.profileId) || (!!p.email && low(p.email) === low(u.email));
  return (!!wf.createdBy && wf.createdBy === u.profileId) || (wf.admins || []).includes(u.profileId) || (wf.adminEmails || []).some((e) => low(e) === low(u.email)) || ((((wf.roles || {}).cs || {}).people) || []).some(me);
}

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Chỉ nhận POST' });
  try {
    const b = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : (req.body || {});
    const u = await authUser(req); if (!u) throw new MailError('unauthenticated', 'Cần đăng nhập.', 401);
    if (b.action === 'status') return res.status(200).json({ configured: !!URL_() });
    if (b.action !== 'send') throw new MailError('bad_action', 'Thao tác không hỗ trợ.', 400);
    if (!URL_()) throw new MailError('not_configured', 'Chưa gắn API gửi email.', 503);
    if (!(await mayUse(u))) throw new MailError('forbidden', 'Bạn chưa có vai trò trong workflow Bảng kê taxi MLX.', 403);
    if (!/^[A-Za-z0-9_-]{1,80}$/.test(String(b.doc || '')) || !/^[A-Za-z0-9-]{1,80}$/.test(String(b.id || '')) || !b.file) throw new MailError('bad_input', 'Thiếu bảng kê cần gửi.', 400);
    /* công ty nhận lấy từ lịch sử đã lưu, không lấy từ trình duyệt */
    const d = await docOf('mlxls/' + b.doc), r = d && Object.prototype.hasOwnProperty.call(d, b.id) ? d[b.id] : null;
    if (!r) throw new MailError('not_found', 'Không thấy bảng kê này trong lịch sử.', 404);
    if (!r.ad) throw new MailError('no_corporate', 'Khách này chưa có trên admin nên chưa gửi tự động được.', 400);
    if (r.m && !b.resend) throw new MailError('already_sent', 'Bảng kê này đã gửi trước đó. Tải lại trang để xem.', 409);
    const o = await callApi({ request_id: b.id, corporate_id: r.ad, company_name: r.ten, period: r.ky, amount: r.pay, file_name: r.file, file_base64: String(b.file), resend: !!b.resend });
    return res.status(200).json({ ok: true, id: o.id });
  } catch (e) {
    return res.status(e.status || 500).json({ code: e.code || 'mlx_send_error', error: e.status ? e.message : 'Lỗi máy chủ khi gửi bảng kê.' });
  }
}
