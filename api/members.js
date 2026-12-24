// /api/members?action=update | delete — quản trị sửa họ tên, đổi email, xoá tài khoản (bảng "Mời người tham gia trang").
// Cần khoá service role (đổi email đăng nhập, xoá người dùng Supabase).
// Xoá tài khoản gỡ người đó khỏi mọi workflow như thao tác "Gỡ khỏi workflow" của artifact:
// workflows.roles[*].people, admins, adminEmails, accepted; agent họ phụ trách chuyển sang người xoá.
import { MailError, authUser, hasService } from '../lib/mail.js';
import { sb, BOT_EMAIL } from '../lib/gate.js';

export const config = { maxDuration: 60 };
const EMAIL_RE = /^[^\s@,;]+@[^\s@,;]+\.[^\s@,;]+$/;
const low = (e) => String(e || '').trim().toLowerCase();
const enc = encodeURIComponent;

async function loadCol(col) {
  const rows = await sb('/rest/v1/docs?select=id,data&collection=eq.' + col);
  return (rows || []).map((r) => ({ id: r.id, data: r.data || {} }));
}
// chỉ ghi các khoá đã đổi (doc_merge = data || patch), khỏi đè thay đổi khác đang diễn ra trên cùng workflow
const WF_COLS = ['workflows', 'mlxwf']; // mlxwf/main: workflow Bảng kê taxi MLX
const WF_KEYS = ['roles', 'admins', 'adminEmails', 'accepted'];
const putDoc = (col, id, data, keys) => sb('/rest/v1/rpc/doc_merge', { method: 'POST', body: JSON.stringify({ p_path: col + '/' + id, p_patch: Object.fromEntries((keys || Object.keys(data)).filter((k) => data[k] !== undefined).map((k) => [k, data[k]])) }) });
const evId = () => (Date.now().toString(36) + Math.random().toString(36).slice(2)).slice(0, 20);
async function logEvent(u, act, detail) {
  const id = evId();
  await sb('/rest/v1/docs', { method: 'POST', headers: { prefer: 'return=minimal' }, body: JSON.stringify({ path: 'events/' + id, collection: 'events', id, data: { at: new Date().toISOString(), uid: u.profileId || null, role: 'admin', wf: '', act, detail, target: '' } }) }).catch(() => {});
}

// đổi email cũ → mới trong các workflow (người được thêm bằng email, người thiết lập bằng email)
export function renameEmailInWf(w, oldE, newE) {
  let ch = false; const o = low(oldE);
  Object.values(w.roles || {}).forEach((x) => ((x && x.people) || []).forEach((p) => { if (p && p.email && low(p.email) === o) { p.email = newE; ch = true; } }));
  if (Array.isArray(w.adminEmails)) w.adminEmails = w.adminEmails.map((e) => { if (low(e) === o) { ch = true; return newE; } return e; });
  return ch;
}
// gỡ một người khỏi workflow
export function removeFromWf(w, id, email) {
  let ch = false; const e = low(email);
  Object.values(w.roles || {}).forEach((x) => {
    if (!x || !Array.isArray(x.people)) return;
    const keep = x.people.filter((p) => !(p && (p.uid === id || (e && p.email && low(p.email) === e))));
    if (keep.length !== x.people.length) { x.people = keep; ch = true; }
  });
  if (Array.isArray(w.admins) && w.admins.includes(id)) { w.admins = w.admins.filter((x) => x !== id); ch = true; }
  if (Array.isArray(w.adminEmails) && e && w.adminEmails.some((x) => low(x) === e)) { w.adminEmails = w.adminEmails.filter((x) => low(x) !== e); ch = true; }
  if (w.accepted && typeof w.accepted === 'object') Object.keys(w.accepted).forEach((k) => { if (k.endsWith(':' + id)) { delete w.accepted[k]; ch = true; } });
  return ch;
}

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Chỉ nhận POST' });
  const action = String((req.query && req.query.action) || '');
  const body = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : (req.body || {});
  try {
    if (!hasService()) throw new MailError('no_service', 'Máy chủ chưa có SUPABASE_SERVICE_ROLE_KEY.', 503);
    const u = await authUser(req);
    if (!u) throw new MailError('unauthenticated', 'Cần đăng nhập.', 401);
    if (!u.isAdmin) throw new MailError('forbidden', 'Chỉ quản trị mới sửa hoặc xoá tài khoản.', 403);
    const id = String(body.id || '');
    const p = ((await sb('/rest/v1/profiles?select=id,name,email,auth_id,is_admin&id=eq.' + enc(id))) || [])[0];
    if (!p) throw new MailError('not_found', 'Không tìm thấy người dùng.', 404);
    const isBot = low(p.email) === low(BOT_EMAIL);

    if (action === 'update') {
      const name = String(body.name == null ? p.name || '' : body.name).trim().slice(0, 120);
      const email = low(body.email == null ? p.email : body.email);
      if (!EMAIL_RE.test(email)) throw new MailError('bad_email', 'Email chưa hợp lệ.');
      if (isBot && email !== low(p.email)) throw new MailError('forbidden', 'Không đổi email của tài khoản máy.', 403);
      const changed = email !== low(p.email);
      if (changed) {
        const dup = (await sb('/rest/v1/profiles?select=id&email=ilike.' + enc(email.replace(/[%_]/g, '\\$&')))) || [];
        if (dup.some((x) => x.id !== p.id)) throw new MailError('exists', 'Email này đã thuộc một người dùng khác.', 409);
        if (p.auth_id) await sb('/auth/v1/admin/users/' + p.auth_id, { method: 'PUT', body: JSON.stringify({ email, email_confirm: true }) });
      }
      await sb('/rest/v1/profiles?id=eq.' + enc(p.id), { method: 'PATCH', headers: { prefer: 'return=minimal' }, body: JSON.stringify({ name: name || null, email }) });
      let wfs = 0;
      if (changed && p.email) for (const col of WF_COLS) for (const w of await loadCol(col)) { if (renameEmailInWf(w.data, p.email, email)) { await putDoc(col, w.id, w.data, WF_KEYS); wfs++; } }
      if (changed) for (const t of ['role_invites', 'wf_invites']) await sb('/rest/v1/' + t + '?email=eq.' + enc(low(p.email)), { method: 'DELETE' }).catch(() => {});
      await logEvent(u, 'sửa tài khoản', (name || email) + (changed ? ' · email ' + p.email + ' → ' + email : ''));
      return res.status(200).json({ ok: true, emailChanged: changed, workflows: wfs });
    }

    if (action === 'delete') {
      if (p.id === u.profileId) throw new MailError('forbidden', 'Không tự xoá tài khoản của chính mình.', 403);
      if (isBot) throw new MailError('forbidden', 'Không xoá tài khoản máy "Agent sàng lọc (máy chủ)": worker máy chủ cần nó.', 403);
      if (p.is_admin) {
        const admins = ((await sb('/rest/v1/profiles?select=id,email&is_admin=eq.true&auth_id=not.is.null')) || []).filter((x) => x.id !== p.id && low(x.email) !== low(BOT_EMAIL));
        if (!admins.length) throw new MailError('forbidden', 'Đây là quản trị cuối cùng; cấp quyền quản trị cho người khác trước.', 403);
      }
      let wfs = 0, ags = 0;
      for (const col of WF_COLS) for (const w of await loadCol(col)) { if (removeFromWf(w.data, p.id, p.email)) { await putDoc(col, w.id, w.data, WF_KEYS); wfs++; } }
      for (const a of await loadCol('agents')) { if (a.data.owner === p.id) { a.data.owner = u.profileId || null; await putDoc('agents', a.id, a.data, ['owner']); ags++; } }
      await sb('/rest/v1/docs?collection=eq.notifs&data->>to=eq.' + enc(p.id), { method: 'DELETE' }).catch(() => {});
      await sb('/rest/v1/docs?path=eq.' + enc('prefs/' + p.id), { method: 'DELETE' }).catch(() => {});
      if (p.email) for (const t of ['role_invites', 'wf_invites']) await sb('/rest/v1/' + t + '?email=eq.' + enc(low(p.email)), { method: 'DELETE' }).catch(() => {});
      if (p.auth_id) await sb('/auth/v1/admin/users/' + p.auth_id, { method: 'DELETE' }).catch((e) => { if (e.status !== 404) throw e; });
      await sb('/rest/v1/profiles?id=eq.' + enc(p.id), { method: 'DELETE' });
      await logEvent(u, 'xoá tài khoản', (p.name || p.email || p.id) + (p.email ? ' (' + p.email + ')' : '') + ' · gỡ khỏi ' + wfs + ' workflow' + (ags ? ', chuyển ' + ags + ' agent' : ''));
      return res.status(200).json({ ok: true, workflows: wfs, agents: ags });
    }
    throw new MailError('bad_action', 'Thao tác không hợp lệ.');
  } catch (e) {
    const st = e instanceof MailError ? e.status : (e.status && e.status < 500 ? e.status : 500);
    if (!(e instanceof MailError)) console.error(e);
    return res.status(st).json({ code: e.code || 'error', error: e.message || String(e) });
  }
}
