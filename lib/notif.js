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

/* ---------- 2. mời vào vai trò của workflow ---------- */
// Mỗi bộ (workflow đang chạy, vai trò, email) một email mời, kể cả người đã có tài khoản. Ghi ở bảng wf_invites.
// Dòng người trong vai trò có invitedAt (app ghi khi bấm "Mời" lại) khác lần gửi trước → gửi lại.
const RNAME = { ketoan: 'Kế toán', cao: 'CAO', hod: 'Head of Demand', ceo: 'CEO', admin: 'Người thiết lập' };
export const roleName = (wf, r) => RNAME[r] || ((wf.customRoles || []).find((x) => x && x.id === r) || {}).name || r;
export const roleSteps = (wf, r) => {
  const out = [];
  // số bước như codeOf của artifact: <chặng>.<thứ tự trong chặng>
  (wf.stages || []).forEach((g) => ((g && g.steps) || []).forEach((b, i) => { if (b && b.role === r) out.push(((b.code || (g.num + '.' + (i + 1))) + ' ' + (b.name || '')).trim()); }));
  return out;
};
const htmlEsc = (x) => String(x == null ? '' : x).replace(/[<>&"]/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;' })[c]);
// danh sách lời mời cần có của mọi workflow đang chạy: [{wf, role, email, stamp, by}]
export function wantedInvites(wfs, profiles) {
  const byId = Object.fromEntries(profiles.map((p) => [p.id, p]));
  const out = [];
  for (const w of wfs) {
    if (w.status !== 'active') continue;
    const creator = byId[w.createdBy] || {};
    const push = (role, email, stamp, by, uid) => {
      email = String(email || '').trim().toLowerCase();
      if (!EMAIL_RE.test(email) || email === BOT_EMAIL) return;
      if (uid && w.accepted && w.accepted[role + ':' + uid]) return;           // đã nhận vai trò rồi
      const inviter = byId[by] || creator;
      if (inviter.email && String(inviter.email).toLowerCase() === email) return; // tự thêm chính mình
      out.push({ wf: w, role, email, stamp: String(stamp || ''), by: inviter });
    };
    Object.entries(w.roles || {}).forEach(([r, x]) => ((x && x.people) || []).forEach((p) => {
      if (!p) return;
      if (p.email) push(r, p.email, p.invitedAt, p.by);
      else if (p.uid && byId[p.uid]) push(r, byId[p.uid].email, p.invitedAt, p.by, p.uid);
    }));
    (w.adminEmails || []).forEach((e) => push('admin', e, '', null));
    (w.admins || []).forEach((u) => { if (u !== w.createdBy && byId[u]) push('admin', byId[u].email, '', null, u); });
  }
  return out;
}
// email mời: nêu rõ quy trình (tên, ngày kích hoạt), vai trò, các bước người được mời phụ trách
export function inviteMail({ wf, roles, by, origin, link, direct }) {
  const rnames = roles.map((r) => roleName(wf, r)); const wname = wf.name || 'quy trình';
  const steps = roles.map((r) => { const st = r === 'admin' ? ['Thiết lập và quản trị workflow'] : roleSteps(wf, r); return '<li style="margin:0 0 6px"><b>' + htmlEsc(roleName(wf, r)) + '</b>' + (st.length ? ': ' + htmlEsc(st.join(' · ')) : '') + '</li>'; }).join('');
  const intro = '<b>' + htmlEsc(by.name || 'Người thiết lập') + '</b> giao bạn vai trò <b>' + htmlEsc(rnames.join(', ')) + '</b> trong quy trình <b>' + htmlEsc(wname) + '</b>'
    + (wf.activatedAt ? ' (kích hoạt ' + htmlEsc(dmy(wf.activatedAt)) + '/' + String(wf.activatedAt).slice(0, 4) + ')' : '') + ' trên trang Hợp đồng &amp; Bảng kê của xperise.</p>'
    + '<p style="margin:0 0 8px;font-size:14px;line-height:22px;color:#4b5563">Việc của bạn:</p><ul style="margin:0 0 16px;padding-left:18px;font-size:14px;line-height:22px;color:#4b5563">' + steps + '</ul>'
    + '<p style="margin:0 0 20px;font-size:14px;line-height:22px;color:#4b5563">Bấm nút bên dưới để vào trang, xem quy trình, việc của mình và bấm <b>Nhận vai trò</b>.';
  const m = systemMail({ origin, title: 'Mời bạn vào quy trình ' + wname, intro, button: 'Xem quy trình và nhận vai trò', link,
    foot: 'Link đăng nhập dùng được một lần. Lần sau mở thẳng trang vai trò: <a href="' + htmlEsc(direct) + '" style="color:#0f766e">' + htmlEsc(direct) + '</a> (đăng nhập bằng email này).' });
  const subject = (by.name || 'xperise') + ' mời bạn làm ' + rnames.join(', ') + ' trong quy trình ' + wname;
  return { subject, ...m };
}
async function invites(profiles, origin, settings) {
  const wfs = await loadCol('workflows');
  const done = Object.fromEntries(((await sb('/rest/v1/wf_invites?select=wf,role,email,stamp,status')) || []).map((x) => [x.wf + '|' + x.role + '|' + x.email, x]));
  const todo = wantedInvites(wfs, profiles).filter((x) => { const d = done[x.wf.id + '|' + x.role + '|' + x.email]; return !d || (x.stamp && d.stamp !== x.stamp && d.status !== 'pending'); });
  if (!todo.length) return 0;
  // gom theo (workflow, email): một thư nêu mọi vai trò được giao
  const groups = new Map();
  todo.forEach((x) => { const k = x.wf.id + '|' + x.email; if (!groups.has(k)) groups.set(k, []); groups.get(k).push(x); });
  let n = 0;
  for (const list of groups.values()) {
    if (n >= 15) break;
    const { wf, email, by } = list[0];
    const rows = list.map((x) => ({ wf: wf.id, role: x.role, email, stamp: x.stamp, status: 'pending', by_profile: by.id || null, at: new Date().toISOString() }));
    await sb('/rest/v1/wf_invites?on_conflict=wf,role,email', { method: 'POST', headers: { prefer: 'resolution=merge-duplicates,return=minimal' }, body: JSON.stringify(rows) });
    n++;
    let status = 'sent', detail = '';
    try {
      let prof = profiles.find((p) => String(p.email || '').toLowerCase() === email);
      if (!prof) { await sb('/rest/v1/profiles', { method: 'POST', headers: { prefer: 'return=minimal' }, body: JSON.stringify({ id: 'inv_' + uid().slice(0, 14), email, invited_by: by.id || null, invited_at: new Date().toISOString() }) }).catch(() => {}); }
      const roles = list.map((x) => x.role);
      const rnames = roles.map((r) => roleName(wf, r));
      const first = roles.find((r) => r !== 'admin');
      const direct = origin + '/' + (first ? '#role-' + wf.id + '-' + first : '#wf-' + wf.id);
      const wname = wf.name || 'quy trình';
      if (settings && settings.auth_emails) {
        let link;
        if (prof && prof.auth_id) link = await generateLink('magiclink', email, origin + '/');
        else { try { link = await generateLink('invite', email, origin + '/'); } catch (e) { link = await generateLink('magiclink', email, origin + '/'); } }
        const { subject, ...m } = inviteMail({ wf, roles, by, origin, link, direct });
        const r = await sendMail(settings, { to: [email], subject, ...m });
        await logMail({ kind: 'invite', to_email: email, subject, status: 'sent', by_user: by.id || null, message_id: r.id });
        detail = subject;
      } else if (!prof || !prof.auth_id) {
        await sb('/auth/v1/invite', { method: 'POST', body: JSON.stringify({ email, data: {}, redirect_to: origin + '/' }) });
        detail = 'email mời của Supabase (chưa cấu hình email gửi đi)';
      } else { status = 'error'; detail = 'chưa cấu hình email gửi đi'; }
    } catch (e) {
      status = 'error'; detail = String(e.message || e).slice(0, 300);
      await logMail({ kind: 'invite', to_email: email, subject: 'Mời vào quy trình ' + (wf.name || ''), status: 'error', error: detail, by_user: by.id || null });
    }
    for (const x of list) await sb('/rest/v1/wf_invites?wf=eq.' + enc(wf.id) + '&role=eq.' + enc(x.role) + '&email=eq.' + enc(email), { method: 'PATCH', body: JSON.stringify({ status, detail, at: new Date().toISOString() }) }).catch(() => {});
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
