// Agent sàng lọc ở bước duyệt — phần máy chủ.
// Logic sàng lọc nằm trong artifact (gateTick / runGateSt / runGateCt trong artifact/app.js).
// Ở đây chỉ (1) tìm hồ sơ đang chờ agent sàng lọc, theo đúng điều kiện của gateTick,
// để biết có cần mở trình duyệt hay không; (2) chuẩn bị phiên đăng nhập cho tài khoản máy.

const URL_ = () => process.env.SUPABASE_URL;
const ANON = () => process.env.SUPABASE_ANON_KEY;
const SERVICE = () => process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_SECRET_KEY || '';

export const BOT_EMAIL = process.env.GATE_BOT_EMAIL || 'gate-bot@agentic-intelligent-os.vercel.app';
export const BOT_NAME = 'Agent sàng lọc (máy chủ)';

export async function sb(path, opts = {}, key) {
  const k = key || SERVICE();
  const r = await fetch(URL_() + path, { ...opts, headers: { apikey: k, authorization: 'Bearer ' + k, 'content-type': 'application/json', ...(opts.headers || {}) } });
  const text = await r.text();
  let body = null; try { body = text ? JSON.parse(text) : null; } catch (e) { body = text; }
  if (!r.ok) throw Object.assign(new Error((body && (body.msg || body.message || body.error_description || body.error)) || ('Supabase ' + r.status)), { status: r.status, body });
  return body;
}

/* ---------- các điều kiện giống artifact/app.js ---------- */
const REVIEWING = ['review', 'submitted', 'cao_ok', 'hod_ok'];
const atRole = (s) => (s.status === 'review' ? s.at : ({ submitted: 'cao', cao_ok: 'hod', hod_ok: 'ceo' })[s.status]);
const stRound = (s) => (s.approvals || []).length + '.' + (s.version || 1);
const ctRound = (c) => String((c.history || []).length);
const lockFresh = (lk, round, r) => lk && lk.round === round && (lk.r || '') === (r || '') && Date.now() - Date.parse(lk.at) < 180000;
// bước duyệt tham số hợp đồng (kind 'ctreview'); mặc định 'hod' như ctRole() của artifact
function ctRole(wf) {
  let found = null;
  const walk = (x) => {
    if (found || !x || typeof x !== 'object') return;
    if (Array.isArray(x)) return x.forEach(walk);
    if (x.kind === 'ctreview' && x.role) { found = x.role; return; }
    Object.values(x).forEach(walk);
  };
  walk(wf.stages || wf.steps || null);
  return found || 'hod';
}

async function loadCol(col, fields) {
  const rows = await sb('/rest/v1/docs?select=id,data&collection=eq.' + col + (fields || ''));
  return (rows || []).map((r) => Object.assign({ id: r.id }, r.data || {}));
}

// danh sách việc agent sàng lọc còn phải làm: [{kind, id, role, round}]
export async function findPending() {
  const wfs = (await loadCol('workflows')).filter((w) => w.status === 'active' && w.gate && (w.gate.ct || Object.values(w.gate.st || {}).some(Boolean)));
  if (!wfs.length) return [];
  const agents = await loadCol('agents');
  const agentOk = (w, r) => {
    const x = w.roles && w.roles[r]; if (!x || x.mode === 'khong' || !x.agentId) return false;
    const a = agents.find((g) => g.id === x.agentId); return !!(a && a.status !== 'archived' && a.status !== 'paused');
  };
  const W = Object.fromEntries(wfs.map((w) => [w.id, w]));
  const out = [];
  if (wfs.some((w) => Object.values((w.gate || {}).st || {}).some(Boolean))) {
    for (const s of await loadCol('statements', '&data->>status=in.(' + REVIEWING.join(',') + ')')) {
      const w = W[s.wf]; const r = atRole(s); if (!w || !r || !((w.gate.st || {})[r]) || !agentOk(w, r)) continue;
      const rd = stRound(s); const g = (s.gate || {})[r];
      if ((g && g.round === rd) || lockFresh(s.gateLock, rd, r)) continue;
      out.push({ kind: 'st', id: s.id, role: r, round: rd });
    }
  }
  if (wfs.some((w) => w.gate.ct)) {
    for (const c of await loadCol('contracts', '&data->>status=eq.submitted')) {
      const w = W[c.wf]; if (!w || !w.gate.ct) continue; const r = ctRole(w); if (!agentOk(w, r)) continue;
      const rd = ctRound(c);
      if (((c.gate || {}).round === rd) || lockFresh(c.gateLock, rd, '')) continue;
      out.push({ kind: 'ct', id: c.id, role: r, round: rd });
    }
  }
  return out;
}

/* ---------- tài khoản máy: quản trị toàn trang để đóng được mọi vai trò (canAct của artifact) ---------- */
export async function botSession() {
  let prof = (await sb('/rest/v1/profiles?select=id,auth_id,is_admin,name&email=eq.' + encodeURIComponent(BOT_EMAIL)))[0];
  if (!prof || !prof.auth_id) {
    try {
      await sb('/auth/v1/admin/users', { method: 'POST', body: JSON.stringify({ email: BOT_EMAIL, email_confirm: true, user_metadata: { name: BOT_NAME, password_set: true, bot: true } }) });
    } catch (e) { if (e.status !== 422) throw e; } // đã có tài khoản
    prof = (await sb('/rest/v1/profiles?select=id,auth_id,is_admin,name&email=eq.' + encodeURIComponent(BOT_EMAIL)))[0];
  }
  if (!prof) throw new Error('Không tạo được hồ sơ cho tài khoản máy');
  if (!prof.is_admin || prof.name !== BOT_NAME) {
    await sb('/rest/v1/profiles?id=eq.' + encodeURIComponent(prof.id), { method: 'PATCH', body: JSON.stringify({ is_admin: true, name: BOT_NAME }) });
  }
  // link đăng nhập tạo ở máy chủ (không gửi email), đổi ngay lấy phiên
  const link = await sb('/auth/v1/admin/generate_link', { method: 'POST', body: JSON.stringify({ type: 'magiclink', email: BOT_EMAIL }) });
  const th = link.hashed_token || (link.properties && link.properties.hashed_token);
  if (!th) throw new Error('Không tạo được link đăng nhập cho tài khoản máy');
  const ses = await sb('/auth/v1/verify', { method: 'POST', body: JSON.stringify({ type: 'magiclink', token_hash: th }) }, ANON());
  if (!ses || !ses.access_token) throw new Error('Không lấy được phiên đăng nhập cho tài khoản máy');
  if (!ses.expires_at) ses.expires_at = Math.floor(Date.now() / 1000) + (ses.expires_in || 3600);
  return { session: ses, profileId: prof.id };
}

export const storageKey = () => 'sb-' + new URL(URL_()).hostname.split('.')[0] + '-auth-token';
