// Thông báo phía máy chủ cho bản web (artifact ghi `notifs` trong trình duyệt, xem WEB-DEPLOY.md):
//  1. qua_han  : bảng kê sắp quá SLA ở bước duyệt → ghi notifs cho người của vai trò (mỗi lượt một lần).
//  2. mời      : email mới được thêm vào vai trò / người thiết lập của workflow mà chưa có tài khoản → tạo hồ sơ và gửi email mời.
//  3. email    : notifs có emailKind, người nhận chưa đọc sau EMAIL_DELAY_MS, prefs/<to>.email[emailKind] !== false → gửi email
//                (gom mọi tin chờ của một người thành một thư).
// Không gọi AI. Chạy mỗi phút qua /api/notif-worker (pg_cron).
import { sb, BOT_EMAIL } from './gate.js';
import { getSettings, sendMail, logMail, generateLink, systemMail, hasService } from './mail.js';

const REVIEWING = ['review', 'submitted', 'cao_ok', 'hod_ok'];
const atRole = (s) => (s.status === 'review' ? s.at : ({ submitted: 'cao', cao_ok: 'hod', hod_ok: 'ceo' })[s.status]);
const arrivedIso = (s) => ((s.approvals || []).filter((a) => a.act === 'nộp' || a.act === 'duyệt').pop() || {}).at || '';
const EMAIL_RE = /^[^\s@,;]+@[^\s@,;]+\.[^\s@,;]+$/;
export const EMAIL_DELAY_MS = 2 * 60000;   // người nhận đang mở trang và đọc ngay thì khỏi gửi email
const EMAIL_WINDOW_MS = 2 * 864e5;         // chỉ gửi email cho tin trong 2 ngày gần nhất
const KIND_LABEL = { cho_duyet: 'Có bảng kê chờ bạn duyệt', tra_ve: 'Hồ sơ của bạn bị trả về', qua_han: 'Việc sắp quá hạn' };

const fmt = (iso) => new Date(iso).toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh', hour: '2-digit', minute: '2-digit', day: '2-digit', month: '2-digit' });
const dmy = (s) => { const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(s || '')); return m ? m[3] + '/' + m[2] : ''; };
const stLabel = (s) => (s.code || s.customerName || 'Khách') + (s.from && s.to ? ' ' + dmy(s.from) + '–' + dmy(s.to) : '') + (s.version > 1 ? ' (bản ' + s.version + ')' : '');
const enc = encodeURIComponent;
const uid = () => (Date.now().toString(36) + Math.random().toString(36).slice(2, 10)).slice(0, 18);

async function loadCol(col, extra) {
  const rows = await sb('/rest/v1/docs?select=id,data&collection=eq.' + col + (extra || ''));
  return (rows || []).map((r) => Object.assign({ id: r.id }, r.data || {}));
}
const stepOfRole = (wf, r) => { for (const g of wf.stages || []) { if (!g || g.num !== 3) continue; const x = (g.steps || []).find((b) => b && b.approval && b.role === r); if (x) return x; } return null; };
// người của vai trò: uid, hoặc email đã có tài khoản
function roleProfiles(wf, r, byEmail) {
  const out = new Set();
  (((wf.roles || {})[r] || {}).people || []).forEach((p) => { if (p.uid) out.add(p.uid); else if (p.email && byEmail[String(p.email).toLowerCase()]) out.add(byEmail[String(p.email).toLowerCase()].id); });
  return [...out];
}

/* ---------- 1. sắp quá hạn ---------- */
// cảnh báo khi còn ít hơn min(2 giờ, 25% SLA); chỉ với hạn trong 7 ngày gần đây (khỏi báo dồn hồ sơ cũ)
export function dueInfo(wf, s, now) {
  if (!REVIEWING.includes(s.status)) return null;
  const r = atRole(s); const st = r && stepOfRole(wf, r); const sla = st && +st.sla; const since = arrivedIso(s);
  if (!sla || !since) return null;
  const due = Date.parse(since) + sla * 3600e3; const warn = Math.min(2 * 3600e3, sla * 3600e3 * 0.25);
  if (now < due - warn || now - due > 7 * 864e5) return null;
  return { r, due, since, code: st.code || '', over: now >= due };
}
async function overdue(profiles, now) {
  const byEmail = Object.fromEntries(profiles.filter((p) => p.email).map((p) => [p.email.toLowerCase(), p]));
  const wfs = Object.fromEntries((await loadCol('workflows')).map((w) => [w.id, w]));
  const sts = await loadCol('statements', '&data->>status=in.(' + REVIEWING.join(',') + ')');
  const rows = [];
  for (const s of sts) {
    const wf = wfs[s.wf]; if (!wf) continue;
    const d = dueInfo(wf, s, now); if (!d) continue;
    const key = s.id + '-' + d.r + '-' + Date.parse(d.since).toString(36);
    const t = 'Bảng kê ' + stLabel(s) + (d.over ? ' đã quá hạn' : ' sắp quá hạn') + ' ở bước duyệt của bạn (hạn ' + fmt(new Date(d.due).toISOString()) + ').';
    for (const to of roleProfiles(wf, d.r, byEmail)) {
      const id = 'qh-' + key + '-' + to;
      rows.push({ path: 'notifs/' + id, collection: 'notifs', id, data: { to, kind: 'qua_han', sid: s.id, wf: s.wf, t, at: new Date(now).toISOString(), read: false, by: null, emailKind: 'qua_han', due: new Date(d.due).toISOString() } });
    }
  }
  if (!rows.length) return 0;
  // id cố định: đã ghi rồi thì bỏ qua (mỗi lượt tới bước chỉ báo một lần)
  const made = await sb('/rest/v1/docs?on_conflict=path', { method: 'POST', headers: { prefer: 'resolution=ignore-duplicates,return=representation' }, body: JSON.stringify(rows) });
  return (made || []).length;
}

/* ---------- 2. mời người mới được thêm vào vai trò bằng email ---------- */
async function invites(profiles, origin, settings) {
  const have = new Set(profiles.filter((p) => p.email).map((p) => p.email.toLowerCase()));
  const done = new Set(((await sb('/rest/v1/role_invites?select=email')) || []).map((x) => x.email));
  const want = new Map();
  for (const w of await loadCol('workflows')) {
    Object.entries(w.roles || {}).forEach(([r, x]) => ((x && x.people) || []).forEach((p) => { if (p && p.email && !p.uid) want.set(String(p.email).toLowerCase(), { wf: w, role: r }); }));
    (w.adminEmails || []).forEach((e) => want.set(String(e).toLowerCase(), { wf: w, role: 'admin' }));
  }
  let n = 0;
  for (const [email, { wf, role }] of want) {
    if (n >= 10 || have.has(email) || done.has(email) || !EMAIL_RE.test(email)) continue;
    const by = profiles.find((p) => p.id === wf.createdBy) || {};
    const rec = { email, wf: wf.id, role, by_profile: by.id || null };
    // giữ chỗ trước để lần chạy song song không gửi trùng
    try { await sb('/rest/v1/role_invites', { method: 'POST', headers: { prefer: 'return=minimal' }, body: JSON.stringify(Object.assign({ status: 'pending' }, rec)) }); }
    catch (e) { continue; }
    n++;
    let status = 'sent', detail = '';
    try {
      await sb('/rest/v1/profiles', { method: 'POST', headers: { prefer: 'return=minimal' }, body: JSON.stringify({ id: 'inv_' + uid().slice(0, 14), email, invited_by: by.id || null, invited_at: new Date().toISOString() }) }).catch(() => {});
      if (settings && settings.auth_emails) {
        let link;
        try { link = await generateLink('magiclink', email, origin + '/'); } catch (e) { link = await generateLink('invite', email, origin + '/'); }
        const m = systemMail({ origin, title: 'Bạn được mời vào quy trình ' + (wf.name || ''), intro: '<b>' + String(by.name || 'Người thiết lập').replace(/[<>&]/g, '') + '</b> thêm bạn vào quy trình <b>' + String(wf.name || '').replace(/[<>&]/g, '') + '</b> trên trang Hợp đồng &amp; Bảng kê của xperise. Bấm nút bên dưới để vào trang, xem việc của mình và nhận vai trò.', button: 'Vào trang', link, foot: 'Link dùng được một lần. Hết hạn thì vào ' + origin + ' và chọn "Nhận link đăng nhập qua email".' });
        const subject = (by.name || 'xperise') + ' mời bạn vào quy trình ' + (wf.name || '');
        const r = await sendMail(settings, { to: [email], subject, ...m });
        await logMail({ kind: 'invite', to_email: email, subject, status: 'sent', by_user: by.id || null, message_id: r.id });
        detail = role;
      } else {
        // chưa cấu hình email gửi đi: dùng email mời có sẵn của Supabase
        await sb('/auth/v1/invite', { method: 'POST', body: JSON.stringify({ email, data: {}, redirect_to: origin + '/' }) });
        status = 'fallback'; detail = 'email mời của Supabase';
      }
    } catch (e) {
      status = 'error'; detail = String(e.message || e).slice(0, 300);
      await logMail({ kind: 'invite', to_email: email, subject: 'Mời vào quy trình', status: 'error', error: detail, by_user: by.id || null });
    }
    await sb('/rest/v1/role_invites?email=eq.' + enc(email), { method: 'PATCH', body: JSON.stringify({ status, detail, at: new Date().toISOString() }) }).catch(() => {});
  }
  return n;
}

/* ---------- 3. email theo thông báo ---------- */
export function pickMail(notifs, prefs, now) {
  // trả về { to: [notif...] } cần gửi, và danh sách id bỏ qua (người nhận tắt loại email này / đã đọc)
  const send = {}, skip = [];
  for (const n of notifs) {
    if (!n.emailKind || n.mailed) continue;
    const at = Date.parse(n.at) || 0;
    if (now - at > EMAIL_WINDOW_MS) continue;
    if (n.read) { skip.push([n.id, 'read']); continue; }
    if (now - at < EMAIL_DELAY_MS) continue;
    const p = prefs[n.to]; if (p && p.email && p.email[n.emailKind] === false) { skip.push([n.id, 'off']); continue; }
    (send[n.to] = send[n.to] || []).push(n);
  }
  return { send, skip };
}
const hrefOf = (n) => (n.sid ? '#st-' + n.sid + (n.tab ? '-' + n.tab : '') : n.ctid ? '#ct-' + n.ctid : n.href || '#chat-viec');
async function mails(profiles, origin, settings, now) {
  const since = new Date(now - EMAIL_WINDOW_MS).toISOString();
  const notifs = await loadCol('notifs', '&data->>emailKind=not.is.null&data->>mailed=is.null&data->>at=gte.' + enc(since));
  if (!notifs.length) return { sent: 0, skipped: 0 };
  const prefs = Object.fromEntries((await loadCol('prefs')).map((p) => [p.id, p]));
  const { send, skip } = pickMail(notifs, prefs, now);
  const mark = (id, v) => sb('/rest/v1/rpc/doc_merge', { method: 'POST', body: JSON.stringify({ p_path: 'notifs/' + id, p_patch: { mailed: v } }) }).catch(() => {});
  for (const [id, why] of skip) await mark(id, { at: new Date(now).toISOString(), status: 'skip', why });
  if (!settings) return { sent: 0, skipped: skip.length, waiting: Object.keys(send).length };
  const byId = Object.fromEntries(profiles.map((p) => [p.id, p]));
  let sent = 0;
  for (const [to, list] of Object.entries(send)) {
    const p = byId[to];
    if (!p || !p.email || !p.auth_id || String(p.email).toLowerCase() === BOT_EMAIL) { for (const n of list) await mark(n.id, { at: new Date(now).toISOString(), status: 'skip', why: 'no_email' }); continue; }
    list.sort((a, b) => String(a.at).localeCompare(String(b.at)));
    const first = list[0];
    const subject = list.length === 1 ? (KIND_LABEL[first.emailKind] || 'Thông báo') + ': ' + String(first.t || '').slice(0, 120) : list.length + ' việc mới cần bạn xem · Hợp đồng & Bảng kê';
    const items = list.map((n) => '<li style="margin:0 0 8px"><b>' + (KIND_LABEL[n.emailKind] || 'Thông báo') + '</b> · ' + String(n.t || '').replace(/[<>&]/g, '') + ' <a href="' + origin + '/' + hrefOf(n) + '" style="color:#0f766e">Mở</a></li>').join('');
    const m = systemMail({ origin, title: list.length === 1 ? (KIND_LABEL[first.emailKind] || 'Thông báo') : 'Bạn có ' + list.length + ' việc mới', intro: '<ul style="margin:0;padding-left:18px">' + items + '</ul>', button: 'Mở Việc của tôi', link: origin + '/' + (list.length === 1 ? hrefOf(first) : '#chat-viec'), foot: 'Bạn nhận email này theo tuỳ chọn "Gửi email cho tôi khi" ở Trò chuyện › Việc của tôi. Tắt loại email nào thì bỏ chọn ở đó.' });
    try {
      const r = await sendMail(settings, { to: [p.email], subject, ...m });
      await logMail({ kind: 'notif', to_email: p.email, subject, status: 'sent', message_id: r.id });
      for (const n of list) await mark(n.id, { at: new Date().toISOString(), status: 'sent' });
      sent++;
    } catch (e) {
      await logMail({ kind: 'notif', to_email: p.email, subject, status: 'error', error: String(e.message || e).slice(0, 300) });
      // lỗi máy chủ mail: thử lại lần sau (tin quá 2 ngày thì thôi)
    }
  }
  return { sent, skipped: skip.length };
}

export async function runNotifs({ origin }) {
  const now = Date.now();
  const profiles = (await sb('/rest/v1/profiles?select=id,name,email,auth_id')) || [];
  let settings = null;
  if (hasService()) { try { settings = await getSettings(); } catch (e) { settings = null; } }
  const out = {};
  for (const [k, f] of [['qua_han', () => overdue(profiles, now)], ['invites', () => invites(profiles, origin, settings)], ['mail', () => mails(profiles, origin, settings, now)]]) {
    try { out[k] = await f(); } catch (e) { out[k] = { error: String(e.message || e).slice(0, 300) }; }
  }
  return out;
}
