{
'use strict';
/* ================= nền tảng ================= */
const C = window.Core;
const $ = (s, r = document) => r.querySelector(s);
const esc = (v) => String(v == null ? '' : v).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const vnd = (n) => C.vnd(n);
const ty = (n) => (Math.round((n || 0) / 1e7) / 100).toLocaleString('vi-VN', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' tỷ';
const nowISO = () => new Date().toISOString();
const today = () => { const d = new Date(); return new Date(d.getFullYear(), d.getMonth(), d.getDate()); };
const isoDay = (d) => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
const fromIso = (s) => { const m = String(s || '').match(/^(\d{4})-(\d{2})-(\d{2})/); return m ? new Date(+m[1], +m[2] - 1, +m[3]) : null; };
const dshow = (s) => { const d = typeof s === 'string' && s.length > 10 ? new Date(s) : fromIso(s); return d && !isNaN(d) ? C.dstr(d) : ''; };
const tshow = (s) => { const d = new Date(s); return isNaN(d) ? '' : C.dstr(d) + ' ' + String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0'); };
const rid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);

const S = { ready: false, org: null, wfs: [], cts: [], sts: [], evs: [], skills: [], agents: [], me: null, owner: false, prof: {}, acting: null, draft: {}, lines: {}, raw: {}, pdf: {}, busy: {}, loadNote: '' };
let db = null, user = null, sample = null, assets = null, downloads = null;

const TEMPLATES = [
  { id: 'hdbk', name: 'Hợp đồng & Bảng kê', live: true, by: 'xperise', dept: 'Kế toán · Kinh doanh', shape: '3 chặng · 4 vai trò', cost: '1,2–1,8 tr đ/tháng', desc: 'Chặn sai lệch ở 3 điểm: khi đọc hợp đồng, khi đặt cấu hình trên hệ thống nội bộ, và trước khi gửi bảng kê cho khách. Mỗi bước duyệt có cả người và agent.', kw: ['hợp đồng', 'bảng kê', 'chiết khấu', 'thu', 'thiếu', 'cấu hình', 'phí', 'đối soát'] },
  { id: 'dbk', name: 'Chỉ duyệt bảng kê', by: 'xperise', dept: 'Kế toán', shape: '1 chặng', cost: '0,6–0,9 tr đ', desc: 'Kiểm bảng kê trước khi gửi, không cần cấu hình hệ thống.', kw: ['bảng kê', 'chậm'] },
  { id: 'ssk', name: 'Đối chiếu sao kê ngân hàng', by: 'xperise', dept: 'Kế toán', shape: '2 chặng', cost: '0,4–0,7 tr đ', desc: 'Khớp tiền về với hoá đơn và bảng kê đã gửi.', kw: ['sao kê', 'tiền về'] },
  { id: 'cn', name: 'Thu hồi công nợ quá hạn', by: 'xperise', dept: 'Kế toán · Kinh doanh', shape: '3 chặng', cost: '0,3–0,5 tr đ', desc: 'Nhắc khách theo mốc, leo thang tới Kinh doanh.', kw: ['công nợ', 'quá hạn'] },
  { id: 'ct', name: 'Duyệt chi phí công tác', by: 'xperise', dept: 'Tài chính', shape: '1 chặng', cost: '0 đ', desc: 'Mỗi chuyến một bản của cùng mẫu, duyệt theo hạn mức.', kw: ['công tác'] }
];
const ROLES = [
  { id: 'ketoan', name: 'Kế toán', req: true, agent: 'Agent kế toán', steps: ['1.1 Tải hợp đồng, kiểm tham số agent trích', '3.1 Dựng bảng kê từ raw, xử lý cảnh báo, nộp', '3.5 Gửi khách, ghi phản hồi'] },
  { id: 'cao', name: 'CAO', req: true, agent: 'cao-agent', steps: ['3.2 Duyệt bảng kê'] },
  { id: 'hod', name: 'Head of Demand', req: true, agent: 'hod-agent', steps: ['1.2 Duyệt tham số hợp đồng', '3.3 Duyệt bảng kê'] },
  { id: 'ceo', name: 'CEO', req: false, agent: 'ceo-agent', steps: ['3.4 Duyệt bảng kê khi vượt ngưỡng'] }
];
const RNAME = Object.fromEntries(ROLES.map((r) => [r.id, r.name]).concat([['admin', 'Người thiết lập']]));
const BASE_ROLE_N = ROLES.length;
/* vai trò tự tạo trong từng workflow (wf.customRoles) được nạp vào danh sách vai trò chung */
function syncRoles() {
  ROLES.length = BASE_ROLE_N; const seen = new Set(ROLES.map((r) => r.id));
  S.wfs.forEach((w) => (w.customRoles || []).forEach((r) => { if (seen.has(r.id)) return; seen.add(r.id); ROLES.push({ id: r.id, name: r.name, req: false, custom: true, wf: w.id, agent: 'Agent ' + r.name, steps: [] }); RNAME[r.id] = r.name; if (typeof CZ_ROLE !== 'undefined') CZ_ROLE[r.id] = r.name; }));
}
const rolesOfWf = (wf) => ROLES.filter((r) => !r.custom || r.wf === (wf && wf.id));
const MODELS = [
  { id: 'opus', name: 'Claude Opus', tier: 'complex', cost: 3, note: 'Mạnh nhất, đọc PDF dài' },
  { id: 'sonnet', name: 'Claude Sonnet', tier: 'default', cost: 1, note: 'Cân bằng, gợi ý của mẫu' },
  { id: 'haiku', name: 'Claude Haiku', tier: 'quick', cost: 0.3, note: 'Nhanh, rẻ' },
  { id: 'gpt4o', name: 'GPT-4o', na: true, note: 'Chưa hỗ trợ trong bản chạy thử' },
  { id: 'gemini', name: 'Gemini Pro', na: true, note: 'Chưa hỗ trợ trong bản chạy thử' }
];
const HARD = [
  ['contract_active', 'Khách chưa có hợp đồng đã kích hoạt thì không nộp được bảng kê'],
  ['errors_resolved', 'Lỗi do máy kiểm phải xử lý hết (loại dòng hoặc giữ kèm lý do) trước khi nộp'],
  ['warn_ack', 'Mỗi nhóm cảnh báo phải được Kế toán xác nhận đã xem'],
  ['agent_first', 'Bước duyệt có agent: agent rà trước, người quyết định sau'],
  ['reason', 'Không đồng ý với agent, loại dòng hoặc trả về đều phải ghi lý do']
];
const ST_NAME = { draft: 'Kế toán đang làm', submitted: 'Chờ CAO duyệt', cao_ok: 'Chờ Head of Demand', hod_ok: 'Chờ CEO duyệt', approved: 'Đã duyệt, chờ gửi', sent: 'Đã gửi, chờ khách', confirmed: 'Khách đã xác nhận', silent: 'Chấp nhận do quá hạn', disputed: 'Khách báo lệch', returned: 'Bị trả về Kế toán', superseded: 'Đã thay bằng bản mới' };
const ST_TONE = { draft: '', submitted: 'info', cao_ok: 'info', hod_ok: 'info', approved: 'pri', sent: 'pri', confirmed: 'ok', silent: 'ok', disputed: 'warn', returned: 'err', superseded: '' };
const CT_NAME = { new: 'Chưa có tệp', extracting: 'Agent đang đọc', draft: 'Kế toán đang kiểm', submitted: 'Chờ Head of Demand duyệt', returned: 'Bị trả về', approved: 'Chờ đặt cấu hình', active: 'Đang hiệu lực' };
const CT_TONE = { new: '', extracting: 'ai', draft: '', submitted: 'info', returned: 'err', approved: 'warn', active: 'ok' };

/* ================= tiện ích giao diện ================= */
const IC = {
  home: '<path d="M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6h-6v6H4a1 1 0 0 1-1-1z"/>',
  wf: '<rect x="3" y="3" width="7" height="7" rx="2"/><rect x="14" y="14" width="7" height="7" rx="2"/><path d="M6.5 10v3.5a2 2 0 0 0 2 2H14"/>',
  spark: '<path d="M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9z"/><path d="M19 15l.7 1.8 1.8.7-1.8.7L19 20l-.7-1.8-1.8-.7 1.8-.7z"/>',
  layers: '<path d="M12 3 3 8l9 5 9-5z"/><path d="M3 13l9 5 9-5"/>',
  folder: '<path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>',
  team: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20a6.5 6.5 0 0 1 13 0M16 4.5a3.5 3.5 0 0 1 0 7M18 14a6.5 6.5 0 0 1 3.5 6"/>',
  log: '<path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5M12 7v5l3 2"/>',
  bell: '<path d="M6 16v-5a6 6 0 1 1 12 0v5l2 2H4z"/><path d="M10 21h4"/>',
  compass: '<circle cx="12" cy="12" r="9"/><path d="M15.5 8.5l-2 5-5 2 2-5z"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  right: '<path d="M9 6l6 6-6 6"/>',
  check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
  upload: '<path d="M12 16V4M7 9l5-5 5 5M4 20h16"/>',
  down: '<path d="M12 4v12M7 11l5 5 5-5M4 20h16"/>',
  file: '<path d="M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9z"/><path d="M14 3v6h6M8 13h8M8 17h5"/>',
  mail: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="m3 7 9 6 9-6"/>',
  send: '<path d="M4 12l16-8-6 16-2-6z"/>',
  updown: '<path d="M8 9l4-4 4 4M8 15l4 4 4-4"/>',
  lock: '<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/>',
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 8h.01"/>'
};
const ic = (n, cls) => '<svg class="i ' + (cls || '') + '" viewBox="0 0 24 24" aria-hidden="true">' + (IC[n] || '') + '</svg>';

const toast = (m) => { const l = $('#layer'); const t = document.createElement('div'); t.className = 'toast'; t.setAttribute('role', 'status'); t.textContent = m; l.appendChild(t); setTimeout(() => t.remove(), 3600); };
const modal = (html, onAct) => {
  const l = $('#layer'); const m = document.createElement('div'); m.className = 'modal';
  m.innerHTML = '<div role="dialog" aria-modal="true">' + html + '</div>';
  l.appendChild(m);
  const close = () => { m.remove(); document.removeEventListener('keydown', key); };
  const key = (e) => { if (e.key === 'Escape') close(); };
  document.addEventListener('keydown', key);
  m.addEventListener('click', (e) => { if (e.target === m) return close(); const b = e.target.closest('[data-m]'); if (!b) return; if (b.dataset.m === 'close') return close(); onAct && onAct(b.dataset.m, m, close); });
  const f = m.querySelector('input,textarea,select,button'); f && f.focus();
  return close;
};
const ask = (title, label, opt) => new Promise((res) => {
  modal('<h2>' + esc(title) + '</h2><label class="f">' + esc(label) + '<textarea id="askv" placeholder="' + esc((opt && opt.ph) || '') + '"></textarea></label><div class="row"><button class="btn" data-m="close">Huỷ</button><button class="btn pri sp" data-m="ok">' + esc((opt && opt.btn) || 'Xác nhận') + '</button></div>',
    (a, m, close) => { if (a === 'ok') { const v = m.querySelector('#askv').value.trim(); if (!v && !(opt && opt.optional)) { toast('Cần ghi lý do'); return; } close(); res(v); } });
  const obs = new MutationObserver(() => { if (!document.body.contains($('#askv'))) { obs.disconnect(); res(null); } }); obs.observe($('#layer'), { childList: true });
});
const dv = (id, stored) => (S.draft[id] != null ? S.draft[id] : (stored == null ? '' : stored));
const TONE = { ok: 'positive', warn: 'warning', err: 'negative', info: 'info', ai: 'accent', pri: 'primary', solid: 'solid-theme' };
const tag = (txt, tone) => '<span class="badge' + (TONE[tone] ? ' badge-' + TONE[tone] : '') + '">' + esc(txt) + '</span>';
const avatar = (uid, cls) => { const n = pname(uid); const ini = n.split(/\s+/).filter(Boolean).slice(-2).map((x) => x[0]).join('').toUpperCase() || '?'; return '<span class="av ' + (cls || '') + '" style="background:' + colorOf(uid) + '" title="' + esc(n) + '">' + esc(ini) + '</span>'; };
const colorOf = (s) => ['#1E8C7A', '#3A6FD8', '#C2662D', '#7A4FD0', '#2E7D9A', '#8A5A00', '#B0365B'][parseInt(C.hash(String(s || 'x')), 36) % 7];
const pname = (p) => { if (!p) return 'Không rõ'; if (typeof p === 'object') { if (p.uid) return pname(p.uid); return p.email || 'Không rõ'; } const pr = S.prof[p]; return (pr && pr.name) || (p === (S.me && S.me.id) && S.me.name) || 'Thành viên'; };
const needProfiles = async (ids) => {
  if (!user || !user.profiles) return;
  const miss = [...new Set(ids.filter((x) => x && !(x in S.prof)))]; if (!miss.length) return;
  miss.forEach((x) => (S.prof[x] = S.prof[x] || null));
  try { const ps = await user.profiles(miss); Object.assign(S.prof, ps || {}); schedule(); } catch (e) { /* bỏ qua */ }
};

/* ================= dữ liệu ================= */
const ref = (p) => db.doc(p);
const save = async (p, data, merge) => {
  if (!db) { toast('Không lưu được: trang chưa kết nối kho dữ liệu'); throw new Error('nodb'); }
  try { if (merge) await ref(p).update(data); else await ref(p).set(data); }
  catch (e) { toast(e && e.code === 'quota_exceeded' ? 'Kho dữ liệu đã đầy, cần xoá bớt bản cũ' : 'Không lưu được (' + ((e && e.code) || 'lỗi') + ')'); throw e; }
};
const logEv = (wf, act, detail, target) => { if (!db) return; db.collection('events').add({ at: nowISO(), uid: S.me && S.me.id, role: S.acting, wf: wf || '', act, detail: detail || '', target: target || '' }).catch(() => {}); };
const wfOf = (id) => S.wfs.find((w) => w.id === id);
const ctOf = (id) => S.cts.find((c) => c.id === id);
const stOf = (id) => S.sts.find((s) => s.id === id);
const isAdmin = (wf) => !!(S.me && wf && ((wf.admins || []).includes(S.me.id) || wf.createdBy === S.me.id || (S.me.email && (wf.adminEmails || []).some((e) => String(e).toLowerCase() === String(S.me.email).toLowerCase())))) || S.owner;
const inRole = (wf, r) => { if (!S.me || !wf || !wf.roles || !wf.roles[r]) return false; return (wf.roles[r].people || []).some((p) => p.uid === S.me.id || (p.email && S.me.email && p.email.toLowerCase() === S.me.email.toLowerCase())); };
const canAct = (wf, r) => r === 'admin' ? isAdmin(wf) : (inRole(wf, r) || isAdmin(wf));
const acts = (wf, r) => S.acting === r && canAct(wf, r);
const myRoles = () => { const set = new Set(); S.wfs.forEach((w) => { if (isAdmin(w)) { set.add('admin'); ROLES.forEach((r) => set.add(r.id)); } ROLES.forEach((r) => inRole(w, r.id) && set.add(r.id)); }); if (!S.wfs.length) set.add('admin'); return ['admin'].concat(ROLES.map((r) => r.id)).filter((x) => set.has(x)); };
const roleAgent = (wf, r) => { const x = wf && wf.roles && wf.roles[r]; if (!x || x.mode === 'khong' || !x.agentId) return null; const a = S.agents.find((g) => g.id === x.agentId); return a && a.status !== 'archived' ? a : null; };
const agentOf = (wf, r) => { const x = wf && wf.roles && wf.roles[r]; if (!x) return null; if (x.mode === 'khong') return null; const ag = roleAgent(wf, r); if (ag) return MODELS.find((m) => m.id === ag.model) || MODELS[1]; if (x.mode === 'nguoi_chon') return null; return MODELS.find((m) => m.id === (x.model || 'sonnet')) || MODELS[1]; };
const pnum = (ct) => { const p = {}; const P = (ct && ct.params) || {}; C.PARAM_LIST.forEach((d) => { const x = P[d.id]; if (!x) return; p[d.id] = (d.t === 'money' || d.t === 'int' || d.t === 'pct') ? (x.num != null && x.num !== '' ? +x.num : C.num(x.v)) : x.v; }); if (!p.vat) p.vat = 8; return p; };
const linesKey = (sid) => sid;

async function start() {
  render();
  try { [db, user, sample, assets, downloads] = await Promise.all(['db', 'user', 'sample', 'assets', 'downloads'].map((n) => window.claude && window.claude.use ? window.claude.use(n).catch(() => null) : null)); } catch (e) { /* trang vẫn chạy ở chế độ chỉ xem */ }
  if (user) { try { S.me = await user.me(); S.owner = !!(await user.isOwner()); } catch (e) { S.me = null; } }
  if (S.me && S.me.id) S.prof[S.me.id] = { name: S.me.name || 'Bạn' };
  try { S.acting = localStorage.getItem('hdbk-acting'); } catch (e) { /* không có bộ nhớ trình duyệt */ }
  if (!db) { S.ready = true; S.loadNote = 'Không kết nối được kho dữ liệu. Cần đăng nhập claude.ai và mở trang trong tổ chức để dùng.'; render(); return; }
  const timer = setTimeout(() => { if (!S.ready) { S.loadNote = 'Chưa tải được dữ liệu, có thể mạng chậm. Trang sẽ tự cập nhật khi kết nối được.'; S.ready = true; render(); } }, 10000);
  const done = { o: 0, w: 0, c: 0, s: 0 };
  const fin = (k, snap) => { if (snap && snap.metadata && !snap.metadata.fromCache) done[k] = 1; if (done.o && done.w && done.c && done.s) { clearTimeout(timer); S.ready = true; S.loadNote = ''; } schedule(); };
  const err = (e) => { clearTimeout(timer); S.ready = true; S.loadNote = 'Mất kết nối kho dữ liệu (' + ((e && e.code) || 'lỗi') + ').'; render(); };
  db.doc('org/main').onSnapshot((s) => { S.org = s.exists ? Object.assign({}, s.data()) : null; fin('o', s); }, err);
  db.collection('workflows').onSnapshot((q) => { S.wfs = q.docs.map((d) => Object.assign({ id: d.id }, d.data())); syncRoles(); needProfiles(S.wfs.flatMap((w) => [w.createdBy].concat(Object.values(w.roles || {}).flatMap((r) => (r.people || []).map((p) => p.uid))))); fin('w', q); }, err);
  db.collection('contracts').onSnapshot((q) => { S.cts = q.docs.map((d) => Object.assign({ id: d.id }, d.data())); fin('c', q); }, err);
  db.collection('statements').onSnapshot((q) => { S.sts = q.docs.map((d) => Object.assign({ id: d.id }, d.data())); needProfiles(S.sts.flatMap((s) => (s.approvals || []).map((a) => a.uid))); fin('s', q); }, err);
  db.collection('skills').onSnapshot((q) => { S.skills = q.docs.map((d) => normSkill(Object.assign({ id: d.id }, d.data()))); S.skLoaded = 1; schedule(); }, () => {});
  db.collection('agents').onSnapshot((q) => { S.agents = q.docs.map((d) => Object.assign({ id: d.id }, d.data())); needProfiles(S.agents.map((a) => a.owner)); schedule(); }, () => {});
  db.collection('events').orderBy('at', 'desc').limit(120).onSnapshot((q) => { S.evs = q.docs.map((d) => Object.assign({ id: d.id }, d.data())); needProfiles(S.evs.map((e) => e.uid)); schedule(); }, () => {});
}

async function loadLines(sid) {
  if (S.lines[sid] || !db) return S.lines[sid];
  S.lines[sid] = { loading: true, flights: [], hotels: [] };
  try {
    const q = await db.collection('stlines').where('sid', '==', sid).get();
    const parts = q.docs.map((d) => d.data()).sort((a, b) => (a.kind === b.kind ? a.n - b.n : a.kind < b.kind ? -1 : 1));
    const L = { flights: [], hotels: [], fullF: [], fullH: [] };
    parts.forEach((p) => { ({ f: L.flights, h: L.hotels, F: L.fullF, H: L.fullH })[p.kind].push(...p.rows.map((r) => JSON.parse(r))); });
    S.lines[sid] = L;
  } catch (e) { S.lines[sid] = { error: true, flights: [], hotels: [] }; }
  schedule();
  return S.lines[sid];
}

/* ================= AI ================= */
const parseJSON = (t) => { const s = String(t || ''); const a = s.indexOf('{'), b = s.lastIndexOf('}'); if (a < 0 || b < a) throw new Error('Agent không trả JSON'); return JSON.parse(s.slice(a, b + 1)); };
async function ai(wf, model, prompt, extra) {
  if (!sample) throw new Error('Trang này chưa được phép gọi Claude. Mở trang trên claude.ai và cho phép khi được hỏi.');
  const cap = (wf && wf.cap && wf.cap.calls) || 0; const used = (wf && wf.usage && wf.usage.calls) || 0;
  if (cap && used >= cap) throw new Error('Đã chạm trần ' + cap + ' lượt gọi AI của workflow. Quản trị tăng trần ở Cài đặt.');
  const opts = { modelTier: (model && model.tier) || 'default', cache: false };
  if (extra && extra.images) opts.images = extra.images;
  if (extra && extra.tools) opts.tools = extra.tools;
  if (extra && extra.onText) opts.onText = extra.onText;
  const r = await sample(prompt, opts);
  if (wf && db) { const u = Object.assign({ calls: 0, units: 0 }, wf.usage || {}); u.calls += 1; u.units = Math.round((u.units + ((model && model.cost) || 1) * (extra && extra.images ? 3 : 1)) * 10) / 10; save('workflows/' + wf.id, { usage: u }, true).catch(() => {}); }
  return r.text;
}

/* ================= điều hướng ================= */
let rq = 0;
function schedule() { if (rq) return; rq = requestAnimationFrame(() => { rq = 0; render(); }); }
window.addEventListener('hashchange', () => { render(); window.scrollTo(0, 0); });
const route = () => (location.hash || '#home').slice(1).split('-');

function render() {
  const a = document.activeElement; const fid = a && a.id; const sel = a && a.selectionStart != null ? [a.selectionStart, a.selectionEnd] : null;
  const [r, ...rest] = route();
  const bare = r === 'setup' || r === 'role' || r === 'new';
  $('#app').classList.toggle('bare', bare);
  renderSide();
  const v = $('#view'); const top = $('#top');
  top.innerHTML = '';
  if (!S.ready) { v.innerHTML = '<p class="sub">Đang tải dữ liệu…</p>'; return; }
  if (!S.impTried && S.skLoaded && S.me && canAsset(null) && (!S.skills.some((x) => x.pack) || S.skills.some((x) => x.pack && x.pack.version < PACK_VERSION))) { S.impTried = 1; setTimeout(() => A['sk-import']({ auto: 1 }), 0); }
  let html = '';
  try {
    if (r === 'new') { top.innerHTML = wizBar(null, 1); html = vNew(); }
    else if (r === 'setup') { const wf = wfOf(rest[0]); top.innerHTML = wizBar(wf, +(rest[1] || 1)); html = vSetup(rest[0], +(rest[1] || 1)); }
    else if (r === 'role') { top.innerHTML = roleBar(wfOf(rest[0]), rest[1]); html = vRole(rest[0], rest[1]); }
    else if (r === 'workflows') html = vWorkflows();
    else if (r === 'wf') html = vWf(rest[0], rest[1] || 'tongquan');
    else if (r === 'ct') html = vContract(rest[0]);
    else if (r === 'st') html = vStatement(rest[0], rest[1] || 'kiemtra');
    else if (r === 'stnew') html = vStNew(rest[0]);
    else if (r === 'members') html = vMembers();
    else if (r === 'agents') html = vAgents();
    else if (r === 'agent') html = vAgent(rest[0]);
    else if (r === 'skills') html = vSkills();
    else if (r === 'skill') html = vSkill(rest[0]);
    else if (r === 'dataroom') html = vDataroom();
    else if (r === 'log') html = vLog();
    else html = vHome();
  } catch (e) { html = '<div class="alert err">Lỗi hiển thị: ' + esc(e.message) + '</div>'; console.error(e); }
  let dock = ''; try { dock = chatDock(); } catch (e) { console.error(e); }
  v.innerHTML = (S.loadNote ? '<div class="alert warn">' + esc(S.loadNote) + '</div>' : '') + html + dock;
  document.body.classList.toggle('chat-on', !!dock);
  if (fid) { const el = document.getElementById(fid); if (el) { el.focus(); if (sel && el.setSelectionRange) try { el.setSelectionRange(sel[0], sel[1]); } catch (e) { /* ô không hỗ trợ */ } } }
  afterRender();
}
const WIZ = [['Vấn đề'], ['Chọn workflow'], ['Tuỳ biến', 1], ['Vai trò'], ['Thiết lập'], ['Kích hoạt']];
function wizBar(wf, step) {
  return '<header class="wiz"><div class="row"><div class="col" style="gap:2px"><span class="small muted">Workflows · Thiết lập workflow</span><span style="font-size:18px;line-height:24px;font-weight:700">' + esc(wf ? wf.name : 'Workflow mới') + '</span></div><span class="sp small muted row" style="gap:6px">' + (wf ? ic('check', 's') + 'Đã lưu nháp' : '') + '</span>' + (wf && wf.status === 'draft' && isAdmin(wf) ? '<button class="btn ghost dan" data-a="wf-del" data-id="' + wf.id + '">Xoá workflow</button>' : '') + '<a class="btn" href="#workflows">Lưu &amp; thoát</a></div>'
    + '<ol aria-label="Các bước thiết lập">' + WIZ.map(([l, opt], i) => { const n = i + 1; const done = wf && (n < step || (wf.status === 'active' && n !== step)); const cur = n === step; const href = wf ? '#setup-' + wf.id + '-' + n : '#new'; return '<li><a href="' + href + '" class="' + (cur ? 'cur' : done ? 'done' : '') + '"' + (cur ? ' aria-current="step"' : '') + '><span class="c">' + (done ? ic('check', 's') : n) + '</span>' + l + (opt ? '<span class="opt">tuỳ chọn</span>' : '') + '</a>' + (n < WIZ.length ? ic('right', 's muted') : '') + '</li>'; }).join('') + '</ol></header>';
}
function roleBar(wf, rid) {
  return '<header class="wiz" style="padding-bottom:14px"><div class="row"><div class="col" style="gap:2px"><span class="small muted">Nhận vai trò · ' + esc(wf ? wf.name : '') + '</span><span style="font-size:18px;line-height:24px;font-weight:700">' + esc(RNAME[rid] || '') + '</span></div><a class="btn sp" href="#home">Để sau</a></div></header>';
}
const SNAV = [['#home', 'home', 'Trang chủ'], ['#workflows', 'wf', 'Workflows'], ['#agents', 'spark', 'Agents'], ['#skills', 'layers', 'Skills'], ['#dataroom', 'folder', 'Dataroom'], ['#members', 'team', 'Thành viên'], ['#log', 'log', 'Nhật ký']];
const NAV_OF = { home: '#home', workflows: '#workflows', wf: '#workflows', ct: '#workflows', st: '#workflows', stnew: '#workflows', agents: '#agents', agent: '#agents', skills: '#skills', skill: '#skills', dataroom: '#dataroom', members: '#members', log: '#log' };
function renderSide() {
  const cur = NAV_OF[route()[0]] || '#home';
  const roles = myRoles();
  if (!S.acting || !roles.includes(S.acting)) S.acting = roles[0] || null;
  const nTask = tasks().length;
  const opts = roles.map((r) => '<option value="' + r + '"' + (S.acting === r ? ' selected' : '') + '>' + esc(RNAME[r]) + '</option>').join('');
  const anyAdmin = S.wfs.some(isAdmin) || S.owner; const o = S.org || {};
  $('#side').innerHTML = '<div class="logo"><img src="img/xperise-logo.png" alt="xperise" style="height:28px;width:auto;display:block"></div>'
    + '<div class="orgsw"><span class="ab">' + esc((o.short || 'UTS').slice(0, 3).toUpperCase()) + '</span><span style="flex:1;display:flex;flex-direction:column"><b style="font-size:14px;line-height:20px">' + esc(o.short || 'Công ty của bạn') + '</b><span class="small muted">Bản chạy thử (POC)</span></span>' + ic('updown', 's muted') + '</div>'
    + '<nav class="navl" aria-label="Điều hướng chính">' + SNAV.map(([h, i, l]) => '<a class="nav' + (cur === h ? ' on' : '') + '" href="' + h + '">' + ic(i) + '<span style="flex:1">' + l + '</span>' + (h === '#home' && nTask ? '<span class="n">' + nTask + '</span>' : '') + '</a>').join('') + '</nav>'
    + '<div class="sidefoot"><div class="sep"></div>'
    + (roles.length ? '<label class="rolesw">Đang làm với vai trò<select id="actsel" aria-label="Vai trò đang làm">' + opts + '</select>' + (anyAdmin ? '<span>Người thiết lập được đóng vai mọi vai trò để chạy thử; thao tác vẫn ghi đúng tên bạn.</span>' : '') + '</label>' : '')
    + (S.me ? '<div class="who">' + avatar(S.me.id) + '<span><b>' + esc(S.me.name || 'Bạn') + '</b><small>' + (anyAdmin ? 'Quản trị tổ chức' : esc(roles.map((r) => RNAME[r]).join(', '))) + '</small></span></div>' : '<div class="who muted">Chưa đăng nhập</div>')
    + '</div>';
}

/* ================= việc của tôi ================= */
function tasks() {
  const out = []; const r = S.acting; if (!r) return out;
  S.wfs.forEach((wf) => {
    if (!canAct(wf, r)) return;
    if (r === 'admin' && wf.status === 'draft') out.push({ wf, t: 'Tiếp tục thiết lập "' + (wf.name || 'workflow') + '"', d: 'Bước ' + (wf.step || 1) + '/6', href: '#setup-' + wf.id + '-' + (wf.step || 1), tone: 'warn' });
    if (wf.status !== 'active') return;
    if (r !== 'admin' && inRole(wf, r) && roleStepsOf(wf, r).length && !(wf.accepted || {})[r + ':' + S.me.id]) out.push({ wf, t: 'Nhận vai trò ' + RNAME[r] + ' và thiết lập agent', d: wf.name, href: '#role-' + wf.id + '-' + r, tone: 'info' });
    S.cts.filter((c) => c.wf === wf.id).forEach((c) => {
      if (r === 'ketoan' && (c.status === 'draft' || c.status === 'returned' || c.status === 'new')) out.push({ wf, t: (c.status === 'returned' ? 'Sửa hợp đồng bị trả về: ' : 'Kiểm tham số hợp đồng: ') + ctName(c), d: 'Chặng 1 · bước 1.1', href: '#ct-' + c.id, tone: c.status === 'returned' ? 'err' : '' });
      if (r === ctRole(wf) && c.status === 'submitted') out.push({ wf, t: 'Duyệt tham số hợp đồng ' + ctName(c), d: 'Chặng 1 · bước ' + ctCode(wf), href: '#ct-' + c.id, tone: 'warn' });
      if (r === 'admin' && c.status === 'approved') out.push({ wf, t: 'Đặt cấu hình hệ thống cho ' + ctName(c), d: 'Chặng 2 · từng công ty một', href: '#ct-' + c.id, tone: 'warn' });
    });
    S.sts.filter((s) => s.wf === wf.id).forEach((s) => {
      const lab = stLabel(s);
      if (r === 'ketoan' && (s.status === 'draft' || s.status === 'returned')) out.push({ wf, t: (s.status === 'returned' ? 'Sửa bảng kê bị trả về: ' : 'Hoàn thiện và nộp bảng kê ') + lab, d: 'Chặng 3 · bước 3.1', href: '#st-' + s.id, tone: s.status === 'returned' ? 'err' : '' });
      if (REVIEWING.includes(s.status) && atRole(s) === r) { const b = findStep(wf, (x, g) => x.approval && x.role === r && g.num === 3) || {}; out.push({ wf, t: 'Duyệt bảng kê ' + lab, d: 'Bước ' + (b.code || '') + ' · SLA ' + (b.sla || '–') + 'h · ' + ty((s.totals || {}).total), href: '#st-' + s.id, tone: 'warn' }); }
      if (r === 'ketoan' && s.status === 'approved') out.push({ wf, t: 'Gửi khách bảng kê ' + lab, d: 'Đã duyệt đủ', href: '#st-' + s.id + '-gui', tone: 'info' });
      if (r === 'ketoan' && s.status === 'sent' && s.due && fromIso(s.due) < today()) out.push({ wf, t: 'Quá hạn phản hồi: ' + lab, d: 'Ghi nhận chấp nhận theo hợp đồng', href: '#st-' + s.id + '-gui', tone: 'info' });
      if (r === 'ketoan' && s.status === 'disputed') out.push({ wf, t: 'Xử lý phản hồi lệch: ' + lab, d: 'Mở lượt điều chỉnh', href: '#st-' + s.id + '-gui', tone: 'err' });
    });
  });
  return out;
}
const ctName = (c) => ((c.params && c.params.ten && c.params.ten.v) || c.custName || c.fileName || 'hợp đồng mới');
const stLabel = (s) => (s.code || s.customerName || 'Khách') + ' ' + periodName(s) + (s.version > 1 ? ' (bản ' + s.version + ')' : '');
const periodName = (s) => { const d = fromIso(s.from); if (!d) return ''; return 'T' + String(d.getMonth() + 1).padStart(2, '0') + '.' + d.getFullYear() + (s.dot ? ' Đợt ' + s.dot : ''); };

function vHome() {
  if (!S.wfs.length) return '<section class="hero"><span class="ic">' + ic('wf') + '</span><div class="col" style="gap:6px;flex:1"><h1>Chưa có workflow nào</h1><p class="sub">Mô tả vấn đề, chọn mẫu Hợp đồng &amp; Bảng kê, gán người và agent rồi kích hoạt. Sau đó Kế toán tải hợp đồng và file raw để chạy bảng kê thật.</p></div><a class="btn pri" href="#new">' + ic('plus', 's') + 'Tạo workflow đầu tiên</a></section>';
  const T = tasks(); const r = S.acting; const f = S.draft['home-f'] || 'all';
  const kind = (t) => t.tone === 'err' ? 'tra' : t.tone === 'warn' ? 'duyet' : 'khac';
  const tabs = [['all', 'Tất cả'], ['duyet', 'Chờ duyệt'], ['tra', 'Bị trả về'], ['khac', 'Việc khác']];
  const list = T.filter((t) => f === 'all' || kind(t) === f);
  const icon = (t) => /hợp đồng|tham số|cấu hình/i.test(t.t) ? 'HĐ' : /bảng kê/i.test(t.t) ? 'BK' : /vai trò/i.test(t.t) ? 'VT' : 'WF';
  const live = S.sts.filter((s) => s.status !== 'superseded');
  return '<div class="col" style="gap:4px"><span class="crumb">Trang chủ · ' + esc((S.me && S.me.name) || '') + ', ' + esc(RNAME[r] || '') + '</span><h1>Chào ' + esc((S.me && S.me.name) || 'bạn') + ', có ' + T.length + ' việc chờ bạn</h1></div>'
    + '<div class="g4">' + [['Hợp đồng đang hiệu lực', S.cts.filter((c) => c.status === 'active').length, 'trên ' + S.cts.length + ' hợp đồng'], ['Bảng kê đang chạy', live.filter((s) => ['draft', 'returned', 'review', 'submitted', 'cao_ok', 'hod_ok', 'approved'].includes(s.status)).length, 'soạn, sửa, duyệt'], ['Đã gửi, chờ khách', live.filter((s) => s.status === 'sent' || s.status === 'disputed').length, 'gồm khách báo lệch'], ['Lượt gọi AI', S.wfs.reduce((a, w) => a + ((w.usage && w.usage.calls) || 0), 0), 'mọi workflow']].map(([l, n, sub]) => '<div class="kpi"><span>' + l + '</span><b>' + n + '</b><span>' + sub + '</span></div>').join('') + '</div>'
    + '<div class="g75"><section class="card"><div class="row"><span class="eyebrow">Việc chờ tôi · hộp việc chung</span><span class="sp small muted">Sắp theo SLA rồi rủi ro</span></div><nav class="tabs line">' + tabs.map(([k, l]) => '<a href="#home" data-a="home-f" data-v="' + k + '" class="' + (f === k ? 'on' : '') + '">' + l + ' <span class="muted">' + T.filter((t) => k === 'all' || kind(t) === k).length + '</span></a>').join('') + '</nav>'
    + (list.length ? '<div class="col" style="gap:8px">' + list.map((t, i) => '<a class="task' + (i === 0 && t.tone === 'warn' ? ' hot' : '') + '" href="' + t.href + '"><span class="ic32" style="' + (icon(t) === 'VT' ? 'background:var(--color-surface-accent);color:var(--color-action-accent-primary-hover)' : '') + '">' + icon(t) + '</span><span class="col" style="gap:0;flex:1"><b>' + esc(t.t) + '</b><span class="small muted">' + esc(t.wf.name) + ' · ' + esc(t.d) + '</span></span>' + tag(t.tone === 'err' ? 'Bị trả về' : t.tone === 'warn' ? 'Chờ bạn' : 'Mới', t.tone) + '<span class="btn sm">Mở</span></a>').join('') + '</div>' : '<div class="empty">' + ic('check') + 'Không có việc nào chờ vai trò ' + esc(RNAME[r] || '') + '.</div>')
    + '<span class="small muted">Mọi việc cần người quyết định đều về đây, dù agent báo ở đâu. Quyết định (duyệt, sửa, trả về) luôn làm trên màn của bước.</span></section>'
    + '<section class="card"><div class="row"><span class="eyebrow">Hoạt động gần đây</span><a class="sp small" href="#log">Nhật ký</a></div><div class="list">' + (S.evs.slice(0, 8).map(evLine).join('') || '<span class="muted small">Chưa có hoạt động.</span>') + '</div></section></div>';
}
const evLine = (e) => '<div class="row" style="gap:8px;align-items:flex-start">' + avatar(e.uid) + '<span class="col" style="gap:0;flex:1"><span class="small"><b>' + esc(pname(e.uid)) + '</b> ' + (e.role ? '(' + esc(RNAME[e.role] || e.role) + ') ' : '') + esc(e.act) + (e.detail ? ': ' + esc(e.detail) : '') + '</span><span class="small muted">' + tshow(e.at) + '</span></span></div>';

/* ================= tạo & thiết lập workflow (hành trình A) ================= */
function vNew() {
  return '<section class="card big" style="max-width:640px"><h1>Tạo workflow mới</h1><p class="sub">Đặt tên rồi đi qua 6 bước thiết lập. Workflow, agent và skill là tài sản của công ty.</p><label class="f">Tên workflow<input type="text" id="nw-name" value="' + esc(dv('nw-name', 'Hợp đồng & Bảng kê')) + '"></label><div class="row"><a class="btn" href="#workflows">Huỷ</a><button class="btn pri sp" data-a="wf-create">Tạo và bắt đầu</button></div></section>';
}
const CHIPS = [['Thu thiếu so với hợp đồng', 'Thu tiền khách thiếu so với hợp đồng: chiết khấu và phí trên bảng kê không đúng điều khoản đã ký.'], ['Bảng kê gửi chậm', 'Bảng kê gửi khách chậm vì kế toán phải kiểm tay từng khách mỗi kỳ.'], ['Cấu hình giá sai trên hệ thống', 'Cấu hình chiết khấu và phí trên hệ thống nội bộ không khớp hợp đồng mới ký.'], ['Duyệt chi phí công tác', 'Duyệt chi phí công tác mất nhiều thời gian, mỗi chuyến một kiểu, khó kiểm.']];
function vSetup(id, step) {
  const wf = wfOf(id); if (!wf) return '<div class="alert warn">Không tìm thấy workflow.</div>';
  if (!isAdmin(wf)) return '<div class="alert warn">Chỉ người thiết lập workflow mới sửa được phần này.</div>';
  const last = WIZ.length;
  const nav = '<div class="row">' + (step > 1 ? '<a class="btn" href="#setup-' + wf.id + '-' + (step - 1) + '">Quay lại</a>' : '') + (wf.status === 'active' && step === last ? '' : '<button class="btn pri sp" data-a="setup-next" data-id="' + wf.id + '" data-step="' + step + '">' + (step < last ? 'Lưu và tiếp tục' : 'Kích hoạt workflow') + '</button>') + '</div>';
  const tp = TEMPLATES[0];
  let body = '';
  if (step === 1) {
    const txt = dv('su-problem', wf.problem || ''); const sug = S.busy.sug;
    body = '<section class="card big" style="gap:0;padding:0"><div class="row" style="padding:16px 20px;border-bottom:1px solid var(--color-border-tertiary)"><span class="ic40" style="width:36px;height:36px">' + ic('spark') + '</span><span class="col" style="gap:0;flex:1"><h1 style="font-family:var(--font-family-sans-serif);font-size:18px;line-height:24px;letter-spacing:0">Bạn đang gặp vấn đề gì?</h1><span class="small muted">Kể bằng lời của bạn. AI xếp các mẫu bên dưới theo mức phù hợp, bạn quyết định chọn mẫu nào.</span></span>' + tag('AI đề xuất · người quyết định', 'ai') + '</div>'
      + '<div class="col" style="padding:20px;gap:14px"><div class="row" style="align-items:flex-start;gap:10px"><span class="av sm ai">AI</span><div class="bubble">Chào ' + esc((S.me && S.me.name) || 'bạn') + '. Công ty bạn đang mất thời gian hay mất tiền ở đâu? Nói quy mô, hệ thống đang dùng và chỗ hay sai, mình gợi ý chính xác hơn.</div></div>'
      + (wf.problem ? '<div class="row" style="justify-content:flex-end"><div class="bubble me" style="max-width:640px">' + esc(wf.problem) + '</div></div>' : '')
      + (S.busy.suggest ? '<div class="row small" style="color:var(--color-action-accent-primary-hover)">' + ic('spark', 's') + 'Đang đọc mô tả và so với các mẫu trên marketplace…</div>' : '')
      + (sug ? '<div class="row" style="align-items:flex-start;gap:10px"><span class="av sm ai">AI</span><div class="bubble ai">' + esc(sug) + ' Bạn xem chi tiết rồi quyết định.</div></div>' : '') + '</div>'
      + '<div class="col" style="padding:16px 20px 20px;border-top:1px solid var(--color-border-tertiary);gap:12px"><label class="f">Mô tả vấn đề<textarea id="su-problem" rows="2" placeholder="Ví dụ: mỗi tháng thu tiền khách ít hơn hợp đồng vì bảng kê sai chiết khấu…">' + esc(txt) + '</textarea></label>'
      + '<div class="row"><span class="small muted">Gợi ý</span>' + CHIPS.map(([l, t], i) => '<button class="sugg' + (txt === t ? ' on' : '') + '" data-a="chip" data-i="' + i + '">' + esc(l) + '</button>').join('') + '<button class="btn pri sp" data-a="suggest" data-id="' + wf.id + '"' + (S.busy.suggest ? ' disabled' : '') + '>' + ic('send', 's') + (S.busy.suggest ? 'Đang phân tích…' : 'Gửi') + '</button></div></div></section>'
      + '<div class="row"><div class="col" style="gap:4px"><h2 style="font-size:20px">Marketplace mẫu workflow</h2><span class="small muted">' + TEMPLATES.length + ' mẫu · chỉ mẫu đang phát hành chọn được</span></div></div>'
      + '<article class="tpl feat"><div class="row">' + tag(wf.template === tp.id ? 'Đã chọn' : 'Mẫu nổi bật', 'solid') + tag('Đang phát hành', 'ok') + '<span class="small muted">' + esc(tp.dept) + ' · tác giả ' + esc(tp.by) + '</span></div><span style="font-family:var(--font-family-display);font-weight:700;font-size:20px;line-height:24px">' + esc(tp.name) + '</span><span class="muted">' + esc(tp.desc) + '</span><div class="row small muted"><span><b style="color:var(--color-text-default)">3</b> chặng: Hợp đồng → Cấu hình hệ thống → Bảng kê</span><span><b style="color:var(--color-text-default)">4</b> vai trò</span><span>Người + Agent</span><span>AI ước tính ~<b style="color:var(--color-text-default)">' + esc(tp.cost) + '</b></span><button class="btn ' + (wf.template === tp.id ? 'pri' : '') + ' sp" data-a="tpl" data-id="' + wf.id + '" data-t="' + tp.id + '">' + (wf.template === tp.id ? ic('check', 's') + 'Đã chọn' : 'Dùng mẫu này') + '</button></div></article>'
      + '<div class="g3">' + TEMPLATES.slice(1).map((t) => '<article class="tpl soon"><div class="row">' + tag('Sắp có') + '</div><h3>' + esc(t.name) + '</h3><span class="small muted" style="flex:1">' + esc(t.desc) + '</span><div class="row small muted"><span>' + esc(t.dept) + '</span><span>' + esc(t.shape) + '</span><span>AI ~' + esc(t.cost) + '</span></div></article>').join('') + '</div>';
  } else if (step === 2) {
    body = '<div><h1>' + esc(tp.name) + '</h1><p class="sub">' + esc(tp.desc) + '</p></div><div class="g3">'
      + [['Chặng 1 · Hợp đồng', ['1.1 Kế toán tải hợp đồng, agent trích tham số kèm số trang', '1.2 Head of Demand duyệt tham số (người + agent)']], ['Chặng 2 · Cấu hình hệ thống', ['2.1 Người thiết lập đặt cấu hình trên hệ thống tính giá, từng công ty một, ghi giá trị cũ', '2.2 Đọc lại và kích hoạt hợp đồng']], ['Chặng 3 · Bảng kê', ['3.1 Kế toán dựng bảng kê từ raw, máy kiểm và agent rà soát', '3.2 CAO duyệt (người + agent)', '3.3 Head of Demand duyệt (người + agent)', '3.4 CEO duyệt khi vượt ngưỡng', '3.5 Gửi khách, theo dõi phản hồi']]].map(([t, s]) => '<section class="card"><span class="eyebrow">' + esc(t.split(' · ')[0]) + '</span><h3>' + esc(t.split(' · ')[1]) + '</h3><ol style="margin:0;padding-left:18px" class="small">' + s.map((x) => '<li>' + esc(x) + '</li>').join('') + '</ol></section>').join('') + '</div>'
      + '<div class="g2"><section class="card"><h2>Vai trò</h2><div class="list">' + ROLES.filter((r) => !r.custom).map((r) => '<div class="row"><b>' + r.name + '</b>' + (r.req ? tag('Bắt buộc', 'warn') : tag('Tuỳ chọn')) + '<span class="small muted sp">' + esc(r.steps.join(' · ')) + '</span></div>').join('') + '</div></section><section class="card"><h2>Chi phí AI ước tính</h2><b style="font-size:26px;line-height:32px">' + esc(tp.cost) + '</b><span class="small muted">Cho khoảng 800 khách mỗi tháng với Claude Sonnet. Đổi mô hình từng agent ở bước Vai trò; đặt trần ở bước Thiết lập.</span></section></div>';
  } else if (step === 3) {
    body = vCustomize(wf);
  } else if (step === 4) {
    body = '<div><h1>Ai làm, agent nào hỗ trợ</h1><p class="sub">Chọn người có sẵn trong công ty hoặc mời bằng email, và gắn agent (kèm skill) cho từng vai trò. Vai trò chưa có người thì bạn giữ tạm, không chặn kích hoạt.</p></div>' + starterBox()
      + adminEditor(wf) + usedRoles(wf).map((r) => roleEditor(wf, r)).join('')
      + (unusedRoles(wf).length ? '<div class="alert small row" style="gap:8px">' + ic('info', 's') + '<span style="flex:1">Không cần mời <b>' + esc(unusedRoles(wf).map((r) => r.name).join(', ')) + '</b>: vai trò này không có bước nào sau khi tuỳ biến. Muốn dùng lại thì gắn vai trò vào một bước ở <a href="#setup-' + wf.id + '-3">Tuỳ biến</a>.</span></div>' : '');
  } else if (step === 5) {
    const o = S.org || {}; const R = wf.rules || {};
    body = '<div><h1>Thiết lập chung</h1><p class="sub">Thông tin in trên bảng kê, quy tắc và trần chi phí AI.</p></div><div class="g2"><section class="card"><h2>Thông tin bên bán</h2>'
      + [['og-name', 'Tên đơn vị bán hàng', o.name], ['og-short', 'Tên ngắn', o.short], ['og-mst', 'Mã số thuế', o.mst], ['og-addr', 'Địa chỉ', o.addr], ['og-phone', 'Điện thoại', o.phone], ['og-bank', 'Số tài khoản và ngân hàng', o.bank]].map(([id, l, v]) => '<label class="f">' + l + '<input type="text" id="' + id + '" value="' + esc(dv(id, v)) + '"></label>').join('')
      + '<label class="f">Trần lượt gọi AI mỗi tháng<small>Chạm trần thì agent dừng, người vẫn làm tiếp được</small><input type="number" min="0" id="cap-calls" value="' + esc(dv('cap-calls', (wf.cap && wf.cap.calls) || 500)) + '"></label></section>'
      + '<section class="card"><h2>Quy tắc</h2><span class="eyebrow">Quy tắc cứng · không bỏ qua được</span>' + HARD.map(([id, t]) => '<label class="chk"><input type="checkbox" id="hr-' + id + '"' + (dv('hr-' + id, (R.hard || {})[id] !== false) ? ' checked' : '') + '><span>' + esc(t) + '</span></label>').join('')
      + '<span class="eyebrow">Máy kiểm trên mỗi bảng kê</span>' + C.CHECKS.map((c) => '<label class="chk"><input type="checkbox" id="ck-' + c.id + '"' + (dv('ck-' + c.id, (R.checks || {})[c.id] !== false) ? ' checked' : '') + '><span>' + esc(c.label) + ' ' + tag(c.sev === 'error' ? 'Lỗi' : 'Cảnh báo', c.sev === 'error' ? 'err' : 'warn') + '</span></label>').join('')
      + '<label class="f">Nguyên tắc mềm cho agent<small>Mỗi dòng một nguyên tắc; agent đọc khi rà soát</small><textarea id="soft" placeholder="Ví dụ:&#10;Phí dịch vụ khác hợp đồng thì hỏi Head of Demand trước khi sửa&#10;Chênh lệch có lợi cho khách cũng phải báo, để giữ uy tín">' + esc(dv('soft', (R.soft || []).join('\n'))) + '</textarea></label>' + softTools(wf) + '</section></div>';
  } else {
    const chk = setupCheck(wf);
    body = '<div><h1>Kiểm tra và kích hoạt</h1><p class="sub">Lỗi chặn không bỏ qua được; cảnh báo vẫn kích hoạt được.</p></div><section class="card">' + chk.map((c) => '<div class="alert ' + c.tone + '">' + esc(c.t) + '</div>').join('')
      + '<div class="list">' + usedRoles(wf).map((r) => { const x = (wf.roles || {})[r.id] || {}; const ag = roleAgent(wf, r.id); return '<div class="row"><b style="min-width:140px">' + r.name + '</b><span class="small">' + esc((x.people || []).map(pname).join(', ') || 'Bạn giữ tạm') + '</span><span class="sp small muted">' + (x.mode === 'khong' ? 'Không dùng agent' : x.mode === 'nguoi_chon' && !ag ? 'Người nhận tự chọn agent' : ag ? esc(ag.name) + ' · ' + (ag.skills || []).length + ' skill' : 'Agent của mẫu · ' + esc(((MODELS.find((m) => m.id === (x.model || 'sonnet')) || MODELS[1]).name)) + ', chưa gắn skill') + '</span></div>'; }).join('') + '</div>'
      + '<p class="small muted">Kích hoạt xong, người được giao nhận việc "Nhận vai trò" ở Trang chủ. Workflow chạy ngay; vai trò trống rơi về bạn.</p></section>'
      + (wf.status === 'active' ? '<div class="alert ok">Workflow đang chạy từ ' + dshow(wf.activatedAt) + '. <a href="#wf-' + wf.id + '-tongquan">Mở workflow</a></div>' : '');
  }
  return body + nav;
}
function roleEditor(wf, r) {
  const x = (wf.roles || {})[r.id] || {}; const ppl = x.people || [];
  const res = S.draft['srch-' + r.id + '-res'] || [];
  const mode = x.mode || 'chon_ngay';
  return '<section class="card"><div class="row"><h2>' + esc(r.name) + '</h2>' + (r.req ? tag('Bắt buộc', 'warn') : tag('Tuỳ chọn')) + tag(ppl.length ? 'Sẽ mời' : (r.req ? 'Cần người' : 'Bạn giữ tạm'), ppl.length ? 'info' : (r.req ? 'warn' : '')) + '<span class="small muted sp">' + esc(roleStepsOf(wf, r.id).join(' · ')) + '</span></div>'
    + '<div class="g2"><div class="col"><span class="eyebrow">Người</span><div class="row">' + (ppl.length ? ppl.map((p, i) => '<span class="badge badge-primary" style="padding:4px 4px 4px 10px">' + esc(pname(p)) + (p.email && !p.uid ? ' (mời)' : '') + '<button class="btn ghost sm" style="min-height:20px;padding:0 4px" aria-label="Bỏ ' + esc(pname(p)) + '" data-a="rm-person" data-id="' + wf.id + '" data-r="' + r.id + '" data-i="' + i + '">×</button></span>').join('') : '<span class="small muted">Chưa có người. Việc của ' + esc(r.name) + ' sẽ về bạn.</span>') + '</div>'
    + '<label class="f">Chọn người có sẵn trong công ty<input type="search" id="srch-' + r.id + '" placeholder="Tìm theo tên" value="' + esc(dv('srch-' + r.id, '')) + '" data-search="' + r.id + '"></label>'
    + (res.length ? '<div class="list">' + res.map((h) => '<div class="row"><span class="av sm" style="background:' + colorOf(h.id) + '">' + esc((h.name || '?').slice(0, 2).toUpperCase()) + '</span><span style="flex:1">' + esc(h.name || 'Thành viên') + '</span><button class="btn sm" data-a="add-person" data-id="' + wf.id + '" data-r="' + r.id + '" data-uid="' + esc(h.id) + '" data-name="' + esc(h.name || '') + '">Thêm</button></div>').join('') + '</div>' : '')
    + '<div class="row"><input type="email" id="em-' + r.id + '" placeholder="hoặc mời người mới qua email" value="' + esc(dv('em-' + r.id, '')) + '" style="flex:1"><button class="btn sm" data-a="add-email" data-id="' + wf.id + '" data-r="' + r.id + '">Mời</button></div></div>'
    + '<div class="col"><span class="eyebrow">Agent</span><div class="pill-btns">' + [['chon_ngay', 'Chọn ngay'], ['nguoi_chon', 'Để người nhận chọn'], ['khong', 'Không dùng agent']].map(([k, l]) => '<button data-a="mode" data-id="' + wf.id + '" data-r="' + r.id + '" data-v="' + k + '" class="' + (mode === k ? 'on' : '') + '">' + l + '</button>').join('') + '</div>'
    + (mode !== 'khong' ? agentSelect('ags-' + r.id, x.agentId || '', 'data-a="agentpick" data-id="' + wf.id + '" data-r="' + r.id + '"') + agentCard(roleAgent(wf, r.id)) : '')
    + (mode === 'chon_ngay' && !roleAgent(wf, r.id) ? modelSelect('mdl-' + r.id, x.model || 'sonnet', 'data-a="model" data-id="' + wf.id + '" data-r="' + r.id + '"') : (mode === 'khong' ? '<span class="small muted">' + (r.id === 'ketoan' ? 'Kế toán tự đọc hợp đồng và soạn bảng kê.' : 'Bước duyệt bắt buộc người + agent sẽ báo lỗi ở bước Kích hoạt.') + '</span>' : (mode === 'nguoi_chon' ? '<span class="small muted">Người nhận vai trò chọn agent và mô hình khi nhận việc.</span>' : '')))
    + '</div></div></section>';
}
const modelSelect = (id, val, attr) => '<label class="f">Mô hình AI<select id="' + id + '" ' + attr + '>' + MODELS.map((m) => '<option value="' + m.id + '"' + (m.id === val ? ' selected' : '') + (m.na ? ' disabled' : '') + '>' + m.name + ' · ' + m.note + '</option>').join('') + '</select></label>';
function setupCheck(wf) {
  const out = [];
  if (wf.template !== 'hdbk') out.push({ tone: 'err', t: 'Chưa chọn mẫu workflow (bước 1).' });
  usedRoles(wf).forEach((r) => { const x = (wf.roles || {})[r.id] || {}; if (r.req && !(x.people || []).length) out.push({ tone: 'warn', t: 'Vai trò ' + r.name + ' chưa có người: bạn giữ tạm.' }); if (r.id !== 'ketoan' && x.mode === 'khong' && (r.id !== 'ceo' || (wf.options || {}).ceoStep !== false)) out.push({ tone: 'err', t: 'Bước duyệt của ' + r.name + ' cần cả người và agent: chọn agent ở bước 4.' }); });
  unusedRoles(wf).forEach((r) => { if ((((wf.roles || {})[r.id] || {}).people || []).length) out.push({ tone: 'warn', t: 'Vai trò ' + r.name + ' đã có người nhưng không còn bước nào: họ sẽ không nhận việc.' }); });
  const o = S.org || {}; if (!o.name || !o.mst) out.push({ tone: 'warn', t: 'Thiếu tên hoặc mã số thuế bên bán: bảng kê xuất ra sẽ thiếu phần đầu.' });
  if (!out.length) out.push({ tone: 'ok', t: 'Đủ điều kiện kích hoạt.' });
  return out;
}

/* ================= danh sách workflow ================= */
function vWorkflows() {
  return '<div class="row" style="align-items:flex-end"><div class="col" style="gap:6px"><h1>Workflows</h1><p class="sub">Mọi workflow của công ty: đang chạy, đang thiết lập, tạm dừng. Bấm một workflow để vào xem, thao tác và kiểm tra.</p></div><a class="btn pri sp" href="#new">' + ic('plus', 's') + 'Tạo workflow mới</a></div>'
    + (S.wfs.length ? S.wfs.map((w) => { const sts = S.sts.filter((s) => s.wf === w.id && s.status !== 'superseded'); const ppl = [w.createdBy].concat(ROLES.flatMap((r) => (((w.roles || {})[r.id] || {}).people || []).map((p) => p.uid))).filter((v, i, a) => v && a.indexOf(v) === i);
      return '<article class="card big" style="display:grid;grid-template-columns:minmax(0,1.4fr) minmax(0,2fr) auto;gap:20px;align-items:center;' + (w.status === 'active' ? 'border:2px solid var(--color-border-primary,var(--color-action-theme-primary))' : '') + '"><div class="col" style="gap:4px"><div class="row" style="gap:8px"><span style="font-size:17px;line-height:24px;font-weight:700">' + esc(w.name) + '</span>' + tag(w.status === 'active' ? 'Đang chạy' : w.status === 'paused' ? 'Tạm dừng' : 'Đang thiết lập', w.status === 'active' ? 'ok' : w.status === 'paused' ? '' : 'warn') + '</div><span class="small muted">Từ mẫu xperise · ' + (w.status === 'draft' ? 'dừng ở bước ' + (w.step || 1) + '/6' : 'kích hoạt ' + dshow(w.activatedAt)) + '</span><div class="row" style="gap:4px;margin-top:4px">' + ppl.slice(0, 6).map((u) => avatar(u, 'sm')).join('') + '<span class="small muted">' + ppl.length + ' người</span></div></div>'
        + '<div class="g4" style="gap:8px">' + [['Hợp đồng', S.cts.filter((c) => c.wf === w.id).length], ['Bảng kê đang chạy', sts.filter((s) => ['draft', 'returned', 'review', 'submitted', 'cao_ok', 'hod_ok', 'approved'].includes(s.status)).length], ['Đã gửi khách', sts.filter((s) => ['sent', 'confirmed', 'silent', 'disputed'].includes(s.status)).length], ['Lượt gọi AI', ((w.usage || {}).calls || 0)]].map(([l, n]) => '<span class="col" style="gap:0;padding:8px 10px;border-radius:10px;background:var(--color-surface-secondary)"><b style="font-size:18px;line-height:24px">' + n + '</b><span class="small muted">' + l + '</span></span>').join('') + '</div>'
        + (w.status === 'draft' ? '<div class="row" style="gap:6px;flex-wrap:nowrap">' + (isAdmin(w) ? '<button class="btn ghost sm dan" data-a="wf-del" data-id="' + w.id + '">Xoá</button>' : '') + '<a class="btn" href="#setup-' + w.id + '-' + (w.step || 1) + '">Tiếp tục thiết lập</a></div>' : '<a class="btn pri" href="#wf-' + w.id + '-tongquan">Mở workflow</a>') + '</article>'; }).join('')
      : '<div class="empty">Chưa có workflow. <a class="btn pri" href="#new">Tạo workflow đầu tiên</a></div>')
    + '<p class="small muted" style="margin:0">Workflow, skill và agent đều là tài sản của công ty. Người tạo nghỉ thì workflow vẫn chạy, chỉ cần giao lại vai trò.</p>';
}
const WTABS = [['tongquan', 'Tổng quan'], ['bangke', 'Bảng kê theo khách'], ['hopdong', 'Hợp đồng'], ['hopviec', 'Hộp việc'], ['nguoi', 'Người & agent'], ['caidat', 'Cài đặt']];
function wfHead(wf, tab) {
  const nCt = S.cts.filter((c) => c.wf === wf.id && ['submitted', 'approved', 'returned'].includes(c.status)).length; const nT = wfTasks(wf).length;
  return '<div class="wfhead"><div class="row"><div class="col" style="gap:2px"><a class="small b" href="#workflows">‹ Tất cả workflow</a><div class="row" style="gap:8px"><span style="font-size:20px;line-height:28px;font-weight:700">' + esc(wf.name) + '</span>' + tag(wf.status === 'active' ? 'Đang chạy' : wf.status === 'paused' ? 'Tạm dừng' : 'Đang thiết lập', wf.status === 'active' ? 'ok' : 'warn') + '</div><span class="small muted">Kích hoạt ' + dshow(wf.activatedAt) + ' · 3 chặng · 4 vai trò · ' + S.cts.filter((c) => c.wf === wf.id).length + ' hợp đồng · AI ' + ((wf.usage || {}).calls || 0) + ' lượt</span></div><span class="sp"></span>'
    + (canAct(wf, 'ketoan') && wf.status === 'active' ? '<button class="btn" data-a="ct-new" data-id="' + wf.id + '">' + ic('upload', 's') + 'Tải hợp đồng</button><button class="btn pri" data-a="go-stnew" data-id="' + wf.id + '">' + ic('file', 's') + 'Nộp bảng kê</button>' : '') + '</div>'
    + '<nav class="tabs" aria-label="Các phần của workflow">' + WTABS.map(([k, l]) => { const n = k === 'hopdong' ? nCt : k === 'hopviec' ? nT : 0; return '<a href="#wf-' + wf.id + '-' + k + '" class="' + (k === tab ? 'on' : '') + '"' + (k === tab ? ' aria-current="page"' : '') + '>' + l + (n ? '<span class="cnt">' + n + '</span>' : '') + '</a>'; }).join('') + '</nav></div>';
}
function vWf(id, tab) {
  const wf = wfOf(id); if (!wf) return '<div class="alert warn">Không tìm thấy workflow.</div>';
  if (wf.status === 'draft') return '<div class="alert warn">Workflow chưa kích hoạt. <a href="#setup-' + wf.id + '-' + (wf.step || 1) + '">Tiếp tục thiết lập</a></div>';
  const cts = S.cts.filter((c) => c.wf === id), sts = S.sts.filter((s) => s.wf === id && s.status !== 'superseded');
  let body = '';
  if (tab === 'tongquan') {
    const stage = (n, t, href, rows) => '<section class="card"><div class="row"><span class="eyebrow">' + n + '</span><a class="sp small" href="' + href + '">Mở ›</a></div><h3>' + t + '</h3><div class="list">' + rows.map(([l, v, w]) => '<div class="row"><span class="small">' + l + '</span><b class="sp" style="' + (w && v ? 'color:var(--color-action-warning-primary)' : '') + '">' + v + '</b></div>').join('') + '</div></section>';
    body = '<div class="g3">' + stage('Chặng 1', 'Hợp đồng', '#wf-' + id + '-hopdong', [['Đang hiệu lực', cts.filter((c) => c.status === 'active').length], ['Chờ duyệt tham số', cts.filter((c) => c.status === 'submitted').length, 1], ['Kế toán đang kiểm / bị trả về', cts.filter((c) => ['draft', 'returned', 'new'].includes(c.status)).length, 1]])
      + stage('Chặng 2', 'Cấu hình hệ thống', '#wf-' + id + '-hopdong', [['Đã đặt cấu hình', cts.filter((c) => c.status === 'active').length], ['Chờ đặt cấu hình', cts.filter((c) => c.status === 'approved').length, 1]])
      + stage('Chặng 3', 'Bảng kê', '#wf-' + id + '-bangke', [['Đang soạn, duyệt', sts.filter((s) => ['draft', 'returned', 'review', 'submitted', 'cao_ok', 'hod_ok', 'approved'].includes(s.status)).length], ['Đã gửi, chờ khách', sts.filter((s) => s.status === 'sent').length], ['Khách báo lệch', sts.filter((s) => s.status === 'disputed').length, 1]]) + '</div>'
      + '<div class="g2"><section class="card"><h2>Việc trong workflow này</h2><div class="list">' + (wfTasks(wf).slice(0, 8).map((t) => '<a class="row" href="' + t.href + '" style="color:inherit"><span style="flex:1">' + esc(t.t) + '</span>' + tag(RNAME[t.role]) + '</a>').join('') || '<span class="small muted">Không có việc chờ.</span>') + '</div></section>'
      + '<section class="card"><h2>Hoạt động</h2><div class="list">' + (S.evs.filter((e) => e.wf === id).slice(0, 8).map(evLine).join('') || '<span class="small muted">Chưa có.</span>') + '</div></section></div>';
  } else if (tab === 'bangke') {
    const f = S.draft['bk-f'] || 'all';
    const groups = [['all', 'Tất cả'], ['run', 'Đang chạy'], ['sent', 'Đã gửi khách'], ['done', 'Đã chốt']];
    const g = (s) => ['sent', 'disputed'].includes(s.status) ? 'sent' : ['confirmed', 'silent'].includes(s.status) ? 'done' : 'run';
    const list = sts.filter((s) => f === 'all' || g(s) === f).sort((a, b) => String(b.from).localeCompare(String(a.from)) || String(a.code).localeCompare(String(b.code)));
    body = '<section class="card"><div class="row"><div class="pill-btns">' + groups.map(([k, l]) => '<button data-a="bk-f" data-v="' + k + '" class="' + (f === k ? 'on' : '') + '">' + l + ' ' + sts.filter((s) => k === 'all' || g(s) === k).length + '</button>').join('') + '</div></div>'
      + (list.length ? '<div class="tw"><table><thead><tr><th>Khách</th><th>Kỳ</th><th class="n">Dòng</th><th class="n">Tổng tiền (đ)</th><th>Trạng thái</th><th>Hạn</th></tr></thead><tbody>' + list.map((s) => '<tr class="click" data-go="#st-' + s.id + '"><td><b>' + esc(s.customerName || s.code) + '</b><div class="small muted">HĐ ' + esc(s.contractNo || '') + (s.version > 1 ? ' · bản ' + s.version : '') + '</div></td><td>' + esc(periodName(s)) + '<div class="small muted">' + dshow(s.from) + '–' + dshow(s.to) + '</div></td><td class="n">' + (((s.totals || {}).flightN || 0) + ((s.totals || {}).hotelN || 0)) + '</td><td class="n">' + vnd((s.totals || {}).total) + '</td><td>' + tag(ST_NAME[s.status], ST_TONE[s.status]) + '</td><td class="small">' + (s.due ? 'Phản hồi trước ' + dshow(s.due) : '') + '</td></tr>').join('') + '</tbody></table></div>' : '<div class="empty">Chưa có bảng kê. ' + (acts(wf, 'ketoan') ? '<a class="btn pri" href="#stnew-' + id + '">Tạo bảng kê</a>' : 'Kế toán tạo bảng kê khi đến kỳ.') + '</div>') + '</section>';
  } else if (tab === 'hopdong') {
    body = '<section class="card"><div class="row"><h2>Hợp đồng trong workflow</h2><span class="sp small muted">Chỉ hợp đồng dùng trong workflow này</span></div>' + (cts.length ? '<div class="tw"><table><thead><tr><th>Khách · số HĐ</th><th>Tệp</th><th>Kỳ bảng kê thực tế</th><th>Trạng thái</th></tr></thead><tbody>' + cts.map((c) => '<tr class="click" data-go="#ct-' + c.id + '"><td><b>' + esc(ctName(c)) + '</b><div class="small muted">' + esc((c.params && c.params.so && c.params.so.v) || '') + '</div></td><td class="small">' + esc(c.fileName || '') + (c.pages ? ' · ' + c.pages + ' trang' : '') + '</td><td class="small">' + ((c.cfg || {}).split === 1 ? '1 đợt/tháng' : '2 đợt/tháng') + '</td><td>' + tag(ctStName(c) || c.status, CT_TONE[c.status]) + '</td></tr>').join('') + '</tbody></table></div>' : '<div class="empty">Chưa có hợp đồng. ' + (acts(wf, 'ketoan') ? '<button class="btn pri" data-a="ct-new" data-id="' + id + '">Tải hợp đồng</button>' : '') + '</div>') + '</section>';
  } else if (tab === 'hopviec') {
    const T = wfTasks(wf);
    body = '<section class="card"><h2>Mọi việc đang mở trong workflow</h2>' + (T.length ? '<div class="tw"><table><thead><tr><th>Việc</th><th>Vai trò</th><th>Người giữ</th><th></th></tr></thead><tbody>' + T.map((t) => '<tr><td>' + esc(t.t) + '<div class="small muted">' + esc(t.d) + '</div></td><td>' + tag(RNAME[t.role]) + '</td><td class="small">' + esc(holders(wf, t.role)) + '</td><td><a class="btn sm" href="' + t.href + '">Mở</a></td></tr>').join('') + '</tbody></table></div>' : '<div class="empty">Không có việc mở.</div>') + '</section>';
  } else if (tab === 'nguoi') {
    body = '<section class="card"><h2>Vai trò, người và agent</h2><div class="tw"><table><thead><tr><th>Vai trò</th><th>Người</th><th>Agent · mô hình</th><th>Bước</th><th>Đã nhận</th></tr></thead><tbody>'
      + '<tr><td><b>Người thiết lập</b></td><td>' + esc([wf.createdBy].concat(wf.admins || []).filter((v, i, a) => v && a.indexOf(v) === i).map(pname).concat((wf.adminEmails || []).map((e) => e + ' (mời)')).join(', ')) + '</td><td class="small muted">—</td><td class="small">Chặng 2 · giữ tạm vai trò trống</td><td></td></tr>'
      + usedRoles(wf).map((r) => { const x = (wf.roles || {})[r.id] || {}; const m = agentOf(wf, r.id); return '<tr><td><b>' + r.name + '</b></td><td>' + esc((x.people || []).map(pname).join(', ') || 'Người thiết lập giữ tạm') + '</td><td class="small">' + (m ? esc(r.agent + ' · ' + m.name) : (x.mode === 'nguoi_chon' ? 'Chờ người nhận chọn' : 'Không dùng')) + '</td><td class="small">' + esc(r.steps.join(' · ')) + '</td><td class="small">' + (x.people || []).map((p) => (wf.accepted || {})[r.id + ':' + p.uid] ? tag('Đã nhận', 'ok') : tag('Chưa nhận', 'warn')).join(' ') + '</td></tr>'; }).join('') + '</tbody></table></div>'
      + (isAdmin(wf) ? '<a class="btn" href="#setup-' + id + '-4">Đổi người hoặc agent</a>' : '') + '</section>' + (isAdmin(wf) ? adminEditor(wf) : '');
  } else if (tab === 'caidat') {
    const u = wf.usage || {}; const cap = (wf.cap || {}).calls || 0;
    body = '<div class="g2"><section class="card"><h2>Chi phí AI</h2><div class="row"><b style="font-size:22px">' + (u.calls || 0) + '</b><span class="muted">lượt gọi' + (cap ? ' / trần ' + cap : '') + '</span></div>' + (cap ? '<div class="meter"><i style="width:' + Math.min(100, Math.round((u.calls || 0) / cap * 100)) + '%"></i></div>' : '') + '<span class="small muted">Đơn vị chi phí tương đối theo mô hình: ' + (u.units || 0) + ' (Haiku 0,3 · Sonnet 1 · Opus 3; lượt có ảnh ×3). Số tiền thật xem ở hoá đơn Claude của tổ chức.</span></section>'
      + '<section class="card"><h2>Quy tắc và các bước</h2><div class="list">' + HARD.map(([k, t]) => '<div class="row small"><span style="flex:1">' + esc(t) + '</span>' + (((wf.rules || {}).hard || {})[k] !== false ? tag('Bật', 'ok') : tag('Tắt')) + '</div>').join('') + '</div>' + (isAdmin(wf) ? '<div class="row"><a class="btn" href="#setup-' + id + '-2">Sửa các bước</a><a class="btn" href="#setup-' + id + '-4">Sửa quy tắc</a><button class="btn dan sp" data-a="pause" data-id="' + id + '">' + (wf.status === 'paused' ? 'Chạy lại' : 'Tạm dừng') + '</button><button class="btn dan" data-a="wf-del" data-id="' + id + '">Xoá workflow</button></div>' : '') + '</section></div>';
  }
  return wfHead(wf, tab) + body;
}
const holders = (wf, r) => { if (r === 'admin') return [wf.createdBy].map(pname).join(', '); const p = ((wf.roles || {})[r] || {}).people || []; return p.length ? p.map(pname).join(', ') : 'Người thiết lập (giữ tạm)'; };
function wfTasks(wf) {
  const keep = S.acting; const out = [];
  ['admin'].concat(ROLES.map((r) => r.id)).forEach((r) => { S.acting = r; tasks().filter((t) => t.wf.id === wf.id && (r === 'admin' || !/^Nhận vai trò/.test(t.t))).forEach((t) => out.push(Object.assign({ role: r }, t))); });
  S.acting = keep; return out;
}

/* ================= vai trò (hành trình B) ================= */
function vRole(wid, rid) {
  const wf = wfOf(wid); const r = ROLES.find((x) => x.id === rid); if (!wf || !r) return '<div class="alert warn">Không tìm thấy vai trò.</div>';
  const x = (wf.roles || {})[r.id] || {}; const acc = (wf.accepted || {})[r.id + ':' + (S.me && S.me.id)];
  return '<div><h1>' + esc(r.name) + ' trong ' + esc(wf.name) + '</h1><p class="sub">Xem bước của bạn, chọn agent hỗ trợ và đọc quy tắc chung trước khi nhận việc.</p></div>'
    + '<div class="g2"><section class="card"><h2>Bước của bạn</h2><ol class="small" style="margin:0;padding-left:18px">' + r.steps.map((s) => '<li>' + esc(s) + '</li>').join('') + '</ol>'
    + '<h3>Agent hỗ trợ</h3>' + (x.mode === 'khong' ? '<span class="small muted">Người thiết lập chọn không dùng agent cho vai trò này.</span>' : agentSelect('ragent', x.agentId || '', '') + agentCard(roleAgent(wf, r.id)) + (roleAgent(wf, r.id) ? '' : modelSelect('rmdl', x.model || 'sonnet', '')) + '<span class="small muted">Agent thuộc công ty; bạn là người phụ trách. Đổi mô hình áp dụng từ lượt chạy sau.</span>')
    + '</section><section class="card"><h2>Quy tắc chung đang áp dụng</h2><div class="list">' + HARD.filter(([k]) => ((wf.rules || {}).hard || {})[k] !== false).map(([, t]) => '<div class="small">' + esc(t) + '</div>').join('') + ((wf.rules || {}).soft || []).map((t) => '<div class="small">' + esc(t) + ' ' + tag('Nguyên tắc mềm', 'ai') + '</div>').join('') + '</div>'
    + '<label class="f">Đề xuất thêm nguyên tắc (gửi người thiết lập duyệt)<textarea id="rprop" placeholder="Ví dụ: khách ngân hàng thì không cộng phí đổi vé">' + esc(dv('rprop', '')) + '</textarea></label></section></div>'
    + '<div class="row">' + (acc ? tag('Bạn đã nhận vai trò ' + dshow(acc), 'ok') : '') + '<button class="btn pri sp" data-a="role-accept" data-id="' + wid + '" data-r="' + r.id + '">' + (acc ? 'Lưu thay đổi' : 'Nhận vai trò') + '</button></div>';
}

/* ================= hợp đồng (chặng 1, 2) ================= */
/* ================= email khách nhận bảng kê (lưu theo hợp đồng, hiện ở Dataroom) ================= */
const EMAIL_RE = /^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/;
const ctContacts = (ct) => { const c = (ct && ct.contacts) || {}; return { to: c.to || [], cc: c.cc || [] }; };
const canContacts = (wf) => !!(wf && (S.owner || isAdmin(wf) || ROLES.some((r) => inRole(wf, r.id))));
function contactsBox(ct, can, compact) {
  const c = ctContacts(ct); const id = ct.id;
  const line = (k, label, hint) => '<div class="col" style="gap:6px"><span class="small b">' + label + ' <span class="muted" style="font-weight:400">· ' + hint + '</span></span><div class="row" style="gap:6px">'
    + (c[k].length ? c[k].map((e, i) => '<span class="badge ' + (k === 'to' ? 'badge-primary' : '') + '" style="padding:4px 4px 4px 10px">' + esc(e) + (can ? '<button class="btn ghost sm" style="min-height:20px;padding:0 4px" aria-label="Bỏ ' + esc(e) + '" data-a="ct-crm" data-id="' + id + '" data-k="' + k + '" data-i="' + i + '">×</button>' : '') + '</span>').join('') : '<span class="small muted">' + (k === 'to' ? 'Chưa có email nhận' : 'Không có') + '</span>')
    + '</div>' + (can ? '<div class="row" style="gap:6px"><input type="text" id="cadd-' + k + '-' + id + '" placeholder="email@khach.vn, có thể dán nhiều email cách nhau dấu phẩy" value="' + esc(dv('cadd-' + k + '-' + id, '')) + '" style="flex:1"><button class="btn sm" data-a="ct-cadd" data-id="' + id + '" data-k="' + k + '">Thêm</button></div>' : '') + '</div>';
  return '<section class="card"' + (c.to.length || compact ? '' : ' style="border-color:var(--color-border-warning,#e8a600)"') + '><div class="row"><h2' + (compact ? ' style="font-size:15px"' : '') + '>' + (compact ? esc(ctName(ct)) : 'Email khách nhận bảng kê') + '</h2>' + (c.to.length ? tag(c.to.length + ' người nhận' + (c.cc.length ? ' · ' + c.cc.length + ' CC' : ''), 'ok') : tag('Cần nhập trước khi nộp hợp đồng', 'warn')) + (ct.contactsAt ? '<span class="sp small muted">Sửa ' + tshow(ct.contactsAt) + ' · ' + esc(pname(ct.contactsBy)) + '</span>' : '') + '</div>'
    + '<div class="g2">' + line('to', 'Gửi tới (To)', 'người nhận bảng kê, có thể nhiều email') + line('cc', 'CC', 'người nhận bản sao') + '</div>'
    + (compact ? '' : '<span class="small muted">Lưu trong Dataroom của khách. Mỗi lần gửi bảng kê, email sẽ điền sẵn những địa chỉ này; đổi ở đây là đổi cho các lần gửi sau.</span>') + '</section>';
}
async function setContacts(id, fn, what) {
  const ct = ctOf(id); const c = ctContacts(ct); fn(c);
  await save('contracts/' + id, { contacts: { to: c.to, cc: c.cc }, contactsAt: nowISO(), contactsBy: S.me.id, history: pushHist(ct.history, 'sửa email khách', what) }, true);
  logEv(ct.wf, 'sửa email khách nhận bảng kê', ctName(ct) + ': ' + what, id);
}
function vContract(id) {
  const ct = ctOf(id); if (!ct) return '<div class="alert warn">Không tìm thấy hợp đồng.</div>';
  const wf = wfOf(ct.wf) || {};
  const P = ct.params || {}; const cfg = ct.cfg || {};
  const pdf = S.pdf[id];
  const kt = acts(wf, 'ketoan') && ['new', 'draft', 'returned', 'extracting'].includes(ct.status);
  const CR = ctRole(wf); const hod = acts(wf, CR) && ct.status === 'submitted';
  const adm = acts(wf, 'admin') && ct.status === 'approved';
  const chain = '<div class="chain">' + [['1.1 Kế toán kiểm tham số', ['draft', 'returned', 'new', 'extracting'], 'ketoan'], [ctCode(wf) + ' ' + RNAME[CR] + ' duyệt', ['submitted'], CR], ['2 Đặt cấu hình hệ thống', ['approved'], 'admin'], ['Đang hiệu lực', ['active'], '']].map(([t, ss, r], i, arr) => { const cur = ss.includes(ct.status); const idx = arr.findIndex((a) => a[1].includes(ct.status)); return '<div class="st ' + (cur ? 'cur' : i < idx ? 'done' : '') + '"><b>' + t + '</b><span class="small muted">' + (r ? esc(holders(wf, r)) : '') + '</span></div>'; }).join('') + '</div>';
  let left = '', right = '';
  if (!ct.fileName || ct.status === 'new') {
    left = '<section class="card"><h2>Tải hợp đồng đã ký</h2><label class="drop" for="ctfile">' + ic('file') + '<div><b>Chọn tệp PDF</b> (bản scan được)</div><div class="small muted">Agent đọc từng trang, trích tham số kèm số trang và câu trích. Kết quả chỉ là bản nháp.</div></label><input type="file" id="ctfile" accept="application/pdf" hidden data-ctfile="' + id + '"></section>';
  } else {
    const groups = C.PARAMS.map(([g, items]) => '<tr><th colspan="4">' + esc(g) + '</th></tr>' + items.map(([pid, k, t]) => {
      const x = P[pid] || {}; const c = x.c != null ? Math.round(x.c * 100) : null; const low = c != null && c < 80 && !x.ok;
      const inp = (kt || hod) ? '<input type="text" id="pv-' + pid + '" value="' + esc(dv('pv-' + pid, x.v || '')) + '" data-pv="' + pid + '">' : '<b>' + esc(x.v || '—') + '</b>';
      return '<tr style="' + (low ? 'background:var(--color-surface-warning)' : '') + '"><td style="width:28%">' + esc(k) + '</td><td>' + inp + (x.quote ? '<div class="small muted">“' + esc(String(x.quote).slice(0, 180)) + '”</div>' : '') + (x.editedFrom != null ? '<div class="small">' + tag('Đã sửa', 'warn') + ' agent đọc: ' + esc(x.editedFrom) + '</div>' : '') + '</td><td class="small">' + (x.page ? '<button class="btn sm" data-a="pg" data-id="' + id + '" data-p="' + x.page + '">Trang ' + x.page + '</button>' : '') + '</td><td class="small" style="width:110px">' + (c != null ? '<div class="meter"><i style="width:' + c + '%;background:' + (c < 80 ? 'var(--color-action-warning-primary)' : 'var(--color-action-accent-primary)') + '"></i></div>' + c + '%' : (x.v ? 'Người nhập' : '')) + (low && kt ? '<br><button class="btn sm" data-a="pok" data-id="' + id + '" data-p="' + pid + '">Xác nhận</button>' : '') + (x.ok && c != null && c < 80 ? '<br>' + tag('Đã xác nhận', 'ok') : '') + '</td></tr>';
    }).join('')).join('');
    left = '<section class="card"><div class="row"><h2>Tham số hợp đồng</h2>' + (kt ? '<button class="btn ai sp" data-a="extract" data-id="' + id + '"' + (S.busy['ex' + id] || !pdf ? ' disabled' : '') + '>' + ic('spark', 's') + '' + (S.busy['ex' + id] ? esc(S.busy['ex' + id]) : (Object.keys(P).length ? 'Cho agent đọc lại' : 'Cho agent đọc hợp đồng')) + '</button>' : '') + '</div>'
      + (!pdf && kt ? '<div class="alert">Tệp PDF chưa mở trong phiên này. <button class="btn sm" data-a="reopen" data-id="' + id + '">Mở lại tệp đã lưu</button> hoặc <label class="btn sm" for="ctfile2">chọn lại tệp</label><input type="file" id="ctfile2" accept="application/pdf" hidden data-ctfile="' + id + '"></div>' : '')
      + '<div class="tw"><table><tbody>' + groups + '</tbody></table></div></section>'
      + '<section class="card"><h2>Cách dựng bảng kê cho khách này</h2><div class="g2"><label class="f">Tên công ty trong file raw<small>Dùng để lọc dòng của khách</small>' + ((kt || hod) ? '<input type="text" id="cf-code" value="' + esc(dv('cf-code', cfg.code || '')) + '">' : '<b>' + esc(cfg.code || '') + '</b>') + '</label>'
      + '<label class="f">Kỳ bảng kê thực tế<small>Hợp đồng ghi: ' + esc((P.kybangke || {}).v || '—') + '</small><select id="cf-split"' + ((kt || hod) ? '' : ' disabled') + '><option value="2"' + (cfg.split !== 1 ? ' selected' : '') + '>2 đợt/tháng (1–15, 16–cuối tháng)</option><option value="1"' + (cfg.split === 1 ? ' selected' : '') + '>1 đợt/tháng</option></select></label>'
      + '<label class="f">Vé máy bay lấy theo<select id="cf-fby"' + ((kt || hod) ? '' : ' disabled') + '><option' + (cfg.flightBy !== 'Ngày checkin/Ngày đi' ? ' selected' : '') + '>Ngày giao dịch</option><option' + (cfg.flightBy === 'Ngày checkin/Ngày đi' ? ' selected' : '') + '>Ngày checkin/Ngày đi</option></select></label>'
      + '<label class="f">Phòng khách sạn lấy theo<select id="cf-hby"' + ((kt || hod) ? '' : ' disabled') + '><option' + (cfg.hotelBy !== 'Ngày giao dịch' ? ' selected' : '') + '>Ngày checkout/Ngày về</option><option' + (cfg.hotelBy === 'Ngày giao dịch' ? ' selected' : '') + '>Ngày giao dịch</option></select></label></div>'
      + ((P.kybangke || {}).v && cfg.split !== 1 ? '<div class="alert warn small">Hợp đồng ghi "' + esc(P.kybangke.v) + '" nhưng đang chạy 2 đợt/tháng. ' + esc(RNAME[ctRole(wf)] || 'Người duyệt') + ' quyết định khi duyệt.</div>' : '') + '</section>';
    if (pdf) right = '<section class="card"><div class="row"><h2>Bản gốc</h2><span class="sp small muted">' + esc(ct.fileName) + ' · ' + pdf.pages.length + ' trang</span></div>' + (S.draft['pg-' + id] ? '<div class="preview"><img alt="Trang ' + S.draft['pg-' + id] + '" src="' + pdf.pages[S.draft['pg-' + id] - 1].thumbFull + '"></div>' : '') + '<div class="pages">' + pdf.pages.map((p) => '<img alt="Trang ' + p.n + '" src="' + p.thumb + '" class="' + (S.draft['pg-' + id] === p.n ? 'on' : '') + '" data-a="pg" data-id="' + id + '" data-p="' + p.n + '">').join('') + '</div></section>';
    else right = '<section class="card"><h2>Bản gốc</h2><div class="small muted">' + esc(ct.fileName) + (ct.pages ? ' · ' + ct.pages + ' trang' : '') + '</div>' + (ct.assetId ? '<a class="btn" href="/_blob/' + esc(ct.assetId) + '" target="_blank" rel="noopener">Mở PDF</a>' : '') + '</section>';
    right += '<section class="card"><h2>Lịch sử</h2><div class="list">' + ((ct.history || []).slice().reverse().map((h) => '<div class="small"><b>' + esc(pname(h.uid)) + '</b> (' + esc(RNAME[h.role] || '') + ') ' + esc(h.act) + (h.note ? ': ' + esc(h.note) : '') + '<div class="muted">' + tshow(h.at) + '</div></div>').join('') || '<span class="small muted">Chưa có.</span>') + '</div></section>';
  }
  let actions = '';
  if (kt && ct.fileName) actions = '<div class="row"><button class="btn" data-a="ct-save" data-id="' + id + '">Lưu nháp</button><button class="btn pri sp" data-a="ct-submit" data-id="' + id + '">Nộp cho ' + esc(RNAME[CR]) + '</button></div>';
  if (hod) {
    const m = agentOf(wf, CR); const rv = ct.review; const agn = (roleAgent(wf, CR) || {}).name || ((ROLES.find((x) => x.id === CR) || {}).agent) || 'agent';
    actions = '<section class="card"><div class="row"><h2>Duyệt tham số</h2>' + (m ? '<button class="btn ai sp" data-a="ct-review" data-id="' + id + '"' + (S.busy['cr' + id] ? ' disabled' : '') + '>' + ic('spark', 's') + '' + (S.busy['cr' + id] ? 'Agent đang so…' : (rv ? 'Cho agent so lại' : 'Cho ' + esc(agn) + ' so với thực tế')) + '</button>' : '') + '</div>'
      + (rv ? '<div class="alert ai"><b>' + esc(rv.agent || agn) + ' (' + esc(rv.model) + '):</b> ' + esc(rv.text) + '</div>' : (m && ((wf.rules || {}).hard || {}).agent_first !== false ? '<div class="small muted">Quy tắc: agent rà trước, bạn quyết định sau.</div>' : ''))
      + '<div class="row"><button class="btn dan" data-a="ct-return" data-id="' + id + '">Trả về Kế toán</button><button class="btn pri sp" data-a="ct-approve" data-id="' + id + '">Duyệt và chuyển đặt cấu hình</button></div></section>';
  }
  if (adm || (ct.status === 'approved' && !acts(wf, 'admin'))) actions = configPanel(ct, wf, adm);
  return '<div><span class="crumb"><a href="#wf-' + ct.wf + '-hopdong">' + esc(wf.name || 'Workflow') + ' › Hợp đồng</a></span><div class="row"><h1>' + esc(ctName(ct)) + '</h1>' + tag(ctStName(ct) || ct.status, CT_TONE[ct.status]) + chatBtn() + '</div></div>' + chain + ctNext(ct, wf)
    + (ct.returnNote && ct.status === 'returned' ? '<div class="alert err"><b>Bị trả về:</b> ' + esc(ct.returnNote) + '</div>' : '')
    + contactsBox(ct, canContacts(wf))
    + (right ? '<div class="g75"><div class="col" style="gap:16px">' + left + actions + '</div><div class="col" style="gap:16px">' + right + '</div></div>' : left + actions);
}
const CONFIG_ITEMS = [['hanmuc', 'Hạn mức tháng trên hệ thống quản trị khách'], ['kybangke', 'Kỳ gửi bảng kê'], ['vat', 'Thuế GTGT'], ['dm_lanhdao', 'Định mức phòng lãnh đạo'], ['dm_gd', 'Định mức phòng GĐ, Phó GĐ'], ['dm_khac', 'Định mức phòng cán bộ khác'], ['hangve', 'Hạng vé được đặt'], ['phidv', 'Phí dịch vụ trên hệ thống tính giá']];
function configPanel(ct, wf, can) {
  const it = (ct.config || {}).items || {};
  const other = S.cts.find((c) => c.wf === ct.wf && c.id !== ct.id && c.status === 'approved' && (c.config || {}).started);
  return '<section class="card"><div class="row"><h2>Chặng 2 · Đặt cấu hình hệ thống</h2><span class="sp small muted">Từng công ty một · ghi giá trị cũ</span></div>'
    + (other && can ? '<div class="alert warn">Đang đặt cấu hình dở cho ' + esc(ctName(other)) + '. Làm xong công ty đó trước (quy tắc: từng công ty một).</div>' : '')
    + '<div class="tw"><table><thead><tr><th>Mục</th><th>Giá trị theo hợp đồng</th><th>Giá trị cũ trên hệ thống</th><th>Đã đặt</th></tr></thead><tbody>' + CONFIG_ITEMS.map(([k, l]) => { const x = it[k] || {}; const v = k === 'kybangke' ? (((ct.cfg || {}).split === 1) ? '1 đợt/tháng' : '2 đợt/tháng') + ' (HĐ: ' + (((ct.params || {}).kybangke || {}).v || '—') + ')' : (((ct.params || {})[k] || {}).v || '—'); return '<tr><td>' + esc(l) + '</td><td><b>' + esc(v) + '</b></td><td>' + (can ? '<input type="text" id="old-' + k + '" value="' + esc(dv('old-' + k, x.old || '')) + '" placeholder="trống nếu chưa có">' : esc(x.old || '')) + '</td><td><input type="checkbox" aria-label="Đã đặt ' + esc(l) + '" ' + (x.done ? 'checked' : '') + (can ? ' data-a="cfg-tick" data-id="' + ct.id + '" data-k="' + k + '"' : ' disabled') + '></td></tr>'; }).join('') + '</tbody></table></div>'
    + (can ? '<div class="row"><span class="small muted">Bản chạy thử chưa nối hệ thống tính giá: bạn đặt tay rồi đánh dấu. Agent không tự ghi vào hệ thống ngoài.</span><button class="btn pri sp" data-a="cfg-done" data-id="' + ct.id + '">Đã đọc lại, kích hoạt hợp đồng</button></div>' : '<span class="small muted">Chờ người thiết lập đặt cấu hình.</span>') + '</section>';
}

/* ================= bảng kê (chặng 3) ================= */
function vStNew(wid) {
  const wf = wfOf(wid); if (!wf) return '<div class="alert warn">Không tìm thấy workflow.</div>';
  const act = S.cts.filter((c) => c.wf === wid);
  const d = today(); const prev = new Date(d.getFullYear(), d.getMonth() - (d.getDate() <= 15 ? 1 : 0), 1);
  const mv = dv('sn-month', prev.getFullYear() + '-' + String(prev.getMonth() + 1).padStart(2, '0'));
  return '<div><span class="crumb"><a href="#wf-' + wid + '-bangke">' + esc(wf.name) + ' › Bảng kê</a></span><h1>Tạo bảng kê theo kỳ</h1><p class="sub">Chọn khách và kỳ. Bước sau tải file raw vé máy bay và khách sạn.</p></div>'
    + '<section class="card" style="max-width:720px"><label class="f">Khách (hợp đồng)<select id="sn-ct">' + act.map((c) => '<option value="' + c.id + '"' + (dv('sn-ct', '') === c.id ? ' selected' : '') + '>' + esc(ctName(c)) + ' · ' + esc(ctStName(c)) + '</option>').join('') + '</select></label>'
    + (act.length ? '' : '<div class="alert warn">Chưa có hợp đồng nào. Tải hợp đồng trước.</div>')
    + '<div class="g2"><label class="f">Tháng<input type="month" id="sn-month" value="' + esc(mv) + '"></label><label class="f">Đợt<select id="sn-dot"><option value="1">Đợt 1 (1–15)</option><option value="2" selected>Đợt 2 (16–cuối tháng)</option><option value="0">Cả tháng</option></select></label></div>'
    + '<div class="row"><a class="btn" href="#wf-' + wid + '-bangke">Huỷ</a><button class="btn pri sp" data-a="st-create" data-id="' + wid + '"' + (act.length ? '' : ' disabled') + '>Tạo bảng kê</button></div></section>';
}
function stState(s) {
  const L = S.lines[s.id]; const ct = ctOf(s.contract) || {}; const wf = wfOf(s.wf) || {};
  if (!L || L.loading || L.error || (!L.flights.length && !L.hotels.length)) return { L, ct, wf, empty: true };
  const p = pnum(ct); const rn = s.rowNotes || {}; const ex = {}; Object.keys(rn).forEach((k) => { if (rn[k].act === 'exclude') ex[k] = 1; });
  const other = S.sts.filter((x) => x.contract === s.contract && x.id !== s.id && x.status !== 'superseded' && String(x.from).slice(0, 7) === String(s.from).slice(0, 7)).reduce((a, x) => a + ((x.totals || {}).total || 0), 0);
  const on = (wf.rules || {}).checks || {};
  const raw = C.check(L, p, { monthOther: other });
  const checks = C.CHECKS.filter((c) => on[c.id] !== false).map((c) => Object.assign({}, c, { rows: raw[c.id] || [] })).filter((c) => c.rows.length);
  const T = C.totals(L, p.vat || 8, ex);
  const openErr = checks.filter((c) => c.sev === 'error').reduce((a, c) => a + c.rows.filter((r) => r.id && !rn[r.id]).length, 0);
  const openWarn = checks.filter((c) => c.sev === 'warn' && !(s.acks || {})[c.id]).length;
  return { L, ct, wf, p, ex, checks, T, openErr, openWarn, rn };
}
const STABS = [['kiemtra', 'Kiểm tra & agent'], ['ve', 'Vé máy bay'], ['phong', 'Khách sạn'], ['phongban', 'Theo phòng ban'], ['gui', 'Gửi khách & phản hồi']];
function vStatement(id, tab) {
  const s = stOf(id); if (!s) return '<div class="alert warn">Không tìm thấy bảng kê.</div>';
  if (!S.lines[id]) loadLines(id);
  const X = stState(s); const wf = X.wf; const ct = X.ct;
  const ch = chainOf(wf, s); const needCeo = ch.some((x) => x.role === 'ceo');
  const b1 = findStep(wf, (x) => x.kind === 'build') || { code: '3.1' }; const b5 = findStep(wf, (x) => x.kind === 'send') || { code: '3.5' };
  const steps = [[b1.code + ' ' + RNAME.ketoan, ['draft', 'returned'], 'ketoan']].concat(ch.map((x) => [x.code + ' ' + (RNAME[x.role] || x.name), ['@' + x.role], x.role])).concat([[b5.code + ' Gửi khách', ['approved'], 'ketoan'], ['Khách phản hồi', ['sent', 'disputed'], ''], ['Chốt', ['confirmed', 'silent'], '']]);
  const stKey = REVIEWING.includes(s.status) ? '@' + atRole(s) : s.status;
  const ci = steps.findIndex((x) => x[1].includes(stKey));
  const chain = '<div class="chain">' + steps.map(([t, ss, r], i) => { const ap = (s.approvals || []).filter((a) => a.role === r && a.act === 'duyệt').slice(-1)[0]; return '<div class="st ' + ((['confirmed', 'silent'].includes(s.status) || i < ci || ci < 0 && s.status === 'superseded') ? 'done' : i === ci ? 'cur' : '') + '"><b>' + t + '</b><span class="small muted">' + (ap ? esc(pname(ap.uid)) + ' · ' + tshow(ap.at) : (r ? esc(holders(wf, r)) : '')) + '</span>' + (r && agentOf(wf, r) ? '<span class="small" style="color:var(--color-action-accent-primary)">+ ' + esc(agentOf(wf, r).name) + '</span>' : '') + '</div>'; }).join('') + '</div>';
  const kt = acts(wf, 'ketoan') && ['draft', 'returned'].includes(s.status);
  const head = '<div><span class="crumb"><a href="#wf-' + s.wf + '-bangke">' + esc(wf.name || '') + ' › Bảng kê theo khách</a></span><div class="row"><h1>Bảng kê ' + esc(stLabel(s)) + '</h1>' + tag(stName(s), stTone(s)) + chatBtn() + (isAdmin(wf) ? '<button class="btn sm dan" data-a="st-del" data-id="' + s.id + '">Xoá bảng kê</button>' : '') + '</div><p class="sub">' + esc(s.customerName || '') + ' · từ ' + dshow(s.from) + ' đến ' + dshow(s.to) + ' · HĐ ' + esc(s.contractNo || '') + '</p></div>' + chain
    + (s.status === 'returned' && s.returnNote ? '<div class="alert err"><b>Bị trả về:</b> ' + esc(s.returnNote) + '</div>' : '')
    + (s.status === 'disputed' && s.response ? '<div class="alert warn"><b>Khách báo lệch:</b> ' + esc(s.response.note || '') + '</div>' : '');
  if (X.empty) {
    if (X.L && X.L.loading) return head + '<p class="sub">Đang tải dòng bảng kê…</p>';
    return head + (kt ? '<section class="card"><h2>Tải file raw của kỳ</h2><p class="sub">Tải file xuất từ hệ thống (vé máy bay và khách sạn, có thể chọn cả hai cùng lúc). ' + esc((roleAgent(wf, 'ketoan') || {}).name || 'Agent kế toán') + ' đọc hồ sơ và mẫu bảng kê của ' + esc(s.customerName || 'khách') + ' trong skill, xem raw, rồi dựng bảng kê theo đúng mẫu. Máy chỉ chạy kế hoạch agent viết nên số tiền luôn lấy nguyên từ raw.</p>' + (S.busy['build' + id] ? '<div class="alert ai">' + ic('spark', 's') + ' ' + esc(S.busy['build' + id]) + '</div>' : '') + (s.buildError && !S.busy['build' + id] ? '<div class="alert err small">Lần dựng trước chưa xong: ' + esc(s.buildError.msg) + (S.raw[id] ? ' <button class="btn sm ai" data-a="st-agentbuild" data-id="' + id + '">Cho agent dựng lại</button>' : ' Tải lại raw để thử lại.') + '</div>' : '') + '<label class="drop" for="rawfile">' + ic('file') + '<div><b>Chọn file Excel raw</b></div><div class="small muted">.xlsx · có thể chọn nhiều tệp</div></label><input type="file" id="rawfile" multiple accept=".xlsx,.xls" hidden data-raw="' + id + '">' + (S.busy['raw' + id] ? '<div class="alert">' + esc(S.busy['raw' + id]) + '</div>' : '') + (ct.status !== 'active' && ((wf.rules || {}).hard || {}).contract_active !== false ? '<div class="alert warn">Hợp đồng của khách này chưa kích hoạt: dựng được bảng kê nhưng không nộp được (quy tắc cứng).</div>' : '') + '</section>' : '<div class="empty">Kế toán chưa tải file raw cho bảng kê này.</div>');
  }
  const T = X.T;
  const k = (l, v, sub) => '<div class="kpi"><span>' + l + '</span><b>' + v + '</b><span>' + sub + '</span></div>';
  const kpis = '<div class="g4">' + k('Tổng cộng (gồm VAT)', vnd(T.total), 'đ · chưa VAT ' + vnd(T.ex)) + k('Vé máy bay', vnd(T.flight), T.flightN + ' dòng') + k('Khách sạn', vnd(T.hotel), T.hotelN + ' dòng') + k('Đã loại khỏi bảng kê', Object.keys(X.ex).length, 'dòng, mỗi dòng có lý do') + '</div>';
  const tabs = '<nav class="tabs">' + STABS.map(([k2, l]) => '<a href="#st-' + id + '-' + k2 + '" class="' + (k2 === tab ? 'on' : '') + '">' + l + '</a>').join('') + '</nav>';
  let body = '';
  if (tab === 'kiemtra') body = buildCard(s, X) + stChecks(s, X);
  else if (tab === 've' || tab === 'phong') body = stLines(s, X, tab === 've' ? 'f' : 'h');
  else if (tab === 'phongban') { const D = C.byDept(X.L, X.p.vat || 8, X.ex); body = '<section class="card"><div class="tw"><table><thead><tr><th>Phòng ban</th><th>Cost center</th><th>Dịch vụ</th><th class="n">Chưa VAT</th><th class="n">VAT</th><th class="n">Tổng</th></tr></thead><tbody>' + D.map((d) => '<tr><td>' + esc(d.dept) + '</td><td class="small">' + esc(d.cc || '') + '</td><td>' + esc(d.svc) + '</td><td class="n">' + vnd(d.ex) + '</td><td class="n">' + vnd(d.vat) + '</td><td class="n"><b>' + vnd(d.total) + '</b></td></tr>').join('') + '<tr><td colspan="3"><b>Tổng thanh toán</b></td><td class="n"><b>' + vnd(T.ex) + '</b></td><td class="n"><b>' + vnd(T.vat) + '</b></td><td class="n"><b>' + vnd(T.total) + '</b></td></tr></tbody></table></div></section>'; }
  else if (tab === 'gui') body = stSend(s, X);
  return head + kpis + stActions(s, X, needCeo) + tabs + body;
}
function buildCard(s, X) {
  const b = s.build; const kt = acts(X.wf, 'ketoan') && ['draft', 'returned'].includes(s.status);
  if (!b) return s.plan ? '' : '<div class="alert small">Bảng kê này dựng theo cách cũ (máy lọc theo quy tắc cố định). Tải lại raw để agent dựng theo hồ sơ và mẫu của khách.</div>';
  const busyTxt = S.busy['raw' + s.id] || S.busy['build' + s.id];
  if (!kt && !busyTxt) return '';
  return '<div class="row" style="gap:8px">' + (kt ? '<span class="small muted" style="flex:1">Muốn biết agent đã dựng thế nào (lọc, loại dòng, mẫu, skill) thì hỏi agent.</span><label class="btn sm" for="rawfile-re">Tải lại raw</label><input type="file" id="rawfile-re" multiple accept=".xlsx,.xls" hidden data-raw="' + s.id + '">' + (S.raw[s.id] ? '<button class="btn sm ai" data-a="st-agentbuild" data-id="' + s.id + '"' + (S.busy['build' + s.id] ? ' disabled' : '') + '>' + ic('spark', 's') + (S.busy['build' + s.id] ? esc(S.busy['build' + s.id]) : 'Cho agent dựng lại') + '</button>' : '') : '') + '</div>'
    + (busyTxt ? '<div class="alert ai small">' + esc(busyTxt) + '</div>' : '');
  // eslint-disable-next-line no-unreachable
  const sm = b.summary || {}; const kk = (k, l) => { const x = sm[k]; if (!x || !x.used) return ''; return '<div class="col" style="gap:4px"><b class="small">' + l + '</b><span class="small">Trong kỳ ' + x.inPeriod + ' dòng · giữ ' + x.kept + ' · loại ' + (x.inPeriod - x.kept) + '</span>' + (x.excluded || []).map((e) => '<span class="small muted">− ' + esc(e.reason) + ': ' + e.n + ' dòng · ' + vnd(e.amount) + ' đ</span>').join('') + '</div>'; };
  const sheets = (((s.plan || {}).template || {}).sheets || []).map((sh) => Object.assign({ name: sh.sheet, source: sh.source, groupBy: sh.groupBy, columns: Object.entries(sh.columns || {}).map(([L, c]) => ({ header: L + (c.column ? ' ' + c.column : c.seq ? ' STT' : c.key ? ' ' + c.key : c.copy ? ' công thức mẫu' : '') })) }, sh.columns && !Array.isArray(sh.columns) ? {} : sh));
  return '<section class="card" style="border-color:var(--color-action-accent-primary)"><div class="row"><span class="av ai">AI</span><b>' + esc(b.agentName) + ' dựng bảng kê</b><span class="small muted">' + esc(b.model) + ' · lần ' + b.n + ' · ' + tshow(b.at) + ' · ' + (b.steps || 0) + ' lượt xem raw và chạy thử' + (b.fromPrev ? ' · dựa trên mẫu kỳ trước' : '') + '</span>'
    + (kt ? '<span class="sp"></span><label class="btn sm" for="rawfile-re">Tải lại raw</label><input type="file" id="rawfile-re" multiple accept=".xlsx,.xls" hidden data-raw="' + s.id + '">' + (S.raw[s.id] ? '<button class="btn sm ai" data-a="st-agentbuild" data-id="' + s.id + '"' + (S.busy['build' + s.id] ? ' disabled' : '') + '>' + ic('spark', 's') + (S.busy['build' + s.id] ? esc(S.busy['build' + s.id]) : 'Cho agent dựng lại') + '</button>' : '') : '') + '</div>'
    + (S.busy['raw' + s.id] || S.busy['build' + s.id] ? '<div class="alert ai small">' + esc(S.busy['raw' + s.id] || S.busy['build' + s.id]) + '</div>' : '')
    + (((s.plan || {}).template || {}).file ? '<div class="alert ok small">File gửi khách đổ vào file mẫu <b>' + esc(s.plan.template.file) + '</b>: giữ nguyên định dạng, phần đầu, dòng tổng và chữ ký của mẫu.</div>' : '<div class="alert warn small">Khách chưa có file mẫu Excel trong skill nên file xuất ra theo khuôn agent tự dựng. Thêm file mẫu .xlsx vào skill "Lập bảng kê theo khách" (nhóm Mẫu bảng kê) rồi cho agent dựng lại.</div>')
    + ((b.skills || []).length ? '<div class="row" style="gap:6px">' + b.skills.map((k) => '<a class="badge badge-accent" href="#skill-' + esc(k.id) + '">' + esc(k.name) + ' v' + esc(k.v) + ((k.refs || []).length ? ' · ' + esc(k.refs.map((x) => x.split('/').pop().replace(/\.md$/, '')).filter((x, i, a) => a.indexOf(x) === i).join(', ')) : '') + '</a>').join('') + '</div>' : '<div class="alert warn small">Agent chưa có skill lập bảng kê nên không có hồ sơ và mẫu của khách để theo. Gắn skill "Lập bảng kê theo khách" cho agent của Kế toán.</div>')
    + ((b.questions || []).length ? '<div class="alert warn small"><b>Cần người quyết</b>' + b.questions.map((q) => '<div class="row" style="gap:6px;align-items:flex-start"><span style="flex:1">· ' + esc(q) + '</span><button class="btn sm ghost" data-a="chat-q" data-t="' + esc('Agent hỏi: "' + q + '". Giải thích rõ hơn, nêu các lựa chọn, dòng liên quan và đề xuất của bạn.') + '">Hỏi agent</button></div>').join('') + '</div>' : '')
    + '<div class="g2">' + kk('flight', 'Vé máy bay') + kk('hotel', 'Khách sạn') + '</div>'
    + (sheets.length ? '<div class="col" style="gap:4px"><b class="small">Mẫu file agent dựng · ' + sheets.length + ' sheet</b>' + sheets.map((sh) => { const st2 = (sm.sheets || []).find((x) => x.name && sh.name && x.name === String(sh.name).slice(0, 31)); return '<span class="small">' + esc(sh.name) + ' <span class="muted">· ' + (sh.source === 'summary' ? 'tổng hợp theo ' + esc(Object.values(sh.groupBy || {})[0] || '') : sh.source === 'flight' ? 'vé' : 'khách sạn') + ' · ' + (sh.columns || []).length + ' cột' + (st2 ? ' · ' + st2.rows + ' dòng' : '') + '</span></span><span class="small muted" style="padding-left:12px">' + esc((sh.columns || []).map((c) => c.header).join(' · ')) + '</span>'; }).join('') + '</div>' : '')
    + (b.note ? '<details><summary class="small b">Ghi chú lập bảng kê của agent</summary><div class="small" style="white-space:pre-wrap;margin-top:6px">' + esc(b.note) + '</div></details>' : '')
    + '</section>';
}
function stChecks(s, X) {
  const wf = X.wf; const kt = acts(wf, 'ketoan') && ['draft', 'returned'].includes(s.status);
  const notes = s.notes || {};
  const info = s.build ? (s.files ? '<div class="small muted">Tệp raw: ' + esc(Object.values(s.files).join(', ')) + '</div>' : '') : '<div class="alert ok small">Đã tự xử lý khi dựng: ' + (notes.flightCancelled || 0) + ' dòng vé và ' + (notes.hotelCancelled || 0) + ' dòng phòng huỷ bị bỏ; ' + ((notes.refundGroups || []).length) + ' vé hoàn đã bù trừ hết (' + vnd((notes.refundGroups || []).reduce((a, g) => a + g.gross, 0)) + ' đ không tính). Tệp: ' + esc(Object.values(s.files || {}).join(', ')) + '.</div>';
  const cks = X.checks.map((c) => {
    const open = c.rows.filter((r) => r.id && !X.rn[r.id]).length; const ack = (s.acks || {})[c.id];
    const ex = S.draft['ck-open'] === c.id;
    return '<div class="card flat" style="gap:8px"><div class="row">' + tag(c.sev === 'error' ? 'Lỗi' : 'Cảnh báo', c.sev === 'error' ? 'err' : 'warn') + '<b style="flex:1">' + esc(c.label) + '</b><span class="small">' + c.rows.length + ' dòng' + (open !== c.rows.length ? ' · còn ' + open + ' chưa xử lý' : '') + '</span>'
      + (c.sev === 'warn' ? (ack ? tag('Đã xác nhận', 'ok') : (kt ? '<button class="btn sm" data-a="ack" data-id="' + s.id + '" data-c="' + c.id + '">Xác nhận đã xem</button>' : '')) : '') + '<button class="btn sm ghost" data-a="ck-open" data-v="' + c.id + '">' + (ex ? 'Thu gọn' : 'Xem dòng') + '</button></div>'
      + (ex ? '<div class="tw"><table><tbody>' + c.rows.slice(0, 60).map((r) => rowBrief(s, X, r, kt)).join('') + '</tbody></table></div>' + (c.rows.length > 60 ? '<span class="small muted">Hiện 60 / ' + c.rows.length + ' dòng</span>' : '') : '') + '</div>';
  }).join('') || '<div class="alert ok">Máy kiểm không thấy lỗi hay cảnh báo nào.</div>';
  const roleNow = ['draft', 'returned'].includes(s.status) ? 'ketoan' : atRole(s);
  const reviews = reviewsCompact(s, X, roleNow);
  const reviewsOld = ROLES.map((r) => { const rv = (s.reviews || {})[r.id]; if (!rv) return ''; return '<section class="card" style="border-color:var(--color-action-accent-primary)"><div class="row"><span class="av ai">AI</span><b>' + (rv.agentId ? '<a href="#agent-' + esc(rv.agentId) + '">' + esc(rv.agentName || r.agent) + '</a>' : esc(r.agent)) + '</b><span class="small muted">' + esc(rv.model) + ' · ' + tshow(rv.at) + '</span></div>' + ((rv.skills || []).length ? '<div class="row" style="gap:6px">' + rv.skills.map((k) => '<a class="badge badge-accent" href="#skill-' + esc(k.id) + '"' + ((k.refs || []).length ? ' title="Tài liệu theo khách: ' + esc(k.refs.join(', ')) + '"' : '') + '>' + esc(k.name) + ' v' + esc(k.v) + ((k.refs || []).length ? ' · ' + esc(k.refs.map((x) => x.split('/').pop().replace(/\.md$/, '')).filter((x, i, a) => a.indexOf(x) === i).join(', ')) : '') + '</a>').join('') + '</div>' : '') + '<p style="margin:0">' + esc(rv.summary) + '</p>'
    + (rv.findings || []).map((f, i) => { const dcs = f.decision; return '<div class="alert ' + (f.severity === 'high' ? 'err' : f.severity === 'medium' ? 'warn' : '') + '"><b>' + esc(f.title) + '</b> ' + esc(f.detail || '') + (f.rowIds && f.rowIds.length ? '<div class="small muted">Dòng: ' + esc(f.rowIds.slice(0, 12).join(', ')) + '</div>' : '') + (f.action === 'exclude' ? '<div class="small">Agent đề xuất: loại các dòng này khỏi bảng kê</div>' : '')
      + (dcs ? '<div class="small">' + tag(dcs.v === 'agree' ? 'Đồng ý' : 'Không đồng ý', dcs.v === 'agree' ? 'ok' : 'warn') + ' ' + esc(pname(dcs.by)) + (dcs.note ? ': ' + esc(dcs.note) : '') + '</div>' : (acts(wf, r.id) && roleNow === r.id ? '<div class="row" style="margin-top:6px"><button class="btn sm" data-a="dec" data-id="' + s.id + '" data-r="' + r.id + '" data-i="' + i + '" data-v="agree">Đồng ý' + (f.action === 'exclude' ? ' và loại dòng' : '') + '</button><button class="btn sm" data-a="dec" data-id="' + s.id + '" data-r="' + r.id + '" data-i="' + i + '" data-v="disagree">Không đồng ý</button></div>' : '')) + '</div>'; }).join('') + '</section>'; }).join('');
  const m = roleNow && agentOf(wf, roleNow);
  const runBtn = roleNow && acts(wf, roleNow) && m ? '<button class="btn ai" data-a="review" data-id="' + s.id + '" data-r="' + roleNow + '"' + (S.busy['rv' + s.id] ? ' disabled' : '') + '>' + ic('spark', 's') + '' + (S.busy['rv' + s.id] ? 'Agent đang rà…' : ((s.reviews || {})[roleNow] ? 'Cho ' + RNAME[roleNow] + ' agent rà lại' : 'Cho agent của ' + RNAME[roleNow] + ' rà soát')) + '</button>' : '';
  return info + '<div class="g75"><section class="card"><h2>Máy kiểm</h2>' + cks + '</section><div class="col" style="gap:16px"><section class="card"><div class="row"><h2>Agent rà soát</h2><span class="sp"></span>' + runBtn + '</div><span class="small muted">Agent đề xuất, bạn quyết. Chi tiết thì hỏi agent.</span></section>' + reviews + '</div></div>';
}
function rowBrief(s, X, r, kt) {
  if (!r.id) return '<tr><td>' + esc(r.why) + '</td></tr>';
  const isF = r.id[0] === 'f'; const i = +r.id.slice(1); const row = (isF ? X.L.flights : X.L.hotels)[i] || []; const I = isF ? C.FI : C.HI;
  const n = X.rn[r.id];
  return '<tr class="' + (n && n.act === 'exclude' ? 'x' : '') + '"><td class="mono">' + esc(r.id) + '</td><td>' + esc(row[I['Họ và tên Khách']] || '') + '<div class="small muted">' + esc(isF ? row[I['Tên dịch vụ (Hành trình)']] : row[I['Tên khách sạn']]) + ' · ' + esc(row[I['Ngày giao dịch']]) + '</div></td><td class="small">' + esc(r.why) + '</td><td class="n">' + vnd(C.num(row[I['Tổng thành tiền']])) + '</td><td>' + (n ? tag(n.act === 'exclude' ? 'Đã loại' : 'Giữ', n.act === 'exclude' ? 'err' : 'ok') + '<div class="small muted">' + esc(n.note || '') + '</div>' + (kt ? '<button class="btn sm ghost" data-a="row-undo" data-id="' + s.id + '" data-row="' + r.id + '">Hoàn tác</button>' : '') : (kt ? '<div class="row" style="gap:4px"><button class="btn sm" data-a="row-ex" data-id="' + s.id + '" data-row="' + r.id + '">Loại</button><button class="btn sm" data-a="row-keep" data-id="' + s.id + '" data-row="' + r.id + '">Giữ</button></div>' : '')) + '</td></tr>';
}
function stLines(s, X, kind) {
  const rows = kind === 'f' ? X.L.flights : X.L.hotels; const I = kind === 'f' ? C.FI : C.HI; const kt = acts(X.wf, 'ketoan') && ['draft', 'returned'].includes(s.status);
  const q = C.norm(S.draft['lq-' + kind] || ''); const pg = +(S.draft['lp-' + kind] || 0);
  const idx = rows.map((r, i) => i).filter((i) => !q || C.norm(rows[i].join(' ')).includes(q));
  const view = idx.slice(pg * 50, pg * 50 + 50);
  const cols = kind === 'f' ? [['Ngày giao dịch', ''], ['Họ và tên Khách', ''], ['Phòng ban', ''], ['Tên dịch vụ (Hành trình)', ''], ['Số vé', ''], ['Hạng ghế chuyến đi', ''], ['Số hóa đơn', ''], ['Ghi chú', ''], ['Tổng thành tiền', 'n']] : [['Ngày giao dịch', ''], ['Họ và tên Khách', ''], ['Phòng ban', ''], ['Tên khách sạn', ''], ['Ngày checkin/Ngày đi', ''], ['Ngày checkout/Ngày về', ''], ['Số lượng đêm', 'n'], ['Số hóa đơn', ''], ['Tổng thành tiền', 'n']];
  return '<section class="card"><div class="row"><input type="search" id="lq-' + kind + '" data-lq="' + kind + '" placeholder="Tìm tên, phòng ban, số vé…" value="' + esc(S.draft['lq-' + kind] || '') + '" style="max-width:360px"><span class="small muted sp">' + idx.length + ' dòng</span></div><div class="tw"><table><thead><tr><th>#</th>' + cols.map(([c, n]) => '<th class="' + n + '">' + esc(c) + '</th>').join('') + '<th></th></tr></thead><tbody>'
    + view.map((i) => { const id = kind + i; const n = X.rn[id]; return '<tr class="' + (n && n.act === 'exclude' ? 'x' : '') + '"><td class="mono small">' + id + '</td>' + cols.map(([c, nn]) => '<td class="' + nn + '">' + esc(c === 'Tổng thành tiền' ? vnd(C.num(rows[i][I[c]])) : rows[i][I[c]]) + '</td>').join('') + '<td>' + (n ? tag(n.act === 'exclude' ? 'Đã loại' : 'Giữ', n.act === 'exclude' ? 'err' : 'ok') : (kt ? '<button class="btn sm ghost" data-a="row-ex" data-id="' + s.id + '" data-row="' + id + '">Loại</button>' : '')) + '</td></tr>'; }).join('') + '</tbody></table></div>'
    + '<div class="row"><button class="btn sm" data-a="lp" data-k="' + kind + '" data-v="' + Math.max(0, pg - 1) + '"' + (pg ? '' : ' disabled') + '>Trước</button><span class="small">Trang ' + (pg + 1) + ' / ' + Math.max(1, Math.ceil(idx.length / 50)) + '</span><button class="btn sm" data-a="lp" data-k="' + kind + '" data-v="' + (pg + 1) + '"' + ((pg + 1) * 50 < idx.length ? '' : ' disabled') + '>Sau</button></div></section>';
}
function stActions(s, X, needCeo) {
  const wf = X.wf; const H = (wf.rules || {}).hard || {}; const out = [];
  if ((s.skips || []).length) out.push('<div class="alert warn small">' + ic('info', 's') + ' <b>Đã bỏ qua để chuyển tiếp:</b> ' + s.skips.map((k) => esc(RNAME[k.role] || k.role) + ' (' + esc(pname(k.by)) + ', ' + tshow(k.at) + '): ' + esc(k.items.join(', ')) + ' · Lý do: ' + esc(k.reason)).join(' | ') + '</div>');
  if (acts(wf, 'ketoan') && ['draft', 'returned'].includes(s.status)) {
    const block = [];
    if (H.contract_active !== false && X.ct.status !== 'active') block.push('Hợp đồng chưa kích hoạt');
    if (H.errors_resolved !== false && X.openErr) block.push('Còn ' + X.openErr + ' dòng lỗi chưa xử lý');
    if (H.warn_ack !== false && X.openWarn) block.push('Còn ' + X.openWarn + ' nhóm cảnh báo chưa xác nhận');
    if (H.agent_first !== false && agentOf(wf, 'ketoan') && needsAgent(wf, (x) => x.kind === 'build') && !(s.reviews || {}).ketoan) block.push('Agent kế toán chưa rà soát');
    if (((s.reviews || {}).ketoan || {}).findings && s.reviews.ketoan.findings.some((f) => !f.decision)) block.push('Còn đề xuất của agent chưa quyết định');
    out.push('<section class="card"><div class="row"><span class="small" style="flex:1">' + (block.length ? '<b>Chưa nộp được:</b> ' + esc(block.join(' · ')) : 'Đủ điều kiện nộp cho CAO.') + '</span><button class="btn" data-a="st-rebuild" data-id="' + s.id + '">Tải lại raw</button><button class="btn pri" data-a="st-submit" data-id="' + s.id + '"' + (block.length ? ' disabled' : '') + '>Nộp cho CAO</button>' + (block.length && X.ct.status === 'active' ? '<button class="btn" data-a="st-skip" data-id="' + s.id + '" data-r="ketoan" data-items="' + esc(block.join('|')) + '">Bỏ qua, nộp tiếp</button>' : '') + '</div></section>');
  }
  const ap = REVIEWING.includes(s.status) ? atRole(s) : null;
  if (ap && acts(wf, ap)) {
    const m = agentOf(wf, ap); const rv = (s.reviews || {})[ap];
    const apStep = chainOf(wf, s).find((x) => x.role === ap) || {};
    const block = (H.agent_first !== false && m && !rv && apStep.mode !== 'nguoi') ? 'Agent của ' + RNAME[ap] + ' chưa rà soát (tab Kiểm tra & agent)' : (rv && (rv.findings || []).some((f) => !f.decision) ? 'Còn đề xuất của agent chưa quyết định' : '');
    out.push('<section class="card"><div class="row"><span class="small" style="flex:1">' + (block ? '<b>Chưa duyệt được:</b> ' + esc(block) : 'Bạn duyệt với vai trò ' + RNAME[ap] + '.' + (ap === 'hod' && needCeo ? ' Tổng vượt ngưỡng nên chuyển CEO duyệt tiếp.' : '')) + '</span><button class="btn dan" data-a="st-return" data-id="' + s.id + '" data-r="' + ap + '">Trả về Kế toán</button><button class="btn pri" data-a="st-approve" data-id="' + s.id + '" data-r="' + ap + '"' + (block ? ' disabled' : '') + '>Duyệt</button>' + (block ? '<button class="btn" data-a="st-skip" data-id="' + s.id + '" data-r="' + ap + '" data-items="' + esc(block) + '">Bỏ qua, duyệt tiếp</button>' : '') + '</div></section>');
  }
  return out.join('');
}
function stSend(s, X) {
  const wf = X.wf; const kt = acts(wf, 'ketoan'); const p = X.p;
  const can = ['approved', 'sent', 'confirmed', 'silent', 'disputed'].includes(s.status);
  const due = s.due ? fromIso(s.due) : null; const late = due && due < today();
  return '<div class="g2"><section class="card"><h2>Xuất file và email</h2>' + (can ? '' : '<div class="alert warn">Chỉ gửi khách sau khi đã duyệt đủ chuỗi.</div>')
    + '<div class="row"><button class="btn" data-a="export" data-id="' + s.id + '">' + ic('down', 's') + 'Tải file Excel bảng kê</button>' + (can && kt ? '<button class="btn" data-a="email" data-id="' + s.id + '">' + ic('mail', 's') + 'Soạn email</button>' : '') + '</div>'
    + (s.status === 'approved' && kt ? '<label class="f">Gửi tới (email khách)<input type="text" id="sendto" value="' + esc(dv('sendto', s.sendTo || ctContacts(X.ct).to.join(', '))) + '"></label><button class="btn pri" data-a="mark-sent" data-id="' + s.id + '">Đã gửi cho khách</button><span class="small muted">Gửi email là thao tác chạm khách: bản chạy thử không tự gửi, bạn gửi từ hộp thư rồi bấm xác nhận.</span>' : '')
    + (s.sent ? '<div class="small">Đã gửi ' + tshow(s.sent.at) + ' bởi ' + esc(pname(s.sent.by)) + (s.sent.to ? ' tới ' + esc(s.sent.to) : '') + '</div>' : '') + '</section>'
    + '<section class="card"><h2>Phản hồi của khách</h2>' + (s.due ? '<div class="' + (late ? 'alert warn' : 'small') + '">Hạn phản hồi ' + dshow(s.due) + ' (' + (p.phanhoi || 10) + ' ngày làm việc theo hợp đồng). ' + (late ? 'Đã quá hạn: theo hợp đồng, im lặng được hiểu là chấp nhận.' : '') + '</div>' : '<span class="small muted">Chưa gửi.</span>')
    + (s.response ? '<div class="alert ' + (s.response.kind === 'disputed' ? 'warn' : 'ok') + '">' + esc(ST_NAME[s.response.kind] || s.response.kind) + (s.response.note ? ': ' + esc(s.response.note) : '') + ' · ' + esc(pname(s.response.by)) + ' ' + tshow(s.response.at) + '</div>' : '')
    + (kt && s.status === 'sent' ? '<div class="row"><button class="btn pri" data-a="resp" data-id="' + s.id + '" data-v="confirmed">Khách xác nhận</button><button class="btn" data-a="resp" data-id="' + s.id + '" data-v="disputed">Khách báo lệch</button>' + (late ? '<button class="btn" data-a="resp" data-id="' + s.id + '" data-v="silent">Ghi nhận chấp nhận do quá hạn</button>' : '') + '</div>' : '')
    + (kt && s.status === 'disputed' ? '<button class="btn pri" data-a="adjust" data-id="' + s.id + '">Mở lượt điều chỉnh (bản ' + ((s.version || 1) + 1) + ')</button><span class="small muted">Bản đã gửi giữ nguyên, chỉ đọc. Bản mới chạy lại chuỗi duyệt.</span>' : '') + '</section></div>' + mailInline(s, X);
}
/* khung xem trước email luôn hiện trong tab Gửi khách */
function mailInlineOld(s, X) {
  const cts = X.ct ? ctContacts(X.ct) : { to: [], cc: [] };
  const line = (l, v) => '<div class="row small" style="gap:8px;align-items:flex-start"><b style="min-width:72px">' + l + '</b><span style="flex:1">' + v + '</span></div>';
  const need = !cts.to.length;
  return '<section class="card"><div class="row"><h2>' + ic('mail', 's') + ' Email gửi khách</h2><span class="small muted">Theo mẫu thư gửi bảng kê của Tuân thủ</span><span class="sp"></span><button class="btn sm" data-a="mail-copy" data-id="' + s.id + '">Chép tiêu đề và nội dung</button></div>'
    + '<div class="col" style="gap:6px">' + (need ? '' : line('Gửi tới', esc(cts.to.join(', ')))) + (need ? '' : line('CC', cts.cc.length ? esc(cts.cc.join(', ')) : '<span class="muted">không có</span>')) + line('Tiêu đề', esc(mailSubj(s))) + line('Đính kèm', esc(fileName(s))) + '</div>'
    + (need ? '<div class="alert warn small col" style="gap:8px"><span>Hợp đồng chưa có email nhận. Nhập ở đây để lưu vào hợp đồng (Dataroom).</span><div class="g2"><label class="f">Gửi tới<input type="text" id="pv-to" placeholder="email1@khach.vn, email2@khach.vn" value="' + esc(dv('pv-to', '')) + '"></label><label class="f">CC<input type="text" id="pv-cc" value="' + esc(dv('pv-cc', cts.cc.join(', '))) + '"></label></div><div class="row"><button class="btn sm pri" data-a="mail-save" data-id="' + s.id + '">Lưu vào hợp đồng</button></div></div>' : '')
    + '<iframe title="Xem trước email gửi khách" style="width:100%;height:600px;border:1px solid var(--color-border-secondary);border-radius:8px;background:#f5f5f5" srcdoc="' + esc(mailHtml(s)) + '"></iframe></section>';
}
const mailCopy = async (d) => { const s = stOf(d.id); try { await navigator.clipboard.writeText(mailSubj(s) + '\n\n' + mailPlain(s)); toast('Đã chép'); } catch (e) { toast('Không chép được'); } };
const mailSave = async (d) => {
  const s = stOf(d.id); const X = stState(s); if (!X.ct) return toast('Bảng kê chưa gắn hợp đồng');
  const list = (id) => String(($(id) || {}).value || '').split(/[\s,;]+/).map((x) => x.trim()).filter(Boolean);
  const to = list('#pv-to'), cc = list('#pv-cc'); if (!to.length) return toast('Nhập email người nhận');
  const bad = to.concat(cc).filter((e) => !EMAIL_RE.test(e)); if (bad.length) return toast('Email chưa hợp lệ: ' + bad.join(', '));
  await saveMailContacts(X.ct, to, cc); delete S.draft['pv-to']; delete S.draft['pv-cc']; render();
};

/* ================= thành viên, nhật ký ================= */
function vMembers() {
  const m = {};
  S.wfs.forEach((w) => { [w.createdBy].concat(w.admins || []).filter(Boolean).forEach((u) => { (m[u] = m[u] || { p: { uid: u }, r: [] }).r.push([w, 'Người thiết lập']); }); ROLES.forEach((r) => (((w.roles || {})[r.id] || {}).people || []).forEach((p) => { const k = p.uid || p.email; (m[k] = m[k] || { p, r: [] }).r.push([w, r.name, (w.accepted || {})[r.id + ':' + p.uid]]); })); });
  const rows = Object.values(m);
  return '<div><span class="crumb">Thành viên</span><h1>Thành viên và workflow đang tham gia</h1><p class="sub">Thêm người vào vai trò ở bước Vai trò của từng workflow.</p></div><section class="card">' + (rows.length ? '<div class="tw"><table><thead><tr><th>Thành viên</th><th>Workflow · vai trò</th></tr></thead><tbody>' + rows.map((x) => '<tr><td><div class="row" style="gap:8px">' + (x.p.uid ? avatar(x.p.uid) : '<span class="av">@</span>') + '<span>' + esc(pname(x.p)) + (x.p.email && !x.p.uid ? ' <span class="small muted">(đã mời, chưa nhận)</span>' : '') + '</span></div></td><td>' + x.r.map(([w, rn, acc]) => '<span class="badge badge-primary">' + esc(w.name) + ' · ' + esc(rn) + (acc === undefined ? '' : acc ? '' : ' · chưa nhận') + '</span>').join(' ') + '</td></tr>').join('') + '</tbody></table></div>' : '<div class="empty">Chưa có ai được gán vai trò.</div>') + '</section>';
}
function vLog() { return '<div><span class="crumb">Nhật ký</span><h1>Nhật ký thao tác</h1><p class="sub">120 thao tác gần nhất trên mọi workflow.</p></div><section class="card"><div class="list">' + (S.evs.map(evLine).join('') || '<span class="muted">Chưa có.</span>') + '</div></section>'; }

/* ================= sau khi vẽ ================= */
let searchT = 0;
function afterRender() {
  const cb = $('#chat-body'); if (cb) cb.scrollTop = cb.scrollHeight;
  const as = $('#actsel'); if (as) as.onchange = () => { S.acting = as.value; try { localStorage.setItem('hdbk-acting', as.value); } catch (e) { /* bỏ qua */ } render(); };
}
document.addEventListener('input', (e) => {
  const t = e.target; if (!t.id) return;
  S.draft[t.id] = t.type === 'checkbox' ? t.checked : t.value;
  if (t.dataset.search) { clearTimeout(searchT); const r = t.dataset.search; searchT = setTimeout(async () => { if (!user || !user.search) { toast('Không tìm được thành viên trong trang này, hãy mời bằng email'); return; } try { const hits = await user.search(t.value); S.draft['srch-' + r + '-res'] = (hits || []).slice(0, 6); render(); } catch (err) { /* bỏ qua */ } }, 300); }
  if (t.dataset.lq) { S.draft['lp-' + t.dataset.lq] = 0; clearTimeout(searchT); searchT = setTimeout(render, 250); }
});
document.addEventListener('change', (e) => {
  const t = e.target;
  if (t.dataset.ctfile) onPdf(t.dataset.ctfile, t.files && t.files[0]);
  if (t.dataset.raw) onRaw(t.dataset.raw, t.files);
  if (t.dataset.a === 'agentpick') { const wf = wfOf(t.dataset.id); const roles = JSON.parse(JSON.stringify(wf.roles || {})); roles[t.dataset.r] = Object.assign({}, roles[t.dataset.r], { agentId: t.value || null }); save('workflows/' + wf.id, { roles }, true); }
  if (t.dataset.a === 'test-st') S.draft['test-st'] = t.value;
  if (t.type === 'checkbox' && /^(hr|ck)-/.test(t.id) && route()[0] === 'setup') { const wf = wfOf(route()[1]); if (wf) { const grp = t.id.slice(0, 2) === 'hr' ? 'hard' : 'checks'; const rules = JSON.parse(JSON.stringify(wf.rules || {})); rules[grp] = Object.assign({}, rules[grp] || {}, { [t.id.slice(3)]: t.checked }); S.draft[t.id] = t.checked; save('workflows/' + wf.id, { rules }, true).catch(() => {}); } }
  if (t.dataset.a === 'model') { const wf = wfOf(t.dataset.id); const roles = JSON.parse(JSON.stringify(wf.roles || {})); roles[t.dataset.r] = Object.assign({}, roles[t.dataset.r], { model: t.value }); save('workflows/' + wf.id, { roles }, true); }
  if (t.id === 'sn-ct' || t.id === 'sn-dot' || t.tagName === 'SELECT') S.draft[t.id] = t.value;
});
document.addEventListener('click', (e) => {
  const go = e.target.closest('[data-go]'); if (go && !e.target.closest('button,a,input')) { location.hash = go.dataset.go; return; }
  const b = e.target.closest('[data-a]'); if (!b || b.tagName === 'SELECT' || (b.tagName === 'INPUT' && b.type !== 'checkbox')) return;
  const fn = A[b.dataset.a]; if (!fn) return;
  if (!(b.tagName === 'INPUT' && b.type === 'checkbox')) e.preventDefault();
  Promise.resolve(fn(b.dataset, b)).catch((err) => { console.error(err); if (err && err.message !== 'nodb') toast(err.message || 'Có lỗi'); });
});

/* ================= thao tác ================= */
const pushHist = (arr, act, note) => (arr || []).concat([{ at: nowISO(), uid: S.me && S.me.id, role: S.acting, act, note: note || '' }]);
const A = {};
const asRole = (r) => { if (S.acting !== r) { S.acting = r; try { localStorage.setItem('hdbk-acting', r); } catch (e) { /* bỏ qua */ } toast('Đang làm với vai trò ' + RNAME[r]); } };
A['go-stnew'] = (d) => { asRole('ketoan'); location.hash = '#stnew-' + d.id; };
A['wf-create'] = async () => {
  if (!db) return toast('Cần kết nối kho dữ liệu');
  const name = (S.draft['nw-name'] || 'Hợp đồng & Bảng kê').trim();
  const ref2 = db.collection('workflows').doc(rid());
  await ref2.set({ name, template: '', status: 'draft', step: 1, createdBy: S.me && S.me.id, admins: [S.me && S.me.id].filter(Boolean), createdAt: nowISO(), roles: Object.fromEntries(ROLES.map((r) => [r.id, { people: [], mode: 'chon_ngay', model: 'sonnet' }])), options: { ceoStep: true, ceoThreshold: 2500000000 }, rules: { hard: {}, checks: {}, soft: [] }, cap: { calls: 500 }, usage: { calls: 0, units: 0 }, accepted: {} });
  delete S.draft['nw-name']; S.acting = 'admin'; logEv(ref2.id, 'tạo workflow', name);
  location.hash = '#setup-' + ref2.id + '-1';
};
A.tpl = (d) => { const wf = wfOf(d.id) || {}; return save('workflows/' + d.id, { template: wf.template === d.t ? '' : d.t }, true); };
A.chip = (d) => { S.draft['su-problem'] = CHIPS[+d.i][1]; render(); };
A.suggest = async (d) => {
  const wf = wfOf(d.id); const text = (S.draft['su-problem'] || wf.problem || '').trim(); if (text.length < 10) return toast('Viết ít nhất một câu mô tả vấn đề');
  S.busy.suggest = 1; S.busy.sug = ''; await save('workflows/' + wf.id, { problem: text }, true); delete S.draft['su-problem']; render();
  try {
    const t = await ai(wf, MODELS[2], 'Bạn là trợ lý chọn mẫu workflow cho doanh nghiệp. Chỉ được chọn trong danh sách mẫu sau (id: tên: mô tả, trạng thái):\n' + TEMPLATES.map((x) => x.id + ': ' + x.name + ': ' + x.desc + ' (' + (x.live ? 'đang phát hành' : 'sắp có') + ')').join('\n') + '\n\nVấn đề người dùng mô tả: """' + text + '"""\n\nTrả lời đúng một đối tượng JSON {"id":"<id mẫu phù hợp nhất>","pct":<0-100 mức phù hợp>,"why":"<một câu tiếng Việt giải thích, nêu rõ nếu mẫu sắp có>"}');
    const j = parseJSON(t); const tp = TEMPLATES.find((x) => x.id === j.id);
    S.busy.sug = 'Mẫu hợp nhất: ' + (tp ? tp.name : j.id) + ' (' + (j.pct || '?') + '% phù hợp). ' + (j.why || '');
    await save('workflows/' + wf.id, { problem: text }, true);
  } catch (err) { toast(err.message); } finally { S.busy.suggest = 0; render(); }
};
A['setup-next'] = async (d) => {
  const wf = wfOf(d.id); const step = +d.step; const up = {};
  if (step === 1) { up.problem = (S.draft['su-problem'] != null ? S.draft['su-problem'] : wf.problem || ''); if (wf.template !== 'hdbk') return toast('Chọn mẫu Hợp đồng & Bảng kê để tiếp tục'); }
  if (step === 3) { const er = czErrors(wf); if (er.length) return toast('Bước ' + er[0].code + ' ' + er[0].t); if (!wf.stages) up.stages = withSugg(BASE_STAGES()); }
  if (step === 5) {
    const org = {}; [['og-name', 'name'], ['og-short', 'short'], ['og-mst', 'mst'], ['og-addr', 'addr'], ['og-phone', 'phone'], ['og-bank', 'bank']].forEach(([id, k]) => (org[k] = $('#' + id).value.trim()));
    await save('org/main', org);
    up.rules = { hard: Object.fromEntries(HARD.map(([k]) => [k, $('#hr-' + k).checked])), checks: Object.fromEntries(C.CHECKS.map((c) => [c.id, $('#ck-' + c.id).checked])), soft: $('#soft').value.split('\n').map((x) => x.trim()).filter(Boolean) };
    up.cap = { calls: Math.max(0, parseInt($('#cap-calls').value, 10) || 0) };
  }
  if (step === 6) {
    if (setupCheck(wf).some((c) => c.tone === 'err')) return toast('Còn lỗi chặn kích hoạt');
    up.status = 'active'; up.activatedAt = nowISO(); up.step = 6;
    await save('workflows/' + wf.id, up, true); logEv(wf.id, 'kích hoạt workflow', wf.name);
    Object.keys(S.draft).forEach((k) => delete S.draft[k]);
    location.hash = '#wf-' + wf.id + '-tongquan'; return;
  }
  up.step = Math.max(wf.step || 1, step + 1);
  await save('workflows/' + wf.id, up, true);
  location.hash = '#setup-' + wf.id + '-' + (step + 1);
};
const setPeople = async (wf, r, fn) => { const roles = JSON.parse(JSON.stringify(wf.roles || {})); roles[r] = roles[r] || { people: [] }; roles[r].people = fn(roles[r].people || []); await save('workflows/' + wf.id, { roles }, true); };
A['add-person'] = async (d) => { const wf = wfOf(d.id); await setPeople(wf, d.r, (p) => p.some((x) => x.uid === d.uid) ? p : p.concat([{ uid: d.uid }])); S.draft['srch-' + d.r + '-res'] = []; S.draft['srch-' + d.r] = ''; if (d.name) S.prof[d.uid] = S.prof[d.uid] || { name: d.name }; needProfiles([d.uid]); logEv(wf.id, 'gán ' + RNAME[d.r], d.name || pname(d.uid)); };
A['add-email'] = async (d) => { const wf = wfOf(d.id); const em = String(S.draft['em-' + d.r] || '').trim(); if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(em)) return toast('Email chưa hợp lệ'); await setPeople(wf, d.r, (p) => p.concat([{ email: em }])); S.draft['em-' + d.r] = ''; logEv(wf.id, 'mời ' + RNAME[d.r], em); toast('Đã thêm. Người được mời mở trang này bằng tài khoản có email ' + em + ' sẽ thấy việc.'); };
A['rm-person'] = async (d) => { const wf = wfOf(d.id); await setPeople(wf, d.r, (p) => p.filter((x, i) => i !== +d.i)); };
A.mode = async (d) => { const wf = wfOf(d.id); const roles = JSON.parse(JSON.stringify(wf.roles || {})); roles[d.r] = Object.assign({}, roles[d.r], { mode: d.v }); await save('workflows/' + wf.id, { roles }, true); };
A['role-accept'] = async (d) => {
  const wf = wfOf(d.id); const roles = JSON.parse(JSON.stringify(wf.roles || {})); const sel = $('#rmdl');
  if (sel) roles[d.r] = Object.assign({}, roles[d.r], { model: sel.value, mode: roles[d.r].mode === 'khong' ? 'khong' : 'chon_ngay' });
  const ags = $('#ragent'); if (ags) roles[d.r] = Object.assign({}, roles[d.r], { agentId: ags.value || null, mode: roles[d.r].mode === 'khong' ? 'khong' : 'chon_ngay' });
  const acc = Object.assign({}, wf.accepted || {}); acc[d.r + ':' + S.me.id] = nowISO();
  const up = { roles, accepted: acc };
  const prop = String(S.draft.rprop || '').trim(); if (prop) up.proposals = (wf.proposals || []).concat([{ text: prop, by: S.me.id, at: nowISO() }]);
  await save('workflows/' + wf.id, up, true); S.draft.rprop = ''; logEv(wf.id, 'nhận vai trò ' + RNAME[d.r], prop ? 'đề xuất: ' + prop : '');
  toast('Đã nhận vai trò'); location.hash = '#home';
};
A.pause = async (d) => { const wf = wfOf(d.id); await save('workflows/' + wf.id, { status: wf.status === 'paused' ? 'active' : 'paused' }, true); logEv(wf.id, wf.status === 'paused' ? 'chạy lại workflow' : 'tạm dừng workflow'); };
A['bk-f'] = (d) => { S.draft['bk-f'] = d.v; render(); };
A['ck-open'] = (d) => { S.draft['ck-open'] = S.draft['ck-open'] === d.v ? '' : d.v; render(); };
A.lp = (d) => { S.draft['lp-' + d.k] = +d.v; render(); };
A.pg = (d) => { S.draft['pg-' + d.id] = +d.p; render(); };

/* --- hợp đồng --- */
A['ct-new'] = async (d) => {
  asRole('ketoan');
  const ref2 = db.collection('contracts').doc(rid());
  await ref2.set({ wf: d.id, status: 'new', createdAt: nowISO(), createdBy: S.me && S.me.id, params: {}, cfg: { split: 2, flightBy: 'Ngày giao dịch', hotelBy: 'Ngày checkout/Ngày về' }, history: [] });
  location.hash = '#ct-' + ref2.id;
};
async function onPdf(id, file) {
  if (!file) return; const ct = ctOf(id);
  if (!window.pdfjsLib) return toast('Không tải được bộ đọc PDF');
  window.pdfjsLib.GlobalWorkerOptions.workerSrc = 'vendor/pdf.worker.min.js';
  S.busy['ex' + id] = 'Đang mở tệp…'; render();
  try {
    const buf = await file.arrayBuffer();
    await renderPdf(id, buf);
    let assetId = ct.assetId || null;
    if (assets) { try { const a = await assets.upload(new Blob([buf], { type: 'application/pdf' })); assetId = a.id; } catch (e) { toast('Không lưu được bản PDF vào kho, vẫn đọc được trong phiên này'); } }
    await save('contracts/' + id, { fileName: file.name, pages: S.pdf[id].pages.length, assetId, status: 'draft', history: pushHist(ct.history, 'tải hợp đồng', file.name) }, true);
    logEv(ct.wf, 'tải hợp đồng', file.name, id);
  } catch (e) { toast('Không đọc được PDF: ' + e.message); } finally { S.busy['ex' + id] = 0; render(); }
}
async function renderPdf(id, buf) {
  const doc = await window.pdfjsLib.getDocument({ data: new Uint8Array(buf) }).promise;
  const pages = [];
  for (let n = 1; n <= doc.numPages; n++) {
    S.busy['ex' + id] = 'Đang dựng trang ' + n + '/' + doc.numPages + '…'; schedule();
    const page = await doc.getPage(n); const v0 = page.getViewport({ scale: 1 });
    const mk = async (w, q) => { const vp = page.getViewport({ scale: w / v0.width }); const c = document.createElement('canvas'); c.width = vp.width; c.height = vp.height; await page.render({ canvasContext: c.getContext('2d'), viewport: vp }).promise; return { url: c.toDataURL('image/jpeg', q), blob: await new Promise((r) => c.toBlob(r, 'image/jpeg', q)) }; };
    const big = await mk(1100, 0.72); const small = await mk(120, 0.6);
    pages.push({ n, thumb: small.url, thumbFull: big.url, blob: big.blob });
  }
  S.pdf[id] = { pages };
}
A.reopen = async (d) => {
  const ct = ctOf(d.id); if (!ct.assetId) return toast('Chưa có bản lưu, hãy chọn lại tệp');
  S.busy['ex' + d.id] = 'Đang mở bản đã lưu…'; render();
  try { window.pdfjsLib.GlobalWorkerOptions.workerSrc = 'vendor/pdf.worker.min.js'; const r = await fetch('/_blob/' + ct.assetId); await renderPdf(d.id, await r.arrayBuffer()); } catch (e) { toast('Không mở được bản đã lưu, hãy chọn lại tệp'); } finally { S.busy['ex' + d.id] = 0; render(); }
};
A.extract = async (d) => {
  const ct = ctOf(d.id); const wf = wfOf(ct.wf); const pdf = S.pdf[d.id]; if (!pdf) return;
  const m = agentOf(wf, 'ketoan') || MODELS[1]; const SK = skillBlockStep(roleAgent(wf, 'ketoan'), ['extract', 'general'], stepSkills(wf, (x) => x.kind === 'extract'), ctName(ct));
  let lim = null; try { lim = sample && sample.limits ? await sample.limits() : null; } catch (e) { lim = null; }
  if (lim && lim.images === false) return toast('Phiên này chưa cho gửi ảnh cho Claude, hãy nhập tham số bằng tay');
  const limN = lim && [lim.maxImages, lim.maxImagesPerCall, lim.images].find((x) => typeof x === 'number' && x > 0);
  let per = Math.max(1, Math.min(4, limN || 4));
  const spec = C.PARAM_LIST.map((p) => '- ' + p.id + ': ' + p.k + (p.t === 'money' ? ' (số tiền VND, điền thêm "number")' : p.t === 'int' || p.t === 'pct' ? ' (số, điền thêm "number")' : '')).join('\n');
  const found = Object.assign({}, ct.params || {});
  await save('contracts/' + ct.id, { status: 'extracting' }, true);
  try {
    for (let i = 0; i < pdf.pages.length;) {
      const B = pdf.pages.slice(i, i + per);
      S.busy['ex' + d.id] = 'Agent đang đọc trang ' + B[0].n + '–' + B[B.length - 1].n + ' / ' + pdf.pages.length; render();
      const prompt = SK.text + 'Bạn là agent đọc hợp đồng cung cấp dịch vụ (vé máy bay, khách sạn) giữa công ty du lịch và khách doanh nghiệp. Các ảnh đính kèm là trang ' + B.map((p) => p.n).join(', ') + ' (theo đúng thứ tự) của bản scan hợp đồng.\n'
        + 'Tìm các tham số sau nếu chúng xuất hiện trên những trang này:\n' + spec + '\n\nQuy tắc: chỉ ghi điều thực sự đọc thấy, không suy đoán; "quote" là câu trích nguyên văn ngắn (dưới 200 ký tự); "page" là số trang chứa câu trích; "confidence" từ 0 đến 1. Với định mức phòng, ghi mức cho từng nhóm chức danh như văn bản. Nếu không thấy tham số nào thì trả mảng rỗng.\n'
        + 'Trả đúng một đối tượng JSON: {"params":[{"id":"...","value":"giá trị ngắn tiếng Việt","number":<số hoặc null>,"page":<số>,"quote":"...","confidence":0.9}]}';
      let t; try { t = await ai(wf, m, prompt, { images: B.map((p) => p.blob) }); } catch (e) { const mm = /at most (\d+) images?/i.exec(String((e && e.message) || '')); if (mm && +mm[1] < B.length && +mm[1] > 0) { per = +mm[1]; continue; } toast(e.message); break; }
      i += B.length;
      let j; try { j = parseJSON(t); } catch (e) { continue; }
      (j.params || []).forEach((x) => { if (!x || !C.PARAM_LIST.some((p) => p.id === x.id)) return; const cur = found[x.id]; const c = +x.confidence || 0.5; if (cur && cur.src === 'nguoi') return; if (!cur || (cur.c || 0) < c) found[x.id] = { v: String(x.value == null ? '' : x.value), num: x.number == null ? null : +x.number, page: +x.page || B[0].n, quote: String(x.quote || ''), c, src: 'ai' }; });
      await save('contracts/' + ct.id, { params: found }, true);
    }
    const code = (S.draft['cf-code'] || (ct.cfg || {}).code || '');
    const cfg = Object.assign({}, ct.cfg || {}); if (!code && found.ten) cfg.code = guessCode(found.ten.v);
    await save('contracts/' + ct.id, { params: found, status: 'draft', cfg, custName: found.ten ? found.ten.v : '', history: pushHist(ct.history, 'agent trích tham số', Object.keys(found).length + ' tham số · ' + m.name) }, true);
    logEv(ct.wf, 'agent đọc hợp đồng', Object.keys(found).length + ' tham số', ct.id);
  } finally { S.busy['ex' + d.id] = 0; const c2 = ctOf(d.id); if (c2 && c2.status === 'extracting') save('contracts/' + ct.id, { status: 'draft' }, true).catch(() => {}); render(); }
};
const guessCode = (ten) => { const n = C.norm(ten); if (/ngoai thuong/.test(n)) return 'VIETCOMBANK'; if (/tien phong/.test(n)) return 'TPBANK'; return String(ten || '').toUpperCase().split(/\s+/).slice(-1)[0] || ''; };
const collectParams = (ct) => {
  const P = JSON.parse(JSON.stringify(ct.params || {}));
  C.PARAM_LIST.forEach((d) => { const el = $('#pv-' + d.id); if (!el) return; const v = el.value.trim(); const cur = P[d.id]; if (!cur && !v) return; if (!cur) { P[d.id] = { v, num: ['money', 'int', 'pct'].includes(d.t) ? C.num(v) : null, src: 'nguoi', ok: true }; return; } if (cur.v !== v) { if (cur.editedFrom == null && cur.src === 'ai') cur.editedFrom = cur.v; cur.v = v; cur.num = ['money', 'int', 'pct'].includes(d.t) ? C.num(v) : null; cur.ok = true; } });
  const cfg = Object.assign({}, ct.cfg || {}); const g = (id) => $('#' + id);
  if (g('cf-code')) cfg.code = g('cf-code').value.trim(); if (g('cf-split')) cfg.split = +g('cf-split').value; if (g('cf-fby')) cfg.flightBy = g('cf-fby').value; if (g('cf-hby')) cfg.hotelBy = g('cf-hby').value;
  return { P, cfg };
};
const clearDrafts = (pre) => Object.keys(S.draft).forEach((k) => pre.some((p) => k.startsWith(p)) && delete S.draft[k]);
A.pok = async (d) => { const ct = ctOf(d.id); const P = JSON.parse(JSON.stringify(ct.params || {})); P[d.p].ok = true; await save('contracts/' + d.id, { params: P }, true); };
A['ct-save'] = async (d) => { const ct = ctOf(d.id); const { P, cfg } = collectParams(ct); await save('contracts/' + d.id, { params: P, cfg, custName: (P.ten || {}).v || '' }, true); clearDrafts(['pv-', 'cf-']); toast('Đã lưu nháp'); };
A['ct-submit'] = async (d) => {
  if (!ctContacts(ctOf(d.id)).to.length) return toast('Nhập email khách nhận bảng kê (ô Gửi tới) trước khi nộp hợp đồng');
  const ct = ctOf(d.id); const { P, cfg } = collectParams(ct);
  const low = Object.entries(P).filter(([, x]) => x.c != null && x.c < 0.8 && !x.ok); if (low.length) return toast('Còn ' + low.length + ' tham số độ tin cậy dưới 80% cần xác nhận');
  if (!cfg.code) return toast('Điền tên công ty trong file raw');
  const edited = Object.values(P).filter((x) => x.editedFrom != null).length; let note = '';
  if (edited && ((wfOf(ct.wf).rules || {}).hard || {}).reason !== false) { note = await ask('Bạn đã sửa ' + edited + ' giá trị agent đọc', 'Lý do sửa', { btn: 'Nộp' }); if (note == null) return; }
  const wfc = wfOf(ct.wf); const hasRev = !!findStep(wfc, (x) => x.kind === 'ctreview'); const hasCfg = !!findStep(wfc, (x) => x.kind === 'config' || x.kind === 'activate') && !(wfc.options && wfc.options.stage2 === false);
  const nst = hasRev ? 'submitted' : hasCfg ? 'approved' : 'active';
  await save('contracts/' + d.id, { params: P, cfg, custName: (P.ten || {}).v || '', status: nst, submittedBy: S.me.id, returnNote: '', history: pushHist(ct.history, 'nộp tham số', note) }, true);
  clearDrafts(['pv-', 'cf-']); logEv(ct.wf, 'nộp tham số hợp đồng', ctName(ct), ct.id); toast(hasRev ? 'Đã nộp cho ' + (RNAME[ctRole(wfc)] || 'người duyệt') : hasCfg ? 'Workflow không có bước duyệt tham số: chuyển thẳng sang đặt cấu hình' : 'Workflow không có bước duyệt và cấu hình: hợp đồng hiệu lực ngay');
};
A['ct-review'] = async (d) => {
  const ct = ctOf(d.id); const wf = wfOf(ct.wf); const CR = ctRole(wf); const m = agentOf(wf, CR) || MODELS[1];
  S.busy['cr' + d.id] = 1; render();
  try {
    const SK = skillBlockStep(roleAgent(wf, CR), ['review', 'config', 'general'], stepSkills(wf, (x) => x.kind === 'ctreview'), ctName(ct));
    const t = await ai(wf, m, SK.text + 'Bạn là agent hỗ trợ ' + RNAME[CR] + ' duyệt tham số hợp đồng trước khi đặt cấu hình. Tham số Kế toán nộp (JSON): ' + JSON.stringify(Object.fromEntries(Object.entries(ct.params || {}).map(([k, x]) => [k, { v: x.v, trang: x.page, tincay: x.c, suaTu: x.editedFrom }]))) + '\nCách dựng bảng kê: ' + JSON.stringify(ct.cfg || {}) + '\nNguyên tắc công ty: ' + ((wf.rules || {}).soft || []).join('; ') + '\nViết 3–5 câu tiếng Việt: điều cần ' + RNAME[CR] + ' quyết định (ví dụ kỳ bảng kê thực tế khác hợp đồng), giá trị đáng ngờ, điểm cần đối chiếu. Không bịa số. Trả JSON {"text":"..."}');
    const j = parseJSON(t); await save('contracts/' + d.id, { review: { text: j.text || '', model: m.name, at: nowISO() } }, true);
  } catch (e) { toast(e.message); } finally { S.busy['cr' + d.id] = 0; render(); }
};
A['ct-approve'] = async (d) => {
  const ct = ctOf(d.id); const wf = wfOf(ct.wf);
  if (((wf.rules || {}).hard || {}).agent_first !== false && agentOf(wf, ctRole(wf)) && needsAgent(wf, (x) => x.kind === 'ctreview') && !ct.review) return toast('Cho agent so trước khi duyệt (quy tắc người + agent)');
  const { P, cfg } = collectParams(ct); const changed = JSON.stringify(P) !== JSON.stringify(ct.params || {}) || JSON.stringify(cfg) !== JSON.stringify(ct.cfg || {});
  let note = ''; if (changed) { note = await ask('Bạn đã sửa tham số khi duyệt', 'Lý do', { btn: 'Duyệt' }); if (note == null) return; }
  await save('contracts/' + d.id, { params: P, cfg, status: (wf.options && wf.options.stage2 === false) || !findStep(wf, (x) => x.kind === 'config' || x.kind === 'activate') ? 'active' : 'approved', approvedBy: S.me.id, history: pushHist(ct.history, 'duyệt tham số', note) }, true);
  clearDrafts(['pv-', 'cf-']); logEv(ct.wf, 'duyệt tham số hợp đồng', ctName(ct), ct.id); toast('Đã duyệt, chuyển người thiết lập đặt cấu hình');
};
A['ct-return'] = async (d) => { const ct = ctOf(d.id); const n = await ask('Trả về Kế toán', 'Lý do trả về', { btn: 'Trả về' }); if (!n) return; await save('contracts/' + d.id, { status: 'returned', returnNote: n, history: pushHist(ct.history, 'trả về', n) }, true); logEv(ct.wf, 'trả về hợp đồng', n, ct.id); };
A['cfg-tick'] = async (d, el) => { const ct = ctOf(d.id); const items = JSON.parse(JSON.stringify((ct.config || {}).items || {})); const old = $('#old-' + d.k); items[d.k] = { done: el.checked, old: old ? old.value.trim() : '', at: nowISO(), by: S.me.id }; await save('contracts/' + d.id, { config: Object.assign({}, ct.config || {}, { items, started: true }) }, true); };
A['cfg-done'] = async (d) => {
  const ct = ctOf(d.id); const items = (ct.config || {}).items || {}; const miss = CONFIG_ITEMS.filter(([k]) => !(items[k] || {}).done);
  if (miss.length) return toast('Còn ' + miss.length + ' mục chưa đánh dấu đã đặt');
  const other = S.cts.find((c) => c.wf === ct.wf && c.id !== ct.id && c.status === 'approved' && (c.config || {}).started); if (other) return toast('Đang đặt dở cho ' + ctName(other) + ': làm xong công ty đó trước');
  await save('contracts/' + d.id, { status: 'active', config: Object.assign({}, ct.config, { doneBy: S.me.id, doneAt: nowISO() }), history: pushHist(ct.history, 'đặt cấu hình và kích hoạt') }, true);
  logEv(ct.wf, 'kích hoạt hợp đồng', ctName(ct), ct.id); toast('Hợp đồng đang hiệu lực');
};

/* --- bảng kê --- */
A['st-create'] = async (d) => {
  const ctid = $('#sn-ct').value; const ct = ctOf(ctid); const [y, mo] = ($('#sn-month').value || '').split('-').map(Number); const dot = +$('#sn-dot').value;
  if (!ct || !y) return toast('Chọn khách và tháng');
  const last = new Date(y, mo, 0).getDate(); const split = (ct.cfg || {}).split === 1 ? 0 : dot;
  const from = new Date(y, mo - 1, split === 2 ? 16 : 1), to = new Date(y, mo - 1, split === 1 ? 15 : last);
  const dup = S.sts.find((s) => s.contract === ctid && s.from === isoDay(from) && s.to === isoDay(to) && s.status !== 'superseded'); if (dup) { toast('Kỳ này đã có bảng kê'); location.hash = '#st-' + dup.id; return; }
  const ref2 = db.collection('statements').doc(rid());
  await ref2.set({ wf: d.id, contract: ctid, customerName: ctName(ct), code: (ct.cfg || {}).code || '', contractNo: ((ct.params || {}).so || {}).v || '', from: isoDay(from), to: isoDay(to), dot: split || 0, version: 1, status: 'draft', createdAt: nowISO(), createdBy: S.me.id, rowNotes: {}, acks: {}, reviews: {}, approvals: [] });
  logEv(d.id, 'tạo bảng kê', ctName(ct) + ' ' + C.dstr(from) + '–' + C.dstr(to), ref2.id); location.hash = '#st-' + ref2.id;
};
async function onRaw(sid, files) {
  const s = stOf(sid); if (!files || !files.length) return;
  if (s.build && Object.keys(s.rowNotes || {}).length && !(await ask('Tải lại raw sẽ dựng lại bảng kê và xoá các xử lý dòng hiện có', 'Lý do tải lại', { btn: 'Tải lại' }))) return;
  S.busy['raw' + sid] = 'Đang đọc ' + files.length + ' tệp…'; render();
  try {
    const raw = { flight: [], hotel: [] }; const names = {};
    for (const f of files) { const wb = XLSX.read(await f.arrayBuffer(), { type: 'array' }); for (const sn of wb.SheetNames) { const r = C.readRaw(XLSX.utils.sheet_to_json(wb.Sheets[sn], { header: 1, raw: true, defval: null })); if (r.kind) { raw[r.kind].push(...r.rows); names[r.kind] = f.name; } } }
    if (!raw.flight.length && !raw.hotel.length) throw new Error('Không thấy cột của file raw vé máy bay hay khách sạn');
    S.raw[sid] = raw; await save('statements/' + sid, { files: names, rawRows: { flight: raw.flight.length, hotel: raw.hotel.length } }, true);
    logEv(s.wf, 'tải raw', (names.flight || '') + ' ' + (names.hotel || ''), sid);
  } catch (e) { toast(e.message); S.busy['raw' + sid] = 0; render(); return; }
  S.busy['raw' + sid] = 0; await agentBuild(sid);
}
/* ================= agent dựng bảng kê =================
   Agent đọc hồ sơ và mẫu của khách (skill), xem raw qua công cụ, viết kế hoạch lọc + mẫu file, chạy thử đến khi khớp.
   Máy chỉ chạy kế hoạch: mọi dòng và số tiền lấy nguyên từ raw. */
let ejP = null;
const loadExcelJS = () => ejP || (ejP = new Promise((res, rej) => { if (window.ExcelJS) return res(window.ExcelJS); const sc = document.createElement('script'); sc.src = 'vendor/exceljs.min.js'; sc.onload = () => res(window.ExcelJS); sc.onerror = () => { ejP = null; rej(new Error('Không tải được thư viện Excel')); }; document.head.appendChild(sc); }));
const tmplCache = {};
/* các file mẫu .xlsx agent được dùng cho khách này: lấy từ skill đang gắn (tài liệu dạng file) */
function tmplRefs(skillsUsed, ctx) {
  const out = []; (skillsUsed || []).forEach((u) => { const k = S.skills.find((x) => x.id === u.id); if (!k) return; const v = (k.versions || []).find((x) => x.v === u.v) || curV(k); refsFor(refsOf(k, v), ctx).filter((r) => r.kind === 'xlsx').forEach((r) => out.push({ path: r.path, src: r.src || '', assetId: r.assetId || '', name: r.name || r.path })); }); return out;
}
async function tmplBuf(ref) {
  const key = ref.assetId || ref.src; if (!key) throw new Error('File mẫu chưa có nội dung');
  if (tmplCache[key]) return tmplCache[key].slice(0);
  const res = await fetch(ref.assetId ? '/_blob/' + ref.assetId : ref.src, { cache: 'no-store' }); if (!res.ok) throw new Error('Không mở được file mẫu ' + (ref.name || ref.path) + ' (' + res.status + ')');
  if (/\.json$/i.test(ref.src || '') && !ref.assetId) { const j = await res.json(); const bin = atob(j.b64); const u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i); tmplCache[key] = u.buffer; } else tmplCache[key] = await res.arrayBuffer();
  return tmplCache[key].slice(0);
}
const PLAN_SCHEMA = `{
 "select": {
  "companyColumn": "Tên công ty", "companies": ["tên công ty đúng như trong raw"],
  "flight": null | { "dateColumn": "cột ngày lọc kỳ", "statusColumn": "Trạng thái", "statuses": ["giá trị giữ lại"] (rỗng = giữ mọi trạng thái), "amountColumn": "Tổng thành tiền",
     "exclude": [{"when": [{"column":"...","op":"eq|ne|in|notIn|contains|notContains|empty|notEmpty|gt|lt|zero","value":...}], "reason":"lý do loại"}],
     "dropZeroGroups": null | {"groupBy":"cột nhóm, ví dụ Số vé","onlyWhen":[điều kiện như trên, có thể rỗng],"reason":"..."},
     "sortBy": [{"column":"...","desc":true}] },
  "hotel": (giống flight)
 },
 "template": (KHI CÓ FILE MẪU .xlsx CỦA KHÁCH: dùng dạng này, đổ vào chính file mẫu để giữ đúng định dạng)
  { "file": "đường dẫn file mẫu, ví dụ mau-bang-ke/vcb.xlsx", "sheets": [
   { "sheet":"tên sheet trong file mẫu", "source":"flight|hotel|summary", "dataStartRow":18,
     "cells": {"A9":"Từ ngày {from} Đến ngày {to}"},
     "columns": { "A":{"seq":true}, "B":{"column":"cột raw","type":"text|number|date"}, "V":{"copy":true} (giữ công thức của dòng mẫu), "AI":{"blank":true}, "C":{"fromTemplate":{"key":"B"}} (tra từ dữ liệu cũ trong mẫu theo cột khoá), "D":{"value":"chữ cố định"} },
     "mergeBy": {"mode":"room","amountColumn":"Thành tiền (đã VAT)","columns":["U","V","W","X","Y","Z"],"clear":["AA","AB","AC","AD"],"fillDown":["AE","AF"]} (khách sạn: dòng có tiền mở một phòng, các dòng khách phụ ngay dưới có cột tiền trống gộp ô vào phòng đó; KHÔNG cộng số phòng/đêm; fillDown chép mã GD, số HĐ xuống dòng khách phụ),
     cột số có thể thêm "default": 1 (ví dụ Số lượng vé trống thì ghi 1). Công thức có phép chia mà số chia trống thì tự để trống.
     sheet summary: "groupOrder":"template" (giữ thứ tự phòng ban như mẫu), "includeTemplateGroups": true (liệt kê đủ phòng ban có trong mẫu).
   "drop" (cùng cấp với "sheets"): {"hotel":{"amountColumn":"Thành tiền (đã VAT)","statusColumn":"Trạng thái","cancelValues":["Canceled"],"keyColumn":"Mã giao dịch","personalColumn":"Người thanh toán","personalValue":"Cá nhân"},"flight":{...}} bỏ khỏi file gửi khách các cặp huỷ/đặt lại có tổng 0 và dòng cá nhân trả 0đ (không đổi tổng tiền).
     "groupBy": {"flight":"Phòng ban","hotel":"Phòng ban"}, "services": {"flight":"Vé máy bay","hotel":"Khách sạn"}, "sampleRows": {"flight":18,"hotel":19} (chỉ cho sheet summary; cột group dùng {"key":"group"}, cột dịch vụ {"key":"service"}) } ] }
  Cột không liệt kê: có công thức ở dòng mẫu thì tự giữ, không thì để trống. Phần đầu sheet, dòng tổng, chữ ký giữ nguyên; vùng SUBTOTAL/SUMIFS tự mở rộng theo số dòng mới.
  KHI KHÁCH CHƯA CÓ FILE MẪU: dùng dạng dưới
  { "sheets": [
   { "name":"tên sheet", "source":"flight|hotel",
     "title":["các dòng đầu sheet, dùng {seller} {sellerMst} {sellerAddr} {sellerBank} {buyer} {buyerMst} {buyerAddr} {from} {to} {contractNo}"],
     "columns":[{"header":"tiêu đề cột như mẫu", "column":"tên cột raw" | "seq":true | "formula":"=[Tiêu đề cột khác]{r}/1.08" | "value":"chữ cố định", "type":"text|number|date", "sum":true}],
     "totalRow":"top|bottom|false", "totalLabel":"Tổng cộng" },
   { "name":"...", "source":"summary", "groupBy":{"flight":"Phòng ban","hotel":"Phòng ban"}, "services":{"flight":"Vé máy bay","hotel":"Khách sạn"},
     "columns":[{"header":"STT","key":"seq"},{"header":"Phòng ban","key":"group"},{"header":"Dịch vụ","key":"service"},{"header":"...","sumOf":{"flight":"cột raw","hotel":"cột raw"},"sum":true} | {"header":"...","formula":"=..."}],
     "totalRow":"top|bottom|false" } ] }
}`;
function rawTools(sid, s) {
  const raw = S.raw[sid]; const ct = ctOf(s.contract) || {}; const from = fromIso(s.from), to = fromIso(s.to);
  const coCol = 'Tên công ty'; const byCo = (rows, co) => co ? rows.filter((o) => C.norm(o[coCol]) === C.norm(co)) : rows;
  const count = (rows, col) => { const m = {}; rows.forEach((o) => { const v = String(o[col] == null ? '(trống)' : (o[col] instanceof Date ? C.dstr(o[col]) : o[col])); m[v] = (m[v] || 0) + 1; }); return Object.entries(m).sort((a, b) => b[1] - a[1]); };
  const short = (o, cols) => Object.fromEntries((cols && cols.length ? cols : Object.keys(o)).map((k) => [k, o[k] instanceof Date ? C.dstr(o[k]) : (typeof o[k] === 'string' ? o[k].slice(0, 120) : o[k])]));
  const info = infoOf(s, ct);
  return [
    { name: 'xem_raw', description: 'Tổng quan file raw: số dòng, danh sách cột, tên công ty và trạng thái hay gặp của vé máy bay (flight) và khách sạn (hotel).', inputSchema: { type: 'object', properties: {} },
      execute: () => Object.fromEntries(['flight', 'hotel'].map((k) => [k, { rows: raw[k].length, columns: C.rawCols(raw[k]), companies: count(raw[k], coCol).slice(0, 25), statuses: count(raw[k], 'Trạng thái').slice(0, 12) }])) },
    { name: 'dem_gia_tri', description: 'Đếm các giá trị khác nhau của một cột raw (tối đa 40 giá trị), có thể lọc theo tên công ty.', inputSchema: { type: 'object', properties: { kind: { type: 'string', enum: ['flight', 'hotel'] }, column: { type: 'string' }, company: { type: 'string' } }, required: ['kind', 'column'] },
      execute: (a) => ({ values: count(byCo(raw[a.kind] || [], a.company), a.column).slice(0, 40) }) },
    { name: 'xem_dong', description: 'Xem tối đa 15 dòng raw, lọc theo công ty và điều kiện (cùng cú pháp với exclude.when), chỉ lấy các cột cần.', inputSchema: { type: 'object', properties: { kind: { type: 'string', enum: ['flight', 'hotel'] }, company: { type: 'string' }, where: { type: 'array', items: { type: 'object' } }, columns: { type: 'array', items: { type: 'string' } }, limit: { type: 'number' } }, required: ['kind'] },
      execute: (a) => { const rows = byCo(raw[a.kind] || [], a.company).filter((o) => (a.where || []).every((c) => C.cond(o, c))); return { matched: rows.length, rows: rows.slice(0, Math.min(15, a.limit || 10)).map((o) => short(o, a.columns)) }; } },
    { name: 'xem_mau', description: 'Xem cấu trúc file mẫu Excel của khách: các sheet, dòng đầu (người bán, người mua, kỳ), dòng tiêu đề, 2 dòng dữ liệu mẫu kèm công thức, dòng dữ liệu đầu và cuối, phần chân (dòng tổng, chữ ký).', inputSchema: { type: 'object', properties: { file: { type: 'string' } }, required: ['file'] },
      execute: async (a) => { const ref = (s.__tmpls || []).find((r) => r.path === a.file) || (s.__tmpls || [])[0]; if (!ref) return { error: 'Khách này chưa có file mẫu .xlsx trong skill. Dùng dạng mẫu không có file.' }; const EJ = await loadExcelJS(); return { file: ref.path, sheets: await Tmpl.describe(EJ, await tmplBuf(ref)) }; } },
    { name: 'chay_thu', description: 'Chạy thử một kế hoạch trên raw: trả lỗi (cột sai), số dòng trong kỳ theo trạng thái, số dòng giữ lại, dòng bị loại theo lý do, tổng tiền, và số dòng, tổng từng cột của mỗi sheet. Không ghi gì.', inputSchema: { type: 'object', properties: { plan: { type: 'object' } }, required: ['plan'] },
      execute: async (a) => (await planRun(raw, a.plan, from, to, info, s.__tmpls)).summary }
  ];
}
const infoOf = (s, ct) => { const o = S.org || {}; const P = (ct && ct.params) || {}; return { seller: o.name || '', sellerMst: o.mst || '', sellerAddr: o.addr || '', sellerBank: o.bank || '', buyer: (P.ten || {}).v || s.customerName || '', buyerMst: (P.mst || {}).v || '', buyerAddr: (P.diachi || {}).v || '', from: dshow(s.from), to: dshow(s.to), contractNo: s.contractNo || '' }; };
async function planRun(raw, plan, from, to, info, tmpls) {
  /* khách sạn: số tiền luôn lấy cột Tổng thành tiền của raw */
  const selIn = JSON.parse(JSON.stringify((plan || {}).select || {})); if (selIn.hotel) selIn.hotel.amountColumn = 'Tổng thành tiền';
  const sel = C.select(raw, selIn, from, to);
  const data = { flight: sel.flight.rows, hotel: sel.hotel.rows };
  let book = { stats: [], errors: [] }; const tp = (plan || {}).template || {};
  try {
    if (tp.file) { const ref = (tmpls || []).find((r) => r.path === tp.file); if (!ref) book.errors.push('Không có file mẫu "' + tp.file + '" trong skill của khách'); else { const r = await Tmpl.fill(await loadExcelJS(), await tmplBuf(ref), tp, data, info); book = { errors: r.errors, stats: r.stats.map((x) => ({ name: x.sheet, rows: x.rows, sums: x.sums })) }; } }
    else book = C.renderBook(XLSX, tp, data, info);
  } catch (e) { book.errors.push('Mẫu lỗi: ' + e.message); }
  const k = (x) => ({ used: x.used, companyRows: x.companyRows, dateMin: x.dateMin, dateMax: x.dateMax, dateUnparsed: x.dateUnparsed, dateSample: x.dateSample, inPeriod: x.inPeriod, amountInPeriod: Math.round(x.amountInPeriod || 0), byStatus: x.byStatus, kept: x.rows.length, keptAmount: Math.round(x.amount || 0), excluded: x.excluded.map((e) => ({ reason: e.reason, n: e.n, amount: Math.round(e.amount), sample: e.sample })) });
  return { sel, data, book, summary: { errors: sel.errors.concat(book.errors), flight: k(sel.flight), hotel: k(sel.hotel), sheets: book.stats.map((x) => ({ name: x.name, rows: x.rows, sums: Object.fromEntries(Object.entries(x.sums).map(([h, v]) => [h, Math.round(v)])) })) } };
}
async function agentBuild(sid) {
  const s = stOf(sid); const ct = ctOf(s.contract) || {}; const wf = wfOf(s.wf); const raw = S.raw[sid];
  if (!raw) return toast('Tải file raw của kỳ trước, agent dựng từ raw');
  const AG = roleAgent(wf, 'ketoan'); const m = agentOf(wf, 'ketoan') || MODELS[1];
  const ctx = [s.customerName, s.code, (ct.cfg || {}).code].filter(Boolean).join(' ');
  const SK = skillBlockStep(AG, ['build', 'general'], stepSkills(wf, (x) => x.kind === 'build'), ctx);
  const tmpls = tmplRefs(SK.used, ctx); s.__tmpls = tmpls;
  const prev = S.sts.filter((x) => x.contract === s.contract && x.id !== sid && x.plan && ['approved', 'sent', 'confirmed', 'silent'].includes(x.status)).sort((a, b) => String(b.to).localeCompare(String(a.to)))[0];
  const P = Object.fromEntries(Object.entries(ct.params || {}).map(([k, x]) => [k, x.v]));
  const prompt = SK.text + 'Bạn là ' + (AG ? AG.name : 'agent kế toán') + '. Việc: dựng bảng kê cho khách "' + s.customerName + '" (mã ' + (s.code || (ct.cfg || {}).code || '') + '), kỳ ' + dshow(s.from) + ' đến ' + dshow(s.to) + ', theo đúng hồ sơ khách và mẫu bảng kê của khách trong skill ở trên.\n'
    + 'Bạn KHÔNG gõ số liệu. Bạn viết một KẾ HOẠCH gồm (1) cách chọn dòng từ raw và (2) mẫu file Excel (sheet, tiêu đề, cột, công thức, dòng tổng). Máy chạy kế hoạch trên raw nên mọi số tiền lấy nguyên từ raw.\n'
    + 'Cách làm: gọi xem_raw để biết cột và tên công ty đúng trong raw; dùng dem_gia_tri, xem_dong khi cần; viết kế hoạch; gọi chay_thu, sửa đến khi không còn lỗi và số dòng giữ lại + số dòng loại = số dòng trong kỳ. Mỗi nhóm dòng loại phải có lý do theo hồ sơ khách. Không chắc thì giữ dòng và ghi vào câu hỏi cần người quyết.\n'
    + (tmpls.length ? 'Khách có file mẫu Excel: ' + tmpls.map((r) => r.path).join(', ') + '. BẮT BUỘC dùng dạng template.file để file gửi khách đúng định dạng mẫu: gọi xem_mau trước, rồi ánh xạ từng cột của mẫu (chữ cái cột) theo bảng map trong mau-bang-ke/<khách>.md.\n' : 'Khách chưa có file mẫu Excel trong skill: dựng mẫu theo bảng map trong hồ sơ, và ghi vào câu hỏi đề nghị bổ sung file mẫu.\n')
    + 'Tham số hợp đồng đã duyệt: ' + JSON.stringify(P) + '\nCấu hình dựng của hợp đồng: ' + JSON.stringify(ct.cfg || {}) + '\n'
    + (prev ? 'Kế hoạch kỳ trước đã được duyệt (' + dshow(prev.from) + '–' + dshow(prev.to) + '), dùng làm gốc nếu hồ sơ không đổi:\n' + JSON.stringify(prev.plan) + '\n' : '')
    + 'Cú pháp kế hoạch:\n' + PLAN_SCHEMA + '\n'
    + 'Khi xong, trả đúng một JSON: {"plan": <kế hoạch>, "note": "Ghi chú lập bảng kê theo khuôn trong skill: khách, kỳ, hồ sơ và mẫu đã dùng, nguồn raw, số dòng, kết quả 3 kiểm tra, dòng loại theo nhóm, quy tắc [Quan sát từ mẫu] đã dùng", "questions": ["điều cần người quyết, kèm lựa chọn và đề xuất"]}';
  S.busy['build' + sid] = 'Agent đang đọc hồ sơ, mẫu của khách và raw…'; render();
  let steps = 0;
  try {
    const tools = rawTools(sid, s).map((t) => Object.assign({}, t, { execute: async (a) => { steps++; S.busy['build' + sid] = 'Agent đang dựng · ' + ({ xem_raw: 'xem raw', dem_gia_tri: 'đếm giá trị ' + ((a || {}).column || ''), xem_dong: 'xem dòng', xem_mau: 'xem file mẫu', chay_thu: 'chạy thử kế hoạch' })[t.name] + ' (' + steps + ')'; render(); return t.execute(a || {}); } }));
    /* agent trả kế hoạch; máy chạy lại, sai thì gửi kết quả cho agent sửa (tối đa 2 lần) */
    const conv = [{ role: 'user', content: prompt }]; let j = null, run = null, why = '';
    for (let round = 0; round < 3; round++) {
      const txt = await ai(wf, m, conv.length === 1 ? prompt : conv, { tools });
      try { j = parseJSON(txt); } catch (e) { j = null; }
      if (!j || !j.plan) why = 'Câu trả lời chưa có JSON {"plan":…} đúng cú pháp.';
      else { run = await planRun(raw, j.plan, fromIso(s.from), fromIso(s.to), infoOf(s, ct), tmpls); const sm = run.summary;
        why = sm.errors.length ? 'Kế hoạch còn lỗi: ' + sm.errors.slice(0, 5).join('; ') : (!run.data.flight.length && !run.data.hotel.length) ? 'Kế hoạch không giữ dòng nào.' : ''; }
      if (!why) break;
      S.busy['build' + sid] = 'Agent đang sửa kế hoạch (lần ' + (round + 1) + ')…'; render();
      conv.push({ role: 'assistant', content: String(txt || '').slice(0, 20000) }, { role: 'user', content: why + ' Kết quả máy chạy kế hoạch: ' + JSON.stringify(run ? run.summary : {}) + '\nKiểm lại tên công ty (companies phải khớp giá trị cột Tên công ty trong raw, xem bằng xem_raw), cột ngày và kỳ ' + dshow(s.from) + '–' + dshow(s.to) + ' (dateMin/dateMax là khoảng ngày thật của khách trong raw; nếu raw không có ngày nào trong kỳ thì nói rõ trong note và questions, vẫn trả plan). Sửa rồi trả lại đúng một JSON {"plan","note","questions"}.' });
    }
    if (why) { const sm = (run && run.summary) || {}; const d = ['flight', 'hotel'].map((kk) => { const x = sm[kk]; if (!x || !x.used) return ''; return (kk === 'flight' ? 'Vé: ' : 'Khách sạn: ') + (x.companyRows ? x.companyRows + ' dòng của khách, ngày ' + (x.dateMin || '?') + '–' + (x.dateMax || '?') + (x.dateUnparsed ? ', ' + x.dateUnparsed + ' dòng không đọc được ngày (ví dụ ' + (x.dateSample || []).join(', ') + ')' : '') : 'không có dòng nào khớp tên công ty'); }).filter(Boolean).join(' · '); throw new Error(why + (d ? ' ' + d + '. Kỳ đang dựng: ' + dshow(s.from) + '–' + dshow(s.to) + '.' : '')); }
    const pickC = (o, cols) => cols.map((k) => { const v = o[k]; return v == null ? '' : (v instanceof Date ? C.dstr(v) : v); });
    const plain = (o) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, v instanceof Date ? C.dstr(v) : v]));
    const sel = (j.plan || {}).select || {}; const withAmt = (o, kind) => { if (kind === 'hotel') return o; const col = (sel[kind] || {}).amountColumn; const v = o['Tổng thành tiền']; if ((col && col !== 'Tổng thành tiền') || v == null || v === '' || C.num(v) === 0) return Object.assign({}, o, { 'Tổng thành tiền': C.amountOf(o, col && col !== 'Tổng thành tiền' ? col : 'Thành tiền (đã VAT)') }); return o; };
    const st = { flights: run.data.flight.map((o) => pickC(withAmt(o, 'flight'), C.FLIGHT_COLS)), hotels: run.data.hotel.map((o) => pickC(withAmt(o, 'hotel'), C.HOTEL_COLS)), fullF: run.data.flight.map(plain), fullH: run.data.hotel.map(plain) };
    S.busy['build' + sid] = 'Đang lưu ' + (st.flights.length + st.hotels.length) + ' dòng…'; render();
    await saveLines(sid, st);
    const T = C.totals(st, pnum(ct).vat || 8, {});
    const ver = (s.builds || 0) + 1;
    const planSave = Object.assign({}, j.plan); if (planSave.template && planSave.template.file) { const ref = tmpls.find((r) => r.path === planSave.template.file); planSave.template = Object.assign({}, planSave.template, { fileRef: ref ? { path: ref.path, src: ref.src, assetId: ref.assetId } : null }); }
    await save('statements/' + sid, { plan: planSave, build: { at: nowISO(), by: S.me.id, agentId: AG ? AG.id : null, agentName: AG ? AG.name : 'agent kế toán', model: m.name, skills: SK.used, note: String(j.note || ''), questions: (j.questions || []).map(String).slice(0, 10), summary: run.summary, steps, n: ver, fromPrev: prev ? prev.id : null }, builds: ver, notes: { flightRaw: run.summary.flight.inPeriod, hotelRaw: run.summary.hotel.inPeriod, excluded: run.summary.flight.excluded.concat(run.summary.hotel.excluded) }, totals: T, rowNotes: {}, acks: {}, reviews: {}, builtAt: nowISO() }, true);
    S.lines[sid] = { flights: st.flights, hotels: st.hotels, fullF: st.fullF, fullH: st.fullH };
    logEv(s.wf, 'agent dựng bảng kê', st.flights.length + ' vé, ' + st.hotels.length + ' phòng · ' + vnd(T.total) + ' đ · ' + steps + ' lượt công cụ', sid);
  } catch (e) { toast(e.message || 'Agent dựng chưa được'); await save('statements/' + sid, { buildError: { at: nowISO(), msg: String(e.message || e) } }, true).catch(() => {}); }
  finally { S.busy['build' + sid] = 0; render(); }
}
A['st-agentbuild'] = async (d) => { const s = stOf(d.id); if (Object.keys(s.rowNotes || {}).length && !(await ask('Dựng lại sẽ xoá các xử lý dòng hiện có', 'Lý do dựng lại', { btn: 'Dựng lại' }))) return; await agentBuild(d.id); };
async function saveLines(sid, st) {
  const old = await db.collection('stlines').where('sid', '==', sid).get(); for (const dd of old.docs) await db.doc('stlines/' + dd.id).delete();
  const put = async (kind, rows) => { for (let n = 0; n * 100 < rows.length; n++) await db.doc('stlines/' + sid + '-' + kind + '-' + n).set({ sid, kind, n, rows: rows.slice(n * 100, n * 100 + 100).map((r) => JSON.stringify(r)) }); };
  await put('f', st.flights); await put('h', st.hotels);
  const putFull = async (kind, rows) => { for (let n = 0; n * 50 < rows.length; n++) await db.doc('stlines/' + sid + '-' + kind + '-' + n).set({ sid, kind, n, rows: rows.slice(n * 50, n * 50 + 50).map((r) => JSON.stringify(r)) }); };
  if (st.fullF) await putFull('F', st.fullF); if (st.fullH) await putFull('H', st.fullH);
}
A['st-rebuild'] = async (d) => { const s = stOf(d.id); if (Object.keys(s.rowNotes || {}).length && !(await ask('Tải lại raw sẽ xoá các xử lý dòng hiện có', 'Lý do tải lại', { btn: 'Tải lại' }))) return; delete S.lines[d.id]; const ids = await db.collection('stlines').where('sid', '==', d.id).get(); for (const x of ids.docs) await db.doc('stlines/' + x.id).delete(); await save('statements/' + d.id, { totals: null, rowNotes: {}, acks: {}, reviews: {} }, true); S.lines[d.id] = { flights: [], hotels: [] }; render(); };
const setRow = async (sid, row, val) => { const s = stOf(sid); const rn = Object.assign({}, s.rowNotes || {}); if (val) rn[row] = val; else delete rn[row]; const X = stState(Object.assign({}, s, { rowNotes: rn })); await save('statements/' + sid, { rowNotes: rn, totals: X.T || s.totals }, true); };
A['row-ex'] = async (d) => { const n = await ask('Loại dòng ' + d.row + ' khỏi bảng kê', 'Lý do loại', { btn: 'Loại dòng' }); if (!n) return; await setRow(d.id, d.row, { act: 'exclude', note: n, by: S.me.id, role: S.acting, at: nowISO() }); logEv(stOf(d.id).wf, 'loại dòng ' + d.row, n, d.id); };
A['row-keep'] = async (d) => { const n = await ask('Giữ dòng ' + d.row, 'Lý do giữ', { btn: 'Giữ dòng' }); if (!n) return; await setRow(d.id, d.row, { act: 'keep', note: n, by: S.me.id, role: S.acting, at: nowISO() }); };
A['row-undo'] = (d) => setRow(d.id, d.row, null);
A.ack = async (d) => { const s = stOf(d.id); const acks = Object.assign({}, s.acks || {}); acks[d.c] = { by: S.me.id, at: nowISO() }; await save('statements/' + d.id, { acks }, true); };
A.review = async (d) => {
  const s = stOf(d.id); const X = stState(s); if (X.empty) return; const wf = X.wf; const m = agentOf(wf, d.r) || MODELS[1];
  S.busy['rv' + d.id] = 1; render();
  try {
    const F = C.FI, H = C.HI;
    const brief = (id) => { const isF = id[0] === 'f'; const r = (isF ? X.L.flights : X.L.hotels)[+id.slice(1)] || []; const I = isF ? F : H; return id + ': ' + [r[I['Ngày giao dịch']], r[I['Họ và tên Khách']], r[I['Chức danh hành khách']], isF ? r[I['Tên dịch vụ (Hành trình)']] : r[I['Tên khách sạn']], vnd(C.num(r[I['Tổng thành tiền']])) + 'đ', r[I['Ghi chú']]].filter(Boolean).join(' | '); };
    const ck = X.checks.map((c) => c.label + ' (' + c.rows.length + ' dòng): ' + c.rows.slice(0, 8).map((r) => r.id ? brief(r.id) + ' → ' + r.why : r.why).join(' ; ')).join('\n');
    const top = X.L.flights.map((r, i) => ['f' + i, C.num(r[F['Tổng thành tiền']])]).concat(X.L.hotels.map((r, i) => ['h' + i, C.num(r[H['Tổng thành tiền']])])).sort((a, b) => b[1] - a[1]).slice(0, 15).map((x) => brief(x[0])).join('\n');
    const notesT = Object.entries(X.rn).slice(0, 30).map(([k, v]) => k + ': ' + v.act + ' (' + v.note + ')').join('\n');
    const focus = ({ ketoan: 'độ chính xác dòng và số tiền trước khi nộp', cao: 'kiểm soát kế toán: VAT, hoá đơn, trùng lặp, dòng bị loại có lý do hợp lệ', hod: 'đối chiếu điều khoản hợp đồng và quan hệ khách hàng: định mức, hạng vé, ghép phòng, hạn mức', ceo: 'tóm tắt rủi ro tổng thể để CEO quyết định' })[d.r] || 'rà soát theo đúng phần việc của vai trò ' + RNAME[d.r] + ' trong bước duyệt';
    /* mỗi vai trò một góc nhìn + dữ liệu riêng; biết các bước trước đã nêu gì để không lặp */
    const LENS = {
      ketoan: { f: 'độ chính xác dữ liệu trước khi nộp: dòng thiếu hoặc thừa so với raw và kỳ, trạng thái vé/phòng, số tiền, trùng lặp', d: ['checks', 'top'] },
      cao: { f: 'kiểm soát kế toán: VAT và tổng tiền khớp nhau, chứng từ và hoá đơn, dòng bị loại có lý do hợp lệ, rủi ro ghi nhận doanh thu và công nợ. KHÔNG bàn định mức hợp đồng hay quan hệ khách hàng', d: ['checks', 'excluded'] },
      hod: { f: 'góc khách hàng và hợp đồng: định mức phòng theo chức danh, hạng vé, chiết khấu và phí đúng điều khoản, phòng ban chi bất thường, điểm dễ khiến khách phản hồi lệch hoặc không hài lòng. KHÔNG kiểm lại VAT, trùng lặp hay lỗi dữ liệu kỹ thuật', d: ['dept', 'title', 'top'] },
      ceo: { f: 'bức tranh tổng thể để quyết định: tổng tiền so với kỳ trước, rủi ro còn mở sau các bước duyệt trước, điều thật sự cần CEO quyết. KHÔNG liệt kê lại từng dòng', d: ['prev', 'dept'] }
    };
    const stp = findStep(wf, (x, g) => x.approval && x.role === d.r && g.num === 3) || {};
    const stpName = stp.name || stp.t || stp.title || ''; const stpDesc = stp.desc || stp.d || '';
    const lens = Object.assign({}, LENS[d.r] || { f: 'phần việc riêng của vai trò ' + RNAME[d.r] + (stpName ? ' ở bước "' + stpName + '"' : ''), d: ['dept', 'top'] });
    if (!LENS[d.r] && stpDesc) lens.f += ': ' + stpDesc;
    const has = (k) => lens.d.includes(k);
    const kept = X.L.flights.map((r, i) => ['f' + i, r]).concat(X.L.hotels.map((r, i) => ['h' + i, r])).filter(([id]) => !(X.ex || {})[id]);
    const grp = (col, only) => { const g = {}; kept.forEach(([id, r]) => { if (only && id[0] !== only) return; const I = id[0] === 'f' ? F : H; const j = I[col]; if (j == null) return; const k = String(r[j] == null || r[j] === '' ? '(trống)' : r[j]); const o = g[k] || (g[k] = { n: 0, t: 0 }); o.n++; o.t += C.num(r[I['Tổng thành tiền']]); }); const e = Object.entries(g).sort((a, b) => b[1].t - a[1].t).slice(0, 12); return e.length ? e.map(([k, o]) => k + ': ' + o.n + ' dòng, ' + vnd(o.t) + 'đ').join('; ') : 'không có dữ liệu cột này'; };
    const extra = [];
    if (has('excluded')) { const exr = Object.entries(X.rn || {}).filter(([, v]) => v.act === 'exclude'); const auto = ((s.notes || {}).excluded || []); extra.push('Dòng bị loại khi dựng: ' + (auto.map((e) => e.reason + ' (' + e.n + ' dòng, ' + vnd(e.amount || 0) + 'đ)').join('; ') || 'không có') + '\nDòng người loại: ' + (exr.map(([k, v]) => brief(k) + ' → ' + v.note).slice(0, 20).join(' ; ') || 'không có')); }
    if (has('dept')) extra.push('Chi theo phòng ban: ' + grp('Phòng ban'));
    if (has('title')) extra.push('Khách sạn theo chức danh: ' + grp('Chức danh hành khách', 'h') + '\nVé theo hạng ghế: ' + grp('Hạng ghế chuyến đi', 'f'));
    if (has('prev')) { const pv = S.sts.filter((x) => x.contract === s.contract && x.id !== s.id && x.totals && x.status !== 'superseded' && String(x.to) < String(s.from)).sort((a, b) => String(b.to).localeCompare(String(a.to)))[0]; extra.push(pv ? 'Kỳ trước ' + dshow(pv.from) + '–' + dshow(pv.to) + ' (' + (ST_NAME[pv.status] || pv.status) + '): tổng ' + JSON.stringify(pv.totals) : 'Chưa có kỳ trước để so.'); }
    const ckN = has('checks') ? ck : 'Chỉ số lượng (Kế toán, CAO đã xử lý chi tiết): ' + (X.checks.map((c) => c.label + ': ' + c.rows.length + ' dòng').join('; ') || 'không có');
    const topN = (has('top') ? top : '(không gửi: ngoài trọng tâm của bạn)') + (extra.length ? '\n' + extra.join('\n') : '');
    const others = Object.entries(s.reviews || {}).filter(([r]) => r !== d.r);
    const priorTxt = others.map(([r, x]) => (RNAME[r] || r) + ': ' + (x.summary || '') + '\n' + (x.findings || []).map((f) => '- ' + f.title + (f.rowIds && f.rowIds.length ? ' [' + f.rowIds.join(',') + ']' : '') + (f.decision ? ' → người ' + (f.decision.v === 'agree' ? 'đã đồng ý' : 'không đồng ý: ' + f.decision.note) : '')).join('\n')).join('\n');
    const dedupTxt = '\n\nGÓC NHÌN RIÊNG: bạn chỉ rà theo trọng tâm của vai trò ' + RNAME[d.r] + ' nêu ở trên, bỏ qua phần thuộc vai trò khác.' + (priorTxt ? '\nCác agent ở bước khác đã nêu (KHÔNG lặp lại cùng vấn đề hay cùng dòng; chỉ nhắc lại khi bạn có góc nhìn khác hẳn theo trọng tâm của mình và nói rõ khác ở đâu):\n' + priorTxt : '') + '\nKhông có gì mới theo góc của bạn thì để findings rỗng và nói rõ trong summary.';
    const tailor = (p) => { let q = p; if (top && topN !== top) q = q.split(top).join(topN); if (ck && ckN !== ck) q = q.split(ck).join(ckN); return q + dedupTxt; };
    const seenIds = new Set(others.flatMap(([, x]) => (x.findings || []).flatMap((f) => f.rowIds || []))); const seenT = new Set(others.flatMap(([, x]) => (x.findings || []).map((f) => C.norm(f.title || '')))); let nDup = 0;
    const dedup = (arr) => arr.filter((f) => { const ids = (f.rowIds || []).filter((x) => /^[fh]\d+$/.test(x)); const dup = seenT.has(C.norm(String(f.title || ''))) || (ids.length > 0 && ids.every((x) => seenIds.has(x))); if (dup) nDup++; return !dup; });
    const AG = roleAgent(wf, d.r); const SK = skillBlockStep(AG, d.r === 'ketoan' ? ['build', 'review', 'general'] : ['review', 'general'], stepSkills(wf, d.r === 'ketoan' ? (x) => x.kind === 'build' : (x, g) => x.approval && x.role === d.r && g.num === 3), [s.customerName, s.customerCode].filter(Boolean).join(' '));
    const prompt = SK.text + 'Bạn là ' + (AG ? AG.name : ((ROLES.find((r) => r.id === d.r) || {}).agent)) + ', agent hỗ trợ vai trò ' + RNAME[d.r] + ' rà bảng kê dịch vụ gửi khách. Trọng tâm: ' + lens.f + '.\nKhách: ' + s.customerName + '. Kỳ ' + dshow(s.from) + '–' + dshow(s.to) + '.\nTham số hợp đồng: ' + JSON.stringify(X.p) + '\nTổng: ' + JSON.stringify(X.T) + '\nĐã tự xử lý khi dựng: ' + JSON.stringify(s.notes || {}) + '\nKết quả máy kiểm:\n' + (ck || 'không có') + '\n15 dòng giá trị lớn nhất:\n' + top + '\nXử lý dòng của người:\n' + (notesT || 'chưa có') + '\nNguyên tắc mềm của công ty: ' + ((wf.rules || {}).soft || []).join('; ')
      + '\n\nViết bằng tiếng Việt. Chỉ dựa trên dữ liệu trên, không bịa. Tối đa 5 phát hiện, xếp theo mức quan trọng. Dùng đúng mã dòng (f12, h3) đã cho. action "exclude" chỉ khi chắc dòng không được tính cho khách.\nVIẾT NGẮN, DỄ HIỂU như nhắn cho đồng nghiệp kế toán: câu đơn, không thuật ngữ kỹ thuật, không nhắc tên cột gốc, mã máy kiểm hay JSON, không lặp lại điều máy kiểm đã báo. Không chắc thì bỏ, đừng viết dè dắt. summary: 1 câu, tối đa 20 chữ. title: tối đa 10 chữ, nêu vấn đề. detail: 1 câu, tối đa 25 chữ, nêu số tiền hoặc số dòng và việc cần làm.\nTrả đúng một JSON: {"summary":"1 câu ngắn","findings":[{"severity":"high|medium|low","title":"tối đa 10 chữ","detail":"1 câu ngắn, có số trước → sau nếu có","rowIds":["f12"],"action":"exclude|review|none"}]}';
    const j = parseJSON(await ai(wf, m, tailor(prompt))); j.findings = dedup(j.findings || []);
    const reviews = Object.assign({}, s.reviews || {}); reviews[d.r] = { at: nowISO(), model: m.name, agentId: AG ? AG.id : null, agentName: AG ? AG.name : '', skills: SK.used, summary: String(j.summary || '') + (nDup ? ' (Đã bỏ ' + nDup + ' điểm trùng với bước khác.)' : ''), focus: lens.f, findings: (j.findings || []).slice(0, 5).map((f) => ({ severity: f.severity, title: String(f.title || ''), detail: String(f.detail || ''), rowIds: (f.rowIds || []).filter((x) => /^[fh]\d+$/.test(x)), action: f.action })) };
    await save('statements/' + d.id, { reviews }, true); logEv(s.wf, 'agent rà bảng kê (' + RNAME[d.r] + ')', (j.findings || []).length + ' phát hiện', d.id);
  } catch (e) { toast(e.message); } finally { S.busy['rv' + d.id] = 0; render(); }
};
A.dec = async (d) => {
  const s = stOf(d.id); const reviews = JSON.parse(JSON.stringify(s.reviews || {})); const f = reviews[d.r].findings[+d.i];
  let note = ''; if (d.v === 'disagree') { note = await ask('Không đồng ý với agent', 'Lý do (thành ví dụ huấn luyện agent)', { btn: 'Lưu' }); if (!note) return; }
  f.decision = { v: d.v, note, by: S.me.id, at: nowISO() };
  const up = { reviews };
  if (d.v === 'agree' && f.action === 'exclude' && f.rowIds && f.rowIds.length) { const rn = Object.assign({}, s.rowNotes || {}); f.rowIds.forEach((id) => { rn[id] = { act: 'exclude', note: 'Theo đề xuất agent: ' + f.title, by: S.me.id, role: S.acting, at: nowISO() }; }); up.rowNotes = rn; const X = stState(Object.assign({}, s, { rowNotes: rn })); if (X.T) up.totals = X.T; }
  const agid = reviews[d.r].agentId; const ag = agid && S.agents.find((g) => g.id === agid); if (ag) { const st = Object.assign({ agree: 0, disagree: 0 }, ag.stats || {}); st[d.v === 'agree' ? 'agree' : 'disagree'] += 1; save('agents/' + agid, { stats: st }, true).catch(() => {}); }
  await save('statements/' + d.id, up, true); logEv(s.wf, (d.v === 'agree' ? 'đồng ý' : 'không đồng ý') + ' với agent', f.title + (note ? ' · ' + note : ''), d.id);
};
A['st-submit'] = async (d) => { const s = stOf(d.id); const X = stState(s); const ch = chainOf(wfOf(s.wf), Object.assign({}, s, { totals: X.T, openErr: X.openErr })); const first = ch[0]; await save('statements/' + d.id, { status: first ? 'review' : 'approved', at: first ? first.role : null, totals: X.T, returnNote: '', approvals: (s.approvals || []).concat([{ role: 'ketoan', uid: S.me.id, act: 'nộp', at: nowISO() }]) }, true); logEv(s.wf, 'nộp bảng kê', stLabel(s) + ' · ' + vnd(X.T.total) + ' đ', d.id); toast(first ? 'Đã nộp cho ' + RNAME[first.role] : 'Đã nộp, không có bước duyệt nào'); };
A['st-approve'] = async (d) => {
  const s = stOf(d.id); const wf = wfOf(s.wf); const r = d.r;
  const rv = (s.reviews || {})[r]; const dis = rv && (rv.findings || []).some((f) => f.decision && f.decision.v === 'disagree');
  const note = await ask('Duyệt bảng kê ' + stLabel(s), dis ? 'Ghi chú (bạn có ý khác agent)' : 'Ghi chú (không bắt buộc)', { btn: 'Duyệt', optional: true }); if (note == null) return;
  const ch = chainOf(wf, s); const i = ch.findIndex((x) => x.role === r); const nx = i >= 0 ? ch[i + 1] : ch.find((x) => x.role !== r && !(s.approvals || []).some((a) => a.role === x.role && a.act === 'duyệt'));
  await save('statements/' + d.id, { status: nx ? 'review' : 'approved', at: nx ? nx.role : null, approvals: (s.approvals || []).concat([{ role: r, uid: S.me.id, act: 'duyệt', note, at: nowISO() }]) }, true);
  logEv(s.wf, 'duyệt bảng kê (' + RNAME[r] + ')', stLabel(s), d.id); toast('Đã duyệt');
};
A['st-return'] = async (d) => { const s = stOf(d.id); const n = await ask('Trả bảng kê về Kế toán', 'Lý do trả về', { btn: 'Trả về' }); if (!n) return; await save('statements/' + d.id, { status: 'returned', returnNote: n, approvals: (s.approvals || []).concat([{ role: d.r, uid: S.me.id, act: 'trả về', note: n, at: nowISO() }]) }, true); logEv(s.wf, 'trả về bảng kê', n, d.id); };
const fileName = (s) => (s.code || 'KH') + '_' + periodName(s).replace(/[ .]/g, '_') + (s.version > 1 ? '_v' + s.version : '') + '.xlsx';
const XLSX_MIME = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
/* file bảng kê gửi khách: theo mẫu agent dựng (file mẫu của khách nếu có) */
async function buildFile(s) {
  const X = stState(s); if (X.empty) throw new Error('Chưa có dòng');
  if (s.plan) {
    const L = X.L; if (!L.fullF || (!L.fullF.length && !L.fullH.length)) throw new Error('Chưa tải đủ dòng gốc, thử lại sau giây lát');
    const data = { flight: L.fullF.filter((o2, i) => !X.ex['f' + i]), hotel: L.fullH.filter((o2, i) => !X.ex['h' + i]) };
    let out; const tp = s.plan.template || {};
    if (tp.file) { if (!tp.fileRef) throw new Error('Không tìm thấy file mẫu ' + tp.file + ', cho agent dựng lại'); const r = await Tmpl.fill(await loadExcelJS(), await tmplBuf(tp.fileRef), tp, data, infoOf(s, X.ct)); if (r.errors.length) toast('Mẫu có lỗi: ' + r.errors[0]); out = r.buf; }
    else { const book = C.renderBook(XLSX, tp, data, infoOf(s, X.ct)); if (book.errors.length) toast('Mẫu có lỗi: ' + book.errors[0]); out = XLSX.write(book.wb, { bookType: 'xlsx', type: 'array' }); }
    return { blob: new Blob([out], { type: XLSX_MIME }), name: fileName(s) };
  }
  const o = S.org || {}; const P = (X.ct.params || {});
  const buf = C.exportBook(XLSX, X.L, { vat: X.p.vat || 8, excluded: X.ex, seller: o, buyer: { name: (P.ten || {}).v || s.customerName, mst: (P.mst || {}).v || '', addr: (P.diachi || {}).v || '' }, from: dshow(s.from), to: dshow(s.to), code: s.code === 'VIETCOMBANK' ? 'VCB' : s.code });
  return { blob: new Blob([buf], { type: XLSX_MIME }), name: fileName(s) };
}
A.export = async (d) => {
  const s = stOf(d.id); let f; try { f = await buildFile(s); } catch (e) { return toast(e.message); }
  if (!downloads) return toast('Trang này chưa được phép tải file');
  try { await downloads.save({ filename: f.name, data: f.blob }); logEv(s.wf, 'xuất file bảng kê', f.name, d.id); } catch (e) { toast('Chưa tải được file: ' + ((e && e.code) || 'bị từ chối')); }
};
/* email nháp .eml: mở bằng Outlook là thư nháp có sẵn người nhận, CC, nội dung và file đính kèm */
const b64u = (str) => { const b = new TextEncoder().encode(str); let s2 = ''; for (let i = 0; i < b.length; i++) s2 += String.fromCharCode(b[i]); return btoa(s2); };
const b64buf = async (blob) => { const b = new Uint8Array(await blob.arrayBuffer()); let s2 = ''; for (let i = 0; i < b.length; i += 0x8000) s2 += String.fromCharCode.apply(null, b.subarray(i, i + 0x8000)); return btoa(s2); };
const wrap76 = (t) => t.replace(/(.{76})/g, '$1\r\n');
async function makeEml(to, cc, subj, body, file, html) {
  const lg = html ? await mailLogoB64() : null; if (lg) html = html.split('src="' + MAIL_LOGO + '"').join('src="cid:xperise-logo"');
  const bd = 'xp' + rid() + rid(); const enc = (t) => '=?UTF-8?B?' + b64u(t) + '?=';
  return ['To: ' + to.join(', '), cc.length ? 'Cc: ' + cc.join(', ') : '', 'Subject: ' + enc(subj), 'X-Unsent: 1', 'MIME-Version: 1.0', 'Content-Type: multipart/mixed; boundary="' + bd + '"', '',
    ...(html ? (() => { const ab = 'alt' + rid() + rid(); return ['--' + bd, 'Content-Type: multipart/alternative; boundary="' + ab + '"', '', '--' + ab, 'Content-Type: text/plain; charset=UTF-8', 'Content-Transfer-Encoding: base64', '', wrap76(b64u(body)), ...(lg ? (() => { const rb = 'rel' + rid() + rid(); return ['--' + ab, 'Content-Type: multipart/related; boundary="' + rb + '"', '', '--' + rb, 'Content-Type: text/html; charset=UTF-8', 'Content-Transfer-Encoding: base64', '', wrap76(b64u(html)), '--' + rb, 'Content-Type: image/png; name="xperise-logo.png"', 'Content-Transfer-Encoding: base64', 'Content-ID: <xperise-logo>', 'Content-Disposition: inline; filename="xperise-logo.png"', '', wrap76(lg), '--' + rb + '--']; })() : ['--' + ab, 'Content-Type: text/html; charset=UTF-8', 'Content-Transfer-Encoding: base64', '', wrap76(b64u(html))]), '--' + ab + '--']; })() : ['--' + bd, 'Content-Type: text/plain; charset=UTF-8', 'Content-Transfer-Encoding: base64', '', wrap76(b64u(body))]),
    '--' + bd, 'Content-Type: ' + XLSX_MIME + '; name="' + enc(file.name) + '"', 'Content-Disposition: attachment; filename="' + enc(file.name) + '"', 'Content-Transfer-Encoding: base64', '', wrap76(await b64buf(file.blob)),
    '--' + bd + '--', ''].filter((x, i) => !(i === 1 && !x)).join('\r\n');
}
A['ct-cadd'] = async (d) => {
  const key = 'cadd-' + d.k + '-' + d.id; const raw = String(($('#' + key) || {}).value || S.draft[key] || ''); const list = raw.split(/[\s,;]+/).map((x) => x.trim().toLowerCase()).filter(Boolean);
  if (!list.length) return toast('Nhập email');
  const bad = list.filter((e) => !EMAIL_RE.test(e)); if (bad.length) return toast('Email chưa hợp lệ: ' + bad.join(', '));
  await setContacts(d.id, (c) => { list.forEach((e) => { if (!c.to.includes(e) && !c.cc.includes(e)) c[d.k].push(e); }); }, 'thêm ' + (d.k === 'to' ? 'người nhận ' : 'CC ') + list.join(', '));
  delete S.draft[key]; render();
};
A['ct-crm'] = async (d) => { const c0 = ctContacts(ctOf(d.id)); const e = c0[d.k][+d.i]; await setContacts(d.id, (c) => { c[d.k].splice(+d.i, 1); }, 'bỏ ' + (d.k === 'to' ? 'người nhận ' : 'CC ') + e); };
A.email = (d) => {
  const s = stOf(d.id); const X = stState(s); const p = X.p; const sentDay = today(); const due = C.addWorkdays(sentDay, p.phanhoi || 10);
  const subj = mailSubj(s); const subj0 = 'Bảng kê dịch vụ ' + (s.customerName || '') + ' ' + periodName(s) + ' (' + dshow(s.from) + '–' + dshow(s.to) + ')';
  const body = mailPlain(s); const html = mailHtml(s); const body0 = 'Kính gửi Quý khách,\n\n' + (S.org && S.org.name ? S.org.name : 'Chúng tôi') + ' gửi bảng kê dịch vụ từ ngày ' + dshow(s.from) + ' đến ngày ' + dshow(s.to) + ' theo hợp đồng ' + (s.contractNo || '') + ':\n- Vé máy bay: ' + (X.T ? X.T.flightN : 0) + ' dòng, ' + vnd(X.T && X.T.flight) + ' đ\n- Khách sạn: ' + (X.T ? X.T.hotelN : 0) + ' dòng, ' + vnd(X.T && X.T.hotel) + ' đ\n- Tổng cộng (gồm VAT): ' + vnd(X.T && X.T.total) + ' đ\n\nĐề nghị Quý khách điền cột "Tình trạng sử dụng" và phản hồi trước ngày ' + C.dstr(due) + ' (' + (p.phanhoi || 10) + ' ngày làm việc). Quá thời hạn trên, bảng kê được hiểu là đã được chấp nhận theo hợp đồng.\n\nTrân trọng.';
  const cts = ctContacts(X.ct);
  modal('<h2>Email gửi khách</h2>' + (cts.to.length ? '' : '<div class="alert warn small">Hợp đồng của khách chưa có email nhận. Nhập ở đây cho lần này, hoặc thêm vào hợp đồng (Dataroom) để lần sau tự điền.</div>')
    + '<label class="f">Gửi tới<input type="text" id="em-to" value="' + esc(cts.to.join(', ')) + '"></label><label class="f">CC<input type="text" id="em-cc" value="' + esc(cts.cc.join(', ')) + '"></label>' + (X.ct ? '<label class="chk"><input type="checkbox" id="em-save" checked><span>Lưu email mới vào hợp đồng (Dataroom) để lần sau tự điền</span></label>' : '')
    + '<label class="f">Tiêu đề<input type="text" id="em-subj" value="' + esc(subj) + '"></label><label class="f">Nội dung<span class="small muted">Theo mẫu thư gửi bảng kê của Tuân thủ (tplBangKe)</span><iframe title="Xem trước email" style="width:100%;height:440px;border:1px solid var(--color-border-secondary);border-radius:8px;background:#f5f5f5" srcdoc="' + esc(html) + '"></iframe></label><textarea id="em-body" hidden>' + esc(body) + '</textarea>'
    + '<div class="row small muted">' + ic('file', 's') + '<span>Đính kèm: <b>' + esc(fileName(s)) + '</b> (file bảng kê theo mẫu của khách)</span></div>'
    + '<span class="small muted">"Tải email kèm file" tạo thư nháp .eml: mở bằng Outlook là thư sẵn người nhận, CC, nội dung và file đính kèm, bấm Gửi. Bản chạy thử không tự gửi email.</span>'
    + '<div class="row"><button class="btn" data-m="close">Đóng</button><button class="btn" data-m="copy">Chép nội dung</button><button class="btn" data-m="mailto">Mở ứng dụng mail</button><button class="btn pri sp" data-m="eml">Tải email kèm file</button></div>',
    async (a, m) => {
      const list = (id) => String(m.querySelector(id).value || '').split(/[\s,;]+/).map((x) => x.trim()).filter(Boolean);
      const to = list('#em-to'), cc = list('#em-cc'), sj = m.querySelector('#em-subj').value, bd = m.querySelector('#em-body').value;
      const bad = to.concat(cc).filter((e) => !EMAIL_RE.test(e)); if ((a === 'eml' || a === 'mailto') && bad.length) return toast('Email chưa hợp lệ: ' + bad.join(', '));
      if ((a === 'eml' || a === 'mailto') && !to.length) return toast('Nhập email người nhận');
      S.draft.sendto = to.join(', ');
      if ((a === 'eml' || a === 'mailto') && X.ct && (m.querySelector('#em-save') || {}).checked) await saveMailContacts(X.ct, to, cc);
      if (a === 'copy') { try { await navigator.clipboard.writeText(sj + '\n\n' + bd); toast('Đã chép'); } catch (e) { toast('Không chép được, hãy bôi đen và chép tay'); } }
      if (a === 'mailto') { let f = null; try { f = await buildFile(s); if (downloads) await downloads.save({ filename: f.name, data: f.blob }); } catch (e) { toast(e.message); } window.open('mailto:' + to.map(encodeURIComponent).join(',') + '?' + (cc.length ? 'cc=' + cc.map(encodeURIComponent).join(',') + '&' : '') + 'subject=' + encodeURIComponent(sj) + '&body=' + encodeURIComponent(bd + (f ? '\n\n(Đính kèm: ' + f.name + ')' : '')), '_blank'); toast('Đã tải file bảng kê, đính kèm vào thư vừa mở'); }
      if (a === 'eml') { try { const f = await buildFile(s); const eml = await makeEml(to, cc, sj, bd, f, html); if (!downloads) return toast('Trang này chưa được phép tải file'); await downloads.save({ filename: f.name.replace(/\.xlsx$/i, '') + '.eml', data: new Blob([eml], { type: 'message/rfc822' }) }); logEv(s.wf, 'soạn email gửi khách', stLabel(s) + ' tới ' + to.join(', ') + (cc.length ? ' · CC ' + cc.join(', ') : ''), s.id); toast('Đã tải email kèm file. Mở file .eml bằng Outlook rồi bấm Gửi'); } catch (e) { toast('Chưa tạo được email: ' + e.message); } }
    });
};
A['mark-sent'] = async (d) => { const s = stOf(d.id); const X = stState(s); const to = String(S.draft.sendto || '').trim(); const due = C.addWorkdays(today(), X.p.phanhoi || 10); await save('statements/' + d.id, { status: 'sent', sendTo: to, sent: { at: nowISO(), by: S.me.id, to }, due: isoDay(due), approvals: (s.approvals || []).concat([{ role: 'ketoan', uid: S.me.id, act: 'gửi khách', at: nowISO() }]) }, true); logEv(s.wf, 'gửi khách bảng kê', stLabel(s) + (to ? ' tới ' + to : ''), d.id); };
A.resp = async (d) => { const s = stOf(d.id); let note = ''; if (d.v === 'disputed') { note = await ask('Khách báo lệch', 'Nội dung khách phản hồi', { btn: 'Lưu' }); if (!note) return; } await save('statements/' + d.id, { status: d.v, response: { kind: d.v, note, by: S.me.id, at: nowISO() } }, true); logEv(s.wf, 'ghi phản hồi khách', (ST_NAME[d.v] || d.v) + (note ? ': ' + note : ''), d.id); };
A.adjust = async (d) => {
  const s = stOf(d.id); const L = await loadLines(d.id); if (!L || L.error) return toast('Chưa tải được dòng của bản cũ');
  const ref2 = db.collection('statements').doc(rid()); const copy = JSON.parse(JSON.stringify(s)); delete copy.id;
  Object.assign(copy, { version: (s.version || 1) + 1, parent: s.id, status: 'draft', approvals: [], reviews: {}, acks: {}, sent: null, due: null, response: null, returnNote: '', createdAt: nowISO(), createdBy: S.me.id });
  await ref2.set(copy); await saveLines(ref2.id, L); await save('statements/' + d.id, { status: 'superseded', child: ref2.id }, true);
  S.lines[ref2.id] = { flights: L.flights, hotels: L.hotels };
  logEv(s.wf, 'mở lượt điều chỉnh', stLabel(s) + ' → bản ' + copy.version, ref2.id); location.hash = '#st-' + ref2.id;
};


/* ================= agents & skills (tài sản công ty) ================= */
const SK_KIND = { extract: 'Đọc tài liệu', config: 'Cấu hình', build: 'Lập bảng kê', review: 'Rà soát', send: 'Gửi & duyệt', coord: 'Điều phối', general: 'Chung' };
const REF_GROUP = { '': 'Luôn dùng', 'khach-hang': 'Hồ sơ từng khách', 'mau-bang-ke': 'Mẫu bảng kê từng khách' };
const canAsset = (doc) => S.owner || S.wfs.some(isAdmin) || !!(doc && S.me && doc.owner === S.me.id);
const curV = (sk) => (sk.versions || []).find((v) => v.v === sk.current) || (sk.versions || []).slice(-1)[0] || { v: 0, instructions: '', examples: [], ref: '' };
/* tài liệu kèm skill: lưu đầy đủ ở phiên bản đổi tài liệu, các phiên bản sau trỏ về bằng refsFrom để không phình dữ liệu */
/* phiên bản thêm từ ngoài trang nằm ở vmore (map) để không phải ghi lại cả mảng versions */
function normSkill(k) { const more = Object.values(k.vmore || {}).filter((x) => x && x.v); if (!more.length) return k; const have = new Set((k.versions || []).map((x) => x.v)); return Object.assign({}, k, { versions: (k.versions || []).concat(more.filter((x) => !have.has(x.v))).sort((a, b) => a.v - b.v) }); }
const refsOf = (sk, v) => { if (!v) return []; if (v.refsDropped && !v.refs) { const keep = (sk.versions || []).filter((x) => x.refs && !x.refsDropped).sort((a, b) => b.v - a.v)[0]; return keep ? keep.refs : []; } let base = v.refs; if (!base) { const src = v.refsFrom ? (sk.versions || []).find((x) => x.v === v.refsFrom) : null; base = (src && src !== v) ? refsOf(sk, src) : []; } if (!v.refsPatch || v.refs) return base; const out = base.slice(); (v.refsPatch || []).forEach((r) => { const i = out.findIndex((x) => x.path === r.path); if (r.remove) { if (i >= 0) out.splice(i, 1); } else if (i >= 0) out[i] = r; else out.push(r); }); return out; };
const keyTxt = (x) => ' ' + C.norm(x || '').toUpperCase().replace(/[^A-Z0-9]+/g, ' ').trim() + ' ';
const refHit = (r, ctx) => { const t = keyTxt(ctx); return t.trim() !== '' && (r.match || []).some((m) => { const k = keyTxt(m); return k.trim() !== '' && t.includes(k); }); };
/* chọn tài liệu theo khách: tài liệu không thuộc nhóm luôn dùng; mỗi nhóm (hồ sơ khách, mẫu bảng kê) lấy tệp khớp tên khách, không khớp thì lấy tệp mặc định của nhóm */
function refsFor(refs, ctx) {
  const out = (refs || []).filter((r) => !r.group);
  [...new Set((refs || []).filter((r) => r.group).map((r) => r.group))].forEach((g) => { const inG = refs.filter((r) => r.group === g); const m = inG.filter((r) => !r.fallback && refHit(r, ctx)); out.push(...(m.length ? m : inG.filter((r) => r.fallback))); });
  return out;
}
function skText(k, v, refs, ctx) {
  const rs = refsFor(refs, ctx); let budget = 48000;
  const parts = rs.map((r) => { if (r.kind === 'xlsx') return '#### ' + r.path + '\nFile mẫu Excel gốc của khách (giữ nguyên định dạng). Dùng công cụ xem_mau để xem cấu trúc; kế hoạch dựng đổ dữ liệu vào chính file này (template.file = "' + r.path + '").'; const c = String(r.content || '').slice(0, Math.max(0, budget)); budget -= c.length; return c ? '#### ' + r.path + '\n' + c : ''; }).filter(Boolean);
  return { rs, text: '### Skill "' + k.name + '" (phiên bản ' + v.v + ')\n' + v.instructions + ((v.examples || []).length ? '\nVí dụ đã được người duyệt:\n' + v.examples.map((e) => '- ' + e).join('\n') : '') + (v.ref ? '\nTài liệu tham chiếu:\n' + String(v.ref).slice(0, 6000) : '') + (parts.length ? '\nTài liệu kèm skill' + (ctx ? ' (đã chọn cho khách "' + ctx + '")' : '') + ':\n' + parts.join('\n\n') : '') };
}
/* giữ dữ liệu skill gọn: bản hiện hành giữ đủ tài liệu kèm, bản cũ chỉ giữ hướng dẫn và ví dụ */
function skillDoc(k, versions, cur, extra) {
  const tmp = Object.assign({}, k, { versions }); const curRefs = refsOf(tmp, versions.find((v) => v.v === cur));
  const vs = versions.map((v) => { const o = Object.assign({}, v); delete o.refsFrom; delete o.refsPatch; if (v.v === cur) { o.refs = curRefs; delete o.refsDropped; } else if (o.refs || v.refsPatch || v.refsFrom || v.refsDropped) { delete o.refs; o.refsDropped = true; } return o; });
  const doc = Object.assign({}, k, extra || {}, { versions: vs, current: cur }); delete doc.id; delete doc.vmore; return doc;
}
const skUsed = (k, ctx) => { const v = curV(k); const rs = refsFor(refsOf(k, v), ctx); return { id: k.id, name: k.name, v: v.v, refs: rs.filter((r) => r.group).map((r) => r.path) }; };
const agentSelect = (id, val, attr) => '<label class="f">Agent<select id="' + id + '" ' + attr + '><option value="">Agent mặc định của mẫu (không gắn skill)</option>' + S.agents.filter((a) => a.status !== 'archived').map((a) => '<option value="' + esc(a.id) + '"' + (a.id === val ? ' selected' : '') + '>' + esc(a.name) + ' · ' + esc((MODELS.find((m) => m.id === a.model) || MODELS[1]).name) + ' · ' + (a.skills || []).length + ' skill</option>').join('') + '</select></label>';
const agentCard = (a) => a ? '<div class="alert ai small"><b><a href="#agent-' + esc(a.id) + '">' + esc(a.name) + '</a></b> · ' + esc((MODELS.find((m) => m.id === a.model) || MODELS[1]).name) + '<br>Skill: ' + ((a.skills || []).map((id) => S.skills.find((k) => k.id === id)).filter(Boolean).map((k) => esc(k.name) + ' v' + k.current).join(', ') || 'chưa gắn') + '</div>' : '';
function skillBlock(agent, kinds, ctx) {
  if (!agent) return { text: '', used: [] };
  const sks = (agent.skills || []).map((id) => S.skills.find((k) => k.id === id)).filter((k) => k && k.status !== 'archived' && kinds.includes(k.kind || 'general'));
  const used = sks.map((k) => skUsed(k, ctx));
  let t = 'Bạn là agent "' + agent.name + '" của công ty.' + (agent.persona ? ' Vai và cách làm việc: ' + agent.persona : '') + '\n';
  if (sks.length) t += 'Làm theo các skill của công ty dưới đây (ưu tiên hơn hướng dẫn chung nếu mâu thuẫn, trừ định dạng trả lời):\n' + sks.map((k) => { const v = curV(k); return skText(k, v, refsOf(k, v), ctx).text; }).join('\n\n') + '\n\n';
  return { text: t + '---\n', used };
}
const STARTER_SKILLS = [
  { key: 'doc', name: 'Đọc hợp đồng dịch vụ', kind: 'extract', desc: 'Trích tham số hợp đồng cung cấp vé, phòng cho khách doanh nghiệp', ins: 'Đọc cả thân hợp đồng và phụ lục. Định mức phòng và hạng vé thường nằm ở phụ lục chính sách công tác: ghi riêng từng nhóm chức danh và nhóm địa bàn. Kỳ gửi bảng kê, thời hạn phản hồi và thanh toán thường ở điều khoản thanh toán: ghi đúng số ngày và loại ngày (ngày làm việc hay ngày lịch). Số tiền ghi đủ chữ số, kèm việc đã gồm VAT hay chưa. Câu trích phải nguyên văn; trang mờ hoặc mất chữ thì hạ độ tin cậy dưới 0,8.' },
  { key: 'rs', name: 'Rà soát bảng kê', kind: 'review', desc: 'Kiểm số tiền, VAT, hoá đơn, dòng loại trước khi gửi khách', ins: 'Kiểm theo thứ tự: (1) tổng bảng kê so với raw của kỳ, lệch phải giải thích được bằng dòng loại có lý do; (2) dòng khách tự thanh toán (nâng hạng, phí cá nhân) không tính cho công ty; (3) dòng chưa có số hoá đơn; (4) vé hoàn chưa bù trừ hoặc bù trừ hai lần; (5) thuế GTGT 8% tách đúng. Mỗi phát hiện nêu số trước → sau và mức chênh.' },
  { key: 'dm', name: 'Đối chiếu định mức công tác', kind: 'review', desc: 'Định mức phòng theo chức danh, ghép phòng, hạng vé', ins: 'So giá phòng mỗi đêm (gồm VAT) với định mức theo chức danh trong hợp đồng. Từ 2 người cùng chuyến, cùng giới tính, cùng khách sạn, cùng ngày thì phải ghép phòng, trừ lãnh đạo. Hạng ghế ngoài phổ thông chỉ cho lãnh đạo cấp cao. Không tự loại dòng vượt định mức: đề xuất "review" để Head of Demand quyết định vì có thể đã được duyệt ngoại lệ.' },
  { key: 'kh', name: 'Giữ quan hệ khách hàng khi điều chỉnh', kind: 'review', desc: 'Nguyên tắc thương mại khi sửa bảng kê', ins: 'Phí dịch vụ khác hợp đồng thì hỏi Head of Demand trước khi sửa. Chênh lệch có lợi cho khách cũng phải báo để giữ uy tín. Với khách ngân hàng, ưu tiên gửi đúng hạn đợt bảng kê; lỗi nhỏ dưới 0,1% tổng có thể điều chỉnh ở kỳ sau nếu Head of Demand đồng ý.' }
];
const STARTER_AGENTS = [
  { role: 'ketoan', name: 'Agent kế toán', model: 'sonnet', skills: ['doc', 'rs'], persona: 'Hỗ trợ Kế toán đọc hợp đồng và soạn bảng kê; cẩn thận với số tiền, luôn chỉ ra dòng cụ thể.' },
  { role: 'cao', name: 'cao-agent', model: 'sonnet', skills: ['rs'], persona: 'Kiểm soát kế toán trước khi trình Head of Demand; nghiêm về hoá đơn, VAT, trùng lặp.' },
  { role: 'hod', name: 'hod-agent', model: 'sonnet', skills: ['dm', 'kh'], persona: 'Nhìn từ hợp đồng và quan hệ khách hàng; nêu điều Head of Demand cần quyết định.' },
  { role: 'ceo', name: 'ceo-agent', model: 'opus', skills: ['rs', 'kh'], persona: 'Tóm tắt rủi ro tổng thể trong 3 câu để CEO quyết định nhanh.' }
];
A['seed-starter'] = async () => {
  if (!canAsset(null)) return toast('Chỉ người thiết lập tạo được bộ khởi đầu');
  const ids = {};
  const PACK_FOR = { ketoan: ['xpdochopdongtrichdieukhoan', 'xplapbangketheokhach', 'xpxuatbangketheomaukhach'], cao: ['xpdoisoatbangkevoihopdong'], hod: ['xpkiemtracauhinhtheohopdong', 'xpdoisoatbangkevoihopdong'], ceo: [] };
  for (const k of STARTER_SKILLS) { const ex = S.skills.find((x) => x.name === k.name); if (ex) { ids[k.key] = ex.id; continue; } const id = rid(); ids[k.key] = id; await save('skills/' + id, { name: k.name, kind: k.kind, desc: k.desc, status: 'active', owner: S.me.id, current: 1, createdAt: nowISO(), versions: [{ v: 1, instructions: k.ins, examples: [], ref: '', note: 'Bản khởi đầu từ mẫu xperise', at: nowISO(), by: S.me.id }] }); }
  const aIds = {};
  for (const a of STARTER_AGENTS) { const id = rid(); aIds[a.role] = id; await save('agents/' + id, { name: a.name, persona: a.persona, model: a.model, owner: S.me.id, skills: a.skills.map((k) => ids[k]).concat((PACK_FOR[a.role] || []).filter((x) => S.skills.some((y) => y.id === x))), status: 'active', createdAt: nowISO(), stats: { agree: 0, disagree: 0 } }); }
  for (const wf of S.wfs.filter(isAdmin)) { const roles = JSON.parse(JSON.stringify(wf.roles || {})); let ch = false; ROLES.forEach((r) => { roles[r.id] = roles[r.id] || {}; if (aIds[r.id] && !roles[r.id].agentId && roles[r.id].mode !== 'khong') { roles[r.id].agentId = aIds[r.id]; ch = true; } }); if (ch) await save('workflows/' + wf.id, { roles }, true); }
  logEv('', 'tạo bộ agent và skill khởi đầu', '4 skill, 4 agent'); toast('Đã tạo 4 skill, 4 agent và gắn vào các vai trò còn trống');
};
const starterBox = () => (!S.agents.length && canAsset(null)) ? '<div class="alert ai"><b>Chưa có agent nào.</b> Tạo bộ khởi đầu: 4 agent cho Kế toán, CAO, Head of Demand, CEO kèm 4 skill khởi đầu (đọc hợp đồng, rà soát bảng kê, định mức công tác, quan hệ khách hàng), gắn thêm các skill đối soát đã nhập theo đúng vai trò, rồi gắn agent vào các vai trò chưa có agent. Bạn sửa được hết sau đó.<div class="row" style="margin-top:8px"><button class="btn ai" data-a="seed-starter">Tạo bộ khởi đầu</button></div></div>' : '';
const agentRuns = (id) => { let n = 0; S.sts.forEach((s) => Object.values(s.reviews || {}).forEach((rv) => { if (rv.agentId === id) n++; })); return n; };
const agentUses = (id) => { const out = []; S.wfs.forEach((w) => ROLES.forEach((r) => { if (((w.roles || {})[r.id] || {}).agentId === id) out.push(w.name + ' · ' + r.name); })); return out; };

function vAgent(id) {
  const a = S.agents.find((x) => x.id === id); if (!a) return '<div class="alert warn">Không tìm thấy agent.</div>';
  const can = canAsset(a); const st = a.stats || {}; const tot = (st.agree || 0) + (st.disagree || 0);
  const dis = []; S.sts.forEach((s) => Object.entries(s.reviews || {}).forEach(([r, rv]) => { if (rv.agentId === id) (rv.findings || []).forEach((f) => { if (f.decision) dis.push({ s, f }); }); }));
  const chosen = new Set((S.draft['ag-sk-' + id] || a.skills || []));
  return '<div><span class="crumb"><a href="#agents">Agents</a> › ' + esc(a.name) + '</span><div class="row"><h1>' + esc(a.name) + '</h1>' + (a.status === 'archived' ? tag('Đã lưu trữ') : tag('Đang dùng', 'ok')) + '</div><p class="sub">Người phụ trách: ' + esc(pname(a.owner)) + ' · tạo ' + dshow(a.createdAt) + ' · dùng ở: ' + esc(agentUses(id).join(', ') || 'chưa gắn vai trò nào') + '</p></div>'
    + '<div class="g4">' + [['Lượt rà soát', agentRuns(id), 'trên bảng kê'], ['Người đồng ý', tot ? Math.round((st.agree || 0) / tot * 100) + '%' : '—', tot + ' quyết định'], ['Không đồng ý', st.disagree || 0, 'thành ví dụ huấn luyện'], ['Skill đang gắn', (a.skills || []).length, 'phiên bản hiện hành']].map(([l, v, sub]) => '<div class="kpi"><span>' + l + '</span><b>' + v + '</b><span>' + sub + '</span></div>').join('') + '</div>'
    + '<div class="g2"><section class="card"><h2>Cấu hình</h2><label class="f">Tên<input type="text" id="ag-name-' + id + '" value="' + esc(dv('ag-name-' + id, a.name)) + '"' + (can ? '' : ' disabled') + '></label><label class="f">Vai và cách làm việc<textarea id="ag-per-' + id + '"' + (can ? '' : ' disabled') + '>' + esc(dv('ag-per-' + id, a.persona || '')) + '</textarea></label>' + modelSelect('ag-mdl-' + id, dv('ag-mdl-' + id, a.model || 'sonnet'), can ? '' : 'disabled')
    + '<span class="small b">Skill gắn vào agent</span>' + (S.skills.filter((k) => k.status !== 'archived').map((k) => '<label class="chk"><input type="checkbox" data-a="ag-sk" data-id="' + id + '" data-k="' + esc(k.id) + '"' + (chosen.has(k.id) ? ' checked' : '') + (can ? '' : ' disabled') + '><span><a href="#skill-' + esc(k.id) + '">' + esc(k.name) + '</a> v' + k.current + ' ' + tag(SK_KIND[k.kind] || 'Chung') + '<br><span class="small muted">' + esc(k.desc || '') + '</span></span></label>').join('') || '<span class="small muted">Chưa có skill. <a href="#skills">Tạo skill</a></span>')
    + (can ? '<div class="row"><button class="btn dan" data-a="ag-arch" data-id="' + id + '">' + (a.status === 'archived' ? 'Dùng lại' : 'Lưu trữ') + '</button><button class="btn pri sp" data-a="ag-save" data-id="' + id + '">Lưu</button></div>' : '') + '</section>'
    + '<section class="card"><h2>Quyết định của người trên đề xuất của agent</h2><div class="list">' + (dis.slice(-12).reverse().map(({ s, f }) => '<div class="small">' + tag(f.decision.v === 'agree' ? 'Đồng ý' : 'Không đồng ý', f.decision.v === 'agree' ? 'ok' : 'warn') + ' <b>' + esc(f.title) + '</b> · <a href="#st-' + s.id + '">' + esc(stLabel(s)) + '</a>' + (f.decision.note ? '<div class="muted">' + esc(pname(f.decision.by)) + ': ' + esc(f.decision.note) + '</div>' : '') + '</div>').join('') || '<span class="small muted">Chưa có.</span>') + '</div><span class="small muted">Lý do không đồng ý hiện ở trang từng skill thành gợi ý ví dụ cho phiên bản sau.</span></section></div>';
}
function skillSuggestions(id) {
  const out = []; S.sts.forEach((s) => Object.values(s.reviews || {}).forEach((rv) => { if (!(rv.skills || []).some((k) => k.id === id)) return; (rv.findings || []).forEach((f) => { if (f.decision && f.decision.v === 'disagree' && f.decision.note) out.push({ s, t: 'Agent đề xuất "' + f.title + '" nhưng người không đồng ý: ' + f.decision.note }); }); })); return out;
}
function refsPanel(k, id, can) {
  const refs = can ? (S.draft['sk-refs-' + id] || refsOf(k, curV(k))) : refsOf(k, curV(k));
  const ctx = S.draft['sk-ctx-' + id] || '';
  const pick = new Set(refsFor(refs, ctx).map((r) => r.path));
  const groups = [...new Set(refs.map((r) => r.group || ''))].sort((a, b) => (a ? 1 : 0) - (b ? 1 : 0) || a.localeCompare(b));
  const row = (r) => { const i = refs.indexOf(r); const open = S.draft['sk-ro-' + id + '-' + i]; const content = dv('sk-rc-' + id + '-' + i, r.content || '');
    if (r.kind === 'xlsx') return '<div class="card flat" style="gap:6px;padding:10px 12px"><div class="row" style="gap:8px"><span class="col" style="gap:2px;flex:1"><span class="row" style="gap:6px"><b class="small">' + ic('file', 's') + ' ' + esc(r.name || r.path) + '</b>' + tag('File mẫu Excel', 'info') + (pick.has(r.path) ? tag('Dùng cho khách đang thử', 'ok') : '') + '</span><span class="small muted mono">' + esc(r.path) + (r.size ? ' · ' + Math.round(r.size / 1024) + ' KB' : '') + ((r.match || []).length ? ' · khớp: ' + esc(r.match.join(', ')) : '') + '</span></span>' + (r.src || r.assetId ? '<button type="button" class="btn sm ghost" data-a="sk-xdl" data-p="' + esc(r.path) + '" data-id="' + id + '">Tải về</button>' : '') + (can ? '<button type="button" class="btn sm dan" data-a="sk-rdel" data-id="' + id + '" data-i="' + i + '">Bỏ</button>' : '') + '</div>' + (can ? '<label class="f">Tên khách để khớp<input type="text" id="sk-rm-' + id + '-' + i + '" value="' + esc(dv('sk-rm-' + id + '-' + i, (r.match || []).join(', '))) + '"></label>' : '') + '</div>';
    return '<div class="card flat" style="gap:6px;padding:10px 12px"><div class="row" style="gap:8px;align-items:flex-start"><span class="col" style="gap:2px;flex:1"><span class="row" style="gap:6px"><b class="small">' + esc(r.title || r.path) + '</b>' + (pick.has(r.path) ? tag('Dùng cho khách đang thử', 'ok') : '') + (r.fallback ? tag('Mặc định của nhóm') : '') + '</span><span class="small muted mono">' + esc(r.path) + ' · ' + vnd(String(content).length) + ' ký tự' + ((r.match || []).length ? ' · khớp: ' + esc(r.match.join(', ')) : '') + '</span></span>'
      + '<button type="button" class="btn sm ghost" data-a="tg" data-k="sk-ro-' + id + '-' + i + '" aria-expanded="' + !!open + '">' + (open ? 'Đóng' : (can ? 'Xem, sửa' : 'Xem')) + '</button>' + (can ? '<button type="button" class="btn sm dan" data-a="sk-rdel" data-id="' + id + '" data-i="' + i + '" aria-label="Bỏ tài liệu ' + esc(r.path) + '">Bỏ</button>' : '') + '</div>'
      + (open ? (can ? (r.group ? '<label class="f">Tên khách để khớp<small>Viết như trong raw hoặc tên viết tắt, cách nhau dấu phẩy</small><input type="text" id="sk-rm-' + id + '-' + i + '" value="' + esc(dv('sk-rm-' + id + '-' + i, (r.match || []).join(', '))) + '"></label>' : '') + '<textarea id="sk-rc-' + id + '-' + i + '" style="min-height:220px;font-family:var(--font-family-mono,monospace);font-size:12px">' + esc(content) + '</textarea>' : '<div class="small" style="white-space:pre-wrap;max-height:360px;overflow:auto">' + esc(content) + '</div>') : '') + '</div>'; };
  return '<section class="card' + (can ? ' flat' : '') + '" style="gap:10px"><div class="row"><h2 style="font-size:15px">Tài liệu kèm skill</h2><span class="sp small muted">' + refs.length + ' tệp</span></div>'
    + '<span class="small muted">Agent luôn đọc nhóm "Luôn dùng". Với nhóm theo khách, agent chỉ đọc tệp khớp tên khách của hợp đồng hoặc bảng kê đang làm; không khớp thì đọc tệp mặc định của nhóm.</span>'
    + (refs.some((r) => r.group) ? '<label class="f">Thử chọn tài liệu cho khách<input type="text" id="sk-ctx-' + id + '" data-lq2="1" placeholder="Ví dụ: VIETCOMBANK, Nam Á Bank, TPB" value="' + esc(ctx) + '"></label>' : '')
    + (groups.map((g) => '<div class="col" style="gap:6px"><span class="small b">' + esc(REF_GROUP[g] || g) + '</span>' + refs.filter((r) => (r.group || '') === g).map(row).join('') + '</div>').join('') || '<span class="small muted">Chưa có tài liệu kèm.</span>')
    + (can ? '<label class="small">Thêm tài liệu (.md, .txt, .csv)<select id="sk-rg-' + id + '" style="margin:6px 0">' + Object.entries(REF_GROUP).map(([g, l]) => '<option value="' + g + '"' + ((S.draft['sk-rg-' + id] || '') === g ? ' selected' : '') + '>' + l + '</option>').join('') + '</select><input type="file" multiple accept=".txt,.md,.csv,.xlsx,text/plain,text/csv,text/markdown" data-skrefs="' + id + '" aria-label="Thêm tài liệu kèm skill"><span class="small muted">File .xlsx là file mẫu bảng kê gốc của khách: agent đổ dữ liệu vào chính file này nên file gửi khách giữ đúng định dạng.</span></label>' : '')
    + '</section>';
}
function vSkill(id) {
  const k = S.skills.find((x) => x.id === id); if (!k) return '<div class="alert warn">Không tìm thấy skill.</div>';
  const can = canAsset(k); const cur = curV(k);
  const vs = +(S.draft['sk-v-' + id] || cur.v); const shown = (k.versions || []).find((v) => v.v === vs) || cur;
  const sug = skillSuggestions(id);
  const ex = dv('sk-ex-' + id, (cur.examples || []).join('\n\n'));
  const users = S.agents.filter((a) => (a.skills || []).includes(id));
  const stOpts = S.sts.filter((s) => s.totals && s.status !== 'superseded');
  const tests = S.draft['sk-test-' + id];
  return '<div><span class="crumb"><a href="#skills">Skills</a> › ' + esc(k.name) + '</span><div class="row"><h1>' + esc(k.name) + '</h1>' + tag(SK_KIND[k.kind] || 'Chung') + tag('Phiên bản hiện hành v' + cur.v, 'ai') + (k.status === 'archived' ? tag('Đã lưu trữ') : '') + '</div><p class="sub">' + esc(k.desc || '') + ' · Người phụ trách ' + esc(pname(k.owner)) + ' · Agent dùng: ' + (users.map((a) => '<a href="#agent-' + esc(a.id) + '">' + esc(a.name) + '</a>').join(', ') || 'chưa có') + '</p></div>'
    + '<div class="g75"><div class="col" style="gap:16px">'
    + (can ? '<section class="card"><h2>Soạn phiên bản ' + (((k.versions || []).length ? Math.max(...k.versions.map((v) => v.v)) : 0) + 1) + '</h2>'
      + '<div class="g2"><label class="f">Tên skill<input type="text" id="sk-name-' + id + '" value="' + esc(dv('sk-name-' + id, k.name)) + '"></label><label class="f">Loại<select id="sk-kind-' + id + '">' + Object.entries(SK_KIND).map(([kk, l]) => '<option value="' + kk + '"' + ((dv('sk-kind-' + id, k.kind || 'general')) === kk ? ' selected' : '') + '>' + l + '</option>').join('') + '</select></label></div>'
      + '<label class="f">Mô tả ngắn<input type="text" id="sk-desc-' + id + '" value="' + esc(dv('sk-desc-' + id, k.desc || '')) + '"></label>'
      + '<label class="f">Hướng dẫn<small>Viết như dặn một nhân viên mới: làm gì, theo thứ tự nào, khi nào phải hỏi người</small><textarea id="sk-ins-' + id + '" style="min-height:160px">' + esc(dv('sk-ins-' + id, cur.instructions || '')) + '</textarea></label>'
      + '<label class="f">Ví dụ đã duyệt<small>Mỗi ví dụ cách nhau một dòng trống</small><textarea id="sk-ex-' + id + '" style="min-height:110px">' + esc(ex) + '</textarea></label>'
      + '<label class="f">Tài liệu tham chiếu<small>Dán văn bản hoặc tải tệp .txt, .md, .csv (tối đa 6.000 ký tự được gửi cho agent)</small><textarea id="sk-ref-' + id + '">' + esc(dv('sk-ref-' + id, cur.ref || '')) + '</textarea></label><input type="file" accept=".txt,.md,.csv,text/plain,text/csv,text/markdown" data-skref="' + id + '" aria-label="Tải tệp tham chiếu">'
      + refsPanel(k, id, true)
      + '<label class="f">Ghi chú phiên bản<input type="text" id="sk-note-' + id + '" placeholder="Đổi gì so với bản trước" value="' + esc(dv('sk-note-' + id, '')) + '"></label>'
      + '<div class="row"><button class="btn dan" data-a="sk-arch" data-id="' + id + '">' + (k.status === 'archived' ? 'Dùng lại' : 'Lưu trữ') + '</button><button class="btn pri sp" data-a="sk-save" data-id="' + id + '">Lưu thành phiên bản mới</button></div></section>' : '')
    + (can ? '' : refsPanel(k, id, false))
    + '<section class="card"><div class="row"><h2>Chạy thử trên bảng kê</h2></div>' + (k.kind === 'extract' ? '<span class="small muted">Skill đọc tài liệu được thử ở màn hợp đồng: gắn skill vào agent của Kế toán rồi bấm "Cho agent đọc lại".</span>' : (stOpts.length ? '<label class="f">Bảng kê để thử<select id="sk-st" data-a="test-st">' + stOpts.map((s) => '<option value="' + s.id + '"' + (S.draft['test-st'] === s.id ? ' selected' : '') + '>' + esc(stLabel(s)) + '</option>').join('') + '</select></label><div class="row"><button class="btn" data-a="sk-test" data-id="' + id + '" data-w="cur"' + (S.busy['skt'] ? ' disabled' : '') + '>Chạy bản hiện hành v' + cur.v + '</button>' + (can ? '<button class="btn ai" data-a="sk-test" data-id="' + id + '" data-w="draft"' + (S.busy['skt'] ? ' disabled' : '') + '>Chạy bản đang soạn</button>' : '') + '</div><span class="small muted">Chạy thử không ghi gì vào bảng kê.</span>' + (tests ? '<div class="g2">' + ['cur', 'draft'].map((w) => tests[w] ? '<div class="card flat"><b>' + (w === 'cur' ? 'Bản hiện hành' : 'Bản đang soạn') + '</b><span class="small">' + esc(tests[w].summary || '') + '</span>' + (tests[w].findings || []).map((f) => '<div class="alert ' + (f.severity === 'high' ? 'err' : f.severity === 'medium' ? 'warn' : '') + ' small"><b>' + esc(f.title) + '</b> ' + esc(f.detail || '') + '</div>').join('') + '</div>' : '').join('') + '</div>' : '') : '<span class="small muted">Chưa có bảng kê đã dựng để thử.</span>')) + '</section>'
    + '</div><div class="col" style="gap:16px">'
    + '<section class="card"><h2>Gợi ý ví dụ từ thực tế</h2>' + (sug.length ? '<div class="list">' + sug.slice(-8).reverse().map((x, i) => '<div class="small">' + esc(x.t) + '<div class="row"><a class="muted" href="#st-' + x.s.id + '">' + esc(stLabel(x.s)) + '</a>' + (can ? '<button class="btn sm sp" data-a="sk-addex" data-id="' + id + '" data-t="' + esc(x.t) + '">Thêm vào ví dụ</button>' : '') + '</div></div>').join('') + '</div>' : '<span class="small muted">Khi người không đồng ý với agent đang dùng skill này, lý do hiện ở đây để thêm vào phiên bản sau.</span>') + '</section>'
    + '<section class="card"><h2>Các phiên bản</h2><div class="list">' + (k.versions || []).slice().reverse().map((v) => '<div class="small"><button class="btn sm ' + (v.v === vs ? 'pri' : '') + '" data-a="sk-v" data-id="' + id + '" data-v="' + v.v + '">v' + v.v + '</button> ' + (v.v === k.current ? tag('Hiện hành', 'ai') : '') + ' ' + esc(pname(v.by)) + ' · ' + tshow(v.at) + (v.note ? '<div class="muted">' + esc(v.note) + '</div>' : '') + '</div>').join('') + '</div>'
    + '<div class="card flat small"><b>Nội dung v' + shown.v + '</b><div style="white-space:pre-wrap">' + esc(shown.instructions || '') + '</div>' + ((shown.examples || []).length ? '<b>Ví dụ</b>' + shown.examples.map((e) => '<div>· ' + esc(e) + '</div>').join('') : '') + (shown.ref ? '<b>Tham chiếu</b><div class="muted" style="white-space:pre-wrap">' + esc(String(shown.ref).slice(0, 600)) + (shown.ref.length > 600 ? '…' : '') + '</div>' : '') + (can && shown.v !== k.current ? '<button class="btn sm" data-a="sk-cur" data-id="' + id + '" data-v="' + shown.v + '">Dùng lại bản này</button>' : '') + '</div></section>'
    + '</div></div>';
}
A.tg = (d) => { S.draft[d.k] = !S.draft[d.k]; render(); };
A['ag-new'] = async () => { const id = rid(); await save('agents/' + id, { name: 'Agent mới', persona: '', model: 'sonnet', owner: S.me.id, skills: [], status: 'active', createdAt: nowISO(), stats: { agree: 0, disagree: 0 } }); logEv('', 'tạo agent', 'Agent mới'); location.hash = '#agent-' + id; };
A['ag-sk'] = (d, el) => { const a = S.agents.find((x) => x.id === d.id); const cur = new Set(S.draft['ag-sk-' + d.id] || a.skills || []); if (el.checked) cur.add(d.k); else cur.delete(d.k); S.draft['ag-sk-' + d.id] = [...cur]; };
A['ag-save'] = async (d) => {
  const a = S.agents.find((x) => x.id === d.id); const name = $('#ag-name-' + d.id).value.trim(); if (!name) return toast('Đặt tên cho agent');
  const up = { name, persona: $('#ag-per-' + d.id).value.trim(), model: $('#ag-mdl-' + d.id).value, skills: S.draft['ag-sk-' + d.id] || a.skills || [] };
  await save('agents/' + d.id, up, true); clearDrafts(['ag-name-' + d.id, 'ag-per-' + d.id, 'ag-mdl-' + d.id, 'ag-sk-' + d.id]); logEv('', 'sửa agent', name + ' · ' + up.skills.length + ' skill'); toast('Đã lưu agent');
};
A['ag-arch'] = async (d) => { const a = S.agents.find((x) => x.id === d.id); if (a.status !== 'archived' && agentUses(d.id).length) { const n = await ask('Lưu trữ agent đang được dùng', 'Vai trò dùng agent này sẽ về agent mặc định của mẫu. Lý do', { btn: 'Lưu trữ' }); if (!n) return; } await save('agents/' + d.id, { status: a.status === 'archived' ? 'active' : 'archived' }, true); logEv('', a.status === 'archived' ? 'dùng lại agent' : 'lưu trữ agent', a.name); };
A['sk-new'] = async () => { const id = rid(); await save('skills/' + id, { name: 'Skill mới', kind: 'review', desc: '', status: 'active', owner: S.me.id, current: 0, createdAt: nowISO(), versions: [] }); logEv('', 'tạo skill', 'Skill mới'); location.hash = '#skill-' + id; };
const skRefsDraft = (id) => { const k = S.skills.find((x) => x.id === id); const base = S.draft['sk-refs-' + id] || refsOf(k, curV(k)); return base.map((r, i) => { const c = S.draft['sk-rc-' + id + '-' + i]; const m = S.draft['sk-rm-' + id + '-' + i]; return Object.assign({}, r, c != null ? { content: c } : {}, m != null ? { match: String(m).split(/[,;]/).map((x) => x.trim()).filter(Boolean) } : {}); }); };
const skDraft = (id) => ({ instructions: ($('#sk-ins-' + id) || {}).value || '', examples: String(($('#sk-ex-' + id) || {}).value || '').split(/\n\s*\n/).map((x) => x.trim()).filter(Boolean), ref: (($('#sk-ref-' + id) || {}).value || '').slice(0, 20000), refs: skRefsDraft(id) });
A['sk-save'] = async (d) => {
  const k = S.skills.find((x) => x.id === d.id); const v = skDraft(d.id); if (v.instructions.trim().length < 20) return toast('Hướng dẫn quá ngắn');
  const n = Math.max(0, ...(k.versions || []).map((x) => x.v)) + 1;
  const cv = curV(k); const same = JSON.stringify(v.refs) === JSON.stringify(refsOf(k, cv));
  if (same) { delete v.refs; if (cv.refs || cv.refsFrom || cv.refsPatch) v.refsFrom = (cv.refs || cv.refsPatch) ? cv.v : cv.refsFrom; }
  if (!v.refs) v.refs = refsOf(k, cv); delete v.refsFrom;
  const versions = (k.versions || []).concat([Object.assign(v, { v: n, note: ($('#sk-note-' + d.id) || {}).value || '', at: nowISO(), by: S.me.id })]);
  const docNew = skillDoc(k, versions, n, { name: $('#sk-name-' + d.id).value.trim() || k.name, kind: $('#sk-kind-' + d.id).value, desc: $('#sk-desc-' + d.id).value.trim() });
  if (JSON.stringify(docNew).length > 240000) return toast('Tài liệu kèm của skill quá lớn (tối đa khoảng 230 KB). Bỏ bớt tài liệu hoặc tách sang skill khác');
  await save('skills/' + d.id, docNew);
  clearDrafts(['sk-refs-' + d.id, 'sk-rc-' + d.id + '-', 'sk-rm-' + d.id + '-', 'sk-ctx-' + d.id, 'sk-ins-' + d.id, 'sk-ex-' + d.id, 'sk-ref-' + d.id, 'sk-note-' + d.id, 'sk-name-' + d.id, 'sk-kind-' + d.id, 'sk-desc-' + d.id, 'sk-v-' + d.id]);
  logEv('', 'lưu skill phiên bản ' + n, k.name); toast('Đã lưu v' + n + '. Agent dùng skill này áp dụng từ lượt chạy sau.');
};
A['sk-xdl'] = async (d) => { const k = S.skills.find((x) => x.id === d.id); const r = refsOf(k, curV(k)).find((x) => x.path === d.p); if (!r) return; try { const b = await tmplBuf(r); if (!downloads) return toast('Trang này chưa được phép tải file'); await downloads.save({ filename: r.name || 'mau.xlsx', data: new Blob([b], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }) }); } catch (e) { toast(e.message); } };
A['sk-rdel'] = (d) => { const refs = skRefsDraft(d.id); refs.splice(+d.i, 1); clearDrafts(['sk-rc-' + d.id + '-', 'sk-rm-' + d.id + '-', 'sk-ro-' + d.id + '-']); S.draft['sk-refs-' + d.id] = refs; render(); toast('Đã bỏ khỏi bản đang soạn, nhớ lưu phiên bản mới'); };
document.addEventListener('change', async (e) => { const t = e.target; if (!t.dataset || !t.dataset.skrefs || !t.files || !t.files.length) return; const id = t.dataset.skrefs; const g = ($('#sk-rg-' + id) || {}).value || ''; const refs = skRefsDraft(id); clearDrafts(['sk-rc-' + id + '-', 'sk-rm-' + id + '-']);
  for (const f of t.files) {
    if (/\.xlsx$/i.test(f.name)) { if (f.size > 5000000) { toast(f.name + ' quá lớn (tối đa 5 MB)'); continue; } if (!assets) { toast('Trang này chưa được lưu file'); continue; } try { const a = await assets.upload(new Blob([await f.arrayBuffer()], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' })); const stem = f.name.replace(/\.[^.]+$/, ''); const gg = g || 'mau-bang-ke'; const path = gg + '/' + f.name; const i = refs.findIndex((r) => r.path === path); const r = { path, title: f.name, name: f.name, group: gg, kind: 'xlsx', assetId: a.id, size: f.size, match: [stem.replace(/[-_]+/g, ' ')], fallback: false }; if (i >= 0) refs[i] = r; else refs.push(r); } catch (e) { toast('Không lưu được ' + f.name); } continue; }
    if (f.size > 200000) { toast(f.name + ' quá lớn (tối đa 200 KB)'); continue; } const c = (await f.text()).trim(); const stem = f.name.replace(/\.[^.]+$/, ''); const path = (g ? g + '/' : '') + f.name; const i = refs.findIndex((r) => r.path === path); const r = { path, title: (c.split('\n')[0] || f.name).replace(/^#+\s*/, '').slice(0, 80), group: g, match: g && !stem.startsWith('_') ? [stem.replace(/[-_]+/g, ' ')] : [], fallback: stem.startsWith('_'), content: c }; if (i >= 0) refs[i] = r; else refs.push(r); }
  S.draft['sk-refs-' + id] = refs; render(); toast('Đã thêm vào bản đang soạn, nhớ lưu phiên bản mới'); });
A['sk-v'] = (d) => { S.draft['sk-v-' + d.id] = +d.v; render(); };
A['sk-cur'] = async (d) => { const k = S.skills.find((x) => x.id === d.id); const n = await ask('Dùng lại phiên bản v' + d.v, 'Lý do quay lại bản cũ', { btn: 'Dùng lại' }); if (!n) return; const vs = (k.versions || []).map((x) => x.v === +d.v && x.refsDropped ? Object.assign({}, x, { refs: refsOf(k, curV(k)), refsDropped: false }) : x); await save('skills/' + d.id, skillDoc(k, vs, +d.v)); logEv('', 'đổi skill về v' + d.v, k.name + ' · ' + n); };
A['sk-arch'] = async (d) => { const k = S.skills.find((x) => x.id === d.id); await save('skills/' + d.id, { status: k.status === 'archived' ? 'active' : 'archived' }, true); logEv('', k.status === 'archived' ? 'dùng lại skill' : 'lưu trữ skill', k.name); };
A['sk-addex'] = (d) => { const el = $('#sk-ex-' + d.id); const v = (el ? el.value : '').trim(); S.draft['sk-ex-' + d.id] = (v ? v + '\n\n' : '') + d.t; render(); toast('Đã thêm vào ví dụ, nhớ lưu phiên bản mới'); };
document.addEventListener('change', async (e) => { const t = e.target; if (!t.dataset.skref || !t.files || !t.files[0]) return; const f = t.files[0]; if (f.size > 200000) return toast('Tệp quá lớn, chỉ nhận tệp văn bản dưới 200 KB'); const txt = await f.text(); S.draft['sk-ref-' + t.dataset.skref] = txt.slice(0, 20000); render(); toast('Đã nạp ' + f.name); });
A['sk-test'] = async (d) => {
  const k = S.skills.find((x) => x.id === d.id); const sid = ($('#sk-st') || {}).value; const s = stOf(sid); if (!s) return;
  await loadLines(sid); const X = stState(s); if (X.empty) return toast('Bảng kê chưa có dòng');
  const v = d.w === 'draft' ? Object.assign({ v: 'nháp' }, skDraft(d.id)) : curV(k);
  const fake = { name: 'Agent thử skill', persona: '', skills: [] };
  const sctx = [s.customerName, s.customerCode].filter(Boolean).join(' ');
  const txt = 'Bạn là agent thử skill của công ty.\nLàm theo skill sau:\n' + skText(k, v, d.w === 'draft' ? v.refs : refsOf(k, v), sctx).text + '\n---\n';
  const F = C.FI, H = C.HI; const brief = (id) => { const isF = id[0] === 'f'; const r = (isF ? X.L.flights : X.L.hotels)[+id.slice(1)] || []; const I = isF ? F : H; return id + ': ' + [r[I['Họ và tên Khách']], r[I['Chức danh hành khách']], isF ? r[I['Tên dịch vụ (Hành trình)']] : r[I['Tên khách sạn']], vnd(C.num(r[I['Tổng thành tiền']])) + 'đ', r[I['Ghi chú']]].filter(Boolean).join(' | '); };
  const ck = X.checks.map((c) => c.label + ' (' + c.rows.length + ' dòng): ' + c.rows.slice(0, 8).map((r) => r.id ? brief(r.id) + ' → ' + r.why : r.why).join(' ; ')).join('\n');
  S.busy.skt = 1; render(); void fake;
  try {
    const j = parseJSON(await ai(X.wf, MODELS[1], txt + 'Rà bảng kê ' + s.customerName + ' kỳ ' + dshow(s.from) + '–' + dshow(s.to) + '. Tham số hợp đồng: ' + JSON.stringify(X.p) + '\nTổng: ' + JSON.stringify(X.T) + '\nĐã xử lý khi dựng: ' + JSON.stringify(s.notes || {}) + '\nMáy kiểm:\n' + (ck || 'không có') + '\nTiếng Việt, không bịa, tối đa 5 phát hiện. Trả JSON {"summary":"...","findings":[{"severity":"high|medium|low","title":"...","detail":"...","rowIds":[],"action":"exclude|review|none"}]}'));
    const T = Object.assign({}, S.draft['sk-test-' + d.id] || {}); T[d.w] = j; S.draft['sk-test-' + d.id] = T;
  } catch (e) { toast(e.message); } finally { S.busy.skt = 0; render(); }
};

function vAgents() {
  const q = C.norm(S.draft['ag-q'] || ''); const f = S.draft['ag-f'] || 'all';
  const all = S.agents; const match = (a) => !q || C.norm(a.name + ' ' + (a.persona || '') + ' ' + (a.skills || []).map((id) => (S.skills.find((k) => k.id === id) || {}).name).join(' ')).includes(q);
  const fl = [['all', 'Tất cả'], ['used', 'Đang gắn vai trò'], ['free', 'Chưa gắn'], ['arch', 'Đã lưu trữ']];
  const fit = (a, k) => k === 'all' ? a.status !== 'archived' : k === 'used' ? a.status !== 'archived' && agentUses(a.id).length : k === 'free' ? a.status !== 'archived' && !agentUses(a.id).length : a.status === 'archived';
  const list = all.filter((a) => fit(a, f) && match(a));
  return '<section class="hero"><span class="ic">' + ic('spark') + '</span><div class="col" style="gap:4px"><h1>Agents</h1><p class="sub">Agent nghiệp vụ là thành viên như người: được gắn vào vai trò của workflow, đề xuất ở từng bước và người quyết định. Mọi agent và kiến thức của nó thuộc về ' + esc((S.org && S.org.short) || 'công ty') + '.</p></div></section>' + starterBox()
    + '<div class="row"><input type="search" id="ag-q" data-lq2="1" placeholder="Tìm agent, skill…" value="' + esc(S.draft['ag-q'] || '') + '" style="flex:1 1 260px;width:auto"><div class="chips">' + fl.map(([k, l]) => '<button data-a="ag-f" data-v="' + k + '" class="' + (f === k ? 'on' : '') + '" aria-pressed="' + (f === k) + '">' + l + ' <span class="muted">' + all.filter((a) => fit(a, k)).length + '</span></button>').join('') + '</div>' + (canAsset(null) ? '<button class="btn pri" data-a="ag-new">' + ic('plus', 's') + 'Tạo agent</button>' : '') + '</div>'
    + (list.length ? '<div class="g3">' + list.map((a) => { const st = a.stats || {}; const tot = (st.agree || 0) + (st.disagree || 0); const m = MODELS.find((x) => x.id === a.model) || MODELS[1]; const ab = a.name.replace(/[^A-Za-zÀ-ỹ0-9 ]/g, ' ').split(/\s+/).filter(Boolean).slice(0, 2).map((x) => x[0]).join('').toUpperCase(); return '<div class="card hov" style="padding:16px;gap:10px"><div class="row" style="align-items:flex-start;gap:12px"><span class="av lg ai">' + esc(ab || 'AI') + '</span><span class="col" style="gap:2px;flex:1"><span class="row" style="gap:6px"><a href="#agent-' + esc(a.id) + '" style="font-size:15px;line-height:20px;font-weight:600;color:var(--color-text-default)">' + esc(a.name) + '</a><span class="aib">AI</span>' + tag(a.status === 'archived' ? 'Đã lưu trữ' : 'Sẵn sàng', a.status === 'archived' ? '' : 'ok') + '</span><span class="small muted">' + esc(a.persona || 'Chưa có mô tả vai') + '</span></span></div>'
      + '<span class="small muted">Vai trò: <b style="color:var(--color-text-default)">' + esc(agentUses(a.id).join(', ') || 'chưa gắn') + '</b> · phụ trách: ' + esc(pname(a.owner)) + '</span><div class="row" style="gap:4px"><span class="mono">Anthropic</span><span class="mono">' + esc(m.name) + '</span></div><div class="row" style="gap:4px">' + ((a.skills || []).map((id) => S.skills.find((k) => k.id === id)).filter(Boolean).map((k) => '<a class="pskill" href="#skill-' + esc(k.id) + '">' + esc(k.name) + '</a>').join('') || '<span class="small muted">Chưa gắn skill</span>') + '</div>'
      + '<div class="row small muted"><span>Người đồng ý ' + (tot ? Math.round((st.agree || 0) / tot * 100) + '%' : '—') + '</span><span class="sp">' + agentRuns(a.id) + ' lượt rà</span></div><div class="row" style="margin-top:auto"><a class="btn pri" style="flex:1" href="#agent-' + esc(a.id) + '">Cấu hình</a></div></div>'; }).join('') + '</div>' : (all.length ? '<div class="empty">Không có agent khớp.</div>' : ''));
}
/* bộ skill đối soát & bảng kê (tệp skills-pack.json đi kèm trang): nhập theo mã cố định, nhập lại thì thêm phiên bản mới nếu nội dung đổi */
const PACK_VERSION = '2026-12-10c';
A['sk-import'] = async (d) => {
  if (!canAsset(null)) return toast('Chỉ người thiết lập nhập được bộ skill');
  if (!S.skLoaded) return toast('Đang tải danh sách skill, thử lại sau giây lát');
  S.busy.skimp = 1; render();
  try {
    const res = await fetch('skills-pack.json', { cache: 'no-store' }); if (!res.ok) throw new Error('không đọc được bộ skill (' + res.status + ')');
    const pack = await res.json(); let added = 0, upd = 0, same = 0;
    for (const x of pack.skills || []) {
      const id = 'xp' + x.id.replace(/[^a-z0-9]/g, ''); const k = S.skills.find((y) => y.id === id);
      const body = { instructions: x.instructions, examples: [], ref: '', refs: x.refs || [] };
      if (!k) { try { const ex = await ref('skills/' + id).get(); if (ex && ex.exists) { same++; continue; } } catch (e) { /* bỏ qua */ } await save('skills/' + id, { name: x.name, kind: x.kind, desc: x.desc, status: 'active', owner: S.me.id, current: 1, createdAt: nowISO(), pack: { id: x.id, name: pack.pack, version: pack.version }, versions: [Object.assign({ v: 1, note: 'Nhập từ bộ skill ' + pack.pack + ' (' + pack.version + ')', at: nowISO(), by: S.me.id }, body)] }); added++; continue; }
      const cv = curV(k);
      const srt = (a) => JSON.stringify((a || []).slice().sort((x, y) => String(x.path).localeCompare(String(y.path))));
      if (cv.instructions === body.instructions && srt(refsOf(k, cv)) === srt(body.refs)) { same++; if ((k.pack || {}).version !== pack.version || JSON.stringify(k).length > 150000) await save('skills/' + id, skillDoc(k, k.versions || [], k.current, { pack: { id: x.id, name: pack.pack, version: pack.version } })).catch(() => {}); continue; }
      if (d && d.auto && !/bộ skill/.test(cv.note || '')) { same++; continue; }
      const n = Math.max(0, ...(k.versions || []).map((v) => v.v)) + 1;
      await save('skills/' + id, skillDoc(k, (k.versions || []).concat([Object.assign({ v: n, note: 'Cập nhật từ bộ skill ' + pack.pack + ' (' + pack.version + ')', at: nowISO(), by: S.me.id }, body)]), n, { pack: { id: x.id, name: pack.pack, version: pack.version } })); upd++;
    }
    logEv('', 'nhập bộ skill đối soát', added + ' mới, ' + upd + ' cập nhật'); toast(added || upd ? 'Đã nhập ' + added + ' skill mới' + (upd ? ', cập nhật ' + upd : '') : (d && d.auto ? '' : 'Bộ skill đã là bản mới nhất'));
  } catch (e) { toast('Nhập bộ skill lỗi: ' + e.message); } finally { S.busy.skimp = 0; render(); }
};
function vSkills() {
  const q = C.norm(S.draft['sk-q'] || ''); const f = S.draft['sk-f'] || 'all';
  const fit = (k, x) => x === 'all' ? k.status !== 'archived' : x === 'arch' ? k.status === 'archived' : k.status !== 'archived' && (k.kind || 'general') === x;
  const fl = [['all', 'Tất cả']].concat(Object.entries(SK_KIND).filter(([kk]) => kk === 'general' || S.skills.some((x) => x.kind === kk))).concat([['arch', 'Đã lưu trữ']]);
  const list = S.skills.filter((k) => fit(k, f) && (!q || C.norm(k.name + ' ' + (k.desc || '')).includes(q)));
  return '<div class="row" style="align-items:flex-end"><div class="col" style="gap:6px"><h1>Skills</h1><p class="sub">Hướng dẫn viết sẵn để agent làm theo, kèm ví dụ đã duyệt và tài liệu tham chiếu. Mọi skill là tài sản của ' + esc((S.org && S.org.short) || 'công ty') + ': người viết là người phụ trách, không phải chủ sở hữu.</p></div>' + (canAsset(null) ? '<span class="sp row" style="gap:8px"><button class="btn" data-a="sk-import"' + (S.busy.skimp ? ' disabled' : '') + '>' + (S.busy.skimp ? 'Đang nhập…' : 'Nhập bộ skill đối soát') + '</button><button class="btn pri" data-a="sk-new">Tạo skill</button></span>' : '') + '</div>' + starterBox()
    + '<div class="row"><input type="search" id="sk-q" data-lq2="1" placeholder="Tìm skill…" value="' + esc(S.draft['sk-q'] || '') + '" style="flex:1 1 280px;width:auto"><div class="chips">' + fl.map(([k, l]) => '<button data-a="sk-f" data-v="' + k + '" class="' + (f === k ? 'on' : '') + '" aria-pressed="' + (f === k) + '">' + l + ' <span class="muted">' + S.skills.filter((x) => fit(x, k)).length + '</span></button>').join('') + '</div></div>'
    + (list.length ? '<div class="g3">' + list.map((k) => { const inst = S.agents.filter((a) => (a.skills || []).includes(k.id)).length; const ab = k.name.split(/\s+/).slice(0, 2).map((x) => x[0]).join('').toUpperCase(); return '<div class="card hov" style="padding:18px;gap:10px"><div class="row" style="align-items:flex-start;gap:12px"><span class="ic40">' + esc(ab) + '</span><span class="col" style="gap:2px;flex:1"><a href="#skill-' + esc(k.id) + '" style="font-size:15px;line-height:20px;font-weight:600;color:var(--color-text-default)">' + esc(k.name) + '</a><span class="small muted">v' + (k.current || 0) + ' · phụ trách: ' + esc(pname(k.owner)) + '</span></span></div><span class="small muted" style="font-size:13px;line-height:20px">' + esc(k.desc || '') + '</span><div class="row" style="gap:6px">' + tag(k.status === 'archived' ? 'Đã lưu trữ' : (k.current ? 'Đang dùng' : 'Nháp'), k.status === 'archived' ? '' : (k.current ? 'ok' : 'warn')) + tag(SK_KIND[k.kind] || 'Chung') + '</div><div class="row small muted" style="margin-top:auto;padding-top:10px;border-top:1px solid var(--color-border-tertiary)"><span>' + (k.versions || []).length + ' phiên bản · ' + (refsOf(k, curV(k)).length ? refsOf(k, curV(k)).length + ' tài liệu · ' : '') + 'cài trên ' + inst + ' agent</span><a class="sp b" href="#skill-' + esc(k.id) + '">Mở</a></div></div>'; }).join('') + '</div>' : (S.skills.length ? '<div class="empty">Không có skill khớp. Thử từ khoá khác hoặc bấm Tạo skill.</div>' : ''))
    + '<div class="note-box">' + ic('lock', 's') + '<span><b>Skill thuộc về công ty.</b> Người phụ trách nghỉ thì skill chuyển sang người khác, không bị xoá. Skill đã dùng trong workflow chỉ lưu trữ, không xoá, vì mỗi lần agent chạy ghi lại phiên bản skill để truy vết.</span></div>';
}
function vDataroom() {
  const f = S.draft['dr-wf'] || 'all'; const st = S.draft['dr-st'] || 'all';
  const list = S.cts.filter((c) => (f === 'all' || c.wf === f) && (st === 'all' || c.status === st));
  return '<div class="col" style="gap:6px"><span class="crumb">Dataroom › Hợp đồng</span><h1>Hợp đồng</h1><p class="sub">Tài liệu và bản ghi của mọi workflow. Mỗi hợp đồng thành bản ghi có cấu trúc kèm số trang và câu trích.</p></div>'
    + '<div class="row"><select id="dr-wf" style="width:auto;min-width:220px" aria-label="Lọc theo workflow"><option value="all">Mọi workflow</option>' + S.wfs.map((w) => '<option value="' + w.id + '"' + (f === w.id ? ' selected' : '') + '>' + esc(w.name) + '</option>').join('') + '</select><div class="chips">' + [['all', 'Tất cả']].concat(Object.entries(CT_NAME)).map(([k, l]) => '<button data-a="dr-st" data-v="' + k + '" class="' + (st === k ? 'on' : '') + '">' + esc(l) + ' <span class="muted">' + S.cts.filter((c) => (f === 'all' || c.wf === f) && (k === 'all' || c.status === k)).length + '</span></button>').join('') + '</div></div>'
    + (list.length ? '<div class="tw"><table><thead><tr><th>Khách · số HĐ</th><th>Tệp</th><th>Workflow</th><th>Trạng thái</th><th>Cập nhật</th></tr></thead><tbody>' + list.map((c) => '<tr class="click" data-go="#ct-' + c.id + '"><td><b>' + esc(ctName(c)) + '</b><div class="small muted">' + esc((c.params && c.params.so && c.params.so.v) || '') + '</div></td><td class="small">' + esc(c.fileName || '—') + (c.pages ? ' · ' + c.pages + ' trang' : '') + (c.assetId ? ' · <a href="/_blob/' + esc(c.assetId) + '" target="_blank" rel="noopener">PDF</a>' : '') + '</td><td class="small">' + esc((wfOf(c.wf) || {}).name || '') + '</td><td>' + tag(ctStName(c) || c.status, CT_TONE[c.status]) + '</td><td class="small muted">' + tshow(((c.history || []).slice(-1)[0] || {}).at || c.createdAt) + '</td></tr>').join('') + '</tbody></table></div>' : '<div class="empty">Chưa có hợp đồng.</div>')
    + (list.length ? '<div class="col" style="gap:6px"><h2>Email nhận bảng kê theo khách</h2><span class="small muted">Nhập khi tải hợp đồng; đổi được bất cứ lúc nào. Email gửi bảng kê tự điền theo danh sách này.</span></div>' + list.map((c) => contactsBox(c, canContacts(wfOf(c.wf)), true)).join('') : '')
    + '<div class="note-box">' + ic('lock', 's') + '<span>Quyền xem theo vai trò trong workflow. Bản PDF gốc lưu trong kho của trang; bản ghi tham số có lịch sử ai sửa, ai duyệt.</span></div>';
}
A['home-f'] = (d) => { S.draft['home-f'] = d.v; render(); };
A['ag-f'] = (d) => { S.draft['ag-f'] = d.v; render(); };
A['sk-f'] = (d) => { S.draft['sk-f'] = d.v; render(); };
A['dr-st'] = (d) => { S.draft['dr-st'] = d.v; render(); };
document.addEventListener('input', (e) => { if (e.target.dataset && e.target.dataset.lq2) { clearTimeout(searchT); searchT = setTimeout(render, 250); } });
document.addEventListener('change', (e) => { if (e.target.id === 'dr-wf') { S.draft['dr-wf'] = e.target.value; render(); } });


/* ================= tuỳ biến bước (theo A3 · Tuỳ biến workflow) ================= */
const CZ_MODES = [['nguoi', 'Người'], ['agent', 'Agent'], ['nguoi_va_agent', 'Người + agent'], ['nguoi_hoac_agent', 'Người hoặc agent']];
const CZ_COND = [['luon', 'Luôn chạy'], ['canh_bao', 'Khi có cảnh báo chặn'], ['vuot_nguong', 'Khi vượt ngưỡng'], ['ngoai_le', 'Khi có ngoại lệ']];
const CZ_REJECT = [['tra_truoc', 'Trả về bước trước'], ['tra_ketoan', 'Trả về Kế toán (bước 3.1)'], ['dung', 'Dừng, báo người thiết lập']];
const CZ_DUYET = [['any', 'Một người duyệt là đủ'], ['all', 'Tất cả người trong vai trò'], ['seq', 'Lần lượt theo thứ tự']];
const CZ_ROLE = { admin: 'Người thiết lập', ketoan: 'Kế toán', cao: 'CAO', hod: 'Head of Demand', ceo: 'CEO' };
ROLES.forEach((r) => { if (r.custom) CZ_ROLE[r.id] = r.name; });
const SUGGEST = { '1.1': ['Đọc hợp đồng và trích điều khoản', 'Đọc hợp đồng dịch vụ'], '1.2': ['Kiểm tra cấu hình theo hợp đồng', 'Đối chiếu định mức công tác', 'Giữ quan hệ khách hàng khi điều chỉnh'], '2.1': ['Kiểm tra cấu hình theo hợp đồng'], '3.1': ['Lập bảng kê theo khách', 'Xuất bảng kê theo mẫu khách', 'Rà soát bảng kê'], '3.2': ['Đối soát bảng kê với hợp đồng', 'Rà soát bảng kê'], '3.3': ['Đối soát bảng kê với hợp đồng', 'Đối chiếu định mức công tác', 'Giữ quan hệ khách hàng khi điều chỉnh'], '3.4': ['Đối soát bảng kê với hợp đồng', 'Rà soát bảng kê'], '3.5': ['Gửi bảng kê và theo dõi duyệt'] };
const KIND_FOR_STEP = { extract: ['extract'], ctreview: ['review', 'config'], config: ['config'], activate: ['config'], build: ['build', 'review'], send: ['send'], approval: ['review'] };
const BASE_STAGES = () => {
  const st = (id, name, role, mode, cond, sla, o) => Object.assign({ id, name, role, mode, cond, sla, skills: [], reject: 'tra_truoc', duyet: 'any' }, o || {});
  return [
    { num: 1, name: 'Hợp đồng', trigger: 'Kế toán tải hợp đồng lên', output: 'tham số hợp đồng đã duyệt', steps: [st('1.1', 'Tải và kiểm tham số hợp đồng', 'ketoan', 'nguoi_va_agent', 'luon', '8', { locked: true, kind: 'extract' }), st('1.2', 'Duyệt tham số', 'hod', 'nguoi_va_agent', 'luon', '16', { approval: true, kind: 'ctreview' })] },
    { num: 2, name: 'Cấu hình hệ thống', trigger: 'tham số được duyệt', output: 'hợp đồng đang hiệu lực', steps: [st('2.1', 'Đặt cấu hình hệ thống, từng công ty một', 'admin', 'nguoi', 'luon', '8', { locked: true, modeLocked: true, kind: 'config' }), st('2.2', 'Đọc lại và kích hoạt hợp đồng', 'admin', 'nguoi', 'luon', '4', { locked: true, kind: 'activate' })] },
    { num: 3, name: 'Bảng kê', trigger: 'đến kỳ hoặc Kế toán tải raw', output: 'bảng kê gửi khách, khách phản hồi', steps: [st('3.1', 'Dựng bảng kê, xử lý cảnh báo, nộp', 'ketoan', 'nguoi_va_agent', 'luon', '8', { locked: true, kind: 'build' }), st('3.2', 'CAO duyệt', 'cao', 'nguoi_va_agent', 'luon', '8', { approval: true, modeLocked: true, locked: true }), st('3.3', 'Head of Demand duyệt', 'hod', 'nguoi_va_agent', 'luon', '8', { approval: true, modeLocked: true }), st('3.4', 'CEO duyệt', 'ceo', 'nguoi_va_agent', 'vuot_nguong', '24', { approval: true, modeLocked: true }), st('3.5', 'Gửi khách, theo dõi phản hồi', 'ketoan', 'nguoi', 'luon', '8', { locked: true, kind: 'send' })] }
  ];
};
const withSugg = (stages) => stages.map((g) => Object.assign({}, g, { steps: g.steps.map((b, i) => (b.skills || []).length || b.mode === 'nguoi' ? b : Object.assign({}, b, { skills: S.skills.filter((k) => k.status !== 'archived' && (SUGGEST[codeOf(g, i)] || []).includes(k.name)).map((k) => k.id) })) }));
const stagesOf = (wf) => (wf && wf.stages && wf.stages.length ? wf.stages : withSugg(BASE_STAGES()));
const codeOf = (stg, i) => stg.num + '.' + (i + 1);
const findStep = (wf, pred) => { for (const g of stagesOf(wf)) { const i = g.steps.findIndex((b) => pred(b, g)); if (i >= 0) return Object.assign({ code: codeOf(g, i), stage: g }, g.steps[i]); } return null; };
/* chuỗi duyệt chặng 3 theo các bước đã tuỳ biến */
function chainOf(wf, s) {
  const g = stagesOf(wf).find((x) => x.num === 3); if (!g) return [];
  const thr = (wf.options || {}).ceoThreshold || 2500000000; const tot = ((s && s.totals) || {}).total || 0;
  return g.steps.map((b, i) => Object.assign({ code: codeOf(g, i) }, b)).filter((b) => b.approval && b.role && (b.cond !== 'vuot_nguong' || tot > thr) && (b.cond !== 'canh_bao' || ((s && s.openErr) || 0) > 0));
}
const atRole = (s) => s.status === 'review' ? s.at : ({ submitted: 'cao', cao_ok: 'hod', hod_ok: 'ceo' })[s.status];
/* vai trò thật sự tham gia: có ít nhất một bước trong các chặng đã tuỳ biến */
const roleStepsOf = (wf, r) => { const out = []; stagesOf(wf).forEach((g) => g.steps.forEach((b, i) => { if (b.role === r) out.push(codeOf(g, i) + ' ' + (b.name || 'Bước chưa đặt tên')); })); return out; };
const usedRoles = (wf) => rolesOfWf(wf).filter((r) => roleStepsOf(wf, r.id).length);
const unusedRoles = (wf) => rolesOfWf(wf).filter((r) => !roleStepsOf(wf, r.id).length);
const ctStName = (c) => c && c.status === 'submitted' ? 'Chờ ' + (RNAME[ctRole(wfOf(c.wf))] || 'người duyệt') + ' duyệt' : CT_NAME[(c || {}).status];
const ctRole = (wf) => (findStep(wf, (x) => x.kind === 'ctreview') || {}).role || 'hod';
const ctCode = (wf) => (findStep(wf, (x) => x.kind === 'ctreview') || {}).code || '1.2';
const REVIEWING = ['review', 'submitted', 'cao_ok', 'hod_ok'];
const stName = (s) => REVIEWING.includes(s.status) ? 'Chờ ' + (RNAME[atRole(s)] || '') + ' duyệt' : ST_NAME[s.status];
const stTone = (s) => REVIEWING.includes(s.status) ? 'info' : ST_TONE[s.status];
const stepSkills = (wf, pred) => { const b = findStep(wf, pred); return b ? (b.skills || []).map((id) => S.skills.find((k) => k.id === id)).filter((k) => k && k.status !== 'archived') : []; };
const needsAgent = (wf, pred) => { const b = findStep(wf, pred); return !!b && b.mode !== 'nguoi'; };
function skillBlockStep(agent, kinds, extra, ctx) {
  const base = skillBlock(agent, kinds, ctx); const have = new Set(base.used.map((u) => u.id));
  const more = (extra || []).filter((k) => !have.has(k.id));
  if (!more.length) return base;
  const t = (base.text ? base.text.replace(/---\n$/, '') : '') + 'Skill gắn riêng cho bước này:\n' + more.map((k) => { const v = curV(k); return skText(k, v, refsOf(k, v), ctx).text; }).join('\n\n') + '\n---\n';
  return { text: t, used: base.used.concat(more.map((k) => skUsed(k, ctx))) };
}
function czErrors(wf) {
  const out = []; const hasSkills = S.skills.some((k) => k.status !== 'archived');
  stagesOf(wf).forEach((g) => g.steps.forEach((b, i) => {
    if (!String(b.name || '').trim()) out.push({ id: b.id, code: codeOf(g, i), t: 'chưa có tên' });
    else if (b.mode !== 'agent' && !b.role) out.push({ id: b.id, code: codeOf(g, i), t: 'có người nhưng chưa chọn vai trò' });
    else if (b.mode !== 'nguoi' && hasSkills && !(b.skills || []).length && !(roleAgent(wf, b.role) || {}).skills) out.push({ id: b.id, code: codeOf(g, i), t: 'có agent nhưng chưa chọn skill' });
  }));
  return out;
}
function vCustomize(wf) {
  const stages = stagesOf(wf); const all = stages.flatMap((g) => g.steps.map((b, i) => Object.assign({ code: codeOf(g, i), g }, b)));
  let sel = all.find((b) => b.id === S.draft['cz-sel']) || all.find((b) => b.id === '3.2') || all[0];
  if (!sel) return '<div class="empty">Workflow chưa còn bước nào. <span class="row" style="gap:8px">' + stages.map((g) => '<button class="btn" data-a="cz-add" data-v="' + g.num + '">Thêm bước vào chặng ' + g.num + '</button>').join('') + '<button class="btn ghost" data-a="cz-restore" data-id="' + wf.id + '">Khôi phục mẫu</button></span></div>';
  const cur = sel.g; const errs = czErrors(wf); const errIds = new Set(errs.map((e) => e.id));
  const base = withSugg(BASE_STAGES()); const baseSteps = base.flatMap((g) => g.steps);
  const changes = all.filter((b) => { const o = baseSteps.find((x) => x.id === b.id); return !o || JSON.stringify(['name', 'role', 'mode', 'cond', 'sla', 'reject', 'duyet'].map((k) => b[k])) !== JSON.stringify(['name', 'role', 'mode', 'cond', 'sla', 'reject', 'duyet'].map((k) => o[k])) || (b.skills || []).length; }).length + baseSteps.filter((o) => !all.some((b) => b.id === o.id)).length;
  const rolesUsed = new Set(all.filter((b) => b.mode !== 'agent').map((b) => b.role));
  const unused = ROLES.filter((r) => !rolesUsed.has(r.id) && (((wf.roles || {})[r.id] || {}).people || []).length);
  const bar = errs.length ? ['err', 'Có ' + errs.length + ' lỗi cần sửa.', 'Bước ' + errs[0].code + ' ' + errs[0].t + '.', errs[0].id, 'Tới bước đó'] : unused.length ? ['warn', 'Hợp lệ, ' + unused.length + ' cảnh báo.', 'Vai trò "' + unused.map((r) => r.name).join(', ') + '" đã có người nhưng chưa gắn với bước nào.', '', ''] : ['ok', 'Hợp lệ.', 'Không có lỗi hay cảnh báo. Bạn lưu được.', '', ''];
  const chip = (cls, t) => '<span class="' + cls + '">' + esc(t) + '</span>';
  const sk = (b) => (b.skills || []).map((id) => S.skills.find((k) => k.id === id)).filter(Boolean);
  const agentHint = (b) => { const ag = roleAgent(wf, b.role); return ag ? ag.name : 'agent mặc định'; };
  const nav = '<nav aria-label="Chặng và bước" class="card" style="padding:12px;gap:4px">' + stages.map((g) => '<div class="col" style="gap:2px"><span class="eyebrow" style="padding:8px 8px 4px">Chặng ' + g.num + ' · ' + esc(g.name) + '</span>' + g.steps.map((b, i) => { const on = b.id === sel.id; return '<button type="button" class="czrow' + (on ? ' on' : '') + '" data-a="cz-sel" data-v="' + esc(b.id) + '" aria-pressed="' + on + '"><span class="mono">' + codeOf(g, i) + '</span><span style="flex:1;text-align:left">' + esc(b.name || 'Bước chưa đặt tên') + '</span>' + (errIds.has(b.id) ? '<span class="dot" style="background:var(--color-content-negative)" title="Có lỗi"></span>' : '') + (b.mode !== 'agent' ? '<span class="dot" style="background:var(--color-action-theme-primary)" title="Người"></span>' : '') + (b.mode !== 'nguoi' ? '<span class="dot" style="background:var(--color-action-accent-primary)" title="Agent"></span>' : '') + '</button>'; }).join('') + '<button type="button" class="czrow add" data-a="cz-add" data-v="' + g.num + '">' + ic('plus', 's') + 'Thêm bước</button></div>').join('') + '<div class="sep" style="margin:8px 0"></div><span class="eyebrow" style="padding:0 8px">Vai trò</span><div class="row" style="gap:4px;padding:0 8px 8px">' + ['admin'].concat(rolesOfWf(wf).map((r) => r.id)).map((r) => { const cr = (wf.customRoles || []).some((x) => x.id === r); return chip(rolesUsed.has(r) ? 'chip-p' : 'chip-n', (RNAME[r] || r) + (rolesUsed.has(r) ? '' : ' · chưa dùng')) + (cr && !rolesUsed.has(r) ? '<button type="button" class="btn ghost sm" style="min-height:20px;padding:0 4px;margin-left:-4px" data-a="cz-role-del" data-v="' + esc(r) + '" aria-label="Xoá vai trò ' + esc(RNAME[r]) + '">×</button>' : ''); }).join('') + '</div><button type="button" class="czrow add" data-a="cz-role-new">' + ic('plus', 's') + 'Thêm vai trò</button></nav>';
  const diagram = '<section class="card" aria-label="Sơ đồ chặng" style="gap:0;align-items:stretch"><span class="eyebrow">Chặng ' + cur.num + ' · ' + esc(cur.name) + '</span><span class="row small muted" style="margin:6px 0 4px">' + ic('right', 's') + 'Kích hoạt: ' + esc(cur.trigger) + '</span>'
    + cur.steps.map((b, i) => { const on = b.id === sel.id; const er = errIds.has(b.id); const ss = sk(b); return '<span class="czline"></span><button type="button" class="czcard" data-a="cz-sel" data-v="' + esc(b.id) + '" style="' + (on ? 'border:2px solid var(--color-border-primary,var(--color-action-theme-primary))' : er ? 'border:1px solid var(--color-border-negative)' : '') + '"><span class="row" style="gap:8px"><span class="mono">' + codeOf(cur, i) + '</span><b style="flex:1;text-align:left">' + esc(b.name || 'Bước chưa đặt tên') + '</b>' + (/^n/.test(b.id) ? tag('Mới', 'ai') : '') + (b.locked ? ic('lock', 's muted') : '') + '</span><span class="row" style="gap:4px">' + (b.mode !== 'agent' ? chip('chip-p', CZ_ROLE[b.role] || 'Chưa có vai trò') : '') + (b.mode !== 'nguoi' ? (ss.length ? ss.map((k) => '<span class="chip-a">' + ic('spark', 's') + esc(k.name) + '</span>').join('') : '<span class="chip-a">' + ic('spark', 's') + esc(agentHint(b)) + '</span>') : '') + (er ? chip('chip-n', 'Chưa chọn skill') : '') + chip('chip-n', (CZ_COND.find((c) => c[0] === b.cond) || [, 'Luôn chạy'])[1] + ' · SLA ' + (b.sla || '–') + 'h') + '</span></button>'; }).join('')
    + '<span class="czline"></span><span class="row small muted">' + ic('check', 's') + 'Đầu ra: ' + esc(cur.output) + '</span></section>';
  const roleOpts = [['admin', CZ_ROLE.admin]].concat(rolesOfWf(wf).map((r) => [r.id, r.name])).map(([k, l]) => '<option value="' + esc(k) + '"' + (sel.role === k ? ' selected' : '') + '>' + esc(l) + '</option>').join('') + '<option value="__new">+ Tạo vai trò mới…</option>';
  const sugg = SUGGEST[sel.code] || [];
  const live = S.skills.filter((k) => k.status !== 'archived');
  const showAll = S.draft['cz-all']; const pickable = live.filter((k) => showAll || (sel.skills || []).includes(k.id) || sugg.includes(k.name) || (k.kind || 'general') === 'general' || (KIND_FOR_STEP[sel.approval ? 'approval' : (sel.kind || 'approval')] || ['review']).includes(k.kind));
  const panel = '<aside class="card" aria-label="Thuộc tính bước" style="gap:14px"><div class="col" style="gap:2px"><span class="small muted">Bước ' + sel.code + ' · ' + esc(cur.name) + '</span><h2>' + esc(sel.name || 'Bước chưa đặt tên') + '</h2></div>'
    + '<label class="f">Tên bước<input type="text" id="cz-name-' + esc(sel.id) + '" data-czf="name" data-id="' + esc(sel.id) + '" value="' + esc(dv('cz-name-' + sel.id, sel.name)) + '"></label>'
    + posField(cur, sel)
    + '<div class="col" style="gap:8px"><span class="b row" style="gap:6px">Chế độ' + (sel.modeLocked ? tag('Mẫu khoá') : '') + '</span><div class="czseg">' + CZ_MODES.map(([k, l]) => { const on = sel.mode === k; const dis = sel.modeLocked && !on; return '<button type="button" data-a="cz-set" data-f="mode" data-v="' + k + '" data-id="' + esc(sel.id) + '" class="' + (on ? 'on' : '') + '"' + (dis ? ' disabled' : '') + ' aria-pressed="' + on + '">' + l + '</button>'; }).join('') + '</div>' + (sel.modeLocked ? '<span class="small muted">' + (sel.kind === 'config' ? 'Chạm hệ thống ngoài luôn do người làm.' : 'Bước duyệt bảng kê phải có cả người và agent.') + '</span>' : '') + '</div>'
    + (sel.mode !== 'agent' ? '<label class="f">Vai trò<select data-czf="role" data-id="' + esc(sel.id) + '">' + roleOpts + '</select></label>' : '')
    + '<div class="col" style="gap:8px"><span class="row"><span class="b">Skill của bước</span><span class="sp small muted">Đã chọn ' + (sel.skills || []).length + '</span></span>'
    + (sel.mode === 'nguoi' ? '<span class="small muted">Bước chỉ có người. Chọn một skill sẽ chuyển bước sang Người + agent.</span>' : '<span class="small muted">Cộng thêm vào skill sẵn có của ' + esc(roleAgent(wf, sel.role) ? roleAgent(wf, sel.role).name : 'agent mặc định của vai trò') + ' khi chạy bước này.</span>')
    + (live.length ? '<div class="col" style="gap:6px" role="group" aria-label="Chọn skill">' + pickable.map((k) => { const on = (sel.skills || []).includes(k.id); return '<button type="button" class="czsk' + (on ? ' on' : '') + '" data-a="cz-skill" data-id="' + esc(sel.id) + '" data-k="' + esc(k.id) + '" aria-pressed="' + on + '"><span class="box">' + (on ? ic('check', 's') : '') + '</span><span class="col" style="gap:2px;flex:1;text-align:left"><b>' + esc(k.name) + (sugg.includes(k.name) ? ' <span class="chip-p" style="font-weight:500">Mẫu gợi ý</span>' : '') + '</b><span class="small muted">' + esc(k.desc || '') + '</span><span class="small muted">v' + (k.current || 0) + ' · ' + esc(SK_KIND[k.kind] || 'Chung') + ' · Chỉ đọc</span></span></button>'; }).join('') + '</div><button type="button" class="btn ghost sm" data-a="tg" data-k="cz-all">' + (showAll ? 'Chỉ hiện skill hợp bước này' : 'Hiện tất cả skill') + '</button>' : '<div class="alert ai small">Công ty chưa có skill. <button class="btn sm ai" data-a="seed-starter">Tạo bộ khởi đầu</button></div>') + '</div>'
    + (sel.approval ? '<label class="f">Kiểu duyệt<select data-czf="duyet" data-id="' + esc(sel.id) + '">' + CZ_DUYET.map(([k, l]) => '<option value="' + k + '"' + ((sel.duyet || 'any') === k ? ' selected' : '') + '>' + l + '</option>').join('') + '</select></label>' : '')
    + '<label class="f">Chạy khi<select data-czf="cond" data-id="' + esc(sel.id) + '">' + CZ_COND.map(([k, l]) => '<option value="' + k + '"' + ((sel.cond || 'luon') === k ? ' selected' : '') + '>' + l + '</option>').join('') + '</select></label>'
    + (sel.cond === 'vuot_nguong' ? '<label class="f">Ngưỡng tổng bảng kê (đ)<input type="text" inputmode="numeric" id="cz-thr" data-czthr="1" value="' + esc(dv('cz-thr', vnd((wf.options || {}).ceoThreshold || 2500000000))) + '"></label>' : '')
    + '<div class="g2" style="gap:12px"><label class="f">SLA (giờ)<input type="number" min="1" id="cz-sla-' + esc(sel.id) + '" data-czf="sla" data-id="' + esc(sel.id) + '" value="' + esc(dv('cz-sla-' + sel.id, sel.sla || '')) + '"></label>' + (sel.approval ? '<label class="f">Khi từ chối<select data-czf="reject" data-id="' + esc(sel.id) + '">' + CZ_REJECT.map(([k, l]) => '<option value="' + k + '"' + ((sel.reject || 'tra_truoc') === k ? ' selected' : '') + '>' + l + '</option>').join('') + '</select></label>' : '<span></span>') + '</div>'
    + (sel.locked ? '<span class="small muted">Bước gốc của mẫu. ' + esc(LOCK_NOTE[sel.kind] || '') + ' Doanh nghiệp không cần thì xoá được.</span>' : '') + '<button class="btn dan" data-a="cz-del" data-id="' + esc(sel.id) + '">Xoá bước</button></aside>';
  return '<div class="row" style="align-items:flex-end"><div class="col" style="gap:4px"><h1>Tuỳ biến workflow</h1><span class="sub">Sửa bước trong từng chặng. Ba chặng giữ nguyên vì gắn với hệ thống hiện có.</span></div><span class="sp"></span><button class="btn ghost" data-a="cz-restore" data-id="' + wf.id + '"' + (changes ? '' : ' disabled') + '>Khôi phục mẫu</button><span class="small muted">So với mẫu gốc · <b>' + changes + '</b> thay đổi</span></div>'
    + '<div role="status" class="alert ' + bar[0] + ' row" style="gap:8px">' + ic(bar[0] === 'ok' ? 'check' : 'info', 's') + '<span style="flex:1"><b>' + esc(bar[1]) + '</b> ' + esc(bar[2]) + '</span>' + (bar[3] ? '<button class="btn sm ghost" data-a="cz-sel" data-v="' + esc(bar[3]) + '">' + esc(bar[4]) + '</button>' : '') + '</div>'
    + '<div class="czgrid">' + nav + diagram + panel + '</div>';
}
/* vị trí bước: chỉ bước không khoá mới dời được; bước khoá giữ thứ tự của mẫu, không đứng trước bước đầu khoá hay sau bước gửi khách */
const posOpts = (g, b) => { const idx = g.steps.findIndex((x) => x.id === b.id); const rest = g.steps.filter((x) => x.id !== b.id); const firstLocked = rest.findIndex((x) => x.locked && (x.kind === 'build' || x.kind === 'extract' || x.kind === 'config')); const out = []; rest.forEach((x, i) => { if (i < firstLocked) return; if (x.kind === 'send') return; out.push({ after: x.id, label: 'Sau ' + codeOf(g, g.steps.indexOf(x)) + ' · ' + (x.name || 'Bước chưa đặt tên'), cur: idx > 0 && g.steps[idx - 1].id === x.id }); }); return out; };
function posField(g, b) {
  const i = g.steps.findIndex((x) => x.id === b.id);
  if (b.locked) return '<div class="col" style="gap:4px"><span class="b">Vị trí</span><span class="small muted">' + ic('lock', 's') + ' Bước ' + codeOf(g, i) + ' giữ vị trí của mẫu. Dời các bước khác quanh nó.</span></div>';
  const opts = posOpts(g, b); const canUp = opts.some((o, k) => opts[k + 1] && opts[k + 1].cur) || false; const curK = opts.findIndex((o) => o.cur);
  return '<div class="col" style="gap:6px"><span class="b">Vị trí trong chặng ' + g.num + '</span><div class="row" style="gap:6px"><select data-czmove="' + esc(b.id) + '" aria-label="Đặt bước sau" style="flex:1">' + opts.map((o) => '<option value="' + esc(o.after) + '"' + (o.cur ? ' selected' : '') + '>' + esc(o.label) + '</option>').join('') + '</select>'
    + '<button type="button" class="btn sm ghost" data-a="cz-mv" data-id="' + esc(b.id) + '" data-v="-1" aria-label="Dời lên"' + (curK > 0 ? '' : ' disabled') + '>↑</button><button type="button" class="btn sm ghost" data-a="cz-mv" data-id="' + esc(b.id) + '" data-v="1" aria-label="Dời xuống"' + (curK >= 0 && curK < opts.length - 1 ? '' : ' disabled') + '>↓</button></div><span class="small muted">Mã bước đổi theo vị trí. Thứ tự các bước duyệt ở chặng 3 là thứ tự trình duyệt.</span></div>';
}
const czMove = async (wf, id, after) => { await czSave(wf, (st) => st.forEach((g) => { const i = g.steps.findIndex((x) => x.id === id); if (i < 0) return; const [b] = g.steps.splice(i, 1); const j = g.steps.findIndex((x) => x.id === after); g.steps.splice(j + 1, 0, b); })); logEv(wf.id, 'dời bước', id); };
A['cz-mv'] = async (d) => { const wf = wfOf(route()[1]); const g = stagesOf(wf).find((x) => x.steps.some((b) => b.id === d.id)); const opts = posOpts(g, g.steps.find((b) => b.id === d.id)); const k = opts.findIndex((o) => o.cur) + (+d.v); if (opts[k]) await czMove(wf, d.id, opts[k].after); };
async function czNewRole(wf, stepId) {
  const name = String(await ask('Thêm vai trò', 'Tên vai trò (ví dụ: Account Manager, Kế toán trưởng)', { btn: 'Thêm' }) || '').trim(); if (!name) return null;
  if (rolesOfWf(wf).some((r) => C.norm(r.name) === C.norm(name)) || C.norm(name) === C.norm(CZ_ROLE.admin)) { toast('Đã có vai trò "' + name + '"'); return null; }
  const id = 'vt' + rid().slice(0, 6); const customRoles = (wf.customRoles || []).concat([{ id, name, createdAt: nowISO() }]);
  const roles = JSON.parse(JSON.stringify(wf.roles || {})); roles[id] = { mode: 'chon_ngay', model: 'sonnet', people: [] };
  const up = { customRoles, roles };
  if (stepId) { const stages = JSON.parse(JSON.stringify(stagesOf(wf))); czEach(stages, stepId, (b) => { b.role = id; }); up.stages = stages; }
  await save('workflows/' + wf.id, up, true); logEv(wf.id, 'thêm vai trò', name); toast('Đã thêm vai trò ' + name + (stepId ? ' và gắn vào bước' : ''));
  return id;
}
A['cz-role-new'] = async () => { const wf = wfOf(route()[1]); await czNewRole(wf, null); };
A['cz-role-del'] = async (d) => { const wf = wfOf(route()[1]); if (roleStepsOf(wf, d.v).length) return toast('Vai trò còn gắn với bước, đổi bước sang vai trò khác trước'); const roles = JSON.parse(JSON.stringify(wf.roles || {})); delete roles[d.v]; await save('workflows/' + wf.id, { customRoles: (wf.customRoles || []).filter((r) => r.id !== d.v), roles }, true); logEv(wf.id, 'xoá vai trò', RNAME[d.v] || d.v); };
const czSave = async (wf, fn) => { const stages = JSON.parse(JSON.stringify(stagesOf(wf))); fn(stages); await save('workflows/' + wf.id, { stages }, true); };
const czEach = (stages, id, fn) => stages.forEach((g) => g.steps.forEach((b) => { if (b.id === id) fn(b, g); }));
A['cz-sel'] = (d) => { S.draft['cz-sel'] = d.v; render(); };
A['cz-set'] = async (d) => { const wf = wfOf(route()[1]); await czSave(wf, (st) => czEach(st, d.id, (b) => { b[d.f] = d.v; })); };
A['cz-skill'] = async (d) => { const wf = wfOf(route()[1]); await czSave(wf, (st) => czEach(st, d.id, (b) => { const s = new Set(b.skills || []); if (s.has(d.k)) s.delete(d.k); else { s.add(d.k); if (b.mode === 'nguoi' && !b.modeLocked) b.mode = 'nguoi_va_agent'; } b.skills = [...s]; })); };
A['cz-add'] = async (d) => { const wf = wfOf(route()[1]); const id = 'n' + rid().slice(0, 6); await czSave(wf, (st) => { const g = st.find((x) => x.num === +d.v); const last = g.steps[g.steps.length - 1]; const nb = { id, name: 'Bước mới', role: 'ketoan', mode: 'nguoi', cond: 'luon', sla: '8', skills: [], reject: 'tra_truoc', duyet: 'any', approval: g.num !== 2 }; const si = g.steps.findIndex((x) => x.id === S.draft['cz-sel']); if (si >= 0 && g.steps[si].kind !== 'send') g.steps.splice(si + 1, 0, nb); else if (last && last.locked && last.kind === 'send') g.steps.splice(g.steps.length - 1, 0, nb); else g.steps.push(nb); }); S.draft['cz-sel'] = id; logEv(wf.id, 'thêm bước', 'chặng ' + d.v); };
A['cz-del'] = async (d) => {
  const wf = wfOf(route()[1]); const b = findStep(wf, (x) => x.id === d.id); if (!b) return;
  const wait = b.approval && b.role ? S.sts.filter((s) => s.wf === wf.id && REVIEWING.includes(s.status) && atRole(s) === b.role).length : 0;
  const msg = (b.locked ? (LOCK_NOTE[b.kind] || 'Đây là bước gốc của mẫu.') + ' ' : '') + (wait ? wait + ' bảng kê đang chờ bước này sẽ chuyển sang bước duyệt kế tiếp. ' : '') + 'Lý do xoá (không bắt buộc, ghi vào nhật ký)';
  const n = await ask('Xoá bước ' + b.code + ' · ' + (b.name || 'Bước chưa đặt tên'), msg, { btn: 'Xoá bước', optional: true }); if (n == null) return;
  await czSave(wf, (st) => st.forEach((g) => { g.steps = g.steps.filter((x) => x.id !== d.id); })); S.draft['cz-sel'] = ''; logEv(wf.id, 'xoá bước ' + b.code, (b.name || '') + (n ? ' · ' + n : ''));
};
A['cz-restore'] = async (d) => { const wf = wfOf(d.id); const n = await ask('Khôi phục mẫu gốc', 'Mọi bước tuỳ biến sẽ mất. Lý do', { btn: 'Khôi phục' }); if (!n) return; await save('workflows/' + wf.id, { stages: withSugg(BASE_STAGES()) }, true); S.draft['cz-sel'] = ''; logEv(wf.id, 'khôi phục mẫu', n); };
document.addEventListener('change', (e) => {
  const t = e.target; const wf = wfOf(route()[1]); if (!wf) return;
  if (t.dataset.czf === 'role' && t.value === '__new') { czNewRole(wf, t.dataset.id).then((id) => { if (!id) render(); }); return; }
  if (t.dataset.czf) { const f = t.dataset.czf; const v = f === 'sla' ? String(Math.max(1, parseInt(t.value, 10) || 1)) : t.value.trim(); czSave(wf, (st) => czEach(st, t.dataset.id, (b) => { b[f] = v; })).then(() => { delete S.draft['cz-name-' + t.dataset.id]; delete S.draft['cz-sla-' + t.dataset.id]; }); }
  if (t.dataset.czmove) czMove(wf, t.dataset.czmove, t.value);
  if (t.dataset.czthr) { const o = Object.assign({}, wf.options || {}, { ceoThreshold: C.num(t.value) || 2500000000 }); save('workflows/' + wf.id, { options: o }, true).then(() => delete S.draft['cz-thr']); }
});

/* hệ quả khi xoá bước gốc của mẫu */
const LOCK_NOTE = { extract: 'Xoá thì Kế toán vẫn tải hợp đồng và nhập tham số, chỉ bỏ bước kiểm tham số có SLA riêng.', ctreview: 'Xoá thì tham số Kế toán nộp được duyệt luôn, không qua người duyệt.', config: 'Xoá cả bước đặt cấu hình và bước kích hoạt thì hợp đồng duyệt xong là hiệu lực ngay.', activate: 'Xoá cả bước đặt cấu hình và bước kích hoạt thì hợp đồng duyệt xong là hiệu lực ngay.', build: 'Xoá thì Kế toán vẫn dựng và nộp bảng kê, chỉ bỏ yêu cầu agent rà trước khi nộp.', send: 'Xoá thì bảng kê duyệt xong vẫn gửi khách ở tab Gửi khách, chỉ bỏ SLA của bước gửi.' };
/* người thiết lập: sửa bước, gán người và agent, đặt cấu hình, giữ tạm vai trò trống */
function adminEditor(wf) {
  const ids = [wf.createdBy].concat(wf.admins || []).filter((v, i, a) => v && a.indexOf(v) === i); const ems = wf.adminEmails || [];
  const res = (S.draft['srch-admin-res'] || []).filter((h) => !ids.includes(h.id)); const meIn = S.me && ids.includes(S.me.id);
  const n = ids.length + ems.length;
  return '<section class="card"><div class="row"><h2>Người thiết lập</h2>' + tag('Quản trị workflow', 'info') + '<span class="small muted sp">Sửa bước, gán người và agent, đặt cấu hình hệ thống, giữ tạm vai trò trống</span></div>'
    + '<div class="row">' + ids.map((u) => '<span class="badge badge-primary" style="padding:4px ' + (u === wf.createdBy ? '10px' : '4px') + ' 4px 10px">' + esc(pname(u)) + (S.me && u === S.me.id ? ' (bạn)' : '') + (u === wf.createdBy ? ' · người tạo' : (n > 1 ? '<button class="btn ghost sm" style="min-height:20px;padding:0 4px" aria-label="Bỏ ' + esc(pname(u)) + '" data-a="adm-rm" data-id="' + wf.id + '" data-uid="' + esc(u) + '">×</button>' : '')) + '</span>').join('') + ems.map((e) => '<span class="badge badge-primary" style="padding:4px 4px 4px 10px">' + esc(e) + ' (mời)<button class="btn ghost sm" style="min-height:20px;padding:0 4px" aria-label="Bỏ ' + esc(e) + '" data-a="adm-rm" data-id="' + wf.id + '" data-em="' + esc(e) + '">×</button></span>').join('') + '</div>'
    + (S.me && !meIn ? '<div class="alert info row" style="gap:8px"><span style="flex:1">Tài khoản đang mở (<b>' + esc(S.me.name || 'bạn') + '</b>) chưa có tên trong danh sách người thiết lập của workflow này.</span><button class="btn pri sm" data-a="adm-add" data-id="' + wf.id + '" data-uid="' + esc(S.me.id) + '" data-name="' + esc(S.me.name || '') + '">Thêm tôi</button></div>' : '')
    + '<div class="g2"><label class="f">Thêm người có sẵn trong công ty<input type="search" id="srch-admin" placeholder="Tìm theo tên" value="' + esc(dv('srch-admin', '')) + '" data-search="admin"></label><label class="f">Hoặc mời qua email<span class="row" style="gap:8px"><input type="email" id="em-admin" placeholder="ten@congty.vn" value="' + esc(dv('em-admin', '')) + '" style="flex:1"><button class="btn sm" data-a="adm-email" data-id="' + wf.id + '">Mời</button></span></label></div>'
    + (res.length ? '<div class="list">' + res.map((h) => '<div class="row"><span class="av sm" style="background:' + colorOf(h.id) + '">' + esc((h.name || '?').slice(0, 2).toUpperCase()) + '</span><span style="flex:1">' + esc(h.name || 'Thành viên') + '</span><button class="btn sm" data-a="adm-add" data-id="' + wf.id + '" data-uid="' + esc(h.id) + '" data-name="' + esc(h.name || '') + '">Thêm</button></div>').join('') + '</div>' : '')
    + '</section>';
}
A['adm-add'] = async (d) => { const wf = wfOf(d.id); if (!wf || !isAdmin(wf)) return toast('Chỉ người thiết lập mới thêm được người thiết lập'); const admins = wf.admins || []; if (!admins.includes(d.uid)) await save('workflows/' + wf.id, { admins: admins.concat([d.uid]) }, true); if (d.name) S.prof[d.uid] = S.prof[d.uid] || { name: d.name }; S.draft['srch-admin-res'] = []; S.draft['srch-admin'] = ''; needProfiles([d.uid]); logEv(wf.id, 'thêm người thiết lập', d.name || pname(d.uid)); toast('Đã thêm ' + (d.name || pname(d.uid)) + ' làm người thiết lập'); };
A['adm-email'] = async (d) => { const wf = wfOf(d.id); if (!wf || !isAdmin(wf)) return toast('Chỉ người thiết lập mới mời được'); const em = String(S.draft['em-admin'] || '').trim().toLowerCase(); if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(em)) return toast('Email chưa hợp lệ'); const ems = wf.adminEmails || []; if (!ems.includes(em)) await save('workflows/' + wf.id, { adminEmails: ems.concat([em]) }, true); S.draft['em-admin'] = ''; logEv(wf.id, 'mời người thiết lập', em); toast('Đã mời. Mở trang bằng tài khoản có email ' + em + ' sẽ có quyền thiết lập.'); };
A['adm-rm'] = async (d) => { const wf = wfOf(d.id); if (!wf || !isAdmin(wf)) return; if (d.uid === wf.createdBy) return toast('Không bỏ được người tạo workflow'); const admins = (wf.admins || []).filter((u) => u !== d.uid); const ems = (wf.adminEmails || []).filter((e) => e !== d.em); if (([wf.createdBy].concat(admins).filter(Boolean).length + ems.length) < 1) return toast('Workflow cần ít nhất một người thiết lập'); await save('workflows/' + wf.id, { admins, adminEmails: ems }, true); logEv(wf.id, 'bỏ người thiết lập', d.em || pname(d.uid)); };

/* ================= chat với agent trên màn đang làm =================
   Agent của vai trò đang làm đọc bảng kê / hợp đồng đang mở, tra bằng công cụ, trả lời. Không tự sửa dữ liệu. */
const CHATS = {};
const CHAT_SUG = {
  ketoan: ['Tóm tắt bảng kê này và những điểm mình cần xử lý trước khi nộp', 'Tổng bảng kê khớp với raw trong kỳ chưa? Lệch ở đâu?', 'Những dòng nào nên loại, vì sao?', 'Kiểm giúp giá phòng so với định mức theo chức danh'],
  _ap: ['Tóm tắt rủi ro của bảng kê này trước khi mình duyệt', 'Các dòng bị loại có lý do hợp lệ không?', 'Phòng ban nào chi nhiều nhất kỳ này?', 'Có gì khác thường so với hợp đồng không?'],
  _ct: ['Tham số nào độ tin cậy thấp, cần mình đối chiếu trang nào?', 'Kỳ bảng kê thực tế có khớp hợp đồng không?', 'Tóm tắt điều khoản thanh toán và thời hạn phản hồi', 'Định mức phòng theo chức danh là bao nhiêu?']
};
const TOOL_VI = { tim_dong: 'tìm dòng', xem_dong: 'xem dòng', tong_theo: 'cộng theo nhóm', xem_kiem_tra: 'xem máy kiểm', xem_raw: 'xem raw', dem_gia_tri: 'đếm giá trị raw', xem_dong_raw: 'xem dòng raw', xem_mau: 'xem file mẫu', chay_thu: 'chạy thử kế hoạch' };
const fmtMd = (t) => esc(t).replace(/\*\*([^*\n]+)\*\*/g, '<b>$1</b>').replace(/`([^`\n]+)`/g, '<span class="mono">$1</span>').replace(/\n/g, '<br>');
function chatCtx() {
  const [r, id] = route(); if (!S.me || !id) return null;
  if (r === 'st') { const s = stOf(id); const wf = s && wfOf(s.wf); if (!wf) return null; const role = S.acting && canAct(wf, S.acting) ? S.acting : 'ketoan'; return { kind: 'st', id, wf, role, key: 'st-' + id + '-' + S.me.id + '-' + role, title: 'bảng kê ' + stLabel(s) + ' (' + stName(s) + ')' }; }
  if (r === 'ct') { const ct = ctOf(id); const wf = ct && wfOf(ct.wf); if (!wf) return null; const role = S.acting && canAct(wf, S.acting) ? S.acting : 'ketoan'; return { kind: 'ct', id, wf, role, key: 'ct-' + id + '-' + S.me.id + '-' + role, title: 'hợp đồng ' + ctName(ct) + ' (' + (ctStName(ct) || ct.status) + ')' }; }
  return null;
}
function chatAgentOf(c) {
  const AG = roleAgent(c.wf, c.role); const m = agentOf(c.wf, c.role) || MODELS[1];
  const name = AG ? AG.name : (((ROLES.find((x) => x.id === c.role) || {}).agent) || 'Agent hỗ trợ');
  const kinds = c.kind === 'ct' ? ['extract', 'review', 'config', 'general'] : c.role === 'ketoan' ? ['build', 'review', 'general'] : ['review', 'general'];
  const pred = c.kind === 'ct' ? (x) => x.role === c.role && ['extract', 'ctreview', 'config', 'activate'].includes(x.kind) : c.role === 'ketoan' ? (x) => x.kind === 'build' : (x, g) => x.approval && x.role === c.role && g.num === 3;
  return { AG, m, name, kinds, pred };
}
const chatBtn = () => S.draft['chat-open'] ? '' : '<button class="btn ai sp" data-a="chat-open">' + ic('spark', 's') + 'Chat với agent</button>';
function stChatContext(c) {
  const s = stOf(c.id); const X = stState(s); const L = [];
  L.push('Khách: ' + (s.customerName || '') + ' (mã ' + (s.code || '') + '), hợp đồng ' + (s.contractNo || '') + '. Kỳ ' + dshow(s.from) + '–' + dshow(s.to) + '. Trạng thái: ' + stName(s) + '. Bản ' + (s.version || 1) + '.');
  if (X.empty) L.push('Bảng kê chưa có dòng (chưa tải raw hoặc chưa dựng xong).' + (s.buildError ? ' Lần dựng trước lỗi: ' + s.buildError.msg : ''));
  else {
    L.push('Tổng (đ, gồm VAT): ' + JSON.stringify(X.T));
    L.push('Tham số hợp đồng: ' + JSON.stringify(X.p));
    L.push('Máy kiểm: ' + (X.checks.map((ck) => ck.id + ' · ' + ck.label + ' (' + (ck.sev === 'error' ? 'lỗi' : 'cảnh báo') + '): ' + ck.rows.length + ' dòng' + ((s.acks || {})[ck.id] ? ', đã xác nhận' : '')).join('; ') || 'không có lỗi hay cảnh báo'));
    const rn = Object.entries(X.rn); if (rn.length) L.push('Người đã xử lý dòng: ' + rn.slice(0, 40).map(([k, v]) => k + ' ' + (v.act === 'exclude' ? 'loại' : 'giữ') + ' (' + v.note + ')').join('; '));
    L.push('Chốt chặn nộp/duyệt hiện tại: ' + X.openErr + ' dòng lỗi chưa xử lý, ' + X.openWarn + ' nhóm cảnh báo chưa xác nhận.');
  }
  if (s.build) L.push('Agent kế toán đã dựng bảng kê (lần ' + s.build.n + ', ' + s.build.model + '). Kết quả lọc raw: ' + JSON.stringify(s.build.summary || {}).slice(0, 4000) + '\nCâu hỏi agent để lại: ' + ((s.build.questions || []).join(' | ') || 'không có') + '\nGhi chú lập bảng kê: ' + String(s.build.note || '').slice(0, 3000));
  const rv = Object.entries(s.reviews || {}); if (rv.length) L.push('Agent đã rà soát: ' + rv.map(([r, x]) => (RNAME[r] || r) + ': ' + x.summary + ' | ' + (x.findings || []).map((f) => f.title + (f.rowIds && f.rowIds.length ? ' [' + f.rowIds.slice(0, 8).join(',') + ']' : '') + (f.decision ? ' → người ' + (f.decision.v === 'agree' ? 'đồng ý' : 'không đồng ý: ' + f.decision.note) : ' → chưa quyết')).join('; ')).join('\n'));
  if ((s.approvals || []).length) L.push('Lịch sử duyệt: ' + s.approvals.map((a) => (RNAME[a.role] || a.role) + ' ' + a.act + (a.note ? ' (' + a.note + ')' : '')).join('; '));
  if (s.returnNote) L.push('Lý do bị trả về gần nhất: ' + s.returnNote);
  if (s.response) L.push('Phản hồi của khách: ' + (ST_NAME[s.response.kind] || s.response.kind) + (s.response.note ? ': ' + s.response.note : ''));
  L.push(S.raw[c.id] ? 'File raw của kỳ đang mở trong phiên: tra được bằng các công cụ xem_raw, dem_gia_tri, xem_dong_raw.' : 'File raw không mở trong phiên này: chỉ tra được các dòng đã dựng. Muốn so với raw thì người tải lại raw.');
  return L.join('\n');
}
function stChatTools(c) {
  const s = stOf(c.id); const X = stState(s); const out = [];
  if (!X.empty) {
    const Ln = X.L; const F = C.FI, H = C.HI; const I = (id) => (id[0] === 'f' ? F : H);
    const rowsOf = (k) => { const f = Ln.flights.map((r, i) => ['f' + i, r]); const h = Ln.hotels.map((r, i) => ['h' + i, r]); return k === 'f' ? f : k === 'h' ? h : f.concat(h); };
    const amt = (id, r) => C.num(r[I(id)['Tổng thành tiền']]);
    const brief = (id, r) => { const J = I(id); const isF = id[0] === 'f'; return { id, ngay: r[J['Ngày giao dịch']], khach: r[J['Họ và tên Khách']], chucDanh: r[J['Chức danh hành khách']] || undefined, phongBan: r[J['Phòng ban']] || undefined, dichVu: isF ? r[J['Tên dịch vụ (Hành trình)']] : r[J['Tên khách sạn']], soTien: amt(id, r), ghiChu: r[J['Ghi chú']] || undefined, xuLy: X.rn[id] ? (X.rn[id].act === 'exclude' ? 'đã loại' : 'giữ') + ': ' + X.rn[id].note : undefined }; };
    const full = (id) => { const isF = id[0] === 'f'; const i = +id.slice(1); const fr = (isF ? Ln.fullF : Ln.fullH) || []; if (fr[i]) return fr[i]; const r = (isF ? Ln.flights : Ln.hotels)[i]; if (!r) return null; const cols = isF ? C.FLIGHT_COLS : C.HOTEL_COLS; return Object.fromEntries(cols.map((k, j) => [k, r[j]])); };
    out.push(
      { name: 'tim_dong', description: 'Tìm dòng trong bảng kê đã dựng (f = vé máy bay, h = khách sạn, all = cả hai) theo chữ: tên khách, phòng ban, số vé, khách sạn, ghi chú… Bỏ trống q để lấy đầu danh sách. Trả số dòng khớp, tổng tiền các dòng khớp chưa bị loại và tối đa 25 dòng tóm tắt.', inputSchema: { type: 'object', properties: { kind: { type: 'string', enum: ['f', 'h', 'all'] }, q: { type: 'string' }, limit: { type: 'number' } } },
        execute: (a) => { const q = C.norm(a.q || ''); const m = rowsOf(a.kind || 'all').filter(([, r]) => !q || C.norm(r.join(' ')).includes(q)); return { matched: m.length, sumKept: Math.round(m.filter(([id]) => !X.ex[id]).reduce((t, [id, r]) => t + amt(id, r), 0)), rows: m.slice(0, Math.min(25, a.limit || 15)).map(([id, r]) => brief(id, r)) }; } },
      { name: 'xem_dong', description: 'Xem đầy đủ các cột của một dòng bảng kê theo mã (ví dụ f12, h3), kèm xử lý của người nếu có.', inputSchema: { type: 'object', properties: { id: { type: 'string' } }, required: ['id'] },
        execute: (a) => { const id = String(a.id || ''); const r = /^[fh]\d+$/.test(id) ? full(id) : null; return r ? { id, row: r, xuLy: X.rn[id] || null } : { error: 'Không có dòng ' + id }; } },
      { name: 'tong_theo', description: 'Cộng tiền các dòng chưa bị loại theo một cột, ví dụ Phòng ban, Họ và tên Khách, Chức danh hành khách, Tên khách sạn, Hạng ghế chuyến đi, Nội địa/Quốc tế. Trả tối đa 30 nhóm lớn nhất.', inputSchema: { type: 'object', properties: { kind: { type: 'string', enum: ['f', 'h', 'all'] }, column: { type: 'string' } }, required: ['column'] },
        execute: (a) => { const g = {}; rowsOf(a.kind || 'all').forEach(([id, r]) => { if (X.ex[id]) return; const j = I(id)[a.column]; const v = j == null ? '(không có cột này)' : String(r[j] == null || r[j] === '' ? '(trống)' : r[j]); const o = g[v] || (g[v] = { nhom: v, dong: 0, tien: 0 }); o.dong++; o.tien += amt(id, r); }); return { groups: Object.values(g).sort((x, y) => y.tien - x.tien).slice(0, 30).map((o) => Object.assign(o, { tien: Math.round(o.tien) })) }; } },
      { name: 'xem_kiem_tra', description: 'Xem kết quả máy kiểm: từng nhóm lỗi, cảnh báo và các dòng (mã dòng, lý do). Có thể lọc theo mã nhóm.', inputSchema: { type: 'object', properties: { id: { type: 'string' } } },
        execute: (a) => ({ checks: X.checks.filter((ck) => !a.id || ck.id === a.id).map((ck) => ({ id: ck.id, label: ck.label, muc: ck.sev, daXacNhan: !!(s.acks || {})[ck.id], rows: ck.rows.slice(0, 40).map((r) => ({ id: r.id, why: r.why, xuLy: r.id && X.rn[r.id] ? X.rn[r.id].act : undefined })) })) }) }
    );
  }
  if (S.raw[c.id]) rawTools(c.id, s).forEach((t) => out.push(Object.assign({}, t, { name: t.name === 'xem_dong' ? 'xem_dong_raw' : t.name })));
  return out;
}
function ctChatContext(c) {
  const ct = ctOf(c.id); const P = ct.params || {};
  return 'Hợp đồng: ' + ctName(ct) + ', tệp ' + (ct.fileName || 'chưa tải') + (ct.pages ? ', ' + ct.pages + ' trang' : '') + '. Trạng thái: ' + (ctStName(ct) || ct.status) + '.\n'
    + 'Tham số (giá trị, trang, câu trích, độ tin cậy 0–1, giá trị agent đọc trước khi người sửa): ' + JSON.stringify(Object.fromEntries(C.PARAM_LIST.map((p) => { const x = P[p.id]; return [p.k, x ? { v: x.v, trang: x.page, trich: x.quote, tinCay: x.c, suaTu: x.editedFrom, nguon: x.src } : 'chưa có']; }))) + '\n'
    + 'Cách dựng bảng kê: ' + JSON.stringify(ct.cfg || {}) + (ct.review ? '\nAgent duyệt đã nhận xét: ' + ct.review.text : '') + (ct.returnNote ? '\nLý do bị trả về: ' + ct.returnNote : '')
    + '\nLịch sử: ' + ((ct.history || []).slice(-10).map((h) => (RNAME[h.role] || '') + ' ' + h.act + (h.note ? ': ' + h.note : '')).join('; ') || 'chưa có')
    + '\nBản PDF không gửi kèm trong chat: trả lời từ câu trích và số trang ở trên, cần đọc lại thì đề nghị người bấm "Cho agent đọc lại" hoặc mở trang đó.';
}
const chatSys = (c, A, sk, ctxText) => sk.text + 'Bạn là ' + A.name + ', agent hỗ trợ vai trò ' + (RNAME[c.role] || c.role) + ' trong workflow "' + c.wf.name + '". Người đang chat: ' + ((S.me && S.me.name) || 'thành viên') + ', đang làm việc với ' + c.title + '.\n'
  + 'Cách trả lời: tiếng Việt, ngắn, đi thẳng vào câu hỏi. Chỉ dựa trên dữ liệu dưới đây và kết quả công cụ; cần số liệu thì gọi công cụ, không ước đoán, không bịa. Nhắc đúng mã dòng (f12, h3) để người tìm trên màn. Bạn KHÔNG sửa được dữ liệu: khi nên loại, giữ dòng, xác nhận cảnh báo, dựng lại hay trả về, nói rõ người bấm nút nào trên màn (Loại, Giữ, Xác nhận đã xem, Cho agent dựng lại, Trả về Kế toán…). Quyết định là của người. Ngoài phạm vi màn này thì nói không có dữ liệu.\n'
  + 'Nguyên tắc mềm của công ty: ' + (((c.wf.rules || {}).soft || []).join('; ') || 'không có') + '\n\n=== Dữ liệu màn đang mở ===\n' + ctxText;
async function chatLoad(key) {
  if (CHATS[key]) return CHATS[key];
  const o = CHATS[key] = { loading: true, msgs: [] };
  try { const snap = await db.doc('chats/' + key).get(); if (snap && snap.exists) o.msgs = (snap.data().msgs || []).concat(o.msgs); } catch (e) { /* chưa có */ }
  o.loading = false; schedule(); return o;
}
async function chatSend(text) {
  text = String(text || '').trim(); if (!text || S.busy.chat) return;
  const c = chatCtx(); if (!c) return;
  if (!sample) return toast('Trang này chưa được phép gọi Claude. Mở trang trên claude.ai và cho phép khi được hỏi.');
  S.draft['chat-open'] = 1;
  const st = await chatLoad(c.key); const A = chatAgentOf(c);
  if (c.kind === 'st' && !S.lines[c.id]) await loadLines(c.id);
  st.msgs.push({ r: 'u', t: text.slice(0, 4000), at: nowISO(), uid: S.me.id });
  S.draft['chat-in'] = ''; S.chatPending = ''; S.busy.chat = 'Agent đang đọc ' + (c.kind === 'st' ? 'bảng kê' : 'hợp đồng') + '…'; render();
  const used = [];
  try {
    const sk = skillBlockStep(A.AG, A.kinds, stepSkills(c.wf, A.pred), c.kind === 'st' ? [stOf(c.id).customerName, stOf(c.id).code].filter(Boolean).join(' ') : ctName(ctOf(c.id)));
    const ctxText = c.kind === 'st' ? stChatContext(c) : ctChatContext(c);
    const tools = (c.kind === 'st' ? stChatTools(c) : []).map((t) => Object.assign({}, t, { execute: async (a) => { used.push(t.name); S.busy.chat = 'Agent đang tra: ' + (TOOL_VI[t.name] || t.name) + ' (' + used.length + ')'; const lab = $('#chat-busy'); if (lab) lab.textContent = S.busy.chat; return t.execute(a || {}); } }));
    let hist = st.msgs.filter((m) => !m.err).slice(-16); while (hist.length && hist[0].r !== 'u') hist.shift();
    const conv = []; hist.forEach((m) => { const role = m.r === 'u' ? 'user' : 'assistant'; const last = conv[conv.length - 1]; if (last && last.role === role) last.content += '\n\n' + m.t; else conv.push({ role, content: m.t }); });
    conv[0] = { role: 'user', content: chatSys(c, A, sk, ctxText) + '\n\n=== Cuộc trò chuyện ===\n' + conv[0].content };
    const onText = ({ text: tt }) => { S.chatPending = tt; const el = $('#chat-pending'); if (el) { el.innerHTML = fmtMd(tt); const cb = $('#chat-body'); if (cb) cb.scrollTop = cb.scrollHeight; } };
    const txt = await ai(c.wf, A.m, conv, tools.length ? { tools, onText } : { onText });
    st.msgs.push({ r: 'a', t: String(txt || '').trim().slice(0, 6000) || '(Agent không trả lời)', at: nowISO(), agent: A.name, model: A.m.name, tools: [...new Set(used)] });
  } catch (e) { st.msgs.push({ r: 'a', t: 'Chưa trả lời được: ' + ((e && e.message) || 'lỗi'), err: true, at: nowISO() }); }
  finally { S.busy.chat = 0; S.chatPending = ''; render(); }
  if (db) save('chats/' + c.key, { kind: c.kind, target: c.id, wf: c.wf.id, uid: S.me.id, role: c.role, updatedAt: nowISO(), msgs: st.msgs.slice(-30) }).catch(() => {});
}
function chatDock() {
  if (!S.draft['chat-open']) return '';
  const c = chatCtx(); if (!c) return '';
  const A = chatAgentOf(c); const st = CHATS[c.key]; if (!st) chatLoad(c.key);
  const msgs = (st && st.msgs) || [];
  const sug = c.kind === 'ct' ? CHAT_SUG._ct : (CHAT_SUG[c.role] || CHAT_SUG._ap);
  const msgHtml = msgs.map((m) => m.r === 'u' ? '<div class="row" style="justify-content:flex-end"><div class="bubble me">' + fmtMd(m.t) + '</div></div>' : '<div class="col" style="gap:4px;align-items:flex-start"><div class="bubble ai' + (m.err ? ' err' : '') + '">' + fmtMd(m.t) + '</div>' + ((m.tools || []).length ? '<span class="small muted">Đã tra: ' + esc(m.tools.map((x) => TOOL_VI[x] || x).join(', ')) + '</span>' : '') + '</div>').join('');
  return '<aside class="chatdock" aria-label="Chat với agent"><div class="row chathead"><span class="av ai">AI</span><span class="col" style="gap:0;flex:1"><b>' + esc(A.name) + '</b><span class="small muted">' + esc(A.m.name) + ' · hỗ trợ ' + esc(RNAME[c.role] || '') + '</span></span>' + (msgs.length ? '<button class="btn ghost sm" data-a="chat-clear">Xoá chat</button>' : '') + '<button class="btn ghost sm" data-a="chat-close" aria-label="Đóng chat">×</button></div>'
    + '<div class="small muted" style="padding:8px 16px 0">Agent đọc ' + esc(c.title) + ', tra dữ liệu và trả lời. Agent không tự sửa; bạn quyết trên màn.</div>'
    + '<div class="chatbody" id="chat-body" aria-live="polite">' + (st && st.loading ? '<span class="small muted">Đang tải cuộc chat…</span>' : '')
    + (msgs.length ? msgHtml : (S.busy.chat ? '' : '<div class="col" style="gap:8px"><span class="small muted">Gợi ý câu hỏi</span>' + sug.map((q) => '<button class="sugg" style="text-align:left;border-radius:12px" data-a="chat-q" data-t="' + esc(q) + '">' + esc(q) + '</button>').join('') + '</div>'))
    + (S.busy.chat ? '<div class="col" style="gap:4px;align-items:flex-start"><div class="bubble ai" id="chat-pending">' + (S.chatPending ? fmtMd(S.chatPending) : '…') + '</div><span class="small" id="chat-busy" style="color:var(--color-action-accent-primary-hover)">' + esc(S.busy.chat) + '</span></div>' : '') + '</div>'
    + '<div class="chatfoot"><textarea id="chat-in" rows="2" aria-label="Câu hỏi cho agent" placeholder="Hỏi về ' + (c.kind === 'st' ? 'bảng kê này' : 'hợp đồng này') + '… Enter để gửi, Shift+Enter xuống dòng">' + esc(S.draft['chat-in'] || '') + '</textarea><button class="btn ai" data-a="chat-send"' + (S.busy.chat ? ' disabled' : '') + '>' + ic('send', 's') + 'Gửi</button></div></aside>';
}
A['chat-open'] = () => { S.draft['chat-open'] = 1; render(); const t = $('#chat-in'); if (t) t.focus(); };
A['chat-close'] = () => { S.draft['chat-open'] = 0; render(); };
A['chat-send'] = () => chatSend(S.draft['chat-in'] || ($('#chat-in') || {}).value);
A['chat-q'] = (d) => chatSend(d.t);
A['chat-clear'] = async () => { const c = chatCtx(); if (!c || S.busy.chat) return; CHATS[c.key] = { msgs: [] }; render(); if (db) await save('chats/' + c.key, { kind: c.kind, target: c.id, wf: c.wf.id, uid: S.me.id, role: c.role, updatedAt: nowISO(), msgs: [] }).catch(() => {}); };
document.addEventListener('keydown', (e) => { if (e.target && e.target.id === 'chat-in' && e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); A['chat-send'](); } });

/* ================= mẫu thư gửi bảng kê: theo tplBangKe + refSubject của Tuân thủ (xperise/Reconciliation, src/lib/email-templates.ts) ================= */
/* lưu email nhập lúc gửi vào danh bạ của hợp đồng (Dataroom): chỉ thêm email chưa có */
async function saveMailContacts(ct, to, cc) {
  const c0 = ctContacts(ct); const have = new Set(c0.to.concat(c0.cc).map((e) => String(e).toLowerCase()));
  const add = { to: [...new Set(to.map((e) => e.toLowerCase()))].filter((e) => !have.has(e)), cc: [...new Set(cc.map((e) => e.toLowerCase()))].filter((e) => !have.has(e) && !to.map((x) => x.toLowerCase()).includes(e)) };
  if (!add.to.length && !add.cc.length) return false;
  try { await setContacts(ct.id, (c) => { add.to.forEach((e) => c.to.push(e)); add.cc.forEach((e) => c.cc.push(e)); }, 'lưu email khi gửi bảng kê: ' + add.to.concat(add.cc).join(', ')); toast('Đã lưu ' + (add.to.length + add.cc.length) + ' email vào hợp đồng'); return true; } catch (e) { return false; }
}
A['mail-prev'] = (d) => {
  const s = stOf(d.id); if (!s) return; const X = stState(s); const cts = X.ct ? ctContacts(X.ct) : { to: [], cc: [] };
  const line = (l, v) => '<div class="row small" style="gap:8px;align-items:flex-start"><b style="min-width:72px">' + l + '</b><span style="flex:1">' + v + '</span></div>';
  modal('<h2>Xem trước email gửi khách</h2><span class="small muted">Theo mẫu thư gửi bảng kê của Tuân thủ. Chỉ xem, không gửi.</span>'
    + '<div class="col" style="gap:6px">' + (cts.to.length ? line('Gửi tới', esc(cts.to.join(', '))) : '<div class="alert warn small col" style="gap:8px"><span>Hợp đồng chưa có email nhận. Nhập ở đây để lưu vào hợp đồng (Dataroom).</span><label class="f">Gửi tới<input type="text" id="pv-to" placeholder="email1@khach.vn, email2@khach.vn"></label><label class="f">CC<input type="text" id="pv-cc" value="' + esc(cts.cc.join(', ')) + '"></label><div class="row"><button class="btn sm pri" data-m="save">Lưu vào hợp đồng</button></div></div>') + line('CC', cts.cc.length ? esc(cts.cc.join(', ')) : '<span class="muted">không có</span>') + line('Tiêu đề', esc(mailSubj(s))) + line('Đính kèm', esc(fileName(s))) + '</div>'
    + '<iframe title="Xem trước email" style="width:100%;height:520px;border:1px solid var(--color-border-secondary);border-radius:8px;background:#f5f5f5" srcdoc="' + esc(mailHtml(s)) + '"></iframe>'
    + '<div class="row"><button class="btn" data-m="copy">Chép tiêu đề và nội dung</button><button class="btn pri sp" data-m="close">Đóng</button></div>',
    async (a, m, close) => { if (a === 'save') { const list = (id) => String((m.querySelector(id) || {}).value || '').split(/[\s,;]+/).map((x) => x.trim()).filter(Boolean); const to = list('#pv-to'), cc = list('#pv-cc'); if (!to.length) return toast('Nhập email người nhận'); const bad = to.concat(cc).filter((e) => !EMAIL_RE.test(e)); if (bad.length) return toast('Email chưa hợp lệ: ' + bad.join(', ')); if (!X.ct) return toast('Bảng kê chưa gắn hợp đồng'); await saveMailContacts(X.ct, to, cc); close(); setTimeout(() => A['mail-prev'](d), 400); return; } if (a === 'copy') { try { await navigator.clipboard.writeText(mailSubj(s) + '\n\n' + mailPlain(s)); toast('Đã chép'); } catch (e) { toast('Không chép được'); } } });
};
A['mail-copy'] = mailCopy; A['mail-save'] = mailSave;
/* ===== bỏ qua lỗi/đề xuất để chuyển người kế tiếp (bắt buộc ghi lý do) ===== */
A['st-skip'] = async (d) => {
  const s = stOf(d.id); if (!s) return; const r = d.r; const items = String(d.items || '').split('|').filter(Boolean);
  if (r === 'ketoan' ? !(acts(wfOf(s.wf), 'ketoan') && ['draft', 'returned'].includes(s.status)) : !(acts(wfOf(s.wf), r) && atRole(s) === r)) return toast('Bạn không ở bước này');
  const reason = await ask(r === 'ketoan' ? 'Bỏ qua và nộp tiếp?' : 'Bỏ qua và duyệt tiếp?', 'Lý do bỏ qua (người kế tiếp sẽ thấy): ' + items.join(', '), { btn: r === 'ketoan' ? 'Nộp tiếp' : 'Duyệt tiếp' });
  if (!reason || !String(reason).trim()) return toast('Cần ghi lý do để bỏ qua');
  const skips = (s.skips || []).concat([{ role: r, by: S.me.id, at: nowISO(), items, reason: String(reason).trim() }]);
  await save('statements/' + s.id, { skips }, true);
  logEv(s.wf, 'bỏ qua để chuyển tiếp (' + (RNAME[r] || r) + ')', items.join(', ') + ' · ' + reason, s.id);
  if (r === 'ketoan') return A['st-submit']({ id: s.id });
  const s2 = Object.assign({}, s, { skips }); const wf = wfOf(s.wf);
  const ch = chainOf(wf, s2); const i = ch.findIndex((x) => x.role === r); const nx = i >= 0 ? ch[i + 1] : ch.find((x) => x.role !== r && !(s.approvals || []).some((a) => a.role === x.role && a.act === 'duyệt'));
  await save('statements/' + s.id, { status: nx ? 'review' : 'approved', at: nx ? nx.role : null, approvals: (s.approvals || []).concat([{ role: r, uid: S.me.id, act: 'duyệt', note: 'Bỏ qua: ' + reason, at: nowISO() }]) }, true);
  logEv(s.wf, 'duyệt bảng kê (' + RNAME[r] + ')', stLabel(s) + ' · bỏ qua', s.id); toast(nx ? 'Đã chuyển cho ' + RNAME[nx.role] : 'Đã duyệt xong chuỗi');
};
/* ===== thẻ rà soát gọn ===== */
function reviewsCompact(s, X, roleNow) {
  const wf = X.wf;
  return ROLES.map((r) => {
    const rv = (s.reviews || {})[r.id]; if (!rv) return '';
    const fs = rv.findings || []; const open = fs.filter((f) => !f.decision).length;
    const tip = (rv.model || '') + ' · ' + tshow(rv.at) + ((rv.skills || []).length ? ' · skill: ' + rv.skills.map((k) => k.name + ' v' + k.v).join(', ') : '');
    const canDec = acts(wf, r.id) && roleNow === r.id;
    const head = '<div class="row" style="gap:8px"><span class="av ai">AI</span><b title="' + esc(tip) + '">' + (rv.agentId ? '<a href="#agent-' + esc(rv.agentId) + '">' + esc(rv.agentName || r.agent) + '</a>' : esc(rv.agentName || r.agent)) + '</b><span class="small muted">' + esc(RNAME[r.id] || '') + '</span><span class="sp"></span><span class="small ' + (open ? '' : 'muted') + '">' + (fs.length ? (open ? open + '/' + fs.length + ' chờ quyết' : 'Xong ' + fs.length + ' đề xuất') : 'Không có đề xuất') + '</span></div>';
    const sum = rv.summary ? '<div class="small" style="display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden" title="' + esc(rv.summary) + '">' + esc(rv.summary) + '</div>' : '';
    const rowsF = fs.map((f, i) => {
      const k = 'rvx-' + s.id + '-' + r.id + '-' + i; const ex = !!S.draft[k]; const d = f.decision;
      const dot = f.severity === 'high' ? 'var(--color-text-danger, #c0392b)' : f.severity === 'medium' ? 'var(--color-text-warning, #b7791f)' : 'var(--color-text-subtle, #888)';
      const right = d ? tag(d.v === 'agree' ? 'Đồng ý' : 'Không đồng ý', d.v === 'agree' ? 'ok' : 'warn') : (canDec ? '<button class="btn sm" title="' + (f.action === 'exclude' ? 'Đồng ý và loại dòng' : 'Đồng ý') + '" data-a="dec" data-id="' + s.id + '" data-r="' + r.id + '" data-i="' + i + '" data-v="agree">' + (f.action === 'exclude' ? 'Loại' : 'Đồng ý') + '</button><button class="btn sm ghost" data-a="dec" data-id="' + s.id + '" data-r="' + r.id + '" data-i="' + i + '" data-v="disagree">Không</button>' : '');
      return '<div class="col" style="gap:2px;padding:6px 0;border-top:1px solid var(--color-border-secondary)"><div class="row" style="gap:8px;flex-wrap:nowrap"><span style="width:8px;height:8px;border-radius:50%;flex:none;background:' + dot + '"></span><button class="btn sm ghost" style="flex:1;justify-content:flex-start;text-align:left;padding:2px 4px;min-width:0" data-a="rv-x" data-k="' + k + '"><span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap">' + esc(f.title) + (f.rowIds && f.rowIds.length ? ' · ' + f.rowIds.length + ' dòng' : '') + '</span></button>' + right + '</div>'
        + (ex ? '<div class="small" style="padding-left:16px"><div title="' + esc(f.detail || '') + '" style="display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden">' + esc(f.detail || '') + '</div>' + (f.rowIds && f.rowIds.length ? '<div class="muted">Dòng: ' + esc(f.rowIds.slice(0, 12).join(', ')) + (f.rowIds.length > 12 ? '…' : '') + '</div>' : '') + (d ? '<div class="muted">' + esc(pname(d.by)) + (d.note ? ': ' + esc(d.note) : '') + '</div>' : '') + '</div>' : '') + '</div>';
    }).join('');
    return '<section class="card" style="gap:8px;border-color:var(--color-action-accent-primary)">' + head + sum + rowsF + '</section>';
  }).join('');
}
A['rv-x'] = (d) => { S.draft[d.k] = !S.draft[d.k]; render(); };
/* ===== hợp đồng đang hiệu lực: chuyển sang chặng Bảng kê ===== */
function ctNext(ct, wf) {
  if (!ct || ct.status !== 'active') return '';
  const sts = S.sts.filter((s) => s.contract === ct.id && s.status !== 'superseded');
  const last = sts.slice().sort((a, b) => String(b.from || '').localeCompare(String(a.from || '')))[0];
  const kt = canAct(wf, 'ketoan') && wf.status === 'active';
  return '<section class="card" style="border-color:var(--color-action-accent-primary-hover)"><div class="row" style="gap:12px;flex-wrap:wrap"><div class="col" style="gap:2px;flex:1;min-width:240px"><span class="eyebrow">Bước tiếp theo · Chặng 3 Bảng kê</span><b>Hợp đồng đã hiệu lực, Kế toán lập bảng kê đối soát cho khách theo kỳ</b><span class="small muted">'
    + (sts.length ? sts.length + ' bảng kê đã có' + (last ? ', gần nhất: ' + esc(stLabel(last)) + ' · ' + esc(ST_NAME[last.status] || last.status || '') : '') : 'Chưa có bảng kê nào cho hợp đồng này')
    + (wf.status !== 'active' ? ' · Workflow chưa kích hoạt nên chưa lập được' : !kt ? ' · Chỉ Kế toán của workflow lập được' : '') + '</span></div>'
    + (sts.length ? '<a class="btn" href="#wf-' + ct.wf + '-bangke">Xem bảng kê</a>' : '')
    + (last ? '<a class="btn" href="#st-' + last.id + '">Mở bảng kê gần nhất</a>' : '')
    + (kt ? '<button class="btn pri" data-a="ct-go-st" data-id="' + ct.id + '">' + ic('file', 's') + 'Lập bảng kê cho khách này</button>' : '')
    + '</div></section>';
}
A['ct-go-st'] = (d) => { const ct = ctOf(d.id); if (!ct) return; S.draft['sn-ct'] = ct.id; asRole('ketoan'); location.hash = '#stnew-' + ct.wf; };
/* ===== nguyên tắc mềm: lưu ngay và để agent đề xuất ===== */
const softNow = (wf) => { const el = $('#soft'); const v = el ? el.value : dv('soft', ((wf.rules || {}).soft || []).join('\n')); return String(v || '').split('\n').map((x) => x.trim()).filter(Boolean); };
function softTools(wf) {
  const busy = S.busy['softsug' + wf.id]; const sug = (S.busy['softlist' + wf.id] || []); const have = softNow(wf).map((x) => x.toLowerCase());
  const left = sug.filter((x) => !have.includes(x.t.toLowerCase()));
  return '<label class="f" style="margin-top:4px">Gợi ý thêm cho agent (không bắt buộc)<input type="text" id="soft-hint-' + wf.id + '" placeholder="VD: khách ngân hàng, hay lệch phí dịch vụ khách sạn" value="' + esc(dv('soft-hint-' + wf.id, '')) + '"></label>'
    + '<div class="row" style="gap:8px"><button class="btn" data-a="soft-sugg" data-id="' + wf.id + '"' + (busy ? ' disabled' : '') + '>' + ic('spark', 's') + (busy ? 'Đang đề xuất…' : 'Agent đề xuất nguyên tắc') + '</button><span class="sp"></span><button class="btn pri" data-a="soft-save" data-id="' + wf.id + '">Lưu nguyên tắc</button></div>'
    + (left.length ? '<div class="col" style="gap:6px"><div class="row small"><span class="muted">Agent đề xuất, bấm để thêm vào ô trên rồi Lưu</span><span class="sp"></span><button class="btn sm ghost" data-a="soft-add" data-id="' + wf.id + '" data-i="all">Thêm tất cả</button></div>'
      + left.map((x) => '<div class="row small" style="gap:8px;align-items:flex-start"><span style="flex:1"><b>' + esc(x.t) + '</b>' + (x.why ? '<br><span class="muted">' + esc(x.why) + '</span>' : '') + '</span><button class="btn sm" data-a="soft-add" data-id="' + wf.id + '" data-i="' + sug.indexOf(x) + '">Thêm</button></div>').join('') + '</div>' : '');
}
A['soft-save'] = async (d) => { const wf = wfOf(d.id); const soft = softNow(wf); await save('workflows/' + wf.id, { rules: Object.assign({}, wf.rules || {}, { soft }) }, true); delete S.draft.soft; logEv(wf.id, 'lưu nguyên tắc mềm', soft.length + ' nguyên tắc'); toast('Đã lưu ' + soft.length + ' nguyên tắc mềm'); };
A['soft-add'] = (d) => { const wf = wfOf(d.id); const sug = S.busy['softlist' + wf.id] || []; const cur = softNow(wf); const lc = cur.map((x) => x.toLowerCase()); const add = (d.i === 'all' ? sug : [sug[+d.i]]).filter(Boolean).map((x) => x.t).filter((t) => !lc.includes(t.toLowerCase())); S.draft.soft = cur.concat(add).join('\n'); render(); };
A['soft-sugg'] = async (d) => {
  const wf = wfOf(d.id); const k = 'softsug' + wf.id; if (S.busy[k]) return; S.busy[k] = 1; S.draft.soft = softNow(wf).join('\n'); render();
  try {
    const hint = String(($('#soft-hint-' + wf.id) || {}).value || S.draft['soft-hint-' + wf.id] || '').trim();
    const tp = TEMPLATES.find((x) => x.id === wf.template);
    const t = await ai(wf, MODELS[2], 'Bạn giúp doanh nghiệp du lịch công tác viết "nguyên tắc mềm" cho các agent rà soát bảng kê đối soát gửi khách (vé máy bay, khách sạn, phí dịch vụ theo hợp đồng). Nguyên tắc mềm là cách cư xử và ưu tiên khi rà soát, không lặp lại quy tắc cứng hay máy kiểm dưới đây.\nWorkflow: ' + (wf.name || '') + (tp ? ' (mẫu ' + tp.name + ')' : '') + '\nVấn đề doanh nghiệp mô tả: ' + (wf.problem || 'không có') + '\nQuy tắc cứng đang bật: ' + HARD.filter(([id]) => { const el = $('#hr-' + id); return el ? el.checked : ((wf.rules || {}).hard || {})[id] !== false; }).map(([, x]) => x).join('; ') + '\nMáy kiểm đang bật: ' + C.CHECKS.filter((c) => { const el = $('#ck-' + c.id); return el ? el.checked : ((wf.rules || {}).checks || {})[c.id] !== false; }).map((c) => c.label).join('; ') + '\nNguyên tắc mềm đã có (không lặp lại): ' + (softNow(wf).join('; ') || 'chưa có') + (hint ? '\nGợi ý của người thiết lập: ' + hint : '') + '\n\nĐề xuất 4 đến 6 nguyên tắc mới, mỗi nguyên tắc một câu tiếng Việt ngắn, cụ thể, làm theo được. Trả lời đúng một đối tượng JSON {"items":[{"t":"<nguyên tắc>","why":"<vì sao nên có, một câu>"}]}');
    const j = parseJSON(t); const items = (j.items || []).filter((x) => x && x.t).map((x) => ({ t: String(x.t).trim(), why: String(x.why || '').trim() })).slice(0, 8);
    if (!items.length) throw new Error('Agent chưa đề xuất được nguyên tắc nào');
    S.busy['softlist' + wf.id] = items;
  } catch (err) { toast(err.message); } finally { S.busy[k] = 0; render(); }
};
/* ===== gửi email bảng kê tự động qua Gmail của người bấm (connector Gmail trên claude.ai) ===== */
const mailList = (v) => String(v || '').split(/[\s,;]+/).map((x) => x.trim()).filter(Boolean);
function mailInline(s, X) {
  const id = s.id; const cts = X.ct ? ctContacts(X.ct) : { to: [], cc: [] };
  const kt = acts(X.wf, 'ketoan'); const canSend = kt && s.status === 'approved'; const busy = S.busy['send' + id];
  const to = dv('ms-to-' + id, cts.to.join(', ')), cc = dv('ms-cc-' + id, cts.cc.join(', ')), sj = dv('ms-sj-' + id, mailSubj(s));
  const saveOn = dv('ms-save-' + id, true) !== false;
  const newOnes = mailList(to).concat(mailList(cc)).filter((e) => !cts.to.concat(cts.cc).map((x) => String(x).toLowerCase()).includes(e.toLowerCase()));
  const sent = s.sent || null;
  const head = '<div class="row"><h2>' + ic('mail', 's') + ' Email gửi khách</h2><span class="small muted">Theo mẫu thư gửi bảng kê của Tuân thủ</span><span class="sp"></span><button class="btn sm ghost" data-a="mail-copy" data-id="' + id + '">Chép tiêu đề và nội dung</button></div>';
  const status = sent ? '<div class="alert ok small">' + ic('check', 's') + ' Đã gửi ' + tshow(sent.at) + ' bởi ' + esc(pname(sent.by)) + (sent.via === 'gmail' ? ' qua Gmail' : '') + (sent.to ? ' tới ' + esc(sent.to) : '') + (sent.cc ? ' · CC ' + esc(sent.cc) : '') + '</div>' : (s.status !== 'approved' ? '<div class="alert small">' + ic('info', 's') + ' Xem trước và chuẩn bị người nhận được ngay. Nút gửi mở khi bảng kê đã duyệt đủ chuỗi.</div>' : '');
  const fields = kt ? '<div class="g2"><label class="f">Gửi tới<input type="text" id="ms-to-' + id + '" placeholder="email1@khach.vn, email2@khach.vn" value="' + esc(to) + '"></label><label class="f">CC<input type="text" id="ms-cc-' + id + '" value="' + esc(cc) + '"></label></div>'
      + '<label class="f">Tiêu đề<input type="text" id="ms-sj-' + id + '" value="' + esc(sj) + '"></label>'
      + '<div class="row small" style="gap:12px"><label class="chk" style="margin:0"><input type="checkbox" id="ms-save-' + id + '"' + (saveOn ? ' checked' : '') + '><span>Lưu email mới vào hợp đồng (Dataroom)' + (newOnes.length ? ': ' + esc(newOnes.join(', ')) : '') + '</span></label>' + (newOnes.length && X.ct && X.ct.id ? '<button class="btn sm ghost" data-a="mail-save2" data-id="' + id + '">Lưu ngay</button>' : '') + (cts.to.length ? '' : '<span class="muted">Hợp đồng chưa có email nhận</span>') + '</div>'
      + '<div class="row small muted">' + ic('file', 's') + '<span>Đính kèm: <b>' + esc(fileName(s)) + '</b></span></div>'
    : '<div class="col" style="gap:6px" class="small"><div class="small"><b>Gửi tới</b> ' + (cts.to.length ? esc(cts.to.join(', ')) : '<span class="muted">chưa có</span>') + '</div><div class="small"><b>CC</b> ' + (cts.cc.length ? esc(cts.cc.join(', ')) : '<span class="muted">không có</span>') + '</div><div class="small"><b>Tiêu đề</b> ' + esc(mailSubj(s)) + '</div><div class="small"><b>Đính kèm</b> ' + esc(fileName(s)) + '</div></div>';
  const send = canSend ? '<div class="row">' + (busy ? '<span class="small" style="color:var(--color-action-accent-primary-hover)">' + esc(busy) + '</span>' : '<span class="small muted" style="flex:1">Gửi từ hộp Gmail của bạn (Gmail đã kết nối với Claude), kèm file bảng kê. Lần đầu Claude sẽ hỏi cho phép. Gửi xong bảng kê tự chuyển sang "Đã gửi, chờ khách".</span>') + '<button class="btn pri" data-a="mail-send" data-id="' + id + '"' + (busy ? ' disabled' : '') + '>' + ic('send', 's') + 'Gửi email ngay</button></div>' : '';
  return '<section class="card">' + head + status + fields + send
    + '<iframe title="Xem trước email gửi khách" style="width:100%;height:600px;border:1px solid var(--color-border-secondary);border-radius:8px;background:#f5f5f5" srcdoc="' + esc(mailHtml(s)) + '"></iframe></section>';
}
const mailVals = (s) => { const id = s.id; const X = stState(s); const cts = X.ct ? ctContacts(X.ct) : { to: [], cc: [] }; const g = (k, def) => { const el = $('#ms-' + k + '-' + id); return el ? el.value : dv('ms-' + k + '-' + id, def); }; return { X, to: mailList(g('to', cts.to.join(', '))), cc: mailList(g('cc', cts.cc.join(', '))), sj: String(g('sj', mailSubj(s)) || '').trim() || mailSubj(s), save: dv('ms-save-' + id, true) !== false }; };
A['mail-save2'] = async (d) => { const s = stOf(d.id); const v = mailVals(s); const bad = v.to.concat(v.cc).filter((e) => !EMAIL_RE.test(e)); if (bad.length) return toast('Email chưa hợp lệ: ' + bad.join(', ')); if (!v.X.ct || !v.X.ct.id) return toast('Bảng kê chưa gắn hợp đồng'); await saveMailContacts(v.X.ct, v.to, v.cc); };
A['mail-send'] = async (d) => {
  const s = stOf(d.id); if (!s || s.status !== 'approved') return toast('Chỉ gửi khi bảng kê đã duyệt đủ chuỗi');
  const v = mailVals(s); if (!v.to.length) return toast('Nhập email người nhận');
  const bad = v.to.concat(v.cc).filter((e) => !EMAIL_RE.test(e)); if (bad.length) return toast('Email chưa hợp lệ: ' + bad.join(', '));
  const ok = await ask('Gửi bảng kê ' + stLabel(s) + ' cho khách?', 'Tới: ' + v.to.join(', ') + (v.cc.length ? ' · CC: ' + v.cc.join(', ') : '') + '. Ghi chú nội bộ (không bắt buộc, không gửi khách)', { btn: 'Gửi email', optional: true }); if (ok == null) return;
  let mcp = null; try { mcp = window.claude && window.claude.use ? await window.claude.use('mcp') : null; } catch (e) { mcp = null; }
  if (!mcp) return toast('Trang chưa dùng được Gmail. Kết nối Gmail trong claude.ai rồi mở lại trang; hoặc dùng "Soạn email" để gửi tay.');
  S.busy['send' + s.id] = 'Đang tạo file bảng kê…'; render();
  try {
    const f = await buildFile(s); const xb = await b64buf(f.blob); const lg = await mailLogoB64();
    let html = mailHtml(s); if (lg) html = html.split('src="' + MAIL_LOGO + '"').join('src="cid:att1"');
    const input = { to: v.to, subject: v.sj, htmlBody: html, body: mailPlain(s), attachments: [{ content: xb, filename: f.name, mimeType: XLSX_MIME }].concat(lg ? [{ content: lg, filename: 'xperise-logo.png', mimeType: 'image/png', inline: true }] : []) };
    if (v.cc.length) input.cc = v.cc;
    S.busy['send' + s.id] = 'Đang gửi qua Gmail…'; render();
    const r = await mcp.callTool('Gmail', 'send_message', input); const p = (r && r.payload) || r || {};
    const X = stState(s); if (v.save && X.ct && X.ct.id) await saveMailContacts(X.ct, v.to, v.cc);
    const due = C.addWorkdays(today(), (X.p || {}).phanhoi || 10);
    await save('statements/' + s.id, { status: 'sent', sendTo: v.to.join(', '), sent: { at: nowISO(), by: S.me.id, to: v.to.join(', '), cc: v.cc.join(', '), subject: v.sj, via: 'gmail', messageId: String(p.id || ''), threadId: String(p.threadId || ''), note: ok || '' }, due: isoDay(due), approvals: (s.approvals || []).concat([{ role: 'ketoan', uid: S.me.id, act: 'gửi khách', note: ok || '', at: nowISO() }]) }, true);
    logEv(s.wf, 'gửi email bảng kê qua Gmail', stLabel(s) + ' tới ' + v.to.join(', ') + (v.cc.length ? ' · CC ' + v.cc.join(', ') : ''), s.id);
    ['to', 'cc', 'sj'].forEach((k) => delete S.draft['ms-' + k + '-' + s.id]);
    toast('Đã gửi email bảng kê cho khách');
  } catch (e) {
    const c = e && e.code; toast(c === 'server_not_connected' ? 'Chưa kết nối Gmail trên claude.ai. Kết nối rồi thử lại, hoặc dùng "Soạn email".' : /denied|consent|permission/i.test(String(c || '')) ? 'Bạn chưa cho phép trang gửi email qua Gmail.' : 'Chưa gửi được: ' + ((e && e.message) || c || 'lỗi'));
  } finally { S.busy['send' + s.id] = 0; render(); }
};
/* xoá workflow (đang thiết lập, đang chạy hoặc tạm dừng) */
A['wf-del'] = async (d) => {
  const wf = wfOf(d.id); if (!wf) return;
  if (!isAdmin(wf)) return toast('Chỉ người thiết lập mới xoá được workflow');
  const nCt = S.cts.filter((c) => c.wf === wf.id).length, nSt = S.sts.filter((s) => s.wf === wf.id).length;
  if (nCt || nSt) return toast('Workflow đã có ' + nCt + ' hợp đồng, ' + nSt + ' bảng kê: không xoá được');
  const st = wf.status === 'active' ? 'đang chạy' : wf.status === 'paused' ? 'tạm dừng' : 'đang thiết lập';
  const note = await ask('Xoá workflow "' + (wf.name || '') + '" (' + st + ')?', 'Lý do (không bắt buộc). Xoá rồi không khôi phục được.', { btn: 'Xoá workflow', optional: true });
  if (note == null) return;
  try { await db.doc('workflows/' + wf.id).delete(); } catch (e) { return toast('Không xoá được (' + ((e && e.code) || 'lỗi') + ')'); }
  logEv('', 'xoá workflow ' + st, (wf.name || wf.id) + (note ? ': ' + note : ''));
  toast('Đã xoá workflow'); if (location.hash !== '#workflows') location.hash = '#workflows'; else render();
};
/* xoá bảng kê cùng mọi bản điều chỉnh (parent/child), các dòng, chat với agent và nhật ký của nó; chỉ người thiết lập */
A['st-del'] = async (d) => {
  const s = stOf(d.id); if (!s) return;
  const wf = wfOf(s.wf);
  if (!isAdmin(wf)) return toast('Chỉ người thiết lập mới xoá được bảng kê');
  const ids = [];
  const walk = (x) => { if (!x || ids.includes(x)) return; ids.push(x); const o = stOf(x); if (o) { walk(o.parent); walk(o.child); } S.sts.forEach((y) => { if (y.parent === x || y.child === x) walk(y.id); }); };
  walk(s.id);
  const many = ids.length > 1 ? ' và ' + (ids.length - 1) + ' bản khác' : '';
  const sent = ids.some((x) => ['sent', 'confirmed', 'silent'].includes((stOf(x) || {}).status));
  const note = await ask('Xoá bảng kê ' + stLabel(s) + many + '?', 'Lý do (không bắt buộc). Xoá cả các bản điều chỉnh, các dòng, chat với agent và nhật ký của bảng kê. Không khôi phục được.' + (sent ? ' Email đã gửi khách không thu hồi được.' : ''), { btn: 'Xoá bảng kê', optional: true });
  if (note == null) return;
  try {
    for (const x of ids) {
      for (const [c, f] of [['stlines', 'sid'], ['chats', 'target'], ['events', 'target']]) {
        const q = await db.collection(c).where(f, '==', x).get();
        for (const dd of q.docs) await db.doc(c + '/' + dd.id).delete();
      }
      await db.doc('statements/' + x).delete();
      delete S.lines[x];
    }
  } catch (e) { return toast('Không xoá được hết (' + ((e && e.code) || 'lỗi') + '), thử lại'); }
  logEv(s.wf, 'xoá bảng kê', stLabel(s) + many + (note ? ': ' + note : ''));
  toast('Đã xoá bảng kê'); location.hash = '#wf-' + s.wf + '-bangke';
};
const MAIL_TEAL = '#03A695';
const MAIL_LOGO = 'img/xperise-logo.png';
let mailLogoP = null;
const mailLogoB64 = () => mailLogoP || (mailLogoP = fetch(MAIL_LOGO).then((r) => { if (!r.ok) throw new Error('logo'); return r.blob(); }).then(b64buf).catch(() => { mailLogoP = null; return null; }));
const mailKy = (s) => { const d = fromIso(s.from); return d ? 'T' + String(d.getMonth() + 1).padStart(2, '0') + '.' + d.getFullYear() : ''; };
const mailPhamVi = (s) => { if (!s.dot) return null; const a = fromIso(s.from), b = fromIso(s.to); const dm = (x) => String(x.getDate()).padStart(2, '0') + '/' + String(x.getMonth() + 1).padStart(2, '0'); return 'Đợt ' + s.dot + (a && b ? ': ' + dm(a) + '–' + dm(b) : ''); };
const mailNhom = (s) => s.customerName || s.code || 'Quý khách hàng';
const periodInWordsM = (ky) => { const m = String(ky).match(/^T(\d{2})\.(\d{4})$/); return m ? 'tháng ' + m[1] + '/' + m[2] : ky; };
const periodWordsFullM = (ky, pv) => periodInWordsM(ky) + (pv ? ' (' + pv + ')' : '');
const periodFullM = (ky, pv, dot) => [ky].concat(pv ? [pv] : dot && dot > 1 ? ['Đợt ' + dot] : []).join(' · ');
const mailSubj = (s) => '[REF: ' + mailNhom(s) + ' - ' + periodFullM(mailKy(s), mailPhamVi(s), s.dot) + '] Bảng kê đối soát';
/* chân thư chung của xperise (theo mẫu email đặt phòng) */
const MAIL_FT = {
  links: [['Điều khoản', 'https://app.xperise.com/terms'], ['Chính sách', 'https://app.xperise.com/privacy'], ['Liên hệ', 'https://app.xperise.com/contact']],
  ios: 'https://apps.apple.com/vn/app/xperise/id6749258241',
  android: 'https://play.google.com/store/apps/details?id=com.xperise.app',
  addr: 'Tầng 8, Tòa nhà SATRA Đồng Khởi, Số 58 đường Đồng Khởi, Phường Sài Gòn, Thành phố Hồ Chí Minh, Việt Nam',
  hotline: '(+84) 19002183', tel: '19002183', email: 'cs@xperise.com'
};
const mailBadge = (href, small, big) => '<a href="' + href + '" target="_blank" style="display:inline-block;background:#000000;border:1px solid #a6a6a6;border-radius:8px;padding:6px 16px 7px;text-decoration:none;min-width:118px;"><span style="display:block;color:#ffffff;font-size:10px;line-height:13px;letter-spacing:.2px;">' + small + '</span><span style="display:block;color:#ffffff;font-size:18px;line-height:22px;font-weight:700;">' + big + '</span></a>';
function mailFooter() {
  const a = 'color:#1f2937;text-decoration:none;';
  const sep = '<span style="color:#c9ced6;padding:0 10px;">|</span>';
  return '<tr><td style="background:#F6F7F9;padding:24px 32px 28px;font-family:Arial,Helvetica,sans-serif;">'
    + '<table width="100%" cellpadding="0" cellspacing="0">'
    + '<tr><td style="padding:0 0 14px;border-bottom:1px solid #e3e6ea;"><img src="' + MAIL_LOGO + '" alt="xperise" width="110" style="display:block;"></td></tr>'
    + '<tr><td style="padding:14px 0;border-bottom:1px solid #e3e6ea;font-size:14px;">' + MAIL_FT.links.map(([t, u]) => '<a href="' + u + '" target="_blank" style="' + a + '">' + t + '</a>').join(sep) + '</td></tr>'
    + '<tr><td style="padding:18px 0 10px;font-size:14px;font-weight:700;color:#1f2937;">Tải ứng dụng xperise</td></tr>'
    + '<tr><td style="padding:0 0 18px;"><table cellpadding="0" cellspacing="0"><tr><td style="padding-right:10px;">' + mailBadge(MAIL_FT.ios, 'Download on the', 'App Store') + '</td><td>' + mailBadge(MAIL_FT.android, 'GET IT ON', 'Google Play') + '</td></tr></table></td></tr>'
    + '<tr><td style="font-size:12px;color:#8a93a0;line-height:1.7;">' + MAIL_FT.addr + '<br>Hotline: <a href="tel:' + MAIL_FT.tel + '" style="color:#8a93a0;text-decoration:none;">' + MAIL_FT.hotline + '</a><br>Email: <a href="mailto:' + MAIL_FT.email + '" style="color:#8a93a0;text-decoration:none;">' + MAIL_FT.email + '</a><br>Bản quyền © ' + new Date().getFullYear() + ' xperise. Tất cả quyền được bảo lưu.</td></tr>'
    + '</table></td></tr>';
}
const mailFooterText = () => '—\nxperise\n' + MAIL_FT.links.map(([t, u]) => t + ': ' + u).join('\n') + '\nTải ứng dụng xperise: App Store ' + MAIL_FT.ios + ' · Google Play ' + MAIL_FT.android + '\n' + MAIL_FT.addr + '\nHotline: ' + MAIL_FT.hotline + ' · Email: ' + MAIL_FT.email + '\nBản quyền © ' + new Date().getFullYear() + ' xperise. Tất cả quyền được bảo lưu.';
function mailShell(title, bodyHtml) {
  return '<!DOCTYPE html><html lang="vi"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1.0"></head><body style="margin:0;padding:0;background:#f5f5f5;font-family:Arial,Helvetica,sans-serif;"><table width="100%" cellpadding="0" cellspacing="0" style="background:#f5f5f5;padding:24px 0;"><tr><td align="center"><table width="600" cellpadding="0" cellspacing="0" style="background:#ffffff;border-radius:8px;overflow:hidden;box-shadow:0 1px 4px rgba(0,0,0,0.08);">'
    + '<tr><td style="padding:24px 32px 16px;text-align:center;border-bottom:1px solid #C8E6FF;"><img src="' + MAIL_LOGO + '" alt="xperise" width="160" style="display:block;margin:0 auto;"></td></tr>'
    + '<tr><td style="background:' + MAIL_TEAL + ';padding:20px 32px;text-align:center;"><p style="margin:0;color:#ffffff;font-size:19px;font-weight:700;line-height:1.4;">' + title + '</p></td></tr>'
    + '<tr><td style="padding:32px;font-size:14px;color:#505050;line-height:1.7;">' + bodyHtml + '</td></tr>'
    + '<tr><td style="padding:0 32px 28px;font-size:12px;color:#8a8a8a;line-height:1.6;border-top:1px solid #eee;padding-top:16px;">Email này được gửi từ hệ thống đối soát xperise. Vui lòng trả lời trực tiếp email này để phản hồi.</td></tr>'
    + mailFooter()
    + '</table></td></tr></table></body></html>';
}
function mailHtml(s) {
  const nhom = esc(mailNhom(s)); const kw = esc(periodWordsFullM(mailKy(s), mailPhamVi(s)));
  return mailShell('Bảng kê dịch vụ ' + kw,
    '<p style="margin:0 0 16px;">Thân gửi <strong>' + nhom + '</strong>,</p>'
    + '<p style="margin:0 0 16px;">xperise xin gửi lời cảm ơn chân thành đến Quý doanh nghiệp đã lựa chọn sử dụng dịch vụ của chúng tôi. Dưới đây là bảng kê dịch vụ mà Quý doanh nghiệp đã sử dụng trong kỳ <strong>' + kw + '</strong>.</p>'
    + '<p style="margin:0;">Bảng kê dịch vụ được đính kèm trong email này.</p>'
    + '<div style="background:#F3FBFA;border-left:3px solid ' + MAIL_TEAL + ';padding:14px 16px;margin-top:24px;border-radius:4px;"><p style="margin:0 0 8px;font-weight:700;color:#0d4f48;">Lưu ý quan trọng</p>'
    + '<p style="margin:0 0 6px;">• Quý khách vui lòng xác nhận bảng kê bằng cách trả lời trực tiếp email này.</p>'
    + '<p style="margin:0 0 6px;">• Vui lòng thanh toán theo thời gian đã thỏa thuận trong hợp đồng.</p>'
    + '<p style="margin:0;">• Chúng tôi có chiết khấu cho việc thanh toán sớm căn cứ theo thỏa thuận trong hợp đồng.</p></div>');
}
function mailPlain(s) {
  const kw = periodWordsFullM(mailKy(s), mailPhamVi(s));
  return 'Thân gửi ' + mailNhom(s) + ',\n\nxperise xin gửi lời cảm ơn chân thành đến Quý doanh nghiệp đã lựa chọn sử dụng dịch vụ của chúng tôi. Dưới đây là bảng kê dịch vụ mà Quý doanh nghiệp đã sử dụng trong kỳ ' + kw + '.\n\nBảng kê dịch vụ được đính kèm trong email này.\n\nLưu ý quan trọng\n• Quý khách vui lòng xác nhận bảng kê bằng cách trả lời trực tiếp email này.\n• Vui lòng thanh toán theo thời gian đã thỏa thuận trong hợp đồng.\n• Chúng tôi có chiết khấu cho việc thanh toán sớm căn cứ theo thỏa thuận trong hợp đồng.\n\nEmail này được gửi từ hệ thống đối soát xperise. Vui lòng trả lời trực tiếp email này để phản hồi.\n\n' + mailFooterText();
}

start();
}
