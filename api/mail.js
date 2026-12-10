// /api/mail?action=send | auth-link | invite | test | status
//  send      : gửi email bảng kê cho khách (thay connector Gmail của claude.ai). Cần đăng nhập.
//  auth-link : gửi link đăng nhập / đặt lại mật khẩu (không cần đăng nhập, có giới hạn tần suất).
//  invite    : mời thành viên (cần đăng nhập).
//  test      : quản trị gửi thư thử tới chính mình.
// Chưa cấu hình email gửi đi (hoặc thiếu SUPABASE_SERVICE_ROLE_KEY): auth-link / invite trả { fallback: true }
// để trình duyệt dùng email có sẵn của Supabase như trước.
import { MailError, authUser, checkLimits, generateLink, getSettings, hasService, logMail, sendMail, systemMail } from '../lib/mail.js';

export const config = { maxDuration: 60 };
const EMAIL_RE = /^[^\s@,;]+@[^\s@,;]+\.[^\s@,;]+$/;
const list = (v) => (Array.isArray(v) ? v : String(v || '').split(/[\s,;]+/)).map((x) => String(x).trim()).filter(Boolean);

function originOf(req) {
  const host = req.headers['x-forwarded-host'] || req.headers.host;
  const proto = req.headers['x-forwarded-proto'] || 'https';
  return proto + '://' + host;
}

async function settingsOrNull() {
  if (!hasService()) return null;
  try { return await getSettings(); } catch (e) { console.error('mail settings', e.message); return null; }
}

async function linkFor(email, kind, origin, name) {
  const to = origin + '/';
  if (kind === 'recovery') return generateLink('recovery', email, to);
  try { return await generateLink('magiclink', email, to); }
  catch (e) {
    if (e.status === 404 || e.status === 422 || /not.?found/i.test(e.message)) return generateLink('invite', email, to, name ? { name } : undefined);
    throw e;
  }
}

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Chỉ nhận POST' });
  const action = String((req.query && req.query.action) || '');
  const body = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : (req.body || {});
  const origin = originOf(req);
  try {
    if (action === 'auth-link') {
      const email = String(body.email || '').trim().toLowerCase();
      const kind = body.kind === 'recovery' ? 'recovery' : 'login';
      if (!EMAIL_RE.test(email)) throw new MailError('bad_email', 'Email chưa hợp lệ.');
      const s = await settingsOrNull();
      if (!s || !s.auth_emails) return res.status(200).json({ fallback: true });
      await checkLimits(s, email, kind);
      let link;
      try { link = await linkFor(email, kind, origin, String(body.name || '').trim()); }
      catch (e) { if (kind === 'recovery') return res.status(200).json({ ok: true }); throw e; } // không lộ email có tồn tại hay không
      const m = kind === 'recovery'
        ? systemMail({ origin, title: 'Đặt lại mật khẩu', intro: 'Bấm nút bên dưới để đặt mật khẩu mới cho tài khoản <b>' + email + '</b> trên trang Hợp đồng &amp; Bảng kê.', button: 'Đặt mật khẩu mới', link })
        : systemMail({ origin, title: 'Đăng nhập Hợp đồng & Bảng kê', intro: 'Bấm nút bên dưới để đăng nhập bằng <b>' + email + '</b>. Vào xong, bạn đặt mật khẩu để lần sau chỉ cần email và mật khẩu.', button: 'Đăng nhập', link });
      const subject = kind === 'recovery' ? 'Đặt lại mật khẩu · Hợp đồng & Bảng kê' : 'Link đăng nhập · Hợp đồng & Bảng kê';
      try {
        const r = await sendMail(s, { to: [email], subject, ...m });
        await logMail({ kind, to_email: email, subject, status: 'sent', message_id: r.id });
      } catch (e) { await logMail({ kind, to_email: email, subject, status: 'error', error: e.message }); throw e; }
      return res.status(200).json({ ok: true });
    }

    const u = await authUser(req);
    if (!u) throw new MailError('unauthenticated', 'Cần đăng nhập.', 401);

    if (action === 'status') {
      if (!u.isAdmin) throw new MailError('forbidden', 'Chỉ quản trị.', 403);
      const s = await settingsOrNull();
      return res.status(200).json({ service: hasService(), configured: !!s });
    }

    if (action === 'invite') {
      const email = String(body.email || '').trim().toLowerCase();
      if (!EMAIL_RE.test(email)) throw new MailError('bad_email', 'Email chưa hợp lệ.');
      const s = await settingsOrNull();
      if (!s || !s.auth_emails) return res.status(200).json({ fallback: true });
      await checkLimits(s, email, 'invite');
      const link = await linkFor(email, 'login', origin, String(body.name || '').trim());
      const m = systemMail({ origin, title: 'Bạn được mời tham gia Hợp đồng & Bảng kê', intro: '<b>' + String(u.name).replace(/[<>&]/g, '') + '</b> mời bạn tham gia trang Hợp đồng &amp; Bảng kê của xperise. Bấm nút bên dưới để vào trang, sau đó đặt mật khẩu cho lần sau.', button: 'Nhận lời mời', link, foot: 'Link dùng được một lần. Hết hạn thì vào ' + origin + ' và chọn "Nhận link đăng nhập qua email".' });
      const subject = u.name + ' mời bạn tham gia Hợp đồng & Bảng kê';
      try {
        const r = await sendMail(s, { to: [email], subject, ...m });
        await logMail({ kind: 'invite', to_email: email, subject, status: 'sent', by_user: u.profileId || u.id, message_id: r.id });
      } catch (e) { await logMail({ kind: 'invite', to_email: email, subject, status: 'error', error: e.message, by_user: u.profileId || u.id }); throw e; }
      return res.status(200).json({ ok: true });
    }

    if (action === 'send' || action === 'test') {
      if (!hasService()) throw new MailError('mail_not_configured', 'Máy chủ chưa có SUPABASE_SERVICE_ROLE_KEY nên chưa gửi được email. Quản trị thêm khoá này trong Vercel.', 503);
      const s = await getSettings();
      if (!s) throw new MailError('mail_not_configured', 'Chưa cấu hình email gửi đi. Quản trị vào mục Cấu hình email để nhập địa chỉ gửi.', 503);
      let msg, kind;
      if (action === 'test') {
        if (!u.isAdmin) throw new MailError('forbidden', 'Chỉ quản trị mới gửi thư thử.', 403);
        kind = 'test';
        const m = systemMail({ origin, title: 'Thư thử từ Hợp đồng & Bảng kê', intro: 'Cấu hình email gửi đi đang hoạt động. Địa chỉ gửi: <b>' + s.from_email + '</b>.', button: 'Mở trang', link: origin + '/', foot: 'Bạn nhận thư này vì vừa bấm "Gửi thử" trong Cấu hình email.' });
        msg = { to: [u.email], subject: 'Thư thử · Cấu hình email gửi đi', ...m };
      } else {
        kind = 'customer';
        const to = list(body.to), cc = list(body.cc);
        const bad = to.concat(cc).filter((e) => !EMAIL_RE.test(e));
        if (!to.length) throw new MailError('bad_email', 'Thiếu email người nhận.');
        if (bad.length) throw new MailError('bad_email', 'Email chưa hợp lệ: ' + bad.join(', '));
        if (to.length + cc.length > 30) throw new MailError('bad_email', 'Tối đa 30 người nhận mỗi thư.');
        let inl = 0;
        const attachments = (body.attachments || []).map((a) => ({ filename: a.filename || 'file', content: String(a.content || ''), mimeType: a.mimeType, inline: !!a.inline, contentId: a.contentId || (a.inline ? 'att' + (++inl) : undefined) }));
        msg = { to, cc, subject: String(body.subject || '').slice(0, 300) || 'Bảng kê', html: body.htmlBody || undefined, text: body.body || undefined, replyTo: s.reply_to || u.email, attachments };
      }
      await checkLimits(s, null, kind);
      const toLog = msg.to.concat(msg.cc || []).join(', ');
      try {
        const r = await sendMail(s, msg);
        await logMail({ kind, to_email: toLog, subject: msg.subject, status: 'sent', by_user: u.profileId || u.id, message_id: r.id });
        return res.status(200).json({ id: r.id, threadId: '', from: s.from_email });
      } catch (e) {
        await logMail({ kind, to_email: toLog, subject: msg.subject, status: 'error', error: e.message, by_user: u.profileId || u.id });
        throw e;
      }
    }
    throw new MailError('bad_action', 'Thao tác không hợp lệ.');
  } catch (e) {
    const st = e instanceof MailError ? e.status : 500;
    if (!(e instanceof MailError)) console.error(e);
    return res.status(st).json({ code: e.code || 'error', error: e.message || String(e) });
  }
}
