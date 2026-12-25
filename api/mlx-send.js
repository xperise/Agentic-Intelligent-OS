// /api/mlx-send — gửi bảng kê taxi MLX qua API gửi email của hệ thống UTS (notification-center).
// Trang chỉ gửi mã bảng kê và file Excel đã dựng. Người nhận (email chính, CC, BCC) do hệ thống giữ theo corporate_id; web không quyết định.
// Máy chủ gọi bằng tài khoản dịch vụ UTS (UTS_SERVICE_EMAIL / UTS_SERVICE_PASSWORD, phải là system admin). Xem lib/utssys.js › sendStatementEmail.
// action: status · recipients { doc, id } · send { doc, id, file (base64), resend }.
// Gửi xong máy chủ tự kiểm: tải lại file từ link trong email, so mã băm với file đã gửi, và xem file có tên công ty không. Ghi bảng mlx_send_log (không ghi link).
// MLX_MAIL_DISABLED=1 trên Vercel thì khoá gửi.
import { createHash } from 'crypto';
import { inflateRawSync } from 'zlib';
import { MailError, authUser } from '../lib/mail.js';
import { sb } from '../lib/gate.js';
import { configured, corporateEmails, sendStatementEmail } from '../lib/utssys.js';

export const config = { maxDuration: 60 };
const low = (e) => String(e || '').trim().toLowerCase();
const enabled = () => configured() && !process.env.MLX_MAIL_DISABLED;
const MAX = 10 * 1024 * 1024;

async function docOf(path) { const rows = await sb('/rest/v1/docs?select=data&path=eq.' + encodeURIComponent(path)); return rows && rows[0] ? rows[0].data || {} : null; }
async function mayUse(u) {
  if (u.isAdmin) return true; const wf = await docOf('mlxwf/main'); if (!wf) return false; const me = (p) => (!!p.uid && p.uid === u.profileId) || (!!p.email && low(p.email) === low(u.email));
  return (!!wf.createdBy && wf.createdBy === u.profileId) || (wf.admins || []).includes(u.profileId) || (wf.adminEmails || []).some((e) => low(e) === low(u.email)) || ((((wf.roles || {}).cs || {}).people) || []).some(me);
}
async function recOf(doc, id) {
  if (!/^[A-Za-z0-9_-]{1,80}$/.test(String(doc || '')) || !/^[A-Za-z0-9-]{1,80}$/.test(String(id || ''))) throw new MailError('bad_input', 'Thiếu bảng kê cần gửi.', 400);
  const d = await docOf('mlxls/' + doc), r = d && Object.prototype.hasOwnProperty.call(d, id) ? d[id] : null;
  if (!r) throw new MailError('not_found', 'Không thấy bảng kê này trong lịch sử.', 404);
  if (!r.ad) throw new MailError('no_corporate', 'Khách này chưa có trên admin nên chưa gửi tự động được.', 400);
  return r;
}
/* kỳ của bảng kê: tu/den nếu có, không thì chu kỳ MLX 26 → 25 của ky (YYYY-MM), như mlx-core periodRange:
   kỳ 12/2026 = 26/11/2026 → 25/12/2026 */
function periodOf(r) {
  const ok = (s) => /^\d{4}-\d{2}-\d{2}$/.test(String(s || ''));
  if (ok(r.tu) && ok(r.den)) return [r.tu, r.den];
  const m = /^(\d{4})-(\d{2})$/.exec(String(r.ky || '')); if (!m) throw new MailError('bad_period', 'Bảng kê chưa có kỳ (tháng) nên chưa gửi được.', 400);
  const d = (y, mo, day) => new Date(Date.UTC(y, mo, day)).toISOString().slice(0, 10);
  return [d(+m[1], +m[2] - 2, 26), d(+m[1], +m[2] - 1, 25)];
}
/* người nhận đã lưu trên hệ thống (chat-bot) — tên trường đọc mềm */
function emailsOf(j) {
  const d = (j && (j.data || j)) || {}; const o = Array.isArray(d) ? d[0] || {} : d;
  const arr = (v) => (Array.isArray(v) ? v : v ? String(v).split(/[,;\s]+/) : []).map((x) => (typeof x === 'string' ? x : (x && (x.email || x.address)) || '')).filter(Boolean);
  return { to: o.mainEmail || o.main_email || o.email || '', cc: arr(o.ccEmails || o.cc_emails || o.cc), bcc: arr(o.bccEmails || o.bcc_emails || o.bcc) };
}
/* đọc chữ trong file .xlsx (zip) để kiểm tên công ty */
function xlsxText(buf) {
  let e = buf.length - 22; while (e >= 0 && buf.readUInt32LE(e) !== 0x06054b50) e--; if (e < 0) return '';
  let p = buf.readUInt32LE(e + 16); const n = buf.readUInt16LE(e + 10); let out = '';
  for (let i = 0; i < n && buf.readUInt32LE(p) === 0x02014b50; i++) {
    const method = buf.readUInt16LE(p + 10), csize = buf.readUInt32LE(p + 20), fl = buf.readUInt16LE(p + 28), xl = buf.readUInt16LE(p + 30), cl = buf.readUInt16LE(p + 32), off = buf.readUInt32LE(p + 42);
    const name = buf.slice(p + 46, p + 46 + fl).toString();
    if (/^xl\/(sharedStrings|worksheets\/sheet\d+)\.xml$/.test(name)) { const lo = off + 30 + buf.readUInt16LE(off + 26) + buf.readUInt16LE(off + 28); const raw = buf.slice(lo, lo + csize); try { out += (method === 8 ? inflateRawSync(raw) : raw).toString('utf8'); } catch (er) { /* bỏ */ } }
    p += 46 + fl + xl + cl;
  }
  return out.replace(/<[^>]+>/g, ' ').replace(/&#x([0-9a-f]+);/gi, (m, h) => String.fromCodePoint(parseInt(h, 16))).replace(/&#(\d+);/g, (m, d) => String.fromCodePoint(+d)).replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&');
}
const norm = (s) => String(s || '').normalize('NFC').toLowerCase().replace(/\s+/g, ' ').trim();
/* sau khi gửi: tải file qua link trong email, so mã băm; xem file có tên công ty không */
async function verify(data, buf, r) {
  let link = 'no_url'; let company = 'skip';
  try {
    const page = new URL(String(data.url || '')); const fileUrl = page.searchParams.get('file_url');
    if (fileUrl) { const f = await fetch(fileUrl, { signal: AbortSignal.timeout(20000) }); if (!f.ok) link = 'http_' + f.status; else { const got = Buffer.from(await f.arrayBuffer()); link = createHash('sha256').update(got).digest('hex') === createHash('sha256').update(buf).digest('hex') ? 'match' : 'mismatch'; } }
  } catch (e) { link = 'error'; }
  try { const t = norm(xlsxText(buf)); company = t ? (t.includes(norm(r.ten)) ? 'has_name' : 'no_name') : 'unreadable'; } catch (e) { company = 'error'; }
  return { link, company };
}
async function logRow(row) { await sb('/rest/v1/mlx_send_log', { method: 'POST', headers: { prefer: 'return=minimal' }, body: JSON.stringify(row) }).catch(() => {}); }

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Chỉ nhận POST' });
  try {
    const b = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : (req.body || {});
    const worker = !!process.env.GATE_WORKER_SECRET && (req.headers || {})['x-worker-secret'] === process.env.GATE_WORKER_SECRET && ['status', 'recipients', 'probe', 'emails'].includes(b.action);
    const u = worker ? null : await authUser(req); if (!worker && !u) throw new MailError('unauthenticated', 'Cần đăng nhập.', 401);
    if (b.action === 'status') return res.status(200).json({ configured: enabled() });
    if (!enabled()) throw new MailError('not_configured', 'Chưa gắn API gửi email.', 503);
    if (!worker && !(await mayUse(u))) throw new MailError('forbidden', 'Bạn chưa có vai trò trong workflow Bảng kê taxi MLX.', 403);
    /* emails (chỉ máy chủ): người nhận đã lưu của một corporate_id, để chọn doanh nghiệp thử */
    if (b.action === 'emails') { const ids = [].concat(b.ids || []).slice(0, 30).map(String); const out = {}; await Promise.all(ids.map(async (cid) => { try { out[cid] = emailsOf(await corporateEmails(cid)); } catch (e) { out[cid] = { err: e.message }; } })); return res.status(200).json(out); }
    /* probe (chỉ máy chủ): gọi API với một doanh nghiệp không tồn tại để xem API đã bật và đủ cấu hình chưa — không có người nhận nên không gửi email nào */
    if (b.action === 'probe') {
      try { const d = await sendStatementEmail({ corporate_id: 'probe-khong-ton-tai-0000', corporate_name: 'Probe', file_name: 'probe.xlsx', file_base64: String(b.file || ''), date_from: '2026-11-26', date_to: '2026-12-25' }); return res.status(200).json({ probe: 'accepted', to: d.to || '' }); }
      catch (e) { return res.status(200).json({ probe: 'error', http: e.http || e.status || null, code: e.code, error: e.message }); }
    }
    const r = await recOf(b.doc, b.id);
    if (b.action === 'recipients') { const e = emailsOf(await corporateEmails(r.ad)); return res.status(200).json(Object.assign({ corporate_id: r.ad, company: r.ten }, e)); }
    if (b.action !== 'send') throw new MailError('bad_action', 'Thao tác không hỗ trợ.', 400);
    if (r.m && !b.resend) throw new MailError('already_sent', 'Bảng kê này đã gửi trước đó. Tải lại trang để xem.', 409);
    const b64 = String(b.file || '').replace(/^data:[^,]*,/, ''); const buf = Buffer.from(b64, 'base64');
    if (!buf.length) throw new MailError('bad_input', 'Thiếu file bảng kê.', 400);
    if (buf.length > MAX) throw new MailError('too_big', 'File bảng kê quá 10 MB.', 400);
    const [from, to] = periodOf(r); const sha = createHash('sha256').update(buf).digest('hex');
    const base = { by_profile: u.profileId || null, by_email: u.email || null, doc: b.doc, rid: b.id, corporate_id: r.ad, company: r.ten, date_from: from, date_to: to, file_name: r.file || null, file_bytes: buf.length, file_sha256: sha };
    let data;
    const fileName = String(r.file || (r.ten + '.xlsx')).slice(0, 150);
    try { data = await sendStatementEmail({ corporate_id: r.ad, corporate_name: r.ten, file_name: fileName, file_base64: b64, date_from: from, date_to: to }); }
    catch (e) { await logRow(Object.assign(base, { ok: false, http: e.http || e.status || null, error: e.message })); throw e; }
    const chk = await verify(data, buf, r);
    await logRow(Object.assign(base, { ok: true, http: data.http || 202, to_email: data.to || null, cc: data.cc || [], bcc: data.bcc || [], link_expires_at: data.link_expires_at || null, check_link: chk.link, check_company: chk.company }));
    return res.status(200).json({ ok: true, id: 'queued:' + sha.slice(0, 12), to: data.to || '', cc: data.cc || [], bcc: (data.bcc || []).length, link_expires_at: data.link_expires_at || null, check: chk });
  } catch (e) {
    return res.status(e.status || 500).json({ code: e.code || 'mlx_send_error', error: e.status ? e.message : 'Lỗi máy chủ khi gửi bảng kê.' });
  }
}
