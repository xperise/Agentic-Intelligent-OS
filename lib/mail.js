// Gửi email cho bản web: đọc cấu hình từ Supabase (bằng khoá service role, chỉ có ở máy chủ),
// gửi qua SMTP (nodemailer) hoặc Resend API, ghi nhật ký, giới hạn tần suất.
import nodemailer from 'nodemailer';

const URL_ = () => process.env.SUPABASE_URL;
const ANON = () => process.env.SUPABASE_ANON_KEY;
const SERVICE = () => process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_SECRET_KEY || '';
export const hasService = () => !!SERVICE();

export class MailError extends Error {
  constructor(code, message, status) { super(message); this.code = code; this.status = status || 400; }
}

async function sb(path, opts = {}) {
  const r = await fetch(URL_() + path, {
    ...opts,
    headers: { apikey: SERVICE(), authorization: 'Bearer ' + SERVICE(), 'content-type': 'application/json', ...(opts.headers || {}) }
  });
  const text = await r.text();
  let body = null; try { body = text ? JSON.parse(text) : null; } catch (e) { body = text; }
  if (!r.ok) throw Object.assign(new Error((body && (body.msg || body.message || body.error_description || body.error)) || ('Supabase ' + r.status)), { status: r.status, body });
  return body;
}

export async function authUser(req) {
  const h = req.headers.authorization || '';
  const token = h.startsWith('Bearer ') ? h.slice(7) : '';
  if (!token || token === 'undefined') return null;
  const r = await fetch(URL_() + '/auth/v1/user', { headers: { authorization: 'Bearer ' + token, apikey: ANON() } });
  if (!r.ok) return null;
  const u = await r.json();
  let prof = null;
  try { const rows = await sb('/rest/v1/profiles?select=id,name,email,is_admin&auth_id=eq.' + encodeURIComponent(u.id)); prof = rows && rows[0]; } catch (e) { prof = null; }
  return { id: u.id, email: u.email, name: (prof && prof.name) || (u.user_metadata && u.user_metadata.name) || u.email, isAdmin: !!(prof && prof.is_admin), profileId: prof && prof.id };
}

export async function getSettings() {
  const rows = await sb('/rest/v1/mail_settings?select=*&id=eq.1');
  const s = rows && rows[0];
  if (!s) return null;
  const ok = (s.provider === 'smtp' && s.smtp_host && s.smtp_pass) || (s.provider === 'resend' && s.resend_key);
  return ok && s.from_email ? s : null;
}

export async function logMail(e) {
  try { await sb('/rest/v1/mail_log', { method: 'POST', headers: { prefer: 'return=minimal' }, body: JSON.stringify(e) }); } catch (err) { console.error('mail_log', err.message); }
}

async function countSince(minutes, filter) {
  const since = new Date(Date.now() - minutes * 60000).toISOString();
  let q = '/rest/v1/mail_log?select=id&status=eq.sent&at=gte.' + encodeURIComponent(since);
  if (filter) q += '&' + filter;
  const r = await fetch(URL_() + q, { headers: { apikey: SERVICE(), authorization: 'Bearer ' + SERVICE(), prefer: 'count=exact', range: '0-0' } });
  const cr = r.headers.get('content-range') || '';
  const n = parseInt(cr.split('/')[1], 10);
  return Number.isFinite(n) ? n : 0;
}

export async function checkLimits(settings, toEmail, kind) {
  const hourly = await countSince(60);
  if (hourly >= (settings.hourly_limit || 120)) throw new MailError('rate_limited', 'Đã gửi tối đa ' + settings.hourly_limit + ' email trong 1 giờ (giới hạn trong Cấu hình email). Thử lại sau.', 429);
  if (toEmail && kind !== 'customer') {
    const e = encodeURIComponent(String(toEmail).toLowerCase());
    if (await countSince(1, 'to_email=eq.' + e) >= 1) throw new MailError('too_soon', 'Vừa gửi email tới địa chỉ này. Đợi 1 phút rồi thử lại.', 429);
    if (await countSince(60, 'to_email=eq.' + e) >= 6) throw new MailError('too_many', 'Địa chỉ này đã nhận nhiều email trong 1 giờ. Thử lại sau.', 429);
  }
}

const fromHeader = (s) => (s.from_name ? '"' + String(s.from_name).replace(/"/g, '') + '" <' + s.from_email + '>' : s.from_email);

// msg: { to:[], cc:[], subject, html, text, replyTo, attachments:[{filename, content(base64), mimeType, inline, contentId}] }
export async function sendMail(s, msg) {
  const atts = (msg.attachments || []).map((a) => ({ filename: a.filename, content: a.content, mimeType: a.mimeType || 'application/octet-stream', inline: !!a.inline, contentId: a.contentId }));
  if (s.provider === 'resend') {
    const r = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { authorization: 'Bearer ' + s.resend_key, 'content-type': 'application/json' },
      body: JSON.stringify({
        from: fromHeader(s), to: msg.to, cc: msg.cc && msg.cc.length ? msg.cc : undefined, reply_to: msg.replyTo || s.reply_to || undefined,
        subject: msg.subject, html: msg.html, text: msg.text,
        attachments: atts.length ? atts.map((a) => ({ filename: a.filename, content: a.content, content_type: a.mimeType, content_id: a.inline ? a.contentId : undefined })) : undefined
      })
    });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new MailError('send_failed', 'Resend báo lỗi: ' + (j.message || j.error || r.status), 502);
    return { id: j.id || '' };
  }
  const port = Number(s.smtp_port) || 465;
  const t = nodemailer.createTransport({
    host: s.smtp_host, port, secure: s.smtp_secure == null ? port === 465 : !!s.smtp_secure,
    auth: { user: s.smtp_user || s.from_email, pass: s.smtp_pass },
    connectionTimeout: 15000, greetingTimeout: 15000, socketTimeout: 30000
  });
  try {
    const info = await t.sendMail({
      from: fromHeader(s), to: msg.to, cc: msg.cc && msg.cc.length ? msg.cc : undefined, replyTo: msg.replyTo || s.reply_to || undefined,
      subject: msg.subject, html: msg.html, text: msg.text,
      attachments: atts.map((a) => ({ filename: a.filename, content: Buffer.from(a.content, 'base64'), contentType: a.mimeType, cid: a.inline ? a.contentId : undefined, contentDisposition: a.inline ? 'inline' : 'attachment' }))
    });
    return { id: info.messageId || '' };
  } catch (e) {
    const m = String(e && (e.response || e.message) || e);
    const hint = /auth|535|534|username and password/i.test(m) ? ' (sai tài khoản hoặc mật khẩu SMTP; với Gmail/Google Workspace phải dùng mật khẩu ứng dụng)'
      : /timeout|ECONNREFUSED|ENOTFOUND|ETIMEDOUT/i.test(m) ? ' (không kết nối được máy chủ SMTP: kiểm tra host và cổng)' : '';
    throw new MailError('send_failed', 'Máy chủ mail báo lỗi: ' + m.slice(0, 300) + hint, 502);
  } finally { try { t.close(); } catch (e) { /* bỏ qua */ } }
}

export async function generateLink(type, email, redirectTo, data) {
  const body = { type, email, redirect_to: redirectTo };
  if (data) body.data = data;
  const r = await sb('/auth/v1/admin/generate_link', { method: 'POST', body: JSON.stringify(body) });
  const link = r && (r.action_link || (r.properties && r.properties.action_link));
  if (!link) throw new Error('Không tạo được link đăng nhập');
  return link;
}

/* ---------- mẫu thư hệ thống (tiếng Việt) ---------- */
const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export function systemMail({ origin, title, intro, button, link, foot }) {
  const html = '<!doctype html><html><body style="margin:0;background:#f4f5f7;font-family:Arial,Helvetica,sans-serif;color:#1f2328">'
    + '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f4f5f7;padding:24px 12px"><tr><td align="center">'
    + '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;background:#fff;border:1px solid #e3e5e8;border-radius:16px">'
    + '<tr><td style="padding:24px 28px 8px"><img src="' + esc(origin) + '/img/xperise-logo.png" alt="xperise" width="120" style="display:block"></td></tr>'
    + '<tr><td style="padding:8px 28px 0"><h1 style="margin:0 0 12px;font-size:20px;line-height:28px">' + esc(title) + '</h1>'
    + '<p style="margin:0 0 20px;font-size:14px;line-height:22px;color:#4b5563">' + intro + '</p>'
    + '<a href="' + esc(link) + '" style="display:inline-block;background:#0f766e;color:#fff;text-decoration:none;font-weight:bold;font-size:14px;padding:12px 20px;border-radius:10px">' + esc(button) + '</a>'
    + '<p style="margin:20px 0 0;font-size:12px;line-height:18px;color:#6b7280">Nếu nút không bấm được, mở link sau:<br><a href="' + esc(link) + '" style="color:#0f766e;word-break:break-all">' + esc(link) + '</a></p>'
    + '<p style="margin:16px 0 24px;font-size:12px;line-height:18px;color:#6b7280">' + (foot || 'Link chỉ dùng được một lần và hết hạn sau một thời gian ngắn. Nếu bạn không yêu cầu, hãy bỏ qua email này.') + '</p>'
    + '</td></tr></table></td></tr></table></body></html>';
  const text = title + '\n\n' + intro.replace(/<[^>]+>/g, '') + '\n\n' + button + ': ' + link + '\n';
  return { html, text };
}
