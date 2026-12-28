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

const S = { skrefs: {}, ready: false, org: null, wfs: [], cts: [], sts: [], evs: [], skills: [], agents: [], me: null, owner: false, prof: {}, acting: null, draft: {}, lines: {}, raw: {}, pdf: {}, pdfBufs: {}, busy: {}, loadNote: '' };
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
  (S._wfs || S.wfs).forEach((w) => (w.customRoles || []).forEach((r) => { if (seen.has(r.id)) return; seen.add(r.id); ROLES.push({ id: r.id, name: r.name, req: false, custom: true, wf: w.id, agent: 'Agent ' + r.name, steps: [] }); RNAME[r.id] = r.name; if (typeof CZ_ROLE !== 'undefined') CZ_ROLE[r.id] = r.name; }));
}
const rolesOfWf = (wf) => ROLES.filter((r) => !r.custom || r.wf === (wf && wf.id));
const MODELS = [
  { id: 'opus', name: 'Claude Opus', tier: 'complex', cost: 3, note: 'Mạnh nhất, đọc PDF dài' },
  { id: 'sonnet', name: 'Claude Sonnet', tier: 'default', cost: 1, note: 'Cân bằng, gợi ý của mẫu' },
  { id: 'haiku', name: 'Claude Haiku', tier: 'quick', cost: 0.3, note: 'Nhanh, rẻ' },
  { id: 'gpt4o', name: 'GPT-4o', na: true, note: 'Chưa hỗ trợ' },
  { id: 'gemini', name: 'Gemini Pro', na: true, note: 'Chưa hỗ trợ' }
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
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  pin: '<path d="M12 17v4"/><path d="M8 3h8l-1 6 3 4H6l3-4z"/>',
  clip: '<path d="M21 11.5 12.5 20a5 5 0 0 1-7-7L14 4.5a3.5 3.5 0 0 1 5 5L10.5 18a2 2 0 0 1-3-3L15 7.5"/>',
  home: '<path d="M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6h-6v6H4a1 1 0 0 1-1-1z"/>',
  wf: '<rect x="3" y="3" width="7" height="7" rx="2"/><rect x="14" y="14" width="7" height="7" rx="2"/><path d="M6.5 10v3.5a2 2 0 0 0 2 2H14"/>',
  spark: '<path d="M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9z"/><path d="M19 15l.7 1.8 1.8.7-1.8.7L19 20l-.7-1.8-1.8-.7 1.8-.7z"/>',
  layers: '<path d="M12 3 3 8l9 5 9-5z"/><path d="M3 13l9 5 9-5"/>',
  folder: '<path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>',
  chat: '<path d="M4 5h16v11H9l-5 4z"/><path d="M8 9.5h8M8 12.5h5"/>',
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
  modal('<h2>' + esc(title) + '</h2><label class="f">' + esc(label) + '<textarea id="askv" placeholder="' + esc((opt && opt.ph) || '') + '">' + esc((opt && opt.value) || '') + '</textarea></label><div class="row"><button class="btn" data-m="close">Huỷ</button><button class="btn pri sp" data-m="ok">' + esc((opt && opt.btn) || 'Xác nhận') + '</button></div>',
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
  if (/^skills\/[^/]+$/.test(p) && data && Array.isArray(data.versions)) data = await skOffload(p.slice(7), data);
  try { if (merge) await ref(p).update(data); else await ref(p).set(data); }
  catch (e) { toast(e && e.code === 'quota_exceeded' ? 'Kho dữ liệu đã đầy, cần xoá bớt bản cũ' : 'Không lưu được (' + ((e && e.code) || 'lỗi') + ')'); throw e; }
};
const logEv = (wf, act, detail, target) => { if (!db) return; db.collection('events').add({ at: nowISO(), uid: S.me && S.me.id, role: S.acting, wf: wf || '', act, detail: detail || '', target: target || '' }).catch(() => {}); };
const wfOf = (id) => S.wfs.find((w) => w.id === id);
const ctOf = (id) => S.cts.find((c) => c.id === id);
const stOf = (id) => S.sts.find((s) => s.id === id);
const realAdmin = (wf) => !!(S.me && wf && ((wf.admins || []).includes(S.me.id) || wf.createdBy === S.me.id || (S.me.email && (wf.adminEmails || []).some((e) => String(e).toLowerCase() === String(S.me.email).toLowerCase())))) || S.realOwner;
/* đóng vai: người thiết lập chọn một vai trò khác "Người thiết lập" thì giao diện y như người giữ vai trò đó thấy (menu, nút, trang); quyền thật vẫn giữ để đóng vai được */
/* xem như một người cụ thể (S.asUid): vai trò, workflow và giao diện của đúng người đó; thao tác vẫn ghi tên bạn */
const viewMe = () => S.asUid ? { id: S.asUid, email: S.asEmail || '' } : S.me;
const personAdmin = (wf) => !!(wf && S.asUid && (wf.createdBy === S.asUid || (wf.admins || []).includes(S.asUid) || (S.asEmail && (wf.adminEmails || []).some((e) => String(e).toLowerCase() === S.asEmail.toLowerCase()))));
const isAdmin = (wf) => S.asUid ? S.acting === 'admin' && personAdmin(wf) : !S.pv && realAdmin(wf);
const pvCan = () => !!(S.realOwner || (S._wfs || S.wfs || []).some(realAdmin));
function applyPv() { if (S.asUid && !pvCan()) S.asUid = null; S.pv = !!S.asUid || !!(S.acting && S.acting !== 'admin' && pvCan()); S.owner = !!S.realOwner && !S.pv; document.body.classList.toggle('asrole', S.pv); }
const PV_BLOCK = ['home', 'members', 'log', 'setup', 'mailcfg'];
const inRole = (wf, r) => { const V = viewMe(); if (!V || !wf || !wf.roles || !wf.roles[r]) return false; return (wf.roles[r].people || []).some((p) => p.uid === V.id || (p.email && V.email && p.email.toLowerCase() === V.email.toLowerCase())); };
/* phân quyền xem: chỉ thấy workflow mình thiết lập hoặc giữ vai trò (chủ tổ chức thấy hết), cùng hợp đồng và bảng kê của các workflow đó */
const wfVisible = (w) => !!w && ((S.asUid ? personAdmin(w) : realAdmin(w)) || rolesOfWf(w).some((r) => inRole(w, r.id)));
function visApply() {
  const W = (S._wfs || S.wfs || []); S.wfs = W.filter(wfVisible); const ok = new Set(S.wfs.map((w) => w.id));
  if (S._cts) S.cts = S._cts.filter((c) => ok.has(c.wf)); if (S._sts) S.sts = S._sts.filter((x) => ok.has(x.wf));
}
const canAct = (wf, r) => r === 'admin' ? realAdmin(wf) : (inRole(wf, r) || realAdmin(wf));
const acts = (wf, r) => S.acting === r && canAct(wf, r);
const myRoles = () => { const set = new Set(); S.wfs.forEach((w) => { if (S.asUid ? personAdmin(w) : realAdmin(w)) { set.add('admin'); ROLES.forEach((r) => set.add(r.id)); } ROLES.forEach((r) => inRole(w, r.id) && set.add(r.id)); }); if (!S.wfs.length) set.add('admin'); return ['admin'].concat(ROLES.map((r) => r.id)).filter((x) => set.has(x)); };
const roleAgent = (wf, r) => { const x = wf && wf.roles && wf.roles[r]; if (!x || x.mode === 'khong' || !x.agentId) return null; const a = S.agents.find((g) => g.id === x.agentId); return a && a.status !== 'archived' && a.status !== 'paused' ? a : null; };
const agentOf = (wf, r) => { const x = wf && wf.roles && wf.roles[r]; if (!x) return null; if (x.mode === 'khong') return null; const ag = roleAgent(wf, r); if (ag) return MODELS.find((m) => m.id === ag.model) || MODELS[1]; if (x.mode === 'nguoi_chon') return null; return MODELS.find((m) => m.id === (x.model || 'sonnet')) || MODELS[1]; };
/* tham số hợp đồng: 2 nhóm cố định + nhóm "Giá và chính sách công tác" riêng từng hợp đồng (agent đề xuất, người thêm/xoá) */
const POLICY_STD = C.PARAMS[2][1];
const ctPolicy = (ct) => { if (ct && Array.isArray(ct.policy)) return ct.policy.map((x) => [x.id, x.k, x.t || 'text', x.src]); const P = (ct && ct.params) || {}; return POLICY_STD.some(([id]) => P[id] && P[id].v) ? POLICY_STD.map((x) => x.concat(['mau'])) : []; };
const ctGroups = (ct) => [C.PARAMS[0], C.PARAMS[1], [C.PARAMS[2][0], ctPolicy(ct), true]];
const ctList = (ct) => ctGroups(ct).flatMap(([g, items]) => items.map(([id, k, t]) => ({ id, k, t, g })));
const NUMT = ['money', 'int', 'pct'];
const pnum = (ct) => { const p = {}; const P = (ct && ct.params) || {}; ctList(ct).forEach((d) => { const x = P[d.id]; if (!x) return; p[d.id] = (d.t === 'money' || d.t === 'int' || d.t === 'pct') ? (x.num != null && x.num !== '' ? +x.num : C.num(x.v)) : x.v; }); if (!p.vat) p.vat = 8; return p; };
const linesKey = (sid) => sid;

async function start() {
  render();
  try { [db, user, sample, assets, downloads] = await Promise.all(['db', 'user', 'sample', 'assets', 'downloads'].map((n) => window.claude && window.claude.use ? window.claude.use(n).catch(() => null) : null)); } catch (e) { /* trang vẫn chạy ở chế độ chỉ xem */ }
  if (user) { try { S.me = await user.me(); S.realOwner = !!(await user.isOwner()); S.owner = S.realOwner; } catch (e) { S.me = null; } }
  if (S.me && S.me.id) S.prof[S.me.id] = { name: S.me.name || 'Bạn' };
  try { S.acting = localStorage.getItem('hdbk-acting'); const as = JSON.parse(localStorage.getItem('hdbk-as') || 'null'); if (as && as.uid) { S.asUid = as.uid; S.asEmail = as.email || ''; } } catch (e) { /* không có bộ nhớ trình duyệt */ }
  try { S.sideMin = localStorage.getItem('hdbk-side-min') === '1'; } catch (e) { /* bỏ qua */ }
  if (!db) { S.ready = true; S.loadNote = 'Không kết nối được kho dữ liệu. Cần đăng nhập claude.ai và mở trang trong tổ chức để dùng.'; render(); return; }
  const timer = setTimeout(() => { if (!S.ready) { S.loadNote = 'Chưa tải được dữ liệu, có thể mạng chậm. Trang sẽ tự cập nhật khi kết nối được.'; S.ready = true; render(); } }, 10000);
  const done = { o: 0, w: 0, c: 0, s: 0 };
  const fin = (k, snap) => { if (snap && snap.metadata && !snap.metadata.fromCache) done[k] = 1; if (done.o && done.w && done.c && done.s) { clearTimeout(timer); S.ready = true; S.loadNote = ''; } schedule(); };
  const err = (e) => { clearTimeout(timer); S.ready = true; S.loadNote = 'Mất kết nối kho dữ liệu (' + ((e && e.code) || 'lỗi') + ').'; render(); };
  db.doc('org/main').onSnapshot((s) => { S.org = s.exists ? Object.assign({}, s.data()) : null; fin('o', s); }, err);
  db.doc(TPL_DOC).onSnapshot((s) => { S.tplCfg = s.exists ? Object.assign({}, s.data()) : null; schedule(); }, () => {});
  db.collection('workflows').onSnapshot((q) => { S._wfs = q.docs.map((d) => Object.assign({ id: d.id }, d.data())); syncRoles(); visApply(); setTimeout(() => { try { ensureWfGroups(); } catch (e) { console.error(e); } }, 1500); needProfiles(S._wfs.flatMap((w) => [w.createdBy].concat(Object.values(w.roles || {}).flatMap((r) => (r.people || []).map((p) => p.uid))))); fin('w', q); }, err);
  db.collection('contracts').onSnapshot((q) => { S._cts = q.docs.map((d) => Object.assign({ id: d.id }, d.data())); visApply(); fin('c', q); setTimeout(() => { try { gateTick(); } catch (e) { console.error(e); } }, 1500); }, err);
  db.collection('statements').onSnapshot((q) => { S._sts = q.docs.map((d) => Object.assign({ id: d.id }, d.data())); visApply(); needProfiles(S.sts.flatMap((s) => (s.approvals || []).map((a) => a.uid).concat(s.createdBy ? [s.createdBy] : []))); fin('s', q); setTimeout(() => { try { gateTick(); } catch (e) { console.error(e); } }, 1500); }, err);
  if (window.MLX) window.MLX.start();
  db.collection('skillrefs').onSnapshot((q) => { q.docs.forEach((d) => { S.skrefs[d.id] = d.data(); }); schedule(); }, () => {});
  db.collection('skills').onSnapshot((q) => { S.skills = q.docs.map((d) => normSkill(Object.assign({ id: d.id }, d.data()))); S.skLoaded = 1; schedule(); }, () => {});
  db.collection('agents').onSnapshot((q) => { S.agents = q.docs.map((d) => Object.assign({ id: d.id }, d.data())); S.agLoaded = 1; needProfiles(S.agents.map((a) => a.owner)); schedule(); setTimeout(ensurePersonalAgent, 1500); }, () => {});
  db.collection('threads').onSnapshot((q) => { S.ths = q.docs.map((d) => Object.assign({ id: d.id }, d.data())); S.thLoaded = 1; schedule(); setTimeout(() => { try { ensureWfGroups(); } catch (e) { console.error(e); } }, 1200); }, () => {});
  db.collection('stcomments').onSnapshot((q) => { S.stc = q.docs.map((d) => Object.assign({ id: d.id }, d.data())); needProfiles(S.stc.map((c) => c.uid).filter(Boolean)); schedule(); }, () => {});
  if (S.me && S.me.id) {
    db.collection('notifs').where('to', '==', S.me.id).onSnapshot((q) => { S.notifs = q.docs.map((d) => Object.assign({ id: d.id }, d.data())); schedule(); }, () => {});
    db.collection('todos').onSnapshot((q) => { S.todos = q.docs.map((d) => Object.assign({ id: d.id }, d.data())); schedule(); }, () => {});
    db.collection('chats').where('uid', '==', S.me.id).onSnapshot((q) => { const o = {}; q.docs.forEach((d) => { o[d.id] = d.data(); }); S.chatDocs = o; schedule(); }, () => {});
    db.doc('prefs/' + S.me.id).onSnapshot((d) => { S.prefs = d.exists ? d.data() : {}; schedule(); }, () => {});
    setTimeout(() => { const old = new Date(Date.now() - 90 * 864e5).toISOString(); (S.notifs || []).filter((n) => String(n.at) < old).slice(0, 50).forEach((n) => db.doc('notifs/' + n.id).delete().catch(() => {})); }, 8000);
  }
  if (!gateT) gateT = setInterval(() => { try { gateTick(); } catch (e) { console.error(e); } }, 20000);
  db.collection('events').orderBy('at', 'desc').limit(120).onSnapshot((q) => { S.evs = q.docs.map((d) => Object.assign({ id: d.id }, d.data())); needProfiles(S.evs.map((e) => e.uid)); schedule(); }, () => {});
}

async function loadLines(sid) {
  if (S.lines[sid] || !db) return S.lines[sid];
  S.lines[sid] = { loading: true, flights: [], hotels: [] };
  try {
    const q = await db.collection('stlines').where('sid', '==', sid).get();
    const parts = q.docs.map((d) => d.data()).sort((a, b) => (a.kind === b.kind ? a.n - b.n : a.kind < b.kind ? -1 : 1));
    const L = { flights: [], hotels: [], fullF: [], fullH: [] };
    parts.forEach((p) => { const T = ({ f: L.flights, h: L.hotels, F: L.fullF, H: L.fullH, XF: (L.exF = L.exF || []), XH: (L.exH = L.exH || []), BF: (L.baseF = L.baseF || []), BH: (L.baseH = L.baseH || []) })[p.kind]; if (T) T.push(...p.rows.map((r) => JSON.parse(r))); });
    L.hasEx = parts.some((p) => p.kind === 'XF' || p.kind === 'XH');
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
/* đổi tab trong cùng một bảng kê / workflow / hợp đồng / agent: giữ chỗ đang xem; sang trang khác mới cuộn lên đầu */
let lastPage = (location.hash || '#home').slice(1).split('-').slice(0, 2).join('-');
window.addEventListener('hashchange', () => { const pg = (location.hash || '#home').slice(1).split('-').slice(0, 2).join('-'); const same = pg === lastPage && /^(st|wf|ct|agent|skill|setup|mlx)-/.test(pg); lastPage = pg; const y = window.scrollY; render(); if (same) window.scrollTo(0, y); else window.scrollTo(0, 0); });
const route = () => (location.hash || '#home').slice(1).split('-');

function render() {
  const a = document.activeElement; const fid = a && a.id; const sel = a && a.selectionStart != null ? [a.selectionStart, a.selectionEnd] : null;
  const [r, ...rest] = route();
  const bare = r === 'setup' || r === 'role' || r === 'new';
  $('#app').classList.toggle('bare', bare);
  renderSide();
  if (S.pv && S.ready && PV_BLOCK.includes(r) && !S.wfs.some(isAdmin)) { location.replace('#chat-viec'); return; }
  if (!S.landed && S.ready) { S.landed = 1; if (!location.hash && S.acting && S.acting !== 'admin') { location.replace('#chat-viec'); return; } }
  const v = $('#view'); const top = $('#top');
  top.innerHTML = '';
  if (!S.ready) { v.innerHTML = '<p class="sub">Đang tải dữ liệu…</p>'; return; }
  if (!S.impTried && S.skLoaded && S.me && canAsset(null) && (!S.skills.some((x) => x.pack) || S.skills.some((x) => x.pack && x.pack.version < PACK_VERSION))) { S.impTried = 1; setTimeout(() => A['sk-import']({ auto: 1 }), 0); }
  if (r === 'mlx' && window.MLX && window.MLX.keep(rest)) return; // trang MLX tự vẽ phần thay đổi
  let html = '';
  try {
    if (r === 'new') { top.innerHTML = wizBar(null, 1); html = vNew(); }
    else if (r === 'setup') { const wf = wfOf(rest[0]); top.innerHTML = wizBar(wf, +(rest[1] || 1)); html = vSetup(rest[0], +(rest[1] || 1)); }
    else if (r === 'role') { top.innerHTML = roleBar(wfOf(rest[0]), rest[1]); html = vRole(rest[0], rest[1]); }
    else if (r === 'workflows') html = vWorkflows();
    else if (r === 'bangke') html = vStList();
    else if (r === 'hopdong') { S.draft['dr-fd'] = 'hd'; html = vDataroom(); } // hợp đồng nằm trong Dataroom, không có trang riêng
    else if (r === 'wf') html = vWf(rest[0], rest[1] || 'tongquan');
    else if (r === 'mlx') html = window.MLX ? window.MLX.view(rest) : ''; // workflow Bảng kê taxi MLX: mlx.js
    else if (r === 'ct') html = vContract(rest[0]);
    else if (r === 'st') html = vStatement(rest[0], rest[1] || 'kiemtra');
    else if (r === 'stnew') html = vStNew(rest[0]);
    else if (r === 'members') html = vMembers();
    else if (r === 'agents') html = asTabs('agents') + vAgents();
    else if (r === 'mychat') { location.replace('#chat' + (rest[0] ? '-dm-' + rest[0] : '')); return; }
    else if (r === 'chat') html = vThreads(rest.length > 1 && thOf(rest.join('-')) ? rest.join('-') : rest[0], rest[1]);
    else if (r === 'agent') html = vAgent(rest[0]);
    else if (r === 'skills') html = asTabs('skills') + vSkills();
    else if (r === 'skill') html = vSkill(rest[0], rest[1], rest[2]);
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
  return '<header class="wiz"><div class="row"><div class="col" style="gap:2px"><span class="small muted">Workflows · Thiết lập workflow</span><span class="row" style="gap:8px"><span style="font-size:18px;line-height:24px;font-weight:700">' + esc(wf ? wf.name : 'Workflow mới') + '</span>' + (wf ? (isAdmin(wf) || S.owner ? '<button class="btn ghost sm" data-a="wf-rename" data-id="' + wf.id + '" title="Đổi tên workflow">Đổi tên</button>' : '') : '') + '</span></div><span class="sp small muted row" style="gap:6px">' + (wf ? ic('check', 's') + 'Đã lưu nháp' : '') + '</span>' + (wf && wf.status === 'draft' && isAdmin(wf) ? '<button class="btn ghost dan" data-a="wf-del" data-id="' + wf.id + '">Xoá workflow</button>' : '') + '<a class="btn" href="#workflows">Lưu &amp; thoát</a></div>'
    + '<ol aria-label="Các bước thiết lập">' + WIZ.map(([l, opt], i) => { const n = i + 1; const done = wf && (n < step || (wf.status === 'active' && n !== step)); const cur = n === step; const href = wf ? '#setup-' + wf.id + '-' + n : '#new'; return '<li><a href="' + href + '" class="' + (cur ? 'cur' : done ? 'done' : '') + '"' + (cur ? ' aria-current="step"' : '') + '><span class="c">' + (done ? ic('check', 's') : n) + '</span>' + l + (opt ? '<span class="opt">tuỳ chọn</span>' : '') + '</a>' + (n < WIZ.length ? ic('right', 's muted') : '') + '</li>'; }).join('') + '</ol></header>';
}
function roleBar(wf, rid) {
  return '<header class="wiz" style="padding-bottom:14px"><div class="row"><div class="col" style="gap:2px"><span class="small muted">Nhận vai trò · ' + esc(wf ? wf.name : '') + '</span><span style="font-size:18px;line-height:24px;font-weight:700">' + esc(RNAME[rid] || '') + '</span></div><a class="btn sp" href="#chat-viec">Để sau</a></div></header>';
}
const SNAV_FULL = [['#home', 'home', 'Tổng quan'], ['#chat', 'chat', 'Trò chuyện'], ['#workflows', 'wf', 'Quy trình'], ['#agents', 'spark', 'Agents & Skills'], ['#dataroom', 'folder', 'Dataroom'], ['#members', 'team', 'Thành viên'], ['#log', 'log', 'Nhật ký']];
const SNAV_USER = [['#chat', 'chat', 'Trò chuyện'], ['#workflows', 'wf', 'Quy trình'], ['#dataroom', 'folder', 'Dataroom'], ['#agents', 'spark', 'Agents & Skills']];
/* menu theo vai trò: người thiết lập và quản trị thấy đủ; người dùng thường 4 mục. Ẩn menu chỉ để gọn, quyền vẫn kiểm ở từng trang */
const snav = () => (S.owner || S.wfs.some(isAdmin) || !(S._wfs || S.wfs).length ? SNAV_FULL : SNAV_USER);
const NAV_OF = { home: '#home', workflows: '#workflows', wf: '#workflows', mlx: '#workflows', ct: '#workflows', hopdong: '#dataroom', st: '#workflows', bangke: '#workflows', stnew: '#workflows', mychat: '#chat', chat: '#chat', agents: '#agents', agent: '#agents', skills: '#agents', skill: '#agents', dataroom: '#dataroom', members: '#members', log: '#log' };

/* ô chọn "Đang xem như": vai trò chung hoặc một người cụ thể; tìm theo tên, email, vai trò, workflow */
function pvPeople() {
  const P = {}; const add = (uid, email, l) => { const k = uid || ('e:' + String(email || '').toLowerCase()); if (!uid && !email) return; if (S.me && (uid === S.me.id || (email && S.me.email && email.toLowerCase() === S.me.email.toLowerCase()))) return; const o = P[k] = P[k] || { uid: uid || '', email: email || '', roles: [] }; if (!o.uid && uid) o.uid = uid; if (!o.email && email) o.email = email; if (!o.roles.includes(l)) o.roles.push(l); };
  (S._wfs || S.wfs || []).filter((w) => w.status !== 'draft').forEach((w) => {
    [w.createdBy].concat(w.admins || []).filter(Boolean).forEach((u) => add(u, '', 'Người thiết lập · ' + (w.name || '')));
    rolesOfWf(w).forEach((r) => (((w.roles || {})[r.id] || {}).people || []).forEach((p) => add(p.uid, p.email, r.name + ' · ' + (w.name || ''))));
  });
  needProfiles(Object.values(P).map((o) => o.uid).filter(Boolean));
  /* người chỉ có email trong vai trò (mời bằng email): tìm tài khoản trùng email; không có thì vẫn hiện, xem theo email */
  const OL = (window.hdbkOrg && window.hdbkOrg.list) || []; const byMail = (e) => { const x = String(e || '').toLowerCase(); if (!x) return ''; const p = OL.find((y) => String(y.email || '').toLowerCase() === x); if (p) { if (!S.prof[p.id]) S.prof[p.id] = { name: p.name || x.split('@')[0], email: p.email }; return p.id; } const u = Object.keys(S.prof || {}).find((k) => String((S.prof[k] || {}).email || '').toLowerCase() === x); return u || ''; };
  const M = {}; Object.values(P).forEach((o) => { if (!o.uid) o.uid = byMail(o.email) || 'e:' + String(o.email).toLowerCase(); if (o.uid.indexOf('e:') === 0 && !S.prof[o.uid]) S.prof[o.uid] = { name: o.email, email: o.email }; if (S.me && o.uid === S.me.id) return; const m = M[o.uid]; if (m) { o.roles.forEach((r) => { if (!m.roles.includes(r)) m.roles.push(r); }); if (!m.email) m.email = o.email; } else M[o.uid] = o; });
  return Object.values(M).map((o) => Object.assign(o, { name: (S.prof[o.uid] && S.prof[o.uid].name) || o.email || pname(o.uid) })).sort((a, b) => a.name.localeCompare(b.name));
}
function pvRoleOpts() {
  const seen = {}; const out = [];
  (S._wfs || S.wfs || []).filter((w) => w.status !== 'draft').forEach((w) => rolesOfWf(w).forEach((r) => { (seen[r.id] = seen[r.id] || { id: r.id, name: r.name, wfs: [] }).wfs.push(w.name || ''); }));
  const L = Object.values(seen); const dupName = (n) => L.filter((x) => x.name === n).length > 1;
  L.forEach((x) => out.push({ id: x.id, name: x.name, sub: dupName(x.name) ? x.wfs.join(', ') : '' }));
  return out;
}
function pvSwitch() {
  const cur = S.asUid ? pname(S.asUid) + ' · ' + (RNAME[S.acting] || '') : S.pv ? RNAME[S.acting] || '' : 'Người thiết lập (bạn)';
  return '<div class="rolesw"><span>Đang xem như</span><button type="button" class="pvbtn" data-a="pv-open" aria-haspopup="dialog">' + (S.asUid ? avatar(S.asUid, 'sm') : '') + '<span style="flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;text-align:left">' + esc(cur) + '</span>' + ic('updown', 's') + '</button>'
    + (S.pv ? '<span>Giao diện y như ' + (S.asUid ? esc(pname(S.asUid)) : 'người giữ vai trò này') + ' thấy; thao tác vẫn ghi tên bạn.</span><button type="button" class="lnk small" data-a="pv-exit" style="align-self:flex-start">Về giao diện của bạn</button>' : '<span>Chọn vai trò hoặc một người để xem và làm y như họ.</span>') + '</div>';
}
function pvOpen() {
  const ppl = pvPeople(); const R = pvRoleOpts();
  const item = (attrs, main, sub, on, sv) => '<button type="button" class="czrow pvopt' + (on ? ' on' : '') + '" data-m="pick" ' + attrs + ' data-s="' + esc(C.norm(sv)) + '" style="text-align:left"><span class="col" style="gap:0;flex:1;min-width:0"><b class="small">' + main + '</b>' + (sub ? '<span class="small muted" style="white-space:normal">' + esc(sub) + '</span>' : '') + '</span></button>';
  modal('<h2>Xem như</h2><input type="search" id="pv-q" placeholder="Tìm người, vai trò hoặc workflow…" autocomplete="off">'
    + '<div class="col" style="gap:2px;max-height:56vh;overflow:auto" id="pv-list">'
    + item('data-k="me"', 'Người thiết lập (bạn)', 'Giao diện đầy đủ của bạn', !S.pv, 'nguoi thiet lap ban')
    + '<span class="eyebrow pvsec" style="padding:10px 8px 4px">Vai trò chung</span>'
    + R.map((r) => item('data-k="role" data-v="' + esc(r.id) + '"', esc(r.name), r.sub, S.pv && !S.asUid && S.acting === r.id, r.name + ' ' + r.sub)).join('')
    + '<span class="eyebrow pvsec" style="padding:10px 8px 4px">Người cụ thể</span>'
    + (ppl.map((o) => item('data-k="user" data-v="' + esc(o.uid) + '" data-e="' + esc(o.email) + '"', avatar(o.uid, 'sm') + ' ' + esc(o.name), o.roles.join('; '), S.asUid === o.uid, o.name + ' ' + o.email + ' ' + o.roles.join(' '))).join('') || '<span class="small muted" style="padding:4px 8px">Chưa có thành viên nào khác trong workflow.</span>')
    + '</div><div class="row"><button class="btn" data-m="close">Đóng</button></div>',
  (a, m, close) => { if (a !== 'pick') return; const b = m.querySelector('[data-m=pick]:focus') || document.activeElement; const k = b && b.dataset.k; if (!k) return; close(); pvSet(k, b.dataset.v, b.dataset.e); });
  setTimeout(() => { const q = $('#pv-q'); if (!q) return; q.focus(); q.oninput = () => { const v = C.norm(q.value || ''); document.querySelectorAll('#pv-list .pvopt').forEach((x) => { x.hidden = !!v && !x.dataset.s.includes(v); }); document.querySelectorAll('#pv-list .pvsec').forEach((x) => { x.hidden = !!v; }); }; }, 0);
};
function pvSet(k, v, e) {
  if (k === 'user') { S.asUid = v; S.asEmail = e || ''; visApply(); const r = myRoles(); S.acting = r.find((x) => x !== 'admin') || r[0] || null; }
  else { S.asUid = null; S.asEmail = ''; visApply(); S.acting = k === 'me' ? 'admin' : v; }
  try { localStorage.setItem('hdbk-acting', S.acting || ''); localStorage.setItem('hdbk-as', JSON.stringify(S.asUid ? { uid: S.asUid, email: S.asEmail } : null)); } catch (er) { /* bỏ qua */ }
  applyPv(); toast(S.asUid ? 'Đang xem như ' + pname(S.asUid) : S.pv ? 'Đang xem như vai trò ' + (RNAME[S.acting] || '') : 'Về giao diện của bạn');
  if (S.pv && PV_BLOCK.includes(route()[0]) && !S.wfs.some(isAdmin)) location.hash = '#chat-viec'; else if (!S.pv && route()[0] === 'chat' && route()[1] === 'viec') location.hash = '#home'; else render();
}
/* Agents & Skills: một mục menu, hai tab con (giữ giao diện từng trang) */
const asTabs = (cur) => '<nav class="row astabs" aria-label="Agents và Skills">' + [['#agents', 'agents', 'Agents', S.agents.filter((a) => agSeen(a) && a.status !== 'archived').length], ['#skills', 'skills', 'Skills', S.skills.filter((k) => skSeen(k) && k.status !== 'archived').length]].map(([h, k, l, n]) => '<a href="' + h + '" class="' + (cur === k ? 'on' : '') + '"' + (cur === k ? ' aria-current="page"' : '') + '>' + l + ' <span class="muted">' + n + '</span></a>').join('') + '</nav>';
function renderSide() {
  const cur = NAV_OF[route()[0]] || '#home';
  const roles = myRoles();
  if (!S.acting || !roles.includes(S.acting)) S.acting = roles[0] || null;
  applyPv();
  const nTask = tasks().length;
  const opts = roles.map((r) => '<option value="' + r + '"' + (S.acting === r ? ' selected' : '') + '>' + esc(RNAME[r]) + '</option>').join('');
  const anyAdmin = pvCan(); const o = S.org || {};
  const mini = !!S.sideMin; const app = $('#app'); if (app) app.classList.toggle('mini', mini);
  const tg = '<button type="button" class="sidetg" data-a="side-tg" aria-expanded="' + (!mini) + '" aria-controls="side" title="' + (mini ? 'Mở rộng thanh bên' : 'Thu gọn thanh bên') + '" aria-label="' + (mini ? 'Mở rộng thanh bên' : 'Thu gọn thanh bên') + '"><svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="4" width="18" height="16" rx="2"/><path d="M9 4v16"/>' + (mini ? '<path d="m13 10 2 2-2 2"/>' : '<path d="m16 10-2 2 2 2"/>') + '</svg></button>';
  $('#side').innerHTML = '<div class="logo"><img src="img/xperise-logo.png" alt="xperise" style="height:28px;width:auto;display:block">' + tg + '</div>'
    + '<nav class="navl" aria-label="Điều hướng chính">' + snav().map(([h, i, l]) => '<a class="nav' + (cur === h ? ' on' : '') + '" href="' + h + '"' + (mini ? ' title="' + esc(l) + '" aria-label="' + esc(l) + '"' : '') + '>' + ic(i) + '<span style="flex:1">' + l + '</span>' + (h === '#chat' && (nTask + unreadN()) ? '<span class="n">' + (nTask + unreadN()) + '</span>' : '') + '</a>').join('') + '</nav>'
    + '<div class="sidefoot"><div class="sep"></div>'
    + (anyAdmin ? pvSwitch() : mlxCs() ? '' : roles.length ? '<label class="rolesw">Đang làm với vai trò<select id="actsel" aria-label="Vai trò đang làm">' + opts + '</select>' + (S.pv ? '<span>Đang xem y như người giữ vai trò ' + esc(RNAME[S.acting] || '') + ' thấy; thao tác vẫn ghi đúng tên bạn.</span><button type="button" class="lnk small" data-a="pv-exit" style="align-self:flex-start">Về giao diện Người thiết lập</button>' : anyAdmin ? '<span>Chọn vai trò khác để xem và làm y như người giữ vai trò đó.</span>' : '') + '</label>' : '')
    + (S.me ? '<div class="who">' + avatar(S.me.id) + '<span><b>' + esc(S.me.name || 'Bạn') + '</b><small>' + (S.asUid ? 'đang xem như ' + esc(pname(S.asUid)) : S.pv ? esc(RNAME[S.acting] || '') + ' · đang đóng vai' : anyAdmin ? 'Quản trị tổ chức' : mlxCs() ? 'CS' : esc(roles.map((r) => RNAME[r]).join(', '))) + '</small></span></div>' : '<div class="who muted">Chưa đăng nhập</div>')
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
      if (r === ctPrep(wf) && (c.status === 'draft' || c.status === 'returned' || c.status === 'new')) out.push({ wf, t: (c.status === 'returned' ? 'Sửa hợp đồng bị trả về: ' : 'Kiểm tham số hợp đồng: ') + ctName(c), d: 'Chặng 1 · bước 1.1', href: '#ct-' + c.id, tone: c.status === 'returned' ? 'err' : '' });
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
  if (window.MLX) out.push(...window.MLX.tasks(r));
  return out;
}
/* tên khách: bỏ phần ngoặc là chú thích của hợp đồng ("(bên sử dụng dịch vụ, được gọi là Bên B…)", "(sau đây gọi là…)"); giữ ngoặc là một phần tên (ví dụ "(Việt Nam)") */
const NOTE_KW = '(bên\\s|bên$|được gọi|gọi là|gọi tắt|gọi khách|sau đây|viết tắt|sử dụng dịch vụ|cung cấp dịch vụ|ô chữ ký|chữ ký|party|hereinafter|referred|hợp đồng|khách hàng là)';
/* chú thích sau dấu gạch dài, chấm phẩy, phẩy, hai chấm hoặc gạch có khoảng trắng ("— bên sử dụng dịch vụ, được gọi là Bên B…"): bỏ từ dấu đó tới hết; gạch nối trong tên ("ĐỒNG TÂM - MIỀN TRUNG") giữ vì sau đó không có chữ chú thích */
const NOTE_TAIL = new RegExp('\\s*(?:[—–:,]|\\s-\\s)\\s*(?:[^\\s—–;:,]+\\s+){0,8}?' + NOTE_KW + '[\\s\\S]*$', 'i');
/* tên pháp lý không có dấu chấm phẩy: từ ";" trở đi luôn là ghi chú ("…Ý TƯỞNG VIỆT; hợp đồng gọi khách hàng là Bên B") */
const SEMI_TAIL = /\s*;[\s\S]*$/;
const cleanName = (v) => String(v == null ? '' : v).replace(/\s*[(（][^()（）]*?(bên\s|bên$|gọi là|gọi tắt|sau đây|viết tắt|party|hereinafter|referred|dịch vụ|hợp đồng)[^()（）]*[)）]/gi, '').replace(SEMI_TAIL, '').replace(NOTE_TAIL, '').replace(/[\s,;:–-]+$/, '').replace(/\s{2,}/g, ' ').trim();
const ctName = (c) => cleanName((c.params && c.params.ten && c.params.ten.v) || c.custName || c.fileName || 'hợp đồng mới') || 'hợp đồng mới';
const stLabel = (s) => (s.code || s.customerName || 'Khách') + ' ' + periodName(s) + (s.version > 1 ? ' (bản ' + s.version + ')' : '');
const periodName = (s) => { const d = fromIso(s.from); if (!d) return ''; return 'T' + String(d.getMonth() + 1).padStart(2, '0') + '.' + d.getFullYear() + (s.dot ? ' Đợt ' + s.dot : ''); };

function vHome() {
  if (!S.wfs.length && window.MLX && window.MLX.can()) { const T0 = tasks(); return '<div class="col" style="gap:4px"><span class="crumb">Tổng quan</span><h1>Chào ' + esc((S.me && S.me.name) || 'bạn') + ', có ' + T0.length + ' việc chờ bạn</h1></div>' + (T0.length ? '<div class="col" style="gap:8px">' + T0.map(workCard).join('') + '</div>' : '') + window.MLX.card(); }
  if (!S.wfs.length) return '<section class="hero"><span class="ic">' + ic('wf') + '</span><div class="col" style="gap:6px;flex:1"><h1>Chưa có workflow nào</h1><p class="sub">Mô tả vấn đề, chọn mẫu Hợp đồng &amp; Bảng kê, gán người và agent rồi kích hoạt. Sau đó Kế toán tải hợp đồng và file bảng kê raw để chạy bảng kê thật.</p></div><a class="btn pri" href="#new">' + ic('plus', 's') + 'Tạo workflow đầu tiên</a></section>';
  const T = tasks(); const r = S.acting; const f = S.draft['home-f'] || 'all';
  const kind = (t) => t.tone === 'err' ? 'tra' : t.tone === 'warn' ? 'duyet' : 'khac';
  const tabs = [['all', 'Tất cả'], ['duyet', 'Chờ duyệt'], ['tra', 'Bị trả về'], ['khac', 'Việc khác']];
  const list = T.filter((t) => f === 'all' || kind(t) === f);
  const icon = (t) => /hợp đồng|tham số|cấu hình/i.test(t.t) ? 'HĐ' : /bảng kê/i.test(t.t) ? 'BK' : /vai trò/i.test(t.t) ? 'VT' : 'WF';
  const live = S.sts.filter((s) => s.status !== 'superseded');
  return '<div class="col" style="gap:4px"><span class="crumb">Tổng quan · ' + esc((S.me && S.me.name) || '') + ', ' + esc(RNAME[r] || '') + '</span><h1>Chào ' + esc((S.me && S.me.name) || 'bạn') + ', có ' + T.length + ' việc chờ bạn</h1></div>'
    + '<div class="g4">' + [['Hợp đồng đang hiệu lực', S.cts.filter((c) => c.status === 'active').length, 'trên ' + S.cts.length + ' hợp đồng'], ['Bảng kê đang chạy', live.filter((s) => ['draft', 'returned', 'review', 'submitted', 'cao_ok', 'hod_ok', 'approved'].includes(s.status)).length, 'soạn, sửa, duyệt'], ['Đã gửi, chờ khách', live.filter((s) => s.status === 'sent' || s.status === 'disputed').length, 'gồm khách báo lệch'], ['Lượt gọi AI', S.wfs.reduce((a, w) => a + ((w.usage && w.usage.calls) || 0), 0), 'mọi workflow']].map(([l, n, sub]) => '<div class="kpi"><span>' + l + '</span><b>' + n + '</b><span>' + sub + '</span></div>').join('') + '</div>'
    + '<div class="g75"><section class="card" style="gap:10px"><span class="eyebrow">Việc của tôi</span><div class="row" style="gap:12px"><span style="flex:1">' + (T.length ? 'Bạn có <b>' + T.length + ' việc</b> chờ vai trò ' + esc(RNAME[r] || '') + (T.filter((t) => t.tone === 'err').length ? ', trong đó ' + T.filter((t) => t.tone === 'err').length + ' bị trả về' : '') + '.' : 'Không có việc nào chờ vai trò ' + esc(RNAME[r] || '') + '.') + '</span><a class="btn pri" href="#chat-viec">Mở Việc của tôi</a></div><span class="small muted">Việc chờ chỉ ở một nơi: Trò chuyện › Việc của tôi. Tổng quan chỉ đếm.</span></section>'
    + (plCan() ? plPanel('home') : '')
    + '<section class="card"><div class="row"><span class="eyebrow">Hoạt động gần đây</span><a class="sp small" href="#log">Nhật ký</a></div><div class="list">' + (S.evs.slice(0, 8).map(evLine).join('') || '<span class="muted small">Chưa có hoạt động.</span>') + '</div></section></div>' + (S.wfs.some(isAdmin) ? agreeCard(null) : '');
}
/* PIC của bảng kê: người nộp gần nhất (Kế toán); chưa nộp thì người tạo bảng kê */
const stPic = (s) => { const a = (s.approvals || []).filter((x) => x.role === 'ketoan' && /^nộp/.test(x.act || '') && x.uid).slice(-1)[0]; return (a && a.uid) || s.createdBy || null; };
/* Bypass (Có/Không), mẫu VCB: chuyến đi duyệt bằng tờ trình (bỏ qua luồng duyệt) khi trường tờ trình chuyến đi (trip_passed_files) có dữ liệu → "Có", trống → "Không". Beautiful có trường bypass riêng thì dùng trường đó */
const bypassOf = (r) => { const v = [r.bypass, r.is_bypass, r.bypassed, r.trip_bypass].find((x) => x != null && x !== ''); if (v != null) return (v === true || v === 1 || /^(1|true|yes|có|co)$/i.test(String(v).trim())) ? 'Có' : 'Không'; return String(r.trip_passed_files || '').trim() ? 'Có' : 'Không'; };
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
  const tp = tplInfo();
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
      + '<article class="tpl feat"><div class="row">' + tag(wf.template === tp.id ? 'Đã chọn' : 'Mẫu nổi bật', 'solid') + tag('Đang phát hành', 'ok') + '<span class="small muted">' + esc(tp.dept) + ' · tác giả ' + esc(tp.by) + '</span>' + (tplCanEdit() ? '<button class="btn sm ghost sp" data-a="tpl-edit">' + ic('layers', 's') + 'Thiết lập mẫu</button>' : '') + '</div><span style="font-family:var(--font-family-display);font-weight:700;font-size:20px;line-height:24px">' + esc(tp.name) + '</span><span class="muted" style="white-space:pre-wrap">' + esc(tp.desc) + '</span>' + tplBaseNote(tp) + '<div class="row small muted"><span><b style="color:var(--color-text-default)">' + tp.nStage + '</b> chặng: ' + esc(tp.stageNames) + '</span><span><b style="color:var(--color-text-default)">' + tp.nRole + '</b> vai trò</span><span>Người + Agent</span><span>AI ước tính ~<b style="color:var(--color-text-default)">' + esc(tp.cost) + '</b></span><button class="btn ' + (wf.template === tp.id ? 'pri' : '') + ' sp" data-a="tpl" data-id="' + wf.id + '" data-t="' + tp.id + '">' + (wf.template === tp.id ? ic('check', 's') + 'Đã chọn' : 'Dùng mẫu này') + '</button></div></article>'
      + '<div class="g3">' + TEMPLATES.slice(1).map((t) => '<article class="tpl soon"><div class="row">' + tag('Sắp có') + '</div><h3>' + esc(t.name) + '</h3><span class="small muted" style="flex:1">' + esc(t.desc) + '</span><div class="row small muted"><span>' + esc(t.dept) + '</span><span>' + esc(t.shape) + '</span><span>AI ~' + esc(t.cost) + '</span></div></article>').join('') + '</div>';
  } else if (step === 2) {
    body = '<div><h1>' + esc(tp.name) + '</h1><p class="sub" style="white-space:pre-wrap">' + esc(tp.desc) + '</p>' + tplBaseNote(tp) + '</div><div class="g3">'
      + stagesOf(wf).map((g) => ['Chặng ' + g.num + ' · ' + g.name, g.steps.map((b, x) => codeOf(g, x) + ' ' + (b.name || '') + ' · ' + (CZ_ROLE[b.role] || RNAME[b.role] || b.role || '') + (b.mode && b.mode !== 'nguoi' ? ' (người + agent)' : '') + (b.cond && b.cond !== 'luon' ? ' · ' + ((CZ_COND.find((c) => c[0] === b.cond) || [])[1] || '').toLowerCase() : ''))]).map(([t, s]) => '<section class="card"><span class="eyebrow">' + esc(t.split(' · ')[0]) + '</span><h3>' + esc(t.split(' · ')[1]) + '</h3><ol style="margin:0;padding-left:18px" class="small">' + s.map((x) => '<li>' + esc(x) + '</li>').join('') + '</ol></section>').join('') + '</div>'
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
    + '<div class="col"><span class="eyebrow">Agent</span><div class="pill-btns">' + [['chon_ngay', 'Chọn ngay'], ['nguoi_chon', 'Để người nhận chọn'], ['khong', 'Không dùng agent']].map(([k, l]) => { const many = k === 'nguoi_chon' && (x.people || []).length > 1; const lockK = k === 'khong' && splitStep(wf, r.id); return '<button data-a="mode" data-id="' + wf.id + '" data-r="' + r.id + '" data-v="' + k + '" class="' + (mode === k ? 'on' : '') + '"' + ((many || lockK) && mode !== k ? ' disabled title="' + (many ? 'Vai trò có nhiều người: người thiết lập chọn agent' : 'Bước của vai trò đang để Hai bước nên cần agent duyệt trước') + '"' : '') + '>' + l + '</button>'; }).join('') + '</div>' + ((x.people || []).length > 1 ? '<span class="small muted">Vai trò có nhiều người nên "Để người nhận chọn" tắt, tránh người chọn sau ghi đè người trước.</span>' : '')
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
  return '<div class="row" style="align-items:flex-end"><div class="col" style="gap:6px"><h1>Workflows</h1><p class="sub">' + (S.owner ? 'Mọi workflow của công ty' : 'Workflow bạn thiết lập hoặc giữ vai trò') + ': đang chạy, đang thiết lập, tạm dừng. Bấm một workflow để vào xem, thao tác và kiểm tra.</p></div><a class="btn pri sp" href="#new">' + ic('plus', 's') + 'Tạo workflow mới</a></div>'
    + (S.wfs.length ? S.wfs.map((w) => { const sts = S.sts.filter((s) => s.wf === w.id && s.status !== 'superseded'); const ppl = [w.createdBy].concat(ROLES.flatMap((r) => (((w.roles || {})[r.id] || {}).people || []).map((p) => p.uid))).filter((v, i, a) => v && a.indexOf(v) === i);
      return '<article class="card big" style="display:grid;grid-template-columns:minmax(0,1.4fr) minmax(0,2fr) auto;gap:20px;align-items:center;' + (w.status === 'active' ? 'border:2px solid var(--color-border-primary,var(--color-action-theme-primary))' : '') + '"><div class="col" style="gap:4px"><div class="row" style="gap:8px"><span style="font-size:17px;line-height:24px;font-weight:700">' + esc(w.name) + '</span>' + tag(w.status === 'active' ? 'Đang chạy' : w.status === 'paused' ? 'Tạm dừng' : 'Đang thiết lập', w.status === 'active' ? 'ok' : w.status === 'paused' ? '' : 'warn') + '</div><span class="small muted">Từ mẫu xperise · ' + (w.status === 'draft' ? 'dừng ở bước ' + (w.step || 1) + '/6' : 'kích hoạt ' + dshow(w.activatedAt)) + '</span><div class="row" style="gap:4px;margin-top:4px">' + ppl.slice(0, 6).map((u) => avatar(u, 'sm')).join('') + '<span class="small muted">' + ppl.length + ' người</span></div></div>'
        + '<div class="g4" style="gap:8px">' + [['Hợp đồng', S.cts.filter((c) => c.wf === w.id).length], ['Bảng kê đang chạy', sts.filter((s) => ['draft', 'returned', 'review', 'submitted', 'cao_ok', 'hod_ok', 'approved'].includes(s.status)).length], ['Đã gửi khách', sts.filter((s) => ['sent', 'confirmed', 'silent', 'disputed'].includes(s.status)).length], ['Lượt gọi AI', ((w.usage || {}).calls || 0)]].map(([l, n]) => '<span class="col" style="gap:0;padding:8px 10px;border-radius:10px;background:var(--color-surface-secondary)"><b style="font-size:18px;line-height:24px">' + n + '</b><span class="small muted">' + l + '</span></span>').join('') + '</div>'
        + (w.status === 'draft' ? '<div class="row" style="gap:6px;flex-wrap:nowrap">' + (isAdmin(w) ? '<button class="btn ghost sm dan" data-a="wf-del" data-id="' + w.id + '">Xoá</button>' : '') + '<a class="btn" href="#setup-' + w.id + '-' + (w.step || 1) + '">Tiếp tục thiết lập</a></div>' : '<a class="btn pri" href="#wf-' + w.id + '-tongquan">Mở workflow</a>') + '</article>'; }).join('')
      : ((S._wfs || []).length && !S.owner ? '<div class="empty">Bạn chưa được thêm vào workflow nào. Nhờ người thiết lập workflow thêm bạn vào một vai trò.</div>' : '<div class="empty">Chưa có workflow. <a class="btn pri" href="#new">Tạo workflow đầu tiên</a></div>'))
    + (window.MLX ? window.MLX.card() : '')
    + '<p class="small muted" style="margin:0">Workflow, skill và agent đều là tài sản của công ty. Người tạo nghỉ thì workflow vẫn chạy, chỉ cần giao lại vai trò.</p>';
}
const RUN_ST = ['draft', 'returned', 'review', 'submitted', 'cao_ok', 'hod_ok', 'approved'];
const SENT_ST = ['sent', 'confirmed', 'silent', 'disputed'];
/* cảnh báo còn mở của một bảng kê: đề xuất agent chưa quyết, khách báo lệch, bị trả về */
function stWarns(s) {
  const out = []; const lab = stLabel(s);
  Object.entries(s.reviews || {}).forEach(([r, rv]) => (rv.findings || []).forEach((f) => { if (!f.decision && f.severity !== 'low') out.push({ t: lab + ': ' + (f.title || 'đề xuất của agent'), d: (rv.agentName || ((ROLES.find((x) => x.id === r) || {}).agent) || 'agent') + ' · chờ ' + (RNAME[r] || r), href: '#st-' + s.id, sev: f.severity }); }));
  if (s.status === 'disputed') out.push({ t: lab + ': khách báo lệch', d: 'Mở lượt điều chỉnh', href: '#st-' + s.id + '-gui', sev: 'high' });
  if (s.status === 'returned') out.push({ t: lab + ': bị trả về Kế toán', d: s.returnNote || 'Xem lý do trên bảng kê', href: '#st-' + s.id, sev: 'medium' });
  return out;
}
function wfAlerts(wf) {
  const out = [];
  S.cts.filter((c) => c.wf === wf.id && c.status === 'submitted' && c.review).forEach((c) => out.push({ t: 'Hợp đồng ' + ctName(c) + ': ' + String(c.review.text || '').slice(0, 90), d: (c.review.agent || 'agent') + ' · chờ ' + (RNAME[ctRole(wf)] || ''), href: '#ct-' + c.id, sev: 'medium' }));
  S.sts.filter((s) => s.wf === wf.id && s.status !== 'superseded').forEach((s) => stWarns(s).forEach((w) => out.push(w)));
  const rank = { high: 0, medium: 1 }; return out.sort((a, b) => (rank[a.sev] ?? 2) - (rank[b.sev] ?? 2));
}
const WTABS = [['tongquan', 'Tổng quan'], ['bangke', 'Bảng kê theo khách'], ['hopdong', 'Hợp đồng'], ['hopviec', 'Hộp việc'], ['nguoi', 'Người & agent'], ['caidat', 'Cài đặt']];
const wfMeta = (wf) => { const G = stagesOf(wf); const ur = usedRoles(wf); const nA = ur.filter((r) => agentOf(wf, r.id)).length; const nK = new Set(S.cts.filter((c) => c.wf === wf.id).map((c) => ctName(c))).size; const last = S.sts.filter((x) => x.wf === wf.id).map((x) => x.from).filter(Boolean).sort().pop(); const ld = fromIso(last);
  return 'Kích hoạt ' + dshow(wf.activatedAt) + ' · ' + G.length + ' chặng · ' + ur.length + ' vai trò · ' + nA + ' agent · ' + nK + ' khách' + (ld ? ' · kỳ hiện tại T' + String(ld.getMonth() + 1).padStart(2, '0') + '.' + ld.getFullYear() : '') + ' · AI ' + ((wf.usage || {}).calls || 0) + ' lượt'; };
function wfHead(wf, tab) {
  const nCt = S.cts.filter((c) => c.wf === wf.id && ['submitted', 'approved', 'returned'].includes(c.status)).length; const nT = wfTasks(wf).length;
  return '<div class="wfhead"><div class="row"><div class="col" style="gap:2px"><a class="small b" href="#workflows">‹ Tất cả workflow</a><div class="row" style="gap:8px"><span style="font-size:20px;line-height:28px;font-weight:700">' + esc(wf.name) + '</span>' + (isAdmin(wf) || S.owner ? '<button class="btn ghost sm" data-a="wf-rename" data-id="' + wf.id + '" title="Đổi tên workflow">Đổi tên</button>' : '') + tag(wf.status === 'active' ? 'Đang chạy' : wf.status === 'paused' ? 'Tạm dừng' : 'Đang thiết lập', wf.status === 'active' ? 'ok' : 'warn') + '</div><span class="small muted">' + wfMeta(wf) + '</span></div><span class="sp"></span>'
    + (canAct(wf, ctPrep(wf)) && wf.status === 'active' ? '<button class="btn" data-a="ct-new" data-id="' + wf.id + '">' + ic('upload', 's') + 'Tải hợp đồng</button>' + '<button class="btn" data-a="ct-nohd" data-id="' + wf.id + '">Khách không có hợp đồng</button>' + (ctImpOk(wf) && !S.cts.some((c) => c.wf === wf.id) && ctImpSrc(wf).length ? '<button class="btn" data-a="ct-imp" data-id="' + wf.id + '">' + ic('layers', 's') + 'Lấy hợp đồng từ workflow khác</button>' : '') + '<button class="btn pri" data-a="go-stnew" data-id="' + wf.id + '">' + ic('file', 's') + 'Nộp bảng kê</button>' : '') + '</div>'
    + '<nav class="tabs" aria-label="Các phần của workflow">' + WTABS.map(([k, l]) => { const n = k === 'hopdong' ? nCt : k === 'hopviec' ? nT : 0; return '<a href="#wf-' + wf.id + '-' + k + '" class="' + (k === tab ? 'on' : '') + '"' + (k === tab ? ' aria-current="page"' : '') + '>' + l + (n ? '<span class="cnt">' + n + '</span>' : '') + '</a>'; }).join('') + '</nav></div>';
}
function vWf(id, tab) {
  const wf = wfOf(id); if (!wf) return '<div class="alert warn">Không tìm thấy workflow.</div>';
  if (wf.status === 'draft') return '<div class="alert warn">Workflow chưa kích hoạt. <a href="#setup-' + wf.id + '-' + (wf.step || 1) + '">Tiếp tục thiết lập</a></div>';
  const cts = S.cts.filter((c) => c.wf === id), sts = S.sts.filter((s) => s.wf === id && s.status !== 'superseded');
  let body = '';
  if (tab === 'tongquan') {
    const wc = 'var(--color-action-warning-primary-active)';
    const run = sts.filter((s) => RUN_ST.includes(s.status)), sentA = sts.filter((s) => SENT_ST.includes(s.status));
    const warnS = sts.filter((s) => stWarns(s).length);
    const stage = (n, t, link, href, rows) => '<section class="card" style="gap:10px"><div class="row"><span class="eyebrow">' + n + '</span><a class="sp small b" href="' + href + '">' + link + ' ›</a></div><span style="font-size:17px;line-height:24px;font-weight:700">' + t + '</span><div class="list">' + rows.map(([l, v, h, w]) => '<a class="row" href="' + h + '" style="color:inherit;padding:8px 0"><span class="small" style="flex:1">' + l + '</span><b style="font-size:15px;font-variant-numeric:tabular-nums' + (w && v ? ';color:' + wc : '') + '">' + v + '</b></a>').join('') + '</div></section>';
    const hd = '#wf-' + id + '-hopdong', bk = '#wf-' + id + '-bangke';
    const mine = wfTasks(wf).filter((t) => t.role === S.acting);
    const alerts = wfAlerts(wf).slice(0, 5);
    const dec = []; sts.forEach((s) => Object.values(s.reviews || {}).forEach((rv) => (rv.findings || []).forEach((f) => { if (f.decision) dec.push(f.decision.v); })));
    const u = wf.usage || {}, cap = (wf.cap || {}).calls || 0;
    const last = sts.map((s) => s.from).filter(Boolean).sort().pop(); const ld = fromIso(last);
    const pct = (a, b) => b ? Math.round(a / b * 100) : 0;
    const health = [['Bảng kê đã gửi khách', sentA.length + ' / ' + sts.length, pct(sentA.length, sts.length), 'var(--color-action-theme-primary)'],
      ['Khách đã chốt (xác nhận hoặc quá hạn)', sts.filter((s) => ['confirmed', 'silent'].includes(s.status)).length + ' / ' + (sentA.length || 0), pct(sts.filter((s) => ['confirmed', 'silent'].includes(s.status)).length, sentA.length), 'var(--color-action-positive-primary,var(--color-action-theme-primary))'],
      ['Người đồng ý với agent', dec.length ? pct(dec.filter((v) => v === 'agree').length, dec.length) + '% (' + dec.length + ' quyết định)' : 'Chưa có', pct(dec.filter((v) => v === 'agree').length, dec.length), 'var(--color-action-accent-primary)'],
      ['Lượt gọi AI so với trần', (u.calls || 0) + (cap ? ' / ' + cap : ''), cap ? Math.min(100, pct(u.calls || 0, cap)) : 0, 'var(--color-action-warning-primary)']];
    body = '<section class="g3" aria-label="Ba chặng">' + stage('Chặng 1', 'Hợp đồng', 'Hợp đồng', hd, [['Hợp đồng đang hiệu lực', cts.filter((c) => c.status === 'active').length, hd], ['Chờ duyệt tham số', cts.filter((c) => c.status === 'submitted').length, hd, 1], ['Kế toán đang kiểm / bị trả về', cts.filter((c) => ['draft', 'returned', 'new', 'extracting'].includes(c.status)).length, hd, 1]])
      + stage('Chặng 2', 'Cấu hình hệ thống', 'Hợp đồng', hd, [['Công ty đã đặt cấu hình', cts.filter((c) => c.status === 'active').length, hd], ['Chờ đặt cấu hình (từng công ty một)', cts.filter((c) => c.status === 'approved').length, hd, 1]])
      + stage('Chặng 3', 'Bảng kê', 'Bảng kê theo khách', bk, [['Đang chạy (soạn, sửa, duyệt)', run.length, bk], ['Đã gửi, chờ khách', sts.filter((s) => s.status === 'sent').length, bk], ['Có cảnh báo', warnS.length, bk, 1]]) + '</section>'
      + '<div style="display:grid;grid-template-columns:minmax(0,1.3fr) minmax(0,1fr);gap:16px;align-items:start"><section class="card"><div class="row"><span class="eyebrow">Việc của tôi trong workflow này</span><span class="sp small muted">' + esc((S.me && S.me.name) || '') + ' · ' + esc(RNAME[S.acting] || '') + '</span></div><div class="list">'
      + (mine.map((t) => '<a class="row" href="' + t.href + '" style="color:inherit"><span class="col" style="gap:0;flex:1"><b class="small">' + esc(t.t) + '</b><span class="small muted">' + esc(t.d) + '</span></span>' + tag(t.tone === 'err' ? 'Bị trả về' : t.tone === 'warn' ? 'Chờ bạn' : 'Mới', t.tone) + '</a>').join('') || '<span class="small muted">Không có việc chờ bạn ở vai trò này.</span>') + '</div>'
      + '<span class="eyebrow" style="margin-top:8px">Agent báo cần chú ý</span><div class="list">' + (alerts.map((a) => '<a class="row" href="' + a.href + '" style="color:inherit;gap:10px"><span class="ic32" style="background:var(--color-surface-accent);color:var(--color-action-accent-primary-hover);width:28px;height:28px;border-radius:8px">' + ic('spark', 's') + '</span><span class="col" style="gap:0;flex:1"><span class="small">' + esc(a.t) + '</span><span class="small muted">' + esc(a.d) + '</span></span></a>').join('') || '<span class="small muted">Agent chưa báo gì cần chú ý.</span>') + '</div></section>'
      + '<div class="col" style="gap:16px"><section class="card"><span class="eyebrow">' + (ld ? 'Sức khoẻ kỳ T' + String(ld.getMonth() + 1).padStart(2, '0') + '.' + ld.getFullYear() : 'Sức khoẻ workflow') + '</span>' + health.map(([l, v, p, c]) => '<div class="col" style="gap:4px"><span class="row small" style="justify-content:space-between"><span>' + l + '</span><b style="font-variant-numeric:tabular-nums">' + v + '</b></span><span class="meter"><i style="width:' + p + '%;background:' + c + '"></i></span></div>').join('') + '</section>'
      + '<section class="card"><span class="eyebrow">Hoạt động gần đây</span><div class="list">' + (S.evs.filter((e) => e.wf === id).slice(0, 6).map(evLine).join('') || '<span class="small muted">Chưa có.</span>') + '</div><a class="small b" href="#log">Xem toàn bộ lịch sử ›</a></section></div></div>';
    body = (wf.status === 'active' ? introCard(wf, false) : '') + body + agreeCard(wf.id);
  } else if (tab === 'bangke') {
    const D = S.draft; const q = C.norm(D['bk-q'] || ''); const ky = D['bk-ky'] || 'all'; const wh = D['bk-who'] || 'all'; const f = D['bk-f'] || 'all'; const wo = !!D['bk-warn'];
    const g = (s) => ['sent'].includes(s.status) ? 'sent' : s.status === 'disputed' ? 'lech' : ['confirmed', 'silent'].includes(s.status) ? 'done' : s.status === 'returned' ? 'tra' : 'run';
    const at = (s) => ['draft', 'returned', 'approved'].includes(s.status) ? 'ketoan' : REVIEWING.includes(s.status) ? atRole(s) : s.status === 'sent' || s.status === 'disputed' ? 'khach' : 'xong';
    const atName = (k) => k === 'khach' ? 'Khách' : k === 'xong' ? 'Đã xong' : (RNAME[k] || k);
    const kyOf = (s) => { const d = fromIso(s.from); return d ? 'T' + String(d.getMonth() + 1).padStart(2, '0') + '.' + d.getFullYear() : ''; };
    const base = sts.filter((s) => (!q || C.norm([s.customerName, s.code, s.contractNo].join(' ')).includes(q)) && (ky === 'all' || kyOf(s) === ky) && (wh === 'all' || at(s) === wh) && (!wo || stWarns(s).length));
    const list = base.filter((s) => f === 'all' || g(s) === f).sort((a, b) => String(b.from).localeCompare(String(a.from)) || String(a.code).localeCompare(String(b.code)));
    const kp = [['all', 'Tất cả bảng kê', sts.length, 'mọi kỳ'], ['run', 'Đang chạy', sts.filter((s) => g(s) === 'run').length, 'soạn, sửa, duyệt'], ['sent', 'Đã gửi, chờ khách', sts.filter((s) => g(s) === 'sent').length, 'chờ phản hồi'], ['lech', 'Khách báo lệch', sts.filter((s) => g(s) === 'lech').length, 'cần điều chỉnh'], ['done', 'Đã chốt', sts.filter((s) => g(s) === 'done').length, 'xác nhận hoặc quá hạn']];
    const chips = [['all', 'Tất cả'], ['run', 'Đang chạy'], ['tra', 'Bị trả về'], ['sent', 'Đã gửi'], ['lech', 'Khách báo lệch'], ['done', 'Đã chốt']];
    const kys = [...new Set(sts.map(kyOf).filter(Boolean))].sort().reverse();
    const whs = ['ketoan'].concat(usedRoles(wf).filter((r) => r.id !== 'ketoan').map((r) => r.id)).concat(['khach', 'xong']);
    const sel = stOf(D['bk-sel']); const selOk = sel && sel.wf === id;
    const filt = q || ky !== 'all' || wh !== 'all' || f !== 'all' || wo;
    const row = (s) => { const w = stWarns(s).length; const k = at(s); const picU = stPic(s); const hu = k === 'ketoan' ? (((wf.roles || {}).ketoan || {}).people || [])[0] : null;
      return '<tr class="click" data-go="#st-' + s.id + '" tabindex="0"><td><b>' + esc(s.customerName || s.code) + '</b><div class="small muted">HĐ ' + esc(s.contractNo || '—') + (s.version > 1 ? ' · bản ' + s.version : '') + '</div></td><td>' + esc(kyOf(s)) + '<div class="small muted">' + (s.dot ? 'Đợt ' + s.dot + ' · ' : '') + dshow(s.from) + '–' + dshow(s.to) + '</div></td><td class="n">' + (((s.totals || {}).flightN || 0) + ((s.totals || {}).hotelN || 0)) + '</td><td class="n"><b>' + vnd((s.totals || {}).total) + '</b></td><td>' + (picU ? '<span class="row" style="gap:6px;flex-wrap:nowrap">' + avatar(picU, 'sm') + '<span class="small">' + esc(pname(picU)) + '</span></span>' : '<span class="muted">—</span>') + '</td><td>' + tag(ST_NAME[s.status], ST_TONE[s.status]) + '</td><td><span class="row" style="gap:6px;flex-wrap:nowrap">' + (hu && (hu.uid || typeof hu === 'string') ? avatar(hu.uid || hu, 'sm') : '<span class="av sm" style="background:var(--color-icon-subtle,#9AA1AC)">' + (k === 'xong' ? '✓' : k === 'khach' ? 'KH' : esc(atName(k).slice(0, 2).toUpperCase())) + '</span>') + '<span class="col" style="gap:0"><span class="small">' + esc(atName(k)) + '</span>' + (s.due && k === 'khach' ? '<span class="small muted">Phản hồi trước ' + dshow(s.due) + '</span>' : '') + '</span></span></td><td class="n"' + (w ? ' style="color:var(--color-action-warning-primary-active);font-weight:600"' : '') + '>' + (w || '—') + '</td></tr>'; };
    let panel = '';
    if (selOk) {
      const s = sel; const tl = [];
      if (s.build) tl.push([s.build.agentName || 'Agent', 'dựng bảng kê từ raw' + (s.build.model ? ' (' + s.build.model + ')' : ''), s.build.at]);
      (s.approvals || []).forEach((a) => tl.push([apWho(a) + ' (' + (RNAME[a.role] || a.role) + ')', a.act + (a.note ? ': ' + a.note : ''), a.at]));
      if (s.sent) tl.push([pname(s.sent.by), 'gửi khách' + (s.sent.to ? ' tới ' + s.sent.to : ''), s.sent.at]);
      if (s.response) tl.push(['Khách', s.response.kind === 'confirm' ? 'xác nhận' : s.response.kind === 'dispute' ? 'báo lệch' : (s.response.kind || 'phản hồi') + (s.response.note ? ': ' + s.response.note : ''), s.response.at]);
      else if (s.status === 'sent') tl.push(['Khách', 'chưa phản hồi' + (s.due ? ' · quá ' + dshow(s.due) + ' coi như chấp nhận' : ''), '']);
      const rvs = Object.values(s.reviews || {}).filter((rv) => rv.summary); const note = rvs.length ? rvs[rvs.length - 1] : null;
      const done = SENT_ST.includes(s.status);
      const cta = ['draft', 'returned'].includes(s.status) ? 'Mở và sửa' : REVIEWING.includes(s.status) ? 'Mở để duyệt' : s.status === 'approved' ? 'Mở để gửi khách' : 'Mở bảng kê';
      panel = '<aside class="card" aria-label="Chi tiết bảng kê" style="position:sticky;top:16px;gap:14px"><div class="row" style="align-items:flex-start"><span class="col" style="gap:2px;flex:1"><b style="font-size:16px;line-height:24px">' + esc(s.customerName || s.code) + '</b><span class="small muted">' + esc(periodName(s)) + ' · HĐ ' + esc(s.contractNo || '—') + '</span></span><button class="btn ghost sm" data-a="bk-sel" data-v="" aria-label="Đóng chi tiết">×</button></div>'
        + '<div class="row" style="gap:8px">' + tag(ST_NAME[s.status], ST_TONE[s.status]) + '<span class="small muted">' + (((s.totals || {}).flightN || 0) + ((s.totals || {}).hotelN || 0)) + ' dòng · ' + vnd((s.totals || {}).total) + ' đ</span></div>'
        + (done ? '<div class="alert small">Bản đã gửi khách chỉ đọc. Cần sửa thì mở lượt điều chỉnh: tạo bản mới, chạy lại chuỗi duyệt, gửi khách kèm ghi chú.</div>' : '')
        + '<div class="col" style="gap:0"><span class="eyebrow" style="margin-bottom:8px">Diễn biến</span>' + (tl.length ? tl.map(([w, t, a], i) => '<div style="display:grid;grid-template-columns:14px minmax(0,1fr);gap:10px"><span class="col" style="align-items:center;gap:0"><span style="width:10px;height:10px;border-radius:999px;margin-top:5px;background:' + (a ? 'var(--color-action-theme-primary)' : 'var(--color-surface-default);border:2px solid var(--color-border-default)') + '"></span>' + (i < tl.length - 1 ? '<span style="flex:1;width:2px;background:var(--color-border-tertiary)"></span>' : '') + '</span><span class="col" style="gap:0;padding-bottom:12px"><span class="small"><b>' + esc(w) + '</b> ' + esc(t) + '</span><span class="small muted">' + (a ? tshow(a) : 'đang chờ') + '</span></span></div>').join('') : '<span class="small muted">Chưa có diễn biến.</span>') + '</div>'
        + (note ? '<div class="col" style="gap:6px;padding:12px;border-radius:12px;background:var(--color-surface-accent)"><span class="small b" style="color:var(--color-action-accent-primary-hover)">Agent ghi nhận</span><span class="small">' + esc(String(note.summary).slice(0, 320)) + '</span></div>' : '')
        + (stWarns(s).length ? '<div class="list">' + stWarns(s).slice(0, 4).map((w) => '<div class="small"><b>' + esc(w.t.replace(stLabel(s) + ': ', '')) + '</b><div class="muted">' + esc(w.d) + '</div></div>').join('') + '</div>' : '')
        + '<div class="row" style="gap:8px"><a class="btn pri" href="#st-' + s.id + '">' + cta + '</a>' + (s.status === 'sent' || s.status === 'disputed' ? '<a class="btn" href="#st-' + s.id + '-gui">Gửi khách & phản hồi</a>' : '') + '</div></aside>';
    }
    body = '<div class="row" style="align-items:flex-end"><div class="col" style="gap:2px"><h2 style="margin:0">Bảng kê theo khách</h2><span class="small muted">Mỗi bảng kê của mỗi khách là một dòng: đang chạy tới đâu, ai đang giữ, đã gửi chưa, khách phản hồi gì.</span></div>' + (acts(wf, 'ketoan') && wf.status === 'active' ? '<a class="btn pri sp" href="#stnew-' + id + '">' + ic('plus', 's') + 'Tạo bảng kê</a>' : '') + '</div>'
      + '<div style="display:grid;grid-template-columns:repeat(5,minmax(0,1fr));gap:12px">' + kp.map(([k, l, n, sub]) => '<button type="button" class="kpi' + (f === k ? ' on' : '') + '" data-a="bk-f" data-v="' + k + '" aria-pressed="' + (f === k) + '"><span class="small muted">' + l + '</span><b>' + n + '</b><span class="small muted">' + sub + '</span></button>').join('') + '</div>'
      + '<section class="card" aria-label="Bộ lọc" style="gap:12px;padding:14px 16px"><div style="display:grid;grid-template-columns:minmax(0,2fr) repeat(2,minmax(0,1fr));gap:12px;align-items:end"><label class="f">Tìm khách hoặc số hợp đồng<input type="search" id="bk-q" data-lq="bk" placeholder="VCB, 216.2.0.2026…" value="' + esc(D['bk-q'] || '') + '"></label>'
      + '<label class="f">Kỳ<select data-dk="bk-ky"><option value="all">Mọi kỳ</option>' + kys.map((k) => '<option' + (ky === k ? ' selected' : '') + '>' + k + '</option>').join('') + '</select></label>'
      + '<label class="f">Đang ở<select data-dk="bk-who"><option value="all">Mọi nơi</option>' + whs.map((k) => '<option value="' + k + '"' + (wh === k ? ' selected' : '') + '>' + esc(atName(k)) + '</option>').join('') + '</select></label></div>'
      + '<div class="row" style="gap:8px;flex-wrap:wrap"><span class="small muted">Trạng thái</span><div class="pill-btns">' + chips.map(([k, l]) => '<button data-a="bk-f" data-v="' + k + '" class="' + (f === k ? 'on' : '') + '" aria-pressed="' + (f === k) + '">' + l + ' <span style="opacity:.7">' + base.filter((s) => k === 'all' || g(s) === k).length + '</span></button>').join('') + '</div>'
      + '<label class="chk sp" style="margin:0"><input type="checkbox" data-a="bk-warn"' + (wo ? ' checked' : '') + '><span>Chỉ bảng kê có cảnh báo</span></label>' + (filt ? '<button class="btn ghost sm" data-a="bk-clr">Xoá lọc</button>' : '') + '</div></section>'
      + '<div style="display:grid;grid-template-columns:' + (selOk ? 'minmax(0,1fr) 360px' : 'minmax(0,1fr)') + ';gap:16px;align-items:start"><section class="card" style="padding:0;gap:0;overflow:hidden">'
      + (list.length ? '<div class="tw" style="border:0;border-radius:0"><table><thead><tr><th>Khách · hợp đồng</th><th>Kỳ</th><th class="n">Dòng</th><th class="n">Tổng tiền (đ)</th><th title="Người nộp bảng kê (Kế toán); chưa nộp thì người tạo">PIC</th><th>Trạng thái</th><th>Đang ở</th><th class="n">Cảnh báo</th></tr></thead><tbody>' + list.map(row).join('') + '</tbody></table></div>'
        : (sts.length ? '<div class="small muted" style="padding:32px;text-align:center">Không có bảng kê nào khớp bộ lọc. <button class="btn ghost sm" data-a="bk-clr">Xoá lọc</button></div>' : '<div class="empty" style="margin:16px">Chưa có bảng kê. ' + (acts(wf, 'ketoan') ? '<a class="btn pri" href="#stnew-' + id + '">Tạo bảng kê</a>' : 'Kế toán tạo bảng kê khi đến kỳ.') + '</div>'))
      + '<div class="small muted" style="padding:10px 16px;border-top:1px solid var(--color-border-tertiary)">Hiện ' + list.length + ' / ' + sts.length + ' bảng kê. Bấm một dòng để mở bảng kê; bản đã thay bằng bản điều chỉnh không hiện ở đây.</div></section>' + panel + '</div>';
  } else if (tab === 'hopdong') {
    /* tìm hợp đồng theo từ khoá: tên khách (đã làm sạch và tên gốc), số HĐ, MST, tên công ty trong raw, tệp, trạng thái; không dấu, không phân biệt hoa thường */
    const hq = C.norm(S.draft['hd-q'] || ''); const hay = (c) => C.norm([ctName(c), (c.params && c.params.ten && c.params.ten.v) || '', (c.params && c.params.so && c.params.so.v) || '', (c.params && c.params.mst && c.params.mst.v) || '', (c.cfg || {}).code || '', (c.cfg || {}).utsCorpName || '', ctFiles(c).map((f) => f.name).join(' '), c.fileName || '', ctStName(c) || c.status || ''].join(' '));
    const hdList = !hq ? cts : cts.filter((c) => { const h = hay(c); return hq.split(/\s+/).filter(Boolean).every((w) => h.includes(w)); });
    body = '<section class="card"><div class="row"><h2>Hợp đồng trong workflow</h2><span class="sp small muted">Chỉ hợp đồng dùng trong workflow này</span>' + (canAct(wf, ctPrep(wf)) && wf.status === 'active' ? '<button class="btn" data-a="ct-nohd" data-id="' + id + '">Khách không có hợp đồng</button><label class="btn" for="ctbulk" title="Chọn nhiều PDF: mỗi tệp một hợp đồng, agent đọc lần lượt, giữ trạng thái đang kiểm">' + ic('upload', 's') + (S.busy.bulk ? esc(S.busy.bulk) : 'Tải nhiều hợp đồng') + '</label><input type="file" id="ctbulk" accept="application/pdf" multiple hidden data-ctbulk="' + wf.id + '"' + (S.busy.bulk ? ' disabled' : '') + '>' : '') + (ctImpOk(wf) ? '<button class="btn" data-a="ct-imp" data-id="' + wf.id + '">' + ic('layers', 's') + 'Lấy hợp đồng từ workflow khác</button>' : '') + '</div>' + (cts.length ? '<div class="row" style="gap:8px"><input type="search" id="hd-q" data-lq="hd" style="flex:1;min-width:220px" placeholder="Tìm khách, số hợp đồng, mã số thuế, tên tệp, trạng thái…" aria-label="Tìm hợp đồng" value="' + esc(S.draft['hd-q'] || '') + '"><span class="small muted">' + hdList.length + ' / ' + cts.length + ' hợp đồng</span></div>' : '') + (cts.length && !hdList.length ? '<div class="small muted" style="padding:16px;text-align:center">Không có hợp đồng nào khớp "' + esc(S.draft['hd-q'] || '') + '".</div>' : '') + (hdList.length ? '<div class="tw"><table><thead><tr><th>Khách · số HĐ</th><th>Tệp</th><th>Kỳ bảng kê thực tế</th><th>Trạng thái</th><th></th></tr></thead><tbody>' + hdList.map((c) => '<tr class="click" data-go="#ct-' + c.id + '"><td><b>' + esc(ctName(c)) + '</b><div class="small muted">' + esc((c.params && c.params.so && c.params.so.v) || '') + '</div></td><td class="small">' + esc(c.fileName || '') + (c.pages ? ' · ' + c.pages + ' trang' : '') + '</td><td class="small">' + ((c.cfg || {}).split === 1 ? '1 đợt/tháng' : '2 đợt/tháng') + '</td><td>' + tag(ctStName(c) || c.status, CT_TONE[c.status]) + '</td><td style="width:90px">' + (ctCanDel(c, wf) ? '<button class="btn ghost sm" data-a="ct-del" data-id="' + c.id + '">Xoá</button>' : '') + '</td></tr>').join('') + '</tbody></table></div>' : '<div class="empty">Chưa có hợp đồng. ' + (acts(wf, 'ketoan') ? '<button class="btn pri" data-a="ct-new" data-id="' + id + '">Tải hợp đồng</button> <button class="btn" data-a="ct-nohd" data-id="' + id + '">Khách không có hợp đồng</button>' : '') + '</div>') + '</section>';
  } else if (tab === 'hopviec') {
    const all = wfTasks(wf); const rf = S.draft['hv-r'] || 'all'; const f = S.draft['hv-f'] || 'mine';
    const base = all.filter((t) => rf === 'all' || t.role === rf);
    const isMine = (t) => t.role === S.acting; const late = (t) => t.tone === 'warn' || t.tone === 'err';
    const chips = [['mine', 'Của tôi', base.filter(isMine).length], ['all', 'Tất cả trong workflow', base.length], ['late', 'Chờ duyệt / bị trả về', base.filter(late).length]];
    const list = base.filter((t) => f === 'all' || (f === 'mine' ? isMine(t) : late(t)));
    const who = (t) => { if (t.role === 'admin') return [wf.createdBy]; const p = ((wf.roles || {})[t.role] || {}).people || []; return p.length ? p.map((x) => x.uid || x) : [wf.createdBy]; };
    body = '<div class="alert small row" style="gap:8px"><span style="flex:1">Chỉ việc của workflow <b>' + esc(wf.name) + '</b>. Việc của mọi workflow gom ở Trang chủ › Việc chờ tôi.</span><a class="b" href="#home">Mở hộp việc chung ›</a></div>'
      + '<div class="row" style="gap:8px;flex-wrap:wrap"><div class="pill-btns">' + chips.map(([k, l, n]) => '<button data-a="hv-f" data-v="' + k + '" class="' + (f === k ? 'on' : '') + '" aria-pressed="' + (f === k) + '">' + l + ' <span style="opacity:.7">' + n + '</span></button>').join('') + '</div>'
      + '<label class="sp" style="width:220px"><span class="sr">Lọc theo vai trò</span><select data-dk="hv-r" aria-label="Lọc theo vai trò">' + [['all', 'Mọi vai trò'], ['admin', 'Người thiết lập']].concat(usedRoles(wf).map((r) => [r.id, r.name])).map(([v, l]) => '<option value="' + v + '"' + (rf === v ? ' selected' : '') + '>' + esc(l) + '</option>').join('') + '</select></label></div>'
      + '<section class="card" style="padding:0;gap:0;overflow:hidden">' + (list.length ? list.map((t) => '<div style="display:grid;grid-template-columns:minmax(0,2fr) minmax(0,1fr) 130px 70px;gap:12px;align-items:center;padding:12px 16px;border-top:1px solid var(--color-border-tertiary)"><span class="col" style="gap:0;min-width:0"><b class="small">' + esc(t.t) + '</b><span class="small muted">' + esc(t.d) + '</span>' + (agentOf(wf, t.role) ? '<span class="small" style="color:var(--color-action-accent-primary-hover)">@' + esc(((ROLES.find((r) => r.id === t.role) || {}).agent) || 'agent') + ' hỗ trợ</span>' : '') + '</span><span class="row" style="gap:8px;flex-wrap:nowrap">' + who(t).slice(0, 2).map((u) => avatar(u, 'sm')).join('') + '<span class="small">' + esc(holders(wf, t.role)) + ' · ' + esc(RNAME[t.role] || '') + '</span></span>' + tag(t.tone === 'err' ? 'Bị trả về' : t.tone === 'warn' ? 'Chờ duyệt' : 'Mới', t.tone) + '<a class="btn sm" href="' + t.href + '">Mở</a></div>').join('') : '<div class="small muted" style="padding:24px;text-align:center">Không có việc nào khớp bộ lọc.</div>') + '</section>'
      + '<span class="small muted">Duyệt bảng kê làm trên màn của từng bảng kê. Đặt cấu hình hệ thống luôn làm từng công ty một.</span>';
  } else if (tab === 'nguoi') {
    body = '<div class="alert small row" style="gap:8px"><span style="flex:1">Người và agent trong workflow này. Danh sách toàn công ty ở trang Thành viên.</span><a class="b" href="#members">Mở trang Thành viên ›</a></div><section class="card"><h2>Vai trò, người và agent</h2><div class="tw"><table><thead><tr><th>Vai trò</th><th>Người</th><th>Agent · mô hình</th><th>Bước</th><th>Đã nhận</th></tr></thead><tbody>'
      + '<tr><td><b>Người thiết lập</b></td><td>' + esc([wf.createdBy].concat(wf.admins || []).filter((v, i, a) => v && a.indexOf(v) === i).map(pname).concat((wf.adminEmails || []).map((e) => e + ' (mời)')).join(', ')) + '</td><td class="small muted">—</td><td class="small">Chặng 2 · giữ tạm vai trò trống</td><td></td></tr>'
      + usedRoles(wf).map((r) => { const x = (wf.roles || {})[r.id] || {}; const m = agentOf(wf, r.id); return '<tr><td><b>' + r.name + '</b></td><td>' + esc((x.people || []).map(pname).join(', ') || 'Người thiết lập giữ tạm') + '</td><td class="small">' + (m ? esc(r.agent + ' · ' + m.name) : (x.mode === 'nguoi_chon' ? 'Chờ người nhận chọn' : 'Không dùng')) + '</td><td class="small">' + esc(r.steps.join(' · ')) + '</td><td class="small">' + (x.people || []).map((p) => (wf.accepted || {})[r.id + ':' + p.uid] ? tag('Đã nhận', 'ok') : tag('Chưa nhận', 'warn')).join(' ') + (isAdmin(wf) ? ' <button class="btn sm" data-a="wf-invite" data-id="' + wf.id + '" data-r="' + r.id + '">' + ic('plus', 's') + 'Mời</button>' : '') + '</td></tr>'; }).join('') + '</tbody></table></div>'
      + (isAdmin(wf) ? '<div class="row"><a class="btn" href="#setup-' + id + '-4">Đổi người hoặc agent của vai trò</a><span class="small muted">Đổi người: việc đang giữ chuyển sang người mới. Đổi mô hình agent: áp dụng từ lượt chạy tiếp theo.</span></div>' : '') + '</section>' + (isAdmin(wf) ? adminEditor(wf) : '');
  } else if (tab === 'caidat') {
    const u = wf.usage || {}; const cap = (wf.cap || {}).calls || 0; const R = wf.rules || {}; const adm = isAdmin(wf);
    const G = stagesOf(wf); const both = []; G.forEach((g) => g.steps.forEach((b, i) => { if (b.mode !== 'agent' && b.mode !== 'nguoi') both.push(codeOf(g, i)); }));
    const card = (title, href, cta, kv, note, extra) => '<section class="card" style="gap:10px"><div class="row"><span style="font-size:16px;line-height:24px;font-weight:700;flex:1">' + title + '</span>' + (adm && href ? '<a class="btn sm ghost" href="' + href + '">' + cta + '</a>' : '') + '</div><div class="list">' + kv.map(([k, v]) => '<div class="row small" style="padding:6px 0;justify-content:space-between;gap:12px"><span class="muted">' + k + '</span><b style="text-align:right">' + v + '</b></div>').join('') + '</div>' + (extra || '') + '<span class="small muted">' + note + '</span></section>';
    const nHard = HARD.filter(([k]) => ((R.hard || {})[k]) !== false).length; const nCk = C.CHECKS.filter((c) => ((R.checks || {})[c.id]) !== false).length;
    const blocked = S.evs.filter((e) => e.wf === id && /chặn|trả về/.test(e.act || '')).length;
    body = '<div class="g2" style="align-items:start">'
      + card('Quy trình', '#setup-' + id + '-3', 'Sửa các bước', [['Đang chạy từ', dshow(wf.activatedAt)], ['Chặng · bước', G.length + ' chặng · ' + G.reduce((a, g) => a + g.steps.length, 0) + ' bước'], ['Bước người + agent', esc(both.join(' · ') || 'Không có')]], 'Sửa các bước chặng Bảng kê áp dụng ngay cho mọi bảng kê, kể cả của hợp đồng đã kích hoạt và bảng kê đang mở (bước đang ở giữ nguyên, các bước sau theo quy trình mới).')
      + card('Quy tắc', '#setup-' + id + '-5', 'Sửa quy tắc', [['Quy tắc cứng đang bật', nHard + ' / ' + HARD.length], ['Máy kiểm trên mỗi bảng kê', nCk + ' / ' + C.CHECKS.length], ['Nguyên tắc mềm cho agent', (R.soft || []).length + ' đang bật'], ['Lần trả về trong workflow', blocked]], 'Quy tắc áp dụng cho mọi bảng kê từ lượt chạy tiếp theo.')
      + card('Chi phí AI', '#setup-' + id + '-5', 'Đổi trần', [['Trần lượt gọi / tháng', cap || 'Không đặt'], ['Đã dùng', (u.calls || 0) + ' lượt' + (cap ? ' (' + Math.round((u.calls || 0) / cap * 100) + '%)' : '')], ['Đơn vị chi phí', (u.units || 0) + ' (Haiku 0,3 · Sonnet 1 · Opus 3)'], ['Khi chạm trần', 'Agent dừng, người làm tiếp']], 'Đổi mô hình từng agent ở bước Vai trò. Số tiền thật xem ở hoá đơn Claude của tổ chức.', cap ? '<div class="meter"><i style="width:' + Math.min(100, Math.round((u.calls || 0) / cap * 100)) + '%"></i></div>' : '')
      + card('Kết nối & thông báo', '#setup-' + id + '-5', 'Thông tin bên bán', [['Gửi bảng kê', 'Gmail của người bấm Gửi'], ['Hệ thống tính giá', 'Đặt tay, từng công ty một'], ['Kênh báo việc', 'Hộp việc trong app · email khi gửi khách'], ['Bên bán in trên bảng kê', esc((S.org || {}).short || (S.org || {}).name || 'Chưa điền')]], 'Chạm hệ thống ngoài luôn qua bước duyệt, không có thao tác hàng loạt.')
      + '</div>' + gateCard(wf)
      + (adm ? '<section class="card" style="flex-direction:row;align-items:center;flex-wrap:wrap;gap:12px"><span class="col" style="gap:2px;flex:1"><b>' + (wf.status === 'paused' ? 'Workflow đang tạm dừng' : 'Tạm dừng workflow') + '</b><span class="small muted">' + (wf.status === 'paused' ? 'Không tạo bảng kê kỳ mới. Việc đang mở vẫn làm tiếp được.' : 'Dừng tạo việc kỳ mới, việc đang mở vẫn giữ nguyên. Chỉ Người thiết lập được tạm dừng.') + '</span></span><button class="btn" data-a="pause" data-id="' + id + '">' + (wf.status === 'paused' ? 'Chạy lại' : 'Tạm dừng') + '</button><button class="btn dan" data-a="wf-del" data-id="' + id + '">Xoá workflow</button></section>' : '');
  }
  if (tab === 'caidat') body = wfAgentCard(wf) + body;
  return wfHead(wf, tab) + body;
}
const holders = (wf, r) => { if (r === 'admin') return [wf.createdBy].map(pname).join(', '); const p = ((wf.roles || {})[r] || {}).people || []; return p.length ? p.map(pname).join(', ') : 'Người thiết lập (giữ tạm)'; };
function wfTasks(wf) {
  const keep = S.acting; const out = [];
  ['admin'].concat(ROLES.map((r) => r.id)).forEach((r) => { S.acting = r; tasks().filter((t) => t.wf.id === wf.id && (r === 'admin' || !/^Nhận vai trò/.test(t.t))).forEach((t) => out.push(Object.assign({ role: r }, t))); });
  S.acting = keep; return out;
}

/* ================= vai trò (hành trình B) ================= */

/* ================= hợp đồng (chặng 1, 2) ================= */
/* ================= email khách nhận bảng kê (lưu theo hợp đồng, hiện ở Dataroom) ================= */
const EMAIL_RE = /^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/;
const ctContacts = (ct) => { const c = (ct && ct.contacts) || {}; return { to: c.to || [], cc: c.cc || [] }; };
/* một quy tắc cho email khách ở mọi chỗ (trang hợp đồng, Dataroom, bước Gửi khách): người thiết lập / quản trị, Kế toán (kể cả đang đóng vai), người giữ vai trong workflow */
const canContacts = (wf) => !!(wf && (S.owner || isAdmin(wf) || ROLES.some((r) => inRole(wf, r.id)) || (S.acting && S.acting !== 'admin' && canAct(wf, S.acting))));
function contactsBox(ct, can, compact) {
  const c = ctContacts(ct); const id = ct.id;
  const line = (k, label, hint) => '<div class="col" style="gap:6px"><span class="small b">' + label + ' <span class="muted" style="font-weight:400">· ' + hint + '</span></span><div class="row" style="gap:6px">'
    + (c[k].length ? c[k].map((e, i) => '<span class="badge ' + (k === 'to' ? 'badge-primary' : '') + '" style="padding:4px 4px 4px 10px">' + esc(e) + (can ? '<button class="btn ghost sm" style="min-height:20px;padding:0 4px" aria-label="Bỏ ' + esc(e) + '" data-a="ct-crm" data-id="' + id + '" data-k="' + k + '" data-i="' + i + '">×</button>' : '') + '</span>').join('') : '<span class="small muted">' + (k === 'to' ? 'Chưa có email nhận' : 'Không có') + '</span>')
    + '</div>' + (can ? '<div class="row" style="gap:6px"><input type="text" id="cadd-' + k + '-' + id + '" placeholder="email@khach.vn, có thể dán nhiều email cách nhau dấu phẩy" value="' + esc(dv('cadd-' + k + '-' + id, '')) + '" style="flex:1"><button class="btn sm" data-a="ct-cadd" data-id="' + id + '" data-k="' + k + '">Thêm</button></div>' : '') + '</div>';
  return '<section class="card"' + (c.to.length || compact ? '' : ' style="border-color:var(--color-border-warning,#e8a600)"') + '><div class="row"><h2' + (compact ? ' style="font-size:15px"' : '') + '>' + (compact ? esc(ctName(ct)) : 'Email khách nhận bảng kê') + '</h2>' + (c.to.length ? tag(c.to.length + ' người nhận' + (c.cc.length ? ' · ' + c.cc.length + ' CC' : ''), 'ok') : tag('Cần nhập trước khi nộp hợp đồng', 'warn')) + (ct.contactsAt ? '<span class="sp small muted">Sửa ' + tshow(ct.contactsAt) + ' · ' + esc(pname(ct.contactsBy)) + '</span>' : '') + '</div>'
    + '<div class="g2">' + line('to', 'Gửi tới (To)', 'người nhận bảng kê, có thể nhiều email') + line('cc', 'CC', 'người nhận bản sao') + '</div>'
    + (compact ? '' : '<span class="small muted">Lưu trong Dataroom của khách. Mỗi lần gửi bảng kê, email điền sẵn những địa chỉ này. Kế toán hoặc người thiết lập sửa ở đây, hoặc sửa, thêm, bớt ngay lúc gửi bảng kê: danh sách đã gửi tự lưu lại cho các lần gửi sau.</span>') + '</section>';
}
async function setContacts(id, fn, what) {
  const ct = ctOf(id); const c = ctContacts(ct); fn(c);
  await save('contracts/' + id, { contacts: { to: c.to, cc: c.cc }, contactsAt: nowISO(), contactsBy: S.me.id, history: pushHist(ct.history, 'sửa email khách', what) }, true);
  logEv(ct.wf, 'sửa email khách nhận bảng kê', ctName(ct) + ': ' + what, id);
}
const REL = { moi: ['Hợp đồng mới', 'Hợp đồng đầu tiên của khách này trong workflow.'], thay_the: ['Thay thế hợp đồng đang chạy', 'Khi hợp đồng mới được kích hoạt, hợp đồng cũ ghi là đã thay thế; bảng kê kỳ cũ vẫn dùng tham số cũ.'], bo_sung: ['Phụ lục bổ sung cho hợp đồng đang chạy', 'Gắn vào hợp đồng đang hiệu lực; tham số mới tạo phiên bản tiếp theo.'] };
function relBox(ct, wf, can) {
  const r = ct.rel || 'moi'; const olds = S.cts.filter((c) => c.wf === ct.wf && c.id !== ct.id && c.status === 'active');
  return '<section class="card" style="gap:10px"><h3 style="margin:0">Quan hệ với hợp đồng cũ</h3><div class="g2"><label class="f">Loại<select data-ctrel="' + ct.id + '" data-k="rel"' + (can ? '' : ' disabled') + '>' + Object.entries(REL).map(([k, [l]]) => '<option value="' + k + '"' + (r === k ? ' selected' : '') + '>' + l + '</option>').join('') + '</select></label>'
    + (r !== 'moi' ? '<label class="f">Hợp đồng đang chạy<select data-ctrel="' + ct.id + '" data-k="relTo"' + (can ? '' : ' disabled') + '><option value="">Chọn hợp đồng</option>' + olds.map((c) => '<option value="' + c.id + '"' + (ct.relTo === c.id ? ' selected' : '') + '>' + esc(ctName(c)) + '</option>').join('') + '</select></label>' : '<span></span>') + '</div><span class="small muted">' + REL[r][1] + (r !== 'moi' && !olds.length ? ' Chưa có hợp đồng nào đang hiệu lực trong workflow này.' : '') + '</span>'
    + '<div class="note-box">' + ic('lock', 's') + '<span>Ai xem được: Kế toán, ' + esc(RNAME[ctRole(wf)] || 'người duyệt') + ', Người thiết lập · theo vai trò trong workflow. Sau khi tải, agent đọc toàn bộ tệp và trích tham số kèm trích dẫn trang; kết quả là bản nháp, chưa có hiệu lực.</span></div></section>';
}
const pLabel = (ct, id) => id === '__prc' ? 'Phí dịch vụ & chiết khấu' : ((ctList(ct).find((p) => p.id === id) || {}).k || id);
const pflag = (f) => !f ? '<span class="muted">—</span>' : '<span style="font-weight:600;color:' + (f.level === 'block' ? 'var(--color-content-negative)' : f.level === 'warn' ? 'var(--color-action-warning-primary-active)' : 'var(--color-text-subtle);font-weight:400') + '">' + (f.level === 'block' ? 'Cần quyết định' : f.level === 'warn' ? 'Lưu ý' : 'Khớp') + '</span>' + (f.note ? '<div class="small muted">' + esc(f.note) + '</div>' : '');
const pdecCell = (cid, pid, d, x, f) => d ? '<span class="col" style="gap:2px;align-items:flex-start">' + tag(d.v === 'ok' ? 'Đã duyệt' : d.v === 'edit' ? 'Đã sửa · có lý do' : 'Trả về ' + (RNAME[ctPrep(wfOf((ctOf(cid) || {}).wf))] || 'Kế toán'), d.v === 'ok' ? 'ok' : d.v === 'edit' ? 'info' : 'warn') + (d.note ? '<span class="small muted">' + esc(d.note) + '</span>' : '') + '<button class="btn ghost sm" data-a="pdec" data-id="' + cid + '" data-p="' + pid + '" data-v="">Đổi</button></span>'
  : (x.v || f ? '<span class="row" style="gap:4px;flex-wrap:nowrap"><button class="btn sm" data-a="pdec" data-id="' + cid + '" data-p="' + pid + '" data-v="ok">Duyệt</button><button class="btn sm ghost" data-a="pdec" data-id="' + cid + '" data-p="' + pid + '" data-v="ret">Trả về</button></span>' : '');
function vContract(id) {
  const ct = ctOf(id); if (!ct) return '<div class="alert warn">Không tìm thấy hợp đồng.</div>';
  const wf = wfOf(ct.wf) || {};
  const P = ct.params || {}; const cfg = ct.cfg || {};
  const pdf = S.pdf[id];
  /* tệp đã lưu vào kho mà chưa mở trong phiên: tự mở một lần, không bắt người bấm */
  S.pdfAuto = S.pdfAuto || {}; const canAuto = !pdf && ctFiles(ct).length && ctFiles(ct).every((f) => f.assetId);
  if (canAuto && !S.pdfAuto[id] && !S.busy['ex' + id]) { S.pdfAuto[id] = 'busy'; setTimeout(() => A.reopen({ id, auto: 1 }), 0); }
  const kt = acts(wf, ctPrep(wf)) && ['new', 'draft', 'returned', 'extracting'].includes(ct.status);
  const CR = ctRole(wf); const hod = acts(wf, CR) && ct.status === 'submitted';
  const adm = acts(wf, 'admin') && ct.status === 'approved';
  /* quản trị (Người thiết lập) sửa tham số ở mọi trạng thái sau khi đã có tệp, có ghi lý do */
  const ad = acts(wf, 'admin') && !!ct.fileName && ct.status !== 'new' && !kt && !hod; const ed = kt || hod || ad;
  const chain = '<div class="chain">' + [[ctPrepCode(wf) + ' ' + (RNAME[ctPrep(wf)] || 'Kế toán') + ' kiểm tham số', ['draft', 'returned', 'new', 'extracting'], ctPrep(wf)], [ctCode(wf) + ' ' + RNAME[CR] + ' duyệt', ['submitted'], CR], ['2 Đặt cấu hình hệ thống', ['approved'], 'admin'], ['Đang hiệu lực', ['active'], '']].map(([t, ss, r], i, arr) => { const cur = ss.includes(ct.status); const idx = arr.findIndex((a) => a[1].includes(ct.status)); return '<div class="st ' + (cur ? 'cur' : i < idx ? 'done' : '') + '"><b>' + t + '</b><span class="small muted">' + (r ? esc(holders(wf, r)) : '') + '</span></div>'; }).join('') + '</div>';
  let left = '', right = '', dung = '', prc = '', hist = '';
  if (!ct.fileName || ct.status === 'new') {
    left = '<section class="card"><h2>Tải hợp đồng đã ký</h2><label class="drop" for="ctfile">' + ic('file') + '<div><b>Chọn hợp đồng và phụ lục</b> (PDF, chọn nhiều tệp cùng lúc)</div><div class="small muted">Tệp đầu là hợp đồng gốc, các tệp sau là phụ lục theo thứ tự. Agent đọc hết, phụ lục sửa đổi thì lấy theo phụ lục. Kết quả chỉ là bản nháp.</div></label><input type="file" id="ctfile" accept="application/pdf" multiple hidden data-ctfile="' + id + '"></section>' + relBox(ct, wf, kt);
  } else {
    const FL = ((ct.review || {}).flags || []).reduce((a, f) => { a[f.id] = f; return a; }, {}); const PD = ct.pdec || {}; const showAg = hod || Object.keys(FL).length;
    const ncol = showAg ? (hod ? 6 : 5) : 4; const canPol = kt || hod; const rm = (ct.policyRemoved || []);
    const groups = ctGroups(ct).map(([g, items, dyn]) => '<tr><th colspan="' + ncol + '">' + esc(g) + '</th></tr>' + (dyn ? '<tr><td colspan="' + ncol + '" class="small muted" style="white-space:normal">Riêng hợp đồng này: agent đề xuất trường từ hợp đồng và phụ lục, ' + (canPol ? 'bạn thêm hoặc xoá được.' : 'người tải hợp đồng thêm hoặc xoá.') + '</td></tr>' : '')
      + (dyn && !items.length ? '<tr><td colspan="' + ncol + '" class="small muted">Chưa có trường nào. Bấm "Cho agent đọc hợp đồng": agent tự tìm các điều khoản giá, phí, chiết khấu, định mức, hạng vé… và đề xuất trường. Hoặc thêm tay ở dưới.</td></tr>' : '')
      + items.map(([pid, k, t, src]) => {
      const x = P[pid] || {}; const c = x.c != null ? Math.round(x.c * 100) : null; const low = c != null && c < 80 && !x.ok; const rh = retHit(ct, k);
      const inp = ed ? '<input type="text" id="pv-' + pid + '" value="' + esc(dv('pv-' + pid, x.v || '')) + '" data-pv="' + pid + '">' : '<b>' + esc(x.v || '—') + '</b>';
      return '<tr style="' + (low || rh || (FL[pid] && FL[pid].level === 'block' && !PD[pid]) ? 'background:var(--color-surface-warning)' : '') + '"><td style="width:28%">' + esc(k) + (rh ? '<div>' + tag('Lý do trả về nêu', 'warn') + '</div>' : '') + (dyn && src === 'ai' ? '<div>' + tag('Agent đề xuất', 'ai') + '</div>' : '') + (dyn && canPol ? '<div><button class="btn ghost sm" data-a="pol-del" data-id="' + id + '" data-p="' + esc(pid) + '" title="Xoá trường này khỏi hợp đồng">' + ic('x', 's') + ' Xoá trường</button></div>' : '') + '</td><td>' + inp + (x.quote ? '<div class="small muted">“' + esc(String(x.quote).slice(0, 180)) + '”</div>' : '') + (x.editedFrom != null ? '<div class="small">' + tag('Đã sửa', 'warn') + ' agent đọc: ' + esc(x.editedFrom) + '</div>' : '') + '</td><td class="small">' + (x.page ? '<button class="btn sm" data-a="pg" data-id="' + id + '" data-p="' + x.page + '"' + (x.file ? ' title="' + esc(x.file) + '"' : '') + '>' + esc(pageRef(pdf, x.page)) + '</button>' : '') + '</td><td class="small" style="width:110px">' + (c != null ? '<div class="meter"><i style="width:' + c + '%;background:' + (c < 80 ? 'var(--color-action-warning-primary)' : 'var(--color-action-accent-primary)') + '"></i></div>' + c + '%' : (x.v ? 'Người nhập' : '')) + (low && kt ? '<br><button class="btn sm" data-a="pok" data-id="' + id + '" data-p="' + pid + '">Xác nhận</button>' : '') + (x.ok && c != null && c < 80 ? '<br>' + tag('Đã xác nhận', 'ok') : '') + '</td>' + (showAg ? '<td class="small" style="width:22%">' + pflag(FL[pid]) + '</td>' : '') + (hod ? '<td style="width:150px">' + pdecCell(id, pid, PD[pid], x, FL[pid]) + '</td>' : '') + '</tr>';
    }).join('')
      + (dyn && canPol ? '<tr><td colspan="' + ncol + '"><div class="row" style="gap:8px;flex-wrap:wrap"><input type="text" id="pol-k" placeholder="Tên trường mới, ví dụ Phí đổi vé quốc tế" value="' + esc(dv('pol-k', '')) + '" style="flex:1;min-width:220px"><select id="pol-t" aria-label="Kiểu giá trị"><option value="text">Chữ</option><option value="money">Số tiền (đ)</option><option value="pct">Phần trăm</option><option value="int">Số</option></select><button class="btn sm" data-a="pol-add" data-id="' + id + '">' + ic('plus', 's') + 'Thêm trường</button>' + (rm.length ? '<button class="btn ghost sm" data-a="pol-restore" data-id="' + id + '" title="Cho agent đề xuất lại các trường đã xoá">Khôi phục ' + rm.length + ' trường đã xoá</button>' : '') + '</div></td></tr>' : '')).join('');
    left = '<section class="card" id="ctp-' + id + '"><div class="row"><h2>Tham số hợp đồng</h2>' + (hod ? (() => { const B = pdBulk(ct); return B.ok.length || B.warn.length || B.block.length ? '<span class="sp"></span>' + (B.ok.length ? '<button class="btn sm" data-a="pdec-bulk" data-id="' + id + '" data-v="ok" title="Các tham số có giá trị, agent không gắn cờ hoặc báo khớp, chưa quyết">Duyệt hàng loạt ' + B.ok.length + ' mục khớp</button>' : '') + (B.warn.length ? '<button class="btn sm" data-a="pdec-bulk" data-id="' + id + '" data-v="warn" title="Ghi một lý do chung cho các mục">Duyệt ' + B.warn.length + ' mục lưu ý</button>' : '') + (B.block.length ? '<button class="btn sm" data-a="pdec-bulk" data-id="' + id + '" data-v="block" title="Ghi một lý do chung, bắt buộc">Duyệt ' + B.block.length + ' mục cần quyết định</button>' : '') : ''; })() : '') + (kt ? '<button class="btn ai sp" data-a="extract" data-id="' + id + '"' + (S.busy['ex' + id] || !pdf ? ' disabled' : '') + '>' + ic('spark', 's') + '' + (S.busy['ex' + id] ? esc(S.busy['ex' + id]) : (Object.keys(P).length ? 'Cho agent đọc lại' : 'Cho agent đọc hợp đồng')) + '</button>' : '') + '</div>'
      + (ct.noContract ? '<div class="alert small"><b>Khách không có hợp đồng.</b> Điền tay các tham số cần cho bảng kê (tên, MST, địa chỉ, mã khách / số hợp đồng ghi ở dòng tên khách trên bảng kê, email nhận), bấm "Tra trên Beautiful" ở mục Cách dựng bảng kê, và đặt biểu phí & chiết khấu đúng như Beautiful. Rồi nộp duyệt như hợp đồng thường.</div>' : '') + (!pdf && kt && !ct.noContract ? (canAuto && S.pdfAuto[id] === 'busy' ? '<div class="alert small">' + ic('spark', 's') + ' Đang mở hợp đồng đã lưu…</div>' : '<div class="alert">' + (canAuto ? 'Chưa mở được hợp đồng đã lưu' + (String(S.pdfAuto[id] || '').indexOf('fail:') === 0 ? ' (' + esc(S.pdfAuto[id].slice(5)) + ')' : '') + '. <button class="btn sm" data-a="reopen" data-id="' + id + '">Thử mở lại</button> hoặc ' : 'Tệp hợp đồng chưa lưu vào kho. ') + '<label class="btn sm" for="ctfile2">chọn lại tệp</label><input type="file" id="ctfile2" accept="application/pdf" multiple hidden data-ctfile="' + id + '"></div>') : '')
      + '<div class="tw" style="max-height:max(360px,calc(100vh - 300px));overflow:auto"><table>' + (showAg ? '<thead><tr><th>Tham số</th><th>Giá trị</th><th>Trang</th><th>Tin cậy</th><th>Agent</th>' + (hod ? '<th>Quyết định</th>' : '') + '</tr></thead>' : '') + '<tbody>' + groups + '</tbody></table></div></section>'
      ; dung = '<section class="card"><h2>Cách dựng bảng kê cho khách này</h2><div class="g2"><label class="f">Tên công ty trong file bảng kê raw<small>Dùng để lọc dòng của khách</small>' + (ed ? '<div class="row" style="gap:6px;flex-wrap:nowrap"><input type="text" id="cf-code" data-dk="cf-code" value="' + esc(dv('cf-code', cfg.code || '')) + '" style="flex:1"><button type="button" class="btn sm" data-a="corp-find" data-id="' + id + '"' + (S.busy['cf' + id] ? ' disabled' : '') + ' title="Tra tên doanh nghiệp trên Beautiful theo tên trong hợp đồng">' + (S.busy['cf' + id] ? 'Đang tra…' : 'Tra trên Beautiful') + '</button></div>' + (cfg.utsCorpName && C.norm(cfg.utsCorpName) === C.norm(dv('cf-code', cfg.code || '')) ? '<small style="color:var(--color-action-accent-primary)">Khớp doanh nghiệp trên Beautiful</small>' : '') : '<b>' + esc(cfg.code || '') + '</b>') + '</label>'
      + '<label class="f">Kỳ bảng kê thực tế<small>Hợp đồng ghi: ' + esc((P.kybangke || {}).v || '—') + '</small><select id="cf-split" data-dk="cf-split"' + (ed ? '' : ' disabled') + '><option value="2"' + (String(dv('cf-split', cfg.split === 1 ? '1' : '2')) !== '1' ? ' selected' : '') + '>2 đợt/tháng (1–15, 16–cuối tháng)</option><option value="1"' + (String(dv('cf-split', cfg.split === 1 ? '1' : '2')) === '1' ? ' selected' : '') + '>1 đợt/tháng</option></select></label>'
      + '<label class="f">Vé máy bay lấy theo<select id="cf-fby" data-dk="cf-fby"' + (ed ? '' : ' disabled') + '><option' + (dv('cf-fby', cfg.flightBy || 'Ngày giao dịch') !== 'Ngày checkin/Ngày đi' ? ' selected' : '') + '>Ngày giao dịch</option><option' + (dv('cf-fby', cfg.flightBy || '') === 'Ngày checkin/Ngày đi' ? ' selected' : '') + '>Ngày checkin/Ngày đi</option></select></label>'
      + '<label class="f">Phòng khách sạn lấy theo<select id="cf-hby" data-dk="cf-hby"' + (ed ? '' : ' disabled') + '><option' + (dv('cf-hby', cfg.hotelBy || '') !== 'Ngày giao dịch' ? ' selected' : '') + '>Ngày checkout/Ngày về</option><option' + (dv('cf-hby', cfg.hotelBy || '') === 'Ngày giao dịch' ? ' selected' : '') + '>Ngày giao dịch</option></select></label></div>'
      + ((P.kybangke || {}).v && String(dv('cf-split', cfg.split === 1 ? '1' : '2')) !== '1' && /1\s*(kỳ|đợt)|một (kỳ|đợt)|hàng tháng|mỗi tháng/i.test(P.kybangke.v) ? '<div class="alert warn small">Hợp đồng ghi "' + esc(P.kybangke.v) + '" nhưng đang chọn 2 đợt/tháng. ' + esc(RNAME[ctRole(wf)] || 'Người duyệt') + ' quyết định khi duyệt.</div>' : '')
      + (ed ? '<div class="row"><span class="small muted">' + (['cf-code', 'cf-split', 'cf-fby', 'cf-hby'].some((k) => S.draft[k] != null) ? 'Có thay đổi chưa lưu.' : 'Áp dụng cho các lần dựng bảng kê sau.') + '</span><button class="btn pri sp" data-a="ct-cfgsave" data-id="' + id + '">Lưu cách dựng</button></div>' : '') + '</section>';
    prc = pricingPanel(ct, wf, ed || acts(wf, 'admin') || acts(wf, ctPrep(wf)));
    const CF = ctFiles(ct);
    const fileList = '<div class="list">' + CF.map((f, k) => '<div class="row small" style="gap:8px"><b style="min-width:84px">' + fileLabel(k) + '</b><span style="flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap" title="' + esc(f.name) + '">' + esc(f.name) + '</span><span class="muted">' + (f.pages ? f.pages + ' tr' : '') + '</span>' + (f.assetId ? '<a class="btn ghost sm" href="/_blob/' + esc(f.assetId) + '" target="_blank" rel="noopener">Mở</a>' : '') + (kt && k > 0 ? '<button class="btn ghost sm" data-a="ct-rmfile" data-id="' + id + '" data-k="' + k + '" title="Bỏ tệp này">Bỏ</button>' : '') + '</div>').join('') + '</div>'
      + (kt ? '<label class="btn sm" for="ctadd">' + ic('plus', 's') + 'Thêm phụ lục</label><input type="file" id="ctadd" accept="application/pdf" multiple hidden data-ctadd="' + id + '"><span class="small muted">Thêm hoặc bỏ tệp xong thì cho agent đọc lại.</span>' : '');
    if (pdf) right = '<section class="card"><div class="row"><h2>Bản gốc</h2><span class="sp small muted">' + CF.length + ' tệp · ' + pdf.pages.length + ' trang</span></div>' + fileList + (S.draft['pg-' + id] && pdf.pages[S.draft['pg-' + id] - 1] ? '<div class="row small"><span class="muted">' + esc(pageRef(pdf, S.draft['pg-' + id])) + '</span><button class="btn ghost sm sp" data-a="pg" data-id="' + id + '" data-p="0">Đóng trang, mở rộng bảng</button></div><div class="preview"><img alt="Trang ' + S.draft['pg-' + id] + '" src="' + pdf.pages[S.draft['pg-' + id] - 1].thumbFull + '"></div>' : '')
      + (pdf.files || [{ name: ct.fileName, from: 1, to: pdf.pages.length }]).map((f, k) => ((pdf.files || []).length > 1 ? '<span class="eyebrow">' + fileLabel(k) + '</span>' : '') + '<div class="pages">' + pdf.pages.slice(f.from - 1, f.to).map((p) => '<img alt="' + esc(pageRef(pdf, p.n)) + '" src="' + p.thumb + '" class="' + (S.draft['pg-' + id] === p.n ? 'on' : '') + '" data-a="pg" data-id="' + id + '" data-p="' + p.n + '">').join('') + '</div>').join('') + '</section>';
    else right = ct.noContract ? '<section class="card"><h2>Bản gốc</h2><div class="small muted">Khách không có hợp đồng: không có tệp. Tham số và biểu phí do Kế toán điền theo thông tin khách và cấu hình Beautiful.</div></section>' : '<section class="card"><h2>Bản gốc</h2>' + fileList + '</section>';
    hist = '<section class="card"><h2>Lịch sử</h2><div class="list">' + ((ct.history || []).slice().reverse().map((h) => '<div class="small"><b>' + esc(pname(h.uid)) + '</b> (' + esc(RNAME[h.role] || '') + ') ' + esc(h.act) + (h.note ? ': ' + esc(h.note) : '') + '<div class="muted">' + tshow(h.at) + '</div></div>').join('') || '<span class="small muted">Chưa có.</span>') + '</div></section>';
  }
  let actions = '';
  if (kt && ct.fileName) actions = '<div class="row"><button class="btn" data-a="ct-save" data-id="' + id + '">Lưu nháp</button><button class="btn pri sp" data-a="ct-submit" data-id="' + id + '">Nộp cho ' + esc(RNAME[CR]) + '</button></div>';
  if (hod) {
    const m = ctAgent(wf); const TC = ctSplit(wf) === 'tach' && !!m; const rv = TC && !ctRvFresh(ct) ? null : ct.review; const agn = (roleAgent(wf, CR) || {}).name || ((ROLES.find((x) => x.id === CR) || {}).agent) || 'agent';
    /* duyệt tách: agent của người duyệt tự so trước khi người duyệt quyết (một lần mỗi lượt nộp, khi trang đang mở) */
    if (TC && !rv && !S.busy['cr' + id] && ct.status === 'submitted') { S.autoCr = S.autoCr || {}; const k = id + ':' + ctRound(ct); if (!S.autoCr[k]) { S.autoCr[k] = 1; setTimeout(() => A['ct-review']({ id }), 0); } }
    actions = '<section class="card"><div class="row"><h2>Duyệt tham số</h2>' + (m ? '<button class="btn ai sp" data-a="ct-review" data-id="' + id + '"' + (S.busy['cr' + id] ? ' disabled' : '') + '>' + ic('spark', 's') + '' + (S.busy['cr' + id] ? (TC ? 'Agent đang duyệt trước…' : 'Agent đang so…') : (rv ? (TC ? 'Cho agent duyệt lại' : 'Cho agent so lại') : (TC ? 'Cho ' + esc(agn) + ' duyệt trước' : 'Cho ' + esc(agn) + ' so với thực tế'))) + '</button>' : '') + '</div>'
      + (TC ? '<div class="small muted">Cách duyệt hai bước: ' + esc(agn) + ' duyệt trước và ghi kết luận, rồi bạn duyệt.</div>' : '') + (!m && ctSplit(wf) === 'khong' ? '<div class="small muted">Bước này không dùng agent: đối chiếu tham số với bản gốc rồi duyệt hoặc trả về.</div>' : '')
      + (rv ? '<div class="alert ai"><b>' + esc(rv.agent || agn) + ' (' + esc(rv.model) + '):</b> ' + esc(rv.text) + ((rv.flags || []).length ? '<div class="small" style="margin-top:6px"><b>' + rv.flags.filter((f) => f.level === 'block').length + ' cần quyết định</b> · ' + rv.flags.filter((f) => f.level === 'warn').length + ' lưu ý · ' + rv.flags.filter((f) => f.level === 'ok').length + ' khớp. Quyết từng tham số ở cột Quyết định trong bảng.</div>' : '') + '</div>' : (m && ((wf.rules || {}).hard || {}).agent_first !== false ? '<div class="small muted">Quy tắc: agent rà trước, bạn quyết định sau.</div>' : ''))
      + '<div class="row"><button class="btn dan" data-a="ct-return" data-id="' + id + '">Trả về ' + esc(RNAME[ctPrep(wf)] || 'Kế toán') + '</button><button class="btn pri sp" data-a="ct-approve" data-id="' + id + '">Duyệt và chuyển đặt cấu hình</button></div></section>';
  }
  if (adm || (ct.status === 'approved' && !acts(wf, 'admin'))) actions = '';
  if (ad) actions = '<section class="card"><div class="row"><h2>Quản trị sửa tham số</h2></div><p class="small muted">Sửa trực tiếp giá trị trong bảng tham số và phần cách dựng bảng kê, ghi lý do rồi lưu. Hợp đồng giữ nguyên trạng thái' + (ct.status === 'active' ? ' (đang hiệu lực): thay đổi áp dụng cho các lần dựng bảng kê sau, bảng kê đã dựng không tự đổi' : '') + '. Lịch sử ghi rõ trường nào đổi từ gì sang gì.</p><label class="f">Lý do sửa<input type="text" id="ad-why" value="' + esc(dv('ad-why', '')) + '" placeholder="Ví dụ: phụ lục 2 đổi phí dịch vụ"></label><div class="row"><button class="btn pri sp" data-a="ct-adsave" data-id="' + id + '">Lưu thay đổi tham số</button></div></section>' + actions;
  if (ct.fileName && ['approved', 'active'].includes(ct.status)) actions += sysPanel(ct, wf, acts(wf, 'admin')) + (ct.status === 'approved' ? activatePanel(ct, wf, adm) : '');
  return '<div><span class="crumb"><a href="#wf-' + ct.wf + '-hopdong">' + esc(wf.name || 'Workflow') + ' › Hợp đồng</a></span><div class="row"><h1>' + esc(ctName(ct)) + '</h1>' + tag(ctStName(ct) || ct.status, CT_TONE[ct.status]) + chatBtn() + (ctCanDel(ct, wf) ? '<button class="btn sm dan" data-a="ct-del" data-id="' + ct.id + '">Xoá hợp đồng</button>' : '') + '</div></div>' + chain + gateBannerCt(ct) + ctNext(ct, wf)
    + (ct.fileName && ['approved', 'active'].includes(ct.status) && (!prcOf(ct) || PRC_FEES.some(([fk]) => fk !== 'xe' && !(prcOf(ct).fees || {})[fk])) ? '<div class="alert warn small row"><span>' + (prcOf(ct) ? 'Phí dịch vụ của khách còn mục chưa cấu hình.' : 'Khách chưa có cấu hình phí dịch vụ và chiết khấu.') + ' Agent đọc lại hợp đồng để điền; bảng kê gửi sau khi lưu tính theo cấu hình này.</span><button class="btn sm sp" data-a="prc-go" data-id="' + ct.id + '">Tới phần phí & chiết khấu</button></div>' : '')
    + rpCard('ct', ct) + rxBanner('ct', ct)
    + (ct.returnNote && ct.status === 'returned' && !(ct.gate && ct.gate.v === 'ret') ? retBanner(Object.assign({}, (ct.history || []).filter((h) => /trả về/.test(h.act || '')).slice(-1)[0] || {}, { role: ctRole(wf) }), ct.returnNote, wf) + (acts(wf, ctPrep(wf)) ? '<div class="alert small"><div class="col" style="gap:6px;flex:1"><span><b>Sửa ở đâu:</b> bảng <b>Tham số hợp đồng</b> (dòng lý do trả về nhắc tới được tô vàng) và thẻ <b>Phí dịch vụ &amp; chiết khấu</b> ở tab Tham số &amp; phí; sửa xong bấm <b>Nộp cho ' + esc(RNAME[ctRole(wf)] || 'người duyệt') + '</b> cuối trang.</span><div class="row" style="gap:6px"><button class="btn sm pri" data-a="ct-goto" data-id="' + id + '" data-v="ctp-' + id + '">Đến bảng tham số để sửa</button><button class="btn sm" data-a="ct-goto" data-id="' + id + '" data-v="prc-' + id + '">Đến phí dịch vụ &amp; chiết khấu</button></div></div></div>' : '') : '')
    + (!dung ? contactsBox(ct, canContacts(wf)) + (right ? '<div class="g75"><div class="col" style="gap:16px">' + left + actions + '</div><div class="col" style="gap:16px">' + right + '</div></div>' : left + actions)
      : (() => { /* gọn: chia tab, mỗi tab vừa một màn hình */ const same = kt || hod; const T = [['thamso', same ? 'Tham số & phí' : 'Tham số']].concat(same ? [] : [['phi', 'Phí & chiết khấu']], [['gui', 'Gửi bảng kê'], ['lichsu', 'Lịch sử']]); let tb = S.draft['ctt-' + id] || 'thamso'; if (same && tb === 'phi') tb = 'thamso';
        const nav = '<nav class="tabs">' + T.map(([k, l]) => '<a href="#ct-' + id + '" data-a="ctt" data-id="' + id + '" data-v="' + k + '" class="' + (tb === k ? 'on' : '') + '">' + l + '</a>').join('') + '</nav>';
        const body = tb === 'phi' ? prc : tb === 'gui' ? contactsBox(ct, canContacts(wf)) + dung : tb === 'lichsu' ? hist : (right && S.draft['pg-' + id] ? '<div class="g75"><div class="col" style="gap:16px">' + left + (same ? prc : '') + actions + '</div><div class="col" style="gap:16px;position:sticky;top:12px">' + right + '</div></div>' : '<div class="col" style="gap:16px">' + (right || '') + left + (same ? prc : '') + actions + '</div>');
        return nav + body + (tb !== 'thamso' && actions && (hod || kt) ? '<div class="alert small">Duyệt / nộp ở tab <a href="#ct-' + id + '" data-a="ctt" data-id="' + id + '" data-v="thamso">Tham số</a>.</div>' : ''); })());
}
const CONFIG_ITEMS = [['hanmuc', 'Hạn mức tháng trên hệ thống quản trị khách'], ['kybangke', 'Kỳ gửi bảng kê'], ['vat', 'Thuế GTGT'], ['dm_lanhdao', 'Định mức phòng lãnh đạo'], ['dm_gd', 'Định mức phòng GĐ, Phó GĐ'], ['dm_khac', 'Định mức phòng cán bộ khác'], ['hangve', 'Hạng vé được đặt'], ['phidv', 'Phí dịch vụ trên hệ thống tính giá']];
/* chặng 2: mục cấu hình theo từng hợp đồng. Agent đọc tham số hợp đồng (gồm phụ lục) và đề xuất; người đặt sửa, thêm hoặc bỏ mục */
const CFG_SVC = [['ks_nd', 'Khách sạn nội địa'], ['ks_qt', 'Khách sạn quốc tế'], ['vmb_nd', 'Vé máy bay nội địa'], ['vmb_qt', 'Vé máy bay quốc tế']];
const CFG_MET = [['phi', 'Phí dịch vụ'], ['ck', 'Chiết khấu'], ['vatphi', 'VAT phí dịch vụ']];
const CFG_BASE = [['hanmuc', 'Hạn mức tháng'], ['kybangke', 'Kỳ bảng kê (1 hay 2 đợt/tháng)']].concat(CFG_SVC.flatMap(([s, sl]) => CFG_MET.map(([m, ml]) => [s + '_' + m, ml + ' · ' + sl])));
const cfgRows = (ct) => { const c = ct.config || {}; const rm = new Set(c.removed || []); return CFG_BASE.filter(([k]) => !rm.has(k)).concat((c.extra || []).map((x) => [x.key, x.label, true])); };
const cfgDefault = (ct, k) => { const pv = cfgFromPricing(ct, k); if (pv) return pv; const pr = (((ct.config || {}).proposal || {}).rows || {})[k]; if (pr && pr.v) return pr.v; if (k === 'kybangke') return ((ct.cfg || {}).split === 1) ? '1 đợt/tháng' : '2 đợt/tháng'; if (k === 'hanmuc') return (((ct.params || {}).hanmuc || {}).v) || ''; return ''; };
/* chặng 2: cấu hình đẩy tự động ở "Cấu hình lên hệ thống"; ở đây chỉ còn bước kích hoạt, đọc trạng thái lần kiểm gần nhất */
const sysOk = (ct) => { const sn = (ct.sys || {}).snap; return !!(sn && sn.admin === 'ok' && sn.beau === 'ok'); };
function activatePanel(ct, wf, can) {
  const sn = (ct.sys || {}).snap; const ok = sysOk(ct);
  const txt = !(ct.sys || {}).cid ? 'Chưa chọn doanh nghiệp trên hệ thống ở phần “Cấu hình lên hệ thống”.' : !sn ? 'Chưa kiểm cấu hình trên Admin và Beautiful.' : ok ? 'Admin và Beautiful đã khớp hợp đồng (kiểm ' + tshow(sn.at) + ').' : 'Cấu hình trên ' + [sn.admin !== 'ok' ? 'Admin' : '', sn.beau !== 'ok' ? 'Beautiful' : ''].filter(Boolean).join(' và ') + ' chưa khớp hợp đồng (kiểm ' + tshow(sn.at) + ').';
  return '<section class="card"><div class="row"><h2>Kích hoạt hợp đồng</h2>' + tag(ok ? 'Hệ thống đã khớp' : 'Hệ thống chưa khớp', ok ? 'ok' : 'warn') + '</div><div class="small' + (ok ? ' muted' : '') + '">' + esc(txt) + (ok ? '' : ' Đẩy cấu hình ở phần trên trước; vẫn kích hoạt được nếu ghi lý do.') + '</div>'
    + (can ? '<div class="row"><button class="btn pri sp" data-a="cfg-done" data-id="' + ct.id + '">Kích hoạt hợp đồng</button></div>' : '<span class="small muted">Chờ ' + esc(RNAME.admin || 'người thiết lập') + ' kích hoạt.</span>') + '</section>';
}
function configPanel(ct, wf, can) {
  const c = ct.config || {}; const it = c.items || {}; const pr = c.proposal; const rows = cfgRows(ct);
  const other = S.cts.find((x) => x.wf === ct.wf && x.id !== ct.id && x.status === 'approved' && (x.config || {}).started);
  const busy = S.busy['cfg' + ct.id]; const nDone = rows.filter(([k]) => (it[k] || {}).done).length;
  const grp = (k) => (CFG_SVC.find(([s]) => k.indexOf(s + '_') === 0) || [, k === 'hanmuc' || k === 'kybangke' ? 'Chung' : 'Mục thêm'])[1];
  let lastG = '';
  const body = rows.map(([k, l, extra]) => { const x = it[k] || {}; const p = (pr && pr.rows || {})[k] || {}; const g = grp(k); const head = g !== lastG ? '<tr><th colspan="6">' + esc(g) + '</th></tr>' : ''; lastG = g;
    const conf = p.conf != null ? Math.round(p.conf * 100) : null;
    return head + '<tr' + (p.v === '' && pr ? ' style="background:var(--color-surface-secondary)"' : '') + '><td style="width:22%">' + esc(extra ? l : l.split(' · ')[0]) + (extra ? ' ' + tag('Thêm tay', 'info') : '') + '</td>'
      + '<td class="small" style="width:26%">' + (pr && !(extra && !p.v && !p.note) ? (p.v ? '<b>' + esc(p.v) + '</b>' : '<span class="muted">Hợp đồng không nêu</span>') + (p.note && !(!p.v && /không nêu/i.test(p.note)) ? '<div class="muted">' + esc(p.note) + '</div>' : '') + (p.quote ? '<div class="muted">“' + esc(String(p.quote).slice(0, 140)) + '”' + (p.page ? ' · tr ' + p.page : '') + '</div>' : '') + (conf != null && p.v ? '<div class="muted">tin cậy ' + conf + '%</div>' : '') : '<span class="muted">—</span>') + '</td>'
      + '<td>' + (can ? '<input type="text" id="cfv-' + k + '" value="' + esc(dv('cfv-' + k, x.val != null ? x.val : cfgDefault(ct, k))) + '" placeholder="giá trị sẽ đặt">' : '<b>' + esc(x.val != null ? x.val : cfgDefault(ct, k)) + '</b>') + '</td>'
      + '<td>' + (can ? '<input type="text" id="old-' + k + '" value="' + esc(dv('old-' + k, x.old || '')) + '" placeholder="trống nếu chưa có">' : esc(x.old || '')) + '</td>'
      + '<td style="width:60px"><input type="checkbox" aria-label="Đã đặt ' + esc(l) + '" ' + (x.done ? 'checked' : '') + (can ? ' data-a="cfg-tick" data-id="' + ct.id + '" data-k="' + k + '"' : ' disabled') + '></td>'
      + '<td style="width:60px">' + (can ? '<button class="btn ghost sm" data-a="cfg-rm" data-id="' + ct.id + '" data-k="' + esc(k) + '" title="Bỏ mục này (khách không dùng dịch vụ, hợp đồng không có)">Bỏ</button>' : '') + '</td></tr>'; }).join('');
  return '<section class="card"><div class="row"><h2>Chặng 2 · Đặt cấu hình hệ thống</h2><span class="sp small muted">Từng công ty một · ' + nDone + '/' + rows.length + ' mục đã đặt</span>' + (can ? '<button class="btn ai sm" data-a="cfg-propose" data-id="' + ct.id + '"' + (busy ? ' disabled' : '') + '>' + ic('spark', 's') + (busy ? esc(busy) : pr ? 'Cho agent đề xuất lại' : 'Cho agent đọc và đề xuất') + '</button>' : '') + '</div>'
    + (other && can ? '<div class="alert warn">Đang đặt cấu hình dở cho ' + esc(ctName(other)) + '. Làm xong công ty đó trước (quy tắc: từng công ty một).</div>' : '')
    + (pr ? '<div class="alert ai small"><b>' + esc(pr.agent || 'Agent') + ' (' + esc(pr.model || '') + ')</b> đọc tham số hợp đồng ' + tshow(pr.at) + ': ' + esc(pr.summary || '') + '</div>' : '<div class="small muted">Chỉ cấu hình: hạn mức, kỳ bảng kê (1 hay 2 đợt/tháng), và theo từng loại booking (khách sạn, vé máy bay; nội địa, quốc tế): phí dịch vụ, chiết khấu, VAT phí dịch vụ. Bấm "Cho agent đọc và đề xuất" để agent điền từ hợp đồng và phụ lục.</div>')
    + '<div class="tw"><table><thead><tr><th>Mục</th><th>Agent đề xuất từ hợp đồng</th><th>Giá trị đặt</th><th>Giá trị cũ trên hệ thống</th><th>Đã đặt</th><th></th></tr></thead><tbody>' + body + '</tbody></table></div>'
    + (can ? '<div class="row" style="gap:8px"><input type="text" id="cfg-new" placeholder="Thêm mục, ví dụ Phí đổi vé quốc tế" style="flex:1"><button class="btn sm" data-a="cfg-add" data-id="' + ct.id + '">' + ic('plus', 's') + 'Thêm mục</button>' + ((c.removed || []).length ? '<button class="btn ghost sm" data-a="cfg-restore" data-id="' + ct.id + '">Hiện lại ' + c.removed.length + ' mục đã bỏ</button>' : '') + '</div>' : '')
    + (can ? '<div class="row"><span class="small muted">Hạn mức, kỳ bảng kê, phí dịch vụ và chiết khấu: đẩy lên Admin / Beautiful ở phần “Cấu hình lên hệ thống” bên dưới, mục đẩy xong tự đánh dấu. Mục khác đặt tay theo cột "Giá trị đặt" rồi đánh dấu.</span><button class="btn pri sp" data-a="cfg-done" data-id="' + ct.id + '">Đã đọc lại, kích hoạt hợp đồng</button></div>' : '<span class="small muted">Chờ người phụ trách đặt cấu hình.</span>') + '</section>';
}
/* ================= cấu hình lên hệ thống: Admin (hạn mức tháng) và Beautiful (Điều khoản DN: kỳ & hoá đơn, phí dịch vụ, chiết khấu) =================
   Chỉ bản web (máy chủ giữ tài khoản dịch vụ, /api/uts-sys). Giá trị "theo hợp đồng" lấy từ tham số đã duyệt (params) và biểu phí của khách (pricing); hạn mức có thể giữ theo Admin (sys.keepLimit, có căn cứ).
   Beautiful chỉ thêm phiên bản mới (không sửa, không xoá): phí và chiết khấu gửi đủ bộ, phần hợp đồng không nêu giữ như phiên bản đang có. */
const SYS_FEE = { ks_nd: ['hotel', 'domestic'], ks_qt: ['hotel', 'international'], vmb_nd: ['flight', 'domestic'], vmb_sea: ['flight', 'sea_nea'], vmb_euro: ['flight', 'euro_aus_us_ca'], xe: ['transport', 'all'] };
const SYS_SVC = { ks: 'hotel', vmb: 'flight', xe: 'transport' };
const SYS_SVC_VI = { hotel: 'Khách sạn', flight: 'Vé máy bay', transport: 'Xe' };
const SYS_ROWS = { hotel: ['domestic', 'international'], flight: ['domestic', 'sea_nea', 'euro_aus_us_ca'], transport: ['all'] };
const SYS_SCOPE_VI = { domestic: 'Nội địa', international: 'Quốc tế', sea_nea: 'Đông Nam Á, Đông Bắc Á', euro_aus_us_ca: 'Âu, Úc, Mỹ, Canada', all: 'Mọi chuyến' };
const SYS_ADMIN_URL = (cid) => 'https://admin.uts.network/dashboard/corporate-detail?id=' + encodeURIComponent(cid);
const SYS_BEAU_URL = (cid) => 'https://beautiful.uts.network/ledger/corporate-terms/' + encodeURIComponent(cid);
async function sysCall(action, input) {
  let mcp = null; try { mcp = window.claude && window.claude.use ? await window.claude.use('mcp') : null; } catch (e) { mcp = null; }
  if (!mcp) throw new Error('Cấu hình lên hệ thống chỉ chạy trên bản web.');
  try { const r = await mcp.callTool('xperise-sys', action, input || {}); return (r && r.payload) || r || {}; }
  catch (e) { if (/unsupported|không hỗ trợ|chưa hỗ trợ|not found|unknown/i.test(String((e && (e.code || e.message)) || ''))) throw new Error('Cấu hình lên hệ thống chỉ chạy trên bản web (agentic-intelligent-os.vercel.app).'); throw e; }
}
/* tiền từ chữ: "3.000.000.000 đồng/tháng", "3 tỷ", "500 triệu" */
const sysMoney = (t) => { const s = String(t == null ? '' : t); let m = /(\d+(?:[.,]\d+)?)\s*tỷ/i.exec(s); if (m) return Math.round(+m[1].replace(',', '.') * 1e9); m = /(\d+(?:[.,]\d+)?)\s*triệu/i.exec(s); if (m) return Math.round(+m[1].replace(',', '.') * 1e6); m = /\d{1,3}(?:[.,]\d{3})+|\d+/.exec(s); return m ? +m[0].replace(/[.,]/g, '') : null; };
const r6 = (x) => Math.round(x * 1e6) / 1e6;
/* biểu phí của khách → dòng phí Beautiful (tỷ lệ là phân số; phí đã gồm VAT) */
function sysFeeRows(p) {
  const out = {};
  Object.entries(SYS_FEE).forEach(([fk, [svc, scope]]) => { const f = (p && p.fees || {})[fk]; if (!f || f.val == null) return;
    const pct = f.unit === 'pct';
    out[svc + '/' + scope] = { service: svc, scope, unit: pct ? 'percent' : 'vnd', amount: pct ? r6(+f.val / 100) : Math.round(+f.val), charge_basis: pct ? null : svc === 'hotel' ? 'per_room' : svc === 'flight' ? (f.basis === 'booking' ? 'per_booking' : 'per_ticket') : 'per_trip', vat_rate: r6((+f.vat || 0) / 100) }; });
  return out;
}
function sysGroups(p, cur) {
  return ((p && p.groups) || []).filter((g) => (g.svcs || []).length).map((g) => { const services = g.svcs.map((s) => SYS_SVC[s]).filter(Boolean);
    const old = (cur || []).find((x) => (x.services || []).some((s) => services.includes(s))) || {};
    const pick = (v, o, d) => (v != null && v !== '' ? r6(+v / 100) : o != null ? o : d);
    return { services, vat_domestic: pick(g.vatNd, old.vat_domestic, 0.08), vat_international: pick(g.vatQt, old.vat_international, 0), tiers: g.none ? [] : tiersZero(g.tiers || []).map((t) => ({ from: Math.round(+t.from || 0), rates: Object.fromEntries(services.map((s) => [s, r6(+t.rate / 100)])) })) }; });
}
const sysFeeKey = (r) => r ? [r.unit, +r.amount, r.charge_basis || '', r6(+r.vat_rate || 0)].join('|') : '';
const sysGrpKey = (g) => g ? JSON.stringify([g.services.slice().sort(), r6(+g.vat_domestic || 0), r6(+g.vat_international || 0), (g.tiers || []).map((t) => [+t.from, g.services.slice().sort().map((s) => r6(+(t.rates || {})[s] || 0))])]) : '';
const sysFeeTxt = (r) => !r ? '' : (r.unit === 'percent' ? String(r6(r.amount * 100)).replace('.', ',') + '%' : vnd(r.amount) + 'đ/' + ({ per_room: 'phòng', per_booking: 'booking', per_ticket: 'vé', per_trip: 'chuyến' }[r.charge_basis] || '')) + ' · VAT ' + String(r6((+r.vat_rate || 0) * 100)).replace('.', ',') + '%';
const sysGrpTxt = (g) => !g ? '' : (!(g.tiers || []).length ? 'Không chiết khấu' : g.tiers.map((t, i, a) => (i + 1 < a.length ? vnd(t.from) + 'đ – ' + vnd(a[i + 1].from - 1) + 'đ' : 'từ ' + vnd(t.from) + 'đ') + ': ' + g.services.map((s) => String(r6(((t.rates || {})[s] || 0) * 100)).replace('.', ',') + '%').join(' / ')).join(' · ')) + ((g.tiers || []).length ? ' · VAT chiết khấu ' + r6((+g.vat_domestic || 0) * 100) + '% / ' + r6((+g.vat_international || 0) * 100) + '%' : '');
/* giá trị theo hợp đồng */
function sysWant(ct) {
  const P = ct.params || {}; const keep = (ct.sys || {}).keepLimit;
  const lt = (P.hanmuc && P.hanmuc.v) || cfgDefault(ct, 'hanmuc') || '';
  let limit = P.hanmuc && +P.hanmuc.num > 0 ? +P.hanmuc.num : sysMoney(lt); if (keep && keep.val > 0) limit = keep.val;
  const kt = String((P.kybangke && P.kybangke.v) || cfgDefault(ct, 'kybangke') || '');
  const p = prcOf(ct);
  return { limit: limit > 0 ? limit : null, limitTxt: lt, keep: keep || null, cycle: /2\s*(đợt|kỳ)|hai\s*(đợt|kỳ)|nửa tháng|half|15 ngày/i.test(kt) ? 'half_month' : 'monthly', cycleTxt: kt, fees: sysFeeRows(p), p };
}
const sysMst = (ct) => String((((ct.params || {}).mst || {}).v) || '').replace(/\s/g, '');
const sysNextMonth = () => { const d = today(); return isoDay(new Date(d.getFullYear(), d.getMonth() + 1, 1)); };
/* so hợp đồng với dữ liệu đọc từ hệ thống; dựng phần sẽ gửi */
function sysPlan(ct, live) {
  const W = sysWant(ct); const cid = (ct.sys || {}).cid; const d = (k, def) => (S.draft['sys-' + k + '-' + ct.id] != null ? S.draft['sys-' + k + '-' + ct.id] : def);
  const A = live && live.admin && live.admin.ok ? live.admin.data : null; const B = live && live.beautiful && live.beautiful.ok ? live.beautiful.data : null;
  const adm = { want: W.limit, have: A && A.contract ? A.contract.monthly_limit : null, noContract: !!(A && !A.contract), credit: A && A.credit };
  adm.same = A ? W.limit != null && adm.have === W.limit : null;
  const T = B && B.terms.latest; const FV = B && B.fees.latest; const RV = B && B.rebates.latest;
  const eff = d('eff', sysNextMonth());
  const terms = { effective_from: eff, statement_cycle: d('cyc', W.cycle), statement_day: +d('day', T ? T.statementDay : 1), invoice_days: +d('inv', T ? T.invoiceDays : 7), due_days: +d('due', T ? T.dueDays : 15) };
  const haveCyc = T ? (T.statementCycle || 'monthly') : null;
  const termsSame = !!T && haveCyc === terms.statement_cycle && T.statementDay === terms.statement_day && T.invoiceDays === terms.invoice_days && T.dueDays === terms.due_days;
  /* phí: đủ dòng mặc định cho mọi dịch vụ đã cấu hình; dòng hợp đồng không nêu giữ như phiên bản đang có */
  const cur = {}; ((FV && FV.fees) || []).forEach((r) => { cur[r.service + '/' + r.scope] = r; });
  const feeRows = []; const missing = []; let feeDiff = false;
  Object.keys(SYS_ROWS).forEach((svc) => { const keys = SYS_ROWS[svc].map((sc) => svc + '/' + sc); if (!keys.some((k) => W.fees[k] || cur[k])) return;
    keys.forEach((k) => { const want = W.fees[k] || null; const have = cur[k] || null; const use = want || have; if (!use) missing.push(SYS_SVC_VI[svc] + ' ' + SYS_SCOPE_VI[k.split('/')[1]].toLowerCase());
      const same = want ? sysFeeKey(want) === sysFeeKey(have) : true; if (!same) feeDiff = true; feeRows.push({ k, svc, scope: k.split('/')[1], want, have, use, same: want ? same : null }); }); });
  /* chiết khấu: nhóm theo hợp đồng thay cho dịch vụ đó; dịch vụ hợp đồng không nêu giữ nhóm đang có */
  const curG = (RV && RV.groups) || []; const wantG = sysGroups(W.p, curG); const covered = new Set(wantG.flatMap((g) => g.services));
  const keepG = curG.map((g) => { const sv = (g.services || []).filter((s) => !covered.has(s)); return sv.length ? { services: sv, vat_domestic: g.vat_domestic, vat_international: g.vat_international, tiers: (g.tiers || []).map((t) => ({ from: t.from, rates: Object.fromEntries(sv.map((s) => [s, (t.rates || {})[s] || 0])) })) } : null; }).filter(Boolean);
  const grpRows = wantG.map((g) => { const have = curG.find((x) => sysGrpKey(x) === sysGrpKey(g)) || curG.find((x) => (x.services || []).some((s) => g.services.includes(s))) || null; return { want: g, have, same: !!have && sysGrpKey(have) === sysGrpKey(g) }; });
  const grpDiff = grpRows.some((r) => !r.same);
  const lastFrom = [T && termsSame ? null : T, feeDiff ? FV : null, grpDiff ? RV : null].filter(Boolean).map((v) => v.effectiveFrom).sort().pop() || '';
  const effBad = !/^\d{4}-\d{2}-\d{2}$/.test(eff) ? 'Ngày hiệu lực chưa đúng' : lastFrom && eff <= lastFrom ? 'Ngày hiệu lực phải sau ' + dshow(lastFrom) + ' (phiên bản mới nhất trên Beautiful)' : '';
  const send = {}; if (B && !termsSame) send.terms = terms;
  if (B && (feeDiff || grpDiff)) send.pricing = { effective_from: eff, fees: feeDiff && !missing.length ? feeRows.map((r) => r.use) : undefined, rebate_groups: grpDiff ? wantG.concat(keepG) : undefined, notes: 'Theo hợp đồng ' + (((ct.params || {}).so || {}).v || ctName(ct)) + ' · Agentic Intelligent OS' };
  if (send.pricing && !send.pricing.fees && !send.pricing.rebate_groups) delete send.pricing;
  const nSame = B ? [termsSame, !feeDiff, !grpDiff].filter(Boolean).length : 0;
  return { W, cid, A, B, adm, T, FV, RV, terms, termsSame, haveCyc, feeRows, missing, feeDiff, grpRows, grpDiff, eff, effBad, send, nSame };
}
const sysChip = (same, txtSame, txtDiff) => same == null ? tag('Chưa kiểm', '') : same ? tag(txtSame || 'Đã khớp', 'ok') : tag(txtDiff || 'Khác', 'warn');
function sysPanel(ct, wf, can) {
  const id = ct.id; const sy = ct.sys || {}; const live = (S.sysLive || {})[id]; const busy = S.busy['sys' + id];
  const L = sysPlan(ct, live); const snap = sy.snap || null;
  S.sysAuto = S.sysAuto || {}; if (sy.cid && !live && !busy && !S.sysAuto[id]) { S.sysAuto[id] = 1; setTimeout(() => A['sys-read']({ id, quiet: 1 }), 0); }
  /* dòng đầu: trạng thái từ lần kiểm gần nhất (ai cũng thấy, kể cả khi chưa kiểm lại) */
  const st = live ? { admin: L.A ? (L.adm.same ? 'ok' : 'diff') : 'err', beau: L.B ? (L.nSame === 3 ? 'ok' : 'diff') : 'err', at: live.at } : snap ? { admin: snap.admin, beau: snap.beau, at: snap.at, nSame: snap.nSame } : null;
  const stTag = (k, name) => !st ? tag(name + ': chưa kiểm', '') : st[k] === 'ok' ? tag(name + ': đã cấu hình', 'ok') : st[k] === 'diff' ? tag(name + ': chưa khớp hợp đồng', 'warn') : tag(name + ': lỗi đọc', 'err');
  const head = '<div class="row"><h2>Cấu hình lên hệ thống</h2>' + stTag('admin', 'Admin') + stTag('beau', 'Beautiful') + '<span class="sp small muted">' + (st && st.at ? 'Kiểm ' + tshow(st.at) : '') + '</span>'
    + (sy.cid ? '<button class="btn sm" data-a="sys-read" data-id="' + id + '"' + (busy ? ' disabled' : '') + '>' + (busy === 'read' ? 'Đang đọc hệ thống…' : 'Kiểm tra lại') + '</button>' : '') + '</div>';
  /* doanh nghiệp trên hệ thống */
  const corp = sy.cid && !S.draft['sys-pick-' + id]
    ? '<div class="row small" style="gap:8px"><span class="muted">Doanh nghiệp trên hệ thống</span><b>' + esc(sy.cname || (L.A && (L.A.display || L.A.name)) || '') + '</b><code class="small">' + esc(sy.cid) + '</code>' + (can ? '<button class="btn ghost sm" data-a="sys-pick" data-id="' + id + '">Đổi</button>' : '') + '</div>'
    : (can ? '<div class="col" style="gap:6px"><div class="small muted">Chọn doanh nghiệp tương ứng trên Admin. Tìm theo tên (Admin không tìm theo mã số thuế); dòng khớp mã số thuế của hợp đồng xếp lên đầu.</div><div class="row" style="gap:8px"><input type="text" id="sys-q-' + id + '" data-dk="sys-q-' + id + '" value="' + esc(dv('sys-q-' + id, (ct.cfg || {}).code || ctName(ct))) + '" style="flex:1"><button class="btn sm" data-a="sys-find" data-id="' + id + '"' + (busy ? ' disabled' : '') + '>' + (busy === 'find' ? 'Đang tìm…' : 'Tìm') + '</button>' + (sy.cid ? '<button class="btn ghost sm" data-a="sys-pick" data-id="' + id + '" data-v="0">Huỷ</button>' : '') + '</div>'
      + ((S.sysFind || {})[id] ? '<div class="list">' + (S.sysFind[id].length ? S.sysFind[id].map((c) => '<div class="row small" style="gap:8px"><b>' + esc(c.display || c.name) + '</b><span class="muted">' + esc(c.name) + (c.taxCode ? ' · MST ' + esc(c.taxCode) : '') + ' · ' + esc(c.status) + '</span>' + (sysMst(ct) && c.taxCode === sysMst(ct) ? tag('Khớp MST', 'ok') : '') + '<code class="small">' + esc(c.id) + '</code><button class="btn sm sp" data-a="sys-set" data-id="' + id + '" data-c="' + esc(c.id) + '" data-n="' + esc(c.display || c.name) + '">Chọn</button></div>').join('') : '<span class="small muted">Không thấy doanh nghiệp nào.</span>') + '</div>' : '') + '</div>'
      : '<div class="small muted">Người thiết lập workflow chọn doanh nghiệp trên hệ thống để đối chiếu.</div>');
  if (!sy.cid) return '<section class="card">' + head + corp + '</section>';
  const err = (x) => '<div class="alert warn small">' + esc((x && x.error) || 'Chưa đọc được') + '</div>';
  /* Admin */
  const admRows = [['Hạn mức tháng (Monthly limit)', L.adm.want != null ? vnd(L.adm.want) + ' đ' : '<span class="muted">Hợp đồng không nêu</span>', L.A ? (L.adm.noContract ? '<span class="muted">Chưa có hợp đồng trên Admin</span>' : L.adm.have != null ? vnd(L.adm.have) + ' đ' : '<span class="muted">Chưa đặt</span>') : '—', live ? sysChip(L.adm.same) : '']];
  const admBox = '<div class="col" style="gap:8px"><div class="row"><b>Trang Admin</b><a class="small sp" href="' + SYS_ADMIN_URL(sy.cid) + '" target="_blank" rel="noopener">Mở trang Admin ↗</a></div>'
    + (live && !L.A ? err(live.admin) : '')
    + '<div class="tw"><table><thead><tr><th>Tham số</th><th>' + (L.W.keep ? 'Giá trị đặt' : 'Theo hợp đồng') + '</th><th>Trên Admin</th><th></th></tr></thead><tbody>' + admRows.map((r) => '<tr><td>' + r[0] + '</td><td><b>' + r[1] + '</b></td><td>' + r[2] + '</td><td>' + r[3] + '</td></tr>').join('') + '</tbody></table></div>'
    + (L.A && L.A.credit ? '<div class="small muted">Để tham khảo · Credit Information: hạn mức ' + (L.A.credit.monthly_limit != null ? vnd(L.A.credit.monthly_limit) + ' đ' : '—') + ', nợ tối đa ' + (L.A.credit.max_debt != null ? vnd(L.A.credit.max_debt) + ' đ' : '—') + ' (không đổi)</div>' : '')
    + ((((ct.params || {}).hanmuc || {}).v || L.W.limitTxt) ? '<div class="small muted">Hợp đồng: “' + esc(String(((ct.params || {}).hanmuc || {}).v || L.W.limitTxt).slice(0, 120)) + '”</div>' : '')
    + (L.W.keep ? '<div class="row small" style="gap:6px">' + tag('Giữ trên Admin', 'info') + '<span>' + esc(L.W.keep.why) + ' · ' + esc(pname(L.W.keep.by)) + ' · ' + tshow(L.W.keep.at) + '</span>' + (can ? '<button class="btn ghost sm" data-a="sys-unkeep" data-id="' + id + '">Về theo hợp đồng</button>' : '') + '</div>' : '')
    + (can && L.A && !L.adm.same && L.adm.want && !L.adm.noContract ? '<div class="row">' + (L.adm.have ? '<button class="btn sp" data-a="sys-keep" data-id="' + id + '" title="Hạn mức trên Admin đã được điều chỉnh có căn cứ (ví dụ văn bản thông báo): giữ nguyên, ghi lý do">Giữ ' + vnd(L.adm.have) + ' đ trên Admin</button>' : '') + '<button class="btn pri' + (L.adm.have ? '' : ' sp') + '" data-a="sys-push" data-id="' + id + '" data-t="admin"' + (busy ? ' disabled' : '') + '>' + (busy === 'admin' ? 'Đang đẩy…' : 'Đẩy hạn mức lên Admin') + '</button></div>' : '') + '</div>';
  /* Beautiful */
  const B = L.B; const ro = !can;
  const inp = (k, v, w, extra) => ro ? '<b>' + esc(v) + '</b>' : '<input type="' + (k === 'eff' ? 'date' : 'number') + '" id="sys-' + k + '-' + id + '" data-dk="sys-' + k + '-' + id + '" value="' + esc(v) + '" style="width:' + (w || 90) + 'px"' + (extra || '') + '>';
  const cycTxt = (c) => c === 'half_month' ? 'Nửa tháng / kỳ' : c === 'monthly' ? '1 tháng / kỳ' : '—';
  const termsBox = B ? '<div class="col" style="gap:6px"><div class="row small"><b>Kỳ & hoá đơn</b>' + sysChip(L.termsSame, 'Đã khớp', B.terms.latest ? 'Sẽ thêm phiên bản' : 'Chưa có, sẽ thêm') + '<span class="sp muted">' + (L.T ? 'Đang có: ' + cycTxt(L.haveCyc) + ', chốt ngày ' + L.T.statementDay + ', xuất HĐ sau ' + L.T.invoiceDays + ' ngày, hạn trả ' + L.T.dueDays + ' ngày · hiệu lực ' + dshow(L.T.effectiveFrom) : 'Chưa có điều khoản') + '</span></div>'
    + '<div class="row small" style="gap:10px;flex-wrap:wrap"><label class="row" style="gap:6px">Chu kỳ bảng kê ' + (ro ? '<b>' + cycTxt(L.terms.statement_cycle) + '</b>' : '<select id="sys-cyc-' + id + '" data-dk="sys-cyc-' + id + '" style="width:auto"><option value="monthly"' + (L.terms.statement_cycle === 'monthly' ? ' selected' : '') + '>1 tháng / kỳ</option><option value="half_month"' + (L.terms.statement_cycle === 'half_month' ? ' selected' : '') + '>Nửa tháng / kỳ</option></select>') + '</label>'
    + '<label class="row" style="gap:6px">Ngày chốt kỳ ' + inp('day', L.terms.statement_day, 64, ' min="1" max="31"') + '</label><label class="row" style="gap:6px">Xuất HĐ sau ' + inp('inv', L.terms.invoice_days, 64, ' min="0"') + ' ngày</label><label class="row" style="gap:6px">Hạn trả sau ' + inp('due', L.terms.due_days, 64, ' min="0"') + ' ngày</label></div>'
    + '<div class="small muted">Hợp đồng: “' + esc(String(L.W.cycleTxt || 'không nêu').slice(0, 120)) + '”. Ngày chốt, số ngày xuất hoá đơn và hạn trả mặc định lấy theo điều khoản đang có trên Beautiful.</div></div>' : '';
  const feeBox = B ? '<div class="col" style="gap:6px"><div class="row small"><b>Phí dịch vụ</b>' + (L.feeRows.some((r) => r.want) ? sysChip(!L.feeDiff, 'Đã khớp', 'Sẽ thêm phiên bản') : tag('Hợp đồng không nêu', '')) + '<span class="sp muted">' + (L.FV ? 'Phiên bản đang có từ ' + dshow(L.FV.effectiveFrom) : 'Chưa có phiên bản') + '</span></div>'
    + (L.feeRows.length ? '<div class="tw"><table><thead><tr><th>Dịch vụ</th><th>Áp dụng cho</th><th>Theo hợp đồng (đã gồm VAT)</th><th>Trên Beautiful</th><th></th></tr></thead><tbody>' + L.feeRows.map((r, i, a) => '<tr><td>' + (i && a[i - 1].svc === r.svc ? '' : '<b>' + SYS_SVC_VI[r.svc] + '</b>') + '</td><td>' + SYS_SCOPE_VI[r.scope] + '</td><td>' + (r.want ? '<b>' + esc(sysFeeTxt(r.want)) + '</b>' : '<span class="muted">Không nêu · giữ như đang có</span>') + '</td><td>' + (r.have ? esc(sysFeeTxt(r.have)) : '<span class="muted">Chưa có</span>') + '</td><td>' + (r.same == null ? '' : sysChip(r.same)) + '</td></tr>').join('') + '</tbody></table></div>' : '')
    + (L.missing.length ? '<div class="alert warn small">Thiếu phí: ' + esc(L.missing.join(', ')) + '. Beautiful cần đủ dòng của mỗi dịch vụ đã cấu hình: điền ở phần Phí dịch vụ & chiết khấu của khách.</div>' : '') + '</div>' : '';
  const grpBox = B ? '<div class="col" style="gap:6px"><div class="row small"><b>Chiết khấu theo mức chi tiêu</b>' + (L.grpRows.length ? sysChip(!L.grpDiff, 'Đã khớp', 'Sẽ thêm phiên bản') : tag('Hợp đồng không nêu', '')) + '<span class="sp muted">' + (L.RV ? 'Phiên bản đang có từ ' + dshow(L.RV.effectiveFrom) : 'Chưa có phiên bản') + '</span></div>'
    + (L.grpRows.length ? '<div class="tw"><table><thead><tr><th>Nhóm dịch vụ</th><th>Theo hợp đồng</th><th>Trên Beautiful</th><th></th></tr></thead><tbody>' + L.grpRows.map((r) => '<tr><td><b>' + r.want.services.map((s) => SYS_SVC_VI[s]).join(' + ') + '</b></td><td>' + esc(sysGrpTxt(r.want)) + '</td><td>' + (r.have ? esc((r.have.services || []).map((s) => SYS_SVC_VI[s]).join(' + ') + ': ' + sysGrpTxt(r.have)) : '<span class="muted">Chưa có</span>') + '</td><td>' + sysChip(r.same) + '</td></tr>').join('') + '</tbody></table></div>' : '') + '</div>' : '';
  const anySend = !!(L.send.terms || L.send.pricing);
  const beauBox = '<div class="col" style="gap:10px"><div class="row"><b>Trang Beautiful · Điều khoản DN</b>' + (B ? '<span class="small muted">' + L.nSame + '/3 phần khớp hợp đồng</span>' : '') + '<a class="small sp" href="' + SYS_BEAU_URL(sy.cid) + '" target="_blank" rel="noopener">Mở Điều khoản DN ↗</a></div>'
    + (live && !B ? err(live.beautiful) : '') + (!live ? '<div class="small muted">Bấm “Kiểm tra lại” để đọc cấu hình đang có.</div>' : '') + termsBox + feeBox + grpBox
    + (B && can && anySend ? '<div class="row" style="gap:10px;flex-wrap:wrap;padding-top:6px;border-top:1px solid var(--color-border-tertiary)"><label class="row small" style="gap:6px">Hiệu lực từ ' + inp('eff', L.eff, 150) + '</label><span class="small muted">Beautiful chỉ thêm phiên bản mới; kỳ bắt đầu từ ngày này trở đi dùng bản mới.</span>'
      + (L.effBad ? '<span class="small" style="color:var(--color-text-warning)">' + esc(L.effBad) + '</span>' : '') + '<button class="btn pri sp" data-a="sys-push" data-id="' + id + '" data-t="beautiful"' + (busy || L.effBad ? ' disabled' : '') + '>' + (busy === 'beautiful' ? 'Đang đẩy…' : 'Đẩy lên Beautiful') + '</button></div>' : '') + '</div>';
  const pushes = (sy.pushes || []).slice(-4).reverse();
  const log = pushes.length ? '<div class="col small" style="gap:4px"><b>Lần đẩy gần đây</b>' + pushes.map((x) => '<div class="row" style="gap:8px">' + tag(x.target === 'admin' ? 'Admin' : 'Beautiful', x.ok ? 'ok' : 'err') + '<span>' + esc(x.summary || '') + '</span><span class="sp muted">' + esc(pname(x.by)) + ' · ' + tshow(x.at) + '</span></div>').join('') + '</div>' : '';
  return '<section class="card">' + head + '<p class="small muted">Đối chiếu tham số đã duyệt của hợp đồng với cấu hình đang có trên hệ thống, rồi đẩy phần còn khác. Admin: hạn mức tháng. Beautiful: kỳ bảng kê, phí dịch vụ và VAT phí, chiết khấu và VAT chiết khấu theo từng dịch vụ.</p>' + corp
    + (S.sysErr && S.sysErr[id] ? '<div class="alert warn small">' + esc(S.sysErr[id]) + '</div>' : '')
    + admBox + '<hr style="border:0;border-top:1px solid var(--color-border-tertiary);margin:2px 0">' + beauBox + log + '</section>';
}

/* ================= biểu phí dịch vụ và chiết khấu theo mức chi tiêu, theo từng khách (hợp đồng) =================
   Cùng cấu trúc Điều khoản DN trên back-office: phí đã gồm VAT (% hoặc đ), vé máy bay chia nội địa / Đông Nam Á, Đông Bắc Á / Âu, Úc, Mỹ, Canada;
   chiết khấu theo nhóm dịch vụ, mỗi nhóm nhiều bậc theo tổng chi tiêu trong một kỳ bảng kê. */
const PRC_FEES = [['ks_nd', 'ks', 'Khách sạn', 'Nội địa'], ['ks_qt', 'ks', 'Khách sạn', 'Quốc tế'], ['vmb_nd', 'vmb', 'Vé máy bay', 'Nội địa'], ['vmb_sea', 'vmb', 'Vé máy bay', 'Đông Nam Á, Đông Bắc Á'], ['vmb_euro', 'vmb', 'Vé máy bay', 'Âu, Úc, Mỹ, Canada'], ['xe', 'xe', 'Xe', 'Mọi chuyến']];
/* ===== vé quốc tế tách riêng từng vùng (chỉ khách nào hợp đồng có mức riêng; mặc định theo 3 dòng như Beautiful).
   p.regions = { nea: { val, vat } … }: vùng nào có mức riêng thì khi dựng bảng kê máy sửa phí dịch vụ của vé thuộc vùng đó (Beautiful giữ nguyên) ===== */
const PRC_REGIONS = [['sea', 'Đông Nam Á', 'vmb_sea'], ['nea', 'Đông Bắc Á (Hàn, Nhật, Trung, Đài, Hồng Kông)', 'vmb_sea'], ['me', 'Trung Đông', 'vmb_sea'], ['sa', 'Nam Á (Ấn Độ, Sri Lanka, Nepal…)', 'vmb_sea'], ['eu', 'Châu Âu', 'vmb_euro'], ['au', 'Úc, New Zealand', 'vmb_euro'], ['us', 'Mỹ', 'vmb_euro'], ['ca', 'Canada', 'vmb_euro'], ['af', 'Châu Phi', 'vmb_euro']];
const regName = (k) => ((PRC_REGIONS.find((x) => x[0] === k) || [, k])[1]).replace(/\s*\(.*\)$/, '');
const VN_AP = 'HAN SGN DAD CXR PQC VDO HPH VII HUI DLI UIH BMV PXU VCA VKG TBB THD VCL VCS VDH CAH DIN';
const AP_REGION = (() => { const m = {}; const put = (r, s) => s.split(/\s+/).forEach((c) => { if (c) m[c] = r; });
  put('sea', 'BKK DMK HKT CNX USM KBV CEI HDY UTP SIN KUL PEN BKI KCH LGK JHB CGK DPS SUB KNO UPG YIA MNL CEB CRK MPH PNH REP KOS VTE LPQ PKZ RGN MDL NYT BWN DIL');
  put('nea', 'ICN GMP PUS CJU TAE NRT HND KIX ITM NGO FUK CTS OKA SDJ HIJ KOJ PEK PKX PVG SHA CAN SZX HKG MFM TPE TSA KHH RMQ CTU TFU CKG XIY KMG NNG HAK SYX XMN HGH NKG WUH CSX TAO DLC SHE HRB TSN ZUH ULN');
  put('me', 'DXB DWC AUH SHJ DOH BAH KWI MCT RUH JED DMM MED AMM BEY TLV IKA THR BGW EBL');
  put('sa', 'DEL BOM BLR MAA CCU HYD COK AMD GOI KTM CMB DAC ISB KHI LHE MLE');
  put('eu', 'LHR LGW MAN STN CDG ORY NCE FRA MUC TXL BER DUS HAM AMS BRU ZRH GVA VIE PRG BUD WAW KRK FCO MXP VCE MAD BCN LIS ATH IST SAW CPH ARN OSL HEL DUB SVO DME LED');
  put('au', 'SYD MEL BNE PER ADL CBR OOL CNS DRW AKL CHC WLG ZQN');
  put('us', 'JFK EWR LAX SFO SEA ORD IAH DFW ATL MIA BOS IAD DCA LAS SJC SAN PHX DEN HNL MSP DTW PHL CLT');
  put('ca', 'YVR YYZ YUL YYC YEG YOW');
  put('af', 'JNB CPT CAI ADD NBO LOS CMN ACC DAR'); return m; })();
const REG_RANK = { sea: 1, nea: 2, me: 3, sa: 3, eu: 4, au: 4, us: 4, ca: 4, af: 4 };
/* vùng của sân bay nước ngoài xa nhất trên hành trình; không nhận được thì null */
function flightRegion(o) {
  const t = String((o && o['Tên dịch vụ (Hành trình)']) || '') + ' ' + String((o && o['Tên chuyến đi']) || '');
  const codes = (t.toUpperCase().match(/\b[A-Z]{3}\b/g) || []).filter((c) => VN_AP.indexOf(c) < 0);
  let best = null; codes.forEach((c) => { const r = AP_REGION[c]; if (r && (!best || REG_RANK[r] > REG_RANK[best])) best = r; }); return best;
}
const isIntl = (v) => /qu[ốo]c\s*t[ếe]|international|intl|^qt$/i.test(String(v || ''));
/* cột phụ "Vùng phí" cho mẫu bảng kê (công thức tách phí theo vùng, ví dụ TPB): nd = nội địa, qt = quốc tế Châu Á (Đông Nam Á, Đông Bắc Á, Trung Đông, Nam Á), euro = Âu, Úc, Mỹ, Canada, châu Phi; chưa nhận được vùng = qt */
const feeZone = (o) => !o || !isIntl(o['Nội địa/Quốc tế']) ? 'nd' : (['eu', 'au', 'us', 'ca', 'af'].includes(flightRegion(o)) ? 'euro' : 'qt');
/* "Phí dịch vụ bảng kê": số phí điền vào cột phí (ô số, không phải công thức) của mẫu có sheet tách phí (TPB): tính theo rule, không lấy phí trên raw (raw ghi 0 vì phí đã gồm trong Tổng thành tiền): mức/vé/chiều theo vùng × số chiều (khứ hồi 2) × số khách. Mức lấy biểu phí hợp đồng (vmb_nd, vmb_sea hoặc vùng tách riêng, vmb_euro), thiếu thì theo plan.feeRates {nd, qt, euro} của mẫu. Dòng âm (hoàn, đổi) phí 0. Hai trường phụ chỉ dùng để đổ số, không ghi thành cột trong file */
/* mức phí theo vùng của mẫu (feeRates, ví dụ TPB): nằm trong phần mẫu của plan; ưu tiên mẫu mới nhất trong skill */
const feeRatesOf = (plan) => { const t = (plan && plan.template) || plan || {}; const f = typeof freshTmpl === 'function' ? freshTmpl(t) : null; return (f && f.feeRates) || t.feeRates || (plan && plan.feeRates) || null; };
const addFeeZone = (rows, pr, rates) => (rows || []).map((o) => { if (!o || o['Vùng phí']) return o; const z = feeZone(o); const F = (pr && pr.fees) || {}; const R0 = rates || {};
  const pv = (f) => (f && f.unit !== 'pct' && f.val ? f.val : null);
  let per = z === 'nd' ? pv(F.vmb_nd) : z === 'euro' ? (pr && pr.split ? regFee(pr, flightRegion(o)) : pv(F.vmb_euro)) : (pr && pr.split ? regFee(pr, flightRegion(o)) : pv(F.vmb_sea));
  if (!per) per = R0[z] || null;
  const legs = String(o['Ngày checkout/Ngày về'] || '').trim() || /kh[ứu]\s*h[ồo]i/i.test(String(o['Tên dịch vụ (Hành trình)'] || '')) ? 2 : 1; const q = Math.max(1, C.num(o['Số lượng']) || 1);
  /* mẫu có feeRates (phí đã gồm trong giá bán, TPB): tổng lấy Thành tiền (giá đã gồm phí), bỏ phí ghi riêng trên raw nếu còn (cấu hình cũ trên Beautiful) */
  const tot = R0 && Object.keys(R0).length ? (C.num(o['Thành tiền']) || 0) : (C.num(o['Tổng thành tiền']) || 0); const fee = per == null ? (C.num(o['Tổng phí dịch vụ']) || 0) : (tot < 0 ? 0 : per * legs * q);
  /* chặng Âu, Úc, Mỹ, Canada: Beautiful chỉ cộng mức quốc tế chung (70.000) vào Tổng thành tiền, phí hợp đồng cao hơn (150.000): bảng kê cộng thêm phần chênh vào Tổng thành tiền */
  let add = 0; if (z === 'euro' && tot > 0 && per && !(pr && pr.split) && ((pr && pr.euroKeep) || R0.euro)) { const base = pv(F.vmb_sea) || R0.qt || 0; if (base && per > base) add = (per - base) * legs * q; }
  return Object.assign({}, o, { 'Vùng phí': z, 'Phí dịch vụ bảng kê': fee, 'Phí chênh cộng thêm': add, 'Tổng thành tiền bảng kê': tot + add }); });
/* tỷ lệ chiết khấu của kỳ theo bậc (chi tiêu trong kỳ của nhóm, ví dụ TPB: khách sạn từ 50 triệu 1%…, vé 0,1%…): ghi trường "Tỷ lệ CK" (số thập phân) lên mọi dòng để công thức mẫu dùng {f:Tỷ lệ CK}. Chi tiêu = tổng Tổng thành tiền raw của dịch vụ trong nhóm. Chưa đặt bậc trên hợp đồng thì theo raw Beautiful (chiết khấu trước VAT ÷ (thành tiền chưa VAT + phí chưa VAT)) */
function rebRates(data, pr) { const sum = (a, k) => (a || []).reduce((t, o) => t + (C.num(o && o[k]) || 0), 0); const spend = { ks: sum(data.hotel, 'Tổng thành tiền'), vmb: sum(data.flight, 'Tổng thành tiền') }; const out = {};
  ['ks', 'vmb'].forEach((sv) => { const g = pr && (pr.groups || []).find((x) => (x.svcs || []).includes(sv)); if (g) { if (g.none || !(g.tiers || []).length) { out[sv] = { rate: 0, src: 'hợp đồng: không chiết khấu' }; return; } const sp = g.svcs.reduce((a, x) => a + (spend[x] || 0), 0); let t = null; g.tiers.slice().sort((a, b) => a.from - b.from).forEach((x) => { if (sp >= (x.from || 0)) t = x; }); out[sv] = { rate: t ? (+t.rate || 0) / 100 : 0, src: 'hợp đồng: chi tiêu kỳ ' + vnd(sp) + ' đ → ' + (t ? (String(t.rate).replace('.', ',') + '%') : 'chưa đạt bậc 1 (0%)'), spend: sp }; return; }
    const rows = sv === 'ks' ? data.hotel : data.flight; const b = sum(rows, 'Thành tiền chưa VAT') + sum(rows, 'Phí dịch vụ chưa VAT'); const ck = sum(rows, 'Chiết khấu trước VAT'); out[sv] = { rate: b ? Math.round(ck / b * 10000) / 10000 : 0, src: 'theo raw Beautiful' }; });
  return out; }
function addRebRate(data, pr) { const R = rebRates(data, pr); data.hotel = (data.hotel || []).map((o) => (o ? Object.assign({}, o, { 'Tỷ lệ CK': R.ks.rate }) : o)); data.flight = (data.flight || []).map((o) => (o ? Object.assign({}, o, { 'Tỷ lệ CK': R.vmb.rate }) : o)); data.rebRates = R; return R; }
/* mức phí áp cho một vé quốc tế: mức riêng của vùng (nếu có), không thì dòng chung như Beautiful */
/* hai chế độ loại trừ nhau: mức chung (3 dòng như Beautiful) hoặc tách riêng từng vùng (đủ mọi vùng; dòng chung lên Beautiful lấy từ Đông Nam Á và Châu Âu).
   Bản cũ có vài vùng riêng: coi là tách vùng, vùng chưa điền lấy mức dòng chung */
function regFill(p) {
  if (!p || !p.regions || !Object.keys(p.regions).length) return p.split ? Object.assign({}, p, { split: false }) : p;
  const fees = p.fees || {}; const rg = {}; PRC_REGIONS.forEach(([k, , bk]) => { const r = p.regions[k]; const b = fees[bk]; if (r && r.val != null) rg[k] = r; else if (b && b.val != null) rg[k] = { val: b.val, vat: b.vat }; });
  return Object.assign({}, p, { split: true, regions: rg });
}
function regFee(p, reg) { const base = (p.fees || {})[reg ? ((PRC_REGIONS.find((x) => x[0] === reg) || [])[2] || 'vmb_sea') : 'vmb_sea']; const o = p.split && reg && (p.regions || {})[reg]; return o && o.val != null ? Object.assign({}, base || { unit: 'vnd', basis: 'ticket' }, { val: o.val, vat: o.vat != null ? o.vat : (base || {}).vat, region: reg }) : base; }
/* khi dựng: vé quốc tế thuộc vùng có mức riêng mà phí trên Beautiful khác mức đó thì sửa Tổng phí dịch vụ, phí chưa VAT, VAT phí, Tổng thành tiền; giữ dấu vết ở __feeFix */
function feeFix(rows, pricing) {
  const p = prcNorm(pricing); if (!p || !p.split || !(rows || []).length) return rows;
  return rows.map((o) => {
    if (!o || !isIntl(o['Nội địa/Quốc tế'])) return o; const reg = flightRegion(o); if (!reg || !(p.regions[reg] && p.regions[reg].val != null)) return o;
    const f = regFee(p, reg); if (!f || f.unit === 'pct' || f.basis === 'booking') return o;
    const legs = /kh[ứu]\s*h[ồo]i|round\s*trip/i.test(String(o['Tên dịch vụ (Hành trình)'] || '')) || String(o['Ngày checkout/Ngày về'] || '').trim() ? 2 : 1;
    const q = Math.max(1, C.num(o['Số lượng']) || 1); if (o['Tổng phí dịch vụ'] == null || o['Tổng phí dịch vụ'] === '') return o; const raw = C.num(o['Tổng phí dịch vụ']);
    const tot = C.num(o['Tổng thành tiền']); if (!raw && !tot) return o; const sign = tot < 0 || raw < 0 ? -1 : 1;
    const want = sign * f.val * legs * q; if (Math.abs(want - raw) < 1) return o;
    const vt = (+f.vat || 0) / 100; const ex = Math.round(want / (1 + vt));
    return Object.assign({}, o, { 'Tổng phí dịch vụ': want, 'Phí dịch vụ chưa VAT': ex, 'VAT phí dịch vụ': want - ex, 'Tổng thành tiền': tot + (want - raw),
      __feeFix: { from: raw, to: want, region: reg, rule: regName(reg) + ' ' + vnd(f.val) + ' đ/vé/chiều' + (legs > 1 ? ' × 2 chiều' : '') + (q > 1 ? ' × ' + q : '') } });
  });
}
const PRC_SVC = [['ks', 'Khách sạn'], ['vmb', 'Vé máy bay'], ['xe', 'Xe']];
const prcSvcName = (s) => (PRC_SVC.find((x) => x[0] === s) || [, s])[1];
const prcFeeName = (fk) => { const f = PRC_FEES.find((x) => x[0] === fk); return f ? f[2] + ' ' + f[3].toLowerCase() : fk; };
const prcPer = (fk, basis) => (fk.indexOf('vmb') === 0 ? (basis === 'booking' ? 'đ/booking' : 'đ/vé/chiều') : fk === 'xe' ? 'đ/chuyến' : 'đ/phòng');
const prcVal = (fk, f) => (!f || f.val == null ? '—' : f.unit === 'pct' ? String(f.val).replace('.', ',') + '%' : vnd(+f.val) + ' ' + prcPer(fk, f.basis));
const prcNet = (fk, f) => { if (!f || f.val == null) return ''; const v = +f.vat || 0; const n = f.unit === 'pct' ? Math.round(f.val / (1 + v / 100) * 100) / 100 : Math.round(f.val / (1 + v / 100)); return f.unit === 'pct' ? String(n).replace('.', ',') + '%' : vnd(n) + prcPer(fk, f.basis).replace('đ', 'đ'); };
/* bản cũ (v1: vmb_qt, rebate.ks/vmb) đổi sang cấu trúc mới */
/* bậc chiết khấu luôn bắt đầu từ mốc 0 (như Beautiful): hợp đồng chỉ ghi từ 20 triệu thì thêm bậc 0 đ → mức dưới bậc đầu = 0% */
const tiersZero = (ts) => { const a = (ts || []).slice().sort((x, y) => (+x.from || 0) - (+y.from || 0)); return a.length && (+a[0].from || 0) > 0 ? [{ from: 0, rate: 0 }].concat(a) : a; };
const grpZero = (q) => (q && (q.groups || []).some((g) => !g.none && (g.tiers || []).length && Math.min(...g.tiers.map((t) => +t.from || 0)) > 0) ? Object.assign({}, q, { groups: q.groups.map((g) => (g.none || !(g.tiers || []).length ? g : Object.assign({}, g, { tiers: tiersZero(g.tiers) }))) }) : q);
function prcNorm(p) {
  if (!p) return null; if (p.v === 2) { let q = p; if ((q.fees || {}).vmb_nea) { const f = Object.assign({}, q.fees); const n = f.vmb_nea; delete f.vmb_nea; q = Object.assign({}, q, { fees: f, regions: Object.assign({ nea: { val: n.val, vat: n.vat } }, q.regions || {}) }); } return grpZero(regFill(q)); }
  const o = { v: 2, fees: {}, groups: [], note: p.note || '', at: p.at, by: p.by };
  Object.entries(p.fees || {}).forEach(([k, f]) => { if (!f || f.off) return; const g = { unit: f.unit === 'pct' ? 'pct' : 'vnd', val: f.val, vat: f.vat, basis: f.unit === 'booking' ? 'booking' : 'ticket' }; if (k === 'vmb_qt') { o.fees.vmb_sea = g; o.fees.vmb_euro = Object.assign({}, g); } else o.fees[k] = g; });
  const r = p.rebate || {}; const mk = (svcs, ts) => ({ svcs, none: !ts.length, vatNd: r.vat, vatQt: null, tiers: ts.filter((t) => t.unit === 'pct' || !t.unit).map((t) => ({ from: t.from || 0, rate: t.val })) });
  if (r.pool === 'combined') o.groups.push(mk(['ks', 'vmb'], r.ks || r.vmb || [])); else { if ((r.ks || []).length) o.groups.push(mk(['ks'], r.ks)); if ((r.vmb || []).length) o.groups.push(mk(['vmb'], r.vmb)); }
  return grpZero(o);
}
const prcOf = (ct) => prcNorm(ct && ct.pricing);
/* bản nháp: cấu trúc (nhóm, số bậc) giữ ở S.draft['prc-<id>']; giá trị từng ô theo id ô */
function prcWork(ct) {
  const k = 'prc-' + ct.id; if (S.draft[k]) return S.draft[k];
  const p = JSON.parse(JSON.stringify(prcOf(ct) || { fees: {}, groups: [] }));
  const s = (v) => (v == null ? '' : String(v).replace('.', ','));
  const m = (v) => (v == null || v === '' ? '' : vnd(+v));
  const w = { fees: {}, groups: [], note: p.note || '' };
  PRC_FEES.forEach(([fk, svc]) => { const f = (p.fees || {})[fk] || {}; w.fees[fk] = { unit: f.unit || (svc === 'ks' ? 'pct' : 'vnd'), val: f.unit === 'vnd' ? m(f.val) : s(f.val), vat: f.vat != null ? s(f.vat) : (fk.indexOf('_nd') > 0 || fk === 'xe' ? '8' : '0'), basis: f.basis || 'ticket' }; });
  w.split = !!p.split; w.euroKeep = !!p.euroKeep; w.regions = {}; PRC_REGIONS.forEach(([k]) => { const r = (p.regions || {})[k]; w.regions[k] = { val: r && r.val != null ? (((p.fees || {})[PRC_REGIONS.find((x) => x[0] === k)[2]] || {}).unit === 'pct' ? s(r.val) : m(r.val)) : '', vat: r && r.vat != null ? s(r.vat) : '' }; });
  w.groups = (p.groups || []).map((g) => ({ svcs: (g.svcs || []).slice(), none: !!g.none, vatNd: s(g.vatNd), vatQt: s(g.vatQt), tiers: (g.tiers || []).map((t) => ({ from: m(t.from), rate: s(t.rate) })) }));
  return w;
}
function prcSync(ct) {
  const w = prcWork(ct); const id = ct.id; const g = (k, def) => (S.draft[k] != null ? S.draft[k] : def);
  PRC_FEES.forEach(([fk]) => { const f = w.fees[fk]; const b = id + '-' + fk; f.unit = g('prf-u-' + b, f.unit); f.val = g('prf-v-' + b, f.val); f.vat = g('prf-t-' + b, f.vat); f.basis = g('prf-b-' + b, f.basis); });
  w.groups.forEach((gr, gi) => { const b = 'prg-' + id + '-' + gi; gr.vatNd = g(b + '-vn', gr.vatNd); gr.vatQt = g(b + '-vq', gr.vatQt); gr.tiers.forEach((t, i) => { t.from = g(b + '-' + i + '-f', t.from); t.rate = g(b + '-' + i + '-r', t.rate); }); });
  if (S.draft['prc-reg-' + id] != null) w.split = !!S.draft['prc-reg-' + id]; if (S.draft['prc-ek-' + id] != null) w.euroKeep = !!S.draft['prc-ek-' + id];
  PRC_REGIONS.forEach(([k]) => { const r = w.regions[k] = w.regions[k] || { val: '', vat: '' }; r.val = g('prr-v-' + id + '-' + k, r.val); r.vat = g('prr-t-' + id + '-' + k, r.vat); });
  w.note = g('prc-note-' + id, w.note);
  /* ô theo chỉ số: xoá để lần vẽ sau đọc từ bản nháp (sau khi thêm/bớt nhóm, bậc) */
  Object.keys(S.draft).forEach((k) => { if (k.indexOf('prg-' + id + '-') === 0) delete S.draft[k]; });
  S.draft['prc-' + id] = w; return w;
}
function prcClear(id) { Object.keys(S.draft).forEach((k) => { if (k === 'prc-' + id || k === 'prc-ed-' + id || k === 'prc-note-' + id || ((k.indexOf('prf-') === 0 || k.indexOf('prg-') === 0 || k.indexOf('prr-') === 0) && k.indexOf('-' + id + '-') > 0) || k === 'prc-reg-' + id || k === 'prc-ek-' + id) delete S.draft[k]; }); }
const pnumIn = (v) => { if (v === '' || v == null) return null; const s = String(v).trim().replace(/\s|đ|%/g, ''); if (s === '') return null; if (/^-?\d{1,3}(\.\d{3})+$/.test(s)) return +s.replace(/\./g, ''); const n = +s.replace(/\.(?=\d{3}(\D|$))/g, '').replace(',', '.'); return isFinite(n) ? n : null; };
function prcClean(w) {
  const out = { v: 2, fees: {}, groups: [], note: String(w.note || '').trim() };
  PRC_FEES.forEach(([fk]) => { const f = w.fees[fk]; const val = pnumIn(f.val); if (val == null) return; out.fees[fk] = { unit: f.unit === 'pct' ? 'pct' : 'vnd', val, vat: pnumIn(f.vat) || 0 }; if (fk.indexOf('vmb') === 0 && f.unit !== 'pct') out.fees[fk].basis = f.basis === 'booking' ? 'booking' : 'ticket'; });
  if (w.euroKeep && !w.split) out.euroKeep = true;
  if (w.split) { const rg = {}; PRC_REGIONS.forEach(([k]) => { const r = (w.regions || {})[k] || {}; const v = pnumIn(r.val); if (v != null) rg[k] = { val: v, vat: pnumIn(r.vat) }; }); out.split = true; out.regions = rg;
    /* dòng chung lên Beautiful: "Đông Nam Á, Đông Bắc Á" = mức Đông Nam Á, "Âu, Úc, Mỹ, Canada" = mức Châu Âu */
    [['vmb_sea', 'sea'], ['vmb_euro', 'eu']].forEach(([fk, k]) => { const r = rg[k]; if (!r) { delete out.fees[fk]; return; } const t = w.fees[fk] || {}; out.fees[fk] = { unit: t.unit === 'pct' ? 'pct' : 'vnd', val: r.val, vat: r.vat != null ? r.vat : (pnumIn(t.vat) || 0) }; if (t.unit !== 'pct') out.fees[fk].basis = t.basis === 'booking' ? 'booking' : 'ticket'; }); }
  w.groups.forEach((g) => { if (!g.svcs.length) return; const tiers = g.none ? [] : g.tiers.map((t) => ({ from: pnumIn(t.from) || 0, rate: pnumIn(t.rate) })).filter((t) => t.rate != null).sort((a, b) => a.from - b.from).filter((t, i, a) => !i || t.from !== a[i - 1].from); const tiersZ = g.none ? tiers : tiersZero(tiers);
    out.groups.push({ svcs: g.svcs.slice(), none: g.none || !tiers.length, vatNd: pnumIn(g.vatNd), vatQt: pnumIn(g.vatQt), tiers: tiersZ }); });
  return out;
}
const prcGroupTxt = (g) => g.svcs.map(prcSvcName).join(' + ') + ': ' + (g.none || !g.tiers.length ? 'không chiết khấu' : g.tiers.map((t) => 'từ ' + vnd(t.from) + ' đ → ' + String(t.rate).replace('.', ',') + '%').join('; ')) + (g.vatNd != null || g.vatQt != null ? ' (VAT chiết khấu nội địa ' + (g.vatNd != null ? g.vatNd : '—') + '%, quốc tế ' + (g.vatQt != null ? g.vatQt : '—') + '%)' : '');
function pricingTxt(ct) {
  const p = prcOf(ct); if (!p) return '';
  const fees = PRC_FEES.map(([fk]) => { const f = (p.fees || {})[fk]; return f ? prcFeeName(fk) + ' ' + prcVal(fk, f) + ' (đã gồm VAT ' + (f.vat || 0) + '%)' : ''; }).filter(Boolean);
  if (p.euroKeep && !p.split) fees.push('Phí dịch vụ ĐÃ GỒM trong thành tiền: bảng kê tách phí theo mức hợp đồng từ Tổng thành tiền; chặng Âu, Úc, Mỹ, Canada cộng thêm phần phí thiếu (mức hợp đồng − mức quốc tế chung) vào Tổng thành tiền');
  if (p.split) { for (let i = fees.length - 1; i >= 0; i--) if (/^Vé máy bay (đông nam|âu)/i.test(fees[i])) fees.splice(i, 1); fees.push('Vé quốc tế TÁCH RIÊNG TỪNG VÙNG (Beautiful chỉ có dòng chung, máy sửa khi dựng): ' + PRC_REGIONS.map(([k]) => (p.regions || {})[k] ? regName(k) + ' ' + vnd(p.regions[k].val) : '').filter(Boolean).join(', ')); }
  return 'Phí dịch vụ (đã gồm VAT; dịch vụ không nêu = chưa cấu hình): ' + (fees.join(' | ') || 'chưa đặt') + '. Chiết khấu theo tổng chi tiêu trong một kỳ bảng kê của từng nhóm: ' + ((p.groups || []).map(prcGroupTxt).join(' | ') || 'chưa đặt') + '. Vé quốc tế hiện tính theo mức Đông Nam Á, Đông Bắc Á như back-office' + (p.note ? '. Ghi chú: ' + p.note : '');
}
const cfgFromPricing = (ct, k) => { const p = prcOf(ct); if (!p) return ''; const m = /^(ks_nd|ks_qt|vmb_nd|vmb_qt)_(phi|ck|vatphi)$/.exec(k); if (!m) return ''; const fk = m[1] === 'vmb_qt' ? 'vmb_sea' : m[1]; const svc = m[1].split('_')[0]; const f = (p.fees || {})[fk];
  if (m[2] === 'phi') return f ? prcVal(fk, f) + ' (gồm VAT)' + (m[1] === 'vmb_qt' && p.fees.vmb_euro && prcVal('vmb_euro', p.fees.vmb_euro) !== prcVal(fk, f) ? '; Âu, Úc, Mỹ, Canada ' + prcVal('vmb_euro', p.fees.vmb_euro) : '') : '';
  if (m[2] === 'vatphi') return f ? (f.vat || 0) + '%' : '';
  const g = (p.groups || []).find((x) => x.svcs.includes(svc)); return g ? (g.none || !g.tiers.length ? 'Không' : (g.svcs.length > 1 ? 'Nhóm ' + g.svcs.map(prcSvcName).join(' + ') + ': ' : '') + g.tiers.map((t) => (t.from ? '≥' + vnd(t.from) + ': ' : '') + String(t.rate).replace('.', ',') + '%').join('; ')) : ''; };
/* tính phí và chiết khấu của một kỳ theo biểu */
function pricingCalc(p, L, ex) {
  p = prcNorm(p); if (!p || !L) return null; ex = ex || {};
  const F = C.FI, H = C.HI; const intl = (v) => /qu[ốo]c\s*t[ếe]|international|intl|^qt$/i.test(String(v || ''));
  const agg = {}; PRC_FEES.forEach(([fk]) => { agg[fk] = { amt: 0, units: 0, bk: new Set(), n: 0, raw: 0, hasRaw: 0, rows: [] }; });
  /* giá trị dịch vụ lấy trước phí (raw: Thành tiền; Tổng thành tiền đã gồm phí dịch vụ). Phí thực trên raw: Tổng phí dịch vụ. Vé nội địa/quốc tế "theo từng vé" tính mỗi chiều bay một lần (vé khứ hồi = 2 chiều), giống back-office */
  const rawNum = (o, k) => (o && o[k] != null && o[k] !== '' ? C.num(o[k]) : null);
  const base = (o, r, ti) => { const t = rawNum(o, 'Thành tiền'); if (t != null) return t; const tot = C.num(r[ti]); const f = rawNum(o, 'Tổng phí dịch vụ'); return f != null ? tot - f : tot; };
  const legs = (o, r) => (/kh[ứu]\s*h[ồo]i|round\s*trip/i.test(String(r[F['Tên dịch vụ (Hành trình)']] || '')) || String(r[F['Ngày checkout/Ngày về']] || '').trim() ? 2 : 1);
  L.flights.forEach((r, i) => { if (ex['f' + i]) return; const o = (L.fullF || [])[i]; const a = agg[intl(r[F['Nội địa/Quốc tế']]) ? 'vmb_sea' : 'vmb_nd']; const b0 = base(o, r, F['Tổng thành tiền']); const q0 = Math.max(1, C.num(r[F['Số lượng']]) || 1); a.amt += b0; a.units += q0 * legs(o, r); a.rows.push({ id: 'f' + i, b: b0, x: rawNum(o, 'Thành tiền chưa VAT'), q: q0, lg: legs(o, r), rg: isIntl(r[F['Nội địa/Quốc tế']]) ? flightRegion(o || { 'Tên dịch vụ (Hành trình)': r[F['Tên dịch vụ (Hành trình)']] }) : null }); a.bk.add(String(r[F['Mã giao dịch (Chiều đi)']] || r[F['Trip ID']] || r[F['Số vé']] || 'f' + i)); a.n++; const rf = rawNum(o, 'Tổng phí dịch vụ'); if (rf != null) { a.raw += rf; a.hasRaw = 1; } });
  L.hotels.forEach((r, i) => { if (ex['h' + i]) return; const o = (L.fullH || [])[i]; const a = agg[intl(r[H['Nội địa/Quốc tế']]) ? 'ks_qt' : 'ks_nd']; const b0 = base(o, r, H['Tổng thành tiền']); const q0 = Math.max(1, C.num(r[H['Số lượng phòng']]) || 1); a.amt += b0; a.units += q0; a.rows.push({ id: 'h' + i, b: b0, x: rawNum(o, 'Thành tiền chưa VAT'), q: q0, lg: 1 }); a.bk.add(String(r[H['Mã giao dịch']] || 'h' + i)); a.n++; const rf = rawNum(o, 'Tổng phí dịch vụ'); if (rf != null) { a.raw += rf; a.hasRaw = 1; } });
  const rowFee = {};
  const fees = PRC_FEES.filter(([fk]) => fk !== 'vmb_euro' && fk !== 'xe').map(([fk, svc, sl, scope]) => { const f = (p.fees || {})[fk]; const a = agg[fk];
    /* tính từng dòng rồi cộng, làm tròn từng dòng đúng như công thức trên bảng kê:
       %: phí chưa VAT = ROUND(thành tiền chưa VAT × %), VAT phí = ROUND(phí × VAT%), phí = hai số cộng lại;
       số tiền: phí dòng = mức × số lượng × số chiều, phí chưa VAT = ROUND(mức × số chiều / (1 + VAT%)) × số lượng; theo booking: một lần mỗi booking. */
    const vt = f ? (+f.vat || 0) / 100 : 0; let fee = 0, feeX = 0;
    if (f && a.n) {
      if (f.unit === 'pct') a.rows.forEach((x) => { const m = Math.round(x.x != null ? x.x : x.b / (1 + vt)); const pp = Math.round(m * f.val / 100); feeX += pp; fee += pp + Math.round(pp * vt); rowFee[x.id] = { fee: pp + Math.round(pp * vt), rule: prcVal(fk, f) + ' × ' + vnd(m) + ' (chưa VAT), cộng VAT ' + (f.vat || 0) + '%' }; });
      else if (f.basis === 'booking' && fk.indexOf('vmb') === 0) { fee = a.bk.size * f.val; feeX = a.bk.size * Math.round(f.val / (1 + vt)); }
      else a.rows.forEach((x) => { const fr = fk === 'vmb_sea' && x.rg ? (regFee(p, x.rg) || f) : f; const vr = (+fr.vat || 0) / 100; fee += fr.val * x.lg * x.q; feeX += Math.round(fr.val * x.lg / (1 + vr)) * x.q; rowFee[x.id] = { fee: fr.val * x.lg * x.q, rule: (fr.region ? regName(fr.region) + ' ' : '') + prcVal(fk, fr) + (x.lg > 1 ? ' × ' + x.lg + ' chiều' : '') + (x.q > 1 ? ' × ' + x.q : '') }; });
    }
    return { key: fk, label: sl + ' · ' + (fk === 'vmb_sea' ? 'quốc tế' : scope.toLowerCase()), n: a.n, amt: a.amt, rule: f ? prcVal(fk, f) : 'Chưa cấu hình', set: !!f, fee, raw: a.hasRaw ? Math.round(a.raw) : null, vat: f ? f.vat || 0 : 0, feeEx: f ? feeX : 0 }; });
  const spend = { ks: agg.ks_nd.amt + agg.ks_qt.amt, vmb: agg.vmb_nd.amt + agg.vmb_sea.amt, xe: 0 };
  const groups = (p.groups || []).map((g) => { const s = g.svcs.reduce((a, x) => a + (spend[x] || 0), 0); const ts = (g.tiers || []).slice().sort((a, b) => a.from - b.from); let t = null; if (!g.none) ts.forEach((x) => { if (s >= (x.from || 0)) t = x; });
    return { label: g.svcs.map(prcSvcName).join(' + '), spend: s, none: g.none || !ts.length, tier: t, tierIdx: t ? ts.indexOf(t) + 1 : 0, nTier: ts.length, next: g.none ? null : ts.find((x) => (x.from || 0) > s), rebate: t ? Math.round(s * t.rate / 100) : 0, vatNd: g.vatNd, vatQt: g.vatQt }; });
  const inGroup = new Set((p.groups || []).flatMap((g) => g.svcs)); const ungrouped = ['ks', 'vmb'].filter((x) => spend[x] && !inGroup.has(x));
  const hasRaw = fees.some((f) => f.raw != null);
  return { rowFee, fees, groups, ungrouped, hasRaw, rawTotal: fees.reduce((a, f) => a + (f.raw || 0), 0), feeTotal: fees.reduce((a, f) => a + f.fee, 0), rebTotal: groups.reduce((a, g) => a + g.rebate, 0), intlFlights: agg.vmb_sea.n };
}
const prcCalcTxt = (R) => !R ? '' : 'Phí dịch vụ kỳ này theo biểu (gồm VAT): ' + vnd(R.feeTotal) + ' đ; chiết khấu: ' + (R.groups.map((g) => g.label + ' ' + (g.none ? 'không chiết khấu' : g.tier ? 'bậc ' + g.tierIdx + ' (' + g.tier.rate + '%) = ' + vnd(g.rebate) + ' đ' : 'chưa đạt bậc 1')).join(', ') || 'chưa đặt');
/* xem: chế độ tách riêng từng vùng thay cho 2 dòng chung vé quốc tế */
const REG_BEAU = { sea: 'Đông Nam Á, Đông Bắc Á', eu: 'Âu, Úc, Mỹ, Canada' };
function prcRegView(p) {
  if (!p || !p.split) return '';
  return '<span class="eyebrow">Vé quốc tế · tách riêng từng vùng</span><div class="tw"><table><thead><tr><th>Vùng</th><th>Phí (đã gồm VAT)</th><th>VAT phí</th><th>Lên Beautiful</th></tr></thead><tbody>'
    + PRC_REGIONS.map(([k, nm, bk]) => { const r = (p.regions || {})[k]; const b = (p.fees || {})[bk] || { unit: 'vnd', basis: 'ticket' }; return '<tr><td>' + esc(nm) + '</td><td>' + (r ? '<b>' + esc(prcVal(bk, Object.assign({}, b, { val: r.val }))) + '</b>' : tag('Chưa đặt', 'warn')) + '</td><td>' + (r ? esc((r.vat != null ? r.vat : (b.vat || 0)) + '%') : '—') + '</td><td class="small muted">' + (REG_BEAU[k] ? 'dòng "' + REG_BEAU[k] + '"' : '—') + '</td></tr>'; }).join('')
    + '</tbody></table></div><div class="alert small">Khách này tính phí vé quốc tế theo từng vùng (thay cho 2 dòng chung). Beautiful chỉ có dòng chung nên giữ như cột "Lên Beautiful"; khi dựng bảng kê, máy nhận vùng từ mã sân bay và tự sửa phí dịch vụ của vé có mức khác Beautiful; dòng đã sửa hiện ở mục máy kiểm và tô màu trong file nội bộ.</div>';
}
/* sửa: chọn một trong hai chế độ. Mức chung = 3 dòng như Beautiful; Tách riêng từng vùng = điền đủ mọi vùng, 2 dòng chung quốc tế ẩn đi */
function prcRegEdit(ct, w) {
  const id = ct.id;
  if (!w.split) return '<div class="row small" style="gap:8px;padding:8px 10px;border-radius:8px;background:var(--color-surface-secondary)"><span style="flex:1"><b>Vé quốc tế: mức chung</b> (3 dòng như Beautiful). Hợp đồng ghi mức khác nhau cho từng vùng (ví dụ Đông Bắc Á khác Đông Nam Á)?</span><button class="btn sm" data-a="prc-reg" data-id="' + id + '">Tách riêng từng vùng</button></div>'
    + '<label class="chk small" style="margin-top:6px"><input type="checkbox" id="prc-ek-' + id + '" data-dk="prc-ek-' + id + '"' + ((S.draft['prc-ek-' + id] != null ? S.draft['prc-ek-' + id] : w.euroKeep) ? ' checked' : '') + '> <span>Phí dịch vụ <b>đã gồm trong thành tiền</b>, riêng dòng <b>Âu, Úc, Mỹ, Canada</b> Beautiful chưa cộng đủ (ví dụ TPBank). Không bắt buộc: bảng kê TPB tính phí theo skill của khách dù ô này tick hay không.</span></label>';
  return '<div class="card flat" style="padding:10px 12px;gap:8px"><div class="row"><b class="small">Vé quốc tế · tách riêng từng vùng</b><span class="sp small muted">Điền đủ mọi vùng (thay cho 2 dòng chung)</span><button class="btn ghost sm" data-a="prc-reg-off" data-id="' + id + '">Dùng mức chung (như Beautiful)</button></div>'
    + '<div class="tw"><table><thead><tr><th>Vùng</th><th>Phí (đã gồm VAT)</th><th>VAT phí</th><th>Lên Beautiful</th></tr></thead><tbody>'
    + PRC_REGIONS.map(([k, nm, bk]) => { const r = (w.regions || {})[k] || {}; const b = w.fees[bk] || {}; const v = dv('prr-v-' + id + '-' + k, r.val); return '<tr><td>' + esc(nm) + '</td><td><input type="text" inputmode="decimal" id="prr-v-' + id + '-' + k + '" value="' + esc(v) + '" placeholder="bắt buộc" style="width:140px;text-align:right' + (String(v || '').trim() ? '' : ';border-color:var(--color-action-warning-primary-active,#b7791f)') + '"> ' + (b.unit === 'pct' ? '%' : 'đ/vé/chiều') + '</td><td style="white-space:nowrap"><input type="text" inputmode="decimal" id="prr-t-' + id + '-' + k + '" value="' + esc(dv('prr-t-' + id + '-' + k, r.vat)) + '" placeholder="' + esc(b.vat || '0') + '" style="width:60px;text-align:right"> %</td><td class="small muted">' + (REG_BEAU[k] ? 'dòng "' + REG_BEAU[k] + '"' : '—') + '</td></tr>'; }).join('')
    + '</tbody></table></div><span class="small muted">Beautiful giữ dòng chung (lấy mức Đông Nam Á và Châu Âu). Khi dựng bảng kê, máy sửa phí dịch vụ của vé có mức vùng khác Beautiful (nhận vùng theo mã sân bay).</span></div>';
}
function pricingPanel(ct, wf, can) {
  const p = prcOf(ct); const id = ct.id; const editing = can && (S.draft['prc-ed-' + id] || !p);
  const head = '<div class="row"><h2>Phí dịch vụ & chiết khấu của khách</h2><span class="sp small muted">' + (p ? 'Cập nhật ' + tshow(p.at) + (p.by ? ' · ' + esc(pname(p.by)) : '') : 'Chưa đặt') + '</span>'
    + (can && !editing ? '<button class="btn sm" data-a="prc-edit" data-id="' + id + '">Sửa</button>' : '') + (can ? '<button class="btn ai sm" data-a="prc-ai" data-id="' + id + '"' + (S.busy['prc' + id] ? ' disabled' : '') + '>' + ic('spark', 's') + (S.busy['prc' + id] ? esc(S.busy['prc' + id]) : (p ? 'Agent đọc lại hợp đồng, điền mục thiếu' : 'Agent đọc hợp đồng và điền')) + '</button>' : '') + '</div>'
    + (() => { const F = ((ct.review || {}).flags || []).find((f) => f.id === '__prc'); const hd = acts(wf, ctRole(wf)) && ct.status === 'submitted'; return F || hd ? '<div class="row small" style="gap:10px;align-items:flex-start;padding:8px 10px;border-radius:8px;background:' + (F && F.level === 'block' && !(ct.pdec || {}).__prc ? 'var(--color-surface-warning)' : 'var(--color-background-secondary)') + '"><b style="white-space:nowrap">Agent kiểm biểu phí:</b><span style="flex:1">' + (F ? pflag(F) : '<span class="muted">Chưa kiểm</span>') + '</span>' + (hd ? pdecCell(id, '__prc', (ct.pdec || {}).__prc, { v: 'x' }, F) : '') + '</div>' : ''; })()
    + (p && p.ai && ['draft', 'returned'].includes(ct.status) ? '<div class="small">' + tag('Agent điền', 'ai') + ' khi đọc hợp đồng. Đối chiếu với bản gốc, sửa nếu cần rồi nộp cùng tham số.</div>' : '')
    + '<p class="small muted">Riêng khách này, cùng cách cấu hình với Điều khoản doanh nghiệp trên back-office. Agent dựng bảng kê, agent rà soát và bảng tính phí ở tab Kiểm tra đọc phần này. Bảng kê gửi sau khi lưu tính theo bản mới; bảng kê đã gửi giữ bản lúc gửi.</p>';
  if (!editing) {
    if (!p) return '<section class="card" id="prc-' + id + '">' + head + '<span class="small muted">Chờ người phụ trách đặt.</span></section>';
    const SPL = !!p.split; const shown = PRC_FEES.filter(([fk]) => !(SPL && (fk === 'vmb_sea' || fk === 'vmb_euro')));
    const miss = shown.filter(([fk]) => fk !== 'xe' && !(p.fees || {})[fk]).map(([fk]) => prcFeeName(fk));
    let lastS = '';
    const feeRows = shown.map(([fk, svc, sl, scope]) => { const f = (p.fees || {})[fk]; const first = sl !== lastS; lastS = sl; return '<tr' + (first ? ' style="border-top:1px solid var(--color-border-secondary)"' : '') + '><td><b>' + (first ? esc(sl) : '') + '</b></td><td>' + esc(scope) + '</td><td>' + (f ? '<b>' + esc(prcVal(fk, f)) + '</b>' : tag('Chưa cấu hình', fk === 'xe' ? '' : 'warn')) + '</td><td>' + (f ? esc((f.vat || 0) + '%') : '—') + '</td><td class="muted">' + (f ? esc(prcNet(fk, f)) : '') + '</td></tr>'; }).join('');
    const grp = (p.groups || []).map((g, gi) => { const ts = g.tiers || []; return '<div class="card flat" style="padding:12px 14px"><div class="row"><b>Nhóm ' + (gi + 1) + ' · ' + esc(g.svcs.map(prcSvcName).join(' + ')) + '</b>' + tag(g.none || !ts.length ? 'Không chiết khấu' : ts.length + ' bậc', g.none || !ts.length ? '' : 'info') + '<span class="sp small muted">VAT chiết khấu nội địa ' + (g.vatNd != null ? g.vatNd + '%' : '—') + ' · quốc tế ' + (g.vatQt != null ? g.vatQt + '%' : '—') + '</span></div>'
      + (ts.length && !g.none ? '<div class="tw"><table><thead><tr><th>Bậc</th><th>Chi tiêu trong kỳ từ</th><th>Đến</th><th>Tỷ lệ chiết khấu</th></tr></thead><tbody>' + ts.map((t, i) => '<tr><td>' + (i + 1) + '</td><td>' + vnd(t.from) + ' đ</td><td class="muted">' + (ts[i + 1] ? vnd(ts[i + 1].from - 1) + ' đ' : 'trở lên') + '</td><td><b>' + String(t.rate).replace('.', ',') + '%</b></td></tr>').join('') + '</tbody></table></div>' : '') + '</div>'; }).join('');
    const noGrp = PRC_SVC.filter(([s]) => s !== 'xe' && !(p.groups || []).some((g) => g.svcs.includes(s))).map((x) => x[1]);
    return '<section class="card" id="prc-' + id + '">' + head + (miss.length ? '<div class="alert warn small">Còn chưa cấu hình phí: ' + esc(miss.join(', ')) + '.' + (can ? ' Bấm "Agent đọc lại hợp đồng" hoặc Sửa để điền. Không thu phí thì ghi 0.' : '') + '</div>' : '')
      + '<span class="eyebrow">Phí dịch vụ (đã gồm VAT)</span><div class="tw"><table><thead><tr><th>Dịch vụ</th><th>Áp dụng cho</th><th>Phí</th><th>VAT phí</th><th>Chưa VAT</th></tr></thead><tbody>' + feeRows + '</tbody></table></div>' + prcRegView(p) + (p.euroKeep && !p.split ? '<div class="alert small">Phí dịch vụ đã gồm trong thành tiền: bảng kê tách phí theo mức hợp đồng từ Tổng thành tiền (tổng giữ như raw); chặng <b>Âu, Úc, Mỹ, Canada</b> Beautiful mới tính mức quốc tế chung nên bảng kê <b>cộng thêm phần phí thiếu</b> vào Tổng thành tiền và giải thích từng vé ở thẻ Đối chiếu và thẻ Phí dịch vụ & chiết khấu.</div>' : '')
      + '<span class="eyebrow">Chiết khấu theo mức chi tiêu</span><span class="small muted">Mốc chi tiêu là tổng chi tiêu trong một kỳ bảng kê của các dịch vụ trong nhóm. Huỷ, đổi, hoàn là dòng âm, trừ vào kỳ phát sinh.</span>' + (grp || '<span class="small muted">Chưa có nhóm chiết khấu.</span>')
      + (noGrp.length && (p.groups || []).length ? '<div class="small muted">' + esc(noGrp.join(', ')) + ' không ở nhóm nào: không chiết khấu.</div>' : '') + (p.note ? '<div class="small muted">Ghi chú: ' + esc(p.note) + '</div>' : '') + '</section>';
  }
  const w = prcWork(ct); S.draft['prc-' + id] = w;
  const seg = (key, cur, opts) => '<span style="display:inline-flex;flex-direction:row;flex-wrap:nowrap;flex:none">' + opts.map(([v, l], i) => '<button type="button" class="btn sm' + (cur === v ? ' pri' : '') + '" style="' + (i ? 'border-top-left-radius:0;border-bottom-left-radius:0' : 'border-top-right-radius:0;border-bottom-right-radius:0') + '" data-a="prc-set" data-id="' + id + '" data-k="' + key + '" data-v="' + v + '" aria-pressed="' + (cur === v) + '">' + l + '</button>').join('') + '</span>';
  let lastS = '';
  const feeRows = PRC_FEES.filter(([fk]) => !(w.split && (fk === 'vmb_sea' || fk === 'vmb_euro'))).map(([fk, svc, sl, scope]) => { const f = w.fees[fk]; const b = id + '-' + fk; const u = dv('prf-u-' + b, f.unit); const bs = dv('prf-b-' + b, f.basis); const first = sl !== lastS; lastS = sl;
    const val = dv('prf-v-' + b, f.val); const vat = dv('prf-t-' + b, f.vat); const net = prcNet(fk, { unit: u, val: pnumIn(val), vat: pnumIn(vat), basis: bs });
    return '<tr' + (first ? ' style="border-top:1px solid var(--color-border-secondary)"' : '') + '><td><b>' + (first ? esc(sl) : '') + '</b></td><td>' + esc(scope) + '</td>'
      + '<td style="min-width:210px"><div style="display:flex;gap:6px;align-items:center;flex-wrap:nowrap"><input type="text" inputmode="decimal" id="prf-v-' + b + '" value="' + esc(val) + '" placeholder="trống = chưa đặt" style="width:110px;text-align:right">' + seg('prf-u-' + b, u, [['pct', '%'], ['vnd', 'đ']]) + '</div>'
      + (u === 'vnd' && svc === 'vmb' ? '<div class="small" style="margin-top:4px;display:flex;flex-direction:column;gap:2px"><label style="white-space:nowrap"><input type="radio" name="prfb-' + b + '" value="ticket" data-dk="prf-b-' + b + '"' + (bs !== 'booking' ? ' checked' : '') + '> Theo từng vé (mỗi chiều)</label><label style="white-space:nowrap"><input type="radio" name="prfb-' + b + '" value="booking" data-dk="prf-b-' + b + '"' + (bs === 'booking' ? ' checked' : '') + '> Cho cả booking</label></div>' : u === 'vnd' ? '<div class="small muted" style="margin-top:4px">' + (svc === 'xe' ? 'Cho chuyến đi' : 'Theo từng phòng') + '</div>' : '') + '</td>'
      + '<td style="white-space:nowrap"><input type="text" inputmode="decimal" id="prf-t-' + b + '" value="' + esc(vat) + '" style="width:64px;text-align:right"> %</td><td class="muted small">' + esc(net) + '</td></tr>'; }).join('');
  const owner = (s, gi) => w.groups.findIndex((g, j) => j !== gi && g.svcs.includes(s));
  const groups = w.groups.map((g, gi) => { const b = 'prg-' + id + '-' + gi;
    const chips = PRC_SVC.map(([s, l]) => { const o = owner(s, gi); const on = g.svcs.includes(s); return '<button type="button" class="btn sm' + (on ? ' pri' : '') + '"' + (o >= 0 ? ' disabled title="Đang ở nhóm ' + (o + 1) + '"' : '') + ' data-a="prc-gsvc" data-id="' + id + '" data-i="' + gi + '" data-k="' + s + '" aria-pressed="' + on + '">' + (on ? '☑ ' : '☐ ') + esc(l) + (o >= 0 ? ' (ở nhóm ' + (o + 1) + ')' : '') + '</button>'; }).join(' ');
    const tiers = g.none ? '<div class="row small" style="padding:8px 10px;border-radius:10px;background:var(--color-surface-secondary)">' + tag('Không chiết khấu', '') + '<span class="muted">Sẽ lưu rõ là 0% cho ' + esc(g.svcs.map(prcSvcName).join(' + ') || 'nhóm này') + '.</span></div>'
      : g.tiers.length ? '<div class="tw"><table><thead><tr><th>Bậc</th><th>Chi tiêu trong kỳ từ (đ)</th><th>Đến (tự tính)</th><th>Tỷ lệ chiết khấu</th><th></th></tr></thead><tbody>' + g.tiers.map((t, i) => { const nx = g.tiers[i + 1]; const nf = nx ? pnumIn(dv(b + '-' + (i + 1) + '-f', nx.from)) : null;
        return '<tr><td>' + (i + 1) + '</td><td><input type="text" inputmode="numeric" id="' + b + '-' + i + '-f" value="' + esc(dv(b + '-' + i + '-f', t.from)) + '" placeholder="0" style="width:150px;text-align:right"></td><td class="muted small">' + (nx ? (nf != null ? vnd(nf - 1) + ' đ' : '…') : 'trở lên') + '</td><td style="white-space:nowrap"><input type="text" inputmode="decimal" id="' + b + '-' + i + '-r" value="' + esc(dv(b + '-' + i + '-r', t.rate)) + '" placeholder="VD 1,5" style="width:80px;text-align:right"> %</td><td><button class="btn ghost sm" data-a="prc-tier-rm" data-id="' + id + '" data-i="' + gi + '" data-k="' + i + '">Xoá</button></td></tr>'; }).join('') + '</tbody></table></div>' : '<span class="small muted">Chưa có bậc nào.</span>';
    return '<div class="card flat" style="padding:12px 14px;display:flex;flex-direction:column;gap:10px"><div class="row"><b>Nhóm ' + (gi + 1) + '</b>' + tag(g.none ? 'Không chiết khấu' : g.tiers.length + ' bậc', g.none ? '' : 'info') + '<button class="btn ghost sm sp" data-a="prc-grm" data-id="' + id + '" data-i="' + gi + '">Xoá nhóm</button></div>'
      + '<div class="col" style="gap:6px"><span class="small"><b>Dịch vụ trong nhóm</b></span><div class="row" style="gap:6px;flex-wrap:wrap">' + chips + '</div>' + (g.svcs.length ? '<span class="small" style="color:var(--color-action-theme-primary-active)">Mốc chi tiêu = ' + (g.svcs.length > 1 ? 'tổng chi tiêu trong kỳ bảng kê của ' + esc(g.svcs.map(prcSvcName).join(' + ')) : 'chi tiêu trong kỳ bảng kê của riêng ' + esc(prcSvcName(g.svcs[0]).toLowerCase())) + '.</span>' : '<span class="small muted">Chọn ít nhất một dịch vụ; nhóm trống không được lưu.</span>') + '</div>'
      + '<div class="g2"><label class="f">VAT chiết khấu nội địa (%)<input type="text" inputmode="decimal" id="' + b + '-vn" value="' + esc(dv(b + '-vn', g.vatNd)) + '" placeholder="VD 8"></label><label class="f">VAT chiết khấu quốc tế (%)<input type="text" inputmode="decimal" id="' + b + '-vq" value="' + esc(dv(b + '-vq', g.vatQt)) + '" placeholder="VD 0"></label></div>'
      + tiers + '<div class="row" style="gap:8px"><button class="btn sm" data-a="prc-tier-add" data-id="' + id + '" data-i="' + gi + '">' + ic('plus', 's') + 'Thêm bậc</button><button class="btn ghost sm" data-a="prc-gnone" data-id="' + id + '" data-i="' + gi + '">' + (g.none ? 'Có chiết khấu' : 'Không chiết khấu') + '</button></div></div>'; }).join('');
  const free = PRC_SVC.filter(([s]) => !w.groups.some((g) => g.svcs.includes(s)));
  return '<section class="card" id="prc-' + id + '">' + head
    + '<span class="eyebrow">Phí dịch vụ</span><span class="small muted">Giá đã gồm VAT, không thu phí thì ghi 0. Chọn % hoặc đ; chọn đ thì chọn thêm cách tính. Để trống cả một dịch vụ = chưa cấu hình, bảng kê tính phí 0. Vé quốc tế mặc định theo 3 dòng như Beautiful; hợp đồng có mức riêng cho từng vùng (ví dụ Đông Bắc Á khác Đông Nam Á) thì bấm "Tách riêng từng vùng" bên dưới.</span>'
    + '<div class="tw"><table><thead><tr><th>Dịch vụ</th><th>Áp dụng cho</th><th>Phí (đã gồm VAT)</th><th>VAT phí</th><th>Chưa VAT</th></tr></thead><tbody>' + feeRows + '</tbody></table></div>' + prcRegEdit(ct, w)
    + '<span class="eyebrow">Chiết khấu theo mức chi tiêu</span><span class="small muted">Chọn một hoặc nhiều dịch vụ cho mỗi nhóm. Mốc chi tiêu là tổng chi tiêu trong một kỳ bảng kê của các dịch vụ trong nhóm. Mỗi kỳ áp bậc cao nhất đạt được. Huỷ, đổi, hoàn là dòng âm, trừ vào kỳ phát sinh.</span>'
    + groups + '<div><button class="btn sm" data-a="prc-gadd" data-id="' + id + '"' + (free.length ? '' : ' disabled title="Mọi dịch vụ đã có nhóm"') + '>' + ic('plus', 's') + 'Thêm nhóm</button></div>'
    + '<label class="f">Ghi chú cho agent và người duyệt<input type="text" id="prc-note-' + id + '" value="' + esc(dv('prc-note-' + id, w.note)) + '" placeholder="VD: theo phụ lục 2 ký 03/2026"></label>'
    + '<div class="row">' + (p ? '<button class="btn" data-a="prc-cancel" data-id="' + id + '">Huỷ sửa</button>' : '') + '<button class="btn pri sp" data-a="prc-save" data-id="' + id + '">Lưu</button></div></section>';
}
const stPricing = (s, ct) => prcNorm(s && s.pricingSnap !== undefined ? s.pricingSnap : ct && ct.pricing);
function prcCard(s, X) {
  const snap = s.pricingSnap !== undefined; const P = stPricing(s, X.ct); const R = pricingCalc(P, X.L, X.ex);
  if (!R) return '<section class="card"><div class="row"><h2>Phí dịch vụ & chiết khấu kỳ này</h2></div>' + hintOf('prc', s) + '<div class="small muted">Khách chưa có cấu hình phí dịch vụ và chiết khấu. Đặt ở trang hợp đồng <a href="#ct-' + esc(X.ct.id || '') + '">' + esc(ctName(X.ct) || 'của khách') + '</a>.</div></section>';
  const fr = R.fees.map((f) => '<tr><td>' + esc(f.label) + '</td><td class="num">' + f.n + '</td><td class="num">' + vnd(f.amt) + '</td><td>' + (f.set ? esc(f.rule) : tag('Chưa cấu hình', f.n ? 'warn' : '')) + '</td><td class="num"><b>' + vnd(f.fee) + '</b>' + (f.fee ? '<div class="small muted">chưa VAT ' + vnd(f.feeEx) + '</div>' : '') + '</td></tr>').join('');
  /* back-office tính phí trên từng dòng raw không làm tròn từng dòng; chỉ báo khi lệch quá phần làm tròn (mỗi dòng tối đa 1 đ), nghĩa là cấu hình trên app khác back-office */
  const bad = R.fees.filter((f) => f.set && f.raw != null && Math.abs(f.raw - f.fee) > f.n);
  const gr = R.groups.map((g) => '<tr><td>' + esc(g.label) + '</td><td class="num">' + vnd(g.spend) + '</td><td>' + (g.none ? '<span class="muted">Không chiết khấu</span>' : !g.spend ? '<span class="muted">Không phát sinh</span>' : g.tier ? 'Bậc ' + g.tierIdx + '/' + g.nTier + ': ' + String(g.tier.rate).replace('.', ',') + '%' : '<span class="muted">Chưa đạt bậc 1</span>') + (g.next && g.spend ? '<div class="small muted">Còn ' + vnd(g.next.from - g.spend) + ' đ tới bậc kế (' + String(g.next.rate).replace('.', ',') + '%)</div>' : '') + '</td><td class="num"><b>' + vnd(g.rebate) + '</b></td></tr>').join('');
  return '<section class="card"><div class="row"><h2>Phí dịch vụ & chiết khấu kỳ này</h2><span class="sp small muted">' + (snap ? 'Theo bản lúc gửi khách (' + tshow((P || {}).at) + ')' : 'Theo cấu hình hiện hành của khách, chốt khi gửi') + ' · <a href="#ct-' + esc(X.ct.id) + '">xem cấu hình</a></span></div>' + hintOf('prc', s)
    + '<div class="tw"><table><thead><tr><th>Phí dịch vụ</th><th>Dòng</th><th>Giá trị dịch vụ (đ)</th><th>Mức (gồm VAT)</th><th>Phí (đ)</th></tr></thead><tbody>' + fr + '<tr><td colspan="4"><b>Cộng phí dịch vụ</b></td><td class="num"><b>' + vnd(R.feeTotal) + '</b></td></tr></tbody></table></div>'
    + '<div class="tw"><table><thead><tr><th>Nhóm chiết khấu</th><th>Chi tiêu kỳ (đ)</th><th>Bậc áp dụng</th><th>Chiết khấu (đ)</th></tr></thead><tbody>' + (gr || '<tr><td colspan="4" class="muted">Chưa có nhóm chiết khấu.</td></tr>') + '<tr><td colspan="3"><b>Cộng chiết khấu</b></td><td class="num"><b>' + vnd(R.rebTotal) + '</b></td></tr></tbody></table></div>'
    + (bad.length ? '<div class="alert warn small"><b>Cấu hình phí khác back-office:</b> ' + bad.map((f) => esc(f.label) + ' (app ' + vnd(f.fee) + ' đ, back-office ' + vnd(f.raw) + ' đ)').join('; ') + '. Kiểm lại mức phí của khách ở trang hợp đồng hoặc Điều khoản DN trên back-office.</div>' : '')
    + (R.ungrouped.length ? '<div class="small muted">' + esc(R.ungrouped.map(prcSvcName).join(', ')) + ' không ở nhóm nào: không chiết khấu.</div>' : '') + rawDiffHtml(rawDiffs(s, X, P))
    + '<div class="small muted">Máy tính từ các dòng còn trong bảng kê (đã trừ dòng loại). Giá trị dịch vụ là tiền trước phí dịch vụ; tính và làm tròn từng dòng như trên bảng kê nên khớp số bảng kê; phí "theo từng vé" tính mỗi chiều bay (vé khứ hồi 2 chiều)' + (R.intlFlights ? '; vé quốc tế tính theo mức Đông Nam Á, Đông Bắc Á' : '') + '. Dùng để đối chiếu hoá đơn phí dịch vụ và hoá đơn chiết khấu; không sửa dòng bảng kê.</div></section>';
}
/* số trên bảng kê khác raw (để kế toán biết trước khi gửi, khớp hoá đơn): cộng phí chặng Âu, Úc, Mỹ, Canada; chiết khấu theo bậc hợp đồng khác chiết khấu raw; phí tách từ Tổng thành tiền */
function rawDiffs(s, X, P) { const L = X.L || {}; const ex = X.ex || {}; const plan = s.plan || {}; const out = [];
  const F = (L.fullF || []).filter((o, i) => o && !ex['f' + i]); const H = (L.fullH || []).filter((o, i) => o && !ex['h' + i]);
  const FR = feeRatesOf(plan); const FZ = addFeeZone(F, P, FR); const add = FZ.filter((o) => o['Phí chênh cộng thêm']);
  if (add.length) out.push({ t: 'Cộng thêm phí vé chặng Âu, Úc, Mỹ, Canada: +' + vnd(add.reduce((a, o) => a + o['Phí chênh cộng thêm'], 0)) + ' đ vào Tổng thành tiền', d: 'Beautiful mới tính phí quốc tế chung vào Tổng thành tiền; hợp đồng phí chặng này cao hơn nên bảng kê ghi đúng phí hợp đồng và cộng phần thiếu. Tổng cuối bảng kê cao hơn raw đúng số này (trừ chiết khấu của phần cộng thêm).', rows: add.map((o) => (o['Số vé'] || '') + ' ' + (o['Tên dịch vụ (Hành trình)'] || '') + ': phí ' + vnd(o['Phí dịch vụ bảng kê']) + ' đ, Tổng thành tiền ' + vnd(C.num(o['Tổng thành tiền'])) + ' → ' + vnd(o['Tổng thành tiền bảng kê']) + ' đ') });
  if (FR) { const rf = Math.round(F.reduce((a, o) => a + (C.num(o['Tổng phí dịch vụ']) || 0), 0)); if (rf) out.push({ t: 'Bỏ phí dịch vụ ghi riêng trên raw: −' + vnd(rf) + ' đ', d: 'Phí dịch vụ của khách này đã gồm trong giá bán (Thành tiền). Raw còn ghi riêng phí (cấu hình cũ trên Beautiful) nên bảng kê không cộng thêm khoản này, tránh tính phí hai lần.' });
    const fee = FZ.reduce((a, o) => a + (o['Phí dịch vụ bảng kê'] || 0), 0); if (fee) out.push({ t: 'Phí dịch vụ vé tách từ Tổng thành tiền: ' + vnd(fee) + ' đ', d: 'Raw ghi phí 0 vì phí đã gồm trong Tổng thành tiền; sheet tách phí tách ra theo mức hợp đồng (Thành tiền = Tổng thành tiền − phí). Tổng không đổi.', info: true }); }
  const rb = rebRates({ flight: F, hotel: H }, P); const sum = (a, k) => a.reduce((t, o) => t + (C.num(o[k]) || 0), 0);
  [['ks', 'Khách sạn', H], ['vmb', 'Vé máy bay', FZ]].forEach(([k, lb, rows]) => { if (!rows.length || !rb[k]) return; const raw = Math.round(sum(rows, 'Tổng tiền chiết khấu')); const mine = rows.reduce((t, o) => t + Math.round((C.num(o['Tổng thành tiền bảng kê'] != null ? o['Tổng thành tiền bảng kê'] : o['Tổng thành tiền']) || 0) * rb[k].rate), 0);
    if (Math.abs(raw - mine) >= 1) out.push({ t: 'Chiết khấu ' + lb.toLowerCase() + ': raw ' + vnd(raw) + ' đ → bảng kê ' + vnd(mine) + ' đ (' + (mine - raw > 0 ? '+' : '') + vnd(mine - raw) + ')', d: 'Bảng kê lấy tỷ lệ ' + String(Math.round(rb[k].rate * 10000) / 100).replace('.', ',') + '% (' + rb[k].src + ')' + (add.length && k === 'vmb' ? '; gồm chiết khấu trên phần phí cộng thêm chặng Âu, Úc, Mỹ, Canada' : '') + '. Lệch thì kiểm biểu chiết khấu trên hợp đồng và trên Beautiful trước khi gửi; hoá đơn chiết khấu theo số bảng kê.' }); });
  return out; }
const rawDiffHtml = (D) => !D.length ? '<div class="small muted">Số trên bảng kê khớp raw: tổng trước chiết khấu, chiết khấu và tổng cuối như file bảng kê raw từ Beautiful.</div>' : '<div class="alert ' + (D.some((x) => !x.info) ? 'warn' : '') + ' small" style="display:flex;flex-direction:column;gap:6px"><b>Số trên bảng kê khác raw</b>' + D.map((x) => '<div><b>' + esc(x.t) + '</b><div class="muted">' + esc(x.d) + '</div>' + (x.rows ? '<details><summary>' + x.rows.length + ' dòng</summary>' + x.rows.map((r) => '<div>' + esc(r) + '</div>').join('') + '</details>' : '') + '</div>').join('') + '</div>';
/* ================= bảng kê (chặng 3) ================= */
function vStNew(wid) {
  const wf = wfOf(wid); if (!wf) return '<div class="alert warn">Không tìm thấy workflow.</div>';
  /* chỉ hợp đồng đang hiệu lực; ô tìm theo tên khách, tên lọc raw, số hợp đồng, MST */
  const allW = S.cts.filter((c) => c.wf === wid); const live = allW.filter((c) => c.status === 'active'); const nOff = allW.length - live.length;
  const snq = C.norm(S.draft['sn-q'] || ''); const ctKey = (c) => C.norm([ctName(c), (c.cfg || {}).code, (c.cfg || {}).utsCorpName, ((c.params || {}).so || {}).v, ((c.params || {}).mst || {}).v].filter(Boolean).join(' '));
  const act = live.filter((c) => !snq || ctKey(c).includes(snq)).sort((a, b) => ctName(a).localeCompare(ctName(b), 'vi'));
  const ctid0 = dv('sn-ct', (live[0] || {}).id || ''); const ctid = live.some((c) => c.id === ctid0) ? ctid0 : (live.slice().sort((a, b) => ctName(a).localeCompare(ctName(b), 'vi'))[0] || {}).id || ''; if (ctid !== ctid0) S.draft['sn-ct'] = ctid; const ct = ctOf(ctid);
  const d = today(); const prev = new Date(d.getFullYear(), d.getMonth() - (d.getDate() <= 15 ? 1 : 0), 1);
  const mv = dv('sn-month', prev.getFullYear() + '-' + String(prev.getMonth() + 1).padStart(2, '0')); const [y, mo] = mv.split('-').map(Number); const last = new Date(y, mo, 0).getDate();
  const iso = (dd) => y + '-' + String(mo).padStart(2, '0') + '-' + String(dd).padStart(2, '0');
  const f = S.draft['sn-from'] || iso(1), t = S.draft['sn-to'] || iso(last);
  const tm = ((ct || {}).cfg || {}).utsTerms;
  const quick = [['Cả tháng', iso(1), iso(last)], ['Đợt 1 (1–15)', iso(1), iso(15)], ['Đợt 2 (16–' + last + ')', iso(16), iso(last)]];
  const cyc = (c) => c === 'D30' ? 'cả kỳ' : c === 'D151' ? 'đợt 1' : c === 'D152' ? 'đợt 2' : c || '';
  return '<div><span class="crumb"><a href="#wf-' + wid + '-bangke">' + esc(wf.name) + ' › Bảng kê</a></span><h1>Tạo bảng kê theo kỳ</h1><p class="sub">Chọn khách và kỳ (từ ngày – đến ngày). Dữ liệu vé máy bay và khách sạn lấy từ file bảng kê raw của Beautiful (hệ thống tự lấy, hoặc tải tay ở bước sau). Hoá đơn MISA (nếu khách cần) vẫn tải tay.</p></div>'
    + '<section class="card" style="max-width:760px;gap:12px"><div class="col sn-wrap" style="gap:6px;position:relative"><b class="small">Khách (hợp đồng đang hiệu lực)</b><input type="hidden" id="sn-ct" value="' + esc(ctid) + '">'
      + '<button type="button" class="combo" data-a="sn-open" aria-haspopup="listbox" aria-expanded="' + !!S.draft['sn-open'] + '" style="display:flex;align-items:center;gap:8px;width:100%;text-align:left;padding:9px 12px;border:1px solid var(--color-border-secondary);border-radius:8px;background:var(--color-surface-primary,#fff);cursor:pointer"><span style="flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">' + (ct ? esc(ctName(ct)) + (((ct.params || {}).so || {}).v ? ' <span class="muted">· HĐ ' + esc(ct.params.so.v) + '</span>' : '') : '<span class="muted">Chọn khách</span>') + '</span><span aria-hidden="true" style="font-size:12px">' + (S.draft['sn-open'] ? '▲' : '▼') + '</span></button>'
      + (S.draft['sn-open'] ? '<div class="card" style="position:absolute;top:64px;left:0;right:0;z-index:30;padding:8px;gap:6px;box-shadow:0 8px 24px rgba(0,0,0,.12)"><input type="search" id="sn-q" data-lq2="1" placeholder="Tìm theo tên khách, số hợp đồng, MST" value="' + esc(S.draft['sn-q'] || '') + '" aria-label="Tìm khách" autofocus>'
        + '<div role="listbox" style="max-height:260px;overflow:auto;display:flex;flex-direction:column">' + (act.length ? act.map((c) => '<button type="button" role="option" aria-selected="' + (ctid === c.id) + '" data-a="sn-pick" data-v="' + c.id + '" style="text-align:left;padding:8px 10px;border:0;border-radius:6px;cursor:pointer;background:' + (ctid === c.id ? 'var(--color-surface-accent,#e6f6f3)' : 'transparent') + '">' + esc(ctName(c)) + (((c.params || {}).so || {}).v ? ' <span class="small muted">· HĐ ' + esc(c.params.so.v) + '</span>' : '') + '</button>').join('') : '<span class="small muted" style="padding:8px">' + (live.length ? 'Không có khách nào khớp.' : 'Chưa có hợp đồng nào đang hiệu lực.') + '</span>') + '</div>'
        + '<span class="small muted">' + act.length + ' / ' + live.length + ' khách có hợp đồng đang hiệu lực' + (nOff ? ' · ' + nOff + ' hợp đồng chưa kích hoạt không hiện ở đây' : '') + '</span></div>' : '')
      + '</div>'
    + (live.length ? '' : '<div class="alert warn">Chưa có hợp đồng nào đang hiệu lực. Hợp đồng phải qua duyệt và kích hoạt mới tạo được bảng kê.</div>')
    + '<div class="col" style="gap:6px"><b class="small">Kỳ của khách</b>' + (tm ? '<span class="small muted">Theo điều khoản trên back-office: ' + (tm.cycle === 'half_month' ? '2 đợt/tháng' : '1 kỳ/tháng') + ', bắt đầu ngày ' + tm.day + '; vé tính theo ' + (tm.flightBasis === 'booking_date' ? 'ngày đặt' : 'ngày bay') + ', khách sạn theo ' + (tm.hotelBasis === 'check_out_date' ? 'ngày trả phòng' : 'ngày đặt') + '.</span>' : '')
    + '<div class="row" style="gap:6px;flex-wrap:wrap"><span class="small muted">Nhanh theo tháng</span><input type="month" id="sn-month" data-dk="sn-month" value="' + esc(mv) + '" style="width:auto">' + quick.map(([l, a, b]) => '<button class="btn sm ghost' + (f === a && t === b ? ' on' : '') + '" data-a="sn-per" data-f="' + a + '" data-t="' + b + '" data-l="' + esc(l + ' ' + mo + '/' + y) + '">' + esc(l) + '</button>').join('') + '</div>'
    + '<div class="g2"><label class="f">Từ ngày<input type="date" id="sn-from" data-dk="sn-from" value="' + esc(f) + '"></label><label class="f">Đến ngày<input type="date" id="sn-to" data-dk="sn-to" value="' + esc(t) + '"></label></div>'
    + '<span class="small muted">Sửa từ ngày, đến ngày cho khách có kỳ riêng (ví dụ ngày 21 tháng này đến ngày 20 tháng sau, hoặc đợt 1 là ngày 1–14).</span></div>'
    + (() => { if (!ct) return ''; const nd = attNeeds({ wf: wid, contract: ct.id, customerName: ctName(ct), code: (ct.cfg || {}).code || '' }); const need = [nd.misa ? 'hoá đơn MISA' : '', nd.alloc ? 'file phân bổ' : ''].filter(Boolean);
      return need.length ? '<div class="alert small">Khách này cần <b>' + need.join(' và ') + '</b>. Sau khi tạo: tải ' + need.join(', ') + ' ở bước 1, rồi bấm <b>Lấy file bảng kê raw từ Beautiful và dựng</b>; agent gộp cả lại.</div>' : '<div class="alert ok small">Sau khi tạo, hệ thống tự lấy file bảng kê raw (vé + khách sạn) từ Beautiful và agent dựng ngay. Khách có file kèm (hoá đơn MISA, file phân bổ) thì hệ thống dừng ở bước tải file kèm.</div>'; })()
    + '<div class="row"><a class="btn" href="#wf-' + wid + '-bangke">Huỷ</a><button class="btn pri sp" data-a="st-create" data-id="' + wid + '"' + (act.length ? '' : ' disabled') + '>Tạo bảng kê</button></div></section>';
}
/* ===== kế toán sửa trên giao diện: sửa ô của dòng, đưa lại dòng agent loại khi dựng; lưu ở s.edits, áp lên dòng khi tính (raw gốc giữ nguyên ở S.lines) ===== */
const EDIT_FIELDS = { f: ['Họ và tên Khách', 'Phòng ban', 'Tên dịch vụ (Hành trình)', 'Số vé', 'Số hóa đơn', 'Ghi chú', 'Tổng thành tiền'], h: ['Họ và tên Khách', 'Phòng ban', 'Tên khách sạn', 'Số lượng đêm', 'Số hóa đơn', 'Ghi chú', 'Tổng thành tiền'] };
function rowFromRaw(o, kind, plan) {
  const sel = (((plan || {}).select) || {})[kind === 'f' ? 'flight' : 'hotel'] || {}; let o2 = o;
  if (kind === 'f') { const col = sel.amountColumn; const v = o['Tổng thành tiền']; if ((col && col !== 'Tổng thành tiền') || v == null || v === '' || C.num(v) === 0) o2 = Object.assign({}, o, { 'Tổng thành tiền': C.amountOf(o, col && col !== 'Tổng thành tiền' ? col : 'Thành tiền (đã VAT)') }); }
  return (kind === 'f' ? C.FLIGHT_COLS : C.HOTEL_COLS).map((k) => { const v = o2[k]; return v == null ? '' : v; });
}
function applyEdits(L, s) {
  const E = s.edits || {}; const rows = E.rows || {}; const rs = E.restore || {};
  if (!Object.keys(rows).length && !Object.keys(rs).length) return L;
  const L2 = Object.assign({}, L, { flights: L.flights.map((r) => r.slice()), hotels: L.hotels.map((r) => r.slice()), fullF: (L.fullF || []).map((o) => Object.assign({}, o)), fullH: (L.fullH || []).map((o) => Object.assign({}, o)), restoredIds: {} });
  ['f', 'h'].forEach((k) => { const XR = (k === 'f' ? L.exF : L.exH) || []; Object.keys(rs).filter((x) => x.indexOf('x' + k) === 0).map((x) => +x.slice(2)).sort((a, b) => a - b).forEach((j) => { const o = XR[j]; if (!o) return; const o2 = Object.assign({}, o); delete o2.__lyDo; const arr = k === 'f' ? L2.flights : L2.hotels; const full = k === 'f' ? L2.fullF : L2.fullH; arr.push(rowFromRaw(o2, k, s.plan)); full.push(o2); L2.restoredIds[k + (arr.length - 1)] = { x: 'x' + k + j, reason: o.__lyDo, note: (rs['x' + k + j] || {}).note, by: (rs['x' + k + j] || {}).by }; }); });
  Object.entries(rows).forEach(([id, e]) => { const k = id[0], i = +id.slice(1); const arr = k === 'f' ? L2.flights : L2.hotels; const full = k === 'f' ? L2.fullF : L2.fullH; const I = k === 'f' ? C.FI : C.HI; if (!arr[i]) return;
    Object.entries(e.f || {}).forEach(([fld, v]) => { if (I[fld] != null) arr[i][I[fld]] = v; if (full[i]) { full[i][fld] = v; const ac = ((((s.plan || {}).select) || {})[k === 'f' ? 'flight' : 'hotel'] || {}).amountColumn; if (fld === 'Tổng thành tiền' && ac && ac !== fld) full[i][ac] = v; } }); });
  return L2;
}
function stState(s) {
  const L0 = S.lines[s.id]; const ct = ctOf(s.contract) || {}; const wf = wfOf(s.wf) || {};
  if (!L0 || L0.loading || L0.error || (!L0.flights.length && !L0.hotels.length)) return { L: L0, ct, wf, empty: true };
  const L = applyEdits(L0, s);
  const p = pnum(ct); const rn = s.rowNotes || {}; const ex = {}; Object.keys(rn).forEach((k) => { if (rn[k].act === 'exclude') ex[k] = 1; });
  const PRC = stPricing(s, ct); if (PRC) { p.bieuPhiChietKhau = pricingTxt(Object.assign({}, ct, { pricing: PRC })); p.phiChietKhauKyNay = prcCalcTxt(pricingCalc(PRC, L, ex)); }
  const other = S.sts.filter((x) => x.contract === s.contract && x.id !== s.id && x.status !== 'superseded' && String(x.from).slice(0, 7) === String(s.from).slice(0, 7)).reduce((a, x) => a + ((x.totals || {}).total || 0), 0);
  const on = (wf.rules || {}).checks || {};
  const raw = C.check(L, p, { monthOther: other });
  /* dòng khách tự trả (công ty 0 đ, Cá nhân thanh toán > 0): không phải lỗi số tiền 0 */
  const persOf = (id) => { const o = id[0] === 'f' ? (L.fullF || [])[+id.slice(1)] : (L.fullH || [])[+id.slice(1)]; return o && /cá nhân|ca nhan|traveller/i.test(String(o['Người thanh toán'] || '')); };
  if (raw.vat) raw.vat = raw.vat.filter((r) => !persOf(r.id));
  const checks = C.CHECKS.filter((c) => on[c.id] !== false).map((c) => Object.assign({}, c, { rows: raw[c.id] || [] })).filter((c) => c.rows.length);
  /* hoá đơn MISA: đối chiếu hai chiều (dòng → hoá đơn và hoá đơn → dòng) */
  if (((s.misa || {}).rows || []).length && L.fullF) {
    const m = C.matchInvoices(s.misa.rows, { flight: L.fullF.filter((o, i) => !ex['f' + i]), hotel: L.fullH.filter((o, i) => !ex['h' + i]) }, { raw: S.raw[s.id], from: fromIso(s.from), mst: ((ct.params || {}).mst || {}).v, prevMissing: prevMissingOf(s) });
    const bw = {}; (((s.build || {}).summary || {}).invoices || {}).unusedList && s.build.summary.invoices.unusedList.forEach((x) => { bw[x.no] = x; });
    if (m.missing.length) checks.push({ id: 'inv_missing', sev: 'warn', label: 'Số hoá đơn trên dòng bảng kê nhưng chưa có trong file hoá đơn MISA (hoá đơn dự kiến xuất kỳ sau)', rows: m.missing.map((x) => ({ why: x.no + ' · ' + x.n + ' dòng · ' + vnd(x.amount) + ' đ: file Excel ghi "CHƯA CÓ HĐ", sheet CẢNH BÁO bảng A; kỳ sau đối chiếu bù (hoặc tải thêm file MISA nếu hoá đơn đã xuất)' })) });
    if (m.unused.length) checks.push({ id: 'inv_unused', sev: 'warn', label: 'Hoá đơn trong file MISA không có dòng nào trong bảng kê', rows: m.unused.map((x) => { const y = x.kind === 'khong_ro' && bw[x.no] ? bw[x.no] : x; return { why: x.no + ' · ' + x.date + ' · ' + vnd(x.total) + ' đ · ' + y.why }; }) });
    if (m.mismatch.length) checks.push({ id: 'inv_amount', sev: 'error', label: 'Tổng tiền hoá đơn khác tổng các dòng bảng kê mang số hoá đơn đó', rows: m.mismatch.map((x) => ({ why: x.no + ': hoá đơn ' + vnd(x.total) + ' đ, ' + x.n + ' dòng bảng kê ' + vnd(x.rows) + ' đ, lệch ' + vnd(x.rows - x.total) + ' đ' })) });
  }
  /* hoá đơn khớp booking: đối chiếu MISA lấy từ Beautiful (misa_daily_check theo ngày xuất hoá đơn), lưu ở s.misaChk */
  if (s.misaChk && L.fullF) { try { misaChecks(s, L, ex).forEach((c) => { if (on[c.id] !== false) checks.push(c); }); } catch (e) { console.error(e); } }
  /* dòng ngoài kỳ đưa vào theo hồ sơ khách, dòng có thể đã tính kỳ trước, vé huỷ chưa có dòng hoàn: kế toán quyết loại hay giữ từng dòng */
  if (L.fullF) {
    const flag = (key, list, pre) => list.map((o, i) => (o && o[key] && !ex[pre + i] ? { id: pre + i, why: [o['Mã giao dịch (Chiều đi)'] || o['Mã giao dịch'] || '', o['Họ và tên Khách'] || '', o['Tên khách sạn'] || o['Tên dịch vụ (Hành trình)'] || ''].filter(Boolean).join(' · ') + ': ' + o[key] } : null)).filter(Boolean);
    const outR = flag('__ngoaiKy', L.fullF, 'f').concat(flag('__ngoaiKy', L.fullH, 'h')); if (outR.length) checks.push({ id: 'out_period', sev: 'warn', label: 'Dòng ngoài kỳ cùng mã hoặc cùng chuyến với dòng trong kỳ (đưa vào theo mẫu của khách): loại nếu không tính kỳ này', rows: outR });
    const prevR = flag('__kyTruoc', L.fullH, 'h'); if (prevR.length) checks.push({ id: 'prev_billed', sev: 'warn', label: 'Dòng gốc có thể đã tính ở bảng kê kỳ trước (Beautiful dời ngày trả phòng khi gia hạn): loại nếu đã tính', rows: prevR });
    const byP = {}; L.fullF.forEach((o, i) => { if (ex['f' + i]) return; const k = String(o['Mã giao dịch (Chiều đi)'] || '').trim() + '|' + String(o['Số vé'] || '').trim(); (byP[k] = byP[k] || []).push([o, i]); });
    const canc = []; Object.values(byP).forEach((g) => { if (!g.some(([o]) => /cancel|huỷ|hủy/i.test(String(o['Trạng thái'] || '')))) return; if (g.some(([o]) => C.num(o['Thành tiền']) < 0)) return; g.filter(([o]) => C.num(o['Thành tiền']) > 0).forEach(([o, i]) => canc.push({ id: 'f' + i, why: (o['Mã giao dịch (Chiều đi)'] || '') + ' · ' + (o['Họ và tên Khách'] || '') + ': vé huỷ, hệ thống chưa có dòng hoàn / phí huỷ; đang tính đủ ' + vnd(C.num(o['Thành tiền'])) + ' đ. Kiểm phí huỷ trên Beautiful' })); });
    if (canc.length) checks.push({ id: 'cancel_norefund', sev: 'warn', label: 'Vé huỷ chưa có dòng hoàn / phí huỷ trên hệ thống', rows: canc });
  }
  /* khách cần bộ phận khác điền cột (Bản Việt: Team hotel điền Giá khách sạn công bố, giá giảm 4–10%): kế toán tải bảng kê về, gửi, tải lên lại bản đã điền */
  const ho = handoffOf(s);
  if (ho) { const mf = s.manualFile; const hc = mf && mf.handoff;
    if (!mf) checks.push({ id: 'handoff', sev: 'warn', label: ho.who + ' chưa điền ' + ho.cols + ': tải bảng kê về, gửi ' + ho.who + ', rồi "Tải lên bảng kê đã sửa"', rows: [{ why: 'Bảng kê hệ thống để trống ' + ho.cols + (ho.range ? '; mức giảm phải trong ' + ho.range : '') }] });
    else if (hc && (hc.missing.length || hc.out.length)) checks.push({ id: 'handoff', sev: 'warn', label: 'Bản ' + ho.who + ' điền còn thiếu hoặc mức giảm ngoài ' + (ho.range || 'khoảng cho phép'), rows: hc.missing.map((r) => ({ why: 'Dòng ' + r + ': chưa có ' + ho.cols })).concat(hc.out.map((x) => ({ why: 'Dòng ' + x.r + ': giảm ' + x.pct + '% (giá công bố ' + vnd(x.g) + ', sau giảm ' + vnd(x.i) + ')' }))) }); }
  /* file phân bổ của khách: chênh lệch với raw (thiếu, thừa, khác tiền, ngày, tên; chưa phân bổ đủ) */
  if (((s.alloc || {}).rows || []).length && L.fullH) {
    const m = C.matchAlloc(s.alloc.rows, L.fullH.filter((o, i) => !ex['h' + i])); const fmt = (w) => ({ why: [w['Mã giao dịch'], w['Họ tên khách'], w['Khách sạn']].filter(Boolean).join(' · ') + (w['Raw (bảng kê)'] !== '' || w['File phân bổ'] !== '' ? ': raw ' + (typeof w['Raw (bảng kê)'] === 'number' ? vnd(w['Raw (bảng kê)']) : w['Raw (bảng kê)'] || '—') + ', file phân bổ ' + (typeof w['File phân bổ'] === 'number' ? vnd(w['File phân bổ']) : w['File phân bổ'] || '—') : '') + (w['Ghi chú'] ? ' · ' + w['Ghi chú'] : '') });
    const grp = (id, sev, label, pick) => { const rows = m.warn.filter(pick); if (rows.length) checks.push({ id, sev, label, rows: rows.map((w) => ({ why: (/^Khác/.test(w['Loại']) ? w['Loại'] + ' · ' : '') + fmt(w).why })) }); };
    grp('alloc_missing', 'warn', 'Booking có trong raw nhưng file phân bổ của khách không có: hỏi khách (Xuất hd, Charge to đang trống)', (w) => w['Loại'] === 'Thiếu trong file phân bổ');
    grp('alloc_amount', 'warn', 'Thành tiền hoặc ngày checkout khác giữa raw và file phân bổ: bảng kê lấy số raw, đối chiếu với khách', (w) => w['Loại'] === 'Khác thành tiền' || w['Loại'] === 'Khác ngày checkout');
    grp('alloc_diff', 'warn', 'Thông tin khác giữa raw và file phân bổ (tên khách, khách sạn, checkin, số phòng, số đêm, pháp nhân kế toán phân bổ lại)', (w) => (/^Khác/.test(w['Loại']) && w['Loại'] !== 'Khác thành tiền' && w['Loại'] !== 'Khác ngày checkout') || /^Đổi pháp nhân/.test(w['Loại']));
    grp('alloc_extra', 'warn', 'File phân bổ có booking mà raw kỳ này không có', (w) => w['Loại'] === 'Thừa trong file phân bổ');
    grp('alloc_unassigned', 'warn', 'Khách chưa phân bổ đủ (chi nhánh xuất hoá đơn, phòng ban hoặc đơn vị)', (w) => w['Loại'] === 'Chưa phân bổ đủ');
  }
  /* vé quốc tế vùng có mức riêng: phí máy đã sửa khi dựng; vé không nhận được vùng (chỉ khi khách có mức riêng theo vùng) */
  { const PR = prcOf(ct); const hasReg = PR && PR.regions && Object.keys(PR.regions).length; const fx = [], unk = []; (L.fullF || []).forEach((o, i) => { if (!o || ex['f' + i]) return; if (o.__feeFix) fx.push({ id: 'f' + i, why: (o['Số vé'] || '') + ' ' + (o['Tên dịch vụ (Hành trình)'] || '') + ': phí Beautiful ' + vnd(o.__feeFix.from) + ' → ' + vnd(o.__feeFix.to) + ' đ (' + o.__feeFix.rule + ')' });
      else if (hasReg && isIntl(o['Nội địa/Quốc tế']) && !flightRegion(o)) unk.push({ id: 'f' + i, why: (o['Tên dịch vụ (Hành trình)'] || '') + ': không nhận được vùng từ mã sân bay, phí giữ như Beautiful' }); });
    if (fx.length) checks.push({ id: 'fee_region', sev: 'warn', label: 'Phí dịch vụ vé quốc tế đã sửa theo mức riêng của vùng (Beautiful chưa tách vùng)', rows: fx });
    /* mức chung (không tách vùng): vé chặng Âu, Úc, Mỹ, Canada theo hợp đồng có mức riêng (dòng "Âu, Úc, Mỹ, Canada") mà Beautiful chưa cấu hình được, phí trên raw thường lấy theo mức quốc tế chung (ví dụ TPBank 70.000 thay vì 150.000): cảnh báo, kế toán cộng tay chênh lệch trong file Excel */
    if (PR && !PR.split && !PR.euroKeep) { const fe = (PR.fees || {}).vmb_euro, fs = (PR.fees || {}).vmb_sea; const eu = []; if (fe && fe.unit !== 'pct' && fe.basis !== 'booking' && fe.val) (L.fullF || []).forEach((o, i) => { if (!o || ex['f' + i] || !isIntl(o['Nội địa/Quốc tế'])) return; const rg = flightRegion(o); if (!['eu', 'au', 'us', 'ca'].includes(rg)) return; if (o['Tổng phí dịch vụ'] == null || o['Tổng phí dịch vụ'] === '') return;
        const raw = C.num(o['Tổng phí dịch vụ']); const tot = C.num(o['Tổng thành tiền']); if (!raw && !tot) return; const legs = /kh[ứu]\s*h[ồo]i|round\s*trip/i.test(String(o['Tên dịch vụ (Hành trình)'] || '')) || String(o['Ngày checkout/Ngày về'] || '').trim() ? 2 : 1; const q = Math.max(1, C.num(o['Số lượng']) || 1); const sign = tot < 0 || raw < 0 ? -1 : 1; const want = sign * fe.val * legs * q;
        if (Math.abs(want - raw) < 1) return; const per = Math.round(Math.abs(raw) / legs / q); const seaV = fs && fs.unit !== 'pct' ? fs.val : null;
        eu.push({ id: 'f' + i, why: (o['Số vé'] || '') + ' ' + (o['Tên dịch vụ (Hành trình)'] || '') + ' (' + regName(rg) + '): hợp đồng ' + vnd(fe.val) + ' đ/vé/chiều' + (legs > 1 ? ' × 2 chiều' : '') + (q > 1 ? ' × ' + q : '') + ' = ' + vnd(want) + ' đ, Beautiful đang tính ' + vnd(raw) + ' đ (' + vnd(per) + ' đ/chiều' + (seaV != null && Math.abs(per - seaV) < 1 ? ', đúng mức quốc tế chung: Beautiful chưa cấu hình được mức riêng Âu, Úc, Mỹ, Canada' : '') + '). Chênh ' + vnd(want - raw) + ' đ: nếu khách phải trả thì cộng tay vào phí dịch vụ của dòng này trong file Excel; nếu theo thoả thuận giữ nguyên thì tick "chưa cộng vào giá, giữ nguyên" ở biểu phí hợp đồng.' }); });
      if (eu.length) checks.push({ id: 'fee_euro', sev: 'warn', label: 'Vé chặng Âu, Úc, Mỹ, Canada: phí dịch vụ trên Beautiful khác mức hợp đồng', rows: eu }); }
    if (PR && !PR.split && PR.euroKeep) { const ad = []; addFeeZone(L.fullF || [], PR, feeRatesOf(s.plan)).forEach((o, i) => { if (!o || ex['f' + i] || !o['Phí chênh cộng thêm']) return; ad.push({ id: 'f' + i, why: (o['Số vé'] || '') + ' ' + (o['Tên dịch vụ (Hành trình)'] || '') + ' (' + regName(flightRegion(o)) + '): Beautiful mới tính phí quốc tế chung vào Tổng thành tiền, hợp đồng ' + vnd(o['Phí dịch vụ bảng kê']) + ' đ phí. Bảng kê đã cộng thêm ' + vnd(o['Phí chênh cộng thêm']) + ' đ: Tổng thành tiền ' + vnd(C.num(o['Tổng thành tiền'])) + ' → ' + vnd(o['Tổng thành tiền bảng kê']) + ' đ.' }); });
      if (ad.length) checks.push({ id: 'fee_euro_add', sev: 'warn', label: 'Vé chặng Âu, Úc, Mỹ, Canada: bảng kê đã cộng thêm phần phí Beautiful chưa tính (tổng cao hơn raw)', rows: ad }); }
    if (unk.length) checks.push({ id: 'fee_region_unk', sev: 'warn', label: 'Vé quốc tế chưa nhận được vùng để kiểm phí dịch vụ', rows: unk }); }
  /* quy tắc máy kiểm riêng của khách (kế toán xác nhận, agent soạn): dòng khớp không còn báo ở mục đó */
  const ckSkip = []; const CR = ckRulesOf(ct);
  if (CR.length) { for (let ci = checks.length - 1; ci >= 0; ci--) { const c = checks[ci]; const rs = CR.filter((ru) => ru.check === c.id); if (!rs.length) continue; const keep = [];
    c.rows.forEach((r) => { const hit = rs.find((ru) => ckRuleHit(ru, r, L)); if (!hit) { keep.push(r); return; } const k = ckSkip.find((x) => x.rule.id === hit.id); if (k) k.n++; else ckSkip.push({ rule: hit, label: c.label, sev: c.sev, n: 1 }); });
    if (keep.length) checks[ci] = Object.assign({}, c, { rows: keep }); else checks.splice(ci, 1); } }
  const T = C.totals(L, p.vat || 8, ex);
  const openErr = checks.filter((c) => c.sev === 'error' && !(s.acks || {})[c.id]).reduce((a, c) => a + c.rows.filter((r) => r.id && !rn[r.id]).length, 0);
  const openWarn = checks.filter((c) => c.sev === 'warn' && !(s.acks || {})[c.id]).length;
  return { L, L0, s, ct, wf, p, ex, checks, T, openErr, openWarn, rn, ckSkip };
}
const STABS = [['kiemtra', 'Kiểm tra & agent'], ['ve', 'Chi tiết bảng kê'], ['traodoi', 'Trao đổi & lịch sử'], ['gui', 'Gửi khách & phản hồi']];
const DTABS = [['ve', 'Vé máy bay'], ['phong', 'Khách sạn'], ['phongban', 'Theo phòng ban']];
function vStatement(id, tab) {
  const s = stOf(id); if (!s) return '<div class="alert warn">Không tìm thấy bảng kê.</div>';
  if (!S.lines[id]) loadLines(id);
  const X = stState(s); const wf = X.wf; const ct = X.ct;
  const ch = chainOf(wf, s); const needCeo = ch.some((x) => x.role === 'ceo');
  const b1 = findStep(wf, (x) => x.kind === 'build') || { code: '3.1' }; const b5 = findStep(wf, (x) => x.kind === 'send') || { code: '3.5' };
  /* thanh bước vẽ theo đúng các bước hiện tại của chặng 3 trong workflow: bước duyệt tách thì có bước agent riêng (a) rồi người (b); bước có điều kiện chưa tới thì hiện mờ "bỏ qua" */
  const g3 = stagesOf(wf).find((x) => x.num === 3); const inCh = new Set(ch.map((x) => x.code));
  const steps = [[b1.code + ' ' + RNAME.ketoan, ['draft', 'returned'], 'ketoan']];
  (g3 ? g3.steps.map((b, i) => Object.assign({ code: codeOf(g3, i) }, b)) : ch).forEach((x) => {
    if (!x.approval || !x.role) return;
    if (!inCh.has(x.code)) { steps.push([x.code + ' ' + (RNAME[x.role] || x.name), [], x.role, x.cond === 'vuot_nguong' ? 'bỏ qua: chưa vượt ngưỡng' : 'bỏ qua: không có cảnh báo']); return; }
    if (splitFor(wf, x.role, s) && agentOf(wf, x.role)) steps.push([x.code + 'a Agent ' + (RNAME[x.role] || x.role), ['@' + x.role + '#agent'], '', 'agent:' + x.role]);
    steps.push([x.code + (splitFor(wf, x.role, s) && agentOf(wf, x.role) ? 'b ' : ' ') + (RNAME[x.role] || x.name), ['@' + x.role], x.role]);
  });
  steps.push([b5.code + ' Gửi khách', ['approved'], 'ketoan'], ['Khách phản hồi', ['sent', 'disputed'], ''], ['Chốt', ['confirmed', 'silent'], '']);
  const atR = REVIEWING.includes(s.status) ? atRole(s) : null;
  /* bảng kê đang chờ ở bước vừa đổi sang duyệt tách: cho agent của bước đó duyệt trước (một lần mỗi phiên) */
  if (atR && splitFor(wf, atR, s) && agentOf(wf, atR) && !rvFresh(s, atR) && !S.busy['rv' + id]) { S.autoRv = S.autoRv || {}; const k = id + ':' + atR + ':' + lastSubmitAt(s); if (!S.autoRv[k]) { S.autoRv[k] = 1; autoAgentApprove(id, atR); } }
  const stKey = atR ? '@' + atR + (splitFor(wf, atR, s) && agentOf(wf, atR) && !rvFresh(s, atR) ? '#agent' : '') : s.status;
  const ci = steps.findIndex((x) => x[1].includes(stKey));
  const chain = '<div class="chain">' + steps.map(([t, ss, r, extra], i) => {
    if (extra && !String(extra).startsWith('agent:')) return '<div class="st" style="opacity:.5"><b>' + esc(t) + '</b><span class="small muted">' + esc(extra) + '</span></div>';
    const ag = extra ? String(extra).slice(6) : null; const ap = ag ? null : (s.approvals || []).filter((a) => a.role === r && a.act === 'duyệt').slice(-1)[0]; const rv = ag && (s.reviews || {})[ag];
    /* gọn: mỗi ô 3 dòng một hàng chữ, email chỉ giữ phần trước @, giờ bỏ năm; rê chuột xem đủ */
    const sh = (x) => String(x || '').replace(/([A-Za-z0-9._%+-]+)@[A-Za-z0-9.-]+\.[A-Za-z]+/g, '$1'); const tt = (x) => tshow(x).replace(/\/\d{4}/, '');
    const subF = ag ? (rv && rvFresh(s, ag) ? (VERDICT[verdictOf(rv)] || [''])[0].replace(/^Agent: /, '') + ' · ' + tshow(rv.at) : (agentOf(wf, ag) || {}).name || 'agent') : (ap ? apWho(ap) + ' · ' + tshow(ap.at) : (r ? holders(wf, r) : ''));
    const subS = ag ? (rv && rvFresh(s, ag) ? (VERDICT[verdictOf(rv)] || [''])[0].replace(/^Agent: /, '') + ' · ' + tt(rv.at) : (agentOf(wf, ag) || {}).name || 'agent') : (ap ? sh(apWho(ap)) + ' · ' + tt(ap.at) : (r ? sh(holders(wf, r)) : ''));
    const agl = !ag && r && agentOf(wf, r) && !splitFor(wf, r, s) ? agentOf(wf, r).name : '';
    return '<div class="st ' + ((['confirmed', 'silent'].includes(s.status) || i < ci || ci < 0 && s.status === 'superseded') ? 'done' : i === ci ? 'cur' : '') + '" title="' + esc(t + (subF ? '\n' + subF : '') + (agl ? '\n+ ' + agl : '')) + '"><b>' + esc(t) + '</b><span class="small muted">' + esc(subS || ' ') + '</span>' + (agl ? '<span class="small" style="color:var(--color-action-accent-primary)">+ ' + esc(agl) + '</span>' : '') + '</div>'; }).join('') + '</div>';
  const kt = acts(wf, 'ketoan') && ['draft', 'returned'].includes(s.status);
  const head = '<div><span class="crumb"><a href="#wf-' + s.wf + '-bangke">' + esc(wf.name || '') + ' › Bảng kê theo khách</a></span><div class="row"><h1>Bảng kê ' + esc(stLabel(s)) + '</h1>' + tag(stName(s), stTone(s)) + chatBtn() + (canDelSt(wf) ? '<button class="btn sm dan" data-a="st-del" data-id="' + s.id + '">Xoá bảng kê</button>' : '') + '</div><p class="sub">' + esc(s.customerName || '') + ' · từ ' + dshow(s.from) + ' đến ' + dshow(s.to) + ' · HĐ ' + esc(s.contractNo || '') + '</p></div>' + chain
    + rpCard('st', s) + rxBanner('st', s)
    + (s.status === 'returned' && s.returnNote && !Object.values(s.gate || {}).some((g) => g.v === 'ret' && g.to === 'ketoan' && String(g.at) >= String(((s.approvals || []).filter((a) => /trả về/.test(a.act || '') && a.uid && !a.viaAgent).slice(-1)[0] || {}).at || '')) ? retBanner((s.approvals || []).filter((a) => /trả về/.test(a.act || '')).slice(-1)[0], s.returnNote, wf) : '')
    + (s.status === 'disputed' && s.response ? '<div class="alert warn"><b>Khách báo lệch:</b> ' + esc(s.response.note || '') + '</div>' : '');
  if (X.empty) {
    if (X.L && X.L.loading) return head + '<p class="sub">Đang tải dòng bảng kê…</p>';
    return head + (kt ? '<section class="card" style="gap:10px"><h2>Dựng bảng kê kỳ này</h2><p class="sub">' + esc((roleAgent(wf, 'ketoan') || {}).name || 'Agent kế toán') + ' gộp dữ liệu vé + khách sạn với file kèm của khách (hoá đơn MISA, file phân bổ) rồi dựng theo đúng mẫu của ' + esc(s.customerName || 'khách') + ' trong skill. Số tiền luôn lấy nguyên từ dữ liệu.</p>' + (S.busy['build' + id] ? '<div class="alert ai">' + ic('spark', 's') + ' ' + esc(S.busy['build' + id]) + '</div>' : '') + (s.buildError && !S.busy['build' + id] ? '<div class="alert err small">Lần dựng trước chưa xong: ' + esc(s.buildError.msg) + (S.raw[id] ? ' <button class="btn sm ai" data-a="st-agentbuild" data-id="' + id + '">Cho agent dựng lại</button>' : ' Bấm "Lấy file bảng kê raw từ Beautiful và dựng" để thử lại.') + '</div>' : '')
      + '<div class="row" style="gap:8px"><span class="badge">1</span><b>File kèm của khách</b><span class="small muted">tải trước nếu khách cần; file phân bổ tải sau cũng được</span></div>' + attPanel(s, id)
      + '<div class="row" style="gap:8px;margin-top:6px"><span class="badge">2</span><b>Dữ liệu vé + khách sạn, rồi agent dựng</b></div>'
      + '<div class="row" style="gap:8px;flex-wrap:wrap"><button class="btn ai" data-a="uts-raw" data-id="' + id + '"' + (S.busy['raw' + id] ? ' disabled' : '') + '>' + ic('spark', 's') + 'Lấy file bảng kê raw từ Beautiful và dựng</button><span class="small muted">đúng khách và kỳ ' + dshow(s.from) + '–' + dshow(s.to) + '</span><span class="sp"></span><label class="btn sm ghost" for="rawfile" style="cursor:pointer">hoặc tải tay file bảng kê raw từ Beautiful</label><input type="file" id="rawfile" multiple accept=".xlsx,.xls" hidden data-raw="' + id + '"></div>' + (S.busy['raw' + id] ? '<div class="alert">' + esc(S.busy['raw' + id]) + '</div>' : '') + (ct.status !== 'active' && ((wf.rules || {}).hard || {}).contract_active !== false ? '<div class="alert warn">Hợp đồng của khách này chưa kích hoạt: dựng được bảng kê nhưng không nộp được (quy tắc cứng).</div>' : '') + '</section>' : '<div class="empty">Kế toán chưa lấy dữ liệu (file bảng kê raw từ Beautiful) cho bảng kê này.' + (canAct(wf, 'ketoan') ? ' <button class="btn pri sm" data-a="as-kt">Làm với vai Kế toán</button>' : '') + '</div>');
  }
  const T = X.T;
  const k = (l, v, sub) => '<div class="kpi"><span>' + l + '</span><b>' + v + '</b><span>' + sub + '</span></div>';
  const kpis = '<div class="g4">' + k('Tổng cộng (gồm VAT)', vnd(T.total), 'đ · chưa VAT ' + vnd(T.ex)) + k('Vé máy bay', vnd(T.flight), T.flightN + ' dòng') + k('Khách sạn', vnd(T.hotel), T.hotelN + ' dòng') + k('Đã loại khỏi bảng kê', Object.keys(X.ex).length, 'dòng, mỗi dòng có lý do') + '</div>';
  const tabs = '<nav class="tabs">' + STABS.map(([k2, l]) => { const on = k2 === tab || (k2 === 've' && DTABS.some(([d]) => d === tab)); return '<a href="#st-' + id + '-' + k2 + '" class="' + (on ? 'on' : '') + '">' + l + '</a>'; }).join('') + '</nav>';
  const dtabs = DTABS.some(([d]) => d === tab) ? '<div class="row" style="gap:12px;flex-wrap:wrap"><div class="pill-btns">' + DTABS.map(([d, l]) => '<a href="#st-' + id + '-' + d + '" class="' + (d === tab ? 'on' : '') + '" style="text-decoration:none">' + l + '</a>').join('') + '</div><span class="small muted">Xem chi tiết từng dòng khi cần. Dòng tô vàng là dòng khác so với file bảng kê raw (theo quy tắc hợp đồng); bấm vào dòng để xem trước và sau.</span></div>' : '';
  let body = '';
  if (tab === 'kiemtra') body = (acts(wf, 'ketoan') && ['draft', 'returned'].includes(s.status) ? '' : changesCard(s, X, false)) + buildCard(s, X) + reconCard(s, X) + prcCard(s, X) + (plCan() ? plPanel('st-' + s.id, s) : '') + stChecks(s, X);
  else if (tab === 've' || tab === 'phong') body = dtabs + stLines(s, X, tab === 've' ? 'f' : 'h');
  else if (tab === 'phongban') { const D = C.byDept(X.L, X.p.vat || 8, X.ex); body = dtabs + '<section class="card"><div class="tw"><table><thead><tr><th>Phòng ban</th><th>Cost center</th><th>Dịch vụ</th><th class="n">Chưa VAT</th><th class="n">VAT</th><th class="n">Tổng</th></tr></thead><tbody>' + D.map((d) => '<tr><td>' + esc(d.dept) + '</td><td class="small">' + esc(d.cc || '') + '</td><td>' + esc(d.svc) + '</td><td class="n">' + vnd(d.ex) + '</td><td class="n">' + vnd(d.vat) + '</td><td class="n"><b>' + vnd(d.total) + '</b></td></tr>').join('') + '<tr><td colspan="3"><b>Tổng thanh toán</b></td><td class="n"><b>' + vnd(T.ex) + '</b></td><td class="n"><b>' + vnd(T.vat) + '</b></td><td class="n"><b>' + vnd(T.total) + '</b></td></tr></tbody></table></div></section>'; }
  else if (tab === 'gui') body = stSend(s, X);
  else if (tab === 'traodoi') body = vStTalk(s);
  return head + kpis + gateBanner(s) + stActions(s, X, needCeo) + tabs + body;
}
/* ================= hoá đơn MISA: kế toán tải "Bảng kê hoá đơn đã sử dụng" từ MeInvoice, máy ghép theo cột Số hóa đơn của raw =================
   Kế hoạch dùng nguồn "invoices" (chỉ hoá đơn có dòng trong bảng kê) để đổ sheet Hóa đơn; INVOICE VMB/KS lấy cột Số hóa đơn của từng dòng. */
/* đối chiếu raw → bảng kê final: raw của khách trong kỳ, trừ từng nhóm dòng loại theo quy tắc hợp đồng / hồ sơ khách (agent dựng) và dòng người loại tay, ra đúng bảng kê final; cộng phí dịch vụ và chiết khấu theo hợp đồng */
function reconCard(s, X) {
  const b = s.build; const sm = (b && b.summary) || null; const L = X.L || {}; const ex = X.ex || {};
  const head = '<div class="row"><h2>Đối chiếu file bảng kê raw → bảng kê</h2><span class="sp small muted">Theo quy tắc hợp đồng và hồ sơ khách</span></div>' + hintOf('recon', s);
  if (!sm) return '<section class="card">' + head + '<span class="small muted">Bảng kê này chưa có bản dựng của agent nên chưa có số đối chiếu. Kế toán tải lại raw để agent dựng lại.</span></section>';
  const kinds = [['flight', 'Vé máy bay', 'f', L.fullF || [], L.flights || [], C.FI], ['hotel', 'Khách sạn', 'h', L.fullH || [], L.hotels || [], C.HI]];
  const ask = (q) => '<button class="btn ghost sm" data-a="chat-q" data-t="' + esc(q) + '">Hỏi agent</button>';
  let ok = true;
  const blocks = kinds.map(([k, lab, pre, full, rows, I]) => {
    const x = sm[k]; if (!x || !x.used) return '';
    const ac = ((((s.plan || {}).select || {})[k]) || {}).amountColumn; const am = (o, r) => (o ? C.amountOf(o, ac) : C.num(r[I['Tổng thành tiền']]));
    const man = []; rows.forEach((r, i) => { if (ex[pre + i]) man.push(full[i] ? C.amountOf(full[i], ac) : C.num(r[I['Tổng thành tiền']])); });
    const manAmt = Math.round(man.reduce((a, v) => a + v, 0));
    const finN = rows.length - man.length; const finAmt = Math.round(rows.reduce((a, r, i) => a + (ex[pre + i] ? 0 : am(full[i], r)), 0));
    const exN = (x.excluded || []).reduce((a, e) => a + e.n, 0); const exAmt = (x.excluded || []).reduce((a, e) => a + (e.amount || 0), 0);
    const calcN = x.inPeriod - exN - man.length; const calcAmt = Math.round(x.amountInPeriod - exAmt - manAmt);
    const good = calcN === finN && Math.abs(calcAmt - finAmt) < 1; if (!good) ok = false;
    const tr = (t, n, a, cls, extra) => '<tr' + (cls ? ' class="' + cls + '"' : '') + '><td>' + t + '</td><td class="num">' + n + '</td><td class="num">' + a + '</td><td>' + (extra || '') + '</td></tr>';
    /* vé chặng Âu, Úc, Mỹ, Canada: bảng kê cộng phần phí Beautiful chưa tính (ví dụ TPB 150.000 so với 70.000/chiều) */
    const AD = k === 'flight' ? addFeeZone(full.filter((o, i) => o && !ex[pre + i]), stPricing(s, X.ct), feeRatesOf(s.plan)).filter((o) => o['Phí chênh cộng thêm']) : []; const adAmt = AD.reduce((a, o) => a + o['Phí chênh cộng thêm'], 0); const rfAmt = k === 'flight' && feeRatesOf(s.plan) ? Math.round(full.reduce((a, o, i) => a + (o && !ex[pre + i] ? C.num(o['Tổng phí dịch vụ']) || 0 : 0), 0)) : 0;
    const adRow = AD.length ? tr('+ Cộng phí vé chặng Âu, Úc, Mỹ, Canada theo hợp đồng (Beautiful mới tính mức quốc tế chung vào Tổng thành tiền)<div class="small muted">' + AD.slice(0, 4).map((o) => esc(((o['Số vé'] || '') + ' ' + (o['Tên dịch vụ (Hành trình)'] || '')).trim() + ' +' + vnd(o['Phí chênh cộng thêm']))).join(' · ') + (AD.length > 4 ? ' …' : '') + '</div>', AD.length + ' vé', '+' + vnd(adAmt), '', ask('Bảng kê ' + stLabel(s) + ': giải thích vì sao cộng thêm ' + vnd(adAmt) + ' đ phí vé chặng Âu, Úc, Mỹ, Canada (' + AD.length + ' vé) so với raw, theo hợp đồng và hồ sơ khách.')) : '';
    const rfRow = rfAmt ? tr('− Bỏ phí dịch vụ ghi riêng trên raw (phí đã gồm trong giá bán theo hợp đồng, raw còn ghi riêng theo cấu hình cũ)', '', '−' + vnd(rfAmt), '', ask('Bảng kê ' + stLabel(s) + ': vì sao bỏ ' + vnd(rfAmt) + ' đ phí dịch vụ ghi riêng trên raw?')) : '';
    return '<div class="col" style="gap:6px"><b>' + lab + '</b><div class="tw"><table><thead><tr><th>Bước</th><th>Dòng</th><th>Tiền (đ)</th><th></th></tr></thead><tbody>'
      + tr('File bảng kê raw: dòng của khách trong kỳ' + (x.companyRows > x.inPeriod ? ' <span class="small muted">(ngoài kỳ ' + (x.companyRows - x.inPeriod) + ' dòng, không tính)</span>' : ''), x.inPeriod, vnd(x.amountInPeriod))
      + (x.excluded || []).map((e) => tr('− ' + esc(e.reason) + ((e.sample || []).length ? '<div class="small muted">ví dụ ' + esc(e.sample.join(', ')) + '</div>' : ''), '−' + e.n, e.amount ? '−' + vnd(e.amount) : '0', '', ask('Bảng kê ' + stLabel(s) + ': vì sao loại nhóm "' + e.reason + '" (' + e.n + ' dòng, ' + vnd(e.amount) + ' đ) khỏi ' + lab.toLowerCase() + '? Quy tắc nào trong hợp đồng hoặc hồ sơ khách? Liệt kê các dòng.'))).join('')
      + (man.length ? tr('− Người loại tay (tab ' + lab + ')', '−' + man.length, '−' + vnd(manAmt)) : '')
      + rfRow + adRow + tr('<b>= Bảng kê final</b>', '<b>' + finN + '</b>', '<b>' + vnd(finAmt + adAmt - rfAmt) + '</b>', '', good ? tag('Khớp', 'ok') : tag('Lệch ' + vnd(calcAmt - finAmt) + ' đ / ' + (calcN - finN) + ' dòng', 'err') + ' ' + ask('Bảng kê ' + stLabel(s) + ': raw trong kỳ trừ các dòng loại không ra đúng bảng kê final phần ' + lab.toLowerCase() + ' (lệch ' + vnd(calcAmt - finAmt) + ' đ, ' + (calcN - finN) + ' dòng). Tìm dòng gây lệch.'))
      + '</tbody></table></div></div>';
  }).join('');
  const P = stPricing(s, X.ct); const R = pricingCalc(P, L, ex);
  const inv = sm.invoices;
  const tail = '<div class="col" style="gap:4px">'
    + (R ? '<span class="small"><b>Phí dịch vụ theo hợp đồng:</b> ' + vnd(R.feeTotal) + ' đ · <b>Chiết khấu:</b> ' + vnd(R.rebTotal) + ' đ <span class="muted">(chi tiết ở thẻ dưới)</span></span>' : '<span class="small muted">Khách chưa có cấu hình phí dịch vụ và chiết khấu.</span>')
    + (inv ? '<span class="small"><b>Hoá đơn MISA:</b> ' + inv.used + '/' + inv.loaded + ' hoá đơn khớp dòng' + (inv.unused ? ' · ' + inv.unused + ' hoá đơn không có dòng' : '') + (inv.missing ? ' · ' + (Array.isArray(inv.missing) ? inv.missing.length : inv.missing) + ' dòng thiếu hoá đơn' : '') + ' <span class="muted">(chi tiết ở danh sách kiểm tra)</span></span>' : '')
    + ((sm.errors || []).length ? '<div class="alert warn small"><b>Lỗi khi dựng:</b> ' + esc(sm.errors.slice(0, 5).join('; ')) + '</div>' : '') + '</div>';
  return '<section class="card" style="gap:10px;border-color:' + (ok ? 'var(--color-action-accent-primary)' : 'var(--color-action-danger-primary,#c53030)') + '">' + head
    + '<span class="small muted">Mỗi dòng raw trong kỳ hoặc vào bảng kê, hoặc bị loại có lý do. Bấm "Hỏi agent" để agent chỉ ra quy tắc và các dòng cụ thể.' + (b.agentName ? ' Agent dựng: ' + esc(b.agentName) + ' · lần ' + b.n + ' · ' + tshow(b.at) + '.' : '') + '</span>'
    + '<div class="g2" style="align-items:start">' + blocks + '</div>' + tail + '</section>';
}
function buildCard(s, X) {
  const b = s.build; const kt = acts(X.wf, 'ketoan') && ['draft', 'returned'].includes(s.status);
  if (!b) return s.plan ? '' : '<div class="alert small">Bảng kê này dựng theo cách cũ (máy lọc theo quy tắc cố định). Tải lên lại file bảng kê raw để agent dựng theo hồ sơ và mẫu của khách.</div>';
  const busyTxt = S.busy['raw' + s.id] || S.busy['build' + s.id];
  const inBtn = '<button class="btn sm" data-a="export" data-id="' + s.id + '" title="Đủ sheet, gồm sheet nội bộ CẢNH BÁO: để kiểm, không gửi khách">' + ic('down', 's') + 'Tải file nội bộ (để kiểm)</button>';
  const rawBtn = '<button class="btn sm" data-a="raw-dl" data-id="' + s.id + '"' + (S.busy['rdl' + s.id] ? ' disabled' : '') + ' title="' + (s.rawSource === 'uts' ? 'Lấy lại từ Beautiful đúng kỳ ' + dshow(s.from) + '–' + dshow(s.to) + ', 2 sheet Vé máy bay và Khách sạn' : 'Các dòng của kỳ từ file bảng kê raw đã tải tay (dòng giữ và dòng agent loại)') + '">' + ic('down', 's') + (S.busy['rdl' + s.id] ? 'Đang lấy raw…' : 'Tải file bảng kê raw') + '</button>';
  return '<div class="row" style="gap:8px">' + (!kt ? '<span class="small muted" style="flex:1">Muốn biết agent đã dựng thế nào (lọc, loại dòng, mẫu, skill) thì hỏi agent.</span>' + inBtn + rawBtn : '') + (kt ? '<span class="small muted" style="flex:1">Muốn biết agent đã dựng thế nào (lọc, loại dòng, mẫu, skill) thì hỏi agent.</span>' + inBtn + rawBtn + '<label class="btn sm" for="rawfile-re">Tải lên lại file bảng kê raw</label><input type="file" id="rawfile-re" multiple accept=".xlsx,.xls" hidden data-raw="' + s.id + '">' + '<label class="btn sm" for="allocfile-' + s.id + '" title="File khách ghi chi nhánh xuất hoá đơn (Xuất hd) và phòng ban (Charge to) theo booking. Không dựng lại bảng kê.">' + (((s.alloc || {}).rows || []).length ? 'Tải lại file phân bổ' : 'Tải file phân bổ') + '</label><input type="file" id="allocfile-' + s.id + '" accept=".xlsx,.xls" hidden data-raw="' + s.id + '">' + (S.raw[s.id] ? '<button class="btn sm ai" data-a="st-agentbuild" data-id="' + s.id + '"' + (S.busy['build' + s.id] ? ' disabled' : '') + '>' + ic('spark', 's') + (S.busy['build' + s.id] ? esc(S.busy['build' + s.id]) : 'Cho agent dựng lại') + '</button>' : '') : '') + '</div>'
    + (busyTxt ? '<div class="alert ai small">' + esc(busyTxt) + '</div>' : '') + (((s.alloc || {}).rows || []).length ? (() => { const m = allocOf(s); return '<div class="alert ' + (m && m.warn.length ? 'warn' : 'ok') + ' small">File phân bổ ' + esc((s.alloc.files || []).join(', ')) + ' · ' + s.alloc.rows.length + ' dòng' + (m ? ' · khớp ' + m.n.matched + ' · thiếu ' + m.n.missing + ' · thừa ' + m.n.extra + ' · khác ' + m.n.diff + (m.n.unassigned ? ' · chưa phân bổ đủ ' + m.n.unassigned : '') + (m.warn.length ? '. Chi tiết ở mục kiểm; file Excel nội bộ có sheet CẢNH BÁO (tự bỏ khi gửi khách).' : '. Khớp hoàn toàn với raw.') : '') + ' Xuất hd và Charge to lấy từ file này; số tiền luôn lấy từ raw.</div>'; })() : '');
  // eslint-disable-next-line no-unreachable
  const sm = b.summary || {}; const kk = (k, l) => { const x = sm[k]; if (!x || !x.used) return ''; return '<div class="col" style="gap:4px"><b class="small">' + l + '</b><span class="small">Trong kỳ ' + x.inPeriod + ' dòng · giữ ' + x.kept + ' · loại ' + (x.inPeriod - x.kept) + '</span>' + (x.excluded || []).map((e) => '<span class="small muted">− ' + esc(e.reason) + ': ' + e.n + ' dòng · ' + vnd(e.amount) + ' đ</span>').join('') + '</div>'; };
  const sheets = (((s.plan || {}).template || {}).sheets || []).map((sh) => Object.assign({ name: sh.sheet, source: sh.source, perGroup: sh.perGroup, groupBy: sh.groupBy, columns: Object.entries(sh.columns || (sh.blocks || []).reduce((a, b) => Object.assign(a, b.columns || {}), {})).map(([L, c]) => ({ header: L + (c.column ? ' ' + c.column : c.seq ? ' STT' : c.key ? ' ' + c.key : c.copy ? ' công thức mẫu' : '') })) }, sh.columns && !Array.isArray(sh.columns) ? {} : sh));
  return '<section class="card" style="border-color:var(--color-action-accent-primary)"><div class="row"><span class="av ai">AI</span><b>' + esc(b.agentName) + ' dựng bảng kê</b><span class="small muted">' + esc(b.model) + ' · lần ' + b.n + ' · ' + tshow(b.at) + ' · ' + (b.steps || 0) + ' lượt xem raw và chạy thử' + (b.fromPrev ? ' · dựa trên mẫu kỳ trước' : '') + '</span>'
    + (kt ? '<span class="sp"></span><label class="btn sm" for="rawfile-re">Tải lên lại file bảng kê raw</label><input type="file" id="rawfile-re" multiple accept=".xlsx,.xls" hidden data-raw="' + s.id + '">' + '<label class="btn sm" for="allocfile-' + s.id + '" title="File khách ghi chi nhánh xuất hoá đơn (Xuất hd) và phòng ban (Charge to) theo booking. Không dựng lại bảng kê.">' + (((s.alloc || {}).rows || []).length ? 'Tải lại file phân bổ' : 'Tải file phân bổ') + '</label><input type="file" id="allocfile-' + s.id + '" accept=".xlsx,.xls" hidden data-raw="' + s.id + '">' + (S.raw[s.id] ? '<button class="btn sm ai" data-a="st-agentbuild" data-id="' + s.id + '"' + (S.busy['build' + s.id] ? ' disabled' : '') + '>' + ic('spark', 's') + (S.busy['build' + s.id] ? esc(S.busy['build' + s.id]) : 'Cho agent dựng lại') + '</button>' : '') : '') + '</div>'
    + (S.busy['raw' + s.id] || S.busy['build' + s.id] ? '<div class="alert ai small">' + esc(S.busy['raw' + s.id] || S.busy['build' + s.id]) + '</div>' : '')
    + (((s.alloc || {}).rows || []).length ? (() => { const m = allocOf(s); return '<div class="alert ' + (m && m.warn.length ? 'warn' : 'ok') + ' small">File phân bổ ' + esc((s.alloc.files || []).join(', ')) + ' · ' + s.alloc.rows.length + ' dòng' + (m ? ' · khớp ' + m.n.matched + ' · thiếu ' + m.n.missing + ' · thừa ' + m.n.extra + ' · khác ' + m.n.diff + (m.n.unassigned ? ' · chưa phân bổ đủ ' + m.n.unassigned : '') + (m.warn.length ? '. Chi tiết ở mục kiểm; file Excel có sheet CẢNH BÁO (tự bỏ khi gửi khách).' : '. Khớp hoàn toàn với raw.') : '') + ' Xuất hd và Charge to lấy từ file này; số tiền luôn lấy từ raw.</div>'; })() : '')
    + (((s.plan || {}).template || {}).file ? '<div class="alert ok small">File gửi khách đổ vào file mẫu <b>' + esc(s.plan.template.file) + '</b>: giữ nguyên định dạng, phần đầu, dòng tổng và chữ ký của mẫu.</div>' : '<div class="alert warn small">Khách chưa có file mẫu Excel trong skill nên file xuất ra theo khuôn agent tự dựng. Thêm file mẫu .xlsx vào skill "Lập bảng kê theo khách" (nhóm Mẫu bảng kê) rồi cho agent dựng lại.</div>')
    + ((b.skills || []).length ? '<div class="row" style="gap:6px">' + b.skills.map((k) => '<a class="badge badge-accent" href="#skill-' + esc(k.id) + '">' + esc(k.name) + ' v' + esc(k.v) + ((k.refs || []).length ? ' · ' + esc(k.refs.map((x) => x.split('/').pop().replace(/\.md$/, '')).filter((x, i, a) => a.indexOf(x) === i).join(', ')) : '') + '</a>').join('') + '</div>' : '<div class="alert warn small">Agent chưa có skill lập bảng kê nên không có hồ sơ và mẫu của khách để theo. Gắn skill "Lập bảng kê theo khách" cho agent của Kế toán.</div>')
    + ((b.questions || []).length ? '<div class="alert warn small"><b>Cần người quyết</b>' + b.questions.map((q) => '<div class="row" style="gap:6px;align-items:flex-start"><span style="flex:1">· ' + esc(q) + '</span><button class="btn sm ghost" data-a="chat-q" data-t="' + esc('Agent hỏi: "' + q + '". Giải thích rõ hơn, nêu các lựa chọn, dòng liên quan và đề xuất của bạn.') + '">Hỏi agent</button></div>').join('') + '</div>' : '')
    + '<div class="g2">' + kk('flight', 'Vé máy bay') + kk('hotel', 'Khách sạn') + '</div>'
    + (sheets.length ? '<div class="col" style="gap:4px"><b class="small">Mẫu file agent dựng · ' + sheets.length + ' sheet</b>' + sheets.map((sh) => { const st2 = (sm.sheets || []).find((x) => x.name && sh.name && x.name === String(sh.name).slice(0, 31)); return '<span class="small">' + esc(sh.name) + ' <span class="muted">· ' + (sh.perGroup ? 'mỗi ' + esc(Object.values(sh.perGroup)[0] || 'nhóm') + ' một sheet' : sh.source === 'groups' ? 'đối chiếu theo nhóm' : sh.source === 'summary' ? 'tổng hợp theo ' + esc(Object.values(sh.groupBy || {})[0] || '') : sh.source === 'flight' ? 'vé' : 'khách sạn') + ' · ' + (sh.columns || []).length + ' cột' + (st2 ? ' · ' + st2.rows + ' dòng' : '') + '</span></span><span class="small muted" style="padding-left:12px">' + esc((sh.columns || []).map((c) => c.header).join(' · ')) + '</span>'; }).join('') + '</div>' : '')
    + (b.note ? '<details><summary class="small b">Ghi chú lập bảng kê của agent</summary><div class="small" style="white-space:pre-wrap;margin-top:6px">' + esc(b.note) + '</div></details>' : '')
    + '</section>';
}
/* nhóm máy kiểm: dùng ở khung Nộp (theo từng bước) và ở tab Kiểm tra */
/* ===== quy tắc máy kiểm theo khách: { id, check, label, kw: [từ khoá], desc, by, at } lưu ở contracts.cfg.ckRules ===== */
const ckSkipTxt = (X) => (X.ckSkip || []).length ? 'Quy tắc máy kiểm riêng của khách (kế toán thêm, ghi trong hồ sơ khách) đã bỏ qua: ' + X.ckSkip.map((x) => x.label + ' — ' + x.n + ' dòng: ' + (x.rule.desc || '') + (x.rule.kw && x.rule.kw.length ? ' (dòng có ' + x.rule.kw.join(', ') + ')' : '')).join('; ') + '. Xem quy tắc có hợp lý, có che lỗi thật không.\n' : '';
const ckRulesOf = (ct) => (((ct || {}).cfg || {}).ckRules || []).filter((r) => r && r.check);
const ckRowObj = (r, L) => { if (!r.id) return null; const i = +r.id.slice(1); return r.id[0] === 'f' ? (L.fullF || [])[i] : r.id[0] === 'h' ? (L.fullH || [])[i] : null; };
const ckRowTxt = (r, L) => { const o = ckRowObj(r, L); return C.norm((o ? Object.values(o).filter((v) => v != null && typeof v !== 'object').join(' ') : '') + ' ' + (r.why || '')); };
const ckRuleHit = (ru, r, L) => { const kw = (ru.kw || []).map((k) => C.norm(k)).filter(Boolean); if (!kw.length) return true; const t = ckRowTxt(r, L); return kw.some((k) => t.includes(k)); };
function ckSkipLine(s, X, kt) {
  if (!(X.ckSkip || []).length) return '';
  return '<div class="alert small"><div class="col" style="gap:4px;flex:1"><b>Quy tắc riêng của khách đã bỏ qua ' + X.ckSkip.reduce((a, x) => a + x.n, 0) + ' dòng</b>' + X.ckSkip.map((x) => '<div class="row" style="gap:8px;flex-wrap:wrap"><span style="flex:1;min-width:0">' + esc(x.label.replace(/\s*\(.*\)$/, '')) + ': <b>' + x.n + '</b> dòng · ' + esc(x.rule.desc || '') + (x.rule.kw && x.rule.kw.length ? ' <span class="muted">(dòng có: ' + esc(x.rule.kw.join(', ')) + ')</span>' : '') + ' <span class="muted">· ' + esc(pname(x.rule.by)) + ', ' + tshow(x.rule.at) + '</span></span>' + (kt ? '<button class="btn sm ghost" data-a="ckr-del" data-id="' + s.id + '" data-v="' + esc(x.rule.id) + '">Bỏ quy tắc</button>' : '') + '</div>').join('') + '</div></div>';
}
/* sau khi kế toán xử lý một nhóm: agent gợi ý mô tả quy tắc để lần sau không báo nữa, ghi vào hồ sơ khách trong skill */
function ckRuleBox(s, X, c) {
  const key = s.id + '|' + c.id; const P = (S.ckrProp || {})[key]; const busy = S.busy['ckr' + key];
  if (!S.draft['ckr-open-' + c.id] && !P) return '<div class="row small" style="gap:8px"><span class="muted" style="flex:1">Trường hợp này đúng với khách và sẽ lặp lại? Nhờ agent soạn quy tắc để lần sau máy kiểm không báo nữa, và ghi vào hồ sơ khách trong skill.</span><button class="btn sm ai" data-a="ckr-open" data-c="' + c.id + '">' + ic('spark', 's') + 'Soạn quy tắc cho lần sau</button></div>';
  if (!P) return '<div class="col" style="gap:6px;padding:8px;border:1px dashed var(--color-border-secondary);border-radius:8px"><span class="small"><b>Lần sau có cần báo trường hợp này không?</b> Mô tả quy tắc, agent soạn điều kiện nhận dòng và ghi vào hồ sơ khách.</span><textarea id="ckr-d-' + c.id + '" data-dk="ckr-d-' + c.id + '" rows="2" placeholder="Ví dụ: vé hoàn của khách này có số tiền âm là đúng, không phải lỗi">' + esc(S.draft['ckr-d-' + c.id] != null ? S.draft['ckr-d-' + c.id] : '') + '</textarea><div class="row" style="gap:6px"><button class="btn sm ghost" data-a="ckr-close" data-c="' + c.id + '">Không cần</button><span class="sp"></span><button class="btn sm ai" data-a="ckr-ask" data-id="' + s.id + '" data-c="' + c.id + '"' + (busy ? ' disabled' : '') + '>' + ic('spark', 's') + (busy ? 'Agent đang soạn…' : 'Agent soạn quy tắc') + '</button></div></div>';
  const kw = S.draft['ckr-kw-' + c.id] != null ? S.draft['ckr-kw-' + c.id] : (P.kw || []).join(', ');
  const ru = { kw: kw.split(',').map((x) => x.trim()).filter(Boolean) }; const n = c.rows.filter((r) => ckRuleHit(ru, r, X.L)).length;
  return '<div class="col" style="gap:6px;padding:8px;border:1px solid var(--color-action-accent-primary);border-radius:8px"><span class="small"><b>Agent đề xuất quy tắc</b> cho khách ' + esc(ctName(X.ct) || s.customerName || '') + '</span><span class="small">' + esc(P.desc) + '</span>'
    + '<label class="f small">Chỉ bỏ qua dòng có chữ (cách nhau dấu phẩy; để trống = mọi dòng của mục này)<input id="ckr-kw-' + c.id + '" data-dk="ckr-kw-' + c.id + '" value="' + esc(kw) + '"></label>'
    + '<span class="small">Khớp <b>' + n + '/' + c.rows.length + '</b> dòng của nhóm này' + (n < c.rows.length ? '; ' + (c.rows.length - n) + ' dòng còn lại vẫn báo' : '') + '.</span>'
    + (P.skill ? '<details class="small"><summary>Ghi vào hồ sơ khách trong skill</summary><div class="muted" style="white-space:pre-wrap;margin-top:4px">' + esc(P.skill) + '</div></details>' : '') + (P.note ? '<span class="small muted">' + esc(P.note) + '</span>' : '')
    + '<div class="row" style="gap:6px"><button class="btn sm ghost" data-a="ckr-drop" data-id="' + s.id + '" data-c="' + c.id + '">Bỏ đề xuất</button><span class="sp"></span><button class="btn sm pri" data-a="ckr-apply" data-id="' + s.id + '" data-c="' + c.id + '">Áp dụng cho khách này</button></div></div>';
}
function ckGroup(s, X, c, kt) {
  const open = c.rows.filter((r) => r.id && !X.rn[r.id]).length; const ack = (s.acks || {})[c.id]; const ex = S.draft['ck-open'] === c.id;
  return '<div class="card flat" style="gap:8px;padding:10px 12px"><div class="row" style="gap:8px;flex-wrap:nowrap;align-items:center">' + tag(c.sev === 'error' ? 'Lỗi' : 'Cảnh báo', c.sev === 'error' ? 'err' : 'warn') + '<b class="small" style="flex:1;min-width:0">' + esc(c.label) + '</b><span class="small" style="flex:none;white-space:nowrap">' + c.rows.length + ' dòng' + (open !== c.rows.length ? ' · còn ' + open + ' chưa xử lý' : '') + '</span>'
    + (ack ? tag(c.sev === 'error' ? 'Đã xử lý' : 'Đã xác nhận', 'ok') + (ack.note ? '<span class="small muted" style="max-width:220px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap" title="' + esc(ack.note) + '">' + esc(ack.note) + '</span>' : '') : (kt && (c.sev !== 'error' || open) ? '<button class="btn sm" style="flex:none" data-a="ack" data-id="' + s.id + '" data-c="' + c.id + '"' + (c.sev === 'error' ? ' data-e="1"' : '') + '>' + (c.sev === 'error' ? 'Đã xử lý' : 'Đã xem') + '</button>' : '')) + '<button class="btn sm ghost" style="flex:none" data-a="ck-open" data-v="' + c.id + '">' + (ex ? 'Thu gọn' : 'Xem dòng') + '</button></div>'
    + (ex ? '<div class="tw" style="max-height:320px;overflow:auto"><table><tbody>' + c.rows.slice(0, 60).map((r) => rowBrief(s, X, r, false)).join('') + '</tbody></table></div>' + (c.rows.length > 60 ? '<span class="small muted">Hiện 60 / ' + c.rows.length + ' dòng</span>' : '') : '')
    + (kt && ack && c.id !== 'handoff' ? ckRuleBox(s, X, c) : '') + '</div>';
}
const ckList = (s, X, sev, kt) => X.checks.filter((c) => !sev || c.sev === sev).map((c) => ckGroup(s, X, c, kt)).join('') || (sev ? '' : '<div class="alert ok">Máy kiểm không thấy lỗi hay cảnh báo nào.</div>');

/* mô tả ngắn mỗi thẻ ở tab Kiểm tra: thẻ để làm gì + vai đang làm cần làm gì (mỗi vai một việc) */
const HINTS = {
  may: ['Quy tắc tự động (không dùng AI) soát từng dòng: dòng trùng, số tiền âm hoặc 0, thiếu số hoá đơn, thiếu phòng ban, vượt định mức theo hợp đồng.',
    { ketoan: 'Xử lý hết Lỗi (loại dòng, hoặc giữ kèm lý do) và bấm "Xác nhận đã xem" từng nhóm Cảnh báo. Làm ngay trong khung Nộp ở trên.', duyet: 'Xem kế toán xử lý lỗi và cảnh báo có hợp lý không (dòng đã loại, lý do giữ). Không cần thao tác; thấy sai thì Trả về kèm lý do.', khac: 'Chỉ để xem.' }],
  agent: ['Agent của từng vai đọc bảng kê, hợp đồng và skill rồi nêu phát hiện. Agent chỉ đề xuất, người quyết.',
    { ketoan: 'Cho agent kế toán rà trước khi nộp, rồi bấm Đồng ý hoặc Không đồng ý từng phát hiện.', duyet: 'Đọc kết luận agent ở bước của bạn, Đồng ý hoặc Không đồng ý từng phát hiện, rồi Duyệt hoặc Trả về.', khac: 'Chỉ để xem kết luận các agent.' }],
  recon: ['Dòng của khách trong file bảng kê raw, trừ từng nhóm agent loại theo quy tắc hợp đồng, ra đúng bảng kê. "Khớp" là cộng trừ ra đúng tổng.',
    { ketoan: 'Kiểm lý do loại có đúng hợp đồng không; không đồng ý thì "Đưa lại" dòng ở tab Chi tiết bảng kê.', duyet: 'Xem số dòng loại và lý do; nghi ngờ thì bấm "Hỏi agent".', khac: 'Chỉ để xem.' }],
  prc: ['Phí dịch vụ và chiết khấu kỳ này tính theo biểu phí trong hợp đồng, so với phí trên file bảng kê raw.',
    { ketoan: 'Phí lệch thì xem dòng khác file bảng kê raw ở tab Chi tiết bảng kê, hoặc sửa biểu phí ở trang hợp đồng.', duyet: 'Xem phí và chiết khấu kỳ này đã đúng hợp đồng chưa.', khac: 'Chỉ để xem.' }],
  changes: ['Những gì kế toán đã sửa so với file bảng kê raw: sửa dòng, đưa lại dòng agent loại, tải file bảng kê raw hay bảng kê Excel đã sửa.',
    { ketoan: 'Sửa ở khung Nộp phía trên.', duyet: 'Kiểm từng thay đổi có lý do hợp lý không; không hợp lý thì Trả về.', khac: 'Chỉ để xem.' }],
};
function hintOf(k, s) {
  const H = HINTS[k]; if (!H) return ''; const wf = wfOf(s.wf) || {}; const r = S.acting;
  const who = r === 'ketoan' && canAct(wf, 'ketoan') ? 'ketoan' : r && r !== 'admin' && canAct(wf, r) ? 'duyet' : 'khac';
  return '<div class="hint"><span>' + esc(H[0]) + '</span><span><b>' + esc(RNAME[r] || 'Bạn') + ':</b> ' + esc(H[1][who]) + '</span></div>';
}
function stChecks(s, X) {
  const wf = X.wf; const kt = acts(wf, 'ketoan') && ['draft', 'returned'].includes(s.status);
  const notes = s.notes || {};
  const info = s.build ? (s.files ? '<div class="small muted">Tệp raw: ' + esc(Object.values(s.files).join(', ')) + '</div>' : '') : '<div class="alert ok small">Đã tự xử lý khi dựng: ' + (notes.flightCancelled || 0) + ' dòng vé và ' + (notes.hotelCancelled || 0) + ' dòng phòng huỷ bị bỏ; ' + ((notes.refundGroups || []).length) + ' vé hoàn đã bù trừ hết (' + vnd((notes.refundGroups || []).reduce((a, g) => a + g.gross, 0)) + ' đ không tính). Tệp: ' + esc(Object.values(s.files || {}).join(', ')) + '.</div>';
  const cks = (kt ? '<div class="alert small">Máy kiểm đã nằm ngay trong khung Nộp ở trên (mục lỗi và cảnh báo). Ở đây chỉ để xem lại.</div>' : '') + ckList(s, X, null, kt);
  const roleNow = ['draft', 'returned'].includes(s.status) ? 'ketoan' : atRole(s);
  const reviews = reviewsCompact(s, X, roleNow);
  const reviewsOld = ROLES.map((r) => { const rv = (s.reviews || {})[r.id]; if (!rv) return ''; return '<section class="card" style="border-color:var(--color-action-accent-primary)"><div class="row"><span class="av ai">AI</span><b>' + (rv.agentId ? '<a href="#agent-' + esc(rv.agentId) + '">' + esc(rv.agentName || r.agent) + '</a>' : esc(r.agent)) + '</b><span class="small muted">' + esc(rv.model) + ' · ' + tshow(rv.at) + '</span></div>' + ((rv.skills || []).length ? '<div class="row" style="gap:6px">' + rv.skills.map((k) => '<a class="badge badge-accent" href="#skill-' + esc(k.id) + '"' + ((k.refs || []).length ? ' title="Tài liệu theo khách: ' + esc(k.refs.join(', ')) + '"' : '') + '>' + esc(k.name) + ' v' + esc(k.v) + ((k.refs || []).length ? ' · ' + esc(k.refs.map((x) => x.split('/').pop().replace(/\.md$/, '')).filter((x, i, a) => a.indexOf(x) === i).join(', ')) : '') + '</a>').join('') + '</div>' : '') + '<p style="margin:0">' + esc(rv.summary) + '</p>'
    + (rv.findings || []).map((f, i) => { const dcs = f.decision; return '<div class="alert ' + (f.severity === 'high' ? 'err' : f.severity === 'medium' ? 'warn' : '') + '"><b>' + esc(f.title) + '</b> ' + esc(f.detail || '') + (f.rowIds && f.rowIds.length ? '<div class="small muted">Dòng: ' + esc(f.rowIds.slice(0, 12).join(', ')) + '</div>' : '') + (f.action === 'exclude' ? '<div class="small">Agent đề xuất: loại các dòng này khỏi bảng kê</div>' : '')
      + (dcs ? '<div class="small">' + tag(dcs.v === 'agree' ? 'Đồng ý' : 'Không đồng ý', dcs.v === 'agree' ? 'ok' : 'warn') + ' ' + esc(pname(dcs.by)) + (dcs.note ? ': ' + esc(dcs.note) : '') + '</div>' : (acts(wf, r.id) && roleNow === r.id ? '<div class="row" style="margin-top:6px"><button class="btn sm" data-a="dec" data-id="' + s.id + '" data-r="' + r.id + '" data-i="' + i + '" data-v="agree">Đồng ý' + (f.action === 'exclude' ? ' và loại dòng' : '') + '</button><button class="btn sm" data-a="dec" data-id="' + s.id + '" data-r="' + r.id + '" data-i="' + i + '" data-v="disagree">Không đồng ý</button></div>' : '')) + '</div>'; }).join('') + '</section>'; }).join('');
  const m = roleNow && agentOf(wf, roleNow);
  const runBtn = roleNow && acts(wf, roleNow) && m ? '<button class="btn ai" data-a="review" data-id="' + s.id + '" data-r="' + roleNow + '"' + (S.busy['rv' + s.id] ? ' disabled' : '') + '>' + ic('spark', 's') + '' + (S.busy['rv' + s.id] ? 'Agent đang rà…' : ((s.reviews || {})[roleNow] ? 'Cho ' + RNAME[roleNow] + ' agent rà lại' : 'Cho agent của ' + RNAME[roleNow] + ' rà soát')) + '</button>' : '';
  /* thẻ Máy kiểm riêng đã bỏ: kế toán xử lý trong khung Nộp, người duyệt lọc theo mục máy kiểm ở Chi tiết bảng kê */
  void cks;
  /* nút cho agent rà và các phát hiện đã nằm trong khung Nộp (kế toán) và khung duyệt (cấp duyệt): bỏ thẻ "Agent rà soát" riêng; vẫn hiện kết quả rà của các vai trước để đọc lại */
  void runBtn;
  return info + (kt ? '' : ckSkipLine(s, X, false)) + (reviews ? '<div><div class="col" style="gap:16px">' + reviews + '</div></div>' : '');
}
function rowBrief(s, X, r, kt) {
  if (!r.id) return '<tr><td>' + esc(r.why) + '</td></tr>';
  const isF = r.id[0] === 'f'; const i = +r.id.slice(1); const row = (isF ? X.L.flights : X.L.hotels)[i] || []; const I = isF ? C.FI : C.HI;
  const n = X.rn[r.id];
  return '<tr class="' + (n && n.act === 'exclude' ? 'x' : '') + '"><td class="mono">' + esc(r.id) + '</td><td>' + esc(row[I['Họ và tên Khách']] || '') + '<div class="small muted">' + esc(isF ? row[I['Tên dịch vụ (Hành trình)']] : row[I['Tên khách sạn']]) + ' · ' + esc(row[I['Ngày giao dịch']]) + '</div></td><td class="small">' + esc(r.why) + '</td><td class="n">' + vnd(C.num(row[I['Tổng thành tiền']])) + '</td><td>' + (n ? tag(n.act === 'exclude' ? 'Đã loại' : 'Giữ', n.act === 'exclude' ? 'err' : 'ok') + '<div class="small muted">' + esc(n.note || '') + '</div>' + (kt ? '<button class="btn sm ghost" data-a="row-undo" data-id="' + s.id + '" data-row="' + r.id + '">Hoàn tác</button>' : '') : (kt ? '<div class="row" style="gap:4px"><button class="btn sm" data-a="row-ex" data-id="' + s.id + '" data-row="' + r.id + '">Loại</button><button class="btn sm" data-a="row-keep" data-id="' + s.id + '" data-row="' + r.id + '">Giữ</button></div>' : '')) + '</td></tr>';
}
/* so một dòng bảng kê với dòng raw gốc: thành tiền, phí dịch vụ theo hợp đồng so với phí trên raw, các cột khác, dòng bị loại */
function rowDiff(X, kind, i, cols, R) {
  const rows = kind === 'f' ? X.L.flights : X.L.hotels; const I = kind === 'f' ? C.FI : C.HI; const r = rows[i]; const L0 = X.L0 || X.L; const o = ((kind === 'f' ? L0.fullF : L0.fullH) || [])[i]; const id = kind + i;
  const out = []; const n = X.rn[id]; const ed = (((X.s || {}).edits || {}).rows || {})[id]; const rs = (X.L.restoredIds || {})[id];
  if (rs) out.push({ f: 'Dòng', a: 'Agent loại khi dựng: ' + (rs.reason || ''), b: 'Đưa lại vào bảng kê', why: 'Kế toán ' + pname(rs.by) + (rs.note ? ': ' + rs.note : ''), restored: rs.x });
  if (n && n.act === 'exclude') out.push({ f: 'Dòng', a: 'Có trong raw', b: 'Loại khỏi bảng kê', why: (n.note || '') + ' · ' + pname(n.by) });
  if (!o) return out;
  cols.forEach(([c]) => { if (!(c in o)) return; const a = o[c], b = r[I[c]]; const num = c === 'Tổng thành tiền' || c === 'Số lượng đêm';
    if (num ? Math.abs(C.num(a) - C.num(b)) >= 1 : String(a == null ? '' : a).trim() !== String(b == null ? '' : b).trim()) out.push({ f: c, a: num ? vnd(C.num(a)) : String(a == null ? '' : a), b: num ? vnd(C.num(b)) : String(b == null ? '' : b), why: ed && ed.f && c in ed.f ? 'Kế toán ' + pname(ed.by) + ' sửa' + (ed.note ? ': ' + ed.note : '') : c === 'Tổng thành tiền' ? 'Agent lấy theo cột tiền trong kế hoạch dựng (quy tắc mẫu bảng kê của khách)' : 'Chuẩn hoá khi dựng bảng kê', byKt: !!(ed && ed.f && c in ed.f) }); });
  if (o.__feeFix) { out.push({ f: 'Phí dịch vụ', a: vnd(o.__feeFix.from), b: vnd(o.__feeFix.to), why: 'Mức riêng của vùng: ' + o.__feeFix.rule + ' (Beautiful chưa tách vùng)' }); return out; }
  const rf = o['Tổng phí dịch vụ']; const cf = R && R.rowFee ? R.rowFee[id] : null;
  if (cf && rf != null && rf !== '' && Math.abs(C.num(rf) - cf.fee) >= 1) out.push({ f: 'Phí dịch vụ', a: vnd(C.num(rf)), b: vnd(cf.fee), why: 'Theo hợp đồng: ' + cf.rule });
  return out;
}
/* đủ số liệu booking của dòng (từ file bảng kê raw) để kiểm: trạng thái, đơn giá, thành tiền, phí, chiết khấu, người thanh toán, mã… */
const BK_KEYS = ['Trạng thái', 'Mã giao dịch', 'Mã giao dịch (Chiều đi)', 'Mã giao dịch (Chiều về)', 'Số vé', 'Trip ID', 'Tên chuyến đi', 'Người đặt dịch vụ', 'Người duyệt chuyến đi', 'Chức danh hành khách', 'Cost center', 'Hạng phòng', 'Hạng vé', 'Ngày checkin/Ngày đi', 'Ngày checkout/Ngày về', 'Đơn giá', 'Hạn mức policy/phòng/đêm (đã VAT)', 'Số lượng', 'Số lượng phòng', 'Số lượng đêm', 'Thành tiền chưa VAT', 'VAT', 'Thành tiền', 'Thành tiền (đã VAT)', 'Phí dịch vụ chưa VAT', 'VAT phí dịch vụ', 'Tổng phí dịch vụ', 'Tổng tiền chiết khấu', 'Tổng thành tiền', 'Người thanh toán', 'Cá nhân thanh toán', 'Số hóa đơn', 'Link hóa đơn', 'Ghi chú'];
const BK_NUM = /Đơn giá|Hạn mức|Thành tiền|VAT|phí|chiết khấu|thanh toán$/i;
function bookingInfo(X, kind, i) {
  const L0 = X.L0 || X.L; const o = ((kind === 'f' ? L0.fullF : L0.fullH) || [])[i] || ((kind === 'f' ? X.L.fullF : X.L.fullH) || [])[i]; if (!o) return '';
  const kv = BK_KEYS.filter((k) => o[k] != null && o[k] !== '').map((k) => '<div class="kv"><span class="muted">' + esc(k) + '</span><b' + (BK_NUM.test(k) && typeof o[k] === 'number' ? ' class="mono"' : '') + '>' + (k === 'Link hóa đơn' ? '<a href="' + esc(o[k]) + '" target="_blank" rel="noopener">Mở hoá đơn</a>' : esc(BK_NUM.test(k) && k !== 'Người thanh toán' && typeof o[k] === 'number' ? vnd(o[k]) : o[k])) + '</b></div>').join('');
  return '<details open class="small" style="margin-bottom:6px"><summary style="cursor:pointer"><b>Thông tin booking (file bảng kê raw)</b></summary><div class="kvgrid">' + kv + '</div></details>';
}
function stLines(s, X, kind) {
  /* chỉ xem: kế toán sửa bảng kê bằng file Excel (khung Nộp), không sửa hay loại dòng trên giao diện */
  const rows = kind === 'f' ? X.L.flights : X.L.hotels; const I = kind === 'f' ? C.FI : C.HI; const kt = false;
  const q = C.norm(S.draft['lq-' + kind] || ''); const pg = +(S.draft['lp-' + kind] || 0); const onlyD = !!S.draft['ld-' + kind];
  const cols = kind === 'f' ? [['Ngày giao dịch', ''], ['Họ và tên Khách', ''], ['Phòng ban', ''], ['Tên dịch vụ (Hành trình)', ''], ['Mã giao dịch (Chiều đi)', ''], ['Số vé', ''], ['Hạng ghế chuyến đi', ''], ['Số hóa đơn', ''], ['Ghi chú', ''], ['Tổng thành tiền', 'n']] : [['Ngày giao dịch', ''], ['Mã giao dịch', ''], ['Họ và tên Khách', ''], ['Phòng ban', ''], ['Tên khách sạn', ''], ['Ngày checkin/Ngày đi', ''], ['Ngày checkout/Ngày về', ''], ['Số lượng đêm', 'n'], ['Số hóa đơn', ''], ['Tổng thành tiền', 'n']];
  let R = null; try { R = pricingCalc(stPricing(s, X.ct), X.L, X.ex); } catch (e) { R = null; }
  const DF = rows.map((r, i) => rowDiff(X, kind, i, cols, R)); const nDiff = DF.filter((d) => d.length).length;
  /* máy kiểm theo dòng: lọc theo từng mục, cột "Máy kiểm" ghi mục dòng đó dính */
  const CK = {}, CKR = {}; (X.checks || []).forEach((c) => c.rows.forEach((r) => { if (r.id && r.id[0] === kind) { (CK[r.id] = CK[r.id] || []).push(c); (CKR[r.id] = CKR[r.id] || []).push({ c, r }); } }));
  const ckHere = (X.checks || []).filter((c) => c.rows.some((r) => r.id && r.id[0] === kind));
  const lf = S.draft['lf-' + kind] || (onlyD ? 'diff' : '');
  const pass = (i) => !lf || (lf === 'diff' ? DF[i].length : (CK[kind + i] || []).some((c) => c.id === lf));
  const idx = rows.map((r, i) => i).filter((i) => pass(i) && (!q || C.norm(rows[i].join(' ')).includes(q)));
  const view = idx.slice(pg * 50, pg * 50 + 50);
  const sm = ((s.build || {}).summary || {})[kind === 'f' ? 'flight' : 'hotel'] || {}; const exR = sm.excluded || []; const exN = exR.reduce((a, e) => a + e.n, 0);
  const tr = (i) => { const id = kind + i; const n = X.rn[id]; const d = DF[i]; const open = S.draft['lx-' + id];
    return '<tr class="click' + (n && n.act === 'exclude' ? ' x' : '') + (d.length ? ' diffrow' : '') + '" data-a="tg" data-k="lx-' + id + '" aria-expanded="' + !!open + '"><td class="mono small">' + id + '</td><td class="small">' + (d.length ? tag(d.length === 1 ? d[0].f : d.length + ' thay đổi', 'warn') : '<span class="muted">Như file bảng kê raw</span>') + '</td><td class="small" style="min-width:180px;max-width:260px">' + (CK[id] || []).map((c) => '<div class="row" style="gap:6px;flex-wrap:nowrap;align-items:flex-start;margin-bottom:2px" title="' + esc(c.label) + '"><span style="flex:none">' + tag(c.sev === 'error' ? 'Lỗi' : 'Cảnh báo', c.sev === 'error' ? 'err' : 'warn') + '</span><span style="white-space:normal;min-width:0">' + esc(c.label.length > 60 ? c.label.slice(0, 58) + '…' : c.label) + '</span></div>').join('') + '</td>' + cols.map(([c, nn]) => { const ch = d.some((x) => x.f === c); return '<td class="' + nn + (ch ? ' diffcell' : '') + '">' + esc(c === 'Tổng thành tiền' ? vnd(C.num(rows[i][I[c]])) : rows[i][I[c]]) + '</td>'; }).join('')
      + '<td>' + (n ? tag(n.act === 'exclude' ? 'Đã loại' : 'Giữ', n.act === 'exclude' ? 'err' : 'ok') : '') + '</td></tr>'
      + (open ? '<tr class="diffdet"><td></td><td colspan="' + (cols.length + 3) + '">' + bookingInfo(X, kind, i) + (d.length ? '<table class="mini"><thead><tr><th>Mục</th><th>File bảng kê raw (trước)</th><th>Bảng kê (sau)</th><th>Vì sao</th></tr></thead><tbody>' + d.map((x) => '<tr><td><b>' + esc(x.f) + '</b></td><td class="mono">' + esc(x.a) + '</td><td class="mono"><b>' + esc(x.b) + '</b></td><td class="small">' + esc(x.why) + '</td></tr>').join('') + '</tbody></table>' : ((CKR[id] || []).length ? '<span class="small muted">Số liệu giữ nguyên như file bảng kê raw.</span>' : '<span class="small muted">Dòng này giữ nguyên như file bảng kê raw.</span>'))
        + ((CKR[id] || []).length ? '<div class="col" style="gap:4px;margin-top:6px">' + CKR[id].map(({ c, r }) => { const ack = (s.acks || {})[c.id]; const done = X.rn[id]; return '<div class="row small" style="gap:8px;flex-wrap:wrap">' + tag(c.sev === 'error' ? 'Lỗi' : 'Cảnh báo', c.sev === 'error' ? 'err' : 'warn') + '<span style="flex:0 1 auto;max-width:640px"><b>' + esc(c.label) + '</b>' + (r.why ? ' · ' + esc(r.why) : '') + '</span>'
          + (c.sev === 'error' ? (done ? tag(done.act === 'exclude' ? 'Đã loại' : 'Đã giữ', done.act === 'exclude' ? 'err' : 'ok') + ' <span class="muted">' + esc(done.note || '') + '</span>' : kt ? '<button class="btn sm" data-a="row-keep" data-id="' + s.id + '" data-row="' + id + '" title="Dòng đúng, giữ trong bảng kê kèm lý do">Giữ kèm lý do</button>' : '') : (ack ? tag('Đã xác nhận nhóm này', 'ok') : kt ? '<button class="btn sm" data-a="ack" data-id="' + s.id + '" data-c="' + c.id + '" title="Xác nhận cả nhóm cảnh báo này">Xác nhận đã xem</button>' : '')) + '</div>'; }).join('') + '</div>' : '')
        + (kt ? '<div class="row" style="gap:6px;margin-top:6px">' + (d.some((x) => x.restored) ? '<button class="btn sm" data-a="row-unrestore" data-id="' + s.id + '" data-x="' + esc(d.find((x) => x.restored).restored) + '">Bỏ, để agent loại như cũ</button>' : '<button class="btn sm" data-a="row-edit" data-id="' + s.id + '" data-row="' + id + '">Sửa dòng</button>' + (n && n.act === 'exclude' ? '<button class="btn sm ghost" data-a="row-undo" data-id="' + s.id + '" data-row="' + id + '">Bỏ loại</button>' : '<button class="btn sm ghost dan" data-a="row-ex" data-id="' + s.id + '" data-row="' + id + '">Loại dòng</button>')) + (d.some((x) => !x.restored && x.f !== 'Dòng') ? '<button class="btn sm ghost" data-a="row-raw" data-id="' + s.id + '" data-row="' + id + '" title="Bỏ mọi thay đổi của agent và kế toán ở dòng này, dùng đúng số của file bảng kê raw">Về đúng như file bảng kê raw</button>' : '') + '</div>' : '') + '</td></tr>' : ''); };
  /* dòng raw bị loại khi dựng: chỉ hiện trên giao diện, không có trong file bảng kê tải về hay gửi khách */
  const XR = (kind === 'f' ? X.L.exF : X.L.exH) || []; const xOpen = S.draft['lxr-' + kind]; const xr = S.draft['lxrr-' + kind] || '';
  const xcols = cols.filter(([c]) => XR.some((o) => o[c] != null && o[c] !== ''));
  const xList = XR.map((o, i) => [o, i]).filter(([o]) => !xr || o.__lyDo === xr);
  const exBox = exN ? '<section class="card" style="gap:8px;border-color:var(--color-border-warning,#f0c36d)"><div class="row" style="gap:8px">' + ic('info', 's') + '<span style="flex:1"><b>' + exN + ' dòng của file bảng kê raw bị agent loại theo quy tắc khi dựng</b> (không có trong bảng kê): ' + esc(exR.map((e) => e.reason + ' (' + e.n + ')').join('; ')) + '</span>'
      + (XR.length ? '<button class="btn sm" data-a="tg" data-k="lxr-' + kind + '" aria-expanded="' + !!xOpen + '">' + (xOpen ? 'Ẩn' : 'Xem từng dòng') + '</button>' : '<a class="btn sm ghost" href="#st-' + s.id + '-kiemtra">Xem đối chiếu</a>') + '</div>'
      + (!XR.length ? '<span class="small muted">Bảng kê này dựng trước khi có lưu dòng bị loại. Tải lên lại file bảng kê raw để agent dựng lại và xem từng dòng.</span>' : '')
      + (xOpen && XR.length ? '<span class="small muted">Chỉ để kiểm tra trên giao diện; file bảng kê tải về và gửi khách không có các dòng này.</span>'
        + (exR.length > 1 ? '<div class="pill-btns">' + [['', 'Tất cả ' + XR.length]].concat(exR.map((e) => [e.reason, e.reason + ' ' + e.n])).map(([v, l]) => '<button data-a="lxrr" data-k="' + kind + '" data-v="' + esc(v) + '" class="' + (xr === v ? 'on' : '') + '">' + esc(l) + '</button>').join('') + '</div>' : '')
        + '<div class="tw" style="max-height:420px;overflow:auto"><table><thead><tr><th>#</th><th>Lý do loại</th>' + xcols.map(([c, n]) => '<th class="' + n + '">' + esc(c) + '</th>').join('') + '<th></th></tr></thead><tbody>'
        + xList.slice(0, 300).map(([o, i]) => { const rid = 'x' + kind + i; const back = ((s.edits || {}).restore || {})[rid]; return '<tr class="x0"><td class="mono small">x' + (i + 1) + '</td><td class="small">' + tag(o.__lyDo || 'Loại', 'err') + '</td>' + xcols.map(([c, n]) => '<td class="' + n + '">' + esc(c === 'Tổng thành tiền' ? vnd(C.num(o[c])) : (o[c] == null ? '' : o[c])) + '</td>').join('') + '<td>' + (back ? tag('Đã đưa lại', 'ok') + (kt ? ' <button class="btn sm ghost" data-a="row-unrestore" data-id="' + s.id + '" data-x="' + rid + '">Bỏ</button>' : '') : kt ? '<button class="btn sm" data-a="row-restore" data-id="' + s.id + '" data-x="' + rid + '" title="Không đồng ý agent loại dòng này: đưa lại vào bảng kê">Đưa lại</button>' : '') + '</td></tr>'; }).join('') + '</tbody></table></div>' + (xList.length > 300 ? '<span class="small muted">Hiện 300 / ' + xList.length + ' dòng.</span>' : '') : '') + '</section>' : '';
  return exBox
    + '<section class="card"><div class="row" style="gap:10px;flex-wrap:wrap"><input type="search" id="lq-' + kind + '" data-lq="' + kind + '" placeholder="Tìm tên, phòng ban, số vé…" value="' + esc(S.draft['lq-' + kind] || '') + '" style="max-width:320px">'
    + '<span class="small muted sp">' + idx.length + ' / ' + rows.length + ' dòng</span></div>'
    + '<div class="row" style="gap:6px;flex-wrap:wrap"><span class="small muted">Lọc:</span><div class="pill-btns">' + [['', 'Tất cả ' + rows.length], ['diff', 'Khác file bảng kê raw ' + nDiff]].concat(ckHere.map((c) => [c.id, (c.sev === 'error' ? 'Lỗi ' : 'Cảnh báo ') + c.rows.filter((r) => r.id && r.id[0] === kind).length + ' · ' + c.label])).map(([v, l]) => '<button data-a="lf" data-k="' + kind + '" data-v="' + esc(v) + '" class="' + (lf === v ? 'on' : '') + '" title="' + esc(l) + '">' + esc(l.length > 48 ? l.slice(0, 46) + '…' : l) + '</button>').join('') + '</div></div>'
    + '<div class="tw"><table><thead><tr><th>#</th><th>So với file bảng kê raw</th><th style="min-width:240px">Máy kiểm</th>' + cols.map(([c, n]) => '<th class="' + n + '">' + esc(c) + '</th>').join('') + '<th></th></tr></thead><tbody>'
    + (view.map(tr).join('') || '<tr><td colspan="' + (cols.length + 4) + '" class="muted small">' + (lf ? 'Không có dòng nào trong mục lọc này.' : 'Không có dòng khớp.') + '</td></tr>') + '</tbody></table></div>'
    + '<div class="row"><button class="btn sm" data-a="lp" data-k="' + kind + '" data-v="' + Math.max(0, pg - 1) + '"' + (pg ? '' : ' disabled') + '>Trước</button><span class="small">Trang ' + (pg + 1) + ' / ' + Math.max(1, Math.ceil(idx.length / 50)) + '</span><button class="btn sm" data-a="lp" data-k="' + kind + '" data-v="' + (pg + 1) + '"' + ((pg + 1) * 50 < idx.length ? '' : ' disabled') + '>Sau</button></div></section>';
}
/* bị trả về: ghi rõ bước, vai trò, ai trả về (người hay agent), lúc nào, lý do */
const stepCode = (wf, role) => { let code = ''; for (const g of stagesOf(wf)) { const i = g.steps.findIndex((b) => b.role === role && (b.approval || g.num !== 3)); if (i >= 0 && (g.num === 3 || !code)) { code = codeOf(g, i); if (g.num === 3) break; } } return code; };
function retBanner(a, note, wf) {
  if (!a) return '<div class="alert err"><b>Bị trả về:</b> ' + esc(note) + '</div>';
  const code = (stepCode(wf, a.role) ? stepCode(wf, a.role) + ' ' : '');
  const who = a.agentId && !a.uid ? 'agent ' + ((S.agents.find((x) => x.id === a.agentId) || {}).name || '') : /^agent/.test(a.act || '') ? (a.agentName || 'agent') : pname(a.uid);
  return '<div class="alert err"><b>Bị trả về ở bước ' + esc(code + (RNAME[a.role] || a.role || '')) + '</b> · ' + esc(who) + ' · ' + tshow(a.at) + '<div style="margin-top:4px;white-space:pre-line"><b>Lý do:</b> ' + esc(note) + '</div></div>';
}
/* kế toán sửa bảng kê bằng Excel ở một chỗ: tải về (đủ sheet, có CẢNH BÁO) → sửa → tải lên; giao diện không sửa, loại dòng */
function ktExcelBox(s, X) {
  const c = ktChanges(s, X); const mf = s.manualFile; const ho = handoffOf(s);
  const row = (n, t, b) => '<div class="row fixrow" style="gap:10px;flex-wrap:wrap"><span class="badge" style="flex:none">' + n + '</span><b class="small" style="min-width:150px">' + t + '</b>' + b + '</div>';
  return '<div class="col fixbox" style="gap:0;border:1px solid var(--color-border-secondary);border-radius:10px">'
    + row(1, 'Tải bảng kê về', '<button class="btn sm" data-a="export" data-id="' + s.id + '">' + ic('down', 's') + 'Tải bảng kê về (có sheet CẢNH BÁO)</button><span class="small muted">dòng lỗi tô đỏ, cảnh báo tô vàng, cột cuối ghi chú cụ thể; sheet CẢNH BÁO liệt kê lại tất cả</span>')
    + row(2, 'Sửa trong Excel', '<span class="small muted">sửa số, xoá dòng sai, thêm ghi chú' + (ho ? '; gửi ' + esc(ho.who) + ' điền ' + esc(ho.cols) : '') + '. Không sửa gì thì bỏ qua bước 3.</span>')
    + row(3, 'Tải lên bản đã sửa', '<label class="btn sm' + (mf ? '' : ' pri') + '" style="cursor:pointer">' + ic('upload', 's') + (mf ? 'Tải lên lại' : 'Tải lên bảng kê đã sửa') + '<input type="file" accept=".xlsx" hidden data-mfile="' + s.id + '"></label>'
      + (mf ? '<span class="small">' + tag('Đã tải lên', 'ok') + ' ' + esc(mf.name) + ' · khác bản hệ thống ' + (mf.n || 0) + ' ô · ' + tshow(mf.at) + (mf.cleaned ? ' · đã tự bỏ màu và cột kiểm tra' : '') + (mf.handoff ? ' · thiếu giá ' + mf.handoff.missing.length + ', ngoài mức ' + mf.handoff.out.length : '') + '</span><a class="btn sm ghost" href="/_blob/' + esc(mf.assetId) + '" target="_blank" rel="noopener">Mở</a><button class="btn sm ghost" data-a="mf-drop" data-id="' + s.id + '">Bỏ, dùng bản hệ thống</button>' : '<span class="small muted">agent tự rà lại các ô bạn sửa; file này dùng để gửi khách</span>'))
    + '</div>'
    + '<span class="small muted" style="margin-top:6px">' + (c.exN ? 'Agent đã loại ' + c.exN + ' dòng của file bảng kê raw khi dựng (lý do từng dòng ở tab Chi tiết bảng kê). ' : '') + 'Dữ liệu gốc sai? <label class="lnk" style="cursor:pointer" for="rawfile-re2">Tải lên lại file bảng kê raw</label><input type="file" id="rawfile-re2" multiple accept=".xlsx,.xls" hidden data-raw="' + s.id + '"> để agent dựng lại.</span>';
}
function stActions(s, X, needCeo) {
  const wf = X.wf; const H = (wf.rules || {}).hard || {}; const out = [];
  if (['draft', 'returned'].includes(s.status) && !acts(wf, 'ketoan') && canAct(wf, 'ketoan')) out.push('<div class="alert"><div class="row" style="gap:10px;flex-wrap:nowrap;align-items:center"><span style="flex:1">Bảng kê ' + (s.status === 'returned' ? 'bị trả về, ' : '') + 'đang chờ <b>Kế toán</b> rà, sửa và nộp. Kế toán xác nhận điểm máy kiểm và sửa bằng file Excel (tải về, sửa, tải lên) trong khung Nộp của vai Kế toán.</span><button class="btn pri sm" style="flex:none" data-a="as-kt">Làm với vai Kế toán</button></div></div>');
  if (s.manualFile && s.manualFile.assetId) out.push('<div class="alert ok small"><div class="row" style="gap:10px;flex-wrap:wrap;align-items:center">' + ic('file', 's') + '<span style="flex:1">Bảng kê dùng <b>bản Excel kế toán đã sửa</b> ' + esc(s.manualFile.name) + ' (' + esc(pname(s.manualFile.by)) + ', ' + tshow(s.manualFile.at) + ', khác bản hệ thống ' + (s.manualFile.n || 0) + ' ô). Tải về và gửi khách đều lấy file này; bảng trên trang là bản hệ thống trước khi sửa.</span><button class="btn sm" data-a="export" data-id="' + s.id + '">' + ic('down', 's') + 'Tải bản đã sửa</button></div></div>');
  if ((s.skips || []).length) out.push('<div class="alert warn small">' + ic('info', 's') + ' <b>Đã bỏ qua để chuyển tiếp:</b> ' + s.skips.map((k) => esc(RNAME[k.role] || k.role) + ' (' + esc(pname(k.by)) + ', ' + tshow(k.at) + '): ' + esc(k.items.join(', ')) + ' · Lý do: ' + esc(k.reason)).join(' | ') + '</div>');
  const tabLink = (t, l) => '<a class="btn sm ghost" href="#st-' + s.id + '-' + t + '">' + l + '</a>';
  if (acts(wf, 'ketoan') && ['draft', 'returned'].includes(s.status)) {
    const block = []; const items = [];
    const rvK = (s.reviews || {}).ketoan; const mK = agentOf(wf, 'ketoan'); const needK = H.agent_first !== false && mK && needsAgent(wf, (x) => x.kind === 'build');
    const fsK = (rvK && rvK.findings) || []; const openK = fsK.filter((f) => !f.decision).length;
    if (H.contract_active !== false && X.ct.status !== 'active') block.push('Hợp đồng chưa kích hoạt');
    if (H.errors_resolved !== false && X.openErr) block.push('Còn ' + X.checks.filter((c) => c.sev === 'error' && !(s.acks || {})[c.id] && c.rows.some((r) => r.id && !X.rn[r.id])).length + ' nhóm lỗi chưa xử lý');
    if (H.warn_ack !== false && X.openWarn) block.push('Còn ' + X.openWarn + ' nhóm cảnh báo chưa xác nhận');
    if (needK && !(rvK && rvKFresh(s))) block.push(rvK ? 'Agent kế toán chưa rà lại sau thay đổi' : 'Agent kế toán chưa rà soát');
    if (openK) block.push('Còn đề xuất của agent chưa quyết định');
    if (H.contract_active !== false) items.push(gateItem(X.ct.status === 'active', X.ct.status === 'active' ? 'Hợp đồng của khách đã kích hoạt' : 'Hợp đồng của khách chưa kích hoạt', X.ct.status === 'active' ? '' : '<div class="row small muted">Hợp đồng phải qua chặng 1–2 rồi kích hoạt. <a class="btn sm ghost" href="#ct-' + X.ct.id + '">Mở hợp đồng</a></div>'));
    const ckOff = H.errors_resolved === false && H.warn_ack === false;
    if (ckOff && X.checks.length) items.push(gateItem(true, 'Máy kiểm: ' + X.checks.filter((c) => c.sev === 'error').length + ' nhóm lỗi, ' + X.checks.filter((c) => c.sev !== 'error').length + ' nhóm cảnh báo · không chặn nộp (theo cài đặt workflow)', '<div class="col" style="gap:6px"><span class="small muted">Máy kiểm là quy tắc tự động (không dùng AI) soát từng dòng. Workflow này không bắt buộc xử lý trước khi nộp, nhưng nên xem; cần sửa thì sửa trong file Excel.' + (realAdmin(wf) ? ' <a href="#setup-' + wf.id + '-5">Bật bắt buộc</a> (Người thiết lập).' : '') + '</span>' + ckList(s, X, null, true) + '</div>', true));
    if (!ckOff && X.checks.length) { const nE = X.checks.filter((c) => c.sev === 'error').length, nW = X.checks.length - nE; const left = X.openErr || X.openWarn;
      items.push(gateItem(!left, left ? 'Xem ' + (nE ? nE + ' nhóm lỗi' : '') + (nE && nW ? ', ' : '') + (nW ? nW + ' nhóm cảnh báo' : '') + ' của máy kiểm' : 'Đã xem và xác nhận các nhóm lỗi, cảnh báo', '<div class="col" style="gap:6px"><div class="row" style="gap:8px"><span class="small muted" style="flex:1">Máy kiểm (quy tắc tự động, không dùng AI) soát từng dòng. Xem dòng; cần sửa thì sửa trong file Excel ở mục ngay dưới. Lỗi bấm <b>Đã xử lý</b> kèm cách xử lý, cảnh báo bấm <b>Đã xem</b>.</span>' + (left ? '<button class="btn sm" data-a="ack-all" data-id="' + s.id + '">Xác nhận tất cả</button>' : '') + '</div>' + ckList(s, X, null, true) + ckSkipLine(s, X, true) + '</div>', !!left)); }
    else if (!ckOff && (X.ckSkip || []).length) items.push(gateItem(true, 'Máy kiểm không còn lỗi hay cảnh báo', ckSkipLine(s, X, true), true));
    items.push(gateItem(!!(s.misaChk || ((s.misa || {}).rows || []).length), 'Hoá đơn khớp booking (đối chiếu MISA)', misaBox(s, X), true));
    items.push(gateItem(true, s.manualFile ? 'Đã sửa bằng Excel' : 'Sửa trong file Excel (nếu cần)', ktExcelBox(s, X), true));
    const rvKOk = !!rvK && rvKFresh(s);
    if (needK) items.push(gateItem(rvKOk, rvKOk ? 'Agent kế toán đã rà soát' : rvK ? 'Bảng kê đã thay đổi sau lần agent rà (tải lên Excel đã sửa): cho agent rà lại' : 'Cho agent kế toán rà soát', agentLine(s, 'ketoan', rvK, mK, rvK ? 'Cho agent rà lại' : 'Cho agent rà soát')));
    if (fsK.length) items.push(gateItem(!openK, openK ? 'Quyết ' + openK + ' đề xuất của agent (đã quyết ' + (fsK.length - openK) + '/' + fsK.length + ')' : 'Đã quyết ' + fsK.length + ' đề xuất của agent', openK ? findList(s, 'ketoan', true) : ''));
    const left = block.length;
    out.push('<section class="card" style="gap:6px;border:2px solid ' + (left ? 'var(--color-action-warning-primary-active,#b7791f)' : 'var(--color-action-accent-primary)') + '"><div class="row"><h2>Nộp bảng kê cho ' + esc(RNAME[(chainOf(wf, s)[0] || {}).role] || 'CAO') + '</h2><span class="sp"></span>' + tag(left ? 'Còn ' + left + ' việc trước khi nộp' : 'Sẵn sàng nộp', left ? 'warn' : 'ok') + '</div>'
      + '<span class="small muted">Làm lần lượt các mục dưới đây; xong hết thì nút Nộp mở. Sửa số liệu chỉ ở một chỗ: file Excel.</span>' + items.join('')
      + '<div class="row" style="padding-top:10px;border-top:1px solid var(--color-border-secondary)"><span class="small" style="flex:1">' + (left ? '<b>Chưa nộp được:</b> ' + esc(block.join(' · ')) : 'Đủ điều kiện nộp.') + '</span>' + (left && X.ct.status === 'active' ? '<button class="btn" data-a="st-skip" data-id="' + s.id + '" data-r="ketoan" data-items="' + esc(block.join('|')) + '">Bỏ qua, nộp tiếp</button>' : '') + '<button class="btn pri" data-a="st-submit" data-id="' + s.id + '"' + (left ? ' disabled' : '') + '>Nộp cho ' + esc(RNAME[(chainOf(wf, s)[0] || {}).role] || 'CAO') + '</button></div></section>');
  }
  const ap = REVIEWING.includes(s.status) ? atRole(s) : null;
  if (ap && acts(wf, ap)) {
    const m = agentOffAt(wf, ap) ? null : agentOf(wf, ap); const rv = (s.reviews || {})[ap];
    const apStep = chainOf(wf, s).find((x) => x.role === ap) || {};
    const spl = splitFor(wf, ap, s); const fresh = rvFresh(s, ap);
    const block = spl ? (m && !fresh ? 'Agent của ' + RNAME[ap] + ' chưa duyệt (bước agent duyệt)' : (fresh && rv && (rv.findings || []).some((f) => !f.decision) ? 'Còn lưu ý của agent chưa xem' : '')) : (H.agent_first !== false && m && !rv && apStep.mode !== 'nguoi') ? 'Agent của ' + RNAME[ap] + ' chưa rà soát' : (rv && (rv.findings || []).some((f) => !f.decision) ? 'Còn đề xuất của agent chưa quyết định' : '');
    const needA = !!m && (spl || (H.agent_first !== false && apStep.mode !== 'nguoi'));
    const done = spl ? fresh : !!rv; const rvUse = spl ? (fresh ? rv : null) : rv;
    const fs = (rvUse && rvUse.findings) || []; const open = fs.filter((f) => !f.decision).length;
    const items = [];
    if (needA || rvUse) items.push(gateItem(!needA || done, spl ? (done ? 'Agent của ' + esc(RNAME[ap]) + ' đã duyệt trước' : 'Agent của ' + esc(RNAME[ap]) + ' duyệt trước') : (done ? 'Agent của ' + esc(RNAME[ap]) + ' đã rà soát' : 'Cho agent của ' + esc(RNAME[ap]) + ' rà soát'), agentLine(s, ap, rvUse, m, done ? (spl ? 'Cho agent duyệt lại' : 'Cho agent rà lại') : (spl ? 'Cho agent duyệt' : 'Cho agent rà soát'))));
    if (fs.length) items.push(gateItem(!open, open ? 'Quyết ' + open + ' ' + (spl ? 'lưu ý' : 'đề xuất') + ' của agent (đã quyết ' + (fs.length - open) + '/' + fs.length + ')' : 'Đã quyết ' + fs.length + ' ' + (spl ? 'lưu ý' : 'đề xuất') + ' của agent', open ? findList(s, ap, true) : ''));
    const pn = spl ? priorNotes(s, ap).filter((x) => !(x.act === 'agent duyệt' && x.who.indexOf(RNAME[ap]) >= 0)) : [];
    const ch = chainOf(wf, s); const nx = ch[ch.findIndex((x) => x.role === ap) + 1];
    const left = (needA && !done ? 1 : 0) + (open ? 1 : 0) || (block ? 1 : 0);
    out.push('<section class="card" style="gap:6px;border:2px solid ' + (block ? 'var(--color-action-warning-primary-active,#b7791f)' : 'var(--color-action-accent-primary)') + '"><div class="row"><h2>Duyệt với vai trò ' + esc(RNAME[ap]) + '</h2><span class="sp"></span>' + tag(block ? 'Còn ' + left + ' việc trước khi duyệt' : 'Sẵn sàng duyệt', block ? 'warn' : 'ok') + '</div>'
      + '<span class="small muted">' + (items.length ? 'Làm lần lượt các mục dưới đây; xong hết thì nút Duyệt mở. Quyết đề xuất của agent ngay ở khung này.' : 'Bước này không dùng agent: xem bảng kê ở các tab bên dưới rồi duyệt hoặc trả về.') + '</span>' + items.join('')
      + (pn.length ? '<div class="col" style="gap:4px;padding:8px 0;border-top:1px solid var(--color-border-secondary)"><span class="eyebrow">Ghi chú các cấp trước</span>' + pn.map((x) => '<div class="small"><b>' + esc(x.who) + '</b> · ' + esc(x.act) + (x.verdict && VERDICT[x.verdict] ? ' ' + tag(VERDICT[x.verdict][0].replace('Agent: ', ''), VERDICT[x.verdict][1]) : '') + (x.note ? ': ' + esc(x.note) : '') + ' <span class="muted">' + tshow(x.at) + '</span></div>').join('') + '</div>' : '')
      + '<div class="row" style="padding-top:10px;border-top:1px solid var(--color-border-secondary)"><span class="small" style="flex:1">' + (block ? '<b>Chưa duyệt được:</b> ' + esc(block) : 'Duyệt xong, bảng kê chuyển ' + (nx ? esc(RNAME[nx.role] || nx.role) + ' duyệt tiếp' : 'sang Kế toán gửi khách') + '.' + (ap === 'hod' && needCeo ? ' Tổng vượt ngưỡng nên CEO duyệt tiếp.' : '')) + '</span><button class="btn dan" data-a="st-return" data-id="' + s.id + '" data-r="' + ap + '">Trả về Kế toán</button>' + (block ? '<button class="btn" data-a="st-skip" data-id="' + s.id + '" data-r="' + ap + '" data-items="' + esc(block) + '">Bỏ qua, duyệt tiếp</button>' : '') + '<button class="btn pri" data-a="st-approve" data-id="' + s.id + '" data-r="' + ap + '"' + (block ? ' disabled' : '') + '>Duyệt</button></div></section>');
  }
  return out.join('');
}
/* một mục trong khung nộp/duyệt: dấu tròn (xong/chưa), tiêu đề (đã escape), phần thao tác */
const gateItem = (ok, title, body, open) => '<div class="row" style="gap:10px;align-items:flex-start;flex-wrap:nowrap;padding:10px 0;border-top:1px solid var(--color-border-secondary)"><span aria-label="' + (ok ? 'Đã xong' : 'Chưa xong') + '" style="flex:none;width:20px;height:20px;margin-top:1px;border-radius:50%;display:inline-flex;align-items:center;justify-content:center;' + (ok ? 'background:var(--color-action-accent-primary,#0a8);color:#fff' : 'border:2px solid var(--color-action-warning-primary-active,#b7791f)') + '">' + (ok ? ic('check', 's') : '') + '</span><div class="col" style="gap:6px;flex:1;min-width:0">' + (ok && body && !open ? '<details><summary class="small" style="cursor:pointer;font-weight:500">' + title + '</summary><div class="col" style="gap:6px;margin-top:6px">' + body + '</div></details>' : '<b class="small"' + (ok ? ' style="font-weight:500"' : '') + '>' + title + '</b>' + (body || '')) + '</div></div>';
/* kết luận agent + nút cho agent chạy (lại) */
const agentLine = (s, r, rv, m, btn) => (rv ? '<div class="small"><b>' + esc(rv.agentName || 'Agent') + ':</b> ' + esc(rv.summary || '') + (rv.verdict && VERDICT[rv.verdict] ? ' ' + tag(VERDICT[rv.verdict][0], VERDICT[rv.verdict][1]) : '') + '</div>' : '')
  + (m ? '<div class="row"><button class="btn sm ' + (rv ? 'ghost' : 'ai') + '" data-a="review" data-id="' + s.id + '" data-r="' + r + '"' + (S.busy['rv' + s.id] ? ' disabled' : '') + '>' + ic('spark', 's') + (S.busy['rv' + s.id] ? 'Agent đang làm…' : btn) + '</button>' + (rv ? '' : '<span class="small muted">Agent ' + esc(m.name || '') + ' đọc bảng kê, hợp đồng và skill rồi ghi kết luận; mất khoảng một phút.</span>') + '</div>' : '');
/* đề xuất agent chưa quyết, quyết ngay tại khung duyệt */
const findList = (s, r, canDec) => '<div class="col" style="gap:6px">' + (((s.reviews || {})[r] || {}).findings || []).map((f, i) => ({ f, i })).filter((x) => !x.f.decision).map(({ f, i }) => {
  const dot = f.severity === 'high' ? 'var(--color-text-danger, #c0392b)' : f.severity === 'medium' ? 'var(--color-text-warning, #b7791f)' : 'var(--color-text-subtle, #888)';
  return '<div class="col" style="gap:4px;padding:8px 10px;border-radius:10px;background:var(--color-surface-secondary)"><div class="row" style="gap:8px;flex-wrap:nowrap;align-items:flex-start"><span style="width:8px;height:8px;margin-top:6px;border-radius:50%;flex:none;background:' + dot + '"></span><b class="small" style="flex:1">' + esc(f.title || 'Đề xuất') + (f.rowIds && f.rowIds.length ? ' · ' + f.rowIds.length + ' dòng' : '') + '</b>'
    + (canDec ? '<button class="btn sm pri" data-a="dec" data-id="' + s.id + '" data-r="' + r + '" data-i="' + i + '" data-v="agree">' + (f.action === 'exclude' ? 'Đồng ý, loại dòng' : 'Đồng ý') + '</button><button class="btn sm" data-a="dec" data-id="' + s.id + '" data-r="' + r + '" data-i="' + i + '" data-v="disagree">Không đồng ý</button>' : '') + '</div>'
    + (f.detail ? '<div class="small" style="padding-left:16px;white-space:pre-wrap">' + esc(f.detail) + '</div>' : '')
    + (f.rowIds && f.rowIds.length ? '<div class="small muted" style="padding-left:16px">Dòng: ' + esc(f.rowIds.slice(0, 12).join(', ')) + (f.rowIds.length > 12 ? '…' : '') + '</div>' : '') + '</div>';
}).join('') + '<span class="small muted">Không đồng ý thì ghi lý do; lý do thành ví dụ huấn luyện agent.</span></div>';
function stSend(s, X) {
  const wf = X.wf; const kt = acts(wf, 'ketoan'); const p = X.p; const id = s.id;
  const sentSt = ['sent', 'confirmed', 'silent', 'disputed'].includes(s.status); const ready = s.status === 'approved';
  const due = s.due ? fromIso(s.due) : null; const late = due && due < today();
  const mode = dv('sm-' + id, 'auto');
  const stepN = sentSt ? 3 : ready ? 2 : 1;
  const steps = '<div class="row small" style="gap:6px;flex-wrap:wrap">' + [['Duyệt đủ chuỗi'], ['Gửi khách'], ['Ghi phản hồi của khách']].map(([l], i) => '<span class="badge' + (i + 1 === stepN ? ' badge-primary' : '') + '" style="padding:4px 10px' + (i + 1 < stepN ? ';opacity:.6' : '') + '">' + (i + 1 < stepN ? '✓ ' : (i + 1) + '. ') + l + '</span>' + (i < 2 ? ic('right', 's muted') : '')).join('') + '</div>';
  const fileBtns = '<div class="row" style="gap:6px"><button class="btn sm ghost" data-a="export" data-id="' + id + '" title="Đủ sheet, gồm sheet nội bộ CẢNH BÁO: để kế toán kiểm, không gửi khách">' + ic('down', 's') + 'Tải file nội bộ (để kiểm)</button></div>';
  let status;
  if (sentSt) status = '<div class="alert ok small">' + ic('check', 's') + ' Đã gửi ' + (s.sent ? tshow(s.sent.at) + ' bởi ' + esc(pname(s.sent.by)) + (s.sent.via === 'gmail' ? ' · gửi tự động' : ' · tự gửi, đã đánh dấu') + (s.sent.to ? ' tới ' + esc(s.sent.to) : '') + (s.sent.cc ? ' · CC ' + esc(s.sent.cc) : '') : '') + '</div>';
  else if (!ready) status = '<div class="alert warn small">' + ic('info', 's') + ' Chưa gửi được: bảng kê ' + esc(ST_NAME[s.status] || s.status || '') + '. Gửi khách mở khi đã duyệt đủ chuỗi. Bây giờ có thể xem trước email và chuẩn bị người nhận.</div>';
  else if (!kt) status = '<div class="alert small">' + ic('info', 's') + ' Bảng kê đã duyệt xong, chờ Kế toán gửi khách.</div>';
  else status = '';
  const opt = (k, title, sub, rec) => '<button class="card flat" data-a="sm-mode" data-id="' + id + '" data-v="' + k + '" aria-pressed="' + (mode === k) + '" style="text-align:left;gap:4px;cursor:pointer;' + (mode === k ? 'border:2px solid var(--color-action-accent-primary);background:var(--color-surface-primary,#fff)' : 'border:1px solid var(--color-border-secondary)') + '"><span class="row" style="gap:8px"><span style="width:16px;height:16px;border-radius:50%;flex:none;border:2px solid ' + (mode === k ? 'var(--color-action-accent-primary)' : 'var(--color-border-secondary)') + ';box-shadow:inset 0 0 0 3px #fff;background:' + (mode === k ? 'var(--color-action-accent-primary)' : 'transparent') + '"></span><b>' + title + '</b>' + (rec ? tag('Khuyên dùng', 'ok') : '') + '</span><span class="small muted">' + sub + '</span></button>';
  const chooser = kt && ready ? '<div class="col" style="gap:8px"><span class="eyebrow">Chọn cách gửi</span><div class="g2">'
    + opt('auto', 'Gửi tự động', 'Hệ thống gửi email kèm file bảng kê tới khách ngay khi bạn bấm Gửi, rồi tự chuyển bảng kê sang "Đã gửi, chờ khách". Không cần làm gì thêm.', true)
    + opt('manual', 'Tự gửi bằng hộp thư của bạn', 'Hệ thống không gửi gì. Bạn tải file, chép nội dung, tự gửi từ Outlook hoặc hộp thư riêng, rồi quay lại bấm "Tôi đã gửi xong" để ghi nhận.', false) + '</div></div>' : '';
  const manual = '<section class="card" style="gap:10px"><h2>Tự gửi bằng hộp thư của bạn</h2><span class="small muted">Làm đủ 4 bước. Bước 4 chỉ ghi nhận trên hệ thống, không gửi email.</span>'
    + '<ol class="col" style="gap:10px;margin:0;padding-left:20px">'
    + '<li><b class="small">Tải file gửi khách</b><div class="row" style="margin-top:4px"><button class="btn sm" data-a="export" data-id="' + id + '" data-c="1">' + ic('down', 's') + 'Tải ' + esc(fileName(s)) + '</button><span class="small muted">Bản cho khách, đã bỏ sheet nội bộ.</span></div></li>'
    + '<li><b class="small">Soạn thư</b><div class="row" style="margin-top:4px"><button class="btn sm" data-a="email" data-id="' + id + '">' + ic('mail', 's') + 'Soạn email (Outlook / ứng dụng mail)</button><button class="btn sm ghost" data-a="mail-copy" data-id="' + id + '">Chép tiêu đề và nội dung</button></div></li>'
    + '<li><b class="small">Gửi thư từ hộp thư của bạn</b><div class="small muted">Nhớ đính kèm file ở bước 1.</div></li>'
    + '<li><b class="small">Ghi nhận đã gửi</b><label class="f" style="margin-top:4px">Đã gửi tới (email khách)<input type="text" id="sendto" value="' + esc(dv('sendto', s.sendTo || ctContacts(X.ct).to.join(', '))) + '"></label><div class="row"><button class="btn pri" data-a="mark-sent" data-id="' + id + '">' + ic('check', 's') + 'Tôi đã gửi xong, đánh dấu Đã gửi</button><span class="small muted">Chỉ bấm sau khi thư đã đi. Bảng kê chuyển sang "Đã gửi, chờ khách" và bắt đầu đếm hạn phản hồi ' + (p.phanhoi || 10) + ' ngày làm việc.</span></div></li></ol>'
    + '<details><summary class="small b">Xem trước email</summary><iframe title="Xem trước email gửi khách" style="width:100%;height:min(600px,calc(100vh - 320px));min-height:300px;margin-top:8px;border:1px solid var(--color-border-secondary);border-radius:8px;background:#f5f5f5" srcdoc="' + esc(mailHtml(s)) + '"></iframe></details></section>';
  const resp = '<section class="card"><h2>Phản hồi của khách</h2>' + (s.due ? '<div class="' + (late ? 'alert warn' : 'small') + '">Hạn phản hồi ' + dshow(s.due) + ' (' + (p.phanhoi || 10) + ' ngày làm việc theo hợp đồng). ' + (late ? 'Đã quá hạn: theo hợp đồng, im lặng được hiểu là chấp nhận.' : '') + '</div>' : '<span class="small muted">Chưa gửi. Gửi xong, ghi phản hồi của khách ở đây.</span>')
    + (s.response ? '<div class="alert ' + (s.response.kind === 'disputed' ? 'warn' : 'ok') + '">' + esc(ST_NAME[s.response.kind] || s.response.kind) + (s.response.note ? ': ' + esc(s.response.note) : '') + ' · ' + esc(pname(s.response.by)) + ' ' + tshow(s.response.at) + '</div>' : '')
    + (kt && s.status === 'sent' ? '<div class="row"><button class="btn pri" data-a="resp" data-id="' + id + '" data-v="confirmed">Khách xác nhận</button><button class="btn" data-a="resp" data-id="' + id + '" data-v="disputed">Khách báo lệch</button>' + (late ? '<button class="btn" data-a="resp" data-id="' + id + '" data-v="silent">Ghi nhận chấp nhận do quá hạn</button>' : '') + '</div>' : '')
    + (kt && s.status === 'disputed' ? '<button class="btn pri" data-a="adjust" data-id="' + id + '">Mở lượt điều chỉnh (bản ' + ((s.version || 1) + 1) + ')</button><span class="small muted">Bản đã gửi giữ nguyên, chỉ đọc. Bản mới chạy lại chuỗi duyệt.</span>' : '') + '</section>';
  const top = '<section class="card" style="gap:10px"><div class="row"><h2>Gửi bảng kê cho khách</h2></div>' + steps + status + chooser + '</section>';
  const main = kt && ready ? (mode === 'manual' ? manual : mailInline(s, X)) : (sentSt ? resp + '<details class="card"><summary class="small b">Xem lại email đã gửi</summary><iframe title="Email đã gửi khách" style="width:100%;height:min(600px,calc(100vh - 320px));min-height:300px;margin-top:8px;border:1px solid var(--color-border-secondary);border-radius:8px;background:#f5f5f5" srcdoc="' + esc(mailHtml(s)) + '"></iframe></details>' : mailInline(s, X));
  return top + main + (sentSt ? '' : resp);
}
/* khung xem trước email luôn hiện trong tab Gửi khách */
function mailInlineOld(s, X) {
  const cts = X.ct ? ctContacts(X.ct) : { to: [], cc: [] };
  const line = (l, v) => '<div class="row small" style="gap:8px;align-items:flex-start"><b style="min-width:72px">' + l + '</b><span style="flex:1">' + v + '</span></div>';
  const need = !cts.to.length;
  return '<section class="card"><div class="row"><h2>' + ic('mail', 's') + ' Email gửi khách</h2><span class="small muted">Theo mẫu thư gửi bảng kê của Tuân thủ</span><span class="sp"></span><button class="btn sm" data-a="mail-copy" data-id="' + s.id + '">Chép tiêu đề và nội dung</button></div>'
    + '<div class="col" style="gap:6px">' + (need ? '' : line('Gửi tới', esc(cts.to.join(', ')))) + (need ? '' : line('CC', cts.cc.length ? esc(cts.cc.join(', ')) : '<span class="muted">không có</span>')) + line('Tiêu đề', esc(mailSubj(s))) + line('Đính kèm', esc(fileName(s))) + '</div>'
    + (need ? '<div class="alert warn small col" style="gap:8px"><span>Hợp đồng chưa có email nhận. Nhập ở đây để lưu vào hợp đồng (Dataroom).</span><div class="g2"><label class="f">Gửi tới<input type="text" id="pv-to" placeholder="email1@khach.vn, email2@khach.vn" value="' + esc(dv('pv-to', '')) + '"></label><label class="f">CC<input type="text" id="pv-cc" value="' + esc(dv('pv-cc', cts.cc.join(', '))) + '"></label></div><div class="row"><button class="btn sm pri" data-a="mail-save" data-id="' + s.id + '">Lưu vào hợp đồng</button></div></div>' : '')
    + '<iframe title="Xem trước email gửi khách" style="width:100%;height:min(600px,calc(100vh - 320px));min-height:300px;border:1px solid var(--color-border-secondary);border-radius:8px;background:#f5f5f5" srcdoc="' + esc(mailHtml(s)) + '"></iframe></section>';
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
/* workflow Bảng kê taxi MLX nằm ở mlxwf/main (không trong collection workflows): thêm vào trang Thành viên để thấy, sửa, gỡ vai trò cùng chỗ */
const mlxW = () => (window.MLX && window.MLX.can() && window.MLX.wf()) || null;
const mlxCs = () => { const w = mlxW(); return !!w && !S.wfs.length && !realAdmin(w); }; // chỉ giữ vai trò CS của workflow này
const mbWfs = () => S.wfs.concat(mlxW() || []).filter((w) => isAdmin(w));
const mbRoles = (w) => (w.id === 'mlx' ? [{ id: 'cs', name: 'CS' }] : usedRoles(w));
const mbPath = (w) => (w.id === 'mlx' ? 'mlxwf/main' : 'workflows/' + w.id);
function vMembers() {
  const m = {}; const D = S.draft;
  /* vai trò không còn gắn bước nào (đã bỏ khỏi quy trình ở bước Tuỳ biến) thì người trong đó không nhận việc: không tính là đang tham gia */
  const add = (k, p, w, rid, acc) => { const x = (m[k] = m[k] || { k, p, r: [], idle: [] }); if (!x.p.uid && p.uid) x.p = p; (rid !== 'admin' && !roleStepsOf(w, rid).length ? x.idle : x.r).push({ w, rid, acc }); };
  S.wfs.forEach((w) => { [w.createdBy].concat(w.admins || []).filter((v, i, a) => v && a.indexOf(v) === i).forEach((u) => add(u, { uid: u }, w, 'admin')); (w.adminEmails || []).forEach((e) => add(e, { email: e }, w, 'admin', false)); rolesOfWf(w).forEach((r) => (((w.roles || {})[r.id] || {}).people || []).forEach((p) => add(p.uid || p.email, p, w, r.id, p.uid ? !!(w.accepted || {})[r.id + ':' + p.uid] : false))); });
  const MX = mlxW(); if (MX) { const am = (u) => (MX.accepted || {})['cs:' + u]; const put = (k, p, rid, acc) => { const x = (m[k] = m[k] || { k, p, r: [], idle: [] }); if (!x.p.uid && p.uid) x.p = p; x.r.push({ w: MX, rid, acc }); }; [...new Set([MX.createdBy].concat(MX.admins || []).filter(Boolean))].forEach((u) => put(u, { uid: u }, 'admin')); (MX.adminEmails || []).forEach((e) => put(e, { email: e }, 'admin', false)); (((MX.roles || {}).cs || {}).people || []).forEach((p) => put(p.uid || p.email, p, 'cs', p.uid ? !!am(p.uid) : false)); }
  S.agents.forEach((a) => { if (a.owner && !m[a.owner]) m[a.owner] = { k: a.owner, p: { uid: a.owner }, r: [], idle: [] }; });
  /* tài khoản của trang (bản web): gộp vào cùng bảng; người có tài khoản mà chưa vào workflow nào vẫn hiện */
  const O = window.hdbkOrg; const OL = (O && O.list) || null;
  const accOf = (x) => OL && OL.find((p) => (x.p.uid && p.id === x.p.uid) || (p.email && String(p.email).toLowerCase() === String(x.p.email || ((S.prof[x.p.uid] || {}).email) || '').toLowerCase()));
  if (OL) OL.forEach((p) => { if (String(p.email || '').toLowerCase() === O.bot) return; if (!S.prof[p.id]) S.prof[p.id] = { name: p.name || String(p.email || '').split('@')[0], email: p.email }; if (!Object.values(m).some((x) => accOf(x) === p)) m[p.id] = { k: p.id, p: { uid: p.id, email: p.email }, r: [], idle: [] }; });
  const keep = S.acting; const tk = {};
  S.wfs.forEach((w) => { ['admin'].concat(rolesOfWf(w).map((r) => r.id)).forEach((rid) => { S.acting = rid; const n = tasks().filter((t) => t.wf.id === w.id && !/^Nhận vai trò/.test(t.t)).length; tk[w.id + ':' + rid] = n; }); });
  S.acting = keep;
  const rows = Object.values(m).map((x) => Object.assign(x, { tasks: x.r.reduce((a, y) => a + (y.rid === 'admin' ? (y.w.createdBy === x.p.uid ? tk[y.w.id + ':admin'] || 0 : 0) : Math.ceil((tk[y.w.id + ':' + y.rid] || 0) / Math.max(1, (((y.w.roles || {})[y.rid] || {}).people || []).length))), 0), pending: !!x.r.length && (!x.p.uid || x.r.some((y) => y.acc === false)), agents: S.agents.filter((a) => a.owner && a.owner === x.p.uid) }));
  const q = C.norm(D['mb-q'] || ''); const wq = D['mb-wf'] || 'all'; const kq = D['mb-k'] || 'all';
  const base = rows.filter((x) => (!q || C.norm(pname(x.p) + ' ' + (x.p.email || ((S.prof[x.p.uid] || {}).email) || '')).includes(q)) && (wq === 'all' || x.r.some((y) => y.w.id === wq)));
  Object.values(m).forEach((x) => { x.acc = accOf(x) || null; if (x.acc && !x.acc.auth_id) x.pending = true; });
  const kf = { all: () => true, in: (x) => x.r.length, task: (x) => x.tasks, pend: (x) => x.pending };
  const list = base.filter(kf[kq]);
  const kp = [['all', 'Thành viên', rows.length], ['in', 'Đang trong workflow', rows.filter(kf.in).length], ['task', 'Có việc chờ', rows.filter(kf.task).length], ['pend', 'Chưa nhận lời mời / chưa đăng nhập', rows.filter(kf.pend).length]];
  const st = (w) => w.status === 'active' ? ['Đang chạy', 'ok'] : w.status === 'paused' ? ['Tạm dừng', ''] : ['Đang thiết lập', 'warn'];
  const steps = (w, rid) => w.id === 'mlx' ? (rid === 'admin' ? 'Thiết lập và mời người' : 'Làm và gửi bảng kê taxi') : rid === 'admin' ? 'Chặng 2 · giữ tạm vai trò trống' : roleStepsOf(w, rid).join(' · ');
  const sel = rows.find((x) => x.k === D['mb-sel']);
  const panel = sel ? '<aside class="card" aria-label="Chi tiết thành viên" style="position:sticky;top:16px;gap:14px"><div class="row" style="gap:12px">' + (sel.p.uid ? avatar(sel.p.uid, 'lg') : '<span class="av lg">@</span>') + '<span class="col" style="gap:0;flex:1"><b style="font-size:16px;line-height:24px">' + esc(pname(sel.p)) + '</b><span class="small muted">' + esc(sel.p.email || ((S.prof[sel.p.uid] || {}).email) || (sel.p.uid ? 'Thành viên' : 'Đã mời qua email')) + '</span></span><button class="btn ghost sm" data-a="mb-sel" data-v="" aria-label="Đóng chi tiết">×</button></div>'
    + '<div class="col" style="gap:8px"><span class="eyebrow">Đang tham gia</span>' + (sel.r.length ? sel.r.map((y) => '<div class="col" style="gap:4px;padding:10px 12px;border:1px solid var(--color-border-secondary);border-radius:12px"><span class="row" style="gap:8px"><a class="b" style="flex:1" href="' + (y.w.id === 'mlx' ? '#mlx-setup-4' : y.w.status === 'draft' ? '#setup-' + y.w.id + '-' + (y.w.step || 1) : '#wf-' + y.w.id + '-nguoi') + '">' + esc(y.w.name) + '</a>' + tag(...st(y.w)) + '</span><span class="small">Vai trò: <b>' + esc(RNAME[y.rid] || y.rid) + '</b>' + (y.acc === false ? ' · ' + tag('Chưa nhận', 'warn') : '') + '</span><span class="small muted">' + esc(steps(y.w, y.rid)) + '</span></div>').join('') : '<span class="small muted">Chưa vào workflow nào. Thêm vào vai trò ở bước Vai trò của workflow.</span>') + '</div>'
    + (sel.idle.length ? '<div class="col" style="gap:8px"><span class="eyebrow">Còn tên trong vai trò không có bước</span>' + sel.idle.map((y) => '<div class="small" style="padding:8px 12px;border:1px dashed var(--color-border-secondary);border-radius:12px"><a class="b" href="' + (y.w.status === 'draft' ? '#setup-' + y.w.id + '-' + (y.w.step || 1) : '#wf-' + y.w.id + '-nguoi') + '">' + esc(y.w.name) + '</a> · ' + esc(RNAME[y.rid] || y.rid) + '<div class="muted">Vai trò này không còn bước nào trong quy trình nên người này không nhận việc. Gỡ khỏi vai trò, hoặc gắn vai trò vào một bước ở Cài đặt › Tuỳ biến.</div></div>').join('') + '</div>' : '')
    + (sel.agents.length ? '<div class="col" style="gap:6px"><span class="eyebrow">Agent đang phụ trách</span><div class="row" style="gap:6px;flex-wrap:wrap">' + sel.agents.map((a) => '<a class="chip-a" href="#agent-' + a.id + '">' + esc(a.name) + '</a>').join('') + '</div></div>' : '')
    + '<div class="row" style="gap:8px">' + (sel.tasks && sel.p.uid === (S.me && S.me.id) ? '<a class="btn" href="#home">Xem việc đang giữ</a>' : '') + (mbWfs().length ? '<button class="btn" data-a="mb-edit" data-v="' + esc(sel.k) + '">Sửa vai trò</button>' + (sel.p.uid !== (S.me && S.me.id) && (sel.r.length || sel.idle.length) ? '<button class="btn dan" data-a="mb-remove" data-v="' + esc(sel.k) + '">Gỡ khỏi workflow</button>' : '') : '') + '</div>'
    + (sel.acc ? '<div class="col" style="gap:8px"><span class="eyebrow">Tài khoản</span><span class="small">' + (sel.acc.auth_id ? 'Đã tham gia trang' : 'Chờ đăng nhập' + (sel.acc.invited_at ? ' · mời ' + dshow(String(sel.acc.invited_at).slice(0, 10)) : '')) + ' · ' + (sel.acc.is_admin ? '<b>Quản trị toàn trang</b>' : 'Thành viên') + '</span>'
      + '<div class="row" style="gap:6px;flex-wrap:wrap">' + (!sel.acc.auth_id && sel.acc.email ? '<button class="btn sm" data-a="acc" data-v="resend" data-id="' + esc(sel.acc.id) + '">Gửi lại link</button>' : '')
      + (O.isAdmin() ? (sel.acc.id !== O.meId() ? '<button class="btn sm" data-a="acc" data-v="admin" data-id="' + esc(sel.acc.id) + '">' + (sel.acc.is_admin ? 'Gỡ quản trị' : 'Cấp quản trị') + '</button>' : '') + '<button class="btn sm" data-a="acc" data-v="edit" data-id="' + esc(sel.acc.id) + '">Sửa tên, email</button>' + (sel.acc.id !== O.meId() ? '<button class="btn sm dan" data-a="acc" data-v="del" data-id="' + esc(sel.acc.id) + '">Xoá tài khoản</button>' : '') : '') + '</div></div>' : '')
    + '<span class="small muted">Gỡ ai khỏi vai trò thì việc họ đang giữ chuyển về người thiết lập giữ tạm, không mất việc. Agent họ phụ trách vẫn thuộc tài sản công ty.</span></aside>' : '';
  return '<div class="col" style="gap:4px"><span class="crumb">' + esc((S.org || {}).short || (S.org || {}).name || 'Công ty') + '</span><h1>Thành viên</h1><p class="sub">Tất cả thành viên của công ty, ai đang ở workflow nào, giữ vai trò gì và có bao nhiêu việc đang chờ. Thêm người vào vai trò ở bước Vai trò của từng workflow.</p></div>'
    + '<div class="g4">' + kp.map(([k, l, n]) => '<button type="button" class="kpi' + (kq === k ? ' on' : '') + '" data-a="mb-k" data-v="' + k + '" aria-pressed="' + (kq === k) + '"><span class="small muted">' + l + '</span><b>' + n + '</b></button>').join('') + '</div>'
    + '<section class="card" aria-label="Bộ lọc" style="padding:14px 16px;display:grid;grid-template-columns:minmax(0,2fr) minmax(0,1fr);gap:12px;align-items:end"><label class="f">Tìm thành viên<input type="search" id="mb-q" data-lq="mb" placeholder="Tên, email" value="' + esc(D['mb-q'] || '') + '"></label><label class="f">Workflow<select data-dk="mb-wf"><option value="all">Mọi workflow</option>' + S.wfs.concat(MX || []).map((w) => '<option value="' + w.id + '"' + (wq === w.id ? ' selected' : '') + '>' + esc(w.name) + '</option>').join('') + '</select></label></section>'
    + '<div style="display:grid;grid-template-columns:' + (sel ? 'minmax(0,1fr) 360px' : 'minmax(0,1fr)') + ';gap:16px;align-items:start"><section class="card" style="padding:0;gap:0;overflow:hidden">'
    + (list.length ? '<div class="tw" style="border:0;border-radius:0"><table><thead><tr><th>Thành viên</th><th>Workflow · vai trò</th><th class="n">Việc chờ</th><th>Trạng thái</th></tr></thead><tbody>' + list.map((x) => '<tr class="click' + (sel && sel.k === x.k ? ' on' : '') + '" data-a="mb-sel" data-v="' + esc(x.k) + '" tabindex="0"><td><div class="row" style="gap:10px;flex-wrap:nowrap">' + (x.p.uid ? avatar(x.p.uid) : '<span class="av">@</span>') + '<span class="col" style="gap:0"><b>' + esc(pname(x.p)) + '</b><span class="small muted">' + esc(x.p.email || ((S.prof[x.p.uid] || {}).email) || '') + '</span></span></div></td><td><div class="row" style="gap:6px;flex-wrap:wrap">' + (x.r.length ? x.r.map((y) => '<span class="chip-p">' + esc(y.w.name.length > 22 ? y.w.name.slice(0, 20) + '…' : y.w.name) + ' · ' + esc(RNAME[y.rid] || y.rid) + '</span>').join('') : '<span class="small muted">Chưa vào workflow nào</span>') + x.idle.map((y) => '<span class="chip-p" style="opacity:.55;text-decoration:line-through" title="Vai trò không còn bước nào trong workflow">' + esc(y.w.name.length > 22 ? y.w.name.slice(0, 20) + '…' : y.w.name) + ' · ' + esc(RNAME[y.rid] || y.rid) + '</span>').join('') + '</div></td><td class="n"' + (x.tasks ? ' style="font-weight:600;color:var(--color-action-warning-primary-active)"' : '') + '>' + x.tasks + '</td><td><div class="row" style="gap:6px;flex-wrap:wrap">' + (x.acc && !x.acc.auth_id ? tag('Chờ đăng nhập', 'warn') : !x.r.length && x.idle.length ? tag('Không trong workflow nào', '') : !x.p.uid ? tag('Đã mời, chưa vào', 'warn') : !x.r.length ? tag('Chưa vào workflow', '') : x.pending ? tag('Chưa nhận vai trò', 'warn') : tag('Đang hoạt động', 'ok')) + (x.acc && x.acc.is_admin ? tag('Quản trị', 'info') : '') + '</div></td></tr>').join('') + '</tbody></table></div>' : '<div class="small muted" style="padding:28px;text-align:center">' + (rows.length ? 'Không có thành viên khớp bộ lọc.' : 'Chưa có ai được gán vai trò.') + '</div>')
    + '</section>' + panel + '</div>';
}
window.addEventListener('hdbk-org', () => { if (route()[0] === 'members') render(); });
function vLog() { return '<div><span class="crumb">Nhật ký</span><h1>Nhật ký thao tác</h1><p class="sub">120 thao tác gần nhất trên mọi workflow.</p></div><section class="card"><div class="list">' + (S.evs.map(evLine).join('') || '<span class="muted">Chưa có.</span>') + '</div></section>'; }

/* ================= sau khi vẽ ================= */
let searchT = 0;
function afterRender() {
  const cb = $('#chat-body'); if (cb) cb.scrollTop = cb.scrollHeight;
  document.body.classList.toggle('chatroute', route()[0] === 'chat');
  ['dm-body', 'th-body'].forEach((bid) => { const el = $('#' + bid); if (!el) return; S.cbPos = S.cbPos || {}; const k = bid + location.hash, n = el.children.length + ':' + (el.lastElementChild ? el.lastElementChild.textContent.length : 0); const p = S.cbPos[k]; if (!p || p.n !== n || p.atEnd) { el.scrollTop = el.scrollHeight; } else el.scrollTop = p.y; S.cbPos[k] = { n, y: el.scrollTop, atEnd: el.scrollTop + el.clientHeight >= el.scrollHeight - 8 }; el.onscroll = () => { S.cbPos[k] = { n, y: el.scrollTop, atEnd: el.scrollTop + el.clientHeight >= el.scrollHeight - 8 }; }; });
  /* khung Trao đổi: cuộn trong khung; mở lần đầu hoặc có tin mới thì xuống cuối, còn lại giữ chỗ đang đọc */
  const tb = $('#stc-body'); if (tb) { const k = location.hash, n = tb.children.length; if (!S.tbPos || S.tbPos.k !== k || S.tbPos.n !== n) { tb.scrollTop = tb.scrollHeight; S.tbPos = { k, n, y: tb.scrollTop }; } else tb.scrollTop = S.tbPos.y; tb.onscroll = () => { if (S.tbPos) S.tbPos.y = tb.scrollTop; }; }
  const as = $('#actsel'); if (as) as.onchange = () => { S.acting = as.value; try { localStorage.setItem('hdbk-acting', as.value); } catch (e) { /* bỏ qua */ } applyPv(); if (S.pv && PV_BLOCK.includes(route()[0])) location.hash = '#chat-viec'; else if (!S.pv && route()[0] === 'chat' && route()[1] === 'viec' && pvCan()) location.hash = '#home'; else render(); };
}
document.addEventListener('input', (e) => {
  const t = e.target; if (!t.id) return;
  S.draft[t.id] = t.type === 'checkbox' ? t.checked : t.value;
  if (t.dataset.search) { clearTimeout(searchT); const r = t.dataset.search; searchT = setTimeout(async () => { if (!user || !user.search) { toast('Không tìm được thành viên trong trang này, hãy mời bằng email'); return; } try { const hits = await user.search(t.value); S.draft['srch-' + r + '-res'] = (hits || []).slice(0, 6); render(); } catch (err) { /* bỏ qua */ } }, 300); }
  if (t.dataset.lq) { S.draft['lp-' + t.dataset.lq] = 0; clearTimeout(searchT); searchT = setTimeout(render, 250); }
});
document.addEventListener('change', (e) => {
  const t = e.target;
  if (t.dataset.dk) { S.draft[t.dataset.dk] = t.value; render(); return; }
  if (t.dataset.ctrel) { const ct = ctOf(t.dataset.ctrel); if (ct) save('contracts/' + ct.id, { [t.dataset.k]: t.value || null }, true); return; }
  if (t.dataset.ctfile) onPdf(t.dataset.ctfile, t.files, false);
  if (t.dataset.ctbulk) onBulkPdf(t.dataset.ctbulk, t.files);
  if (t.dataset.ctadd) onPdf(t.dataset.ctadd, t.files, true);
  if (t.dataset.raw) onRaw(t.dataset.raw, t.files);
  if (t.dataset.mfile) { onManualFile(t.dataset.mfile, t.files && t.files[0]); t.value = ''; }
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
A['pv-exit'] = () => pvSet('me');
A['pv-open'] = () => pvOpen();
A['acc'] = async (d) => {
  const O = window.hdbkOrg; const p = O && (O.list || []).find((x) => x.id === d.id); if (!p) return;
  try {
    if (d.v === 'resend') return toast(await O.resend(p.email, p.name || ''));
    if (d.v === 'admin') { await O.setAdmin(p.id, !p.is_admin); return toast(p.is_admin ? 'Đã gỡ quyền quản trị' : 'Đã cấp quyền quản trị'); }
    if (d.v === 'edit') { const nm = await ask('Sửa tài khoản', 'Họ tên', { btn: 'Tiếp', value: p.name || '' }); if (nm == null) return; const em = await ask('Sửa tài khoản', 'Email đăng nhập', { btn: 'Lưu', value: p.email || '' }); if (!em) return; if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(em.trim())) return toast('Email chưa hợp lệ'); const j = await O.update(p.id, nm.trim(), em.trim().toLowerCase()); return toast('Đã lưu' + (j && j.emailChanged ? '. Email đăng nhập mới: ' + em.trim() : '')); }
    if (d.v === 'del') { if ((await ask('Xoá tài khoản ' + (p.name || p.email || ''), 'Gỡ khỏi mọi vai trò và quyền người thiết lập; agent họ phụ trách chuyển sang bạn; lịch sử duyệt cũ vẫn giữ. Không hoàn tác được. Ghi chú (không bắt buộc)', { btn: 'Xoá hẳn', optional: true })) == null) return; const j = await O.del(p.id); S.draft['mb-sel'] = ''; return toast('Đã xoá tài khoản' + (j && j.workflows ? ', gỡ khỏi ' + j.workflows + ' workflow' : '') + (j && j.agents ? ', chuyển ' + j.agents + ' agent sang bạn' : '')); }
  } catch (e) { toast('Chưa làm được: ' + ((e && e.message) || 'lỗi')); }
};
const asRole = (r) => { if (S.acting !== r) { S.acting = r; applyPv(); try { localStorage.setItem('hdbk-acting', r); } catch (e) { /* bỏ qua */ } toast('Đang làm với vai trò ' + RNAME[r]); } };
A['go-stnew'] = (d) => { asRole('ketoan'); location.hash = '#stnew-' + d.id; };
A['wf-create'] = async () => {
  if (!db) return toast('Cần kết nối kho dữ liệu');
  const name = (S.draft['nw-name'] || 'Hợp đồng & Bảng kê').trim();
  const ref2 = db.collection('workflows').doc(rid());
  await ref2.set({ name, template: '', status: 'draft', step: 1, createdBy: S.me && S.me.id, admins: [S.me && S.me.id].filter(Boolean), createdAt: nowISO(), roles: Object.fromEntries(ROLES.map((r) => [r.id, { people: [], mode: 'chon_ngay', model: 'sonnet' }])), options: { ceoStep: true, ceoThreshold: 2500000000 }, rules: { hard: {}, checks: {}, soft: [] }, cap: { calls: 500 }, usage: { calls: 0, units: 0 }, accepted: {} });
  delete S.draft['nw-name']; S.acting = 'admin'; logEv(ref2.id, 'tạo workflow', name);
  location.hash = '#setup-' + ref2.id + '-1';
};
A.tpl = async (d) => {
  const wf = wfOf(d.id) || {}; if (wf.template === d.t) return save('workflows/' + d.id, { template: '' }, true);
  const tp = tplInfo(); const up = { template: d.t };
  if (d.t === 'hdbk' && tp.base && !wf.stages) { Object.assign(up, tplApply(wf, tp.base, tp.fromName)); logEv(wf.id, 'chọn mẫu workflow', tp.name + ' · thiết lập ban đầu theo ' + (tp.fromName || 'mẫu')); }
  await save('workflows/' + d.id, up, true);
  if (up.stages) toast('Đã chọn mẫu. Các bước, agent, quy tắc lấy theo thiết lập ban đầu của mẫu' + (tp.fromName ? ' (' + tp.fromName + ')' : '') + '; người ở từng vai trò bạn chọn ở bước Vai trò.');
};
/* ===== mẫu "Hợp đồng & Bảng kê" do công ty tự đặt: tên, mô tả, thiết lập ban đầu (doc org/tpl-hdbk) =====
   base = ảnh chụp thiết lập của một workflow (các bước, agent và skill mỗi bước, quy tắc, tuỳ chọn, agent của vai trò; không gồm người).
   Chưa đặt (hoặc chọn "theo workflow đang chạy") thì lấy theo workflow của mẫu này đang chạy, kích hoạt gần nhất. */
const TPL_DOC = 'org/tpl-hdbk';
const tplCanEdit = () => !!(S.me && (S.owner || S.wfs.some((w) => w.status !== 'draft' && isAdmin(w))));
const tplLiveWf = () => S.wfs.filter((w) => w.template === 'hdbk' && w.status === 'active' && (w.stages || []).length).sort((a, b) => String(b.activatedAt || '').localeCompare(String(a.activatedAt || '')))[0] || null;
const tplSnap = (w) => ({
  stages: JSON.parse(JSON.stringify(w.stages || [])).map((g) => Object.assign(g, { steps: (g.steps || []).map((b) => { delete b.splitAt; return b; }) })),
  options: JSON.parse(JSON.stringify(w.options || {})), rules: JSON.parse(JSON.stringify(w.rules || {})), cap: Object.assign({ calls: 500 }, w.cap || {}), gate: JSON.parse(JSON.stringify(w.gate || {})),
  customRoles: (w.customRoles || []).map((r) => ({ id: r.id, name: r.name })),
  roles: Object.fromEntries(Object.entries(w.roles || {}).map(([k, v]) => [k, { mode: (v && v.mode) || 'chon_ngay', model: (v && v.model) || 'sonnet', agentId: (v && v.agentId) || null }]))
});
function tplInfo() {
  const tp = TEMPLATES[0]; const c = S.tplCfg || {}; const src = c.base ? null : tplLiveWf(); const base = c.base || (src ? tplSnap(src) : null);
  const stg = base ? base.stages : BASE_STAGES(); const rl = new Set(stg.flatMap((g) => g.steps.map((b) => b.role)).filter((r) => r && r !== 'admin'));
  const o = Object.assign({}, tp); ['name', 'desc', 'dept', 'cost'].forEach((k) => { if (c[k]) o[k] = c[k]; });
  return Object.assign(o, { base, fromName: c.base ? c.fromName : (src && src.name), fromAt: c.base ? c.at : (src && src.activatedAt), follow: !c.base && !!src, nStage: stg.length, stageNames: stg.map((g) => g.name).join(' → '), nRole: rl.size || 4, cfg: c });
}
const tplBaseNote = (tp) => tp.base ? '<span class="small" style="color:var(--color-action-accent-primary-hover)">' + ic('check', 's') + ' Thiết lập ban đầu giống ' + (tp.cfg.mode === 'base' ? 'mặc định của xperise' : 'workflow <b>' + esc(tp.fromName || '') + '</b>' + (tp.follow ? ' đang chạy (luôn theo bản mới nhất)' : ' (chụp ' + tshow(tp.fromAt) + ')')) + ': các bước, agent và skill từng bước, quy tắc, tuỳ chọn. Người ở từng vai trò bạn chọn sau.</span>' : '';
/* áp thiết lập ban đầu của mẫu vào workflow mới; vai trò tự tạo được đổi mã để không trùng workflow gốc */
function tplApply(wf, base, fromName) {
  const map = {}; const customRoles = (base.customRoles || []).map((r) => { const id = 'vt' + rid().slice(0, 6); map[r.id] = id; return { id, name: r.name, createdAt: nowISO() }; });
  const mr = (r) => map[r] || r;
  const stages = JSON.parse(JSON.stringify(base.stages || [])).map((g) => Object.assign(g, { steps: (g.steps || []).map((b) => Object.assign(b, { role: mr(b.role) })) }));
  const roles = {}; const cur = wf.roles || {}; const br = base.roles || {};
  Object.keys(Object.assign({}, cur, br)).forEach((k) => { roles[mr(k)] = Object.assign({ people: [], mode: 'chon_ngay', model: 'sonnet' }, cur[k] || {}, br[k] || {}, { people: ((cur[k] || {}).people) || [] }); });
  const gate = JSON.parse(JSON.stringify(base.gate || {})); if (gate.st) gate.st = Object.fromEntries(Object.entries(gate.st).map(([k, v]) => [mr(k), v]));
  return { stages, roles, customRoles, gate, options: Object.assign({ ceoStep: true, ceoThreshold: 2500000000 }, base.options || {}), rules: Object.assign({ hard: {}, checks: {}, soft: [] }, base.rules || {}), cap: Object.assign({ calls: 500 }, base.cap || {}), tplFrom: { name: fromName || '', at: nowISO() } };
}
A['tpl-edit'] = () => {
  if (!tplCanEdit()) return toast('Chỉ người thiết lập một workflow đang chạy mới sửa được mẫu');
  const tp = tplInfo(); const c = tp.cfg; const T0 = TEMPLATES[0];
  const srcs = S.wfs.filter((w) => w.status !== 'draft' && (w.stages || []).length); const live = tplLiveWf();
  const cur = c.mode === 'snap' ? (c.fromWf || '') : c.mode === 'base' ? '__base' : '__live';
  modal('<h2>Thiết lập mẫu "' + esc(tp.name) + '"</h2><span class="small muted">Áp dụng cho các workflow tạo mới từ mẫu này trong công ty. Workflow đã tạo không đổi.</span>'
    + '<label class="f">Tên mẫu<input type="text" id="tp-name" value="' + esc(c.name || T0.name) + '"></label>'
    + '<label class="f">Mô tả<textarea id="tp-desc" rows="4">' + esc(c.desc || T0.desc) + '</textarea></label>'
    + '<div class="g2"><label class="f">Bộ phận dùng<input type="text" id="tp-dept" value="' + esc(c.dept || T0.dept) + '"></label><label class="f">Chi phí AI ước tính / tháng<input type="text" id="tp-cost" value="' + esc(c.cost || T0.cost) + '"></label></div>'
    + '<label class="f">Thiết lập ban đầu<small>Chép sang workflow mới: các bước và cách duyệt, agent và skill từng bước, agent của từng vai trò, quy tắc cứng, máy kiểm, nguyên tắc mềm, ngưỡng CEO, trần AI. Không chép người, hợp đồng hay bảng kê.</small><select id="tp-src">'
    + '<option value="__live"' + (cur === '__live' ? ' selected' : '') + '>Theo workflow đang chạy, kích hoạt gần nhất (luôn theo bản mới nhất)' + (live ? ': ' + esc(live.name) : '') + '</option>'
    + srcs.map((w) => '<option value="' + esc(w.id) + '"' + (cur === w.id ? ' selected' : '') + '>Giống workflow "' + esc(w.name) + '" (' + (w.status === 'active' ? 'đang chạy' : 'tạm dừng') + '), chụp lại bây giờ</option>').join('')
    + '<option value="__base"' + (cur === '__base' ? ' selected' : '') + '>Mặc định của xperise</option></select></label>'
    + (c.mode === 'snap' ? '<span class="small muted">Đang dùng bản chụp từ "' + esc(c.fromName || '') + '" lúc ' + tshow(c.at) + '. Chọn lại workflow đó rồi Lưu để chụp bản mới nhất.</span>' : '')
    + '<div class="row"><button class="btn" data-m="close">Huỷ</button>' + (c.at ? '<button class="btn ghost" data-m="reset">Về mẫu gốc xperise</button>' : '') + '<button class="btn pri sp" data-m="ok">Lưu mẫu</button></div>',
  async (a, m, close) => {
    if (a === 'reset') { await save(TPL_DOC, { name: '', desc: '', dept: '', cost: '', base: null, fromWf: '', fromName: '', mode: 'live', at: nowISO(), by: S.me.id }); logEv('', 'đặt lại mẫu workflow', T0.name); close(); return; }
    if (a !== 'ok') return;
    const v = (k) => m.querySelector('#tp-' + k).value.trim(); const src = v('src');
    if (!v('name')) return toast('Đặt tên mẫu');
    const doc = { name: v('name'), desc: v('desc'), dept: v('dept'), cost: v('cost'), at: nowISO(), by: S.me.id, mode: src === '__live' ? 'live' : src === '__base' ? 'base' : 'snap', base: null, fromWf: '', fromName: '' };
    if (doc.mode === 'snap') { const w = wfOf(src); if (!w) return toast('Không thấy workflow'); doc.base = tplSnap(w); doc.fromWf = w.id; doc.fromName = w.name; }
    if (doc.mode === 'base') { doc.base = { stages: withSugg(BASE_STAGES()), options: { ceoStep: true, ceoThreshold: 2500000000 }, rules: { hard: {}, checks: {}, soft: [] }, cap: { calls: 500 }, gate: {}, customRoles: [], roles: {} }; doc.fromName = 'mặc định xperise'; }
    if (JSON.stringify(doc).length > 200000) return toast('Thiết lập quá lớn để lưu làm mẫu');
    await save(TPL_DOC, doc); logEv('', 'thiết lập mẫu workflow', doc.name + ' · ' + (doc.mode === 'snap' ? 'giống ' + doc.fromName : doc.mode === 'live' ? 'theo workflow đang chạy' : 'mặc định xperise')); close(); toast('Đã lưu mẫu');
  });
};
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
A['add-person'] = async (d) => { const wf = wfOf(d.id); await setPeople(wf, d.r, (p) => p.some((x) => x.uid === d.uid) ? p : p.concat([{ uid: d.uid }])); S.draft['srch-' + d.r + '-res'] = []; S.draft['srch-' + d.r] = ''; if (d.name) S.prof[d.uid] = S.prof[d.uid] || { name: d.name }; needProfiles([d.uid]); logEv(wf.id, 'gán ' + RNAME[d.r], d.name || pname(d.uid)); if (wf.status === 'active') notify([d.uid], { kind: 'moi_vai_tro', wf: wf.id, href: '#role-' + wf.id + '-' + d.r, t: pname(S.me.id) + ' giao bạn vai trò ' + (RNAME[d.r] || d.r) + ' trong ' + wf.name + '. Xem quy trình và nhận vai trò.' }); };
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
  await save('workflows/' + wf.id, up, true); S.draft.rprop = ''; delete S.draft.ragent; logEv(wf.id, 'nhận vai trò ' + RNAME[d.r], prop ? 'đề xuất: ' + prop : '');
  const g = (S.ths || []).find((x) => x.wfAuto === wf.id); if (g && !(wf.accepted || {})[d.r + ':' + S.me.id]) thPush(g.id, [{ r: 's', t: pname(S.me.id) + ' đã nhận vai trò ' + (RNAME[d.r] || d.r) + '. Chào mừng! Giới thiệu workflow ở đầu nhóm này.', at: nowISO() }]).catch(() => {});
  toast('Đã nhận vai trò. Việc sẽ về Trò chuyện › Việc của tôi'); const ag2 = roleAgent(wfOf(d.id), d.r); location.hash = ag2 ? '#chat-dm-' + ag2.id : '#chat-viec';
};
A.pause = async (d) => { const wf = wfOf(d.id); await save('workflows/' + wf.id, { status: wf.status === 'paused' ? 'active' : 'paused' }, true); logEv(wf.id, wf.status === 'paused' ? 'chạy lại workflow' : 'tạm dừng workflow'); };
A['hv-f'] = (d) => { S.draft['hv-f'] = d.v; render(); };
A['bk-f'] = (d) => { S.draft['bk-f'] = d.v; render(); };
A['mb-sel'] = (d) => { S.draft['mb-sel'] = d.v; render(); };
A['mb-k'] = (d) => { S.draft['mb-k'] = d.v; render(); };
A['bk-sel'] = (d) => { S.draft['bk-sel'] = d.v; render(); };
A['bk-warn'] = () => { S.draft['bk-warn'] = !S.draft['bk-warn']; render(); };
A['bk-clr'] = () => { ['bk-q', 'bk-ky', 'bk-who', 'bk-f', 'bk-warn'].forEach((k) => delete S.draft[k]); render(); };
A['ck-open'] = (d) => { S.draft['ck-open'] = S.draft['ck-open'] === d.v ? '' : d.v; render(); };
A.lp = (d) => { S.draft['lp-' + d.k] = +d.v; render(); };
/* ===== Hoá đơn khớp booking: đối chiếu bảng kê với hoá đơn MISA qua Beautiful MCP (misa_daily_check, chỉ đọc). Quét các ngày xuất hoá đơn từ đầu kỳ đến cuối kỳ + 15 ngày ===== */
const invNoNz = (x) => String(x == null ? '' : x).replace(/\D/g, '').replace(/^0+/, '');
/* hoá đơn booking trên MISA ghi thành tiền gồm VAT; phí dịch vụ và chiết khấu xuất hoá đơn riêng nên không so */
const misaAmt = (o) => C.num(o['Tổng sau chiết khấu'] != null && o['Tổng sau chiết khấu'] !== '' ? o['Tổng sau chiết khấu'] : o['Tổng thành tiền']);
const misaAmtNoFee = (o) => { const v = o['Thành tiền (đã VAT)'] != null && o['Thành tiền (đã VAT)'] !== '' ? o['Thành tiền (đã VAT)'] : o['Thành tiền']; return v == null || v === '' ? misaAmt(o) : C.num(v); };
const misaCodes = (o, kind) => (kind === 'f' ? [o['Mã giao dịch (Chiều đi)'], o['Mã giao dịch (Chiều về)'], String(o['Số vé'] || '').split('-')[0]] : [o['Mã giao dịch']]).map((x) => String(x || '').trim().toUpperCase()).filter(Boolean);
function misaChecks(s, L, ex) {
  const M = s.misaChk || {}; const lines = M.lines || []; const out = [];
  /* gom dòng MISA theo mã booking (vé khứ hồi 2 PNR ghi "A_B") */
  const byCode = {}; lines.forEach((l) => { const c = String(l.c || '').trim().toUpperCase(); if (!c) return; (l.p === 'flight' ? c.split('_') : [c]).forEach((k) => { if (k) (byCode[(l.p === 'flight' ? 'f:' : 'h:') + k] = byCode[(l.p === 'flight' ? 'f:' : 'h:') + k] || []).push(l); }); });
  const rowsOf = {}; const add = (list, pre) => (list || []).forEach((o, i) => { if (!o || ex[pre + i]) return; const hit = misaCodes(o, pre).map((c) => pre + ':' + c).find((c) => byCode[c]); if (!hit) return; const key = pre + ':' + String(byCode[hit][0].c).toUpperCase(); (rowsOf[key] = rowsOf[key] || []).push({ id: pre + i, o }); });
  add(L.fullF, 'f'); add(L.fullH, 'h');
  const linesOf = (key) => lines.filter((l) => (l.p === 'flight' ? 'f:' : 'h:') + String(l.c || '').toUpperCase() === key);
  const amt = [], no = [], st = [], rnd = [];
  Object.entries(rowsOf).forEach(([key, rs]) => {
    const ls = linesOf(key); if (!ls.length) return; const sumL = ls.reduce((a, l) => a + C.num(l.amt), 0); /* phí dịch vụ và chiết khấu xuất hoá đơn riêng: hoá đơn booking so với thành tiền gồm VAT (chưa phí, chưa chiết khấu) */ const sumR = rs.reduce((a, r) => a + misaAmtNoFee(r.o), 0); const base = '';
    const nos = [...new Set(ls.map((l) => l.no).filter((x) => x && !/chưa/i.test(x)))]; const who = (rs[0].o['Họ và tên Khách'] || '') + ' · ' + (rs[0].o['Tên khách sạn'] || rs[0].o['Tên dịch vụ (Hành trình)'] || '');
    const dlt = Math.round((sumR - sumL) * 100) / 100; if (Math.abs(dlt) > 1 && Math.abs(dlt) <= 10 && !ls.some((l) => l.st === 'amount_mismatch')) rnd.push({ id: rs[0].id, why: key.slice(2) + ' · ' + who + ': hoá đơn ' + (nos.join(', ') || 'chưa cấp số') + ' ' + vnd(sumL) + ' đ, bảng kê ' + vnd(sumR) + ' đ' + base + ', lệch ' + dlt.toLocaleString('vi-VN') + ' đ (làm tròn trên hoá đơn)' });
    else if (Math.abs(dlt) > 10 || ls.some((l) => l.st === 'amount_mismatch')) rs.forEach((r) => amt.push({ id: r.id, why: key.slice(2) + ' · ' + who + ': hoá đơn ' + (nos.join(', ') || 'chưa cấp số') + ' ' + vnd(sumL) + ' đ, bảng kê ' + vnd(sumR) + ' đ' + base + (rs.length > 1 ? ' (' + rs.length + ' dòng)' : '') + ', lệch ' + vnd(sumR - sumL) + ' đ' + (ls.some((l) => l.st === 'amount_mismatch') ? ' · MISA báo lệch tiền' : '') }));
    rs.forEach((r) => { const rn = invNoNz(r.o['Số hóa đơn']); if (rn && nos.length && !nos.some((x) => invNoNz(x) === rn)) no.push({ id: r.id, why: key.slice(2) + ' · ' + who + ': bảng kê ghi ' + r.o['Số hóa đơn'] + ', MISA ' + nos.join(', ') }); });
    const bad = ls.filter((l) => ['draft', 'needs_review', 'not_pushed', 'held_no_pnr', 'released'].includes(l.st)); if (bad.length) rs.forEach((r) => st.push({ id: r.id, why: key.slice(2) + ' · ' + who + ': ' + [...new Set(bad.map((l) => MISA_ST[l.st] || l.st))].join(', ') }));
  });
  if (amt.length) out.push({ id: 'inv_mis_amt', sev: 'error', label: 'Hoá đơn khớp booking: số tiền trên hoá đơn MISA khác số tiền booking trong bảng kê', rows: amt });
  if (rnd.length) out.push({ id: 'inv_mis_rnd', sev: 'warn', label: 'Hoá đơn khớp booking: lệch làm tròn từ 1 đến 10 đ giữa hoá đơn MISA và bảng kê', rows: rnd });
  if (no.length) out.push({ id: 'inv_mis_no', sev: 'warn', label: 'Hoá đơn khớp booking: số hoá đơn trên bảng kê khác số hoá đơn MISA của booking', rows: no });
  if (st.length) out.push({ id: 'inv_mis_state', sev: 'warn', label: 'Hoá đơn khớp booking: booking chưa có hoá đơn chính thức trên MISA', rows: st });
  if ((M.extra || []).length) out.push({ id: 'inv_mis_extra', sev: 'warn', label: 'Hoá đơn khớp booking: dòng trên hoá đơn MISA của khách không thuộc booking nào (dòng thừa)', rows: M.extra.map((x) => ({ why: 'Hoá đơn ' + (x.no || '?') + ' (' + (x.d || '') + '): ' + x.desc + ' · ' + vnd(x.amt) + ' đ' })) });
  return out;
}
const MISA_ST = { issued: 'đã xuất', draft: 'hoá đơn nháp, chưa cấp số', amount_mismatch: 'lệch tiền', needs_review: 'MISA cần xem lại', released: 'đã gỡ khỏi hoá đơn', held_no_pnr: 'giữ lại vì thiếu PNR', not_pushed: 'chưa đẩy lên MISA' };
async function misaScan(sid, quiet) {
  const s = stOf(sid); if (!s) return; const ct = ctOf(s.contract); if (!ct) return quiet ? null : toast('Bảng kê chưa gắn hợp đồng');
  if (S.busy['misa' + sid]) return; S.busy['misa' + sid] = 'Đang lấy hoá đơn MISA từ Beautiful…'; if (!quiet) render();
  try {
    const corp = await utsCorp(ct); const name = corpNz(corp.name || ctName(ct));
    const d0 = new Date(fromIso(s.from)); const end = new Date(fromIso(s.to)); end.setDate(end.getDate() + 15); const now = new Date(); const d1 = end > now ? now : end;
    const lines = {}, extra = {}; let days = 0;
    for (let d = new Date(d0); d <= d1; d.setDate(d.getDate() + 1)) { const day = isoDay(d); days++; S.busy['misa' + sid] = 'Đang đối chiếu hoá đơn MISA ngày ' + dshow(day) + '…'; if (!quiet) render();
      for (let off = 0, k = 0; k < 10; k++) { const r = await utsCall('misa_daily_check', { date: day, limit: 500, offset: off }); const L2 = (r && r.lines) || {};
        (L2.rows || []).forEach((l) => { if (l.corporate_id !== corp.id) return; const iv = l.invoice || {}; lines[l.ref_detail_id || (l.booking_code + day)] = { c: l.booking_code, p: l.product, no: iv.inv_no || '', d: iv.inv_date || day, amt: iv.line_amount != null ? +iv.line_amount : null, exp: +l.expected_amount || 0, st: l.status, e: l.entry_count || 1 }; });
        if (k === 0) ((r && r.extra_in_misa && r.extra_in_misa.rows) || []).forEach((x) => { const iv = x.invoice || {}; const b = corpNz(iv.buyer_name); if (b && name && (b === name || b.includes(name) || name.includes(b))) extra[x.ref_detail_id] = { desc: x.description, no: iv.inv_no, d: iv.inv_date, amt: +iv.line_amount || 0 }; });
        if (!L2.truncated || L2.next_offset == null) break; off = L2.next_offset; } }
    const ls = Object.values(lines).map((l) => Object.assign(l, { amt: l.amt == null ? l.exp : l.amt }));
    await save('statements/' + sid, { misaChk: { at: nowISO(), by: S.me.id, from: isoDay(d0), to: isoDay(d1), days, corp: corp.id, lines: ls, extra: Object.values(extra) } }, true);
    if (!quiet) toast('Đã đối chiếu ' + ls.length + ' dòng hoá đơn MISA của khách (' + days + ' ngày)');
  } catch (e) { if (!quiet) toast('Chưa đối chiếu được hoá đơn MISA: ' + (e.message || e)); else console.warn(e); }
  finally { S.busy['misa' + sid] = 0; render(); }
}
A['misa-scan'] = (d) => misaScan(d.id);
function misaBox(s, X) {
  const M = s.misaChk; const busy = S.busy['misa' + s.id]; const cs = (X.checks || []).filter((c) => /^inv_(mis_|missing|unused|amount)/.test(c.id)); const nPt = cs.reduce((a, c) => a + c.rows.length, 0);
  const mi = s.misa && (s.misa.rows || []).length ? s.misa : null;
  const st1 = M ? 'Đã đối chiếu ' + (M.lines || []).length + ' dòng hoá đơn, ngày xuất ' + dshow(M.from) + '–' + dshow(M.to) + ' · ' + tshow(M.at) : 'Lấy hoá đơn MISA của khách từ Beautiful theo ngày xuất (đầu kỳ đến cuối kỳ + 15 ngày), so số tiền và số hoá đơn từng booking. Tự chạy khi dựng bảng kê.';
  const st2 = mi ? mi.rows.length + ' hoá đơn · ' + (mi.files || []).join(', ') + (mi.at ? ' · ' + tshow(mi.at) : '') : 'Không bắt buộc. Dùng khi cần đối chiếu theo đúng file kế toán xuất từ MISA (thêm kiểm hoá đơn không có dòng nào trong bảng kê).';
  const row = (n, t, body, btn) => '<div class="row fixrow" style="gap:10px;flex-wrap:wrap;align-items:flex-start"><span class="badge" style="flex:none">' + n + '</span><div class="col" style="gap:2px;flex:1;min-width:220px"><b class="small">' + t + '</b><span class="small muted">' + body + '</span></div>' + btn + '</div>';
  return '<div class="col fixbox" style="gap:0;border:1px solid var(--color-border-secondary);border-radius:10px">'
    + row('A', 'Tự đối chiếu với MISA qua Beautiful' + (M ? ' ' + tag('Đã chạy', 'ok') : ''), esc(busy || st1), '<button class="btn sm' + (M ? '' : ' pri') + '" data-a="misa-scan" data-id="' + s.id + '"' + (busy ? ' disabled' : '') + '>' + ic('check', 's') + (M ? 'Đối chiếu lại' : 'Đối chiếu ngay') + '</button>')
    + row('B', 'Hoặc tải file "Bảng kê hoá đơn đã sử dụng" từ MISA' + (mi ? ' ' + tag('Đã có', 'ok') : ''), esc(st2), '<span class="row" style="gap:6px"><label class="btn sm" style="cursor:pointer">' + ic('upload', 's') + (mi ? 'Tải lại' : 'Chọn file') + '<input type="file" multiple accept=".xlsx,.xls" hidden data-raw="' + s.id + '"></label>' + (mi ? '<button class="btn sm ghost" data-a="att-rm" data-id="' + s.id + '" data-v="misa">Bỏ</button>' : '') + '</span>')
    + '</div><span class="small ' + (nPt ? '' : 'muted') + '" style="margin-top:6px">' + (M || mi ? (nPt ? nPt + ' điểm cần xem, nằm trong các nhóm "Hoá đơn…" của máy kiểm phía trên (có cả trong sheet CẢNH BÁO).' : 'Tất cả booking khớp hoá đơn.') + ' Phí dịch vụ và chiết khấu xuất hoá đơn riêng nên không so.' : 'Chưa đối chiếu. Làm A hoặc B; làm cả hai thì máy gộp kết quả.') + '</span>';
}
/* lưu sửa của kế toán; tính lại tổng; bản Excel tải lên (nếu có) không còn khớp nên bỏ */
async function saveEdits(sid, mut, what) {
  const s = stOf(sid); const E = JSON.parse(JSON.stringify(s.edits || {})); E.rows = E.rows || {}; E.restore = E.restore || {}; mut(E);
  const X = stState(Object.assign({}, s, { edits: E })); const up = { edits: E, totals: X.T || s.totals, ktChangedAt: nowISO() };
  if (s.manualFile) { if (!(await ask('Bỏ bản Excel đã sửa?', 'Bảng kê đang dùng bản Excel kế toán tải lên (' + s.manualFile.name + '). Sửa trên giao diện sẽ bỏ bản Excel đó và quay về bản hệ thống. Ghi chú (không bắt buộc)', { btn: 'Bỏ bản Excel và sửa', optional: true })) == null) return; up.manualFile = null; toast('Đã bỏ bản Excel tải lên; tải lại bản Excel nếu vẫn muốn dùng'); }
  await save('statements/' + sid, up, true); logEv(s.wf, what, '', sid);
}
A['row-restore'] = async (d) => { const n = await ask('Đưa dòng này lại vào bảng kê', 'Vì sao không đồng ý agent loại dòng này?', { btn: 'Đưa lại' }); if (!n) return; await saveEdits(d.id, (E) => { E.restore[d.x] = { note: n, by: S.me.id, at: nowISO() }; }, 'đưa lại dòng agent đã loại'); toast('Đã đưa dòng vào bảng kê, tổng tính lại'); };
A['row-unrestore'] = async (d) => { await saveEdits(d.id, (E) => { delete E.restore[d.x]; }, 'bỏ đưa lại dòng'); };
A['row-raw'] = async (d) => {
  const s = stOf(d.id); const X = stState(s); const k = d.row[0], i = +d.row.slice(1); const o = ((k === 'f' ? X.L0.fullF : X.L0.fullH) || [])[i]; if (!o) return;
  const f = {}; EDIT_FIELDS[k].forEach((c) => { if (c in o) f[c] = o[c]; });
  await saveEdits(d.id, (E) => { E.rows[d.row] = { f, note: 'Về đúng như file bảng kê raw', by: S.me.id, at: nowISO() }; }, 'đưa dòng ' + d.row + ' về như raw'); toast('Dòng ' + d.row + ' dùng đúng số của file bảng kê raw');
};
A['row-edit'] = (d) => {
  const s = stOf(d.id); const X = stState(s); const k = d.row[0], i = +d.row.slice(1); const r = (k === 'f' ? X.L.flights : X.L.hotels)[i]; const I = k === 'f' ? C.FI : C.HI; const o = ((k === 'f' ? X.L0.fullF : X.L0.fullH) || [])[i] || {}; const ed = ((s.edits || {}).rows || {})[d.row] || {};
  modal('<h2>Sửa dòng ' + esc(d.row) + '</h2><span class="small muted">Sửa trực tiếp trên bảng kê; số của file bảng kê raw vẫn giữ để đối chiếu. Cấp duyệt sau và agent của họ thấy rõ ô nào kế toán sửa.</span>'
    + '<div class="g2">' + EDIT_FIELDS[k].map((c) => '<label class="f">' + esc(c) + (o[c] != null && String(o[c]) !== String(r[I[c]]) ? '<small>raw: ' + esc(c === 'Tổng thành tiền' ? vnd(C.num(o[c])) : o[c]) + '</small>' : '') + '<input type="' + (c === 'Tổng thành tiền' || c === 'Số lượng đêm' ? 'number' : 'text') + '" data-ef="' + esc(c) + '" value="' + esc(r[I[c]] == null ? '' : r[I[c]]) + '"></label>').join('') + '</div>'
    + '<label class="f">Lý do sửa (bắt buộc)<input type="text" id="ef-note" value="' + esc(ed.note || '') + '" placeholder="Ví dụ: file bảng kê raw ghi sai tên khách; khách xác nhận số tiền 1.250.000"></label>'
    + '<div class="row"><button class="btn" data-m="close">Huỷ</button><button class="btn pri sp" data-m="ok">Lưu sửa</button></div>',
  async (a, m, close) => {
    if (a !== 'ok') return; const note = m.querySelector('#ef-note').value.trim(); if (!note) return toast('Cần ghi lý do sửa');
    const f = Object.assign({}, ed.f || {}); m.querySelectorAll('[data-ef]').forEach((x) => { const c = x.dataset.ef; const num = x.type === 'number'; const v = num ? (x.value === '' ? '' : +x.value) : x.value; const cur = r[I[c]]; const same = num ? C.num(v) === C.num(cur) : String(v) === String(cur == null ? '' : cur); if (!same) f[c] = v; });
    Object.keys(f).forEach((c) => { const raw = o[c]; if (raw != null && (typeof f[c] === 'number' ? C.num(raw) === f[c] : String(raw) === String(f[c])) && !(c === 'Tổng thành tiền' && String(r[I[c]]) !== String(raw))) delete f[c]; });
    close(); await saveEdits(d.id, (E) => { if (Object.keys(f).length) E.rows[d.row] = { f, note, by: S.me.id, at: nowISO() }; else delete E.rows[d.row]; }, 'kế toán sửa dòng ' + d.row); toast('Đã lưu, tổng tính lại');
  });
};
A.agt = (d) => { S.draft['agt-' + d.id] = d.v; render(); };
A.ctt = (d) => { S.draft['ctt-' + d.id] = d.v; render(); };
/* tra tên doanh nghiệp trên Beautiful theo tên trong hợp đồng, điền vào "Tên công ty trong file bảng kê raw" (bấm Lưu cách dựng để lưu) */
A['corp-find'] = async (d) => { const ct = ctOf(d.id); if (!ct) return; S.busy['cf' + d.id] = 1; render();
  try { const row = await utsFindCorp(ctName(ct) || ((ct.params || {}).ten || {}).v || ''); if (!row) { toast('Không thấy doanh nghiệp này trên Beautiful. Điền tay đúng tên như trên Beautiful.'); return; }
    S.draft['cf-code'] = row.corporateName; await save('contracts/' + ct.id, { cfg: Object.assign({}, ct.cfg || {}, { utsCorpId: row.corporateId, utsCorpName: row.corporateName, utsTerms: { cycle: row.statementCycle, day: row.statementDay, hotelBasis: row.hotelDateBasis, flightBasis: row.flightDateBasis } }) }, true);
    toast('Trên Beautiful: ' + row.corporateName + '. Bấm "Lưu cách dựng" để lưu tên này.'); }
  catch (e) { toast(e.message || 'Chưa tra được Beautiful'); } finally { S.busy['cf' + d.id] = 0; render(); } };
/* hợp đồng bị trả về: chuyển về tab Tham số & phí rồi cuộn tới bảng cần sửa */
A['ct-goto'] = (d) => { S.draft['ctt-' + d.id] = 'thamso'; render(); setTimeout(() => { const el = document.getElementById(d.v); if (el) { el.scrollIntoView({ block: 'start' }); const tr = el.querySelector('tr[style*="warning"]'); if (tr) tr.scrollIntoView({ block: 'center' }); const f = (tr && tr.querySelector('input')) || el.querySelector('input'); if (f) f.focus({ preventScroll: true }); } }, 60); };
/* tham số có được lý do trả về (agent sàng lọc hoặc người duyệt) nhắc tới không: ≥ 60% từ của tên tham số nằm trong cùng một ý */
function retHit(ct, label) {
  if (!ct || ct.status !== 'returned') return false; const g = ct.gate || {}; const note = String((g.v === 'ret' ? g.note : '') || ct.returnNote || ''); if (!note) return false;
  const STOP = new Set(['hop', 'dong', 'theo', 'cua', 'cho', 'cac', 'voi', 'khi', 'nay', 'khong', 'duoc', 'khach', 'hang', 'ben']); const ws = C.norm(label).split(/[^a-z0-9]+/).filter((w) => w.length >= 3 && !STOP.has(w)); if (!ws.length) return false;
  return note.split(/\n|•|;/).some((b) => { const t = C.norm(b); return ws.filter((w) => t.includes(w)).length / ws.length >= 0.6; });
}
A['as-kt'] = () => pvSet('role', 'ketoan');
A['mf-drop'] = async (d) => { await save('statements/' + d.id, { manualFile: null }, true); toast('Dùng lại bản hệ thống'); };
A['ld-on'] = (d, el) => { S.draft['lf-f'] = 'diff'; S.draft['lp-f'] = 0; location.hash = el.getAttribute('href'); };
A.lxrr = (d) => { S.draft['lxrr-' + d.k] = d.v; render(); };
A.lf = (d) => { S.draft['lf-' + d.k] = d.v; S.draft['ld-' + d.k] = false; S.draft['lp-' + d.k] = 0; render(); };
A.ld = (d) => { S.draft['ld-' + d.k] = !S.draft['ld-' + d.k]; S.draft['lp-' + d.k] = 0; render(); };
A.pg = (d) => { S.draft['pg-' + d.id] = +d.p; render(); };

/* --- hợp đồng --- */
A['ct-new'] = async (d) => {
  asRole('ketoan');
  const ref2 = db.collection('contracts').doc(rid());
  await ref2.set({ wf: d.id, status: 'new', createdAt: nowISO(), createdBy: S.me && S.me.id, params: {}, cfg: { split: 2, flightBy: 'Ngày giao dịch', hotelBy: 'Ngày checkout/Ngày về' }, history: [] });
  location.hash = '#ct-' + ref2.id;
};
/* khách không có hợp đồng (khách nhỏ, làm theo cấu hình Beautiful): tạo hồ sơ không cần tệp; Kế toán điền tay tham số, biểu phí; đi cùng luồng duyệt, cấu hình, kích hoạt như hợp đồng */
A['ct-nohd'] = async (d) => { asRole('ketoan');
  const n = await ask('Khách không có hợp đồng', 'Tên công ty khách (như trên hoá đơn). Sau đó điền tay MST, địa chỉ, mã khách, email nhận bảng kê và biểu phí (lấy theo Beautiful), rồi nộp duyệt như hợp đồng thường.', { btn: 'Tạo' }); if (!n) return;
  const ref2 = db.collection('contracts').doc(rid());
  await ref2.set({ wf: d.id, status: 'draft', noContract: true, fileName: 'Không có hợp đồng', createdAt: nowISO(), createdBy: S.me && S.me.id, customerName: n, custName: cleanName(n), params: { ten: { v: n, ok: true } }, cfg: { split: 1, flightBy: 'Ngày giao dịch', hotelBy: 'Ngày checkout/Ngày về', code: corpCore(n).toUpperCase() }, history: pushHist([], 'tạo hồ sơ khách không có hợp đồng', n) });
  logEv(d.id, 'tạo hồ sơ khách không có hợp đồng', n, ref2.id); location.hash = '#ct-' + ref2.id; };
/* xoá hợp đồng chưa kích hoạt (chưa có bảng kê) */
const ctCanDel = (ct, wf) => !!ct && !['active', 'superseded'].includes(ct.status) && (isAdmin(wf) || (acts(wf, ctPrep(wf)) && ct.createdBy === (S.me || {}).id));
A['ct-del'] = async (d) => {
  const ct = ctOf(d.id); if (!ct) return; const wf = wfOf(ct.wf);
  if (!ctCanDel(ct, wf)) return toast(ct.status === 'active' ? 'Hợp đồng đang hiệu lực, không xoá được' : 'Chỉ người thiết lập hoặc người tải hợp đồng mới xoá được');
  const sts = S.sts.filter((x) => x.contract === ct.id);
  if (sts.length) return toast('Hợp đồng đã có ' + sts.length + ' bảng kê. Xoá các bảng kê đó trước');
  const note = await ask('Xoá hợp đồng ' + ctName(ct) + '?', 'Lý do (không bắt buộc). Xoá tham số, danh sách tệp đã tải và trao đổi của hợp đồng chưa kích hoạt này. Không khôi phục được.', { btn: 'Xoá hợp đồng', optional: true });
  if (note == null) return;
  try {
    for (const [c, f] of [['chats', 'target'], ['events', 'target']]) { const q = await db.collection(c).where(f, '==', ct.id).get(); for (const dd of q.docs) await db.doc(c + '/' + dd.id).delete(); }
    await db.doc('contracts/' + ct.id).delete(); delete S.pdf[ct.id]; delete S.pdfBufs[ct.id];
  } catch (e) { return toast('Không xoá được (' + ((e && e.code) || 'lỗi') + '), thử lại'); }
  logEv(ct.wf, 'xoá hợp đồng chưa kích hoạt', ctName(ct) + (note ? ': ' + note : ''));
  toast('Đã xoá hợp đồng'); location.hash = '#wf-' + ct.wf + '-hopdong';
};
const ctFiles = (ct) => (ct && Array.isArray(ct.files) && ct.files.length ? ct.files : (ct && ct.fileName ? [{ name: ct.fileName, assetId: ct.assetId || null, pages: ct.pages || 0 }] : []));
const fileLabel = (i) => (i === 0 ? 'Hợp đồng' : 'Phụ lục ' + i);
/* tải nhiều hợp đồng một lần: mỗi PDF một hợp đồng mới, agent đọc lần lượt, giữ trạng thái đang kiểm (draft) để người phụ trách bước 1.1 kiểm rồi nộp */
async function onBulkPdf(wfId, list) {
  const files = [...(list || [])].filter((f) => /pdf$/i.test(f.type) || /\.pdf$/i.test(f.name)); if (!files.length) return;
  const wf = wfOf(wfId); if (!wf || !canAct(wf, ctPrep(wf))) return toast('Chỉ người phụ trách bước tải hợp đồng mới tải được');
  const wait = async (id) => { for (let i = 0; i < 50 && !ctOf(id); i++) await new Promise((r) => setTimeout(r, 200)); return ctOf(id); };
  let ok = 0; const fails = [];
  for (let i = 0; i < files.length; i++) { const f = files[i]; const tag = (i + 1) + '/' + files.length;
    try {
      S.busy.bulk = 'Đang tạo ' + tag + ': ' + f.name; render();
      const ref2 = db.collection('contracts').doc(rid());
      await ref2.set({ wf: wfId, status: 'new', createdAt: nowISO(), createdBy: S.me && S.me.id, params: {}, cfg: { split: 2, flightBy: 'Ngày giao dịch', hotelBy: 'Ngày checkout/Ngày về' }, history: [] });
      if (!(await wait(ref2.id))) throw new Error('chưa tạo được hợp đồng');
      await onPdf(ref2.id, [f], false); if (!S.pdf[ref2.id]) throw new Error('không mở được PDF');
      S.busy.bulk = 'Agent đang đọc ' + tag + ': ' + f.name; render();
      await A.extract({ id: ref2.id }); ok++;
    } catch (e) { fails.push(f.name + ' (' + ((e && e.message) || 'lỗi') + ')'); }
  }
  S.busy.bulk = 0; render(); logEv(wfId, 'tải nhiều hợp đồng', ok + '/' + files.length + ' tệp đã đọc', '');
  toast('Đã tạo ' + ok + '/' + files.length + ' hợp đồng, agent đã đọc; trạng thái đang kiểm' + (fails.length ? '. Lỗi: ' + fails.join('; ') : ''));
}
async function onPdf(id, list, append) {
  const files = [...(list || [])].filter((f) => /pdf$/i.test(f.type) || /\.pdf$/i.test(f.name)); if (!files.length) return; const ct = ctOf(id);
  if (!window.pdfjsLib) return toast('Không tải được bộ đọc PDF');
  window.pdfjsLib.GlobalWorkerOptions.workerSrc = 'vendor/pdf.worker.min.js';
  S.busy['ex' + id] = 'Đang mở tệp…'; render();
  try {
    const add = []; for (const f of files) add.push({ name: f.name, buf: await f.arrayBuffer() });
    let bufs = add; let meta = [];
    if (append) { if (!S.pdfBufs[id]) await loadCtBufs(id); bufs = (S.pdfBufs[id] || []).concat(add); meta = ctFiles(ct).slice(0, (S.pdfBufs[id] || []).length); }
    await renderPdfs(id, bufs);
    for (const x of add) { let assetId = null; if (assets) { try { const a = await assets.upload(new Blob([x.buf], { type: 'application/pdf' })); assetId = a.id; } catch (e) { toast('Không lưu được ' + x.name + ' vào kho, vẫn đọc được trong phiên này'); } } meta.push({ name: x.name, assetId, pages: 0 }); }
    S.pdf[id].files.forEach((f, i) => { if (meta[i]) meta[i].pages = f.to - f.from + 1; });
    const names = meta.map((f) => f.name).join(' + ');
    await save('contracts/' + id, { files: meta, fileName: meta[0].name, assetId: meta[0].assetId, pages: S.pdf[id].pages.length, status: ct.status === 'new' || !ct.status ? 'draft' : ct.status, history: pushHist(ct.history, append ? 'thêm phụ lục' : 'tải hợp đồng', add.map((x) => x.name).join(', ')) }, true);
    logEv(ct.wf, append ? 'thêm phụ lục hợp đồng' : 'tải hợp đồng', names, id);
  } catch (e) { toast('Không đọc được PDF: ' + e.message); } finally { S.busy['ex' + id] = 0; render(); }
}
async function loadCtBufs(id) {
  const ct = ctOf(id); const out = [];
  for (const f of ctFiles(ct)) { if (!f.assetId) throw new Error('Tệp ' + f.name + ' chưa lưu vào kho, hãy chọn lại tệp'); const r = await fetch('/_blob/' + f.assetId); if (!r.ok) throw new Error('Không mở được ' + f.name); out.push({ name: f.name, buf: await r.arrayBuffer() }); }
  S.pdfBufs[id] = out; return out;
}
async function renderPdfs(id, bufs) {
  const pages = []; const files = [];
  for (let k = 0; k < bufs.length; k++) {
    const doc = await window.pdfjsLib.getDocument({ data: new Uint8Array(bufs[k].buf.slice(0)) }).promise; const from = pages.length + 1;
    for (let n = 1; n <= doc.numPages; n++) {
      S.busy['ex' + id] = 'Đang dựng ' + fileLabel(k).toLowerCase() + ' · trang ' + n + '/' + doc.numPages + '…'; schedule();
      const page = await doc.getPage(n); const v0 = page.getViewport({ scale: 1 });
      const mk = async (w, q) => { const vp = page.getViewport({ scale: w / v0.width }); const c = document.createElement('canvas'); c.width = vp.width; c.height = vp.height; await page.render({ canvasContext: c.getContext('2d'), viewport: vp }).promise; return { url: c.toDataURL('image/jpeg', q), blob: await new Promise((r) => c.toBlob(r, 'image/jpeg', q)) }; };
      const big = await mk(1100, 0.72); const small = await mk(120, 0.6);
      pages.push({ n: pages.length + 1, f: k, fn: n, thumb: small.url, thumbFull: big.url, blob: big.blob });
    }
    files.push({ name: bufs[k].name, from, to: pages.length });
  }
  S.pdf[id] = { pages, files }; S.pdfBufs[id] = bufs;
}
const pageRef = (pdf, n) => { const p = pdf && pdf.pages[n - 1]; if (!p || !pdf.files || pdf.files.length < 2) return 'Trang ' + n; return fileLabel(p.f) + ' · tr ' + p.fn; };
A.reopen = async (d) => {
  S.busy['ex' + d.id] = 'Đang mở bản đã lưu…'; render();
  S.pdfAuto = S.pdfAuto || {}; S.pdfAuto[d.id] = 'busy';
  try { window.pdfjsLib.GlobalWorkerOptions.workerSrc = 'vendor/pdf.worker.min.js'; await renderPdfs(d.id, await loadCtBufs(d.id)); S.pdfAuto[d.id] = 'ok'; } catch (e) { S.pdfAuto[d.id] = 'fail:' + (/failed to fetch|network/i.test(String(e.message || '')) ? 'mất kết nối khi tải tệp từ kho' : (e.message || 'lỗi')); if (!d.auto) toast(e.message || 'Không mở được bản đã lưu, hãy chọn lại tệp'); } finally { S.busy['ex' + d.id] = 0; render(); }
};
A['ct-rmfile'] = async (d) => {
  const ct = ctOf(d.id); const files = ctFiles(ct); const k = +d.k; if (k === 0) return toast('Không xoá hợp đồng gốc. Muốn thay thì chọn lại toàn bộ tệp');
  if (!(await ask('Bỏ ' + fileLabel(k).toLowerCase() + ' "' + files[k].name + '"', 'Lý do', { btn: 'Bỏ tệp' }))) return;
  S.busy['ex' + d.id] = 'Đang dựng lại…'; render();
  try { if (!S.pdfBufs[d.id]) await loadCtBufs(d.id); const bufs = S.pdfBufs[d.id].filter((x, i) => i !== k); await renderPdfs(d.id, bufs); const meta = files.filter((x, i) => i !== k); S.pdf[d.id].files.forEach((f, i) => { meta[i].pages = f.to - f.from + 1; }); await save('contracts/' + d.id, { files: meta, pages: S.pdf[d.id].pages.length, history: pushHist(ct.history, 'bỏ phụ lục', files[k].name) }, true); toast('Đã bỏ tệp. Số trang trích dẫn cũ có thể lệch: cho agent đọc lại'); }
  catch (e) { toast(e.message); } finally { S.busy['ex' + d.id] = 0; render(); }
};
A['pol-add'] = async (d) => {
  const ct = ctOf(d.id); const k = String(($('#pol-k') || {}).value || '').trim(); const t = ($('#pol-t') || {}).value || 'text'; if (!k) return toast('Nhập tên trường');
  const pol = ctPolicy(ct).map(([id, kk, tt, src]) => ({ id, k: kk, t: tt, src: src || 'mau' })); let id = 'p_' + C.norm(k).replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '').slice(0, 40); if (!id || id === 'p_') id = 'p_' + Date.now().toString(36); while (pol.some((x) => x.id === id) || C.PARAM_LIST.some((x) => x.id === id)) id += '_2';
  pol.push({ id, k, t, src: 'nguoi' }); delete S.draft['pol-k'];
  await save('contracts/' + d.id, { policy: pol, history: pushHist(ct.history, 'thêm trường chính sách', k) }, true);
};
A['pol-del'] = async (d) => {
  const ct = ctOf(d.id); const all = ctPolicy(ct); const row = all.find((x) => x[0] === d.p); if (!row) return;
  const P = Object.assign({}, ct.params || {}); const had = P[d.p] && P[d.p].v; if (had && !(await ask('Xoá trường "' + row[1] + '"', 'Giá trị "' + String(P[d.p].v).slice(0, 80) + '" sẽ bị xoá. Lý do', { btn: 'Xoá trường' }))) return;
  delete P[d.p]; const pol = all.filter((x) => x[0] !== d.p).map(([id, k, t, src]) => ({ id, k, t, src: src || 'mau' }));
  await save('contracts/' + d.id, { policy: pol, params: P, policyRemoved: [...new Set((ct.policyRemoved || []).concat([d.p]))], history: pushHist(ct.history, 'xoá trường chính sách', row[1]) }, true);
};
A['pol-restore'] = async (d) => { const ct = ctOf(d.id); await save('contracts/' + d.id, { policyRemoved: [] }, true); toast('Lần đọc sau agent được đề xuất lại các trường đã xoá'); };
A.extract = async (d) => {
  const ct = ctOf(d.id); const wf = wfOf(ct.wf); const pdf = S.pdf[d.id]; if (!pdf) return;
  const m = agentOf(wf, ctPrep(wf)) || MODELS[1]; const SK = skillBlockStep(roleAgent(wf, ctPrep(wf)), ['extract', 'general'], stepSkills(wf, (x) => x.kind === 'extract'), ctName(ct));
  let lim = null; try { lim = sample && sample.limits ? await sample.limits() : null; } catch (e) { lim = null; }
  if (lim && lim.images === false) return toast('Phiên này chưa cho gửi ảnh cho Claude, hãy nhập tham số bằng tay');
  const limN = lim && [lim.maxImages, lim.maxImagesPerCall, lim.images].find((x) => typeof x === 'number' && x > 0);
  let per = Math.max(1, Math.min(4, limN || 4));
  const fl = (p) => '- ' + p.id + ': ' + p.k + (p.t === 'money' ? ' (số tiền VND, điền thêm "number")' : p.t === 'int' || p.t === 'pct' ? ' (số, điền thêm "number")' : '');
  const spec = C.PARAMS[0][1].concat(C.PARAMS[1][1]).map(([id, k, t]) => fl({ id, k, t })).join('\n');
  const removed = new Set(ct.policyRemoved || []);
  const pol = ctPolicy(ct).map(([id, k, t, src]) => ({ id, k, t, src: src || 'mau' }));
  const std = POLICY_STD.filter(([id]) => !removed.has(id)).map(([id, k, t]) => '- ' + id + ': ' + k + ' (' + t + ')').join('\n');
  const polSpec = () => (pol.length ? 'Trường đã có của hợp đồng này:\n' + pol.map(fl).join('\n') + '\n' : '') + 'Mã chuẩn (dùng đúng mã này nếu điều khoản cùng nghĩa):\n' + std + (removed.size ? '\nKHÔNG đề xuất lại các mã người đã xoá: ' + [...removed].join(', ') : '');
  const found = Object.assign({}, ct.params || {}); const fromFile = {};
  /* biểu phí dịch vụ & chiết khấu: agent điền luôn trong cùng lượt đọc (chỉ điền ô trống, phụ lục thì ghi đè) */
  const pw = (() => { const k = 'prc-' + ct.id; const sv = S.draft[k]; delete S.draft[k]; const w = prcWork(ct); if (sv) S.draft[k] = sv; return w; })(); let pGot = 0;
  await save('contracts/' + ct.id, { status: 'extracting' }, true);
  try {
    for (let i = 0; i < pdf.pages.length;) {
      const B = pdf.pages.slice(i, i + per);
      S.busy['ex' + d.id] = 'Agent đang đọc trang ' + B[0].n + '–' + B[B.length - 1].n + ' / ' + pdf.pages.length; render();
      const multi = (pdf.files || []).length > 1;
      const prompt = SK.text + 'Bạn là agent đọc hợp đồng cung cấp dịch vụ (vé máy bay, khách sạn) giữa công ty du lịch và khách doanh nghiệp. Bộ hồ sơ gồm ' + (multi ? pdf.files.map((f, k) => fileLabel(k) + ' "' + f.name + '" (trang ' + f.from + '–' + f.to + ')').join(', ') : 'một tệp hợp đồng') + '. Các ảnh đính kèm là trang ' + B.map((p) => p.n + (multi ? ' (' + fileLabel(p.f) + ', trang ' + p.fn + ' của tệp)' : '')).join(', ') + ' theo đúng thứ tự.\n'
        + (multi ? 'Phụ lục sửa đổi, bổ sung hay thay thế điều khoản nào thì điều khoản đó lấy theo phụ lục (phụ lục số lớn hơn mới hơn). Ghi trích dẫn từ đúng tệp đã dùng.\n' : '')
        + 'A) Tìm các tham số sau nếu chúng xuất hiện trên những trang này:\n' + spec + '\n\nB) Phần GIÁ VÀ CHÍNH SÁCH CÔNG TÁC khác nhau theo từng khách: tự tìm mọi điều khoản về giá và chính sách trên các trang này (thuế suất, phí dịch vụ theo loại vé/phòng, chiết khấu, trần giá, định mức phòng theo nhóm chức danh hoặc địa bàn, hạng vé, ghép phòng, phụ thu, đổi/hoàn/huỷ…). Mỗi mức riêng là một trường. ' + polSpec() + '\nĐiều khoản không khớp mã nào thì đặt mã mới dạng p_ten_khong_dau và một nhãn ngắn tiếng Việt. Chỉ đề xuất điều thật sự có trong văn bản.\n\n'
        + 'Quy tắc: chỉ ghi điều thực sự đọc thấy, không suy đoán; "quote" là câu trích nguyên văn ngắn (dưới 200 ký tự); "page" là số trang (đánh số chung như trên) chứa câu trích; "confidence" từ 0 đến 1. Không thấy gì thì trả mảng rỗng.\n'
        + 'Tham số "ten" (tên bên sử dụng dịch vụ): chỉ ghi tên pháp lý của công ty, không kèm chú thích vai trò ("bên sử dụng dịch vụ", "được gọi là Bên A/B", "sau đây gọi là…"), không kèm nhận xét về chữ ký; điều cần lưu ý (ví dụ ô chữ ký ghi Bên A khác phần đầu) đưa vào "policy" với id p_luu_y.\n'
        + 'C) PHÍ DỊCH VỤ và CHIẾT KHẤU THEO MỨC CHI TIÊU thấy trên các trang này: điền vào khoá "pricing" theo mẫu ' + PRC_JSON + PRC_RULE + '\nTrang không có phí hay chiết khấu thì "pricing": null.\n'
        + 'Trả đúng một đối tượng JSON: {"params":[{"id":"...","value":"giá trị ngắn tiếng Việt","number":<số hoặc null>,"page":<số>,"quote":"...","confidence":0.9}],"policy":[{"id":"mã chuẩn hoặc p_...","label":"nhãn ngắn","type":"money|pct|int|text","value":"...","number":<số hoặc null>,"page":<số>,"quote":"...","confidence":0.9}],"pricing":{...}|null}';
      let t; try { t = await ai(wf, m, prompt, { images: B.map((p) => p.blob) }); } catch (e) { const mm = /at most (\d+) images?/i.exec(String((e && e.message) || '')); if (mm && +mm[1] < B.length && +mm[1] > 0) { per = +mm[1]; continue; } toast(e.message); break; }
      i += B.length;
      let j; try { j = parseJSON(t); } catch (e) { continue; }
      if (j.pricing && typeof j.pricing === 'object') { const pfi = ((pdf.pages[B[0].n - 1] || {}).f) || 0; pGot += prcMerge(pw, j.pricing, multi ? fileLabel(pfi) : 'Hợp đồng', pfi > 0); }
      const put = (x) => { const cur = found[x.id]; const c = +x.confidence || 0.5; if (cur && cur.src === 'nguoi') return; const pg = +x.page || B[0].n; const fi = ((pdf.pages[pg - 1] || {}).f) || 0; const newer = cur && fromFile[x.id] != null && fi > fromFile[x.id] && c >= 0.6; if (!cur || newer || (cur.c || 0) < c) { found[x.id] = { v: String(x.value == null ? '' : x.value), num: x.number == null ? null : +x.number, page: pg, quote: String(x.quote || ''), c, src: 'ai', file: (pdf.files || [])[fi] ? pdf.files[fi].name : '' }; fromFile[x.id] = fi; } };
      (j.params || []).forEach((x) => { if (x && C.PARAM_LIST.some((p) => p.id === x.id) && !POLICY_STD.some(([id]) => id === x.id)) put(x); else if (x && POLICY_STD.some(([id]) => id === x.id)) (j.policy = j.policy || []).push(x); });
      (j.policy || []).forEach((x) => { if (!x || !x.id) return; let pid = String(x.id).trim(); const sd = POLICY_STD.find(([id]) => id === pid); if (!sd && !/^p_[a-z0-9_]{2,48}$/.test(pid)) pid = 'p_' + C.norm(String(x.label || pid)).replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '').slice(0, 40); if (removed.has(pid) || pid === 'p_') return; if (!pol.some((q) => q.id === pid)) pol.push({ id: pid, k: sd ? sd[1] : String(x.label || pid).slice(0, 80), t: sd ? sd[2] : (['money', 'pct', 'int', 'text'].includes(x.type) ? x.type : 'text'), src: 'ai' }); put(Object.assign({}, x, { id: pid })); });
      await save('contracts/' + ct.id, { params: found, policy: pol }, true);
    }
    const code = (S.draft['cf-code'] || (ct.cfg || {}).code || '');
    const cfg = Object.assign({}, ct.cfg || {}); if (!code && found.ten) { let row = null; try { row = await utsFindCorp(found.ten.v); } catch (e) { row = null; }
      if (row) Object.assign(cfg, { code: row.corporateName, utsCorpId: row.corporateId, utsCorpName: row.corporateName, utsTerms: { cycle: row.statementCycle, day: row.statementDay, hotelBasis: row.hotelDateBasis, flightBasis: row.flightDateBasis } }); else cfg.code = guessCode(found.ten.v); }
    if (found.ten && found.ten.src !== 'nguoi' && cleanName(found.ten.v) && cleanName(found.ten.v) !== found.ten.v) found.ten = Object.assign({}, found.ten, { v: cleanName(found.ten.v) });
    const upX = { params: found, policy: pol, status: 'draft', cfg, custName: found.ten ? cleanName(found.ten.v) : '', history: pushHist(ct.history, 'agent trích tham số', Object.keys(found).length + ' tham số' + (pGot ? ' · ' + pGot + ' mục phí dịch vụ, chiết khấu' : '') + ' · ' + m.name) };
    if (pGot) { const srcTxt = Object.values(pw.src || {}); if (srcTxt.length && !String(pw.note || '').trim()) pw.note = 'Agent điền khi đọc hợp đồng ' + new Date().toLocaleDateString('vi-VN') + ': ' + srcTxt.slice(0, 3).join(' · '); const po = prcClean(pw); po.at = nowISO(); po.by = S.me.id; po.ai = true; upX.pricing = po; prcClear(ct.id); }
    await save('contracts/' + ct.id, upX, true);
    logEv(ct.wf, 'agent đọc hợp đồng', Object.keys(found).length + ' tham số', ct.id);
  } finally { S.busy['ex' + d.id] = 0; const c2 = ctOf(d.id); if (c2 && c2.status === 'extracting') save('contracts/' + ct.id, { status: 'draft' }, true).catch(() => {}); render(); }
};
const guessCode = (ten0) => { const ten = cleanName(ten0); const n = C.norm(ten); const al = CORP_ALIAS.find(([re]) => re.test(n)); if (al) return al[1]; return corpCore(ten).toUpperCase(); };
/* tên trên Beautiful là tên viết tắt, không có trong tên pháp lý */
const CORP_ALIAS = [[/ngoai thuong/, 'VIETCOMBANK'], [/tien phong/, 'TPBANK'], [/hang hai/, 'MSB'], [/scgjwd|scg jwd/, 'SCG'], [/cong thuong/, 'Vietin'], [/phuong dong/, 'OCB']];
/* lõi tên công ty (bỏ loại hình, dấu): "CÔNG TY CỔ PHẦN ĐỒNG TÂM - MIỀN TRUNG" → "dong tam mien trung" */
const corpCore = (ten) => C.norm(cleanName(ten || '')).replace(/[^a-z0-9 ]/g, ' ').replace(/\b(cong ty|cty|ctcp|co phan|tnhh|mot thanh vien|mtv|tap doan|tmcp|thuong mai co phan|chi nhanh|joint stock|jsc|ltd|limited|company|corporation|corp|co)\b/g, ' ').replace(/\s+/g, ' ').trim();
/* tìm doanh nghiệp trên Beautiful (back-office) theo tên hợp đồng: lấy danh sách doanh nghiệp một lần, chọn tên mà mọi từ đều có trong lõi tên hợp đồng
   (ví dụ "Y TUONG VIET" ⊂ "thuc pham nuoc giai khat y tuong viet"), ưu tiên tên dài nhất; từ chung (viet, nam…) không đủ để khớp */
const CORP_GENERIC = new Set(['viet', 'nam', 'vietnam', 'vn', 'group', 'hcm', 'ha', 'noi', 'mien', 'bac', 'trung', 'cn']);
async function utsFindCorp(ten) {
  const core = corpCore(ten); if (!core) return null; const cw = new Set(core.split(' '));
  if (!S.corpList || Date.now() - S.corpList.at > 30 * 60000) { let rows = []; try { rows = await utsAll('corporate_terms', {}); } catch (e) { throw new Error('Chưa tra được Beautiful: ' + (e.message || e)); } S.corpList = { at: Date.now(), rows }; }
  const al = CORP_ALIAS.find(([re]) => re.test(C.norm(cleanName(ten || '')))); if (al) { const hit = S.corpList.rows.find((x) => C.norm(x.corporateName || '') === C.norm(al[1])); if (hit) return hit; }
  let best = null, bn = 0; const seen = new Set();
  S.corpList.rows.forEach((x) => { const nm = x.corporateName || ''; if (!nm || seen.has(x.corporateId)) return; seen.add(x.corporateId); const t = corpCore(nm).split(' ').filter(Boolean); if (!t.length || !t.every((w) => cw.has(w)) || !t.some((w) => !CORP_GENERIC.has(w))) return; if (t.length > bn) { best = x; bn = t.length; } });
  return best;
}
const collectParams = (ct) => {
  const P = JSON.parse(JSON.stringify(ct.params || {}));
  ctList(ct).forEach((d) => { const el = $('#pv-' + d.id); if (!el) return; const v = el.value.trim(); const cur = P[d.id]; if (!cur && !v) return; if (!cur) { P[d.id] = { v, num: ['money', 'int', 'pct'].includes(d.t) ? C.num(v) : null, src: 'nguoi', ok: true }; return; } if (cur.v !== v) { if (cur.editedFrom == null && cur.src === 'ai') cur.editedFrom = cur.v; cur.v = v; cur.num = ['money', 'int', 'pct'].includes(d.t) ? C.num(v) : null; cur.ok = true; } });
  const cfg = Object.assign({}, ct.cfg || {}); const g = (id) => $('#' + id);
  const gv = (k) => (g(k) ? g(k).value : S.draft[k]); if (gv('cf-code') != null) cfg.code = String(gv('cf-code')).trim(); if (gv('cf-split') != null) cfg.split = +gv('cf-split'); if (gv('cf-fby') != null) cfg.flightBy = gv('cf-fby'); if (gv('cf-hby') != null) cfg.hotelBy = gv('cf-hby');
  return { P, cfg };
};
const clearDrafts = (pre) => Object.keys(S.draft).forEach((k) => pre.some((p) => k.startsWith(p)) && delete S.draft[k]);
A.pok = async (d) => { const ct = ctOf(d.id); const P = JSON.parse(JSON.stringify(ct.params || {})); P[d.p].ok = true; await save('contracts/' + d.id, { params: P }, true); };
A['ct-cfgsave'] = async (d) => {
  const ct = ctOf(d.id); if (!ct) return; const old = ct.cfg || {}; const { cfg } = collectParams(ct);
  const ch = [['code', 'Tên công ty trong raw'], ['split', 'Số đợt/tháng'], ['flightBy', 'Vé lấy theo'], ['hotelBy', 'Phòng lấy theo']].filter(([k]) => String(old[k] == null ? '' : old[k]) !== String(cfg[k] == null ? '' : cfg[k])).map(([k, l]) => l + ': ' + (old[k] == null ? '—' : old[k]) + ' → ' + cfg[k]);
  if (!ch.length) { clearDrafts(['cf-']); render(); return toast('Chưa có thay đổi'); }
  /* đổi tên công ty khác tên đã khớp trên Beautiful: bỏ mã doanh nghiệp cũ để lần lấy raw sau tra lại theo tên mới */
  if (cfg.utsCorpName && C.norm(cfg.utsCorpName) !== C.norm(cfg.code || '')) { delete cfg.utsCorpId; delete cfg.utsCorpName; }
  await save('contracts/' + d.id, { cfg, history: pushHist(ct.history, 'sửa cách dựng bảng kê', ch.join('; ')) }, true); clearDrafts(['cf-']); logEv(ct.wf, 'sửa cách dựng bảng kê', ctName(ct) + ': ' + ch.join('; '), ct.id); toast('Đã lưu cách dựng bảng kê');
};
A['ct-save'] = async (d) => { const ct = ctOf(d.id); const { P, cfg } = collectParams(ct); if (S.draft['prc-ed-' + d.id] && !(await prcPersist(ct, true))) return; await save('contracts/' + d.id, { params: P, cfg, custName: (P.ten || {}).v || '' }, true); clearDrafts(['pv-', 'cf-']); toast('Đã lưu nháp'); };
A['ct-adsave'] = async (d) => {
  const ct = ctOf(d.id); if (!ct) return; const wf = wfOf(ct.wf);
  if (!acts(wf, 'admin')) return toast('Chỉ Người thiết lập (quản trị) sửa được tham số ở bước này');
  const { P, cfg } = collectParams(ct); const old = ct.params || {}; const oc = ct.cfg || {};
  const ch = ctList(ct).filter((x) => String((old[x.id] || {}).v || '') !== String((P[x.id] || {}).v || '')).map((x) => x.k + ': ' + ((old[x.id] || {}).v || '—') + ' → ' + ((P[x.id] || {}).v || '—'));
  [['code', 'Tên công ty trong raw'], ['split', 'Số đợt/tháng'], ['flightBy', 'Vé lấy theo'], ['hotelBy', 'Phòng lấy theo']].forEach(([k, l]) => { if (String(oc[k] == null ? '' : oc[k]) !== String(cfg[k] == null ? '' : cfg[k])) ch.push(l + ': ' + (oc[k] == null ? '—' : oc[k]) + ' → ' + cfg[k]); });
  if (!ch.length) return toast('Chưa có giá trị nào thay đổi');
  const el = $('#ad-why'); const why = el ? el.value.trim() : '';
  if (!why) return toast('Ghi lý do sửa trước khi lưu');
  await save('contracts/' + d.id, { params: P, cfg, custName: cleanName((P.ten || {}).v || ct.custName || ''), history: pushHist(ct.history, 'quản trị sửa tham số', ch.join('; ') + ' · lý do: ' + why) }, true);
  /* tên khách đổi: bảng kê chưa gửi khách của hợp đồng này lấy tên mới; bảng kê đã gửi giữ nguyên */
  const nt = (P.ten || {}).v; if (nt && nt !== ((old.ten || {}).v || '')) for (const x of S.sts.filter((y) => y.contract === ct.id && y.customerName !== nt && !['sent', 'confirmed', 'silent', 'disputed', 'superseded'].includes(y.status))) await save('statements/' + x.id, { customerName: nt }, true).catch(() => {});
  clearDrafts(['pv-', 'cf-', 'ad-why']); logEv(ct.wf, 'quản trị sửa tham số hợp đồng', ctName(ct) + ': ' + ch.length + ' thay đổi', ct.id); toast('Đã lưu ' + ch.length + ' thay đổi');
};
/* ===== nộp lại sau khi bị trả về: kế toán giải trình; nếu lý do trả về chưa đúng, agent soạn quy tắc để lần sau không trả về cùng lý do, kế toán xác nhận thì ghi vào skill của bước đã trả về ===== */
const retExplainAsk = (reason, who, def) => new Promise((res) => {
  modal('<h2>Giải trình khi nộp lại</h2><div class="alert err small"><b>Lý do trả về' + (who ? ' (' + esc(who) + ')' : '') + ':</b> ' + esc(reason || '(không ghi)') + '</div>'
    + '<div class="col" style="gap:6px"><label class="chk"><input type="radio" name="rxm" value="fixed"' + (def === 'wrong' ? '' : ' checked') + '> <span><b>Đã sửa theo lý do trả về</b></span></label><label class="chk"><input type="radio" name="rxm" value="wrong"' + (def === 'wrong' ? ' checked' : '') + '> <span><b>Lý do trả về chưa đúng</b>: thông tin đã đúng theo hợp đồng / quy tắc khách. Agent sẽ gợi ý quy tắc để lần sau không trả về cùng lý do.</span></label></div>'
    + '<label class="f">Giải trình (bắt buộc, gửi kèm người duyệt)<textarea id="rxt" placeholder="Đã sửa gì, hoặc vì sao thông tin đã đúng (dẫn điều khoản hợp đồng, quy tắc khách)"></textarea></label><div class="row"><button class="btn" data-m="close">Huỷ</button><button class="btn pri sp" data-m="ok">Nộp lại</button></div>',
    (a, m, close) => { if (a === 'ok') { const t = m.querySelector('#rxt').value.trim(); if (t.length < 5) { toast('Ghi giải trình'); return; } const mode = (m.querySelector('input[name=rxm]:checked') || {}).value || 'fixed'; close(); res({ mode, text: t }); } });
  const obs = new MutationObserver(() => { if (!document.body.contains($('#rxt'))) { obs.disconnect(); res(null); } }); obs.observe($('#layer'), { childList: true });
});
/* ai đã trả về: hợp đồng (agent sàng lọc hoặc người duyệt tham số), bảng kê (lần trả về cuối) */
function retWho(kind, o) { const wf = wfOf(o.wf);
  if (kind === 'ct') { if (o.gate && o.gate.v === 'ret') { const ag = S.agents.find((x) => x.id === o.gate.agentId); return { role: ctRole(wf), agentId: o.gate.agentId || null, label: 'agent ' + ((ag && ag.name) || '') }; } const h = (o.history || []).filter((x) => /trả về/.test(x.act || '')).slice(-1)[0] || {}; return { role: ctRole(wf), agentId: null, uid: h.uid || h.by || null, label: RNAME[ctRole(wf)] || 'người duyệt' }; }
  const a = (o.approvals || []).filter((x) => /trả v/.test(x.act || '')).slice(-1)[0] || {}; return { role: a.role || null, agentId: a.agentId || null, uid: a.uid || null, label: (a.agentId && !a.uid ? 'agent ' + ((S.agents.find((x) => x.id === a.agentId) || {}).name || '') : RNAME[a.role] || a.role || '') }; }
/* skill nhận quy tắc: skill của agent bước đã trả về (rà soát / cấu hình), không có thì skill rà soát đầu tiên */
function retSkill(kind, o, w) { const wf = wfOf(o.wf); const AG = (w.agentId && S.agents.find((x) => x.id === w.agentId)) || (w.role ? roleAgent(wf, w.role) : null);
  const kinds = kind === 'ct' ? ['review', 'config'] : ['review']; const ids = ((AG && AG.skills) || []).concat(stepSkills(wf, (x) => kind === 'ct' ? x.kind === 'ctreview' : x.role === w.role).map((k) => k.id));
  const L = ids.map((id) => S.skills.find((y) => y.id === id)).filter((y) => y && y.status !== 'archived');
  return L.find((y) => kinds.includes(y.kind)) || L[0] || S.skills.find((y) => y.status !== 'archived' && kinds.includes(y.kind)) || null; }
const rpPath = (kind, id) => (kind === 'ct' ? 'contracts/' : 'statements/') + id;
const rpDoc = (kind, id) => (kind === 'ct' ? ctOf(id) : stOf(id));
A['rp-draft'] = async (d) => { const o = rpDoc(d.k, d.id); const P = d.P || (o && o.ruleProp); if (!o || !P) return; const k = S.skills.find((y) => y.id === P.skillId); const wf = wfOf(o.wf); const m = agentOf(wf, 'ketoan') || MODELS[1];
  const cust = d.k === 'ct' ? ctName(o) : (ctName(ctOf(o.contract)) || o.customerName || '');
  const prompt = 'Bạn là agent hỗ trợ kế toán. ' + (d.k === 'ct' ? 'Hợp đồng' : 'Bảng kê') + ' của khách "' + cust + '" bị ' + (P.who || 'người duyệt') + ' trả về với lý do: "' + P.reason + '". Kế toán nộp lại, KHÔNG sửa, giải trình rằng lý do trả về chưa đúng: "' + P.text + '".\n'
    + (k ? 'Skill "' + k.name + '" (của bước đã trả về) hiện có:\n' + String(curV(k).instructions || '').slice(0, 5000) + '\n' : '')
    + '\nSoạn MỘT quy tắc ngắn để thêm vào skill đó, để lần sau agent / người duyệt không trả về với cùng lý do khi gặp trường hợp như vậy. Chỉ dựa vào giải trình của kế toán, không thêm điều họ không nói; nêu rõ khi nào trường hợp đó hợp lệ và khi nào vẫn phải trả về. Quy tắc chỉ áp cho khách này thì ghi rõ tên khách. Trả JSON: {"desc": "tóm tắt một câu", "rule": "1–4 gạch đầu dòng markdown, tiếng Việt, ngôn ngữ nghiệp vụ", "scope": "khach hoặc chung", "note": "rủi ro nếu quy tắc quá rộng, không có thì để trống"}';
  S.busy['rp' + d.id] = 1; render();
  try { const j = parseJSON(await ai(wf, m, prompt)); await save(rpPath(d.k, d.id), { ruleProp: Object.assign({}, P, { status: 'ready', desc: String(j.desc || '').slice(0, 300), rule: String(j.rule || '').slice(0, 1500), scope: j.scope === 'khach' ? 'khach' : 'chung', note: String(j.note || '').slice(0, 300) }) }, true); }
  catch (e) { await save(rpPath(d.k, d.id), { ruleProp: Object.assign({}, P, { status: 'fail', err: String(e.message || e).slice(0, 200) }) }, true); } finally { S.busy['rp' + d.id] = 0; render(); } };
A['rp-apply'] = async (d) => { const o = rpDoc(d.k, d.id); const P = o && o.ruleProp; if (!P) return; const txt = String(S.draft['rp-t-' + d.id] != null ? S.draft['rp-t-' + d.id] : P.rule || '').trim(); if (txt.length < 10) return toast('Ghi quy tắc');
  const k = S.skills.find((y) => y.id === P.skillId); let msg = 'Đã lưu quy tắc'; const cust = d.k === 'ct' ? ctName(o) : (ctName(ctOf(o.contract)) || o.customerName || '');
  if (k) { const block = '\n\n## Không trả về với lý do này (kế toán xác nhận ' + dshow(isoDay(today())) + (P.scope === 'khach' && cust ? ', khách ' + cust : '') + ')\n' + txt + '\n- Lý do từng bị trả về: "' + String(P.reason || '').slice(0, 200) + '"\n';
    if (canSkill(k)) { const cv = curV(k); const n = Math.max(0, ...(k.versions || []).map((y) => y.v)) + 1; const v = { v: n, instructions: String(cv.instructions || '').trimEnd() + block, examples: cv.examples || [], ref: cv.ref || '', refsFrom: cv.v, note: 'Quy tắc không trả về: ' + (P.desc || txt.slice(0, 120)), at: nowISO(), by: S.me.id };
      const doc = skillDoc(k, (k.versions || []).concat([v]), n, {}); if (skBig(doc)) return toast('Skill quá lớn để thêm phiên bản'); await save('skills/' + k.id, doc); msg = 'Đã cập nhật skill ' + k.name + ' v' + n; }
    else { notify([k.owner].filter(Boolean), { kind: 'skill_nhap', t: pname(S.me.id) + ' đề xuất thêm quy tắc vào skill ' + k.name + ' (để không trả về cùng lý do): ' + txt.slice(0, 300), href: '#skill-' + k.id }); msg = 'Đã gửi người phụ trách skill ' + k.name + ' (' + pname(k.owner) + ')'; } }
  await save(rpPath(d.k, d.id), { ruleProp: Object.assign({}, P, { status: 'applied', rule: txt, by2: S.me.id, at2: nowISO() }) }, true); logEv(o.wf, 'thêm quy tắc không trả về', (k ? k.name + ': ' : '') + (P.desc || txt.slice(0, 160)), d.id); delete S.draft['rp-t-' + d.id]; toast(msg); };
A['rp-drop'] = async (d) => { const o = rpDoc(d.k, d.id); if (!o || !o.ruleProp) return; await save(rpPath(d.k, d.id), { ruleProp: Object.assign({}, o.ruleProp, { status: 'dropped' }) }, true); };
function rpCard(kind, o) { const P = o && o.ruleProp; if (!P || !['draft', 'ready', 'fail'].includes(P.status)) return ''; if (P.by !== (S.me && S.me.id) && !acts(wfOf(o.wf), kind === 'ct' ? ctPrep(wfOf(o.wf)) : 'ketoan')) return '';
  const k = S.skills.find((y) => y.id === P.skillId); const busy = S.busy['rp' + o.id]; const kk = ' data-k="' + kind + '" data-id="' + o.id + '"';
  const head = '<b>Lần sau không trả về với lý do này?</b> <span class="small muted">Bạn giải trình lý do trả về chưa đúng. Xác nhận quy tắc dưới đây để ghi vào skill ' + (k ? '<a href="#skill-' + esc(k.id) + '">' + esc(k.name) + '</a>' : 'của bước duyệt') + '.</span><div class="small"><b>Lý do trả về:</b> ' + esc(P.reason || '') + '<br><b>Giải trình:</b> ' + esc(P.text || '') + '</div>';
  if (P.status !== 'ready') return '<section class="card" style="border:1px solid var(--color-action-accent-primary)">' + head + '<div class="row" style="gap:8px">' + (busy ? '<span class="small muted">Agent đang soạn quy tắc…</span>' : (P.status === 'fail' ? '<span class="small muted">Chưa soạn được: ' + esc(P.err || '') + '</span>' : '') + '<button class="btn sm ai"' + kk + ' data-a="rp-draft">' + ic('spark', 's') + 'Agent soạn quy tắc</button>') + '<span class="sp"></span><button class="btn sm ghost"' + kk + ' data-a="rp-drop">Bỏ qua</button></div></section>';
  return '<section class="card" style="border:1px solid var(--color-action-accent-primary);gap:8px">' + head + '<label class="f small">Quy tắc agent đề xuất' + (P.scope === 'khach' ? ' (chỉ khách này)' : ' (chung)') + ': sửa nếu cần<textarea id="rp-t-' + o.id + '" data-dk="rp-t-' + o.id + '" rows="4">' + esc(S.draft['rp-t-' + o.id] != null ? S.draft['rp-t-' + o.id] : P.rule || '') + '</textarea></label>' + (P.note ? '<span class="small muted">' + esc(P.note) + '</span>' : '')
    + '<div class="row" style="gap:8px"><button class="btn sm ghost"' + kk + ' data-a="rp-drop">Bỏ qua</button><button class="btn sm"' + kk + ' data-a="rp-draft">Soạn lại</button><span class="sp"></span><button class="btn sm pri"' + kk + ' data-a="rp-apply">' + (k && canSkill(k) ? 'Xác nhận, cập nhật skill' : 'Xác nhận, gửi người phụ trách skill') + '</button></div></section>'; }
const rxBanner = (kind, o) => { const x = o && o.retExplain; if (!x || !(kind === 'ct' ? o.status === 'submitted' : REVIEWING.includes(o.status))) return ''; return '<div class="alert small"><div class="col" style="gap:2px"><b>Kế toán giải trình khi nộp lại</b> · ' + esc(pname(x.by)) + ' · ' + tshow(x.at) + '<span><b>Lý do trả về lần trước' + (x.who ? ' (' + esc(x.who) + ')' : '') + ':</b> ' + esc(x.reason || '') + '</span><span><b>' + (x.mode === 'wrong' ? 'Lý do trả về chưa đúng' : 'Đã sửa') + ':</b> ' + esc(x.text || '') + '</span></div></div>'; };
async function retSubmitExplain(kind, o, def) { const w = retWho(kind, o); const reason = o.returnNote || ''; const r = await retExplainAsk(reason, w.label, def); if (!r) return null;
  const k = retSkill(kind, o, w); const rp = r.mode === 'wrong' ? { status: 'draft', reason, text: r.text, who: w.label, role: w.role, agentId: w.agentId, skillId: k ? k.id : null, by: S.me.id, at: nowISO() } : null;
  return { mode: r.mode, text: r.text, reason, rp, rec: { at: nowISO(), by: S.me.id, mode: r.mode, text: r.text, reason, who: w.label } }; }
A['ct-submit'] = async (d) => {
  if (!ctContacts(ctOf(d.id)).to.length) return toast('Nhập email khách nhận bảng kê (ô Gửi tới) trước khi nộp hợp đồng');
  const ct = ctOf(d.id); const { P, cfg } = collectParams(ct);
  const low = Object.entries(P).filter(([, x]) => x.c != null && x.c < 0.8 && !x.ok); if (low.length) return toast('Còn ' + low.length + ' tham số độ tin cậy dưới 80% cần xác nhận');
  if (!cfg.code) return toast('Điền tên công ty trong file bảng kê raw');
  if (S.draft['prc-ed-' + d.id] && !(await prcPersist(ct, true))) return;
  if (!prcOf(ctOf(d.id))) return toast('Đặt phí dịch vụ & chiết khấu (hoặc cho agent đọc hợp đồng) trước khi nộp');
  const edited = Object.values(P).filter((x) => x.editedFrom != null).length; let note = '';
  if (edited && ct.status !== 'returned' && ((wfOf(ct.wf).rules || {}).hard || {}).reason !== false) { note = await ask('Bạn đã sửa ' + edited + ' giá trị agent đọc', 'Lý do sửa', { btn: 'Nộp' }); if (note == null) return; }
  /* agent sàng lọc đã trả về mà kế toán thấy thông tin đúng, nộp lại không sửa: ghi lý do giữ nguyên, chuyển thẳng người duyệt (agent không trả về lại) */
  let keep = ''; let RX = null;
  if (ct.status === 'returned') { RX = await retSubmitExplain('ct', ct, d.v); if (!RX) return; note = (note ? note + ' · ' : '') + 'Giải trình: ' + RX.text; if (RX.mode === 'wrong' && ct.gate && ct.gate.v === 'ret') keep = RX.text; }
  const wfc = wfOf(ct.wf); const hasRev = !!findStep(wfc, (x) => x.kind === 'ctreview'); const hasCfg = !!findStep(wfc, (x) => x.kind === 'config' || x.kind === 'activate') && !(wfc.options && wfc.options.stage2 === false);
  const nst = hasRev ? 'submitted' : hasCfg ? 'approved' : 'active';
  const hist = pushHist(ct.history, keep ? 'nộp lại, giữ nguyên' : 'nộp tham số', note);
  const upC = { params: P, cfg, custName: cleanName((P.ten || {}).v || ''), status: nst, submittedBy: S.me.id, returnNote: '', pdec: {}, review: null, history: hist };
  if (keep) upC.gate = Object.assign({}, ct.gate, { v: 'fwd', round: String(hist.length), at: nowISO(), note: 'Kế toán giữ nguyên thông tin agent đã trả về. Lý do: ' + keep });
  if (RX) { upC.retExplain = RX.rec; if (RX.rp) upC.ruleProp = RX.rp; }
  await save('contracts/' + d.id, upC, true); if (RX && RX.rp) A['rp-draft']({ k: 'ct', id: d.id, P: RX.rp });
  clearDrafts(['pv-', 'cf-']); logEv(ct.wf, 'nộp tham số hợp đồng', ctName(ct), ct.id); toast(hasRev ? 'Đã nộp cho ' + (RNAME[ctRole(wfc)] || 'người duyệt') : hasCfg ? 'Workflow không có bước duyệt tham số: chuyển thẳng sang đặt cấu hình' : 'Workflow không có bước duyệt và cấu hình: hợp đồng hiệu lực ngay');
};
/* duyệt hàng loạt: chỉ tham số có giá trị, chưa quyết, không bị sửa trên ô; mục "cần quyết định" luôn quyết từng mục */
function pdBulk(ct) {
  const PD = ct.pdec || {}; const FL = ((ct.review || {}).flags || []).reduce((a, f) => { a[f.id] = f; return a; }, {}); const P = ct.params || {}; const out = { ok: [], warn: [], block: [] };
  ctList(ct).map((p) => p.id).concat(FL.__prc ? ['__prc'] : []).forEach((pid) => { if (PD[pid]) return; const x = pid === '__prc' ? { v: 'x' } : P[pid] || {}; const f = FL[pid]; if (!x.v && !f) return;
    if (pid !== '__prc') { const el = $('#pv-' + pid); if (el && el.value.trim() !== (x.v || '')) return; }
    if (f && f.level === 'block') out.block.push(pid); else if (f && f.level === 'warn') out.warn.push(pid); else out.ok.push(pid); });
  return out;
}
A['pdec-bulk'] = async (d) => {
  const ct = ctOf(d.id); const B = pdBulk(ct); const ids = d.v === 'warn' ? B.warn : d.v === 'block' ? B.block : B.ok; if (!ids.length) return;
  let note = '';
  if (d.v === 'block') { note = await ask('Duyệt ' + ids.length + ' mục agent báo cần quyết định', 'Bạn giữ nguyên giá trị các mục: ' + ids.map((k) => pLabel(ct, k)).join('; ') + '. Lý do chung (bắt buộc, ghi cho từng mục)', { btn: 'Duyệt' }); if (note == null) return; if (!String(note).trim()) return toast('Ghi lý do khi duyệt mục cần quyết định'); }
  else if (d.v === 'warn') { note = await ask('Duyệt ' + ids.length + ' mục agent báo lưu ý', 'Lý do chung (ghi cho từng mục)', { btn: 'Duyệt' }); if (note == null) return; if (!note && ((wfOf(ct.wf).rules || {}).hard || {}).reason !== false) return toast('Ghi lý do khi duyệt mục lưu ý'); }
  const PD = JSON.parse(JSON.stringify(ct.pdec || {})); const at = nowISO(); ids.forEach((pid) => { PD[pid] = { v: 'ok', note, by: S.me.id, at, bulk: true }; });
  await save('contracts/' + d.id, { pdec: PD }, true); toast('Đã duyệt ' + ids.length + ' tham số');
};
A.pdec = async (d) => {
  const ct = ctOf(d.id); const wf = wfOf(ct.wf); const PD = JSON.parse(JSON.stringify(ct.pdec || {}));
  if (!d.v) { delete PD[d.p]; await save('contracts/' + d.id, { pdec: PD }, true); return; }
  const x = d.p === '__prc' ? { v: '' } : (ct.params || {})[d.p] || {}; const el = $('#pv-' + d.p); const nv = d.p === '__prc' ? '' : el ? el.value.trim() : x.v; const flag = ((ct.review || {}).flags || []).find((f) => f.id === d.p);
  let v = d.v, note = '';
  if (v === 'ok' && nv !== (x.v || '')) v = 'edit';
  if (v === 'ret') { note = await ask('Trả về tham số này', 'Lý do (Kế toán sẽ thấy)', { btn: 'Ghi nhận' }); if (!note) return; }
  else if (v === 'edit' || (flag && flag.level !== 'ok' && ((wf.rules || {}).hard || {}).reason !== false)) { note = await ask(v === 'edit' ? 'Bạn sửa giá trị agent đọc' : 'Agent báo ' + (flag.level === 'block' ? 'cần quyết định' : 'lưu ý') + ': ' + (flag.note || ''), 'Lý do quyết định', { btn: 'Ghi nhận' }); if (note == null) return; if (!note && v === 'edit') return toast('Sửa khác agent phải ghi lý do'); }
  PD[d.p] = { v, note, by: S.me.id, at: nowISO() };
  const up = { pdec: PD };
  if (v === 'edit') { const P = JSON.parse(JSON.stringify(ct.params || {})); const cur = P[d.p] || {}; if (cur.editedFrom == null && cur.src === 'ai') cur.editedFrom = cur.v; cur.v = nv; cur.ok = true; P[d.p] = cur; up.params = P; delete S.draft['pv-' + d.p]; }
  await save('contracts/' + d.id, up, true);
};
A['ct-review'] = async (d) => {
  const ct = ctOf(d.id); const wf = wfOf(ct.wf); const CR = ctRole(wf); const m = agentOf(wf, CR) || MODELS[1];
  S.busy['cr' + d.id] = 1; render();
  try {
    const SK = skillBlockStep(roleAgent(wf, CR), ['review', 'config', 'general'], stepSkills(wf, (x) => x.kind === 'ctreview'), ctName(ct));
    /* gửi kèm bản hợp đồng đã lưu: ảnh các trang được trích dẫn (tham số, biểu phí), tối đa 10 trang; tệp chưa mở trong phiên thì tự mở */
    let imgs = [], pdfNote = '';
    if (ct.noContract) pdfNote = '\nKHÁCH KHÔNG CÓ HỢP ĐỒNG (khách nhỏ): không có tệp để đối chiếu. Duyệt theo thông tin Kế toán điền và cấu hình Beautiful; không trả về vì thiếu hợp đồng, thiếu câu trích hay số trang. Chỉ nêu khi tham số mâu thuẫn nhau hoặc thiếu thông tin cần cho bảng kê (tên, MST, địa chỉ, email nhận, kỳ, biểu phí).';
    else try { if (!S.pdf[d.id] && (ct.assetId || ctFiles(ct).length)) { S.busy['cr' + d.id] = 'Đang mở hợp đồng đã lưu…'; render(); window.pdfjsLib.GlobalWorkerOptions.workerSrc = 'vendor/pdf.worker.min.js'; await renderPdfs(d.id, await loadCtBufs(d.id)); S.busy['cr' + d.id] = 1; }
      const pdf = S.pdf[d.id]; if (pdf && pdf.pages.length) { const cited = new Set(); Object.values(ct.params || {}).forEach((x) => { if (x && x.page) cited.add(+x.page); }); const pr = ct.pricing || {}; Object.values(pr.fees || {}).concat(pr.groups || []).forEach((x) => { if (x && x.page) cited.add(+x.page); });
        let list = [...cited].filter((n) => n >= 1 && n <= pdf.pages.length).sort((a, b) => a - b); if (!list.length) list = pdf.pages.slice(0, 8).map((p) => p.n); list = list.slice(0, 10);
        imgs = list.map((n) => pdf.pages[n - 1].blob).filter(Boolean); pdfNote = '\nĐÃ GỬI KÈM ảnh ' + imgs.length + ' trang của hợp đồng đã ký (' + ctFiles(ct).map((f) => f.name).join(', ') + '; ' + pdf.pages.length + ' trang), là các trang: ' + list.join(', ') + '. Đối chiếu tham số với chính các trang này, đừng nói chưa có hợp đồng; trang nào không gửi thì dựa vào câu trích.'; } }
    catch (e) { pdfNote = '\nChưa mở được tệp hợp đồng (' + (e.message || e) + '): đối chiếu theo câu trích và số trang của từng tham số.'; }
    const ask2 = (im, note) => ai(wf, m, SK.text + 'Bạn là agent hỗ trợ ' + RNAME[CR] + ' duyệt tham số hợp đồng trước khi đặt cấu hình.' + note + (ct.retExplain && ct.retExplain.text ? '\nLần trước hợp đồng bị trả về với lý do: "' + String(ct.retExplain.reason || '').slice(0, 500) + '". Kế toán nộp lại và giải trình (' + (ct.retExplain.mode === 'wrong' ? 'lý do trả về chưa đúng, thông tin đã đúng' : 'đã sửa theo lý do') + '): "' + String(ct.retExplain.text).slice(0, 800) + '". Xét giải trình này; không trả về lại cùng lý do nếu giải trình hợp lý theo hợp đồng.' : '') + '\nTham số ' + (RNAME[ctPrep(wf)] || 'Kế toán') + ' nộp (JSON; trich = câu trích từ hợp đồng): ' + JSON.stringify(Object.fromEntries(Object.entries(ct.params || {}).map(([k, x]) => [k, { v: x.v, trang: x.page, trich: x.quote ? String(x.quote).slice(0, 200) : undefined, tincay: x.c, suaTu: x.editedFrom }]))) + '\nCách dựng bảng kê: ' + JSON.stringify(ct.cfg || {}) + '\nBiểu phí dịch vụ & chiết khấu đã nộp (dùng để tính phí trên bảng kê): ' + (pricingTxt(ct) || 'CHƯA ĐẶT') + '\nKiểm cả biểu phí: so với các tham số và trích dẫn về phí dịch vụ, chiết khấu, VAT phí ở trên. Thêm đúng một cờ id "__prc" cho biểu phí: block khi thiếu loại dịch vụ hợp đồng có nêu, mức hay đơn vị (%, đồng/vé, đồng/booking) khác hợp đồng, bậc chiết khấu sai; warn khi cần lưu ý; ok khi khớp. Nhắc biểu phí trong phần text nếu có vấn đề.\nNguyên tắc công ty: ' + ((wf.rules || {}).soft || []).join('; ') + '\nViết 3–5 câu tiếng Việt: điều cần ' + RNAME[CR] + ' quyết định (ví dụ kỳ bảng kê thực tế khác hợp đồng), giá trị đáng ngờ, điểm cần đối chiếu. Không bịa số. Gắn cờ cho từng tham số đã có giá trị: level "block" khi người duyệt phải quyết định trước khi duyệt (giá trị khác cách đang làm thực tế hoặc mâu thuẫn), "warn" khi cần lưu ý, "ok" khi khớp. note: MỘT câu đầy đủ, dễ hiểu cho kế toán (dưới 35 chữ), nói rõ ở đâu trong hợp đồng, khác hay thiếu thế nào, và cần làm gì; không viết tắt hay cụt (ví dụ viết "Bản tiếng Việt ghi 10 ngày làm việc, bản tiếng Anh ghi 10 days (ngày lịch): cần xác nhận với khách dùng loại ngày nào", không viết "Bản Việt và Anh khác đơn vị ngày"). Trả JSON {"text":"...","flags":[{"id":"<mã tham số>","level":"block|warn|ok","note":"..."}]}', im.length ? { images: im } : undefined);
    /* mô hình giới hạn số ảnh: gửi lại ít trang hơn, cuối cùng chỉ dùng câu trích */
    let t; try { t = await ask2(imgs, pdfNote); } catch (e) { const mm = /at most (\d+) images?/i.exec(String((e && e.message) || '')); if (!imgs.length) throw e; const k = mm ? Math.max(0, +mm[1]) : 0; t = await ask2(imgs.slice(0, k), k ? pdfNote.replace(/ảnh \d+ trang/, 'ảnh ' + k + ' trang') : '\nKhông gửi được ảnh trang hợp đồng lần này: đối chiếu theo câu trích và số trang của từng tham số.'); }
    const j = parseJSON(t); const flags = (Array.isArray(j.flags) ? j.flags : []).filter((f) => f && (f.id === '__prc' || ctList(ct).some((p) => p.id === f.id)) && ['block', 'warn', 'ok'].includes(f.level)).map((f) => ({ id: f.id, level: f.level, note: String(f.note || '').slice(0, 160) }));
    await save('contracts/' + d.id, { review: { round: ctRound(ct), text: j.text || '', flags, agent: (roleAgent(wf, CR) || {}).name || '', model: m.name, at: nowISO() } }, true);
  } catch (e) { toast(e.message); } finally { S.busy['cr' + d.id] = 0; render(); }
};
A['ct-approve'] = async (d) => {
  const ct = ctOf(d.id); const wf = wfOf(ct.wf);
  if (ctSplit(wf) === 'tach' && ctAgent(wf) && !ctRvFresh(ct)) return toast('Cách duyệt hai bước: chờ agent duyệt trước (hoặc bấm Cho agent duyệt trước)');
  if (((wf.rules || {}).hard || {}).agent_first !== false && ctAgent(wf) && needsAgent(wf, (x) => x.kind === 'ctreview') && !ct.review) return toast('Cho agent so trước khi duyệt (quy tắc người + agent)');
  const PD = ct.pdec || {}; const rets = Object.keys(PD).filter((k) => PD[k].v === 'ret'); if (rets.length) return toast('Có ' + rets.length + ' tham số bạn chọn Trả về. Bấm Trả về Kế toán, hoặc đổi quyết định');
  const blk = ((ct.review || {}).flags || []).filter((f) => f.level === 'block' && !PD[f.id]); if (blk.length) return toast('Còn ' + blk.length + ' tham số agent báo cần quyết định: duyệt hoặc sửa từng tham số trước');
  const { P, cfg } = collectParams(ct); const changed = JSON.stringify(P) !== JSON.stringify(ct.params || {}) || JSON.stringify(cfg) !== JSON.stringify(ct.cfg || {});
  let note = ''; if (changed) { note = await ask('Bạn đã sửa tham số khi duyệt', 'Lý do', { btn: 'Duyệt' }); if (note == null) return; }
  await save('contracts/' + d.id, { params: P, cfg, status: (wf.options && wf.options.stage2 === false) || !findStep(wf, (x) => x.kind === 'config' || x.kind === 'activate') ? 'active' : 'approved', approvedBy: S.me.id, history: ctAgMark(pushHist(ct.history, 'duyệt tham số', note), ct) }, true);
  clearDrafts(['pv-', 'cf-']); logEv(ct.wf, 'duyệt tham số hợp đồng', ctName(ct), ct.id); toast('Đã duyệt, chuyển người thiết lập đặt cấu hình');
};
A['ct-return'] = async (d) => { const ct = ctOf(d.id); const PD = ct.pdec || {}; const pre = Object.keys(PD).filter((k) => PD[k].v === 'ret').map((k) => pLabel(ct, k) + (PD[k].note ? ': ' + PD[k].note : '')).join('; '); const n = await ask('Trả về ' + (RNAME[ctPrep(wfOf(ct.wf))] || 'Kế toán'), 'Lý do trả về', { btn: 'Trả về', value: pre }); if (!n) return; await save('contracts/' + d.id, { status: 'returned', returnNote: n, pdec: {}, history: ctAgMark(pushHist(ct.history, 'trả về', n), ct) }, true); logEv(ct.wf, 'trả về hợp đồng', n, ct.id); };
const cfgSave = async (ct, patch) => save('contracts/' + ct.id, { config: Object.assign({}, ct.config || {}, patch) }, true);
A['cfg-propose'] = async (d) => {
  const ct = ctOf(d.id); const wf = wfOf(ct.wf); const st = findStep(wf, (x) => x.kind === 'config') || { role: 'ketoan' }; const r = st.role === 'admin' ? 'ketoan' : st.role;
  const m = agentOf(wf, r) || MODELS[1]; const AG = roleAgent(wf, r);
  const SK = skillBlockStep(AG, ['config', 'extract', 'general'], stepSkills(wf, (x) => x.kind === 'config'), ctName(ct));
  const P = Object.fromEntries(ctList(ct).map((p) => { const x = (ct.params || {})[p.id]; return x && x.v ? [p.k, { v: x.v, trang: x.page, trich: x.quote, tep: x.file }] : null; }).filter(Boolean));
  S.busy['cfg' + d.id] = 'Agent đang đọc…'; render();
  try {
    const keys = CFG_BASE.map(([k, l]) => '- ' + k + ': ' + l).join('\n');
    const t = await ai(wf, m, SK.text + 'Bạn là agent đề xuất cấu hình hệ thống tính giá cho khách doanh nghiệp, dựa trên tham số hợp đồng đã duyệt (gồm phụ lục). Chỉ đề xuất các mục sau, mỗi mục một giá trị ngắn (ví dụ "2% trên giá phòng chưa VAT", "20.000 đ/vé/chiều", "8%", "1 đợt/tháng"):\n' + keys
      + '\nKhách: ' + ctName(ct) + '\nTham số hợp đồng: ' + JSON.stringify(P) + '\nCách dựng bảng kê đã duyệt: ' + JSON.stringify(ct.cfg || {})
      + '\nQuy tắc: chỉ lấy điều có trong tham số; không có thì value "" và note "Hợp đồng không nêu". Khách không dùng một loại booking (ví dụ không có quốc tế) thì ghi note rõ. Kỳ bảng kê: chỉ "1 đợt/tháng" hoặc "2 đợt/tháng". Chiết khấu ghi rõ tính trên gì. VAT phí dịch vụ ghi thuế suất áp cho phí dịch vụ (quốc tế thường 0%) nếu hợp đồng nêu.\nTrả đúng một JSON: {"summary":"1–2 câu","rows":{"<mã>":{"value":"...","note":"...","quote":"câu trích nếu có","page":<số hoặc null>,"confidence":0.9}}}');
    const j = parseJSON(t); const rows = {};
    CFG_BASE.forEach(([k]) => { const x = (j.rows || {})[k]; if (!x) return; rows[k] = { v: String(x.value || '').slice(0, 200), note: String(x.note || '').slice(0, 200), quote: String(x.quote || '').slice(0, 300), page: +x.page || null, conf: x.confidence == null ? null : +x.confidence }; });
    const c2 = ctOf(d.id); const items = JSON.parse(JSON.stringify((c2.config || {}).items || {}));
    Object.entries(rows).forEach(([k, x]) => { if (items[k] && items[k].val != null && items[k].src === 'nguoi') return; delete S.draft['cfv-' + k]; if (items[k]) items[k].val = x.v; });
    await cfgSave(c2, { proposal: { at: nowISO(), agent: AG ? AG.name : 'Agent cấu hình', model: m.name, summary: String(j.summary || '').slice(0, 400), rows }, items });
    logEv(ct.wf, 'agent đề xuất cấu hình', ctName(ct) + ' · ' + Object.values(rows).filter((x) => x.v).length + ' mục có giá trị', ct.id);
  } catch (e) { toast(e.message); } finally { S.busy['cfg' + d.id] = 0; render(); }
};
A['cfg-rm'] = async (d) => { const ct = ctOf(d.id); const c = ct.config || {}; if ((c.extra || []).some((x) => x.key === d.k)) return cfgSave(ct, { extra: c.extra.filter((x) => x.key !== d.k) }); await cfgSave(ct, { removed: [...new Set((c.removed || []).concat([d.k]))] }); };
A['cfg-restore'] = async (d) => { const ct = ctOf(d.id); await cfgSave(ct, { removed: [] }); };
A['cfg-add'] = async (d) => { const ct = ctOf(d.id); const l = String(($('#cfg-new') || {}).value || '').trim(); if (!l) return toast('Nhập tên mục'); const c = ct.config || {}; const key = 'x_' + C.norm(l).replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '').slice(0, 40) + '_' + Date.now().toString(36).slice(-3); await cfgSave(ct, { extra: (c.extra || []).concat([{ key, label: l.slice(0, 120) }]) }); };

A['cfg-tick'] = async (d, el) => { const ct = ctOf(d.id); const items = JSON.parse(JSON.stringify((ct.config || {}).items || {})); const old = $('#old-' + d.k); const vv = $('#cfv-' + d.k); const val = vv ? vv.value.trim() : cfgDefault(ct, d.k); if (el.checked && !val && !(await ask('Mục chưa có giá trị đặt', 'Ghi rõ vì sao vẫn đánh dấu đã đặt (ví dụ: hệ thống không có ô này)', { btn: 'Đánh dấu' }).then((n) => { if (n) items[d.k] = Object.assign({}, items[d.k], { note: n }); return n; }))) { el.checked = false; return; } items[d.k] = Object.assign({}, items[d.k], { done: el.checked, val, src: val !== cfgDefault(ct, d.k) ? 'nguoi' : 'de_xuat', old: old ? old.value.trim() : '', at: nowISO(), by: S.me.id }); await save('contracts/' + d.id, { config: Object.assign({}, ct.config || {}, { items, started: true }) }, true); };
A['cfg-done'] = async (d) => {
  const ct = ctOf(d.id); let why = '';
  if (!sysOk(ct)) { why = await ask('Cấu hình trên hệ thống chưa khớp hợp đồng', 'Lý do vẫn kích hoạt (ghi vào lịch sử)', { btn: 'Kích hoạt' }); if (why == null) return; if (!String(why).trim()) return toast('Ghi lý do kích hoạt khi hệ thống chưa khớp'); }
  await save('contracts/' + d.id, { status: 'active', config: Object.assign({}, ct.config, { doneBy: S.me.id, doneAt: nowISO(), sysOk: sysOk(ct) }), history: pushHist(ct.history, 'kích hoạt hợp đồng', sysOk(ct) ? 'Admin và Beautiful đã khớp hợp đồng' : 'Hệ thống chưa khớp. Lý do: ' + why) }, true);
  if (ct.rel === 'thay_the' && ct.relTo && ctOf(ct.relTo)) { const o = ctOf(ct.relTo); await save('contracts/' + o.id, { replacedBy: ct.id, history: pushHist(o.history, 'được thay thế bởi', ctName(ct)) }, true); }
  logEv(ct.wf, 'kích hoạt hợp đồng', ctName(ct), ct.id); toast('Hợp đồng đang hiệu lực');
};
const sysConfirm = (html, btn) => new Promise((res) => { let done = false;
  modal(html + '<div class="row"><button class="btn" data-m="close">Huỷ</button><button class="btn pri sp" data-m="ok">' + esc(btn) + '</button></div>', (a, m, close) => { if (a === 'ok') { done = true; close(); res(true); } });
  const obs = new MutationObserver(() => { if (!document.body.contains($('#sysok'))) { obs.disconnect(); if (!done) res(false); } }); obs.observe($('#layer'), { childList: true }); });
A['sys-keep'] = async (d) => { const ct = ctOf(d.id); const live = (S.sysLive || {})[d.id]; if (!ct || !live) return; const L = sysPlan(ct, live); if (L.adm.have == null) return;
  const why = await ask('Giữ hạn mức ' + vnd(L.adm.have) + ' đ trên Admin', 'Căn cứ giữ khác hợp đồng (' + vnd(L.adm.want) + ' đ), ví dụ văn bản điều chỉnh số…', { btn: 'Giữ hạn mức này' }); if (!why) return;
  await save('contracts/' + ct.id, { sys: Object.assign({}, ct.sys, { keepLimit: { val: L.adm.have, why, by: S.me.id, at: nowISO() } }), history: pushHist(ct.history, 'giữ hạn mức trên Admin', vnd(L.adm.have) + ' đ: ' + why) }, true);
  logEv(ct.wf, 'giữ hạn mức trên Admin', ctName(ct) + ': ' + vnd(L.adm.have) + ' đ (' + why + ')', ct.id); toast('Đã giữ hạn mức trên Admin');
  A['sys-read']({ id: ct.id, quiet: 1 }); };
A['sys-unkeep'] = async (d) => { const ct = ctOf(d.id); if (!ct) return; const k = (ct.sys || {}).keepLimit; if (!k) return;
  await save('contracts/' + ct.id, { sys: Object.assign({}, ct.sys, { keepLimit: null }), history: pushHist(ct.history, 'bỏ giữ hạn mức trên Admin, về theo hợp đồng') }, true);
  A['sys-read']({ id: ct.id, quiet: 1 }); };
A['sys-pick'] = (d) => { if (d.v === '0') delete S.draft['sys-pick-' + d.id]; else S.draft['sys-pick-' + d.id] = 1; render(); };
A['sys-find'] = async (d) => { const q = String(($('#sys-q-' + d.id) || {}).value || '').trim(); if (!q) return toast('Nhập tên hoặc mã số thuế');
  S.busy['sys' + d.id] = 'find'; render();
  try { const j = await sysCall('find', { q }); const ct = ctOf(d.id); const mst = ct ? sysMst(ct) : ''; const rk = (c) => (mst && c.taxCode === mst ? 0 : 2) + ({ CONFIRMED: 0, APPROVED: 1 }[c.status] != null ? { CONFIRMED: 0, APPROVED: 1 }[c.status] : 2) * 0.5;
  S.sysFind = S.sysFind || {}; S.sysFind[d.id] = (j.rows || []).slice().sort((a, b) => rk(a) - rk(b)); } catch (e) { toast(e.message); } finally { S.busy['sys' + d.id] = 0; render(); } };
A['sys-set'] = async (d) => { const ct = ctOf(d.id); if (!ct) return;
  await save('contracts/' + ct.id, { sys: Object.assign({}, ct.sys || {}, { cid: d.c, cname: d.n || '', setBy: S.me.id, setAt: nowISO(), snap: null }) }, true);
  delete S.draft['sys-pick-' + d.id]; if (S.sysLive) delete S.sysLive[d.id]; if (S.sysFind) delete S.sysFind[d.id]; A['sys-read']({ id: d.id }); };
A['sys-read'] = async (d) => { const ct = ctOf(d.id); if (!ct || !(ct.sys || {}).cid) return; const id = ct.id;
  S.busy['sys' + id] = 'read'; S.sysErr = S.sysErr || {}; delete S.sysErr[id]; render();
  try {
    const j = await sysCall('read', { corporate_id: ct.sys.cid }); S.sysLive = S.sysLive || {}; S.sysLive[id] = j;
    const L = sysPlan(ct, j); const snap = { at: j.at, admin: L.A ? (L.adm.same ? 'ok' : 'diff') : 'err', beau: L.B ? (L.nSame === 3 ? 'ok' : 'diff') : 'err', nSame: L.nSame };
    const o = (ct.sys || {}).snap || {}; const nm = L.A ? (L.A.display || L.A.name) : (ct.sys.cname || '');
    if (acts(wfOf(ct.wf), 'admin') && (o.admin !== snap.admin || o.beau !== snap.beau || o.nSame !== snap.nSame || nm !== ct.sys.cname)) await save('contracts/' + id, { sys: Object.assign({}, ct.sys, { snap, cname: nm }) }, true).catch(() => {});
  } catch (e) { S.sysErr[id] = e.message; if (!d.quiet) toast(e.message); }
  finally { S.busy['sys' + id] = 0; render(); } };
A['sys-push'] = async (d) => { const ct = ctOf(d.id); if (!ct) return; const id = ct.id; const live = (S.sysLive || {})[id]; if (!live) return toast('Bấm Kiểm tra lại trước');
  const L = sysPlan(ct, live); const t = d.t; const nm = esc((ct.sys || {}).cname || ct.sys.cid);
  let lines = [], payload = { target: t, corporate_id: ct.sys.cid, ct: id }, summary = '';
  if (t === 'admin') { if (!L.adm.want) return toast('Hợp đồng chưa có hạn mức tháng');
    lines = ['Hạn mức tháng (Contract Information › Monthly limit): ' + (L.adm.have != null ? vnd(L.adm.have) + ' đ' : 'chưa đặt') + ' → <b>' + vnd(L.adm.want) + ' đ</b>'];
    payload.admin = { monthly_limit: L.adm.want }; summary = 'Hạn mức tháng ' + vnd(L.adm.want) + ' đ';
  } else { if (L.effBad) return toast(L.effBad); const s = L.send; if (!s.terms && !s.pricing) return toast('Beautiful đã khớp hợp đồng');
    if (L.missing.length && L.feeDiff) return toast('Thiếu phí: ' + L.missing.join(', '));
    const cyc = (c) => c === 'half_month' ? 'nửa tháng / kỳ' : '1 tháng / kỳ';
    if (s.terms) lines.push('Kỳ & hoá đơn: ' + cyc(s.terms.statement_cycle) + ', chốt ngày ' + s.terms.statement_day + ', xuất HĐ sau ' + s.terms.invoice_days + ' ngày, hạn trả ' + s.terms.due_days + ' ngày');
    if (s.pricing && s.pricing.fees) lines.push('Phí dịch vụ (' + s.pricing.fees.length + ' dòng, đủ bộ): ' + L.feeRows.filter((r) => r.want && !r.same).map((r) => SYS_SVC_VI[r.svc] + ' ' + SYS_SCOPE_VI[r.scope].toLowerCase() + ' ' + esc(sysFeeTxt(r.want))).join('; '));
    if (s.pricing && s.pricing.rebate_groups) lines.push('Chiết khấu: ' + L.grpRows.filter((r) => !r.same).map((r) => r.want.services.map((x) => SYS_SVC_VI[x]).join(' + ') + ' ' + esc(sysGrpTxt(r.want))).join('; '));
    lines.push('Hiệu lực từ <b>' + dshow(L.eff) + '</b> (thêm phiên bản mới, phiên bản cũ giữ để tính lại kỳ trước)');
    payload.terms = s.terms || null; payload.pricing = s.pricing || null;
    summary = [s.terms ? 'kỳ & hoá đơn' : '', s.pricing && s.pricing.fees ? 'phí dịch vụ' : '', s.pricing && s.pricing.rebate_groups ? 'chiết khấu' : ''].filter(Boolean).join(', ') + ' · hiệu lực ' + dshow(L.eff); }
  const ok = await sysConfirm('<h2 id="sysok">Đẩy lên ' + (t === 'admin' ? 'Admin' : 'Beautiful') + '?</h2><p class="small">Doanh nghiệp <b>' + nm + '</b> <code class="small">' + esc(ct.sys.cid) + '</code></p><ul class="small" style="margin:0;padding-left:18px;display:flex;flex-direction:column;gap:6px">' + lines.map((x) => '<li>' + x + '</li>').join('') + '</ul><div class="alert warn small">Ghi thẳng vào hệ thống đang chạy thật' + (t === 'admin' ? ', thay giá trị hiện tại.' : '.') + '</div>', 'Đẩy lên ' + (t === 'admin' ? 'Admin' : 'Beautiful'));
  if (!ok) return;
  S.busy['sys' + id] = t; render();
  try {
    const r = await sysCall('push', payload);
    const at = nowISO(); const st = r.steps || [];
    const warn = st.map((x) => x.warn).filter(Boolean).join('; ');
    const rec = { at, by: S.me.id, target: t, ok: !!r.ok, summary: r.ok ? summary + (warn ? ' · ' + warn : '') : 'Lỗi: ' + (r.error || '') };
    await save('contracts/' + id, { sys: Object.assign({}, ct.sys, { pushes: ((ct.sys || {}).pushes || []).concat([rec]).slice(-20) }) }, true);
    logEv(ct.wf, 'đẩy cấu hình lên ' + (t === 'admin' ? 'Admin' : 'Beautiful'), ctName(ct) + ': ' + rec.summary, id);
    toast(r.ok ? 'Đã đẩy lên ' + (t === 'admin' ? 'Admin' : 'Beautiful') + (warn ? '. ' + warn : '') : 'Chưa đẩy được: ' + (r.error || ''));
  } catch (e) { toast(e.message); }
  finally { S.busy['sys' + id] = 0; render(); }
  A['sys-read']({ id, quiet: 1 }); };

/* --- bảng kê --- */

/* ===== Uts MCP: lấy dữ liệu vé máy bay, khách sạn và kỳ của khách thẳng từ back-office (thay cho tải file bảng kê raw); file hoá đơn MISA vẫn tải tay =====
   Connector của claude.ai (window.claude.use('mcp')); tên server thử lần lượt. Cột MCP đổi sang đúng tên cột file bảng kê raw để agent dựng như cũ. */
const UTS_NAMES = ['Beautiful MCP', 'Beautiful_MCP', 'Uts MCP', 'Uts_MCP', 'UTS MCP', 'uts', 'Uts', 'Beautiful'];
let utsName = null;
async function utsCall(tool, input) {
  let mcp = null; try { mcp = window.claude && window.claude.use ? await window.claude.use('mcp') : null; } catch (e) { mcp = null; }
  if (!mcp) throw new Error('Trang này chưa lấy được file bảng kê raw từ Beautiful (cần kết nối Uts MCP trên claude.ai). Tải tay file bảng kê raw từ Beautiful thay thế.');
  const names = utsName ? [utsName] : UTS_NAMES; let last = null;
  for (const n of names) { try { const r = await mcp.callTool(n, tool, input); utsName = n; const p = (r && r.payload) || r; return typeof p === 'string' ? JSON.parse(p) : (p && p.content && p.content[0] && p.content[0].text ? JSON.parse(p.content[0].text) : p); } catch (e) { last = e; if (!/not_connected|not.?found|unknown/i.test(String((e && e.code) || (e && e.message) || ''))) throw e; } }
  throw new Error('Chưa lấy được file bảng kê raw từ Beautiful: chưa kết nối Uts MCP trên claude.ai (' + ((last && (last.code || last.message)) || 'không thấy server') + ')');
}
const utsAvail = async () => { try { const m = window.claude && window.claude.use ? await window.claude.use('mcp') : null; return !!m; } catch (e) { return false; } };
async function utsAll(tool, input) { const out = []; let off = 0; for (let i = 0; i < 40; i++) { const r = await utsCall(tool, Object.assign({}, input, { limit: 500, offset: off })); out.push(...((r && r.rows) || [])); if (!r || r.next_offset == null || !r.truncated) break; off = r.next_offset; } return out; }
/* Tìm doanh nghiệp trên Beautiful theo nhiều cách gọi tên: tên trong file bảng kê raw, tên trên hợp đồng; đổi viết tắt (TMCP ↔ THƯƠNG MẠI CỔ PHẦN, TNHH, CP), bỏ "NGÂN HÀNG / CÔNG TY / BANK" để lấy phần tên riêng (ví dụ "NAM Á BANK" → "NAM Á"). Nhiều kết quả thì chọn tên khớp nhất */
const corpNz = (t) => String(t == null ? '' : t).normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/gi, 'd').toLowerCase().replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim();
const corpCands = (names) => { const out = []; const add = (x) => { x = String(x || '').replace(/\s+/g, ' ').trim(); if (x.length >= 2 && !out.some((y) => corpNz(y) === corpNz(x))) out.push(x); };
  names.filter(Boolean).forEach((n) => { add(n); add(String(n).replace(/\bTMCP\b/gi, 'THƯƠNG MẠI CỔ PHẦN').replace(/\bTNHH\b/gi, 'TRÁCH NHIỆM HỮU HẠN')); add(String(n).replace(/THƯƠNG MẠI CỔ PHẦN/gi, 'TMCP'));
    const core = String(n).replace(/\b(NGÂN HÀNG|NGAN HANG|CÔNG TY|CONG TY|TẬP ĐOÀN|THƯƠNG MẠI CỔ PHẦN|TMCP|CỔ PHẦN|TNHH|MTV|TRÁCH NHIỆM HỮU HẠN|BANK|JSC|CORPORATION|CORP|CO\.?,? ?LTD|LTD|VIỆT NAM|VIET NAM)\b/gi, ' ').replace(/[-–,.]/g, ' ').replace(/\s+/g, ' ').trim(); add(core); });
  return out; };
async function utsCorpFind(names) { const cands = corpCands(names); const want = cands.map(corpNz);
  for (const q of cands) { const r = await utsCall('corporate_terms', { corporate_name: q }); const rows = (r && r.rows) || []; if (!rows.length) continue;
    const score = (x) => { const n = corpNz(x.corporateName); return want.includes(n) ? 3 : want.some((w) => w && n.endsWith(' ' + w)) ? 2 : 1; };
    return rows.slice().sort((a, b) => score(b) - score(a))[0]; }
  return null; }
async function utsCorp(ct) {
  const c = ct.cfg || {}; if (c.utsCorpId) return { id: c.utsCorpId, name: c.utsCorpName || '' };
  const q = c.code || ctName(ct); const row = await utsCorpFind([c.code, ctName(ct), (ct.params || {}).ten, c.buyer]);
  if (!row) throw new Error('Không tìm thấy doanh nghiệp "' + q + '" trên back-office. Điền "Tên công ty trong file bảng kê raw" ở hợp đồng cho đúng tên.');
  await save('contracts/' + ct.id, { cfg: Object.assign({}, c, { utsCorpId: row.corporateId, utsCorpName: row.corporateName, utsTerms: { cycle: row.statementCycle, day: row.statementDay, hotelBasis: row.hotelDateBasis, flightBasis: row.flightDateBasis } }) }, true).catch(() => {});
  return { id: row.corporateId, name: row.corporateName, terms: row };
}
/* ===== P&L từ dữ liệu Beautiful (Uts MCP, chỉ đọc): doanh thu, giá vốn (cost_amount), lãi theo từng dòng bảng kê; cộng lại khớp profit_report của Beautiful.
   Doanh thu = số khách trả: Tổng thành tiền gồm phí dịch vụ, trừ chiết khấu (total_price_rebate_included), cộng phần cá nhân trả. Lãi = doanh thu − giá vốn (giá mua đầu vào). Kèm tách: giá bán dịch vụ, phí dịch vụ, chiết khấu.
   Ngày: vé theo ngày đặt, khách sạn theo ngày trả phòng (như sổ). Chỉ người giữ vai trò nội bộ (người thiết lập, CEO, CAO, Kế toán) xem được. ===== */
const plCan = () => { const r = myRoles(); return ['admin', 'ceo', 'cao', 'ketoan'].some((x) => r.includes(x)); };
function plRow(r, t) { const n = (v) => +v || 0; const sale = (t === 'hotel' ? n(r.booking_uts_total_amount_per_traveler) : n(r.total_fare_vat_included)); const rev = n(r.total_price_rebate_included) + n(r.personal_pay_amount); const cost = r.cost_amount == null ? null : n(r.cost_amount);
  return { t, corp: r.corporate_display_name || '', corpId: r.corporate_id || '', bk: t === 'hotel' ? (r.booking_code || r.booking_id || '') : (r.booking_departure_pnr || r.ticket_number || r.booking_id || ''), tk: t === 'flight' ? (r.ticket_number || '') : '', label: t === 'hotel' ? (r.property_name || '') + ' · ' + (r.traveler_full_name || '') : (r.service_details || '') + ' · ' + (r.passenger_name || ''), date: t === 'hotel' ? vnD(r.booking_check_out_date) : vnD(r.booking_date), month: (t === 'hotel' ? vnD(r.booking_check_out_date) : vnD(r.booking_date)).slice(3), status: r.booking_status || '', sale: sale + n(r.personal_pay_amount), rev, cost, reb: n(r.total_rebate_amount), fee: n(r.total_service_fee), profit: cost == null ? null : rev - cost }; }
async function plFetch(o) { const base = o.corpId ? { corporate_id: o.corpId } : {}; const svc = o.svc && o.svc.length ? o.svc : ['hotel', 'flight']; const rows = [];
  if (svc.includes('flight')) (await utsAll('flight_statement', Object.assign({}, base, { booking_date_from: o.from, booking_date_to: o.to, include_personal: true }))).forEach((r) => rows.push(plRow(r, 'flight')));
  if (svc.includes('hotel')) (await utsAll('hotel_statement', Object.assign({}, base, { checkout_date_from: o.from, checkout_date_to: o.to, include_personal: true }))).forEach((r) => rows.push(plRow(r, 'hotel')));
  return rows; }
const PL_SVC = { hotel: 'Khách sạn', flight: 'Vé máy bay' };
function plSum(rows, by) { const m = new Map(); rows.forEach((x) => { const k = by === 'booking' ? x.t + '|' + x.bk : by === 'khach' ? x.corpId : by === 'thang' ? x.month : x.t; let g = m.get(k);
    if (!g) { g = { key: k, label: by === 'booking' ? (PL_SVC[x.t] + ' ' + x.bk + ' · ' + x.label) : by === 'khach' ? x.corp : by === 'thang' ? 'Tháng ' + x.month : PL_SVC[x.t], corp: x.corp, date: x.date, n: 0, sale: 0, fee: 0, rev: 0, revC: 0, cost: 0, reb: 0, noCost: 0 }; m.set(k, g); }
    g.n++; g.sale += x.sale; g.fee += x.fee; g.rev += x.rev; g.reb += x.reb; if (x.cost == null) g.noCost++; else { g.cost += x.cost; g.revC += x.rev; } });
  return [...m.values()].map((g) => Object.assign(g, { sale: Math.round(g.sale), fee: Math.round(g.fee), rev: Math.round(g.rev), cost: Math.round(g.cost), reb: Math.round(g.reb), profit: g.noCost === g.n ? null : Math.round(g.revC - g.cost), margin: g.noCost === g.n || !g.revC ? null : Math.round((g.revC - g.cost) / g.revC * 1000) / 10 })); }
/* P&L theo bảng kê final của một kỳ: doanh thu = Tổng thành tiền trên bảng kê (đã gồm phí, cộng phí chặng Âu, Úc, Mỹ, Canada nếu có) − chiết khấu theo bậc của kỳ + phần cá nhân trả; giá vốn ghép từ Beautiful theo dòng (trường Giá vốn), dòng cũ chưa có thì tra lại theo số vé / mã booking */
async function plFromSt(st) { const X = stState(st); const L = X.L || {}; const ex = X.ex || {}; const ct = ctOf(st.contract) || {}; const pr = stPricing(st, ct); const plan = st.plan || {};
  const F0 = (L.fullF || []).filter((o, i) => o && !ex['f' + i]); const H = (L.fullH || []).filter((o, i) => o && !ex['h' + i]);
  const FRs = feeRatesOf(plan); const data = { flight: addFeeZone(F0, pr, FRs), hotel: H }; const RB = rebRates(data, pr);
  const need = data.flight.concat(H).some((o) => o['Giá vốn'] === undefined); let cF = null, cH = null; const nk = (x) => C.norm(String(x == null ? '' : x)).replace(/\s+/g, '');
  if (need) { const c = await utsCorp(ct); const ad = (d0, n) => new Date(Date.parse(d0) + n * 86400000).toISOString().slice(0, 10); const raw = await plFetch({ corpId: c.id, from: ad(st.from, -45), to: ad(st.to, 45) }); cF = {}; cH = {};
    raw.forEach((x) => { if (x.cost == null) return; const k = x.t === 'flight' ? x.tk || x.bk : x.bk; const M = x.t === 'flight' ? cF : cH; M[nk(k)] = (M[nk(k)] || 0) + x.cost; }); }
  const used = {}; const costOf = (o, t) => { if (o['Giá vốn'] !== undefined) return o['Giá vốn'] == null ? null : C.num(o['Giá vốn']); const M = t === 'flight' ? cF : cH; const k = nk(t === 'flight' ? (o['Số vé'] || o['Mã giao dịch (Chiều đi)'] || o['Mã giao dịch']) : o['Mã giao dịch']); if (!M || !(k in M)) return null; if (t === 'hotel') { if (used[k]) return 0; used[k] = 1; } return M[k]; };
  const row = (o, t) => { const tot = C.num(o['Tổng thành tiền bảng kê'] != null ? o['Tổng thành tiền bảng kê'] : o['Tổng thành tiền']) || 0; const rate = (RB[t === 'flight' ? 'vmb' : 'ks'] || {}).rate || 0; const reb = Math.round(tot * rate);
    const fee = t === 'flight' && FRs ? (o['Phí dịch vụ bảng kê'] || 0) : C.num(o['Tổng phí dịch vụ']) || 0; const pers = C.num(o['Cá nhân thanh toán']) || 0; const cost = costOf(o, t); const rev = tot - reb + pers;
    const bk = t === 'hotel' ? (o['Mã giao dịch'] || '') : (o['Mã giao dịch (Chiều đi)'] || o['Số vé'] || o['Mã giao dịch'] || '');
    return { t, corp: ctName(ct) || st.customerName || '', corpId: '', bk, label: t === 'hotel' ? (o['Tên khách sạn'] || '') + ' · ' + (o['Họ và tên Khách'] || '') : (o['Tên dịch vụ (Hành trình)'] || '') + ' · ' + (o['Họ và tên Khách'] || ''), date: String(t === 'hotel' ? o['Ngày checkout/Ngày về'] || '' : o['Ngày giao dịch'] || ''), month: '', sale: tot - fee + pers, fee, reb, rev, cost, profit: cost == null ? null : rev - cost }; };
  return { rows: data.flight.map((o) => row(o, 'flight')).concat(H.map((o) => row(o, 'hotel'))), rates: RB, matched: need }; }
const plTot = (rows) => plSum(rows.map((x) => Object.assign({}, x, { t: 'all' })), 'dich_vu')[0] || { n: 0, sale: 0, fee: 0, rev: 0, cost: 0, profit: null, reb: 0, margin: null, noCost: 0 };
const vnD = (sec) => { if (sec == null || sec === '') return ''; const d = new Date((+sec + 7 * 3600) * 1000); return String(d.getUTCDate()).padStart(2, '0') + '/' + String(d.getUTCMonth() + 1).padStart(2, '0') + '/' + d.getUTCFullYear(); };
const invNo = (x) => (/chưa cấp/i.test(String(x || '')) ? '' : (x || ''));
const payVi = (x) => (x === 'traveller' ? 'Cá nhân' : x === 'corporate' ? 'Doanh nghiệp' : (x || ''));
function utsFlight(r, i) {
  return Object.assign({ 'STT': i + 1, 'Tên công ty': r.corporate_display_name, 'Tên dịch vụ (Hành trình)': r.service_details, 'Nội địa/Quốc tế': r.domestic_or_international, 'Ngày giao dịch': vnD(r.booking_date), 'Trạng thái': r.booking_status, 'Người đặt dịch vụ': r.booker_full_name, 'Email người đặt': r.booker_email, 'Người duyệt chuyến đi': r.trip_approver_full_names || r.approver_full_names || null, 'Bypass approve name': r.passed_approver_fullnames || null, 'Bypass approve email': r.passed_approver_emails || null, 'Tờ trình chuyến đi': r.trip_passed_files || null, 'Trip ID': r.trip_code, 'Phòng ban': r.department_name, 'Pháp nhân': r.legal_entity || null, 'Họ và tên Khách': r.passenger_name, 'Chức danh hành khách': r.level_name, 'Mã cán bộ': r.employee_id || null, 'Cost center': r.cost_center_name, 'Số vé': r.ticket_number, 'Hạng vé': r.departure_flight_fare_class, 'Hạng ghế chuyến đi': r.departure_flight_seat_class, 'Hạng ghế chuyến về': r.return_flight_seat_class || null, 'Ngày checkin/Ngày đi': vnD(r.booking_departure_departure_date), 'Ngày checkout/Ngày về': vnD(r.booking_return_departure_date) || null, 'Tên chuyến đi': r.trip_name, 'Đơn giá': r.quantity ? r.total_fare_vat_included / r.quantity : r.total_fare_vat_included, 'Số lượng': r.quantity, 'Thành tiền chưa VAT': r.total_fare_vat_excluded, 'VAT': r.fare_vat, 'Thành tiền': r.total_fare_vat_included, 'Phí dịch vụ chưa VAT': r.service_fee_vat_excluded, 'VAT phí dịch vụ': r.vat_service_fee_amount, 'Tổng phí dịch vụ': r.total_service_fee, 'Chiết khấu trước VAT': r.rebate_vat_excluded, 'VAT chiết khấu': r.vat_rebate_amount, 'Tổng tiền chiết khấu': r.total_rebate_amount, 'Tổng thành tiền': r.total_price_rebate_excluded, 'Người thanh toán': payVi(r.payer), 'Cá nhân thanh toán': r.personal_pay_amount, 'Mã giao dịch (Chiều đi)': r.booking_departure_pnr, 'Mã giao dịch (Chiều về)': r.booking_return_pnr || null, 'Số hóa đơn': invNo(r.invNo), 'Link hóa đơn': r.invTransactionID ? 'https://www.meinvoice.vn/tra-cuu/?sc=' + r.invTransactionID : null, 'Tờ trình đổi/hoàn vé': r.approval_file_urls || null, 'Bypass': bypassOf(r), 'Ghi chú': r.note || null }, { 'Giá vốn': r.cost_amount == null ? null : +r.cost_amount, 'Pháp nhân người đặt': r.booker_legal_entity || null, 'Tổng sau chiết khấu': r.total_price_rebate_included, 'Mã giao dịch chiều về (khứ hồi)': r.booking_return_departure_date ? (r.booking_return_pnr || null) : null, '__depTs': r.booking_departure_departure_date || r.booking_return_departure_date || null });
}
/* khách sạn: mỗi khách một dòng, tiền của booking chỉ ghi ở dòng đầu (như file bảng kê raw gộp ô), không nhân lên */
function utsHotels(rows) {
  const seen = {}; const MONEY = ['Đơn giá', 'Đơn giá chưa VAT', 'Số lượng phòng', 'Số lượng đêm', 'Thành tiền chưa VAT', 'VAT', 'Thành tiền (đã VAT)', 'Phí dịch vụ chưa VAT', 'VAT phí dịch vụ', 'Tổng phí dịch vụ', 'Chiết khấu trước VAT', 'VAT chiết khấu', 'Tổng tiền chiết khấu', 'Tổng thành tiền', 'Cá nhân thanh toán', 'Giá vốn', 'Tổng sau chiết khấu'];
  const SUMC = MONEY.filter((c) => !['Đơn giá', 'Đơn giá chưa VAT', 'Số lượng phòng', 'Số lượng đêm'].includes(c));
  /* số đêm mỗi phòng = số đêm phòng (quantity) / số phòng; Uts có booking nhiều phòng ghi booking_total_room_nights là số đêm chứ không phải tổng đêm phòng.
     Dòng điều chỉnh (gia hạn) giữ số đêm của chính dòng đó. Không có quantity thì tổng đêm phòng / số phòng như trước */
  const nightsOf = (r) => { const q = +r.quantity, n = +r.booking_rooms || 1; if (q > 0 && Number.isInteger(q / n)) return q / n; return r.booking_rooms ? Math.round(r.booking_total_room_nights / r.booking_rooms) : r.booking_total_room_nights; };
  return rows.map((r, i) => { const o = { 'STT': i + 1, 'Tên công ty': r.corporate_display_name, 'Tên khách sạn': r.property_name, 'Địa bàn': r.property_address, 'Hạng phòng': r.property_room_type_name, 'Nội địa/Quốc tế': r.location_type, 'Ngày giao dịch': vnD(r.booking_date), 'Trạng thái': r.booking_status, 'Người đặt dịch vụ': r.booker_full_name, 'Email người đặt': r.booker_email, 'Người duyệt chuyến đi': r.trip_approver_full_names || r.approver_full_names || null, 'Bypass approve name': r.passed_approver_fullnames || null, 'Bypass approve email': r.passed_approver_emails || null, 'Tờ trình chuyến đi': r.trip_passed_files || null, 'Trip ID': r.trip_code, 'Phòng ban': r.department_name, 'Pháp nhân': r.legal_entity || null, 'Ngày checkin/Ngày đi': vnD(r.booking_check_in_date), 'Họ và tên Khách': r.traveler_full_name, 'Chức danh hành khách': r.level_name, 'Mã cán bộ': r.employee_id || null, 'Giới tính': r.user_gender || null, 'Cost center': r.cost_center_name, 'Ngày checkout/Ngày về': vnD(r.booking_check_out_date), 'Tên chuyến đi': r.trip_name, 'Đơn giá': r.unit_price_per_traveler_per_night, 'Đơn giá chưa VAT': r.unit_price_vat_excluded, 'Thuế suất': r.booking_vat_rate || null, 'Hạn mức policy/phòng/đêm (đã VAT)': r.policy_amount, 'Số lượng phòng': r.booking_rooms > 1 && r.traveler_room_index != null ? 1 : r.booking_rooms, 'Số lượng đêm': nightsOf(r), 'Thành tiền chưa VAT': r.total_amount_vat_excluded, 'VAT': r.vat_amount, 'Thành tiền (đã VAT)': r.booking_uts_total_amount_per_traveler, 'Phí dịch vụ chưa VAT': r.service_fee_vat_excluded, 'VAT phí dịch vụ': r.vat_service_fee_amount, 'Tổng phí dịch vụ': r.total_service_fee, 'Chiết khấu trước VAT': r.rebate_vat_excluded, 'VAT chiết khấu': r.vat_rebate_amount, 'Tổng tiền chiết khấu': r.total_rebate_amount, 'Tổng thành tiền': r.total_price_rebate_excluded, 'Người thanh toán': payVi(r.payer), 'Cá nhân thanh toán': r.personal_pay_amount, 'Mã giao dịch': r.booking_code, 'Số hóa đơn': invNo(r.invNo), 'Link hóa đơn': r.invTransactionID ? 'https://www.meinvoice.vn/tra-cuu/?sc=' + r.invTransactionID : null, 'Tờ trình đổi/hoàn phòng': r.approval_file_urls || null, 'Bypass': bypassOf(r), 'Ghi chú': r.note || null };
    /* Uts: mỗi dòng là phần tiền của một khách (booking 2 khách 1 phòng: mỗi khách một nửa). Gom tiền các khách cùng phòng của cùng một dòng giao dịch
       (cùng booking, cùng thời điểm, cùng phòng, cùng trạng thái) vào dòng khách đầu, làm tròn đồng; dòng khách sau để trống tiền, như ô gộp của bảng kê.
       Số phòng, số đêm, đơn giá chỉ ghi ở dòng đầu. */
    /* khách cùng phòng khác cost center (TPB): không gộp tiền, mỗi cost center giữ phần tiền, số phòng, số đêm của mình */
    o['Giá vốn'] = r.cost_amount == null ? null : +r.cost_amount; o['Pháp nhân người đặt'] = r.booker_legal_entity || null; o['Tổng sau chiết khấu'] = r.total_price_rebate_included;
    const k = r.booking_id + '|' + r.booking_code + '|' + r.booking_date + '|' + (r.traveler_room_index == null ? 'x' : r.traveler_room_index) + '|' + r.booking_status + '|' + String(r.cost_center_name || '').trim();
    if (seen[k]) { const f = seen[k]; SUMC.forEach((c) => { if (o[c] != null && o[c] !== '') f[c] = (+f[c] || 0) + (+o[c] || 0); }); MONEY.forEach((c) => { o[c] = null; }); } else seen[k] = o; return o; })
    .map((o) => { SUMC.forEach((c) => { if (typeof o[c] === 'number') o[c] = Math.round(o[c]); }); return o; }); /* tiền gom theo phòng làm tròn đồng; khách cần giữ số lẻ (Bản Việt) lấy đơn giá chưa VAT của Uts */
}
/* lấy file bảng kê raw của kỳ từ Uts: vé theo ngày đặt, khách sạn theo ngày trả phòng (theo điều khoản của khách), nới thêm 7 ngày hai đầu để agent thấy dòng sát kỳ */
async function utsFetchRaw(sid) {
  const s = stOf(sid); const ct = ctOf(s.contract) || {};
  S.busy['raw' + sid] = 'Đang tìm khách trên Beautiful…'; render();
  try {
    const corp = await utsCorp(ct); const cf = ctOf(s.contract).cfg || {}; const t = cf.utsTerms || {};
    /* bảng kê chọn đúng khoảng Từ ngày – Đến ngày người tạo chọn, theo ngày lọc của khách (Cách dựng bảng kê; chưa đặt thì theo điều khoản back-office).
       Lấy thêm 31 ngày hai đầu chỉ để tìm dòng liên quan ngoài kỳ (cùng mã, cùng chuyến) và dòng có thể đã tính kỳ trước: không tự vào bảng kê trừ khi hồ sơ khách bật "related" */
    const shift = (iso, n) => { const d = fromIso(iso); d.setDate(d.getDate() + n); return isoDay(d); }; const f0 = shift(s.from, -31), t0 = shift(s.to, 31);
    const fDep = cf.flightBy ? cf.flightBy === 'Ngày checkin/Ngày đi' : t.flightBasis === 'check_out_date';
    const hBook = cf.hotelBy ? cf.hotelBy === 'Ngày giao dịch' : t.hotelBasis === 'booking_date';
    S.busy['raw' + sid] = 'Đang lấy vé máy bay của ' + (corp.name || ctName(ct)) + ' (kỳ ' + dshow(s.from) + '–' + dshow(s.to) + ')…'; render();
    const fl = await utsAll('flight_statement', fDep ? { corporate_id: corp.id, departure_date_from: f0, departure_date_to: t0, include_personal: true } : { corporate_id: corp.id, booking_date_from: f0, booking_date_to: t0, include_personal: true });
    S.busy['raw' + sid] = 'Đang lấy khách sạn…'; render();
    const ho = await utsAll('hotel_statement', hBook ? { corporate_id: corp.id, booking_date_from: f0, booking_date_to: t0, include_personal: true } : { corporate_id: corp.id, checkout_date_from: f0, checkout_date_to: t0, include_personal: true });
    const raw = { flight: fl.map(utsFlight), hotel: utsHotels(ho), uts: true };
    if (!raw.flight.length && !raw.hotel.length) throw new Error('Beautiful không có giao dịch nào của khách trong kỳ này');
    S.raw[sid] = raw; const nm = 'Raw Beautiful · kỳ ' + dshow(s.from) + '–' + dshow(s.to);
    await save('statements/' + sid, { files: { flight: nm + ' (vé theo ' + (fDep ? 'ngày bay' : 'ngày đặt') + ')', hotel: nm + ' (khách sạn theo ' + (hBook ? 'ngày đặt' : 'ngày trả phòng') + ')' }, rawRows: { flight: raw.flight.length, hotel: raw.hotel.length }, rawSource: 'uts' }, true);
    logEv(s.wf, 'lấy file bảng kê raw từ Beautiful', raw.flight.length + ' dòng vé, ' + raw.hotel.length + ' dòng khách sạn · ' + (corp.name || ''), sid);
  } catch (e) { toast(e.message || 'Chưa lấy được file bảng kê raw từ Beautiful'); S.busy['raw' + sid] = 0; render(); return false; }
  S.busy['raw' + sid] = 0; await agentBuild(sid); return true;
}
/* tải về file bảng kê raw của kỳ: lấy thẳng từ Beautiful đúng kỳ và mốc ngày của khách; bảng kê dựng từ file tải tay thì xuất lại các dòng của kỳ đã lưu (giữ + agent loại) */
A['raw-dl'] = async (d) => {
  const s = stOf(d.id); if (!s) return; if (!downloads) return toast('Trang này chưa được phép tải file');
  S.busy['rdl' + d.id] = 1; render();
  try {
    let F = [], H = [], src = '';
    if (s.rawSource === 'uts') { const ct = ctOf(s.contract) || {}; const corp = await utsCorp(ct); const cf = ct.cfg || {}; const t = cf.utsTerms || {};
      const fDep = cf.flightBy ? cf.flightBy === 'Ngày checkin/Ngày đi' : t.flightBasis === 'check_out_date'; const hBook = cf.hotelBy ? cf.hotelBy === 'Ngày giao dịch' : t.hotelBasis === 'booking_date';
      const fl = await utsAll('flight_statement', fDep ? { corporate_id: corp.id, departure_date_from: s.from, departure_date_to: s.to, include_personal: true } : { corporate_id: corp.id, booking_date_from: s.from, booking_date_to: s.to, include_personal: true });
      const ho = await utsAll('hotel_statement', hBook ? { corporate_id: corp.id, booking_date_from: s.from, booking_date_to: s.to, include_personal: true } : { corporate_id: corp.id, checkout_date_from: s.from, checkout_date_to: s.to, include_personal: true });
      F = fl.map(utsFlight); H = utsHotels(ho); src = 'Beautiful (vé theo ' + (fDep ? 'ngày bay' : 'ngày đặt') + ', khách sạn theo ' + (hBook ? 'ngày đặt' : 'ngày trả phòng') + ')'; }
    else if (S.raw[s.id] && !S.raw[s.id].uts) { F = S.raw[s.id].flight || []; H = S.raw[s.id].hotel || []; src = 'file bảng kê raw đã tải tay'; }
    else { const L = S.lines[s.id] || {}; F = (L.fullF || []).concat(L.exF || []); H = (L.fullH || []).concat(L.exH || []); src = 'file bảng kê raw đã tải tay (dòng của kỳ)';
      const obj = (cols) => (r) => Object.fromEntries(cols.map((c, i) => [c, r[i]])); if (!F.length && (L.flights || []).length) F = L.flights.map(obj(C.FLIGHT_COLS)); if (!H.length && (L.hotels || []).length) H = L.hotels.map(obj(C.HOTEL_COLS)); }
    if (!F.length && !H.length) throw new Error('Không có dòng nào trong kỳ để tải');
    const clean = (rows) => rows.map((o) => Object.fromEntries(Object.entries(o).filter(([k]) => !/^__/.test(k) && !['Giá vốn', 'Tổng sau chiết khấu', 'Mã giao dịch chiều về (khứ hồi)', 'Bypass'].includes(k))));
    const wb = XLSX.utils.book_new(); if (F.length) XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(clean(F)), 'Vé máy bay'); if (H.length) XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(clean(H)), 'Khách sạn');
    const name = 'Raw_Beautiful_' + String(s.code || s.customerName || 'KH').replace(/[^\w\-]+/g, '_').slice(0, 30) + '_' + s.from + '_' + s.to + '.xlsx';
    await downloads.save({ filename: name, data: new Blob([XLSX.write(wb, { bookType: 'xlsx', type: 'array' })], { type: XLSX_MIME }) });
    logEv(s.wf, 'tải file bảng kê raw', name + ' · ' + F.length + ' dòng vé, ' + H.length + ' dòng khách sạn · nguồn ' + src, s.id);
  } catch (e) { toast(e.message || 'Chưa tải được file bảng kê raw'); } finally { S.busy['rdl' + d.id] = 0; render(); }
};
A['uts-raw'] = async (d) => { const s = stOf(d.id);
  if (!s.build) { const nd = attNeeds(s); const miss = [nd.misa && !((s.misa || {}).rows || []).length ? 'hoá đơn MISA' : '', nd.alloc && !((s.alloc || {}).rows || []).length ? 'file phân bổ' : ''].filter(Boolean);
    if (miss.length && (await ask('Chưa có ' + miss.join(' và '), 'Khách này cần ' + miss.join(' và ') + '. Tải ở bước 1 trước sẽ đầy đủ hơn. Vẫn lấy dữ liệu và dựng? (file phân bổ tải sau không cần dựng lại; hoá đơn MISA tải sau thì agent dựng lại) Ghi chú (không bắt buộc)', { btn: 'Vẫn dựng', optional: true })) == null) return; }
  if (s.build && Object.keys(s.rowNotes || {}).length && !(await ask('Lấy lại dữ liệu sẽ dựng lại bảng kê và xoá các xử lý dòng hiện có', 'Lý do', { btn: 'Lấy lại' }))) return; await utsFetchRaw(d.id); };
/* kỳ của khách trên back-office, cho trang Tạo bảng kê */
/* đóng ô chọn khách khi bấm ra ngoài hoặc Esc */
document.addEventListener('click', (e) => { if (S.draft && S.draft['sn-open'] && !(e.target.closest && e.target.closest('.sn-wrap'))) { S.draft['sn-open'] = 0; render(); } });
document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && S.draft && S.draft['sn-open']) { S.draft['sn-open'] = 0; render(); } });
A['sn-open'] = () => { S.draft['sn-open'] = !S.draft['sn-open']; render(); if (S.draft['sn-open']) setTimeout(() => { const q = document.getElementById('sn-q'); if (q) q.focus(); }, 20); };
A['sn-pick'] = (d) => { S.draft['sn-ct'] = d.v; S.draft['sn-open'] = 0; S.draft['sn-q'] = ''; render(); };
A['sn-per'] = (d) => { S.draft['sn-from'] = d.f; S.draft['sn-to'] = d.t; S.draft['sn-lbl'] = d.l || ''; render(); };
A['st-create'] = async (d) => {
  const ctid = ($('#sn-ct') || {}).value; const ct = ctOf(ctid); const f = ($('#sn-from') || {}).value, t = ($('#sn-to') || {}).value;
  if (!ct || !f || !t) return toast('Chọn khách và kỳ (từ ngày, đến ngày)'); if (t < f) return toast('Đến ngày phải sau từ ngày');
  const from = fromIso(f), to = fromIso(t); const nd0 = attNeeds({ wf: d.id, contract: ctid, customerName: ctName(ct), code: (ct.cfg || {}).code || '' }); const useUts = !nd0.misa && !nd0.alloc;
  const dup = S.sts.find((s) => s.contract === ctid && s.from === f && s.to === t && s.status !== 'superseded'); if (dup) { toast('Kỳ này đã có bảng kê'); location.hash = '#st-' + dup.id; return; }
  const lbl = S.draft['sn-lbl'] || ''; const dot = /đợt 1/i.test(lbl) ? 1 : /đợt 2/i.test(lbl) ? 2 : 0;
  const ref2 = db.collection('statements').doc(rid());
  await ref2.set({ wf: d.id, contract: ctid, customerName: ctName(ct), code: (ct.cfg || {}).code || '', contractNo: ((ct.params || {}).so || {}).v || '', from: f, to: t, dot, periodLabel: lbl, version: 1, status: 'draft', createdAt: nowISO(), createdBy: S.me.id, rowNotes: {}, acks: {}, reviews: {}, approvals: [] });
  ['sn-from', 'sn-to', 'sn-lbl'].forEach((k) => delete S.draft[k]);
  logEv(d.id, 'tạo bảng kê', ctName(ct) + ' ' + C.dstr(from) + '–' + C.dstr(to), ref2.id); location.hash = '#st-' + ref2.id;
  if (useUts) setTimeout(() => utsFetchRaw(ref2.id), 600);
};
/* file kèm khách cần (dòng "Cần file kèm:" trong hồ sơ khách của skill lập bảng kê) */
function attNeeds(s) {
  const wf = wfOf(s.wf); const ct = ctOf(s.contract) || {}; let txt = ''; try { const cs = custSkillRef(s, { wf, ct }); txt = cs && cs.r ? String(cs.r.content || '') : ''; } catch (e) { txt = ''; }
  const line = (txt.match(/^[-*]\s*Cần file kèm:[^\n]*/gim) || []).join(' ');
  return { misa: /MISA|hoá đơn|hóa đơn/i.test(line), alloc: /phân bổ/i.test(line) };
}
function attPanel(s, id) {
  const nd = attNeeds(s); const mi = s.misa && (s.misa.rows || []).length ? s.misa : null; const al = s.alloc && (s.alloc.rows || []).length ? s.alloc : null;
  const row = (t, need, have, txt, kind) => '<div class="row fixrow" style="gap:10px;flex-wrap:wrap"><b class="small" style="min-width:230px">' + t + '</b>' + (have ? tag('Đã có', 'ok') + '<span class="small">' + txt + '</span><button class="btn sm ghost" data-a="att-rm" data-id="' + id + '" data-v="' + kind + '">Bỏ</button>' : need ? tag('Khách này cần', 'warn') + '<span class="small muted">chưa tải</span>' : '<span class="small muted">không bắt buộc với khách này</span>') + '</div>';
  return '<div class="col" style="gap:0;border:1px solid var(--color-border-secondary);border-radius:10px">'
    + row('Hoá đơn MISA ("Bảng kê hoá đơn đã sử dụng")', nd.misa, mi, mi ? mi.rows.length + ' hoá đơn · ' + esc((mi.files || []).join(', ')) : '', 'misa')
    + row('File phân bổ của khách (Xuất hd / Charge to / Phân bổ)', nd.alloc, al, al ? al.rows.length + ' dòng · ' + esc((al.files || []).join(', ')) : '', 'alloc')
    + '</div><div class="row" style="gap:8px;margin-top:8px"><label class="btn sm" style="cursor:pointer">' + ic('upload', 's') + 'Chọn file hoá đơn / phân bổ<input type="file" multiple accept=".xlsx,.xls" hidden data-raw="' + id + '"></label><span class="small muted">chọn nhiều file cùng lúc, máy tự nhận loại</span></div>';
}
A['att-rm'] = async (d) => { const s = stOf(d.id); await save('statements/' + d.id, d.v === 'misa' ? { misa: null } : { alloc: null }, true); s[d.v] = null; logEv(s.wf, 'bỏ file kèm', d.v === 'misa' ? 'hoá đơn MISA' : 'file phân bổ', d.id); render(); };
async function onRaw(sid, files) {
  const s = stOf(sid); if (!files || !files.length) return;
  /* kế toán chọn nhầm bảng kê đã sửa (file máy xuất: có sheet CẢNH BÁO / cột "Kiểm tra (nội bộ)" / đúng tên sheet của mẫu) vào ô file bảng kê raw: lưu làm bản Excel đã sửa, không dựng lại từ đầu */
  if (files.length === 1 && s.build) { try { const wb0 = XLSX.read(await files[0].arrayBuffer(), { type: 'array', sheetRows: 40 }); const tpS = (((s.plan || {}).template || {}).sheets || []).map((x) => x.sheet).filter(Boolean);
    const mine = wb0.SheetNames.some((n) => (((s.plan || {}).template || {}).internalSheets || INTERNAL_SHEETS).includes(n)) || (tpS.length && tpS.every((n) => wb0.SheetNames.includes(n))) || wb0.SheetNames.some((n) => JSON.stringify(XLSX.utils.sheet_to_json(wb0.Sheets[n], { header: 1, defval: null }).slice(0, 40)).includes('Kiểm tra (nội bộ)'));
    if (mine) { toast('File này là bảng kê đã sửa, máy lưu làm bản Excel kế toán sửa (file sẽ gửi cấp duyệt và khách)'); return onManualFile(sid, files[0]); } } catch (e) { /* đọc như file raw */ } }
  S.busy['raw' + sid] = 'Đang đọc ' + files.length + ' tệp…'; render();
  let allocOnly = false; let attachOnly = false; let gotAl = 0;
  try {
    /* cùng một lần chọn: file bảng kê raw vé, khách sạn và file hoá đơn MISA ("Bảng kê hoá đơn đã sử dụng"), máy tự nhận loại */
    const raw = { flight: [], hotel: [] }; const names = {}; const inv = {}; const invNames = []; const al = []; const alNames = [];
    for (const f of files) { const wb = XLSX.read(await f.arrayBuffer(), { type: 'array' }); for (const sn of wb.SheetNames) { const aoa = XLSX.utils.sheet_to_json(wb.Sheets[sn], { header: 1, raw: true, defval: null });
      /* file phân bổ của khách (có cột Xuất hd / Charge to): nhận trước raw; sheet ẩn (kỳ cũ) bỏ qua */
      const hid = ((wb.Workbook || {}).Sheets || []).find((x) => x.name === sn); if (hid && hid.Hidden) continue;
      const ar = C.readAlloc(aoa, sn); if (ar.length) { al.push(...ar); if (!alNames.includes(f.name)) alNames.push(f.name); continue; }
      const r = C.readRaw(aoa); if (r.kind) { raw[r.kind].push(...r.rows); names[r.kind] = f.name; continue; }
      const iv = C.readInvoices(aoa); if (iv.length) { iv.forEach((o) => { inv[o['Số hóa đơn']] = Object.fromEntries(Object.entries(o).filter(([k, v]) => v !== '' && v != null)); }); if (!invNames.includes(f.name)) invNames.push(f.name); } } }
    const nInv = Object.keys(inv).length; const hasRaw = raw.flight.length || raw.hotel.length; const nAl = al.length;
    if (!hasRaw && !nInv && !nAl) throw new Error('Không thấy cột của file bảng kê raw vé máy bay, khách sạn, file hoá đơn MISA hay file phân bổ (cột Xuất hd / Charge to)');
    if (hasRaw && s.build && Object.keys(s.rowNotes || {}).length && !(await ask('Tải lên lại file bảng kê raw sẽ dựng lại bảng kê và xoá các xử lý dòng hiện có', 'Lý do tải lại', { btn: 'Tải lại' }))) { S.busy['raw' + sid] = 0; render(); return; }
    /* chỉ tải file phân bổ cho bảng kê đã dựng: không dựng lại, máy ghép khi kiểm và khi xuất file */
    allocOnly = !hasRaw && (nAl || nInv) && !!s.build; gotAl = nAl;
    if (!hasRaw && !S.raw[sid] && s.rawSource === 'uts') { S.busy['raw' + sid] = 'Đang lấy lại file bảng kê raw từ Beautiful…'; render(); try { const c2 = await utsCorp(ctOf(s.contract) || {}); void c2; } catch (e) { /* báo ở dưới */ } }
    /* chưa có dữ liệu vé + khách sạn: chỉ lưu file kèm (hoá đơn MISA, file phân bổ), chờ kế toán lấy file bảng kê raw từ Beautiful rồi agent gộp lại khi dựng */
    if (!hasRaw && !S.raw[sid] && s.rawSource !== 'uts' && !allocOnly) attachOnly = true;
    const up = {};
    if (hasRaw) { S.raw[sid] = raw; Object.assign(up, { files: names, rawRows: { flight: raw.flight.length, hotel: raw.hotel.length } }); }
    if (nAl) { up.alloc = { at: nowISO(), by: S.me.id, files: alNames, rows: al }; s.alloc = up.alloc; }
    if (nInv) { const rows = ((s.misa || {}).rows || []).filter((o) => !inv[o['Số hóa đơn']]).concat(Object.values(inv)).sort((a, b) => String(a['Số hóa đơn']).localeCompare(String(b['Số hóa đơn']))); up.misa = { at: nowISO(), by: S.me.id, files: ((s.misa || {}).files || []).concat(invNames).slice(-10), rows }; s.misa = up.misa; }
    await save('statements/' + sid, up, true);
    logEv(s.wf, 'tải raw', [names.flight, names.hotel].concat(invNames.length ? ['hoá đơn MISA: ' + invNames.join(', ') + ' (' + nInv + ' hoá đơn)'] : [], nAl ? ['file phân bổ: ' + alNames.join(', ') + ' (' + nAl + ' dòng)'] : []).filter(Boolean).join(' · '), sid);
  } catch (e) { toast(e.message); S.busy['raw' + sid] = 0; render(); return; }
  S.busy['raw' + sid] = 0;
  if (attachOnly) { toast('Đã lưu file kèm. Bước tiếp: lấy file bảng kê raw từ Beautiful (hoặc tải tay), agent gộp cả lại khi dựng.'); render(); return; }
  if (allocOnly && !gotAl) { const s2 = stOf(sid); toast('Đã tải hoá đơn MISA: ' + (((s2.misa || {}).rows || []).length) + ' hoá đơn. Máy đối chiếu ngay ở mục Hoá đơn khớp booking'); render(); return; }
  if (allocOnly) { const m = allocOf(stOf(sid)); toast('Đã tải file phân bổ: ' + (m ? m.n.matched + '/' + m.n.alloc + ' dòng khớp raw' + (m.warn.length ? ', ' + m.warn.length + ' chênh lệch (xem mục kiểm)' : ', không chênh lệch') : 'chưa có dòng khách sạn để ghép')); render(); return; }
  if (!S.raw[sid] && s.rawSource === 'uts') { await utsFetchRaw(sid); return; }
  await agentBuild(sid);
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
     sheet summary tách Nội địa/Quốc tế: "scopes":{"column":"Nội địa/Quốc tế","values":["Nội địa","Quốc tế"]} và cột {"key":"scope"}; "order":"service","serviceOrder":["hotel","flight"] xếp hết dịch vụ này rồi tới dịch vụ kia (mặc định xếp theo phòng ban). Bỏ "sampleRows" thì máy tự tìm dòng mẫu theo cột dịch vụ.
     Một sheet nhiều khối dữ liệu: "blocks":[{"source":"hotel","dataStartRow":14,"columns":{...}},{"source":"flight","dataStartRow":20,"columns":{...}}].
     Sheet theo nhóm: "perGroup":{"flight":"Phòng ban","hotel":"Phòng ban"},"sheetName":"{group}" nhân sheet mẫu thành một sheet cho mỗi phòng ban (mỗi khối chỉ lấy dòng của phòng ban đó) rồi xoá sheet mẫu.
     Sheet đối chiếu theo nhóm: "source":"groups","prototype":"<tên sheet mẫu của perGroup>", cột {"key":"group"}, {"key":"sheet"}; công thức dòng mẫu tự trỏ sang sheet của từng nhóm.
     Hoá đơn MISA (khi kế toán đã tải file MeInvoice): khối "source":"invoices" là các hoá đơn có dòng trong bảng kê (cột như file MISA: Ký hiệu, Số hóa đơn, Ngày hóa đơn, Mã của CQT, Tổng tiền…, thêm "Dịch vụ"); "byHeader": <số dòng tiêu đề> tự ghép cột mẫu có tiêu đề trùng tên. Khối nào cũng có thể "sortBy":[{"column":"Số hóa đơn"}] để xếp dòng.
     Thêm: cột {"ref":{"sheet":"VÉ MÁY BAY","column":"M"}} = công thức trỏ thẳng vào đúng dòng của dòng raw đó ở sheet đã đổ trước (không SUMIFS theo mã, vì một mã có nhiều khách); {"column":"Phòng ban","default":"(Chưa có phòng ban)"} ghi nhãn khi raw trống; {"seq":true,"by":"Số hóa đơn"} chỉ đánh số khi đổi số hoá đơn.
     Khối: "distinct":["Số hóa đơn","Phòng ban"] mỗi tổ hợp một dòng (bảng gộp); "list":{"key":"Số hóa đơn","at":"O","columns":["P",...,"X"]} các cột bên phải là danh sách số hoá đơn duy nhất, mỗi số một dòng từ đầu khối, công thức chép theo dòng mẫu.
     Nguồn cảnh báo (máy tính): "warnMissing" (số HĐ trên dòng mà file hoá đơn chưa có), "warnUnused" (hoá đơn không có dòng), "warnNoInvoice" (dòng raw không có số HĐ, kể cả dòng đã loại, kèm lý do), "warnNoDept" (dòng thiếu phòng ban, gợi ý theo Cost center), "warnAlloc" (chênh lệch raw với file phân bổ của khách: cột Loại, Mã giao dịch, Họ tên khách, Khách sạn, Raw (bảng kê), File phân bổ, Ghi chú); dùng với "byHeader". Có file phân bổ thì dòng khách sạn có thêm cột "Xuất hd", "Charge to", "Phân bổ". Dòng liên quan ngoài kỳ: "related":{"flight":true,"hotel":true,"days":31} (cùng mã hoặc cùng Trip ID với dòng trong kỳ, đưa vào và cảnh báo; chỉ bật khi hồ sơ khách ghi). Tuỳ chọn gộp dòng ở mức kế hoạch: "netAdjust":{"hotel":{}} (dòng điều chỉnh cộng vào dòng gốc, số ròng), "mergePersonal":{"hotel":{},"flight":{}} (dòng khách tự trả vào cột Cá nhân thanh toán), "joinGuests":{"hotel":{}} (khách cùng booking một dòng, tên nối " & "), "dropZero", "dropNetZero". Cột đổi giá trị hiển thị: {"column":"Pháp nhân","map":{"SCG VN":"SCG"}}. Cột công thức theo điều kiện: {"formulas":[{"column":"Nội địa/Quốc tế","match":"^qu","formula":"ROUND(M{r}/(I{r}*J{r}),0)"}]} ({r} = số dòng; không khớp thì chép công thức dòng mẫu). "keepRed":["Sheet","Sheet!A3"] giữ chữ đỏ. Công thức có phép chia ở dòng dữ liệu được máy bọc IFERROR(…,0).
     Cột ghép: {"join":["Tên khách sạn","Mã giao dịch"],"sep":"_"}. Đơn giá giữ nguyên số lẻ: {"column":"Đơn giá chưa VAT","type":"number","orDiv":["Thành tiền chưa VAT","Số lượng đêm"]} (raw thiếu cột thì chia, không làm tròn). Thuế suất từng booking: cột raw "Thuế suất" (0%, 8%, 10%) dùng trong "formulas".
     "handoff" (cùng cấp "sheets"): {"who":"Team hotel","sheet":"KHACH SAN","headerRow":14,"fill":["G"],"check":{"published":"G","net":"I","vatDiv":1.08,"min":0.04,"max":0.10}}: cột bộ phận khác điền sau khi có bảng kê; máy nhắc kế toán tải về gửi, tải lên lại thì kiểm thiếu giá và mức giảm.
     "removeSheets" (cùng cấp "sheets"): sheet của mẫu không đưa vào file (công thức trỏ tới sheet đó bị xoá). mergeBy theo key có thể thêm "clearFormulas":true để dòng khách phụ không có công thức.
   "drop" (cùng cấp với "sheets"): {"hotel":{"amountColumn":"Thành tiền (đã VAT)","statusColumn":"Trạng thái","cancelValues":["Canceled"],"keyColumn":"Mã giao dịch","personalColumn":"Người thanh toán","personalValue":"Cá nhân"},"flight":{...}} bỏ khỏi file gửi khách các cặp huỷ/đặt lại có tổng 0 và dòng cá nhân trả 0đ (không đổi tổng tiền).
     "groupBy": {"flight":"Phòng ban","hotel":"Phòng ban"}, "services": {"flight":"Vé máy bay","hotel":"Khách sạn"}, "sampleRows": {"flight":18,"hotel":19} (chỉ cho sheet summary; cột group dùng {"key":"group"}, cột dịch vụ {"key":"service"}) } ] }
   Giữ y như mẫu: "squash":true (gộp khoảng trắng thừa); "dropZero":{"flight":{"amountColumn":"Thành tiền"},"hotel":{"amountColumn":"Thành tiền (đã VAT)","keyColumn":"Mã giao dịch"}} (bỏ dòng 0đ, giữ dòng khách phụ cùng booking); "dropNetZero":{"flight|hotel":{"amountColumn":"...","keyColumn":"..."}} (bỏ cặp đặt + huỷ/hoàn tổng 0); cột {"column":"Số vé","blankIf":"^temp_"}; sheet summary "keepTemplateRows":true (giữ đủ danh sách và thứ tự dòng của mẫu, dòng mới thêm cuối khối); perGroup "order":["tên nhóm theo thứ tự mẫu"]; khối "dropIfEmpty":{"above":1,"below":4} (nhóm không có dữ liệu thì xoá cả khối, công thức trỏ vào thành 0); mergeBy "noMerge":true (xoá tiền dòng khách phụ nhưng không gộp ô); khối "source":"none" giữ một dòng trống cho phần kế toán dán sau.
  Cột không liệt kê: có công thức ở dòng mẫu thì tự giữ, không thì để trống. Phần đầu sheet, dòng tổng, chữ ký giữ nguyên; vùng SUBTOTAL/SUMIFS tự mở rộng theo số dòng mới.
  KHI KHÁCH CHƯA CÓ FILE MẪU: dùng dạng dưới
  { "sheets": [
   { "name":"tên sheet", "source":"flight|hotel",
     "title":["các dòng đầu sheet, dùng {seller} {sellerMst} {sellerAddr} {sellerBank} {buyer} {buyerMst} {buyerAddr} {from} {to} (fromS, toS: ngày không có số 0 đầu, ví dụ 1/9/2026; yy: 2 số cuối năm, ví dụ ký hiệu hoá đơn 1C{yy}TUT) {contractNo}"],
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
    { name: 'xem_raw', description: 'Tổng quan file bảng kê raw: số dòng, danh sách cột, tên công ty và trạng thái hay gặp của vé máy bay (flight) và khách sạn (hotel).', inputSchema: { type: 'object', properties: {} },
      execute: () => Object.fromEntries(['flight', 'hotel'].map((k) => [k, { rows: raw[k].length, columns: C.rawCols(raw[k]), companies: count(raw[k], coCol).slice(0, 25), statuses: count(raw[k], 'Trạng thái').slice(0, 12) }])) },
    { name: 'dem_gia_tri', description: 'Đếm các giá trị khác nhau của một cột raw (tối đa 40 giá trị), có thể lọc theo tên công ty.', inputSchema: { type: 'object', properties: { kind: { type: 'string', enum: ['flight', 'hotel'] }, column: { type: 'string' }, company: { type: 'string' } }, required: ['kind', 'column'] },
      execute: (a) => ({ values: count(byCo(raw[a.kind] || [], a.company), a.column).slice(0, 40) }) },
    { name: 'xem_dong', description: 'Xem tối đa 15 dòng raw, lọc theo công ty và điều kiện (cùng cú pháp với exclude.when), chỉ lấy các cột cần.', inputSchema: { type: 'object', properties: { kind: { type: 'string', enum: ['flight', 'hotel'] }, company: { type: 'string' }, where: { type: 'array', items: { type: 'object' } }, columns: { type: 'array', items: { type: 'string' } }, limit: { type: 'number' } }, required: ['kind'] },
      execute: (a) => { const rows = byCo(raw[a.kind] || [], a.company).filter((o) => (a.where || []).every((c) => C.cond(o, c))); return { matched: rows.length, rows: rows.slice(0, Math.min(15, a.limit || 10)).map((o) => short(o, a.columns)) }; } },
    { name: 'xem_mau', description: 'Xem cấu trúc file mẫu Excel của khách: các sheet, dòng đầu (người bán, người mua, kỳ), dòng tiêu đề, 2 dòng dữ liệu mẫu kèm công thức, dòng dữ liệu đầu và cuối, phần chân (dòng tổng, chữ ký).', inputSchema: { type: 'object', properties: { file: { type: 'string' } }, required: ['file'] },
      execute: async (a) => { const ref = (s.__tmpls || []).find((r) => r.path === a.file) || (s.__tmpls || [])[0]; if (!ref) return { error: 'Khách này chưa có file mẫu .xlsx trong skill. Dùng dạng mẫu không có file.' }; const EJ = await loadExcelJS(); return { file: ref.path, sheets: await Tmpl.describe(EJ, await tmplBuf(ref)) }; } },
    { name: 'chay_thu', description: 'Chạy thử một kế hoạch trên raw: trả lỗi (cột sai), số dòng trong kỳ theo trạng thái, số dòng giữ lại, dòng bị loại theo lý do, tổng tiền, và số dòng, tổng từng cột của mỗi sheet. Không ghi gì.', inputSchema: { type: 'object', properties: { plan: { type: 'object' } }, required: ['plan'] },
      execute: async (a) => { const r = await planRun(raw, a.plan, from, to, info, s.__tmpls, (s.misa || {}).rows, (stOf(s.id).alloc || {}).rows); return r.summary; } }
  ];
}
const infoOf = (s, ct) => { const o = S.org || {}; const P = (ct && ct.params) || {}; return { seller: o.name || '', sellerMst: o.mst || '', sellerAddr: o.addr || '', sellerBank: o.bank || '', buyer: cleanName((P.ten || {}).v || s.customerName || ''), buyerMst: (P.mst || {}).v || '', buyerAddr: (P.diachi || {}).v || '', from: dshow(s.from), to: dshow(s.to), yy: String(s.to || '').slice(2, 4), fromS: dshow(s.from).replace(/(^|\/)0(\d)/g, '$1$2'), toS: dshow(s.to).replace(/(^|\/)0(\d)/g, '$1$2'), contractNo: s.contractNo || '', prevMissing: prevMissingOf(s), pricing: ct ? ct.pricing || null : null }; };
/* số HĐ kỳ trước của cùng hợp đồng còn "chưa có HĐ - kỳ sau" (xuất sang kỳ này): đối chiếu bù */
const prevMissingOf = (s) => { const p = S.sts.filter((x) => x.contract === s.contract && x.id !== s.id && String(x.to || '') < String(s.from || '') && x.status !== 'superseded' && (((x.build || {}).summary || {}).invoices || {}).missing).sort((a, b) => String(b.to).localeCompare(String(a.to)))[0]; return p ? p.build.summary.invoices.missing.map((x) => x.no) : []; };
/* file phân bổ: ghép Xuất hd / Charge to vào dòng khách sạn, lập cảnh báo chênh lệch (nguồn "warnAlloc" cho sheet CẢNH BÁO) */
const allocApply = (rows, data) => { if (!(rows || []).length || !data) return null; const m = C.matchAlloc(rows, data.hotel || []); data.hotel = m.rows; const fe = C.applyEntity(rows, data.flight || []); data.flight = fe.rows; data.warnAlloc = m.warn.map((w) => { const o = Object.assign({}, w); delete o.__sev; return o; }).concat(fe.changes); return m; };
const allocOf = (s) => { if (!((s.alloc || {}).rows || []).length) return null; const X = stState(s); if (X.empty || !X.L.fullH) return null; return C.matchAlloc(s.alloc.rows, X.L.fullH.filter((o, i) => !X.ex['h' + i])); };
/* dòng liên quan ngoài kỳ (plan.related {flight, hotel, days, byTrip}): cùng mã giao dịch hoặc cùng chuyến (Trip ID) với dòng trong kỳ → đưa vào và gắn cờ __ngoaiKy để kế toán quyết loại hay giữ.
   Luôn gắn cờ __kyTruoc cho dòng khách sạn trong kỳ có ngày đặt trước kỳ mà cùng mã có dòng gia hạn / thay đổi đêm (Uts dời ngày trả phòng của dòng gốc: dòng gốc có thể đã tính ở kỳ trước). */
function relatedRows(raw, selIn, sel, data, from, to, rel) {
  const dk = (v) => C.dkey(C.parseDate(v)); const lo = C.dkey(from), hi = C.dkey(to); const tag = (o, k, v) => Object.assign({}, o, { [k]: v });
  ['hotel'].forEach((k) => { const rows = data[k] || []; const kc = 'Mã giao dịch';
    data[k] = rows.map((o) => { if (dk(o['Ngày giao dịch']) >= lo) return o; const code = String(o[kc] || '').trim(); if (!code || /thay đổi|gia hạn/i.test(String(o['Ghi chú'] || ''))) return o;
      const ext = rows.some((x) => x !== o && String(x[kc] || '').trim() === code && /đêm|gia hạn/i.test(String(x['Ghi chú'] || '')) && dk(x['Ngày giao dịch']) > dk(o['Ngày giao dịch']));
      return ext ? tag(o, '__kyTruoc', 'Đặt ' + C.dstr(C.parseDate(o['Ngày giao dịch'])) + ', trước kỳ; booking có gia hạn / thay đổi đêm trong kỳ: dòng gốc có thể đã tính ở bảng kê kỳ trước') : o; }); });
  if (!rel) return;
  const days = +rel.days || 31; const d0 = new Date(from); d0.setDate(d0.getDate() - days); const d1 = new Date(to); d1.setDate(d1.getDate() + days);
  const wide = C.select(raw, selIn, d0, d1); const trips = new Set([].concat(data.flight || [], data.hotel || []).map((o) => String(o['Trip ID'] || '').trim()).filter(Boolean));
  ['flight', 'hotel'].forEach((k) => { if (!rel[k] || !wide[k]) return; const kc = k === 'flight' ? 'Mã giao dịch (Chiều đi)' : 'Mã giao dịch'; const inSet = new Set(sel[k].rows);
    const codes = new Set((data[k] || []).map((o) => String(o[kc] || '').trim()).filter(Boolean));
    wide[k].rows.forEach((o) => { if (inSet.has(o)) return; const c = String(o[kc] || '').trim(); const t = String(o['Trip ID'] || '').trim(); const byC = c && codes.has(c); const byT = rel.byTrip !== false && t && trips.has(t);
      if (byC || byT) data[k].push(tag(o, '__ngoaiKy', 'Ngày giao dịch ' + C.dstr(C.parseDate(o['Ngày giao dịch'])) + ' ngoài kỳ; cùng ' + (byC ? 'mã ' + c : 'chuyến ' + t) + ' với dòng trong kỳ')); }); });
}
/* khách giữ mọi dòng (hồ sơ khách ghi "không loại dòng nào", như VCB): không tự bỏ dòng 0 đ / cặp huỷ bù trừ */
function keepAllOf(s, ct) { try { const cs = custSkillRef(s, { wf: wfOf(s.wf), ct: ct || ctOf(s.contract) || {} }); return !!(cs && cs.r && /không loại dòng nào/i.test(String(cs.r.content || ''))); } catch (e) { return false; } }
/* quy tắc chung (22/12/2026): booking / vé huỷ bù trừ bằng 0 thì bỏ cả cặp; dòng khách sạn 0 đ (huỷ không phí) không đưa vào, trừ khách ở chung phòng;
   huỷ có phí (tổng khác 0) giữ đủ 2 dòng. Kế hoạch agent thiếu thì máy tự thêm, trừ khách giữ mọi dòng (template.keepZero) */
function planDefaults(plan, raw) {
  const t = plan.template = plan.template || {}; if (t.keepZero) return;
  const has = (k, c) => ((raw || {})[k] || []).some((o) => o[c] != null && o[c] !== '');
  const hA = has('hotel', 'Thành tiền (đã VAT)') ? 'Thành tiền (đã VAT)' : 'Tổng thành tiền'; const fA = has('flight', 'Thành tiền') ? 'Thành tiền' : 'Tổng thành tiền';
  const dn = Object.assign({}, t.dropNetZero || {}); if (!dn.hotel) dn.hotel = { amountColumn: hA, keyColumn: 'Mã giao dịch' }; if (!dn.flight) dn.flight = { amountColumn: fA, ticketColumn: 'Số vé', keyColumn: 'Mã giao dịch (Chiều đi)' }; t.dropNetZero = dn;
  const dz = Object.assign({}, t.dropZero || {}); if (!dz.hotel) dz.hotel = { amountColumn: hA, keyColumn: 'Mã giao dịch' }; t.dropZero = dz;
}
async function planRun(raw, plan, from, to, info, tmpls, inv, alloc) {
  await ensurePack();
  if (plan) planDefaults(plan, raw);
  /* khách sạn: số tiền luôn lấy cột Tổng thành tiền của raw */
  const selIn = JSON.parse(JSON.stringify((plan || {}).select || {})); if (selIn.hotel) selIn.hotel.amountColumn = 'Tổng thành tiền';
  /* raw lấy từ Beautiful theo đúng doanh nghiệp: mọi dòng đã là của khách, không lọc thêm theo tên công ty (tên trên Beautiful có thể khác tên pháp lý agent ghi) */
  if (raw && raw.uts) selIn.companies = [];
  const sel = C.select(raw, selIn, from, to);
  const data = { flight: sel.flight.rows, hotel: sel.hotel.rows }; let im = null;
  relatedRows(raw, selIn, sel, data, from, to, (plan || {}).related);
  if (info && info.pricing) data.flight = feeFix(data.flight, info.pricing);
  data.flight = addFeeZone(data.flight, info && info.pricing, feeRatesOf(plan)); addRebRate(data, info && info.pricing);
  if (inv && inv.length) { im = C.matchInvoices(inv, data, { raw, from, mst: (info || {}).buyerMst, prevMissing: (info || {}).prevMissing }); data.invoices = im.invoices; data.invUnused = im.unused; }
  const am = allocApply(alloc, data);
  let book = { stats: [], errors: [] }; const tp = (plan || {}).template || {};
  try {
    if (tp.file) { const ref = (tmpls || []).find((r) => r.path === tp.file); if (!ref) book.errors.push('Không có file mẫu "' + tp.file + '" trong skill của khách'); else { const r = await Tmpl.fill(await loadExcelJS(), await tmplBuf(ref), tp, data, info); book = { errors: r.errors, stats: r.stats.map((x) => ({ name: x.sheet, rows: x.rows, sums: x.sums })) }; } }
    else book = C.renderBook(XLSX, tp, data, info);
  } catch (e) { book.errors.push('Mẫu lỗi: ' + e.message); }
  const k = (x) => ({ used: x.used, companyRows: x.companyRows, dateMin: x.dateMin, dateMax: x.dateMax, dateUnparsed: x.dateUnparsed, dateSample: x.dateSample, inPeriod: x.inPeriod, amountInPeriod: Math.round(x.amountInPeriod || 0), byStatus: x.byStatus, kept: x.rows.length, keptAmount: Math.round(x.amount || 0), excluded: x.excluded.map((e) => ({ reason: e.reason, n: e.n, amount: Math.round(e.amount), sample: e.sample })) });
  return { sel, data, book, summary: { alloc: am ? Object.assign({}, am.n, { warnings: am.warn.slice(0, 30).map((w) => w['Loại'] + ' · ' + w['Mã giao dịch'] + ' · ' + w['Họ tên khách'] + (w['Raw (bảng kê)'] !== '' || w['File phân bổ'] !== '' ? ' · raw: ' + w['Raw (bảng kê)'] + ' / phân bổ: ' + w['File phân bổ'] : '')) }) : null, invoices: im ? { loaded: inv.length, used: im.invoices.length, unused: im.unused.length, unusedList: im.unused.map((x) => ({ no: x.no, date: x.date, total: x.total, kind: x.kind, why: x.why })), missing: im.missing, mismatch: im.mismatch } : null, errors: sel.errors.concat(book.errors), flight: k(sel.flight), hotel: k(sel.hotel), sheets: book.stats.map((x) => ({ name: x.name, rows: x.rows, sums: Object.fromEntries(Object.entries(x.sums || {}).map(([h, v]) => [h, Math.round(v)])) })) } };
}
async function agentBuild(sid) {
  const s = stOf(sid); const ct = ctOf(s.contract) || {}; const wf = wfOf(s.wf); const raw = S.raw[sid];
  if (!raw) return toast('Tải lên file bảng kê raw của kỳ trước, agent dựng từ raw');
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
    + (((s.misa || {}).rows || []).length ? 'Kế toán đã tải ' + s.misa.rows.length + ' hoá đơn MISA cùng raw: sheet hoá đơn của mẫu lấy nguồn "invoices" (chỉ hoá đơn có dòng trong bảng kê), cột số hoá đơn lấy cột Số hóa đơn của raw, theo hồ sơ mẫu của khách. chay_thu trả thêm invoices: missing (số HĐ trên dòng mà file chưa có), unusedList (hoá đơn trong file không có dòng nào, kèm lý do máy đoán), mismatch (lệch tiền). Đối chiếu hai chiều: ghi vào note, mỗi hoá đơn thiếu, lệch hoặc không có dòng (trừ chiết khấu thương mại) ghi vào questions kèm đề xuất xử lý.\n' : '')
    + (((s.alloc || {}).rows || []).length ? 'Kế toán đã tải file phân bổ của khách (' + s.alloc.rows.length + ' dòng, ' + (s.alloc.files || []).join(', ') + '): máy tự ghép theo Mã giao dịch vào dòng khách sạn, thêm cột "Xuất hd", "Charge to" và "Phân bổ" (đơn vị, ví dụ Unicharm: HCM / HN / Bắc Ninh; dùng làm khoá tách sheet đơn vị bằng perGroup); cột mẫu tương ứng lấy column "Xuất hd" / "Charge to" / "Phân bổ". chay_thu trả alloc: số dòng khớp, thiếu (raw có, phân bổ không), thừa (phân bổ có, raw không), khác (tiền, ngày, tên) và danh sách warnings. Không sửa số theo file phân bổ: số luôn lấy từ raw. Mỗi chênh lệch ghi vào note; thiếu, thừa và khác tiền ghi vào questions kèm đề xuất.\n' : '')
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
      else { if (keepAllOf(s, ct)) { j.plan.template = Object.assign({}, j.plan.template || {}, { keepZero: true }); } run = await planRun(raw, j.plan, fromIso(s.from), fromIso(s.to), infoOf(s, ct), tmpls, (s.misa || {}).rows, (s.alloc || {}).rows); const sm = run.summary;
        why = sm.errors.length ? 'Kế hoạch còn lỗi: ' + sm.errors.slice(0, 5).join('; ') : (!run.data.flight.length && !run.data.hotel.length) ? 'Kế hoạch không giữ dòng nào.' : ''; }
      if (!why) break;
      S.busy['build' + sid] = 'Agent đang sửa kế hoạch (lần ' + (round + 1) + ')…'; render();
      conv.push({ role: 'assistant', content: String(txt || '').slice(0, 20000) }, { role: 'user', content: why + ' Kết quả máy chạy kế hoạch: ' + JSON.stringify(run ? run.summary : {}) + '\nKiểm lại tên công ty (companies phải khớp giá trị cột Tên công ty trong raw, xem bằng xem_raw), cột ngày và kỳ ' + dshow(s.from) + '–' + dshow(s.to) + ' (dateMin/dateMax là khoảng ngày thật của khách trong raw; nếu raw không có ngày nào trong kỳ thì nói rõ trong note và questions, vẫn trả plan). Sửa rồi trả lại đúng một JSON {"plan","note","questions"}.' });
    }
    if (why) { const sm = (run && run.summary) || {}; const d = ['flight', 'hotel'].map((kk) => { const x = sm[kk]; if (!x || !x.used) return ''; return (kk === 'flight' ? 'Vé: ' : 'Khách sạn: ') + (x.companyRows ? x.companyRows + ' dòng của khách, ngày ' + (x.dateMin || '?') + '–' + (x.dateMax || '?') + (x.dateUnparsed ? ', ' + x.dateUnparsed + ' dòng không đọc được ngày (ví dụ ' + (x.dateSample || []).join(', ') + ')' : '') : 'không có dòng nào khớp tên công ty'); }).filter(Boolean).join(' · '); throw new Error(why + (d ? ' ' + d + '. Kỳ đang dựng: ' + dshow(s.from) + '–' + dshow(s.to) + '.' : '')); }
    const pickC = (o, cols) => cols.map((k) => { const v = o[k]; return v == null ? '' : (v instanceof Date ? C.dstr(v) : v); });
    const plain = (o) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, v instanceof Date ? C.dstr(v) : v]));
    const sel = (j.plan || {}).select || {}; const withAmt = (o, kind) => { if (kind === 'hotel') return o; const col = (sel[kind] || {}).amountColumn; const v = o['Tổng thành tiền']; if ((col && col !== 'Tổng thành tiền') || v == null || v === '' || C.num(v) === 0) return Object.assign({}, o, { 'Tổng thành tiền': C.amountOf(o, col && col !== 'Tổng thành tiền' ? col : 'Thành tiền (đã VAT)') }); return o; };
    const st = { flights: run.data.flight.map((o) => pickC(withAmt(o, 'flight'), C.FLIGHT_COLS)), hotels: run.data.hotel.map((o) => pickC(withAmt(o, 'hotel'), C.HOTEL_COLS)), fullF: run.data.flight.map(plain), fullH: run.data.hotel.map(plain), exF: ((run.sel.flight || {}).exRows || []).map((x) => Object.assign({ __lyDo: x.reason }, plain(x.o))), exH: ((run.sel.hotel || {}).exRows || []).map((x) => Object.assign({ __lyDo: x.reason }, plain(x.o))) };
    S.busy['build' + sid] = 'Đang lưu ' + (st.flights.length + st.hotels.length) + ' dòng…'; render();
    await saveLines(sid, st);
    const T = C.totals(st, pnum(ct).vat || 8, {});
    const ver = (s.builds || 0) + 1;
    const planSave = Object.assign({}, j.plan); if (planSave.template && planSave.template.file) { const ref = tmpls.find((r) => r.path === planSave.template.file); planSave.template = Object.assign({}, planSave.template, { fileRef: ref ? { path: ref.path, src: ref.src, assetId: ref.assetId } : null }); }
    await save('statements/' + sid, { plan: planSave, build: { at: nowISO(), by: S.me.id, agentId: AG ? AG.id : null, agentName: AG ? AG.name : 'agent kế toán', model: m.name, skills: SK.used, note: String(j.note || ''), questions: (j.questions || []).map(String).slice(0, 10), summary: run.summary, steps, n: ver, fromPrev: prev ? prev.id : null }, builds: ver, notes: { flightRaw: run.summary.flight.inPeriod, hotelRaw: run.summary.hotel.inPeriod, excluded: run.summary.flight.excluded.concat(run.summary.hotel.excluded) }, totals: T, rowNotes: {}, acks: {}, reviews: {}, builtAt: nowISO(), manualFile: null }, true); utsAvail().then((ok) => { if (ok) setTimeout(() => misaScan(sid, true), 300); }).catch(() => {});
    delete S.lines[sid]; loadLines(sid);
    logEv(s.wf, 'agent dựng bảng kê', st.flights.length + ' vé, ' + st.hotels.length + ' phòng · ' + vnd(T.total) + ' đ · ' + steps + ' lượt công cụ', sid);
  } catch (e) { toast(e.message || 'Agent dựng chưa được'); await save('statements/' + sid, { buildError: { at: nowISO(), msg: String(e.message || e) } }, true).catch(() => {}); }
  finally { S.busy['build' + sid] = 0; render(); }
}
A['st-agentbuild'] = async (d) => { const s = stOf(d.id); if (Object.keys(s.rowNotes || {}).length && !(await ask('Dựng lại sẽ xoá các xử lý dòng hiện có', 'Lý do dựng lại', { btn: 'Dựng lại' }))) return; await agentBuild(d.id); };
async function saveLines(sid, st) {
  const old = await db.collection('stlines').where('sid', '==', sid).get(); const hasBase = old.docs.some((dd) => /^B/.test(dd.data().kind || '')); for (const dd of old.docs) if (!/^B/.test(dd.data().kind || '')) await db.doc('stlines/' + dd.id).delete();
  const put = async (kind, rows) => { for (let n = 0; n * 100 < rows.length; n++) await db.doc('stlines/' + sid + '-' + kind + '-' + n).set({ sid, kind, n, rows: rows.slice(n * 100, n * 100 + 100).map((r) => JSON.stringify(r)) }); };
  await put('f', st.flights); await put('h', st.hotels);
  const putFull = async (kind, rows) => { for (let n = 0; n * 50 < rows.length; n++) await db.doc('stlines/' + sid + '-' + kind + '-' + n).set({ sid, kind, n, rows: rows.slice(n * 50, n * 50 + 50).map((r) => JSON.stringify(r)) }); };
  if (st.fullF) await putFull('F', st.fullF); if (st.fullH) await putFull('H', st.fullH);
  /* dòng raw bị loại khi dựng: chỉ để xem trên giao diện, không vào file bảng kê tải về hay gửi khách */
  if (st.exF) await putFull('XF', st.exF); if (st.exH) await putFull('XH', st.exH);
  /* raw ban đầu (lần dựng đầu tiên): giữ lại qua các lần tải raw đã sửa, để cấp duyệt và agent so bản nộp với raw gốc */
  if (!hasBase && st.fullF) { await putFull('BF', (st.fullF || []).concat(st.exF || [])); await putFull('BH', (st.fullH || []).concat(st.exH || [])); }
}
A['st-rebuild'] = async (d) => { const s = stOf(d.id); if (Object.keys(s.rowNotes || {}).length && !(await ask('Tải lên lại file bảng kê raw sẽ xoá các xử lý dòng hiện có', 'Lý do tải lại', { btn: 'Tải lại' }))) return; delete S.lines[d.id]; const ids = await db.collection('stlines').where('sid', '==', d.id).get(); for (const x of ids.docs) if (!/^B/.test(x.data().kind || '')) await db.doc('stlines/' + x.id).delete(); await save('statements/' + d.id, { totals: null, rowNotes: {}, acks: {}, reviews: {}, edits: {}, manualFile: null }, true); S.lines[d.id] = { flights: [], hotels: [] }; render(); };
const setRow = async (sid, row, val) => { const s = stOf(sid); const rn = Object.assign({}, s.rowNotes || {}); if (val) rn[row] = val; else delete rn[row]; const X = stState(Object.assign({}, s, { rowNotes: rn })); await save('statements/' + sid, { rowNotes: rn, totals: X.T || s.totals }, true); };
A['row-ex'] = async (d) => { const n = await ask('Loại dòng ' + d.row + ' khỏi bảng kê', 'Lý do loại', { btn: 'Loại dòng' }); if (!n) return; await setRow(d.id, d.row, { act: 'exclude', note: n, by: S.me.id, role: S.acting, at: nowISO() }); logEv(stOf(d.id).wf, 'loại dòng ' + d.row, n, d.id); };
A['row-keep'] = async (d) => { const n = await ask('Giữ dòng ' + d.row, 'Lý do giữ', { btn: 'Giữ dòng' }); if (!n) return; await setRow(d.id, d.row, { act: 'keep', note: n, by: S.me.id, role: S.acting, at: nowISO() }); };
A['row-undo'] = (d) => setRow(d.id, d.row, null);
A['ack-all'] = async (d) => { const s = stOf(d.id); const X = stState(s); const acks = Object.assign({}, s.acks || {}); const todo = X.checks.filter((c) => !acks[c.id] && (c.sev !== 'error' || c.rows.some((r) => r.id && !X.rn[r.id]))); if (!todo.length) return; let note = ''; if (todo.some((c) => c.sev === 'error')) { note = await ask('Xác nhận ' + todo.length + ' nhóm lỗi và cảnh báo', 'Các nhóm lỗi đã xử lý thế nào? (ví dụ: đã sửa trong file Excel tải lên)', { btn: 'Xác nhận', value: s.manualFile ? 'Đã sửa trong file Excel tải lên' : '' }); if (note == null) return; } todo.forEach((c) => { acks[c.id] = Object.assign({ by: S.me.id, at: nowISO() }, c.sev === 'error' && note ? { note } : {}); }); await save('statements/' + d.id, { acks }, true); logEv(s.wf, 'xác nhận ' + todo.length + ' nhóm máy kiểm', note, d.id); };
A['ck-bulk'] = async (d) => {
  const s = stOf(d.id); const X = stState(s); const c = X.checks.find((x) => x.id === d.c); if (!c) return; const ids = c.rows.map((r) => r.id).filter((id) => id && !X.rn[id]); if (!ids.length) return;
  const n = await ask((d.v === 'exclude' ? 'Loại ' : 'Giữ ') + ids.length + ' dòng: ' + c.label, d.v === 'exclude' ? 'Lý do loại (ghi chung cho các dòng)' : 'Lý do giữ (ghi chung cho các dòng)', { btn: d.v === 'exclude' ? 'Loại tất cả' : 'Giữ tất cả' }); if (!n) return;
  const rn = Object.assign({}, s.rowNotes || {}); ids.forEach((id) => { rn[id] = { act: d.v, note: n, by: S.me.id, role: S.acting, at: nowISO() }; });
  const X2 = stState(Object.assign({}, s, { rowNotes: rn })); await save('statements/' + d.id, { rowNotes: rn, totals: X2.T || s.totals }, true);
  logEv(s.wf, (d.v === 'exclude' ? 'loại ' : 'giữ ') + ids.length + ' dòng (' + c.label + ')', n, d.id); toast('Đã ' + (d.v === 'exclude' ? 'loại ' : 'giữ ') + ids.length + ' dòng');
};
A['prc-reg'] = (d) => { const ct = ctOf(d.id); if (!ct) return; const w = prcSync(ct);
  /* bật tách vùng: điền sẵn mỗi vùng bằng mức dòng chung hiện có, người sửa vùng khác */
  PRC_REGIONS.forEach(([k, , bk]) => { const r = w.regions[k] = w.regions[k] || { val: '', vat: '' }; const b = w.fees[bk] || {}; if (!String(r.val || '').trim() && String(b.val || '').trim()) { r.val = b.val; S.draft['prr-v-' + d.id + '-' + k] = b.val; } });
  w.split = true; S.draft['prc-reg-' + d.id] = 1; render(); };
A['prc-reg-off'] = (d) => { const ct = ctOf(d.id); if (!ct) return; const w = prcSync(ct);
  /* về mức chung: 2 dòng chung lấy mức Đông Nam Á và Châu Âu đang điền */
  [['vmb_sea', 'sea'], ['vmb_euro', 'eu']].forEach(([fk, k]) => { const r = w.regions[k] || {}; if (String(r.val || '').trim()) { w.fees[fk].val = r.val; S.draft['prf-v-' + d.id + '-' + fk] = r.val; } });
  PRC_REGIONS.forEach(([k]) => { w.regions[k] = { val: '', vat: '' }; delete S.draft['prr-v-' + d.id + '-' + k]; delete S.draft['prr-t-' + d.id + '-' + k]; }); w.split = false; delete w.__regOpen; S.draft['prc-reg-' + d.id] = 0; render(); };
A.ack = async (d) => { const s = stOf(d.id); let note = ''; if (d.e) { note = await ask('Đã xử lý nhóm lỗi này', 'Bạn xử lý thế nào? (ví dụ: đã sửa, xoá dòng trong file Excel tải lên; hoặc giữ vì …)', { btn: 'Xác nhận', value: s.manualFile ? 'Đã sửa trong file Excel tải lên' : '' }); if (note == null) return; } const acks = Object.assign({}, s.acks || {}); acks[d.c] = Object.assign({ by: S.me.id, at: nowISO() }, note ? { note } : {}); await save('statements/' + d.id, { acks }, true); if (note) { logEv(s.wf, 'xử lý nhóm lỗi máy kiểm', d.c + ': ' + note, d.id); S.draft['ckr-open-' + d.c] = 1; S.draft['ckr-d-' + d.c] = note === 'Đã sửa trong file Excel tải lên' ? '' : note; render(); } };
A['ckr-open'] = (d) => { S.draft['ckr-open-' + d.c] = 1; render(); };
A['ckr-close'] = (d) => { delete S.draft['ckr-open-' + d.c]; render(); };
A['ckr-drop'] = (d) => { delete (S.ckrProp || {})[d.id + '|' + d.c]; delete S.draft['ckr-open-' + d.c]; delete S.draft['ckr-kw-' + d.c]; render(); };
/* hồ sơ khách trong skill lập bảng kê mà agent kế toán dùng */
function custSkillRef(s, X) {
  const AG = roleAgent(X.wf, 'ketoan'); const ids = ((AG && AG.skills) || []).concat(stepSkills(X.wf, (x) => x.kind === 'build').map((k) => k.id));
  const k = ids.map((id) => S.skills.find((y) => y.id === id)).find((y) => y && isBkSkill(y)) || S.skills.find((y) => isBkSkill(y) && y.status !== 'archived'); if (!k) return null;
  const ctx = [s.customerName, s.code, (X.ct.cfg || {}).code].filter(Boolean).join(' '); const refs = refsOf(k, curV(k));
  const r = refsFor(refs, ctx).find((y) => /^khach-hang\//.test(y.path) && !y.fallback && y.kind !== 'xlsx'); return { k, r, refs, ctx };
}
A['ckr-ask'] = async (d) => {
  const s = stOf(d.id); const X = stState(s); const c = X.checks.find((x) => x.id === d.c); if (!c) return; const key = d.id + '|' + d.c;
  const desc = String(S.draft['ckr-d-' + d.c] || '').trim(); if (desc.length < 5) return toast('Mô tả ngắn trường hợp này trước');
  const cs = custSkillRef(s, X); const m = agentOf(X.wf, 'ketoan') || MODELS[1];
  const rows = c.rows.slice(0, 25).map((r) => { const o = ckRowObj(r, X.L) || {}; return '- ' + [r.id, o['Họ và tên Khách'], o['Số vé'] || o['Mã giao dịch'], o['Tên khách sạn'] || o['Tên dịch vụ (Hành trình)'], vnd(C.num(o['Tổng thành tiền'])) + 'đ', o['Trạng thái'], o['Ghi chú'], r.why].filter((v) => v != null && String(v).trim() !== '').join(' | '); }).join('\n');
  const prompt = 'Bạn là agent kế toán. Máy kiểm (quy tắc tự động) báo nhóm "' + c.label + '" (' + (c.sev === 'error' ? 'lỗi' : 'cảnh báo') + ') trên ' + c.rows.length + ' dòng bảng kê của khách "' + (ctName(X.ct) || s.customerName) + '". Kế toán đã xử lý và mô tả: "' + desc + '".\n'
    + 'Các dòng (tối đa 25):\n' + rows + '\n' + (cs && cs.r ? '\nHồ sơ khách hiện tại trong skill:\n' + String(cs.r.content || '').slice(0, 4000) + '\n' : '')
    + '\nSoạn MỘT quy tắc riêng cho khách này để lần sau máy kiểm không báo các dòng như vậy nữa. Chỉ dựa vào mô tả của kế toán và dữ liệu dòng, không thêm điều họ không nói. Điều kiện nhận dòng là danh sách từ khoá (chữ xuất hiện trong dòng, ví dụ trạng thái "Hoàn", ghi chú "hoàn vé"); chọn từ khoá hẹp nhất phủ đúng các dòng kế toán nói là đúng; để trống nếu mọi dòng của mục này với khách này đều hợp lệ. '
    + 'Trả JSON: {"desc": "quy tắc một câu, tiếng Việt, ngôn ngữ nghiệp vụ", "kw": ["từ khoá"], "skill": "1–3 gạch đầu dòng markdown để thêm vào hồ sơ khách (mục Quy tắc máy kiểm)", "note": "lưu ý nếu quy tắc có thể bỏ sót lỗi thật, không có thì để trống"}';
  S.busy['ckr' + key] = 1; render();
  try { const j = parseJSON(await ai(X.wf, m, prompt)); S.ckrProp = S.ckrProp || {}; S.ckrProp[key] = { desc: String(j.desc || desc).slice(0, 300), kw: (Array.isArray(j.kw) ? j.kw : []).map((x) => String(x).trim()).filter(Boolean).slice(0, 8), skill: String(j.skill || '').slice(0, 800), note: String(j.note || '').slice(0, 300) }; delete S.draft['ckr-kw-' + d.c]; }
  catch (e) { toast(e.message); } finally { S.busy['ckr' + key] = 0; render(); }
};
A['ckr-apply'] = async (d) => {
  const s = stOf(d.id); const X = stState(s); const c = X.checks.find((x) => x.id === d.c); const key = d.id + '|' + d.c; const P = (S.ckrProp || {})[key]; if (!c || !P) return;
  const kw = String(S.draft['ckr-kw-' + d.c] != null ? S.draft['ckr-kw-' + d.c] : (P.kw || []).join(',')).split(',').map((x) => x.trim()).filter(Boolean);
  const ct = X.ct; const ru = { id: rid(), check: c.id, label: c.label, kw, desc: P.desc, by: S.me.id, at: nowISO(), from: s.id };
  await save('contracts/' + ct.id, { cfg: Object.assign({}, ct.cfg || {}, { ckRules: ckRulesOf(ct).concat([ru]) }), history: pushHist(ct.history, 'thêm quy tắc máy kiểm', P.desc) }, true);
  logEv(s.wf, 'thêm quy tắc máy kiểm cho khách', (ctName(ct) || '') + ': ' + P.desc + (kw.length ? ' (dòng có: ' + kw.join(', ') + ')' : ''), s.id);
  /* ghi vào hồ sơ khách trong skill: được sửa skill thì lên phiên bản mới, không thì báo người phụ trách skill */
  let msg = 'Đã thêm quy tắc cho khách'; const cs = custSkillRef(s, X);
  if (cs) { const line = '\n\n## Quy tắc máy kiểm (kế toán xác nhận ' + dshow(isoDay(today())) + ')\n' + (P.skill || '- ' + P.desc) + (kw.length ? '\n- Nhận dòng theo từ khoá: ' + kw.join(', ') : '') + '\n';
    const slug = C.norm(s.code || ctName(ct) || 'khach').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'khach';
    const tpl = cs.refs.find((y) => /^khach-hang\//.test(y.path)) || {};
    const base = cs.r || { path: 'khach-hang/' + slug + '.md', group: tpl.group, match: [ctName(ct), s.code].filter(Boolean), content: '# ' + (ctName(ct) || s.customerName) + '\n' };
    const nr = Object.assign({}, base, { content: String(base.content || '') + line });
    if (canSkill(cs.k)) { const k = cs.k; const cv = curV(k); const n = Math.max(0, ...(k.versions || []).map((y) => y.v)) + 1; const v = { v: n, instructions: cv.instructions, examples: cv.examples || [], ref: cv.ref || '', refsFrom: cv.v, refsPatch: [nr], note: 'Quy tắc máy kiểm cho ' + (ctName(ct) || '') + ': ' + P.desc, at: nowISO(), by: S.me.id };
      const doc = skillDoc(k, (k.versions || []).concat([v]), n, {}); if (!skBig(doc)) { await save('skills/' + k.id, doc); msg += ' và cập nhật skill ' + k.name + ' v' + n; } }
    else { notify([cs.k.owner].filter(Boolean), { kind: 'skill_nhap', t: pname(S.me.id) + ' thêm quy tắc máy kiểm cho ' + (ctName(ct) || '') + ', nhờ ghi vào hồ sơ khách trong skill ' + cs.k.name + ': ' + P.desc, href: '#skill-' + cs.k.id + '-hoso' }); msg += '; đã báo người phụ trách skill ' + cs.k.name + ' ghi vào hồ sơ khách'; } }
  delete S.ckrProp[key]; delete S.draft['ckr-open-' + d.c]; delete S.draft['ckr-kw-' + d.c]; toast(msg); render();
};
A['ckr-del'] = async (d) => { const s = stOf(d.id); const ct = ctOf(s.contract); if (!ct) return; const ru = ckRulesOf(ct).find((x) => x.id === d.v); if (!ru) return;
  const why = await ask('Bỏ quy tắc máy kiểm', 'Bỏ "' + (ru.desc || '') + '"? Lý do (không bắt buộc)', { btn: 'Bỏ quy tắc', optional: true }); if (why == null) return;
  await save('contracts/' + ct.id, { cfg: Object.assign({}, ct.cfg || {}, { ckRules: ckRulesOf(ct).filter((x) => x.id !== d.v) }), history: pushHist(ct.history, 'bỏ quy tắc máy kiểm', (ru.desc || '') + (why ? ' · ' + why : '')) }, true); logEv(s.wf, 'bỏ quy tắc máy kiểm', ru.desc || '', s.id); };
A.review = async (d) => {
  const s = stOf(d.id); const X = stState(s); if (X.empty) return; const wf = X.wf; const m = agentOf(wf, d.r) || MODELS[1];
  S.busy['rv' + d.id] = 1; render();
  try {
    const F = C.FI, H = C.HI;
    const brief = (id) => { const isF = id[0] === 'f'; const r = (isF ? X.L.flights : X.L.hotels)[+id.slice(1)] || []; const I = isF ? F : H; return id + ': ' + [r[I['Ngày giao dịch']], r[I['Họ và tên Khách']], r[I['Chức danh hành khách']], isF ? r[I['Tên dịch vụ (Hành trình)']] : r[I['Tên khách sạn']], vnd(C.num(r[I['Tổng thành tiền']])) + 'đ', r[I['Ghi chú']]].filter(Boolean).join(' | '); };
    const ck = ckSkipTxt(X) + X.checks.map((c) => c.label + ' (' + c.rows.length + ' dòng): ' + c.rows.slice(0, 8).map((r) => r.id ? brief(r.id) + ' → ' + r.why : r.why).join(' ; ')).join('\n');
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
    { const kc = ktChangesTxt(s, X); if (kc) extra.push('THAY ĐỔI CỦA KẾ TOÁN so với raw (kiểm kỹ từng thay đổi, nêu thay đổi nào không có căn cứ):\n' + kc); }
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
    const spl = splitFor(wf, d.r, s); const pn = priorNotes(s, d.r);
    const splitTxt = spl ? '\n\nBẠN LÀ BƯỚC "AGENT DUYỆT" CỦA ' + RNAME[d.r].toUpperCase() + ': bạn duyệt trước, rồi người giữ vai trò ' + RNAME[d.r] + ' quyết định dựa trên kết luận và lưu ý của bạn. Xem cả ghi chú và kết luận của các cấp trước:\n' + (pn.map((x) => '- ' + x.who + ' (' + x.act + (x.verdict ? ', ' + x.verdict : '') + '): ' + (x.note || 'không ghi chú')).join('\n') || '- chưa có') + '\nThêm vào JSON trường "verdict": "dat" (không có gì cần sửa), "dat_luu_y" (duyệt được nhưng người cần xem các lưu ý trong findings), "tra_ve" (có lỗi phải sửa trước khi đi tiếp, nêu rõ trong findings).' : '';
    const j = parseJSON(await ai(wf, m, tailor(prompt) + splitTxt)); j.findings = dedup(j.findings || []);
    const reviews = Object.assign({}, s.reviews || {}); reviews[d.r] = { at: nowISO(), model: m.name, agentId: AG ? AG.id : null, agentName: AG ? AG.name : '', skills: SK.used, summary: String(j.summary || '') + (nDup ? ' (Đã bỏ ' + nDup + ' điểm trùng với bước khác.)' : ''), focus: lens.f, findings: (j.findings || []).slice(0, 5).map((f) => ({ severity: f.severity, title: String(f.title || ''), detail: String(f.detail || ''), rowIds: (f.rowIds || []).filter((x) => /^[fh]\d+$/.test(x)), action: f.action })) };
    if (spl && (wf.options || {}).agentAsk && d.r !== 'ketoan') { const hi = reviews[d.r].findings.find((f) => f.severity === 'high') || reviews[d.r].findings[0]; const KA = roleAgent(wf, 'ketoan'); if (hi && KA && AG && KA.id !== AG.id) { try { const q = 'Về bảng kê ' + stLabel(s) + ': "' + hi.title + '" (' + (hi.detail || '') + (hi.rowIds && hi.rowIds.length ? ', dòng ' + hi.rowIds.join(', ') : '') + '). Bạn dựng bảng kê này: có căn cứ hay lý do nào không?'; const ans = await ai(wf, MODELS.find((x) => x.id === KA.model) || MODELS[1], skillBlock(KA, ['build', 'general'], s.customerName || '').text + 'Bạn là ' + KA.name + ', agent kế toán đã dựng bảng kê. Agent ' + AG.name + ' (' + RNAME[d.r] + ') hỏi bạn trong lúc duyệt trước. Trả lời 1–3 câu bằng lời thường cho người kế toán đọc hiểu ngay: không dùng tên quy tắc kỹ thuật, tên biến, mã hay dấu `; nêu số dòng / số tiền nếu có; chỉ dựa trên dữ liệu; không chắc thì nói không chắc.\nGhi chú khi dựng: ' + JSON.stringify(s.notes || {}).slice(0, 2000) + '\nXử lý dòng: ' + JSON.stringify(s.rowNotes || {}).slice(0, 2000) + '\nCâu hỏi: ' + q); logAgentAsk(s.id, AG, KA, q, ans, true); reviews[d.r].ask = { to: KA.name, q: hi.title, a: String(ans || '').replace(/\s+/g, ' ').replace(/`/g, '').slice(0, 600) }; notify(roleUids(wf, 'ketoan'), { kind: 'agent_hoi', sid: s.id, tab: 'traodoi', wf: s.wf, t: AG.name + ' đã hỏi ' + KA.name + ' về ' + stLabel(s) + ': ' + hi.title }); } catch (e) { /* hỏi không được thì bỏ qua */ } } }
    const up = { reviews };
    if (spl) { const vd = VERDICT[j.verdict] ? j.verdict : (reviews[d.r].findings.length ? 'dat_luu_y' : 'dat'); reviews[d.r].verdict = vd; reviews[d.r].split = true; const s2 = stOf(d.id) || s; up.approvals = (s2.approvals || []).concat([{ role: d.r, uid: S.me.id, act: 'agent duyệt', viaAgent: AG ? AG.id : null, agentName: AG ? AG.name : '', verdict: vd, note: reviews[d.r].summary, at: nowISO() }]); }
    await save('statements/' + d.id, up, true); if (spl) notify(roleUids(wf, d.r), { kind: 'agent_duyet', sid: d.id, wf: s.wf, t: (AG ? AG.name : 'Agent') + ' đã duyệt trước ' + stLabel(s) + ': ' + ((VERDICT[reviews[d.r].verdict] || [''])[0]).replace('Agent: ', '') }); logEv(s.wf, spl ? 'agent duyệt bảng kê (' + RNAME[d.r] + ')' : 'agent rà bảng kê (' + RNAME[d.r] + ')', (spl ? (VERDICT[reviews[d.r].verdict] || [''])[0] + ' · ' : '') + (j.findings || []).length + ' phát hiện', d.id);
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
  if (d.v === 'disagree' && note) offerSkillNote(wfOf(s.wf), d.r, s, f.title + ': ' + note);
};
A['st-submit'] = async (d) => { const s = stOf(d.id); let RX = d.RX || null; if (s.status === 'returned' && !RX) { RX = await retSubmitExplain('st', s); if (!RX) return; const gr = Object.keys(s.gate || {}).find((r) => (s.gate[r] || {}).v === 'ret'); if (RX.mode === 'wrong' && gr) return A['st-keep']({ id: d.id, r: gr, RX }); } const X = stState(s); const ch = chainOf(wfOf(s.wf), Object.assign({}, s, { totals: X.T, openErr: X.openErr })); const first = ch[0]; await save('statements/' + d.id, Object.assign({ status: first ? 'review' : 'approved', at: first ? first.role : null, totals: X.T, returnNote: '', approvals: (s.approvals || []).concat([Object.assign({ role: 'ketoan', uid: S.me.id, act: 'nộp', at: nowISO() }, RX ? { note: 'Giải trình (' + (RX.mode === 'wrong' ? 'lý do trả về chưa đúng' : 'đã sửa') + '): ' + RX.text } : {})]) }, RX ? { retExplain: RX.rec } : {}, RX && RX.rp ? { ruleProp: RX.rp } : {}), true); if (RX && RX.rp) A['rp-draft']({ k: 'st', id: d.id, P: RX.rp }); logEv(s.wf, 'nộp bảng kê', stLabel(s) + ' · ' + vnd(X.T.total) + ' đ', d.id); toast(first ? 'Đã nộp cho ' + RNAME[first.role] : 'Đã nộp, không có bước duyệt nào'); if (first) { notify(roleUids(wfOf(s.wf), first.role), { kind: 'cho_duyet', sid: d.id, wf: s.wf, t: 'Bảng kê ' + stLabel(s) + ' vừa tới bước của bạn (' + (RNAME[first.role] || first.role) + ')' }); autoAgentApprove(d.id, first.role); } };
A['st-approve'] = async (d) => {
  const s = stOf(d.id); const c = approveCheck(s, d.r, { skip: d.skip }); if (!c.ok) return toast(c.why);
  const rv = c.rv; const dis = rv && (rv.findings || []).some((f) => f.decision && f.decision.v === 'disagree');
  const note = await ask('Duyệt bảng kê ' + stLabel(s), c.against ? 'Agent đề nghị trả về. Lý do bạn vẫn duyệt (bắt buộc)' : dis ? 'Ghi chú (bạn có ý khác agent)' : 'Ghi chú (không bắt buộc)', { btn: 'Duyệt', optional: !c.against }); if (note == null || (c.against && !note)) return;
  const res = await approveSt(d.id, d.r, { note, skip: d.skip }); if (!res.ok) return toast(res.why);
  toast('Xong phần của bạn' + (res.nx ? '. Tiếp theo: ' + (RNAME[res.nx.role] || res.nx.role) : '. Bảng kê đã duyệt đủ'));
  if (res.against) offerSkillNote(c.wf, d.r, s, note);
};
A['st-return'] = async (d) => { const s = stOf(d.id); const n = await ask('Trả bảng kê về Kế toán', 'Lý do trả về', { btn: 'Trả về' }); if (!n) return; const res = await returnSt(d.id, d.r, { note: n }); if (!res.ok) return toast(res.why); const rv = (s.reviews || {})[d.r]; if (rvFresh(s, d.r) && rv && verdictOf(rv) === 'dat') offerSkillNote(wfOf(s.wf), d.r, s, n); };
const fileName = (s) => (s.code || 'KH') + '_' + periodName(s).replace(/[ .]/g, '_') + (s.version > 1 ? '_v' + s.version : '') + '.xlsx';
const XLSX_MIME = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
/* file bảng kê gửi khách: theo mẫu agent dựng (file mẫu của khách nếu có).
   opt.forCustomer: bản gửi khách bỏ các sheet nội bộ (template.internalSheets, mặc định "CẢNH BÁO"); bản tải về giữ đủ để kế toán kiểm. */
const INTERNAL_SHEETS = ['CẢNH BÁO', 'CẢNH BÁO MÁY KIỂM'];

/* ===== so bản nộp với raw ban đầu; thay đổi của kế toán; bản Excel sửa tay ===== */
const rawKey = (o) => [o['Số vé'] || o['Mã giao dịch (Chiều đi)'] || o['Mã giao dịch'] || o['Trip ID'] || '', C.norm(o['Họ và tên Khách'] || ''), String(o['Ngày giao dịch'] || '').slice(0, 10), o['Tên khách sạn'] || ''].join('|');
function rawChange(L) {
  if (!L || !(L.baseF || []).length && !(L.baseH || []).length) return null;
  const out = { added: [], removed: [], changed: [] };
  [['Vé', L.baseF || [], (L.fullF || []).concat(L.exF || [])], ['Phòng', L.baseH || [], (L.fullH || []).concat(L.exH || [])]].forEach(([k, B, N]) => {
    const m = {}; B.forEach((o) => { (m[rawKey(o)] = m[rawKey(o)] || []).push(o); });
    N.forEach((o) => { const a = m[rawKey(o)]; if (!a || !a.length) { out.added.push({ k, o }); return; } const b = a.shift(); if (Math.abs(C.num(b['Tổng thành tiền']) - C.num(o['Tổng thành tiền'])) >= 1) out.changed.push({ k, o, from: C.num(b['Tổng thành tiền']) }); });
    Object.values(m).forEach((a) => a.forEach((o) => out.removed.push({ k, o })));
  });
  out.n = out.added.length + out.removed.length + out.changed.length; return out;
}
const rawBrief = (o) => [o['Số vé'] || o['Mã giao dịch'] || '', o['Họ và tên Khách'] || '', o['Tên khách sạn'] || o['Tên dịch vụ (Hành trình)'] || '', vnd(C.num(o['Tổng thành tiền'])) + 'đ'].filter(Boolean).join(' · ');
function ktChanges(s, X) {
  const E = s.edits || {}; const rows = Object.entries(E.rows || {}).filter(([, e]) => Object.keys(e.f || {}).length); const rs = Object.entries(E.restore || {});
  const sm = (s.build || {}).summary || {}; const exN = ['flight', 'hotel'].reduce((a, k) => a + ((sm[k] || {}).excluded || []).reduce((b, e) => b + e.n, 0), 0);
  const man = Object.entries(X.rn || {}).filter(([, v]) => v.act === 'exclude');
  return { rows, rs, exN, man, rc: rawChange(X.L0), mf: s.manualFile || null };
}
function ktChangesTxt(s, X) {
  const c = ktChanges(s, X); const out = [];
  if (c.rows.length) out.push('Kế toán sửa ' + c.rows.length + ' dòng: ' + c.rows.slice(0, 15).map(([id, e]) => id + ' ' + Object.entries(e.f).map(([f, v]) => f + '=' + v).join(', ') + ' (lý do: ' + e.note + ')').join('; '));
  if (c.rs.length) out.push('Kế toán đưa lại ' + c.rs.length + ' dòng agent đã loại: ' + c.rs.slice(0, 15).map(([x, e]) => x + ' (' + e.note + ')').join('; '));
  if (c.rc && c.rc.n) out.push('So với raw ban đầu (lần tải đầu), raw hiện tại: thêm ' + c.rc.added.length + ', bớt ' + c.rc.removed.length + ', đổi tiền ' + c.rc.changed.length + ' dòng. ' + c.rc.added.slice(0, 5).map((x) => '+ ' + rawBrief(x.o)).concat(c.rc.removed.slice(0, 5).map((x) => '− ' + rawBrief(x.o))).concat(c.rc.changed.slice(0, 5).map((x) => '~ ' + rawBrief(x.o) + ' (trước ' + vnd(x.from) + 'đ)')).join('; '));
  if (c.mf) out.push('Kế toán tải bản Excel tự sửa (' + c.mf.name + '), khác bản hệ thống ' + (c.mf.n || 0) + ' ô: ' + (c.mf.diff || []).slice(0, 60).map((x) => x.sheet + '!' + x.cell + ' ' + x.a + ' → ' + x.b).join('; ') + '. File này sẽ gửi khách: kiểm ô số tiền, số lượng, mã giao dịch bị sửa có khớp raw và hợp đồng không; ô sửa không có căn cứ trong raw thì nêu rõ.' + (c.mf.handoff ? ' Bộ phận khác điền: thiếu ' + c.mf.handoff.missing.length + ' dòng, ngoài khoảng ' + c.mf.handoff.out.length + ' dòng.' : ''));
  return out.join('\n');
}
/* thẻ "Kế toán đã thay đổi" cho mọi vai trò ở tab Kiểm tra; với kế toán đang soạn có thêm nút làm */
function changesCard(s, X, forKt) {
  const c = ktChanges(s, X); const any = c.rows.length || c.rs.length || (c.rc && c.rc.n) || c.mf;
  if (!any && !forKt) return '<section class="card" style="gap:4px"><div class="row"><h2>Kế toán đã thay đổi so với file bảng kê raw</h2><span class="sp small muted">Cấp duyệt và agent của họ đều thấy</span></div>' + hintOf('changes', s) + '<span class="small muted">Chưa có: kế toán chưa sửa dòng, chưa đưa lại dòng agent loại, chưa tải lên bảng kê Excel hay file bảng kê raw đã sửa.' + (c.exN ? ' Agent loại ' + c.exN + ' dòng raw theo quy tắc khi dựng (xem ở Chi tiết bảng kê).' : '') + '</span></section>';
  const li = (t, href) => '<div class="row small" style="gap:8px;padding:4px 0"><span style="flex:1">' + t + '</span>' + (href ? '<a class="lnk small" href="' + href + '">Xem</a>' : '') + '</div>';
  const body = (c.exN ? li('Agent loại <b>' + c.exN + '</b> dòng của file bảng kê raw theo quy tắc khi dựng' + (c.rs.length ? '; kế toán đưa lại <b>' + c.rs.length + '</b>' : '') + '. ' + (forKt ? 'Không đồng ý dòng nào thì bấm "Đưa lại".' : ''), '#st-' + s.id + '-ve') : '')
    + (c.rows.length ? li('Kế toán sửa <b>' + c.rows.length + '</b> dòng trên giao diện (tô vàng, có lý do từng dòng)', '#st-' + s.id + '-ve') : '')
    + (c.man.length ? li('Loại tay <b>' + c.man.length + '</b> dòng') : '')
    + (c.rc && c.rc.n ? '<details class="small" style="padding:4px 0"><summary>File bảng kê raw tải lên lại khác <b>file bảng kê raw ban đầu</b>: thêm ' + c.rc.added.length + ', bớt ' + c.rc.removed.length + ', đổi tiền ' + c.rc.changed.length + ' dòng</summary><div class="col" style="gap:2px;max-height:200px;overflow:auto;margin-top:6px">' + c.rc.added.map((x) => '<span>+ ' + esc(x.k + ' ' + rawBrief(x.o)) + '</span>').concat(c.rc.removed.map((x) => '<span class="muted">− ' + esc(x.k + ' ' + rawBrief(x.o)) + '</span>')).concat(c.rc.changed.map((x) => '<span>~ ' + esc(x.k + ' ' + rawBrief(x.o)) + ' <span class="muted">(trước ' + vnd(x.from) + 'đ)</span></span>')).join('') + '</div></details>' : '')
    + (c.mf ? '<details class="small" style="padding:4px 0"' + (forKt ? '' : ' open') + '><summary>Bản Excel kế toán tự sửa <b>' + esc(c.mf.name) + '</b> (' + esc(pname(c.mf.by)) + ', ' + tshow(c.mf.at) + '): khác bản hệ thống <b>' + (c.mf.n || 0) + '</b> ô · file này sẽ gửi khách</summary><div class="tw" style="max-height:220px;overflow:auto;margin-top:6px"><table class="mini"><thead><tr><th>Sheet</th><th>Ô</th><th>Bản hệ thống</th><th>Bản kế toán</th></tr></thead><tbody>' + (c.mf.diff || []).map((x) => '<tr><td>' + esc(x.sheet) + '</td><td class="mono">' + esc(x.cell) + '</td><td class="mono">' + esc(x.a) + '</td><td class="mono"><b>' + esc(x.b) + '</b></td></tr>').join('') + '</tbody></table></div></details>' + (forKt ? '<div class="row" style="gap:6px"><a class="btn sm ghost" href="/_blob/' + esc(c.mf.assetId) + '" target="_blank" rel="noopener">Mở file</a><button class="btn sm ghost" data-a="mf-drop" data-id="' + s.id + '">Bỏ, dùng bản hệ thống</button></div>' : '') : '')
    + (forKt ? '<div class="col fixbox" style="gap:0;margin-top:6px;border:1px solid var(--color-border-secondary);border-radius:10px">'
      + '<div class="row fixrow"><b class="small">Sửa ngay trên trang</b><a class="btn sm pri" href="#st-' + s.id + '-ve" data-a="ld-on">Xem và sửa từng dòng</a><span class="small muted">đưa lại dòng agent loại, sửa số, đưa dòng về đúng như file bảng kê raw</span></div>'
      + (handoffOf(s) ? '<div class="row fixrow" style="background:var(--color-surface-warning)"><b class="small">Gửi ' + esc(handoffOf(s).who) + ' điền giá</b><span class="small">' + (s.manualFile ? 'Đã tải lên bản điền' + (s.manualFile.handoff ? ': ' + s.manualFile.handoff.n + ' dòng có giá, thiếu ' + s.manualFile.handoff.missing.length + ', ngoài mức giảm ' + s.manualFile.handoff.out.length : '') : 'Bảng kê để trống ' + esc(handoffOf(s).cols) + '. Tải bảng kê về, gửi ' + esc(handoffOf(s).who) + ' điền giá công bố' + (handoffOf(s).range ? ' (giảm ' + handoffOf(s).range + ')' : '') + ', nhận lại thì "Tải lên bảng kê đã sửa" để duyệt và gửi khách') + '</span></div>' : '')
      + '<div class="row fixrow"><b class="small">Hoặc sửa bằng Excel</b><button class="btn sm ghost" data-a="export" data-id="' + s.id + '" title="Tải bảng kê hiện tại về máy để sửa">' + ic('down', 's') + 'Tải bảng kê về</button><span class="small muted">sửa xong</span><label class="btn sm ghost" style="cursor:pointer" title="Tải bảng kê đã sửa lên; file này sẽ dùng để gửi khách">' + ic('upload', 's') + 'Tải lên bảng kê đã sửa<input type="file" accept=".xlsx" hidden data-mfile="' + s.id + '"></label></div>'
      + '<div class="row fixrow"><b class="small">File bảng kê raw bị sai?</b><button class="btn sm ghost" data-a="st-rebuild" data-id="' + s.id + '" title="File bảng kê raw là file xuất từ hệ thống đặt vé / khách sạn">' + ic('upload', 's') + 'Tải lên lại file bảng kê raw</button><span class="small muted">file xuất từ hệ thống vé, khách sạn; agent dựng lại, bản gốc đầu tiên vẫn giữ để đối chiếu</span></div></div>' : '');
  return forKt ? body : '<section class="card" style="gap:4px"><div class="row"><h2>Kế toán đã thay đổi so với file bảng kê raw</h2><span class="sp small muted">Cấp duyệt và agent của họ đều thấy</span></div>' + hintOf('changes', s) + '' + body + '</section>';
}
/* plan.handoff {who, sheet, headerRow, fill:['G'], check:{published, net, vatDiv, min, max}}: cột bộ phận khác điền sau khi có bảng kê */
function handoffOf(s) { const h = s && s.plan && (s.plan.handoff || (s.plan.template || {}).handoff); if (!h || !h.who) return null; const c = h.check || {};
  return Object.assign({}, h, { cols: 'cột ' + (h.fill || []).join(', '), range: c.min != null && c.max != null ? Math.round(c.min * 100) + '–' + Math.round(c.max * 100) + '%' : '' }); }
function handoffCheck(h, wb) {
  const c = h.check || {}; const ws = wb.Sheets[h.sheet] || wb.Sheets[wb.SheetNames[0]]; const out = { missing: [], out: [], n: 0 }; if (!ws || !c.net) return out;
  const rg = XLSX.utils.decode_range(ws['!ref'] || 'A1'); const num = (a) => { const x = ws[a]; return x && typeof x.v === 'number' ? x.v : (x && x.v != null && String(x.v).trim() !== '' ? C.num(x.v) : null); };
  for (let r = (+h.headerRow || 1) + 1; r <= rg.e.r + 1; r++) {
    if (Object.keys(ws).some((k) => k[0] !== '!' && +k.replace(/^[A-Z]+/, '') === r && /^tổng cộng/i.test(String(ws[k].v || '').trim()))) break;
    const i = num(c.net + r); if (!i) continue; out.n++;
    const g = c.published ? num(c.published + r) : null; if (!g) { out.missing.push(r); continue; }
    if (c.min != null) { const base = g / (+c.vatDiv || 1); const pct = Math.round((1 - i / base) * 1000) / 10; if (pct < c.min * 100 - 0.05 || pct > c.max * 100 + 0.05) out.out.push({ r, pct, g, i }); }
  }
  return out;
}
async function onManualFile(sid, f) {
  const s = stOf(sid); if (!f) return; if (!assets) return toast('Trang này chưa lưu được file');
  S.busy['mf' + sid] = 'Đang đọc bản Excel…'; render();
  try {
    /* tự dọn định dạng kiểm tra trên file kế toán tải lên: bỏ màu đánh dấu và cột "Kiểm tra (nội bộ)" ở các sheet bảng kê (sheet CẢNH BÁO giữ để cấp duyệt đọc ghi chú, tự bỏ khi gửi khách) */
    let buf = await f.arrayBuffer(); let cleaned = 0; const keepS = ((s.plan || {}).template || {}).internalSheets || INTERNAL_SHEETS;
    try { const EJ = await loadExcelJS(); const wb0 = new EJ.Workbook(); await wb0.xlsx.load(buf); cleaned = Tmpl.unmark(wb0, keepS); if (cleaned) buf = await xlsxOut(wb0); } catch (e) { cleaned = 0; }
    const a = await assets.upload(new Blob([buf], { type: XLSX_MIME }));
    let diff = [], n = 0;
    try { const sys = await buildFile(Object.assign({}, s, { manualFile: null }), { system: true }); let sysBuf = await sys.blob.arrayBuffer(); try { const EJ = await loadExcelJS(); const w1 = new EJ.Workbook(); await w1.xlsx.load(sysBuf); if (Tmpl.unmark(w1, keepS)) sysBuf = await xlsxOut(w1); } catch (e) { /* so như cũ */ } const A1 = XLSX.read(sysBuf, { type: 'array' }); const B1 = XLSX.read(buf, { type: 'array' });
      const val = (c) => (c == null ? '' : typeof c.v === 'number' ? String(Math.round(c.v * 100) / 100) : String(c.v == null ? '' : c.v).trim());
      new Set(A1.SheetNames.concat(B1.SheetNames)).forEach((sn) => { const wa = A1.Sheets[sn], wb2 = B1.Sheets[sn]; if (!wa || !wb2) { n++; if (diff.length < 200) diff.push({ sheet: sn, cell: '-', a: wa ? 'có sheet' : 'không có', b: wb2 ? 'có sheet' : 'không có' }); return; }
        const keys = new Set(Object.keys(wa).concat(Object.keys(wb2)).filter((k) => k[0] !== '!')); keys.forEach((k) => { const x = val(wa[k]), y = val(wb2[k]); if (x !== y) { n++; if (diff.length < 200) diff.push({ sheet: sn, cell: k, a: x.slice(0, 60), b: y.slice(0, 60) }); } }); });
    } catch (e) { diff = [{ sheet: '-', cell: '-', a: 'Không so được với bản hệ thống', b: String(e.message || e).slice(0, 80) }]; }
    const ho = handoffOf(s); let hc = null; if (ho) { try { hc = handoffCheck(ho, XLSX.read(buf, { type: 'array' })); } catch (e) { hc = null; } }
    await save('statements/' + sid, { manualFile: { assetId: a.id, name: f.name, by: S.me.id, at: nowISO(), n, diff, handoff: hc, cleaned }, ktChangedAt: nowISO() }, true); if (cleaned) toast('Đã tự bỏ màu đánh dấu và cột "Kiểm tra (nội bộ)" trên file tải lên'); logEv(s.wf, ho ? 'tải bảng kê ' + ho.who + ' đã điền' : 'tải bảng kê Excel tự sửa', f.name + ' · khác ' + n + ' ô' + (hc ? ' · thiếu ' + hc.missing.length + ', ngoài mức giảm ' + hc.out.length : ''), sid);
    { const wf2 = wfOf(s.wf); if (agentOf(wf2, 'ketoan') && !agentOffAt(wf2, 'ketoan')) setTimeout(() => { Promise.resolve(A.review({ id: sid, r: 'ketoan' })).catch(() => {}); }, 800); }
    if (hc && (hc.missing.length || hc.out.length)) toast('Đã tải; còn ' + hc.missing.length + ' dòng chưa có giá công bố, ' + hc.out.length + ' dòng mức giảm ngoài ' + ho.range + ' (xem Cần quyết định)');
    else toast(n ? 'Đã tải; khác bản hệ thống ' + n + ' ô. File này sẽ dùng để gửi khách' : 'Đã tải; giống bản hệ thống');
  } catch (e) { toast('Chưa tải được: ' + ((e && e.message) || 'lỗi')); }
  finally { S.busy['mf' + sid] = 0; render(); }
}
/* ghi chú máy kiểm theo dòng cho bản Excel nội bộ: id dòng → { sev, txt } (tô màu dòng, cột "Kiểm tra (nội bộ)") */
function ckMarks(s, X) {
  const out = {};
  (X.checks || []).forEach((c) => c.rows.forEach((r) => { if (!r.id || X.ex[r.id]) return; const m = out[r.id] = out[r.id] || { sev: 'warn', p: [] }; if (c.sev === 'error') m.sev = 'error';
    m.p.push((c.sev === 'error' ? 'LỖI: ' : 'Cảnh báo: ') + c.label.replace(/\s*\(.*\)$/, '') + (r.why ? ' — ' + r.why : '')); }));
  Object.values(out).forEach((m) => { m.txt = m.p.join('\n'); delete m.p; });
  return out;
}
/* thêm sheet nội bộ liệt kê dòng máy kiểm báo vào bản tải về (mẫu đã có sheet "CẢNH BÁO" riêng thì đặt tên "CẢNH BÁO MÁY KIỂM") */
/* ghi lại file Excel bằng ExcelJS: giữ cờ tính lại công thức khi mở (ExcelJS đọc file không giữ cờ này; thiếu thì có trình xem hiện ô công thức trống) */
const xlsxOut = (wb) => { try { wb.worksheets.forEach((w) => { const pr = w.properties || {}; if (pr.outlineProperties && w.pageSetup && w.pageSetup.fitToPage) delete pr.outlineProperties; }); } catch (e) { /* bỏ qua */ } try { wb.calcProperties = Object.assign({}, wb.calcProperties || {}, { fullCalcOnLoad: true }); } catch (e) { /* bỏ qua */ } return wb.xlsx.writeBuffer(); };
/* mẫu bảng kê mới nhất trong skill (cùng file mẫu với bản lưu trên bảng kê): công thức, cột sửa trong skill áp ngay khi tải, không cần dựng lại; bản lưu thiếu sheets cũng được bù */
/* bộ skill đi kèm app (skills-pack.json): mẫu bảng kê mới nhất kể cả khi skill trên hệ thống đã có người sửa nên lần nhập tự động bỏ qua */
let PACK = null; let packP = null;
const ensurePack = () => (PACK ? Promise.resolve(PACK) : (packP = packP || fetch('skills-pack.json', { cache: 'no-store' }).then((r) => (r.ok ? r.json() : { skills: [] })).catch(() => ({ skills: [] })).then((j) => { PACK = j; return j; })));
setTimeout(() => { ensurePack(); }, 3000);
function freshTmpl(tp) { if (!tp || !tp.file) return null; const base = (x) => C.norm(String(x || '').split('/').pop()); const want = base(tp.file);
  const pick = (refs) => { let hit = null; (refs || []).some((r) => { if (!/^mau-bang-ke\/.*\.md$/.test(r.path || '')) return false; const c = String(r.content || ''); const i = c.indexOf('```json'); if (i < 0) return false; const j2 = c.indexOf('```', i + 7); try { const j = JSON.parse(c.slice(i + 7, j2)); const t = j && j.template ? j.template : j; if (t && t.file && base(t.file) === want && Array.isArray(t.sheets) && t.sheets.length) { hit = t; return true; } } catch (e) { /* bỏ qua */ } return false; }); return hit; };
  let hit = null; ((PACK && PACK.skills) || []).some((k) => (hit = pick(k.refs))); if (hit) return hit;
  S.skills.filter((k) => k.status !== 'archived').some((k) => (hit = pick(refsOf(k, curV(k))))); return hit; }
async function withWarnSheet(buf, s, X) {
  try {
    const EJ = await loadExcelJS(); const wb = new EJ.Workbook(); await wb.xlsx.load(buf);
    const rows = []; (X.checks || []).forEach((c) => c.rows.forEach((r) => { if (r.id && X.ex[r.id]) return; const k = r.id ? r.id[0] : ''; const i = r.id ? +r.id.slice(1) : -1; const o = k === 'f' ? (X.L.fullF || [])[i] : k === 'h' ? (X.L.fullH || [])[i] : null;
      rows.push({ sev: c.sev, label: c.label, line: r.id || '', guest: o ? o['Họ và tên Khách'] || '' : '', code: o ? o['Số vé'] || o['Mã giao dịch'] || '' : '', svc: o ? o['Tên khách sạn'] || o['Tên dịch vụ (Hành trình)'] || '' : '', amount: o ? C.num(o['Tổng thành tiền']) : null, why: r.why || '' }); }));
    rows.sort((a, b) => (a.sev === 'error' ? 0 : 1) - (b.sev === 'error' ? 0 : 1));
    const name = wb.getWorksheet('CẢNH BÁO') ? 'CẢNH BÁO MÁY KIỂM' : 'CẢNH BÁO'; Tmpl.addWarnSheet(wb, name, rows);
    return await xlsxOut(wb);
  } catch (e) { return buf; }
}
async function buildFile(s, opt) {
  /* kế toán tải bản Excel đã sửa: dùng đúng file đó để tải về và gửi khách (bỏ sheet nội bộ khi gửi) */
  if (s.manualFile && s.manualFile.assetId && !(opt && opt.system)) {
    const r = await fetch('/_blob/' + s.manualFile.assetId); if (!r.ok) throw new Error('Không mở được bản Excel kế toán tải lên');
    let buf = await r.arrayBuffer();
    if (opt && opt.forCustomer) { try { const EJ = await loadExcelJS(); const wb = new EJ.Workbook(); await wb.xlsx.load(buf); const rm = ((s.plan || {}).template || {}).internalSheets || INTERNAL_SHEETS; wb.worksheets.filter((w) => rm.includes(w.name)).forEach((w) => wb.removeWorksheet(w.id)); if (window.Tmpl && Tmpl.unmark) Tmpl.unmark(wb); buf = await xlsxOut(wb); } catch (e) { /* giữ nguyên file */ } }
    return { blob: new Blob([buf], { type: XLSX_MIME }), name: fileName(s) };
  }
  const X = stState(s); if (X.empty) throw new Error('Chưa có dòng');
  if (s.plan) {
    const L = X.L; if (!L.fullF || (!L.fullF.length && !L.fullH.length)) throw new Error('Chưa tải đủ dòng gốc, thử lại sau giây lát');
    const MK = opt && opt.forCustomer ? {} : ckMarks(s, X); const tagO = (k) => (o2, i) => MK[k + i] ? Object.assign({}, o2, { __ck: MK[k + i] }) : o2;
    const data = { flight: addFeeZone(L.fullF.map(tagO('f')).filter((o2, i) => !X.ex['f' + i]), X.ct && X.ct.pricing, feeRatesOf(s.plan)), hotel: L.fullH.map(tagO('h')).filter((o2, i) => !X.ex['h' + i]) }; addRebRate(data, X.ct && X.ct.pricing);
    if (((s.misa || {}).rows || []).length) { const m = C.matchInvoices(s.misa.rows, data, { raw: S.raw[s.id], from: fromIso(s.from), mst: ((X.ct.params || {}).mst || {}).v, prevMissing: prevMissingOf(s) }); const bw = {}; ((((s.build || {}).summary || {}).invoices || {}).unusedList || []).forEach((x) => { bw[x.no] = x; }); data.invoices = m.invoices; data.invUnused = m.unused.map((x) => (x.kind === 'khong_ro' && bw[x.no] ? Object.assign({}, x, { kind: bw[x.no].kind, why: bw[x.no].why }) : x)); }
    allocApply((s.alloc || {}).rows, data);
    await ensurePack(); let out; const tpS = s.plan.template || {}; const tpF = freshTmpl(tpS); const tp0 = tpF ? Object.assign({}, tpS, tpF, { fileRef: tpS.fileRef || tpF.fileRef }) : tpS; const pl2 = { template: Object.assign({}, tp0) }; if (!tp0.keepZero && keepAllOf(s, X.ct)) pl2.template.keepZero = true; planDefaults(pl2, data); const tp = pl2.template;
    if (tp.file) { if (!tp.fileRef) throw new Error('Không tìm thấy file mẫu ' + tp.file + ', cho agent dựng lại'); const tp2 = opt && opt.forCustomer ? Object.assign({}, tp, { removeSheets: (tp.removeSheets || []).concat(tp.internalSheets || INTERNAL_SHEETS) }) : tp; if (!(tp.sheets || []).length) throw new Error('Mẫu bảng kê của khách chưa có phần đổ dữ liệu (sheets): cho agent dựng lại bảng kê'); const r = await Tmpl.fill(await loadExcelJS(), await tmplBuf(tp.fileRef), tp2, data, infoOf(s, X.ct)); if (r.errors.length) toast('Mẫu có lỗi: ' + r.errors[0]); if ((data.flight.length || data.hotel.length) && !r.stats.some((x) => x.rows)) throw new Error('Không đổ được dòng nào vào mẫu ' + tp.file + ' (kiểm tên sheet và nguồn dữ liệu trong mẫu)'); out = r.buf; }
    else { const book = C.renderBook(XLSX, tp, data, infoOf(s, X.ct)); if (book.errors.length) toast('Mẫu có lỗi: ' + book.errors[0]); out = XLSX.write(book.wb, { bookType: 'xlsx', type: 'array' }); }
    if (!(opt && opt.forCustomer)) out = await withWarnSheet(out, s, X);
    return { blob: new Blob([out], { type: XLSX_MIME }), name: fileName(s) };
  }
  const o = S.org || {}; const P = (X.ct.params || {});
  let buf = C.exportBook(XLSX, X.L, { vat: X.p.vat || 8, excluded: X.ex, seller: o, buyer: { name: (P.ten || {}).v || s.customerName, mst: (P.mst || {}).v || '', addr: (P.diachi || {}).v || '' }, from: dshow(s.from), to: dshow(s.to), code: s.code === 'VIETCOMBANK' ? 'VCB' : s.code });
  if (!(opt && opt.forCustomer)) buf = await withWarnSheet(buf, s, X);
  return { blob: new Blob([buf], { type: XLSX_MIME }), name: fileName(s) };
}
A.export = async (d) => {
  const s = stOf(d.id); let f; try { f = await buildFile(s, d.c ? { forCustomer: true } : undefined); } catch (e) { return toast(e.message); }
  if (!downloads) return toast('Trang này chưa được phép tải file');
  try { await downloads.save({ filename: f.name, data: f.blob }); logEv(s.wf, d.c ? 'tải file gửi khách' : 'xuất file bảng kê (bản nội bộ)', f.name, d.id); } catch (e) { toast('Chưa tải được file: ' + ((e && e.code) || 'bị từ chối')); }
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
    + '<label class="f">Gửi tới<input type="text" id="em-to" value="' + esc(cts.to.join(', ')) + '"></label><label class="f">CC<input type="text" id="em-cc" value="' + esc(cts.cc.join(', ')) + '"></label>' + (X.ct ? '<span class="small muted">Sửa, thêm, bớt email ở đây thì danh sách này tự lưu vào hợp đồng (Dataroom) cho lần gửi sau.</span>' : '')
    + '<label class="f">Tiêu đề<input type="text" id="em-subj" value="' + esc(subj) + '"></label><label class="f">Nội dung<span class="small muted">Theo mẫu thư gửi bảng kê của Tuân thủ (tplBangKe)</span><iframe title="Xem trước email" style="width:100%;height:440px;border:1px solid var(--color-border-secondary);border-radius:8px;background:#f5f5f5" srcdoc="' + esc(html) + '"></iframe></label><textarea id="em-body" hidden>' + esc(body) + '</textarea>'
    + '<div class="row small muted">' + ic('file', 's') + '<span>Đính kèm: <b>' + esc(fileName(s)) + '</b> (file bảng kê theo mẫu của khách)</span></div>'
    + '<span class="small muted">"Tải email kèm file" tạo thư nháp .eml: mở bằng Outlook là thư sẵn người nhận, CC, nội dung và file đính kèm, bấm Gửi.</span>'
    + '<div class="row"><button class="btn" data-m="close">Đóng</button><button class="btn" data-m="copy">Chép nội dung</button><button class="btn" data-m="mailto">Mở ứng dụng mail</button><button class="btn pri sp" data-m="eml">Tải email kèm file</button></div>',
    async (a, m) => {
      const list = (id) => String(m.querySelector(id).value || '').split(/[\s,;]+/).map((x) => x.trim()).filter(Boolean);
      const to = list('#em-to'), cc = list('#em-cc'), sj = m.querySelector('#em-subj').value, bd = m.querySelector('#em-body').value;
      const bad = to.concat(cc).filter((e) => !EMAIL_RE.test(e)); if ((a === 'eml' || a === 'mailto') && bad.length) return toast('Email chưa hợp lệ: ' + bad.join(', '));
      if ((a === 'eml' || a === 'mailto') && !to.length) return toast('Nhập email người nhận');
      S.draft.sendto = to.join(', ');
      if ((a === 'eml' || a === 'mailto') && X.ct && X.ct.id) await saveMailContacts(X.ct, to, cc);
      if (a === 'copy') { try { await navigator.clipboard.writeText(sj + '\n\n' + bd); toast('Đã chép'); } catch (e) { toast('Không chép được, hãy bôi đen và chép tay'); } }
      if (a === 'mailto') { let f = null; try { f = await buildFile(s, { forCustomer: true }); if (downloads) await downloads.save({ filename: f.name, data: f.blob }); } catch (e) { toast(e.message); } window.open('mailto:' + to.map(encodeURIComponent).join(',') + '?' + (cc.length ? 'cc=' + cc.map(encodeURIComponent).join(',') + '&' : '') + 'subject=' + encodeURIComponent(sj) + '&body=' + encodeURIComponent(bd + (f ? '\n\n(Đính kèm: ' + f.name + ')' : '')), '_blank'); toast('Đã tải file bảng kê, đính kèm vào thư vừa mở'); }
      if (a === 'eml') { try { const f = await buildFile(s, { forCustomer: true }); const eml = await makeEml(to, cc, sj, bd, f, html); if (!downloads) return toast('Trang này chưa được phép tải file'); await downloads.save({ filename: f.name.replace(/\.xlsx$/i, '') + '.eml', data: new Blob([eml], { type: 'message/rfc822' }) }); logEv(s.wf, 'soạn email gửi khách', stLabel(s) + ' tới ' + to.join(', ') + (cc.length ? ' · CC ' + cc.join(', ') : ''), s.id); toast('Đã tải email kèm file. Mở file .eml bằng Outlook rồi bấm Gửi'); } catch (e) { toast('Chưa tạo được email: ' + e.message); } }
    });
};
const notifyChain = (s, kind, t) => { const wf = wfOf(s.wf); notify(['ketoan'].concat(chainOf(wf, s).map((x) => x.role)).flatMap((r) => roleUids(wf, r)), { kind, sid: s.id, wf: s.wf, tab: 'gui', t }); };
A['mark-sent'] = async (d) => { const s = stOf(d.id); const X = stState(s); const to = String(S.draft.sendto || '').trim(); { const l = mailList(to); if (l.length && l.every((e) => EMAIL_RE.test(e)) && X.ct && X.ct.id && canContacts(X.wf)) await saveMailContacts(X.ct, l, [], true); } const due = C.addWorkdays(today(), X.p.phanhoi || 10); await save('statements/' + d.id, { pricingSnap: prcOf(ctOf(s.contract)), status: 'sent', sendTo: to, sent: { at: nowISO(), by: S.me.id, to }, due: isoDay(due), approvals: (s.approvals || []).concat([{ role: 'ketoan', uid: S.me.id, act: 'gửi khách', at: nowISO() }]) }, true); logEv(s.wf, 'gửi khách bảng kê', stLabel(s) + (to ? ' tới ' + to : ''), d.id); notifyChain(s, 'gui_khach', pname(S.me.id) + ' đã gửi khách bảng kê ' + stLabel(s)); };
A.resp = async (d) => { const s = stOf(d.id); let note = ''; if (d.v === 'disputed') { note = await ask('Khách báo lệch', 'Nội dung khách phản hồi', { btn: 'Lưu' }); if (!note) return; } await save('statements/' + d.id, { status: d.v, response: { kind: d.v, note, by: S.me.id, at: nowISO() } }, true); logEv(s.wf, 'ghi phản hồi khách', (ST_NAME[d.v] || d.v) + (note ? ': ' + note : ''), d.id); notifyChain(s, 'khach_phan_hoi', 'Khách: ' + (ST_NAME[d.v] || d.v) + ' · ' + stLabel(s) + (note ? ': ' + note.slice(0, 120) : '')); };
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
/* skill: người dùng sửa được skill mà agent của họ đang dùng (giai đoạn này không cần duyệt), người thiết lập sửa được mọi skill */
const skMine = (k) => !!k && myAgents().some((a) => (a.skills || []).includes(k.id));
const canSkill = (k) => { if (!k) return canAsset(null); const P = skPairs(k); return (P.length ? relOk(k, P) : canAsset(k)) || skMine(k); };
const canAsset = (doc) => S.owner || S.wfs.some(isAdmin) || !!(doc && S.me && doc.owner === S.me.id);
const curV = (sk) => (sk.versions || []).find((v) => v.v === sk.current) || (sk.versions || []).slice(-1)[0] || { v: 0, instructions: '', examples: [], ref: '' };
/* tài liệu kèm skill: lưu đầy đủ ở phiên bản đổi tài liệu, các phiên bản sau trỏ về bằng refsFrom để không phình dữ liệu */
/* phiên bản thêm từ ngoài trang nằm ở vmore (map) để không phải ghi lại cả mảng versions */
function normSkill(k) { const more = Object.values(k.vmore || {}).filter((x) => x && x.v); if (!more.length) return k; const have = new Set((k.versions || []).map((x) => x.v)); return Object.assign({}, k, { versions: (k.versions || []).concat(more.filter((x) => !have.has(x.v))).sort((a, b) => a.v - b.v) }); }
/* tài liệu kèm của skill lớn (bộ mẫu bảng kê nhiều khách) vượt giới hạn một bản ghi: nội dung từng tài liệu > 800 ký tự lưu riêng ở collection skillrefs (khoá theo nội dung), skill chỉ giữ chỉ mục {path, ext}; đọc lại bằng refsOf */
const skHash = (t) => { let h = 5381; for (let i = 0; i < t.length; i++) h = ((h * 33) ^ t.charCodeAt(i)) >>> 0; return h.toString(36) + t.length.toString(36); };
const skStub = (sid, r) => (r && typeof r.content === 'string' && r.content.length > 800) ? Object.assign({}, r, { content: '', ext: sid + '~' + skHash(r.content), len: r.content.length }) : r;
const skBig = (doc) => JSON.stringify(Object.assign({}, doc, { versions: (doc.versions || []).map((v) => Object.assign({}, v, v.refs ? { refs: v.refs.map((r) => skStub('x', r)) } : {}, v.refsPatch ? { refsPatch: v.refsPatch.map((r) => skStub('x', r)) } : {})) })).length > 240000;
async function skOffload(sid, data) {
  const puts = {}; const stub = (r) => { const o = skStub(sid, r); if (o !== r) puts[o.ext] = { skill: sid, path: r.path, content: r.content, at: nowISO() }; return o; };
  const versions = data.versions.map((v) => Object.assign({}, v, v.refs ? { refs: v.refs.map(stub) } : {}, v.refsPatch ? { refsPatch: v.refsPatch.map(stub) } : {}));
  if (!Object.keys(puts).length) return data;
  for (const [k, d] of Object.entries(puts)) { if (!(S.skrefs[k] && S.skrefs[k].content === d.content)) { await ref('skillrefs/' + k).set(d); S.skrefs[k] = d; } }
  /* còn quá lớn: bỏ nội dung của các phiên bản cũ nhất (giữ số phiên bản, ghi chú, ngày) */
  let out = Object.assign({}, data, { versions });
  for (let i = 0; i < out.versions.length && JSON.stringify(out).length > 240000; i++) { const v = out.versions[i]; if (v.v === out.current) continue; out.versions[i] = { v: v.v, note: v.note, at: v.at, by: v.by, trimmed: true, instructions: '', refsDropped: true }; }
  return out;
}
const refsFill = (r) => (r && r.ext && !r.content && S.skrefs[r.ext]) ? Object.assign({}, r, { content: S.skrefs[r.ext].content }) : r;
const refsOf = (sk, v) => refsOf0(sk, v).map(refsFill);
const refsOf0 = (sk, v) => { if (!v) return []; if (v.refsDropped && !v.refs) { const keep = (sk.versions || []).filter((x) => x.refs && !x.refsDropped).sort((a, b) => b.v - a.v)[0]; return keep ? keep.refs : []; } let base = v.refs; if (!base) { const src = v.refsFrom ? (sk.versions || []).find((x) => x.v === v.refsFrom) : null; base = (src && src !== v) ? refsOf(sk, src) : []; } if (!v.refsPatch || v.refs) return base; const out = base.slice(); (v.refsPatch || []).forEach((r) => { const i = out.findIndex((x) => x.path === r.path); if (r.remove) { if (i >= 0) out.splice(i, 1); } else if (i >= 0) out[i] = r; else out.push(r); }); return out; };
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
const agentSelect = (id, val, attr, only) => '<label class="f">Agent<select id="' + id + '" ' + attr + '><option value="">Agent mặc định của mẫu (không gắn skill)</option>' + S.agents.filter((a) => a.status !== 'archived' && (!only || only(a))).map((a) => '<option value="' + esc(a.id) + '"' + (a.id === val ? ' selected' : '') + '>' + esc(a.name) + ' · ' + esc((MODELS.find((m) => m.id === a.model) || MODELS[1]).name) + ' · ' + (a.skills || []).length + ' skill</option>').join('') + '</select></label>';
const agentCard = (a) => a ? '<div class="alert ai small"><b><a href="#agent-' + esc(a.id) + '">' + esc(a.name) + '</a></b> · ' + esc((MODELS.find((m) => m.id === a.model) || MODELS[1]).name) + '<br>Skill: ' + ((a.skills || []).map((id) => S.skills.find((k) => k.id === id)).filter(Boolean).map((k) => esc(k.name) + ' v' + k.current).join(', ') || 'chưa gắn') + '</div>' : '';
function skillBlock(agent, kinds, ctx) {
  if (!agent) return { text: '', used: [] };
  const sks = (agent.skills || []).map((id) => S.skills.find((k) => k.id === id)).filter((k) => k && k.status !== 'archived' && kinds.includes(k.kind || 'general'));
  const used = sks.map((k) => skUsed(k, ctx));
  let t = 'Bạn là agent "' + agent.name + '" của công ty.' + (agent.persona ? ' Vai và cách làm việc: ' + agent.persona : '') + '\n';
  if (sks.length) t += 'Làm theo các skill của công ty dưới đây (ưu tiên hơn hướng dẫn chung nếu mâu thuẫn, trừ định dạng trả lời):\n' + sks.map((k) => { const v = curV(k); const nt = (agent.skillNotes || {})[k.id]; return skText(k, v, refsOf(k, v), ctx).text + (nt ? '\nHướng dẫn riêng của bản cài trên agent này: ' + nt : ''); }).join('\n\n') + '\n\n';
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
/* workflow mới nhất, đang chạy trước: agent gắn ở nhiều workflow thì hiện đủ, workflow chính đứng đầu */
const wfsByRecent = () => S.wfs.slice().sort((a, b) => (b.status === 'active') - (a.status === 'active') || String(b.activatedAt || b.createdAt || '').localeCompare(String(a.activatedAt || a.createdAt || '')));
const agentUses = (id) => { const out = []; wfsByRecent().forEach((w) => rolesOfWf(w).forEach((r) => { if (((w.roles || {})[r.id] || {}).agentId === id) out.push(w.name + ' · ' + r.name); })); return out; };

/* ===== trang agent (G2) ===== */
const AG_CAPS = { opus: ['Dùng công cụ', 'Suy nghĩ mở rộng', 'Đọc ảnh/PDF'], sonnet: ['Dùng công cụ', 'Suy nghĩ mở rộng', 'Đọc ảnh/PDF'], haiku: ['Dùng công cụ', 'Đọc ảnh/PDF'] };
const AG_PROV = [['anthropic', 'Anthropic (Claude)', ['opus', 'sonnet', 'haiku']], ['openai', 'OpenAI', ['gpt4o']], ['google', 'Google (Gemini)', ['gemini']]];
const PERSONAS = [['than_thien', 'Thân thiện', 'Ấm áp, xưng mình – bạn, giải thích từng bước.'], ['chuyen_nghiep', 'Chuyên nghiệp', 'Ngắn gọn, rõ ràng; kết luận trước, lý do sau.'], ['ngan_gon', 'Ngắn gọn', 'Tối đa 3 gạch đầu dòng, không mở đầu xã giao.'], ['than_trong', 'Thận trọng tài chính', 'Nêu số tiền chênh và dòng raw trước mọi nhận xét.'], ['huong_dan', 'Người hướng dẫn', 'Giải thích vì sao để kế toán mới học được quy tắc.']];
const agHandle = (a) => '@' + C.norm(a.name || 'agent').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const agIni = (n) => String(n || 'AI').replace(/[^A-Za-zÀ-ỹ0-9 ]/g, ' ').split(/\s+/).filter(Boolean).slice(0, 2).map((x) => x[0]).join('').toUpperCase() || 'AI';
const AG_ST = { active: ['Đang chạy', 'ok'], paused: ['Tạm dừng', 'warn'], archived: ['Đã lưu trữ', ''] };
const agRuns = (id, days) => { const from = days ? Date.now() - days * 864e5 : 0; const out = []; S.sts.forEach((s) => Object.entries(s.reviews || {}).forEach(([r, rv]) => { if (rv.agentId === id && (!from || (rv.at && Date.parse(rv.at) >= from))) out.push({ s, r, rv }); })); return out; };
const dlRow = (k, v) => '<div class="row" style="gap:12px;padding:7px 0;border-bottom:1px solid var(--color-border-secondary);align-items:flex-start"><span class="small muted" style="width:132px;flex:none">' + k + '</span><span class="small" style="flex:1;min-width:0">' + v + '</span></div>';
const segBtns = (act, cur, opts, extra) => '<div class="pill-btns">' + opts.map(([v, l]) => '<button type="button" data-a="' + act + '" data-v="' + v + '"' + (extra || '') + ' class="' + (cur === v ? 'on' : '') + '" aria-pressed="' + (cur === v) + '">' + l + '</button>').join('') + '</div>';
function vAgent(id) {
  const a = S.agents.find((x) => x.id === id); if (!a) return '<div class="alert warn">Không tìm thấy agent.</div>';
  if (!agSeen(a)) return '<div class="alert warn">Agent này gắn với vai trò bạn không giữ, nên bạn không xem được. Hỏi người thiết lập workflow nếu cần.</div>';
  const D = S.draft; const can = canAgent(a); const st = a.stats || {}; const tot = (st.agree || 0) + (st.disagree || 0);
  const stt = AG_ST[a.status || 'active'] || AG_ST.active; const m = MODELS.find((x) => x.id === a.model) || MODELS[1];
  const uses = agentUses(id); const sks = (a.skills || []).map((k) => S.skills.find((x) => x.id === k)).filter(Boolean);
  const dis = []; S.sts.forEach((s) => Object.values(s.reviews || {}).forEach((rv) => { if (rv.agentId === id) (rv.findings || []).forEach((f) => { if (f.decision) dis.push({ s, f, rv }); }); }));
  const exNew = dis.filter((x) => x.f.decision.v !== 'agree' && x.f.decision.note).length;
  const menu = D['ag-menu-' + id];
  const head = '<a class="small" href="#agents">‹ Tất cả agent</a><section class="card" style="gap:12px"><div class="row" style="gap:14px;align-items:flex-start"><span class="av lg ai" style="width:56px;height:56px;font-size:18px;border-radius:16px">' + esc(agIni(a.name)) + '</span>'
    + '<div class="col" style="gap:4px;flex:1;min-width:0"><span class="row" style="gap:8px"><h1 style="margin:0">' + esc(a.name) + '</h1><span class="aib">AI</span></span>'
    + '<span class="small muted">' + esc(agHandle(a)) + ' · ' + (uses.length ? 'Dùng chung (agent của vai trò)' : 'Chưa gắn vai trò') + ' · <b style="color:var(--color-text-default)">' + stt[0] + '</b></span>'
    + '<span class="row" style="gap:4px"><span class="mono">anthropic</span><span class="mono">' + esc(m.name.toLowerCase().replace(/ /g, '-')) + '</span></span></div>'
    + (dmAgents().some((x) => x.id === a.id) ? '<a class="btn ai" href="#chat-dm-' + id + '">' + ic('send', 's') + 'Nhắn tin</a>' : '') + (can ? '<div class="row" style="gap:8px;position:relative">' + (a.status !== 'archived' ? '<button class="btn" data-a="ag-pause" data-id="' + id + '">' + (a.status === 'paused' ? 'Chạy lại' : 'Tạm dừng') + '</button>' : '') + '<button class="btn ghost" data-a="tg" data-k="ag-menu-' + id + '" aria-expanded="' + !!menu + '" aria-label="Thao tác khác">⋯</button>'
      + (menu ? '<div class="card" style="position:absolute;right:0;top:44px;z-index:20;width:300px;padding:6px;gap:0;box-shadow:var(--elevation-lg)">' + [['ag-own-open', 'Chuyển người phụ trách', 'Agent, skill và kiến thức ở lại ' + esc((S.org && S.org.short) || 'công ty') + '.'], ['ag-clone', 'Nhân bản agent', 'Tạo agent mới từ cấu hình này.'], ['ag-arch', a.status === 'archived' ? 'Dùng lại' : 'Lưu trữ', 'Tạm cất, giữ nguyên lịch sử; dùng lại được.']].concat(canAsset(a) ? [['ag-del', 'Xoá agent', 'Gỡ khỏi vai trò, nhóm chat. Lịch sử duyệt cũ vẫn ghi tên agent. Không hoàn tác.']] : []).map(([act, t, d]) => '<button type="button" class="czrow" data-a="' + act + '" data-id="' + id + '"><span class="col" style="gap:0;text-align:left"><b class="small">' + t + '</b><span class="small muted">' + d + '</span></span></button>').join('') + '</div>' : '') + '</div>' : '')
    + '</div></section>';
  const kenh = '<section class="card" style="gap:10px"><div class="row" style="align-items:flex-start"><div class="col" style="gap:2px;flex:1"><b>Kênh ngoài</b><span class="small muted">Cho agent nhận thẻ duyệt và trả lời ngoài nền tảng (Zalo, Teams…). Bạn quyết định người và nhóm nào được nói chuyện.</span></div><button class="btn sm" disabled title="Chưa hỗ trợ">+ Kết nối kênh</button></div><div class="card flat small muted" style="padding:10px 12px">Chưa kết nối kênh nào. Hiện agent chỉ làm việc trong nền tảng: ở bước được gắn và trong chat của hợp đồng, bảng kê.</div></section>';
  const owners = Object.keys(S.prof || {}); const ownOpen = D['ag-own-' + id];
  const chiTiet = '<section class="card" style="gap:4px"><b style="margin-bottom:6px">Chi tiết</b>'
    + dlRow('Loại', uses.length ? 'Dùng chung (agent của vai trò)' : 'Agent riêng, chưa gắn vai trò')
    + dlRow('Trạng thái', '<b>' + stt[0] + '</b>' + (a.status === 'paused' ? ' · bước được gắn dùng agent mặc định của mẫu' : ''))
    + dlRow('Sở hữu', '<b>' + esc((S.org && S.org.short) || 'Công ty') + '</b>')
    + dlRow('Người phụ trách', ownOpen && can ? '<span class="row" style="gap:6px"><select id="ag-own-sel-' + id + '" style="flex:1">' + owners.map((u) => '<option value="' + esc(u) + '"' + (u === a.owner ? ' selected' : '') + '>' + esc(pname(u)) + '</option>').join('') + '</select><button class="btn sm pri" data-a="ag-own" data-id="' + id + '">Lưu</button></span>' : esc(pname(a.owner)) + (can ? ' · <button type="button" class="lnk" data-a="ag-own-open" data-id="' + id + '">Đổi người phụ trách</button>' : ''))
    + dlRow('Cách gọi', esc(agHandle(a)) + ' trong chat của hợp đồng, bảng kê' + (uses.length ? '; bước được gắn tự gọi' : ''))
    + dlRow('Dùng trong', uses.length ? uses.map(esc).join('<br>') : '<span class="muted">Chưa gắn vào bước nào. Gắn ở Workflow › Người & vai trò.</span>')
    + dlRow('Tạo', esc(pname(a.createdBy || a.owner)) + ' · ' + dshow(a.createdAt)) + '</section>';
  const skBox = '<section class="card" style="gap:8px"><div class="row"><b style="flex:1">Skills · ' + sks.length + '</b>' + (can ? '<button type="button" class="btn sm" data-a="tg" data-k="ag-skadd-' + id + '">+ Cài thêm skill từ thư viện</button>' : '') + '</div>'
    + (can ? '' : '<span class="small muted">' + (S.pv ? 'Bạn đang xem như người khác / vai khác nên không cài được skill. Bấm "Về giao diện của bạn" để cài.' : 'Chỉ người phụ trách agent (' + esc(pname(a.owner)) + ') hoặc người thiết lập workflow cài, gỡ skill. Muốn thêm skill: nhắn họ, hoặc đề xuất trong chat với agent.') + '</span>')
    + (D['ag-skadd-' + id] && can ? '<div class="card flat" style="padding:8px;gap:4px">' + (S.skills.filter((k) => k.status !== 'archived' && k.status !== 'off' && !(a.skills || []).includes(k.id)).map((k) => '<div class="row" style="gap:8px"><span class="small" style="flex:1"><b>' + esc(k.name) + '</b> v' + (k.current || 0) + ' <span class="muted">' + esc(k.desc || '') + '</span></span><button class="btn sm" data-a="ag-skon" data-id="' + id + '" data-k="' + esc(k.id) + '">Cài</button></div>').join('') || '<span class="small muted">Đã cài hết skill đang dùng trong công ty.</span>') + '</div>' : '')
    + (sks.map((k) => { const o = D['ag-sko-' + id + '-' + k.id]; const note = (a.skillNotes || {})[k.id]; return '<div class="card flat" style="padding:8px 10px;gap:6px"><div class="row" style="gap:8px"><button type="button" class="btn sm ghost" data-a="tg" data-k="ag-sko-' + id + '-' + k.id + '" aria-expanded="' + !!o + '" aria-label="Mở ' + esc(k.name) + '" style="padding:0 6px">' + (o ? '▾' : '▸') + '</button><a href="#skill-' + esc(k.id) + '" class="small" style="font-weight:600;flex:1">' + esc(k.name) + '</a><span class="mono">v' + (k.current || 0) + '</span>' + tag(SK_KIND[k.kind] || 'Chung') + '</div>'
      + (o ? '<span class="small muted">' + esc(k.desc || '') + '</span><span class="row small" style="gap:12px"><a href="#skill-' + esc(k.id) + '-cai-' + id + '">Cấu hình bản cài</a><a href="#skill-' + esc(k.id) + '">Xem skill</a><span class="muted">' + (note ? 'Bản cài đã chỉnh' : 'Ghim bản hiện hành') + '</span>' + (can ? '<button type="button" class="lnk sp" data-a="ag-skoff" data-id="' + id + '" data-k="' + esc(k.id) + '" style="color:var(--color-action-warning-primary-active)">Gỡ</button>' : '') + '</span>' : '') + '</div>'; }).join('') || '<span class="small muted">Chưa cài skill. Agent chỉ dùng hướng dẫn chung của bước.</span>') + '</section>';
  const quyen = '<section class="card" style="gap:6px"><b>Quyền</b><span class="small"><b>Theo vai trò được gắn.</b> <span class="muted">Đọc hợp đồng, bảng kê và chat của workflow; đề xuất và ghi ý kiến. Thao tác chạm tiền hoặc khách (duyệt, gửi, sửa số) luôn chờ người bấm.</span></span>' + '<label class="row small" style="gap:8px;margin-top:6px"><input type="checkbox" data-a="ag-shared" data-id="' + id + '"' + (a.shared ? ' checked' : '') + ((a.owner === (S.me && S.me.id) || canAsset(a)) ? '' : ' disabled') + '><span><b>Agent chung</b> · <span class="muted">mọi người hỏi được trong Trợ lý của tôi và thêm vào Trò chuyện; chỉ đọc theo quyền của người hỏi, không duyệt hộ, không sửa skill.</span></span></label></section>';
  const prov = D['ag-prov-' + id] || 'anthropic'; const mdl = dv('ag-mdl-' + id, a.model || 'sonnet'); const P = AG_PROV.find((p) => p[0] === prov) || AG_PROV[0];
  const mm = MODELS.find((x) => x.id === mdl) || m; const caps = AG_CAPS[mm.id] || [];
  const moHinh = '<section class="card" style="gap:10px"><div class="col" style="gap:2px"><b>Mô hình</b><span class="small muted">Chọn nhà cung cấp và mô hình agent chạy. Áp dụng từ lượt chạy kế tiếp; lần chạy cũ giữ mô hình đã dùng.</span></div>'
    + '<div class="g2"><label class="f">Nhà cung cấp<select data-dk="ag-prov-' + id + '"' + (can ? '' : ' disabled') + '>' + AG_PROV.map(([v, l, ids]) => '<option value="' + v + '"' + (v === prov ? ' selected' : '') + (ids.every((x) => (MODELS.find((y) => y.id === x) || {}).na) ? ' disabled' : '') + '>' + l + (ids.every((x) => (MODELS.find((y) => y.id === x) || {}).na) ? ' · chưa hỗ trợ' : '') + '</option>').join('') + '</select></label>'
    + '<label class="f">Mô hình<select id="ag-mdl-' + id + '" data-dk="ag-mdl-' + id + '"' + (can ? '' : ' disabled') + '>' + P[2].map((x) => MODELS.find((y) => y.id === x)).filter(Boolean).map((x) => '<option value="' + x.id + '"' + (x.id === mdl ? ' selected' : '') + (x.na ? ' disabled' : '') + '>' + x.name + '</option>').join('') + '</select></label></div>'
    + '<div class="row" style="gap:6px">' + ['Dùng công cụ', 'Suy nghĩ mở rộng', 'Đọc ảnh/PDF'].map((c) => caps.includes(c) ? '<span class="chip-n">' + c + '</span>' : '<span class="chip-n" style="background:var(--color-surface-warning);color:var(--color-action-warning-primary-active)">Không ' + c.toLowerCase() + '</span>').join('') + '</div>'
    + '<span class="small muted">' + P[2].filter((x) => !(MODELS.find((y) => y.id === x) || {}).na).length + ' mô hình dùng được từ nhà cung cấp này · ' + esc(mm.note || '') + '</span>'
    + '<div class="row"><span class="small" style="flex:1">Dự phòng: <b>Claude Haiku</b> (khi lỗi hoặc chạm trần chi phí AI)</span>' + (can ? '<button class="btn" data-a="ag-model" data-id="' + id + '"' + (mdl === (a.model || 'sonnet') ? ' disabled' : '') + '>' + (mdl === (a.model || 'sonnet') ? 'Đã lưu' : 'Lưu mô hình') + '</button>' : '') + '</div></section>';
  const the = '<section class="card" style="gap:10px"><b>Tiêu đề và thẻ</b><div class="g2"><label class="f">Tên agent<input type="text" id="ag-name-' + id + '" value="' + esc(dv('ag-name-' + id, a.name)) + '"' + (can ? '' : ' disabled') + '></label><label class="f">Tiêu đề<input type="text" id="ag-title-' + id + '" placeholder="Ví dụ: Trợ lý rà soát bảng kê cho CAO" value="' + esc(dv('ag-title-' + id, a.title || '')) + '"' + (can ? '' : ' disabled') + '></label></div><label class="f">Thẻ (tối đa 8)<small>Cách nhau dấu phẩy</small><input type="text" id="ag-tags-' + id + '" placeholder="bảng kê, duyệt, kế toán" value="' + esc(dv('ag-tags-' + id, (a.tags || []).join(', '))) + '"' + (can ? '' : ' disabled') + '></label>' + (can ? '<div class="row"><button class="btn sp" data-a="ag-meta" data-id="' + id + '">Lưu</button></div>' : '') + '</section>';
  const win = D['ag-win-' + id] || '30'; const runs = agRuns(id, +win || 0);
  const decs = runs.flatMap((x) => (x.rv.findings || []).filter((f) => f.decision)); const ag2 = decs.filter((f) => f.decision.v === 'agree').length;
  const units = Math.round(runs.reduce((s2, x) => s2 + (((MODELS.find((y) => y.name === x.rv.model) || {}).cost) || 1), 0) * 10) / 10;
  const mucDung = '<section class="card" style="gap:10px"><div class="row" style="align-items:flex-start"><div class="col" style="gap:2px;flex:1"><b>Mức dùng</b><span class="small muted">Lượt chạy và đơn vị AI của riêng agent này. Tính vào trần chi phí AI của workflow.</span></div>' + segBtns('ag-win', win, [['1', '24h'], ['7', '7 ngày'], ['30', '30 ngày']], ' data-id="' + id + '"') + '</div>'
    + '<div style="display:grid;grid-template-columns:repeat(5,minmax(0,1fr));gap:8px">' + [['Lần chạy', runs.length, 'rà soát bảng kê'], ['Đơn vị AI', vnd(units), 'Opus 3 · Sonnet 1 · Haiku 0,3'], ['Phát hiện', runs.reduce((s2, x) => s2 + (x.rv.findings || []).length, 0), 'đề xuất cho người'], ['Người đồng ý', decs.length ? Math.round(ag2 / decs.length * 100) + '%' : '—', ag2 + ' / ' + decs.length + ' đã quyết'], ['Bảng kê', new Set(runs.map((x) => x.s.id)).size, 'đã rà']].map(([k, v, d2]) => '<span class="col" style="gap:0;padding:10px 12px;border-radius:12px;background:var(--color-surface-secondary)"><span class="small muted">' + k + '</span><b style="font-size:20px;line-height:28px">' + v + '</b><span class="small muted">' + d2 + '</span></span>').join('') + '</div></section>';
  const per = dv('ag-per-' + id, a.persona || ''); const pk = D['ag-pk-' + id] || (PERSONAS.find((p) => per.includes(p[2])) || [])[0];
  const dirty = per !== (a.persona || '');
  const soul = '<section class="card" style="gap:10px"><div class="row"><b style="flex:1">Persona · SOUL.md</b><span class="small muted">' + (dirty ? 'v' + ((a.personaV || 1) + 1) + ' · có thay đổi chưa lưu' : 'v' + (a.personaV || 1) + (a.personaAt ? ' · ' + dshow(a.personaAt) + ' · ' + esc(pname(a.personaBy)) : '')) + '</span></div>'
    + '<span class="small muted">Giọng, vai trò và nguyên tắc mềm của agent. Lưu thành phiên bản mới, áp dụng từ câu trả lời kế tiếp. Quy tắc cứng do máy kiểm nằm ở Workflow › Cài đặt.</span>'
    + (can ? '<div class="row" style="gap:6px"><span class="small muted">Persona nhanh</span>' + PERSONAS.map(([k, l, t]) => '<button type="button" class="btn sm' + (pk === k ? ' pri' : '') + '" data-a="ag-pk" data-id="' + id + '" data-v="' + k + '" title="' + esc(t) + '" aria-pressed="' + (pk === k) + '">' + l + '</button>').join('') + '</div>' : '')
    + '<textarea id="ag-per-' + id + '" style="min-height:180px;font-family:var(--font-family-mono,monospace);font-size:12px"' + (can ? '' : ' disabled') + ' placeholder="## Vai trò&#10;Bạn là agent rà soát bảng kê…&#10;## Giọng&#10;- …&#10;## Nguyên tắc&#10;- Bạn đề xuất, người quyết định.">' + esc(per) + '</textarea>'
    + (can ? '<div class="row"><a class="small" href="' + (S.wfs[0] ? '#wf-' + S.wfs[0].id + '-caidat' : '#workflows') + '">Quy tắc cứng (máy kiểm)</a><button class="btn sp" data-a="ag-soul" data-id="' + id + '"' + (dirty ? '' : ' disabled') + '>' + (dirty ? 'Lưu persona (tạo v' + ((a.personaV || 1) + 1) + ')' : 'Đã lưu') + '</button></div>' : '') + '</section>';
  const sugSk = sks.map((k) => ({ k, n: skillSuggestions(k.id).length })).sort((x, y) => y.n - x.n)[0];
  const hl = '<section class="card" style="gap:10px"><b>Độ chính xác và huấn luyện</b><div class="g3">'
    + '<span class="col" style="gap:2px;padding:12px;border-radius:12px;background:var(--color-surface-secondary)"><span class="small muted">Người đồng ý' + (uses[0] ? ' · ' + esc(uses[0].split(' · ').pop()) : '') + '</span><b style="font-size:24px;line-height:32px">' + (tot ? Math.round((st.agree || 0) / tot * 100) + '%' : '—') + '</b><span class="small muted">' + (st.agree || 0) + ' / ' + tot + ' quyết định</span></span>'
    + '<span class="col" style="gap:2px;padding:12px;border-radius:12px;background:var(--color-surface-secondary)"><span class="small muted">Ví dụ mới (người quyết khác agent)</span><b style="font-size:24px;line-height:32px">' + exNew + '</b><span class="small muted">có lý do, thêm được vào skill</span></span>'
    + '<span class="col" style="gap:2px;padding:12px;border-radius:12px;background:var(--color-surface-accent)"><span class="small muted">Đề xuất</span>' + (sugSk && sugSk.n ? '<b class="small">Thêm ' + sugSk.n + ' ví dụ vào skill ' + esc(sugSk.k.name) + '</b><a class="small" href="#skill-' + esc(sugSk.k.id) + '-soan">Mở trình soạn</a>' : '<b class="small">Chưa có</b><span class="small muted">Khi người quyết khác agent, gợi ý nâng skill hiện ở đây.</span>') + '</span></div>'
    + (dis.length ? '<details><summary class="small">Quyết định gần đây của người (' + dis.length + ')</summary><div class="list" style="margin-top:8px">' + dis.slice(-12).reverse().map(({ s, f }) => '<div class="small">' + tag(f.decision.v === 'agree' ? 'Đồng ý' : 'Không đồng ý', f.decision.v === 'agree' ? 'ok' : 'warn') + ' <b>' + esc(f.title) + '</b> · <a href="#st-' + s.id + '">' + esc(stLabel(s)) + '</a>' + (f.decision.note ? '<div class="muted">' + esc(pname(f.decision.by)) + ': ' + esc(f.decision.note) + '</div>' : '') + '</div>').join('') + '</div></details>' : '') + '</section>';
  /* gọn: chia tab, mỗi tab vừa một màn hình */
  const AT = [['tq', 'Tổng quan'], ['cauhinh', 'Cấu hình'], ['hieuqua', 'Hiệu quả']]; const atb = S.draft['agt-' + id] || 'tq';
  const anav = '<nav class="tabs">' + AT.map(([k, l]) => '<a href="#agent-' + id + '" data-a="agt" data-id="' + id + '" data-v="' + k + '" class="' + (atb === k ? 'on' : '') + '">' + l + '</a>').join('') + '</nav>';
  const abody = atb === 'cauhinh' ? skBox + moHinh + the + soul + kenh : atb === 'hieuqua' ? mucDung + hl : '<div class="g2" style="align-items:start">' + chiTiet + '<div class="col" style="gap:16px">' + skBox + quyen + '</div></div>';
  return '<div class="col" style="gap:16px;max-width:1080px">' + head + anav + abody + '</div>';
}
A['ag-pause'] = async (d) => { const a = S.agents.find((x) => x.id === d.id); const p = a.status === 'paused'; await save('agents/' + d.id, { status: p ? 'active' : 'paused' }, true); logEv('', p ? 'chạy lại agent' : 'tạm dừng agent', a.name); toast(p ? 'Agent chạy lại.' : 'Đã tạm dừng. Bước được gắn dùng agent mặc định của mẫu cho tới khi chạy lại.'); };
A['ag-own-open'] = (d) => { S.draft['ag-own-' + d.id] = 1; S.draft['ag-menu-' + d.id] = 0; render(); };
A['ag-own'] = async (d) => { const a = S.agents.find((x) => x.id === d.id); if (!canAgent(a)) return toast('Chỉ người phụ trách, người giữ vai trò liên quan hoặc người thiết lập đổi được'); const u = ($('#ag-own-sel-' + d.id) || {}).value; if (!u || u === a.owner) { S.draft['ag-own-' + d.id] = 0; return render(); } notify([u], { kind: 'phu_trach', href: '#agent-' + a.id, t: pname(S.me.id) + ' giao bạn phụ trách agent ' + a.name }); await save('agents/' + d.id, { owner: u }, true); S.draft['ag-own-' + d.id] = 0; logEv('', 'chuyển người phụ trách agent', a.name + ' → ' + pname(u)); toast('Đã chuyển người phụ trách sang ' + pname(u)); };
A['ag-clone'] = async (d) => { const a = S.agents.find((x) => x.id === d.id); const id = rid(); const c = JSON.parse(JSON.stringify(a)); delete c.id; Object.assign(c, { name: a.name + ' (bản sao)', owner: S.me.id, createdBy: S.me.id, createdAt: nowISO(), status: 'active', stats: { agree: 0, disagree: 0 } }); await save('agents/' + id, c); logEv('', 'nhân bản agent', a.name); location.hash = '#agent-' + id; };
A['ag-skon'] = async (d) => { const a = S.agents.find((x) => x.id === d.id); const sk = [...new Set((a.skills || []).concat([d.k]))]; await save('agents/' + d.id, { skills: sk }, true); const k = S.skills.find((x) => x.id === d.k); logEv('', 'cài skill lên agent', (k ? k.name : d.k) + ' → ' + a.name); toast('Đã cài. Áp dụng từ lượt chạy kế tiếp.'); };
A['ag-skoff'] = async (d) => { const a = S.agents.find((x) => x.id === d.id); const k = S.skills.find((x) => x.id === d.k); const n = await ask('Gỡ skill ' + (k ? k.name : '') + ' khỏi ' + a.name, 'Lý do (ghi vào nhật ký)', { btn: 'Gỡ' }); if (n == null) return; const notes = Object.assign({}, a.skillNotes || {}); delete notes[d.k]; await save('agents/' + d.id, { skills: (a.skills || []).filter((x) => x !== d.k), skillNotes: notes }, true); logEv('', 'gỡ skill khỏi agent', (k ? k.name : d.k) + ' ← ' + a.name + (n ? ' · ' + n : '')); };
A['ag-model'] = async (d) => { const a = S.agents.find((x) => x.id === d.id); const v = ($('#ag-mdl-' + d.id) || {}).value; if (!v) return; await save('agents/' + d.id, { model: v }, true); clearDrafts(['ag-mdl-' + d.id, 'ag-prov-' + d.id]); logEv('', 'đổi mô hình agent', a.name + ' → ' + (MODELS.find((m) => m.id === v) || {}).name); toast('Đã đổi mô hình. Áp dụng từ lượt chạy kế tiếp.'); };
A['ag-meta'] = async (d) => { const a = S.agents.find((x) => x.id === d.id); const name = ($('#ag-name-' + d.id).value || '').trim(); if (!name) return toast('Đặt tên cho agent'); const tags = String($('#ag-tags-' + d.id).value || '').split(/[,;]/).map((x) => x.trim()).filter(Boolean).slice(0, 8); await save('agents/' + d.id, { name, title: ($('#ag-title-' + d.id).value || '').trim(), tags }, true); clearDrafts(['ag-name-' + d.id, 'ag-title-' + d.id, 'ag-tags-' + d.id]); if (name !== a.name) logEv('', 'đổi tên agent', a.name + ' → ' + name); toast('Đã lưu'); };
A['ag-pk'] = (d) => { const a = S.agents.find((x) => x.id === d.id); const P = PERSONAS.find((p) => p[0] === d.v); if (!P) return; const el = $('#ag-per-' + d.id); let t = el ? el.value : (a.persona || ''); const line = '- ' + P[2]; const known = PERSONAS.map((p) => '- ' + p[2]); const ls = t.split('\n'); const i = ls.findIndex((l) => known.includes(l.trim())); if (i >= 0) ls[i] = line; else if (/^##\s*Giọng/m.test(t)) { const j = ls.findIndex((l) => /^##\s*Giọng/.test(l)); ls.splice(j + 1, 0, line); } else ls.push((t.trim() ? '\n' : '') + '## Giọng', line); S.draft['ag-per-' + d.id] = ls.join('\n'); S.draft['ag-pk-' + d.id] = d.v; render(); };
A['ag-soul'] = async (d) => { const a = S.agents.find((x) => x.id === d.id); const t = ($('#ag-per-' + d.id) || {}).value; if (t == null) return; if (t.trim() === (a.persona || '').trim()) return toast('Persona chưa đổi'); const v = (a.personaV || 1) + 1; await save('agents/' + d.id, { persona: t.trim(), personaV: v, personaAt: nowISO(), personaBy: S.me.id }, true); clearDrafts(['ag-per-' + d.id, 'ag-pk-' + d.id]); logEv('', 'lưu persona agent v' + v, a.name); toast('Đã lưu persona v' + v + '. Lần chạy cũ giữ bản cũ.'); };
A['ag-win'] = (d) => { S.draft['ag-win-' + d.id] = d.v; render(); };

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
/* ===== skill bảng kê theo khách: hồ sơ quy tắc (K1) và mẫu bảng kê (K2), đọc từ tài liệu tham chiếu của skill ===== */
const RL = { 'Đã xác nhận': ['ok', 'Đã xác nhận', 'agent làm theo'], 'Quan sát từ mẫu': ['info', 'Quan sát từ mẫu', 'dùng, nhưng ghi vào ghi chú cho người duyệt'], 'Chưa rõ': ['warn', 'Chưa rõ', 'agent không tự quyết, hỏi người'], 'Đề xuất': ['ai', 'Đề xuất', 'cách làm chờ duyệt'] };
const STAGES6 = [['1', 'Kỳ và nguồn dữ liệu', 'Agent'], ['2', 'Lọc raw và mốc ngày', 'Agent'], ['3', 'Quy tắc dòng', 'Agent'], ['4', 'Phí dịch vụ và chiết khấu', 'Agent'], ['5', 'Mẫu bảng kê', 'Agent'], ['6', 'Duyệt, gửi và hoá đơn', 'Người']];
const mdi = (t) => esc(t).replace(/`([^`]+)`/g, '<code>$1</code>').replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>');
function mdRules(txt) {
  const o = { title: '', meta: [], secs: [], ask: [], src: '' }; let cur = null; let mode = 'meta';
  String(txt || '').split(/\r?\n/).forEach((ln) => {
    const h1 = /^#\s+(.*)/.exec(ln); const h2 = /^##\s+(.*)/.exec(ln);
    if (h1 && !o.title) { o.title = h1[1].trim(); return; }
    if (h2) { const t = h2[1].trim(); if (/^Cần xác nhận/i.test(t)) { mode = 'ask'; return; } if (/^Nguồn/i.test(t)) { mode = 'src'; return; } const m = /^(\d+)\.\s*(.*)/.exec(t); cur = { n: m ? m[1] : '', title: m ? m[2] : t, items: [] }; o.secs.push(cur); mode = 'sec'; return; }
    const b = /^\s*[-*]\s+(.*)/.exec(ln); const nb = /^\s*\d+\.\s+(.*)/.exec(ln);
    if (mode === 'meta' && b) o.meta.push(b[1]);
    else if (mode === 'sec' && (b || nb)) { const t = (b || nb)[1]; const l = /^\[([^\]]+)\]\s*(.*)/.exec(t); cur.items.push({ lab: l ? l[1] : '', t: l ? l[2] : t }); }
    else if (mode === 'ask' && (b || nb)) o.ask.push((b || nb)[1]);
    else if (mode === 'src' && ln.trim()) o.src += (o.src ? ' ' : '') + ln.trim();
  });
  return o;
}
const isBkSkill = (k) => refsOf(k, curV(k)).some((r) => /^khach-hang\//.test(r.path || ''));
function skTabs(k, sub) {
  const T = [['', 'Tổng quan']].concat(canSkill(k) ? [['soan', 'Soạn và chạy thử']] : []).concat(isBkSkill(k) ? [['hoso', 'Hồ sơ quy tắc theo khách'], ['mau', 'Mẫu bảng kê']] : []);
  if (sub === 'cai') return '';
  return '<nav class="tabs line" aria-label="Phần của skill">' + T.map(([s2, l]) => '<a href="#skill-' + k.id + (s2 ? '-' + s2 : '') + '" class="' + ((sub || '') === s2 ? 'on' : '') + '"' + ((sub || '') === s2 ? ' aria-current="page"' : '') + '>' + l + '</a>').join('') + '</nav>';
}
function vSkHoSo(k) {
  const D = S.draft; const refs = refsOf(k, curV(k));
  const gen = refs.find((r) => r.path === 'quy-tac-chung.md');
  const custs = refs.filter((r) => /^khach-hang\//.test(r.path) && r.kind !== 'xlsx').map((r) => Object.assign({ r, md: mdRules(r.content) })).sort((a, b) => (a.r.path.includes('_mac-dinh') ? 1 : 0) - (b.r.path.includes('_mac-dinh') ? 1 : 0) || a.md.title.localeCompare(b.md.title));
  const selP = D['k1-sel'] || '__chung'; const selC = selP === '__chung' ? { r: gen || { path: '' }, md: mdRules(gen && gen.content) } : custs.find((c) => c.r.path === selP) || custs[0];
  const stF = D['k1-st'] || ''; const lbF = D['k1-lb'] || ''; const q = C.norm(D['k1-q'] || '');
  const unk = (md) => md.secs.reduce((a, s) => a + s.items.filter((i) => i.lab === 'Chưa rõ').length, 0) + md.ask.length;
  const filtCust = custs.filter((c) => !q || C.norm(c.md.title + ' ' + c.md.meta.join(' ')).includes(q));
  const md = selC ? selC.md : { secs: [], meta: [], ask: [] };
  const all = md.secs.flatMap((s) => s.items);
  const labs = Object.keys(RL).map((l) => [l, all.filter((i) => i.lab === l).length]);
  const secs = md.secs.filter((s) => !stF || s.n === stF).map((s) => Object.assign({}, s, { items: s.items.filter((i) => !lbF || i.lab === lbF) })).filter((s) => s.items.length);
  const genSecs = mdRules(gen && gen.content).secs;
  const stageCards = '<div style="display:grid;grid-template-columns:repeat(6,minmax(0,1fr));gap:8px">' + STAGES6.map(([n, t0, w]) => { const sc = md.secs.find((s) => s.n === n); const gs = genSecs.find((s) => s.n === n); const t = (gs && gs.title) ? gs.title.split(/[,(·]/)[0].trim() : t0; const cnt = sc ? sc.items.length : 0; const on = stF === n; return '<button type="button" class="kpi' + (on ? ' on' : '') + '" data-a="k1-st" data-v="' + (on ? '' : n) + '" aria-pressed="' + on + '" style="padding:10px 12px"><span class="row small" style="gap:6px"><b style="font-size:13px;line-height:18px">' + n + '</b><span class="' + (w === 'Người' ? 'chip-p' : 'chip-a') + '">' + w + '</span></span><span class="small" style="font-weight:600;line-height:18px">' + t + '</span><span class="small muted">' + cnt + ' quy tắc</span></button>'; }).join('') + '</div>';
  const custList = '<section class="card" style="padding:12px;gap:6px"><input type="search" id="k1-q" data-lq="k1" placeholder="Tìm khách" aria-label="Tìm khách" value="' + esc(D['k1-q'] || '') + '">'
    + '<button type="button" class="czrow' + (selP === '__chung' ? ' on' : '') + '" data-a="k1-sel" data-v="__chung"><span class="col" style="gap:0;flex:1;text-align:left"><b class="small">Quy tắc chung</b><span class="small muted">mọi khách, trừ khi hồ sơ khách nói khác</span></span></button><div class="sep" style="margin:4px 0"></div>'
    + filtCust.map((c) => { const u = unk(c.md); const filt = (c.md.meta.find((x) => /^Tên lọc/i.test(x)) || '').replace(/^Tên lọc[^:]*:\s*/i, ''); return '<button type="button" class="czrow' + (selC && selC.r.path === c.r.path ? ' on' : '') + '" data-a="k1-sel" data-v="' + esc(c.r.path) + '"><span class="col" style="gap:0;flex:1;text-align:left;min-width:0"><b class="small">' + esc(c.md.title || c.r.path) + '</b><span class="small muted" style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap">' + mdi(filt.slice(0, 60) || (c.r.path.includes('_mac-dinh') ? 'khách chưa có hồ sơ riêng' : '')) + '</span></span>' + (u ? tag(u + ' chưa rõ', 'warn') : tag('Sẵn sàng', 'ok')) + '</button>'; }).join('')
    + (filtCust.length ? '' : '<span class="small muted" style="padding:8px">Không có khách khớp.</span>')
    + '<span class="small muted" style="padding:8px 4px 0">Khách mới chưa có hồ sơ dùng Hồ sơ mặc định cho tới khi người phụ trách tạo hồ sơ riêng.</span></section>';
  const prof = selC ? '<section class="card" style="gap:14px"><div class="col" style="gap:4px"><b style="font-size:18px;line-height:24px">' + esc(md.title || 'Hồ sơ') + '</b>' + md.meta.map((m) => '<span class="small muted">' + mdi(m) + '</span>').join('') + '</div>'
    + (secs.length ? secs.map((s) => '<div class="col" style="gap:6px"><span class="eyebrow">' + (s.n ? 'Chặng ' + s.n + ' · ' : '') + esc(s.title) + '</span>' + s.items.map((i) => { const L = RL[i.lab]; return '<div class="row" style="gap:10px;align-items:flex-start;padding:8px 10px;border-radius:10px;' + (i.lab === 'Chưa rõ' ? 'background:var(--color-surface-warning)' : i.lab === 'Đề xuất' ? 'background:var(--color-surface-accent)' : 'background:var(--color-surface-secondary)') + '"><span style="flex:none;min-width:118px">' + (L ? tag(L[1], L[0]) : tag('Ghi chú')) + '</span><span class="small" style="flex:1">' + mdi(i.t) + '</span></div>'; }).join('') + '</div>').join('') : '<span class="small muted">Không có quy tắc khớp bộ lọc.</span>')
    + (md.ask.length && !lbF && !stF ? '<div class="col" style="gap:6px;padding:12px;border-radius:12px;border:1px solid var(--color-action-warning-primary)"><b class="small">Cần xác nhận · agent không tự quyết, đưa lựa chọn cho người</b><ol class="small" style="margin:0;padding-left:18px">' + md.ask.map((a) => '<li>' + mdi(a) + '</li>').join('') + '</ol></div>' : '')
    + (md.src ? '<span class="small muted">Nguồn: ' + mdi(md.src) + '</span>' : '')
    + (canSkill(k) ? '<span class="small muted">Sửa hồ sơ ở tab Tổng quan và soạn › Tài liệu tham chiếu (tệp ' + esc(selC.r.path) + '), rồi lưu thành phiên bản mới.</span>' : '') + '</section>' : '<div class="empty">Skill chưa có hồ sơ khách.</div>';
  return '<div class="alert small">Agent đọc quy tắc chung trước, rồi đọc hồ sơ của khách đang làm. Hồ sơ chỉ ghi phần khác với quy tắc chung; khi hai bên khác nhau, hồ sơ khách thắng. Mục chưa rõ thì agent hỏi, không tự quyết.</div>'
    + '<div class="row"><span class="eyebrow" style="flex:1">Agent làm theo 6 chặng · bấm một chặng để chỉ xem quy tắc của chặng đó</span><span class="small muted">Agent chặng 1–5 · Người chặng 6</span></div>' + stageCards
    + '<div class="row" style="gap:8px;flex-wrap:wrap"><div class="pill-btns"><button data-a="k1-lb" data-v="" class="' + (!lbF ? 'on' : '') + '">Tất cả <span style="opacity:.7">' + all.length + '</span></button>' + labs.map(([l, n]) => '<button data-a="k1-lb" data-v="' + l + '" class="' + (lbF === l ? 'on' : '') + '" title="' + esc(RL[l][2]) + '">' + l + ' <span style="opacity:.7">' + n + '</span></button>').join('') + '</div><span class="small muted sp">' + labs.map(([l]) => RL[l][1] + ': ' + RL[l][2]).join(' · ') + '</span></div>'
    + '<div style="display:grid;grid-template-columns:280px minmax(0,1fr);gap:16px;align-items:start">' + custList + prof + '</div>';
}
/* kế hoạch đổ (khối ```json trong mẫu bảng kê) viết lại thành chữ cho người đọc; bản JSON gốc để trong mục thu gọn */
const phTxt = (t) => String(t == null ? '' : t).replace(/\{(fromS|from)\}/g, '‹từ ngày›').replace(/\{(toS|to)\}/g, '‹đến ngày›').replace(/\{buyer\}/g, '‹tên khách›').replace(/\{buyerMst\}/g, '‹MST khách›').replace(/\{buyerAddr\}/g, '‹địa chỉ khách›').replace(/\{contractNo\}/g, '‹số hợp đồng›').replace(/\{yy\}/g, '‹2 số cuối năm›').replace(/\{group\}/g, '‹tên nhóm›').replace(/\{r\}/g, '‹dòng›');
const SRCV = { hotel: 'Khách sạn', flight: 'Vé máy bay', summary: 'Bảng tổng hợp', invoices: 'Hoá đơn MISA', groups: 'Đối chiếu theo nhóm' };
function planColTxt(c) {
  if (!c || typeof c !== 'object') return '';
  if (c.seq) return 'Số thứ tự' + (c.by ? ' theo ' + c.by : '');
  if (Array.isArray(c.join)) return 'Ghép ' + c.join.map((x) => '"' + x + '"').join(' + ') + (c.sep ? ' (nối bằng "' + c.sep + '")' : '');
  if (c.column) return 'Dữ liệu: ' + c.column + (c.type === 'date' ? ' (ngày)' : c.type === 'number' ? ' (số)' : c.type === 'text' ? ' (chữ)' : '') + (c.default != null ? ', trống thì ' + c.default : '') + (Array.isArray(c.orDiv) ? '; thiếu thì ' + c.orDiv.join(' / ') : '') + (c.map ? '; đổi giá trị theo bảng' : '');
  if (c.value != null) return 'Ghi cố định: "' + c.value + '"';
  if (Array.isArray(c.formulas)) return 'Công thức của mẫu; đổi theo ' + [...new Set(c.formulas.map((q) => q.column))].join(', ') + ' (' + c.formulas.map((q) => q.match.replace(/^\^/, '') + ' → ' + q.formula).join('; ') + ')';
  if (c.blank) return 'Để trống';
  if (c.ref) return 'Lấy từ sheet ' + c.ref.sheet + ' cột ' + c.ref.column;
  if (c.key) return ({ group: 'Tên nhóm', service: 'Tên dịch vụ', scope: 'Nội địa / Quốc tế', sheet: 'Tên sheet' })[c.key] || c.key;
  if (c.sumOf) return 'Cộng ' + Object.entries(c.sumOf).map(([k, v]) => (SRCV[k] || k) + ': ' + v).join(', ');
  if (c.copy) return 'Giữ công thức của mẫu';
  return '';
}
function planHtml(j) {
  const li = (t) => '<div class="small" style="padding-left:12px;text-indent:-12px">· ' + t + '</div>';
  const cond = (w) => (w || []).map((c) => c.column + ' ' + ({ eq: 'là', ne: 'khác', in: 'thuộc', notIn: 'không thuộc', contains: 'chứa', notContains: 'không chứa', empty: 'trống', notEmpty: 'có giá trị' }[c.op] || c.op) + (c.value != null ? ' "' + (Array.isArray(c.value) ? c.value.join('", "') : c.value) + '"' : '')).join(' và ');
  const opt = [];
  if (j.netAdjust) opt.push('Vé hoàn, huỷ, đổi gộp ròng vào vé gốc');
  if (j.dropZero) opt.push('Bỏ dòng 0 đồng (giữ dòng khách phụ cùng phòng)');
  if (j.dropNetZero) opt.push('Bỏ cặp dòng bù trừ bằng 0');
  if (j.mergePersonal) opt.push('Phần khách tự trả gộp vào dòng gốc');
  if (j.joinGuests) opt.push('Khách cùng phòng ghi chung một dòng');
  if (j.related) opt.push('Đưa dòng liên quan ngoài kỳ vào (cùng mã, cùng chuyến) và cảnh báo');
  if (j.removeSheets) opt.push('Bỏ sheet: ' + j.removeSheets.join(', '));
  if (j.handoff) opt.push(esc(j.handoff.who) + ' điền cột ' + (j.handoff.fill || []).join(', ') + ' sau khi có bảng kê');
  let h = '<div class="col" style="gap:8px;padding:12px;border-radius:12px;background:var(--color-surface-secondary)"><b class="small">Máy đổ dữ liệu vào file mẫu như sau' + (j.file ? ' · ' + esc(j.file) : '') + '</b>' + opt.map((o) => li(esc(o))).join('');
  (j.sheets || []).forEach((sh) => {
    const bl = sh.blocks || [sh];
    h += '<div class="col" style="gap:4px;margin-top:6px"><span class="eyebrow">Sheet ' + esc(sh.sheet || sh.name || '') + (sh.perGroup ? ' · nhân thành một sheet mỗi ' + esc(Object.values(sh.perGroup)[0]) : '') + '</span>'
      + Object.entries(sh.cells || {}).map(([a, t]) => li('Ô ' + esc(a) + ': ' + esc(phTxt(t)))).join('')
      + Object.entries(sh.cellsByGroup || {}).map(([g, cs]) => li('Riêng nhóm ' + esc(g) + ': ' + Object.entries(cs).map(([a, t]) => esc(a) + ' = ' + esc(phTxt(t))).join('; '))).join('');
    bl.forEach((b) => {
      h += li('<b>' + esc(SRCV[b.source] || b.source || '') + '</b>' + (b.dataStartRow ? ' từ dòng ' + b.dataStartRow : '') + (b.where ? ', chỉ lấy dòng ' + esc(cond(b.where)) : '') + (b.sortBy ? ', xếp theo ' + b.sortBy.map((x) => esc(x.column) + (x.desc ? ' (mới trước)' : '')).join(', ') : '') + (b.mergeBy ? ', khách cùng phòng gộp ô ' + (b.mergeBy.columns || []).join(', ') : '') + (b.dropIfEmpty ? ', khối trống thì bỏ' : ''));
      const cols = Object.entries(b.columns || {}).sort((x, y) => (x[0].length - y[0].length) || x[0].localeCompare(y[0]));
      if (cols.length) h += '<div class="tw"><table><thead><tr><th style="width:56px">Cột</th><th>Lấy gì</th></tr></thead><tbody>' + cols.map(([L, c]) => '<tr><td class="small mono">' + esc(L) + '</td><td class="small">' + esc(phTxt(planColTxt(c))) + '</td></tr>').join('') + '</tbody></table></div><span class="small muted">Cột không liệt kê: giữ công thức của dòng mẫu, hoặc để trống.</span>';
    });
    h += '</div>';
  });
  return h + '<details class="small"><summary class="muted">Bản kỹ thuật cho máy (JSON)</summary><pre style="white-space:pre-wrap;font-size:11px;max-height:260px;overflow:auto">' + esc(JSON.stringify(j, null, 2)) + '</pre></details></div>';
}
function mdBlocks(txt) {
  const out = []; let tb = null; let para = []; let code = null;
  const flushP = () => { if (para.length) { out.push('<p class="small" style="margin:0">' + para.map(mdi).join(' ') + '</p>'); para = []; } };
  const flushT = () => { if (!tb) return; const [h, ...rows] = tb.filter((r) => !/^\s*\|?\s*:?-{2,}/.test(r)); const cells = (r) => r.replace(/^\s*\||\|\s*$/g, '').split('|').map((x) => x.trim()); const hc = cells(h); const srcI = hc.findIndex((x) => /^Nguồn$/i.test(x));
    out.push('<div class="tw"><table><thead><tr>' + hc.map((c) => '<th>' + mdi(c) + '</th>').join('') + '</tr></thead><tbody>' + rows.map((r) => '<tr>' + cells(r).map((c, i) => '<td class="small"' + (i === 0 ? ' style="font-weight:600;white-space:nowrap"' : '') + '>' + (i === srcI ? srcChip(c) : mdi(c)) + '</td>').join('') + '</tr>').join('') + '</tbody></table></div>'); tb = null; };
  String(txt || '').split(/\r?\n/).forEach((ln) => {
    if (code) { if (/^\s*```/.test(ln)) { const raw = code.join('\n'); let j = null; try { j = JSON.parse(raw); } catch (e) { j = null; } out.push(j && typeof j === 'object' ? planHtml(j) : '<pre class="small" style="white-space:pre-wrap">' + esc(raw) + '</pre>'); code = null; } else code.push(ln); return; }
    if (/^\s*```/.test(ln)) { flushP(); flushT(); code = []; return; }
    if (/^\s*\|/.test(ln)) { flushP(); (tb = tb || []).push(ln); return; } flushT();
    const h = /^(#{1,3})\s+(.*)/.exec(ln); if (h) { flushP(); out.push(h[1].length === 1 ? '' : '<span class="eyebrow" style="margin-top:6px">' + mdi(h[2]) + '</span>'); return; }
    const b = /^\s*[-*]\s+(.*)/.exec(ln); if (b) { flushP(); out.push('<div class="small" style="padding-left:12px;text-indent:-12px">· ' + mdi(b[1]) + '</div>'); return; }
    if (!ln.trim()) { flushP(); return; } para.push(ln.trim());
  }); flushP(); flushT();
  return out.join('');
}
const SRC_T = { raw: ['chip-p', 'raw'], ct: ['chip-a', 'công thức'], 'khác': ['chip-n', 'khác'], 'trống': ['chip-n', 'trống'] };
const srcChip = (c) => { const k = C.norm(c).split(/\s|\+/)[0]; const m = SRC_T[k] || SRC_T[c.toLowerCase().split(/\s|\+/)[0]]; return m ? '<span class="' + m[0] + '">' + esc(c) + '</span>' : mdi(c); };
function vSkMau(k) {
  const D = S.draft; const refs = refsOf(k, curV(k));
  const maps = refs.filter((r) => /^mau-bang-ke\//.test(r.path) && r.kind !== 'xlsx');
  const xl = refs.filter((r) => /^mau-bang-ke\//.test(r.path) && r.kind === 'xlsx');
  const list = maps.filter((r) => !/_mau-moi/.test(r.path)); const nw = maps.find((r) => /_mau-moi/.test(r.path));
  const sel = maps.find((r) => r.path === D['k2-sel']) || list[0];
  const tt = (r) => (/^#\s+(.*)/m.exec(r.content || '') || [])[1] || r.title || r.path;
  const xOf = (r) => xl.find((x) => x.path.replace(/\.xlsx$/, '') === r.path.replace(/\.md$/, ''));
  const flow = [['Raw kỳ', 'Vé, phòng của khách, lọc theo tên công ty và mốc ngày'], ['Quy tắc', 'Quy tắc chung + hồ sơ khách (tab Hồ sơ quy tắc)'], ['Mẫu của khách', 'Giữ tiêu đề, thứ tự cột, dòng tổng, công thức; chỉ điền dữ liệu kỳ']];
  return '<div class="alert small">Mỗi khách một mẫu. Agent giữ nguyên tiêu đề, thứ tự cột, dòng tổng và công thức của mẫu; chỉ điền dữ liệu của kỳ. Khách khác dùng mẫu tháng trước; lần đầu tải mẫu lên, agent lập bảng map để duyệt.</div>'
    + '<div style="display:grid;grid-template-columns:260px minmax(0,1fr);gap:16px;align-items:start"><section class="card" style="padding:12px;gap:6px"><span class="eyebrow" style="padding:4px">Mẫu theo khách</span>'
    + list.map((r) => '<button type="button" class="czrow' + (sel && sel.path === r.path ? ' on' : '') + '" data-a="k2-sel" data-v="' + esc(r.path) + '"><span class="col" style="gap:0;flex:1;text-align:left"><b class="small">' + esc(tt(r).replace(/^Mẫu bảng kê\s*/i, '')) + '</b><span class="small muted">' + (xOf(r) ? 'Có file Excel gốc' : 'Bảng map cột') + '</span></span></button>').join('')
    + (nw ? '<div class="sep" style="margin:4px 0"></div><button type="button" class="czrow' + (sel && sel.path === nw.path ? ' on' : '') + '" data-a="k2-sel" data-v="' + esc(nw.path) + '"><span class="col" style="gap:0;flex:1;text-align:left"><b class="small">Khách gửi mẫu mới</b><span class="small muted">hoặc khách chưa có bảng map</span></span></button>' : '') + '</section>'
    + (sel ? '<section class="card" style="gap:12px"><div class="row" style="align-items:flex-start"><b style="font-size:18px;line-height:24px;flex:1">' + esc(tt(sel)) + '</b>' + (xOf(sel) ? '<button class="btn sm" data-a="sk-xdl" data-id="' + k.id + '" data-p="' + esc(xOf(sel).path) + '">' + ic('file', 's') + 'Tải file mẫu Excel</button>' : '') + '</div>'
      + '<div class="col" style="gap:6px"><span class="eyebrow">Dữ liệu chảy vào mẫu thế nào</span><div style="display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px">' + flow.map(([t, d], i) => '<div class="card flat" style="padding:10px 12px;gap:2px"><b class="small">' + (i + 1) + '. ' + t + '</b><span class="small muted">' + d + '</span></div>').join('') + '</div></div>'
      + '<div class="row small muted" style="gap:8px;flex-wrap:wrap">Nguồn cột: ' + Object.values(SRC_T).map(([c, l]) => '<span class="' + c + '">' + l + '</span>').join(' ') + '</div>'
      + mdBlocks(sel.content) + '</section>' : '<div class="empty">Skill chưa có mẫu bảng kê.</div>') + '</div>';
}
A['k1-sel'] = (d) => { S.draft['k1-sel'] = d.v; render(); };
A['k1-st'] = (d) => { S.draft['k1-st'] = d.v; render(); };
A['k1-lb'] = (d) => { S.draft['k1-lb'] = d.v; render(); };
A['k2-sel'] = (d) => { S.draft['k2-sel'] = d.v; render(); };
/* ===== trang skill (S2) và cài skill lên agent (S3) ===== */
const skIni = (n) => String(n || 'SK').split(/\s+/).filter(Boolean).slice(0, 2).map((x) => x[0]).join('').toUpperCase();
const skInst = (id) => S.agents.filter((a) => (a.skills || []).includes(id));
const SK_ST = (k) => k.status === 'archived' ? ['Đã lưu trữ', ''] : k.status === 'off' ? ['Ngừng dùng', 'warn'] : (k.current ? ['Dùng trong công ty', 'ok'] : ['Nháp', 'info']);
function skHead(k, sub) {
  const cur = curV(k); const can = canSkill(k); const D = S.draft; const menu = D['sk-menu-' + k.id]; const st = SK_ST(k);
  const src = k.pack ? 'Nhập từ ' + esc(k.pack.name || 'bộ skill') : 'Tạo trong ' + esc((S.org && S.org.short) || 'công ty');
  return '<a class="small" href="#skills">‹ Skills</a><section class="card" style="gap:10px"><div class="row" style="gap:14px;align-items:flex-start"><span class="ic40" style="width:56px;height:56px;font-size:18px;border-radius:16px">' + esc(skIni(k.name)) + '</span>'
    + '<div class="col" style="gap:4px;flex:1;min-width:0"><span class="row" style="gap:8px"><h1 style="margin:0">' + esc(k.name) + '</h1>' + tag(st[0], st[1]) + tag(SK_KIND[k.kind] || 'Chung') + '</span>'
    + '<span class="small muted">v' + (cur.v || 0) + ' · Sở hữu: <b style="color:var(--color-text-default)">' + esc((S.org && S.org.short) || 'Công ty') + '</b> · Phụ trách: ' + esc(pname(k.owner)) + (can ? ' <button type="button" class="lnk" data-a="sk-own-open" data-id="' + k.id + '">Đổi</button>' : '') + ' · ' + src + '</span>'
    + (k.desc ? '<p class="small" style="margin:4px 0 0;max-width:760px">' + esc(k.desc) + '</p>' : '') + '</div>'
    + '<div class="row" style="gap:8px;position:relative">' + (can ? '<a class="btn" href="#skill-' + k.id + '-soan">Chỉnh sửa</a>' : '') + (canAsset(null) && k.status !== 'archived' ? '<a class="btn pri" href="#skill-' + k.id + '-cai">Cài lên agent</a>' : '')
    + (can ? '<button class="btn ghost" data-a="tg" data-k="sk-menu-' + k.id + '" aria-expanded="' + !!menu + '" aria-label="Thao tác khác">⋯</button>' + (menu ? '<div class="card" style="position:absolute;right:0;top:44px;z-index:20;width:300px;padding:6px;gap:0;box-shadow:var(--elevation-lg)">' + [['sk-own-open', 'Chuyển người phụ trách', 'Dùng khi người phụ trách đổi vai trò hoặc nghỉ việc.'], ['sk-off', k.status === 'off' ? 'Dùng lại trong công ty' : 'Ngừng dùng trong công ty', 'Bản cài hiện có vẫn chạy cho tới khi gỡ. Không cài mới được.'], ['sk-arch', k.status === 'archived' ? 'Dùng lại' : 'Lưu trữ', 'Không có Xoá: skill đã chạy được giữ để truy vết.']].map(([act, t, d]) => '<button type="button" class="czrow" data-a="' + act + '" data-id="' + k.id + '"><span class="col" style="gap:0;text-align:left"><b class="small">' + t + '</b><span class="small muted">' + d + '</span></span></button>').join('') + '</div>' : '') : '')
    + '</div></div>' + (D['sk-own-' + k.id] && can ? '<div class="row" style="gap:8px"><span class="small">Người phụ trách mới</span><select id="sk-own-sel-' + k.id + '">' + Object.keys(S.prof || {}).map((u) => '<option value="' + esc(u) + '"' + (u === k.owner ? ' selected' : '') + '>' + esc(pname(u)) + '</option>').join('') + '</select><button class="btn sm pri" data-a="sk-own" data-id="' + k.id + '">Lưu</button></div>' : '') + '</section>'
    + skTabs(k, sub);
}
const skSteps = (txt) => { const ls = String(txt || '').split(/\n+/).map((l) => l.trim()).filter(Boolean); const num = ls.filter((l) => /^(\d+[.)]|[-*•])\s+/.test(l)); return (num.length >= 2 ? num : ls).map((l) => l.replace(/^(\d+[.)]|[-*•])\s+/, '')); };
function vSkOverview(k) {
  const id = k.id; const D = S.draft; const cur = curV(k); const can = canSkill(k); const inst = skInst(id);
  const steps = skSteps(cur.instructions); const more = D['sk-more-' + id];
  const refs = refsOf(k, cur); const sug = skillSuggestions(id);
  const md = '<section class="card" style="gap:10px"><div class="row"><b style="flex:1">SKILL.md · hướng dẫn agent làm theo</b><span class="small muted">' + (cur.at ? 'sửa lần cuối ' + dshow(cur.at) + ' bởi ' + esc(pname(cur.by)) : '') + '</span></div>'
    + (steps.length ? '<ol class="small" style="margin:0;padding-left:20px;display:flex;flex-direction:column;gap:6px">' + (more ? steps : steps.slice(0, 4)).map((x) => '<li>' + mdi(x) + '</li>').join('') + '</ol>' + (steps.length > 4 ? '<button type="button" class="lnk" data-a="tg" data-k="sk-more-' + id + '">' + (more ? 'Thu gọn' : 'Xem thêm ' + (steps.length - 4) + ' bước') + '</button>' : '') : '<span class="small muted">Chưa có hướng dẫn. ' + (can ? '<a href="#skill-' + id + '-soan">Mở trình soạn</a>' : '') + '</span>')
    + ((cur.examples || []).length ? '<span class="small muted">' + cur.examples.length + ' ví dụ đã duyệt kèm theo.</span>' : '') + '</section>';
  const ins = '<section class="card" style="gap:8px"><div class="row"><b style="flex:1">Các bản cài trong ' + esc((S.org && S.org.short) || 'công ty') + '</b>' + (canAsset(null) && k.status !== 'archived' && k.status !== 'off' ? '<a class="lnk" href="#skill-' + id + '-cai">+ Cài đặt mới</a>' : '') + '</div>'
    + (inst.map((a) => { const uses = agentUses(a.id); const note = (a.skillNotes || {})[id]; const off = a.status !== 'active'; return '<div style="display:grid;grid-template-columns:minmax(0,1.4fr) minmax(0,1.2fr) auto;gap:12px;align-items:center;padding:10px 0;border-top:1px solid var(--color-border-secondary)' + (off ? ';opacity:.6' : '') + '"><span class="col" style="gap:2px;min-width:0"><a href="#agent-' + esc(a.id) + '" class="small" style="font-weight:600">' + esc(agHandle(a)) + '</a><span class="small muted">' + esc(uses.join(' · ') || 'chưa gắn vào bước nào') + '</span></span><span class="col" style="gap:4px;min-width:0"><span class="small muted" style="overflow:hidden;text-overflow:ellipsis">' + (note ? esc(note.slice(0, 90)) : 'Ghim bản hiện hành v' + (cur.v || 0)) + '</span>' + (note ? tag('Đã chỉnh so với v' + (cur.v || 0), 'warn') : '') + (a.status === 'paused' ? tag('Agent tạm dừng', 'warn') : '') + '</span><span class="row" style="gap:10px"><a class="small" href="#skill-' + id + '-cai-' + esc(a.id) + '">Cấu hình</a>' + (canAsset(a) ? '<button type="button" class="lnk" data-a="ag-skoff" data-id="' + esc(a.id) + '" data-k="' + esc(id) + '" style="color:var(--color-action-warning-primary-active)">Gỡ</button>' : '') + '</span></div>'; }).join('') || '<span class="small muted">Chưa cài lên agent nào. Skill chỉ chạy khi được cài lên agent gắn vào bước.</span>') + '</section>';
  const vers = (k.versions || []).slice().reverse();
  const aside = '<aside class="col" style="gap:16px">'
    + '<section class="card" style="gap:6px"><b>Dùng ở đâu</b>' + (inst.flatMap((a) => agentUses(a.id)).filter((v, i, x) => x.indexOf(v) === i).map((u) => '<span class="small">' + esc(u) + '</span>').join('') || '<span class="small muted">Chưa có bước nào gọi.</span>') + '<span class="small muted">Agent chỉ thấy skill ở bước nó được gắn và trong chat của hợp đồng, bảng kê.</span></section>'
    + '<section class="card" style="gap:6px"><div class="row"><b style="flex:1">Tệp · ' + refs.length + '</b>' + (can && refs.length ? '<a class="small" href="#skill-' + id + '-soan">Sửa</a>' : '') + '</div>' + (refs.slice(0, 8).map((r) => '<span class="row small" style="gap:6px"><span class="mono" style="flex:1;overflow:hidden;text-overflow:ellipsis">' + esc(r.path) + '</span><span class="muted">' + (r.kind === 'xlsx' ? Math.round((r.size || 0) / 1024) + ' KB' : vnd(String(r.content || '').length) + ' ký tự') + '</span></span>').join('') || '<span class="small muted">Không có tệp kèm.</span>') + (refs.length > 8 ? '<span class="small muted">+ ' + (refs.length - 8) + ' tệp khác</span>' : '') + (sug.length ? '<span class="small">' + sug.length + ' ví dụ mới từ lần người quyết khác agent · <a href="#skill-' + id + '-soan">thêm vào skill</a></span>' : '') + '</section>'
    + '<section class="card" style="gap:6px"><b>Phiên bản</b>' + (vers.slice(0, 6).map((v) => '<div class="row" style="gap:8px;align-items:flex-start;padding:6px 0;border-top:1px solid var(--color-border-secondary)"><b class="small" style="width:28px">v' + v.v + '</b><span class="col" style="gap:0;flex:1"><span class="small">' + esc(v.note || 'Không ghi chú') + '</span><span class="small muted">' + (v.v === k.current ? 'Đang dùng · ' : '') + dshow(v.at) + ' · ' + esc(pname(v.by)) + '</span></span>' + (can && v.v !== k.current ? '<button class="btn sm ghost" data-a="sk-cur" data-id="' + id + '" data-v="' + v.v + '">Khôi phục</button>' : '') + '</div>').join('') || '<span class="small muted">Chưa có phiên bản.</span>') + '</section></aside>';
  return skProposals(k) + '<div style="display:grid;grid-template-columns:minmax(0,1.6fr) minmax(300px,1fr);gap:16px;align-items:start"><div class="col" style="gap:16px">' + md + ins + '</div>' + aside + '</div>';
}
function vSkInstall(k, agId) {
  const id = k.id; const D = S.draft; const key = 'si-' + id; const X = D[key] = D[key] || { step: 1, agent: agId || '', note: null, for: agId || '' };
  if (agId && X.agent !== agId && !X.touched) X.agent = agId;
  const cands = S.agents.filter((a) => a.status !== 'archived' && canAsset(a));
  const ag = S.agents.find((a) => a.id === X.agent); const cur = curV(k);
  const note = X.note != null ? X.note : ((ag && (ag.skillNotes || {})[id]) || '');
  const has = ag && (ag.skills || []).includes(id);
  const steps = ['Agent và nơi dùng', 'Cấu hình', 'Xác nhận'];
  let body = '';
  if (X.done) body = '<div class="alert ok"><b>Đã cài lên ' + esc(ag ? agHandle(ag) : '') + '.</b> Skill hoạt động ngay ở ' + esc((ag && agentUses(ag.id).join(', ')) || 'chat với agent') + '.</div><div class="row" style="gap:8px"><a class="btn" href="#skill-' + id + '">Xem skill</a>' + (ag ? '<a class="btn" href="#agent-' + esc(ag.id) + '">Mở trang agent</a>' : '') + '</div>';
  else if (X.step === 1) body = '<b class="small">Gắn với agent</b><div class="g3">' + (cands.map((a) => '<button type="button" class="card hov" data-a="si-ag" data-id="' + id + '" data-v="' + esc(a.id) + '" aria-pressed="' + (X.agent === a.id) + '" style="padding:12px;gap:2px;text-align:left;' + (X.agent === a.id ? 'border:2px solid var(--color-border-primary)' : '') + '"><b class="small">' + esc(agHandle(a)) + '</b><span class="small muted">Phụ trách: ' + esc(pname(a.owner)) + ((a.skills || []).includes(id) ? ' · đã có skill này' : '') + '</span></button>').join('') || '<span class="small muted">Bạn chưa phụ trách agent nào.</span>') + '</div><div class="row small" style="gap:12px">' + (ag ? '<a href="#agent-' + esc(ag.id) + '">Mở trang agent</a>' : '') + (canAsset(null) ? '<button type="button" class="lnk" data-a="ag-new">+ Tạo agent mới</button>' : '') + '</div>'
    + (ag ? '<div class="card flat" style="padding:10px 12px;gap:4px"><span class="small"><b>Nơi dùng:</b> ' + esc(agentUses(ag.id).join(', ') || 'chưa gắn vào bước nào; gắn ở Workflow › Người & vai trò') + '</span><span class="small"><b>Nơi trả kết quả:</b> tại bảng kê hoặc hợp đồng đang làm (thẻ đề xuất, người quyết định)</span><span class="small"><b>Quyền:</b> theo vai trò được gắn; thao tác chạm tiền hoặc khách luôn chờ người bấm</span></div>' : '');
  else if (X.step === 2) body = '<label class="f">Hướng dẫn tuỳ chỉnh cho bản cài này (không bắt buộc)<small>Để trống thì agent dùng đúng SKILL.md v' + (cur.v || 0) + '. Có nội dung thì bản cài hiện là "Đã chỉnh" và agent đọc thêm phần này sau hướng dẫn của skill.</small><textarea id="si-note-' + id + '" style="min-height:120px" placeholder="Ví dụ: Với bước Head of Demand, chỉ nêu điểm cần quyết định thương mại; bỏ qua lỗi định dạng.">' + esc(note) + '</textarea></label><span class="small muted">Tham số khách, kỳ, bảng kê do workflow tự điền khi bước gọi agent.</span>';
  else body = '<div style="display:grid;grid-template-columns:160px minmax(0,1fr);gap:8px 12px" class="small">' + [['Agent', '<b>' + esc(ag ? agHandle(ag) : '—') + '</b>'], ['Nơi dùng', esc((ag && agentUses(ag.id).join(', ')) || 'Chat với agent')], ['Trả kết quả', 'Tại bảng kê hoặc hợp đồng đang làm'], ['Hướng dẫn', note ? 'Đã chỉnh: ' + esc(note.slice(0, 160)) : 'Dùng SKILL.md của skill'], ['Phiên bản', 'Luôn dùng bản hiện hành v' + (cur.v || 0) + ' của skill; mỗi lần chạy ghi lại phiên bản để truy vết.'], ['Sở hữu', esc((S.org && S.org.short) || 'Công ty') + '. Người phụ trách nghỉ thì bản cài chuyển người, không bị gỡ.']].map(([a, b]) => '<span class="muted">' + a + '</span><span>' + b + '</span>').join('') + '</div>';
  const foot = X.step === 1 ? 'Agent chỉ thấy skill ở đúng nơi đã được gắn.' : X.step === 2 ? 'Không đưa khoá API, mật khẩu hay dữ liệu khách thật vào hướng dẫn.' : 'Cài xong có hiệu lực từ lượt chạy kế tiếp; gỡ bằng nút Gỡ ở trang skill.';
  return '<section class="card" style="gap:14px;max-width:880px"><div class="row" style="align-items:flex-start"><div class="col" style="gap:2px;flex:1"><h2 style="margin:0">' + (has && !X.done ? 'Cấu hình bản cài ' : 'Cài skill ') + esc(k.name) + '</h2><span class="small muted">v' + (cur.v || 0) + ' · bản cài thuộc ' + esc((S.org && S.org.short) || 'công ty') + ', người phụ trách agent quản lý bản cài</span></div><a class="btn ghost sm" href="#skill-' + id + '" aria-label="Đóng">✕</a></div>'
    + '<ol class="row" style="gap:20px;margin:0;padding:0;list-style:none">' + steps.map((l, i) => '<li class="small" style="padding-bottom:6px;' + (X.step === i + 1 ? 'font-weight:600;border-bottom:2px solid var(--color-action-theme-primary)' : 'color:var(--color-text-subtle);border-bottom:2px solid transparent') + '">' + (i + 1) + '. ' + l + '</li>').join('') + '</ol>'
    + body + (X.done ? '' : '<div class="row" style="border-top:1px solid var(--color-border-secondary);padding-top:12px"><span class="small muted" style="flex:1">' + foot + '</span>' + (X.step > 1 ? '<button class="btn ghost" data-a="si-step" data-id="' + id + '" data-v="' + (X.step - 1) + '">Quay lại</button>' : '') + '<button class="btn pri" data-a="' + (X.step < 3 ? 'si-step' : 'si-do') + '" data-id="' + id + '" data-v="' + (X.step + 1) + '"' + (ag ? '' : ' disabled') + '>' + (X.step < 3 ? 'Tiếp tục' : has ? 'Lưu bản cài' : 'Cài đặt') + '</button></div>') + '</section>';
}
A['si-ag'] = (d) => { const X = S.draft['si-' + d.id]; X.agent = d.v; X.touched = 1; X.note = null; render(); };
A['si-step'] = (d) => { const X = S.draft['si-' + d.id]; const el = $('#si-note-' + d.id); if (el) X.note = el.value; X.step = +d.v; render(); };
A['si-do'] = async (d) => { const X = S.draft['si-' + d.id]; const a = S.agents.find((x) => x.id === X.agent); const k = S.skills.find((x) => x.id === d.id); if (!a || !k) return; const notes = Object.assign({}, a.skillNotes || {}); const n = String(X.note || '').trim(); if (n) notes[d.id] = n; else delete notes[d.id]; await save('agents/' + a.id, { skills: [...new Set((a.skills || []).concat([d.id]))], skillNotes: notes }, true); logEv('', 'cài skill lên agent', k.name + ' → ' + a.name + (n ? ' (đã chỉnh)' : '')); X.done = 1; render(); };
A['sk-own-open'] = (d) => { S.draft['sk-own-' + d.id] = 1; S.draft['sk-menu-' + d.id] = 0; render(); };
A['sk-own'] = async (d) => { const k = S.skills.find((x) => x.id === d.id); if (!canSkill(k)) return toast('Chỉ người phụ trách, người giữ vai trò liên quan hoặc người thiết lập đổi được'); const u = ($('#sk-own-sel-' + d.id) || {}).value; S.draft['sk-own-' + d.id] = 0; if (!u || u === k.owner) return render(); notify([u], { kind: 'phu_trach', href: '#skill-' + k.id, t: pname(S.me.id) + ' giao bạn phụ trách skill ' + k.name }); await save('skills/' + d.id, { owner: u }, true); logEv('', 'chuyển người phụ trách skill', k.name + ' → ' + pname(u)); toast('Đã chuyển người phụ trách sang ' + pname(u)); };
A['sk-off'] = async (d) => { const k = S.skills.find((x) => x.id === d.id); const on = k.status === 'off'; S.draft['sk-menu-' + d.id] = 0; await save('skills/' + d.id, { status: on ? 'active' : 'off' }, true); logEv('', on ? 'dùng lại skill' : 'ngừng dùng skill trong công ty', k.name); toast(on ? 'Skill dùng lại trong công ty' : 'Đã ngừng dùng: bản cài hiện có vẫn chạy, không cài mới được'); };
function vSkill(id, sub, sub2) {
  const k = S.skills.find((x) => x.id === id); if (!k) return '<div class="alert warn">Không tìm thấy skill.</div>';
  if (!skSeen(k)) return '<div class="alert warn">Skill này dùng cho vai trò bạn không giữ, nên bạn không xem được. Hỏi người phụ trách skill (' + esc(pname(k.owner)) + ') nếu cần.</div>';
  if ((sub === 'hoso' || sub === 'mau') && isBkSkill(k)) return '<div class="col" style="gap:16px">' + skHead(k, sub) + (sub === 'hoso' ? vSkHoSo(k) : vSkMau(k)) + '</div>';
  if (sub === 'cai') { const X = S.draft['si-' + id]; if (X && (X.for || '') !== (sub2 || '')) delete S.draft['si-' + id]; return '<div class="col" style="gap:16px">' + skHead(k, 'cai') + vSkInstall(k, sub2) + '</div>'; }
  delete S.draft['si-' + id];
  if (sub !== 'soan' || !canSkill(k)) return '<div class="col" style="gap:16px">' + skHead(k, '') + vSkOverview(k) + '</div>';
  const can = canSkill(k); const cur = curV(k);
  const vs = +(S.draft['sk-v-' + id] || cur.v); const shown = (k.versions || []).find((v) => v.v === vs) || cur;
  const sug = skillSuggestions(id);
  const ex = dv('sk-ex-' + id, (cur.examples || []).join('\n\n'));
  const users = S.agents.filter((a) => (a.skills || []).includes(id));
  const stOpts = S.sts.filter((s) => s.totals && s.status !== 'superseded');
  const tests = S.draft['sk-test-' + id];
  void users; return '<div class="col" style="gap:16px">' + skHead(k, 'soan')
    + '<div class="g75"><div class="col" style="gap:16px">'
    + (can ? '<section class="card"><h2>Soạn phiên bản ' + (((k.versions || []).length ? Math.max(...k.versions.map((v) => v.v)) : 0) + 1) + '</h2>'
      + '<div class="g2"><label class="f">Tên skill<input type="text" id="sk-name-' + id + '" value="' + esc(dv('sk-name-' + id, k.name)) + '"></label><label class="f">Loại<select id="sk-kind-' + id + '">' + Object.entries(SK_KIND).map(([kk, l]) => '<option value="' + kk + '"' + ((dv('sk-kind-' + id, k.kind || 'general')) === kk ? ' selected' : '') + '>' + l + '</option>').join('') + '</select></label></div>'
      + '<label class="f">Mô tả ngắn<input type="text" id="sk-desc-' + id + '" value="' + esc(dv('sk-desc-' + id, k.desc || '')) + '"></label>'
      + '<label class="f">Hướng dẫn<small>Viết như dặn một nhân viên mới: làm gì, theo thứ tự nào, khi nào phải hỏi người</small><textarea id="sk-ins-' + id + '" style="min-height:160px">' + esc(dv('sk-ins-' + id, cur.instructions || '')) + '</textarea></label>'
      + '<label class="f">Ví dụ đã duyệt<small>Mỗi ví dụ cách nhau một dòng trống</small><textarea id="sk-ex-' + id + '" style="min-height:110px">' + esc(ex) + '</textarea></label>'
      + '<label class="f">Tài liệu tham chiếu<small>Dán văn bản hoặc tải tệp .txt, .md, .csv (tối đa 6.000 ký tự được gửi cho agent)</small><textarea id="sk-ref-' + id + '">' + esc(dv('sk-ref-' + id, cur.ref || '')) + '</textarea></label><input type="file" accept=".txt,.md,.csv,text/plain,text/csv,text/markdown" data-skref="' + id + '" aria-label="Tải tệp tham chiếu">'
      + refsPanel(k, id, true)
      + '<label class="f">Ghi chú phiên bản<input type="text" id="sk-note-' + id + '" placeholder="Đổi gì so với bản trước" value="' + esc(dv('sk-note-' + id, '')) + '"></label>'
      + '<div class="row"><button class="btn" data-a="sk-arch" data-id="' + id + '">' + (k.status === 'archived' ? 'Dùng lại' : 'Lưu trữ') + '</button>' + (canAsset(k) ? '<button class="btn dan" data-a="sk-del" data-id="' + id + '">Xoá skill</button>' : '') + '<button class="btn pri sp" data-a="sk-save" data-id="' + id + '">Lưu thành phiên bản mới</button></div></section>' : '')
    + (can ? '' : refsPanel(k, id, false))
    + '<section class="card"><div class="row"><h2>Chạy thử trên bảng kê</h2></div>' + (k.kind === 'extract' ? '<span class="small muted">Skill đọc tài liệu được thử ở màn hợp đồng: gắn skill vào agent của Kế toán rồi bấm "Cho agent đọc lại".</span>' : (stOpts.length ? '<label class="f">Bảng kê để thử<select id="sk-st" data-a="test-st">' + stOpts.map((s) => '<option value="' + s.id + '"' + (S.draft['test-st'] === s.id ? ' selected' : '') + '>' + esc(stLabel(s)) + '</option>').join('') + '</select></label><div class="row"><button class="btn" data-a="sk-test" data-id="' + id + '" data-w="cur"' + (S.busy['skt'] ? ' disabled' : '') + '>Chạy bản hiện hành v' + cur.v + '</button>' + (can ? '<button class="btn ai" data-a="sk-test" data-id="' + id + '" data-w="draft"' + (S.busy['skt'] ? ' disabled' : '') + '>Chạy bản đang soạn</button>' : '') + '</div><span class="small muted">Chạy thử không ghi gì vào bảng kê.</span>' + (tests ? '<div class="g2">' + ['cur', 'draft'].map((w) => tests[w] ? '<div class="card flat"><b>' + (w === 'cur' ? 'Bản hiện hành' : 'Bản đang soạn') + '</b><span class="small">' + esc(tests[w].summary || '') + '</span>' + (tests[w].findings || []).map((f) => '<div class="alert ' + (f.severity === 'high' ? 'err' : f.severity === 'medium' ? 'warn' : '') + ' small"><b>' + esc(f.title) + '</b> ' + esc(f.detail || '') + '</div>').join('') + '</div>' : '').join('') + '</div>' : '') : '<span class="small muted">Chưa có bảng kê đã dựng để thử.</span>')) + '</section>'
    + '</div><div class="col" style="gap:16px">'
    + '<section class="card"><h2>Gợi ý ví dụ từ thực tế</h2>' + (sug.length ? '<div class="list">' + sug.slice(-8).reverse().map((x, i) => '<div class="small">' + esc(x.t) + '<div class="row"><a class="muted" href="#st-' + x.s.id + '">' + esc(stLabel(x.s)) + '</a>' + (can ? '<button class="btn sm sp" data-a="sk-addex" data-id="' + id + '" data-t="' + esc(x.t) + '">Thêm vào ví dụ</button>' : '') + '</div></div>').join('') + '</div>' : '<span class="small muted">Khi người không đồng ý với agent đang dùng skill này, lý do hiện ở đây để thêm vào phiên bản sau.</span>') + '</section>'
    + '<section class="card"><h2>Các phiên bản</h2><div class="list">' + (k.versions || []).slice().reverse().map((v) => '<div class="small"><button class="btn sm ' + (v.v === vs ? 'pri' : '') + '" data-a="sk-v" data-id="' + id + '" data-v="' + v.v + '">v' + v.v + '</button> ' + (v.v === k.current ? tag('Hiện hành', 'ai') : '') + ' ' + esc(pname(v.by)) + ' · ' + tshow(v.at) + (v.note ? '<div class="muted">' + esc(v.note) + '</div>' : '') + '</div>').join('') + '</div>'
    + '<div class="card flat small"><b>Nội dung v' + shown.v + '</b><div style="white-space:pre-wrap">' + esc(shown.instructions || '') + '</div>' + ((shown.examples || []).length ? '<b>Ví dụ</b>' + shown.examples.map((e) => '<div>· ' + esc(e) + '</div>').join('') : '') + (shown.ref ? '<b>Tham chiếu</b><div class="muted" style="white-space:pre-wrap">' + esc(String(shown.ref).slice(0, 600)) + (shown.ref.length > 600 ? '…' : '') + '</div>' : '') + (can && shown.v !== k.current ? '<button class="btn sm" data-a="sk-cur" data-id="' + id + '" data-v="' + shown.v + '">Dùng lại bản này</button>' : '') + '</div></section>'
    + '</div></div></div>';
}
A.tg = (d) => { S.draft[d.k] = !S.draft[d.k]; render(); };
A['ag-new'] = async () => { const id = rid(); await save('agents/' + id, { name: 'Agent mới', persona: '', model: 'sonnet', owner: S.me.id, createdBy: S.me.id, skills: [], status: 'active', createdAt: nowISO(), stats: { agree: 0, disagree: 0 } }); logEv('', 'tạo agent', 'Agent mới'); location.hash = '#agent-' + id; };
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
  if (skBig(docNew)) return toast('Tài liệu kèm của skill quá lớn (tối đa khoảng 230 KB). Bỏ bớt tài liệu hoặc tách sang skill khác');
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
A['sk-del'] = async (d) => {
  const k = S.skills.find((x) => x.id === d.id); if (!k || !canAsset(k)) return toast('Chỉ người thiết lập hoặc người phụ trách skill được xoá');
  const users = S.agents.filter((a) => (a.skills || []).includes(k.id));
  if ((await ask('Xoá skill ' + k.name, (users.length ? 'Skill đang gắn ở ' + users.length + ' agent (' + users.map((a) => a.name).join(', ') + '); xoá sẽ gỡ khỏi các agent này. ' : '') + 'Không hoàn tác được. Ghi chú (không bắt buộc)', { btn: 'Xoá skill', optional: true })) == null) return;
  for (const a of users) await save('agents/' + a.id, { skills: (a.skills || []).filter((x) => x !== k.id) }, true).catch(() => {});
  await db.doc('skills/' + k.id).delete(); logEv('', 'xoá skill', k.name); toast('Đã xoá skill ' + k.name); location.hash = '#skills';
};
A['ag-del'] = async (d) => {
  const a = S.agents.find((x) => x.id === d.id); if (!a || !canAsset(a)) return toast('Chỉ người thiết lập hoặc người phụ trách agent được xoá');
  const uses = agentUses(a.id);
  if ((await ask('Xoá agent ' + a.name, (uses.length ? 'Agent đang gắn ở: ' + uses.join(', ') + '. Vai trò sẽ về không có agent cho tới khi gắn agent khác. ' : '') + 'Không hoàn tác được. Ghi chú (không bắt buộc)', { btn: 'Xoá agent', optional: true })) == null) return;
  for (const w of (S._wfs || S.wfs)) { const R = Object.assign({}, w.roles || {}); let ch = 0; Object.keys(R).forEach((r) => { if ((R[r] || {}).agentId === a.id) { R[r] = Object.assign({}, R[r]); delete R[r].agentId; ch = 1; } }); if (ch) await save('workflows/' + w.id, { roles: R }, true).catch(() => {}); }
  for (const t of (S._thAll || S.ths || [])) if ((t.agents || []).includes(a.id)) await save('threads/' + t.id, { agents: t.agents.filter((x) => x !== a.id) }, true).catch(() => {});
  await db.doc('agents/' + a.id).delete(); logEv('', 'xoá agent', a.name); toast('Đã xoá agent ' + a.name); location.hash = '#agents';
};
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
  const ck = ckSkipTxt(X) + X.checks.map((c) => c.label + ' (' + c.rows.length + ' dòng): ' + c.rows.slice(0, 8).map((r) => r.id ? brief(r.id) + ' → ' + r.why : r.why).join(' ; ')).join('\n');
  S.busy.skt = 1; render(); void fake;
  try {
    const j = parseJSON(await ai(X.wf, MODELS[1], txt + 'Rà bảng kê ' + s.customerName + ' kỳ ' + dshow(s.from) + '–' + dshow(s.to) + '. Tham số hợp đồng: ' + JSON.stringify(X.p) + '\nTổng: ' + JSON.stringify(X.T) + '\nĐã xử lý khi dựng: ' + JSON.stringify(s.notes || {}) + '\nMáy kiểm:\n' + (ck || 'không có') + '\nTiếng Việt, không bịa, tối đa 5 phát hiện. Trả JSON {"summary":"...","findings":[{"severity":"high|medium|low","title":"...","detail":"...","rowIds":[],"action":"exclude|review|none"}]}'));
    const T = Object.assign({}, S.draft['sk-test-' + d.id] || {}); T[d.w] = j; S.draft['sk-test-' + d.id] = T;
  } catch (e) { toast(e.message); } finally { S.busy.skt = 0; render(); }
};

/* gắn agent vào vai trò của workflow ngay từ trang Agents (chỉ workflow bạn là người thiết lập) */
A['ag-roles'] = (d) => {
  const a = S.agents.find((g) => g.id === d.id); if (!a) return;
  const wfs = S.wfs.filter((w) => isAdmin(w) && w.status !== 'archived');
  if (!wfs.length) return toast('Bạn chưa là người thiết lập workflow nào');
  const row = (w, r) => { const x = (w.roles || {})[r.id] || {}; const cur = x.agentId && x.agentId !== a.id ? S.agents.find((g) => g.id === x.agentId) : null; const on = x.agentId === a.id;
    return '<label class="row small" style="gap:10px;padding:6px 0;border-top:1px solid var(--color-border-secondary)"><input type="checkbox" data-agr="' + esc(w.id + '|' + r.id) + '"' + (on ? ' checked' : '') + '><span style="flex:1"><b>' + esc(r.name) + '</b>' + ((x.people || []).length ? ' <span class="muted">· ' + esc((x.people || []).map(pname).join(', ')) + '</span>' : '') + '</span><span class="muted">' + (on ? 'Đang gắn agent này' : cur ? 'Đang gắn: ' + esc(cur.name) + ' (sẽ thay)' : x.mode === 'khong' ? 'Đang không dùng agent' : 'Chưa gắn agent') + '</span></label>'; };
  modal('<h2>Gắn ' + esc(a.name) + ' vào vai trò</h2><span class="small muted">Mỗi vai trò có một agent. Chọn vai trò ở đây sẽ thay agent đang gắn của vai trò đó; bỏ chọn thì vai trò dùng agent mặc định của mẫu. Áp dụng từ lượt chạy sau.</span>'
    + '<div class="col" style="gap:12px;max-height:60vh;overflow:auto">' + wfs.map((w) => '<div class="col" style="gap:0"><span class="eyebrow">' + esc(w.name || 'Workflow') + (w.status === 'active' ? '' : ' · ' + esc(w.status || 'nháp')) + '</span>' + usedRoles(w).map((r) => row(w, r)).join('') + '</div>').join('') + '</div>'
    + '<div class="row"><button class="btn" data-m="close">Huỷ</button><button class="btn pri sp" data-m="save">Lưu</button></div>',
  async (act, m, close) => {
    if (act !== 'save') return;
    const pick = {}; m.querySelectorAll('[data-agr]').forEach((el) => { const [w, r] = el.dataset.agr.split('|'); (pick[w] = pick[w] || {})[r] = el.checked; });
    let n = 0;
    try {
      for (const w of wfs) { const P = pick[w.id] || {}; const roles = JSON.parse(JSON.stringify(w.roles || {})); let ch = false;
        Object.entries(P).forEach(([r, on]) => { const x = roles[r] || {}; if (on && x.agentId !== a.id) { roles[r] = Object.assign({ people: [], model: a.model || 'sonnet' }, x, { agentId: a.id, mode: 'chon_ngay' }); ch = true; n++; } else if (!on && x.agentId === a.id) { roles[r] = Object.assign({}, x, { agentId: null }); ch = true; n++; } });
        if (ch) { await save('workflows/' + w.id, { roles }, true); logEv(w.id, 'gắn agent vào vai trò', a.name + ' · ' + (Object.entries(P).filter(([, on]) => on).map(([r]) => RNAME[r] || r).join(', ') || 'bỏ gắn')); } }
    } catch (e) { return toast('Không lưu được: ' + ((e && e.message) || 'lỗi')); }
    close(); toast(n ? 'Đã cập nhật ' + n + ' vai trò' : 'Không có thay đổi');
  });
};

/* quyền xem agent: agent đã gắn vai trò thì chỉ người giữ vai trò đó (và người thiết lập workflow, chủ tổ chức, người phụ trách agent) thấy;
   agent chưa gắn vai trò nào hoặc đánh dấu "chung" thì mọi người thấy. Đóng vai / xem như tính theo vai, người đang xem. */
const agPairs = (a) => { const out = []; if (!a) return out; (S._wfs || S.wfs || []).forEach((w) => Object.entries(w.roles || {}).forEach(([r, x]) => { if (x && x.agentId === a.id) out.push([w, r]); })); return out; };
/* skill gắn với vai trò qua agent đang cài nó, hoặc qua "skill của bước" */
const skPairs = (k) => { const out = []; if (!k) return out; S.agents.filter((a) => (a.skills || []).includes(k.id)).forEach((a) => out.push(...agPairs(a))); (S._wfs || S.wfs || []).forEach((w) => (w.stages || []).forEach((g) => ((g && g.steps) || []).forEach((b) => { if (b && b.role && (b.skills || []).includes(k.id)) out.push([w, b.role]); }))); return out; };
/* người liên quan: chủ tổ chức, người phụ trách, người giữ vai trò liên quan, người thiết lập workflow liên quan. Đóng vai: chỉ theo vai đang đóng */
const relOk = (doc, pairs) => { if (S.owner) return true; const V = viewMe(); const roleView = S.pv && !S.asUid; if (V && doc && doc.owner === V.id && !roleView) return true; if (roleView) return pairs.some(([w, r]) => r === S.acting); return pairs.some(([w, r]) => isAdmin(w) || inRole(w, r)); };
function agSeen(a) { if (!a || a.shared) return true; const P = agPairs(a); return !P.length || relOk(a, P); }
function skSeen(k) { if (!k) return true; const P = skPairs(k); return !P.length || relOk(k, P); }
/* sửa, đổi người phụ trách: người liên quan; chưa gắn vai trò nào thì người phụ trách và người thiết lập */
function canAgent(a) { const P = agPairs(a); return P.length ? relOk(a, P) : canAsset(a); }
/* Agents & Skills: lọc theo workflow, xem dạng danh sách (mặc định) hoặc thẻ */
const agInWf = (a, w) => !!w && rolesOfWf(w).some((r) => ((w.roles || {})[r.id] || {}).agentId === a.id);
const skInWf = (k, w) => !!w && (S.agents.some((a) => agInWf(a, w) && (a.skills || []).includes(k.id)) || stagesOf(w).some((g) => g.steps.some((b) => (b.skills || []).includes(k.id))));
const asWfSel = (key) => { const v = S.draft[key] || 'all'; return '<select data-dk="' + key + '" aria-label="Lọc theo workflow" style="width:auto;min-width:180px"><option value="all">Mọi workflow</option>' + S.wfs.filter((w) => w.status !== 'draft').map((w) => '<option value="' + w.id + '"' + (v === w.id ? ' selected' : '') + '>' + esc(w.name) + '</option>').join('') + '</select>'; };
const asViewTg = (key) => { const v = S.draft[key] || 'list'; return '<div class="chips" role="group" aria-label="Kiểu xem">' + [['list', 'Danh sách'], ['card', 'Thẻ']].map(([k, l]) => '<button data-a="as-view" data-k="' + key + '" data-v="' + k + '" class="' + (v === k ? 'on' : '') + '" aria-pressed="' + (v === k) + '">' + l + '</button>').join('') + '</div>'; };
A['as-view'] = (d) => { S.draft[d.k] = d.v; render(); };
function agTable(list) {
  return '<section class="card" style="padding:0;gap:0"><div class="tw" style="border:0"><table><thead><tr><th>Agent</th><th>Gắn vai trò</th><th>Phụ trách</th><th>Mô hình</th><th>Skills</th><th class="n">Người đồng ý</th><th class="n">Lượt rà</th><th></th></tr></thead><tbody>'
    + list.map((a) => { const st = a.stats || {}; const tot = (st.agree || 0) + (st.disagree || 0); const m = MODELS.find((x) => x.id === a.model) || MODELS[1]; const sk = (a.skills || []).map((id) => S.skills.find((k) => k.id === id)).filter(Boolean);
      return '<tr class="click" data-go="#agent-' + esc(a.id) + '"><td><b>' + esc(a.name) + '</b>' + (a.shared ? ' ' + tag('chung', 'info') : '') + (a.status === 'archived' ? ' ' + tag('Lưu trữ', '') : a.status === 'paused' ? ' ' + tag('Tạm dừng', 'warn') : '') + '<div class="small muted" style="max-width:320px">' + esc(String(a.title || a.persona || '').replace(/[#*]/g, '').slice(0, 90)) + '</div></td>'
        + '<td class="small">' + (agentUses(a.id).map(esc).join('<br>') || '<span class="muted">chưa gắn</span>') + '</td><td class="small">' + esc(pname(a.owner)) + '</td><td class="small">' + esc(m.name) + '</td>'
        + '<td class="small">' + (sk.length ? sk.slice(0, 3).map((k) => esc(k.name)).join('<br>') + (sk.length > 3 ? '<br><span class="muted">+' + (sk.length - 3) + '</span>' : '') : '<span class="muted">—</span>') + '</td>'
        + '<td class="n">' + (tot ? Math.round((st.agree || 0) / tot * 100) + '%' : '—') + '</td><td class="n">' + agentRuns(a.id) + '</td><td><a class="btn sm" href="#agent-' + esc(a.id) + '">Mở</a></td></tr>'; }).join('') + '</tbody></table></div></section>';
}
function skTable(list) {
  return '<section class="card" style="padding:0;gap:0"><div class="tw" style="border:0"><table><thead><tr><th>Skill</th><th>Loại</th><th>Agent đang dùng</th><th>Phụ trách</th><th class="n">Phiên bản</th><th>Cập nhật</th><th></th></tr></thead><tbody>'
    + list.map((k) => { const ags = S.agents.filter((a) => (a.skills || []).includes(k.id)); const v = curV(k);
      return '<tr class="click" data-go="#skill-' + esc(k.id) + '"><td><b>' + esc(k.name) + '</b>' + (k.status === 'archived' ? ' ' + tag('Lưu trữ', '') : '') + '<div class="small muted" style="max-width:360px">' + esc(String(k.desc || '').slice(0, 110)) + '</div></td><td class="small">' + esc(SK_KIND[k.kind] || 'Chung') + '</td>'
        + '<td class="small">' + (ags.map((a) => esc(a.name)).slice(0, 3).join('<br>') + (ags.length > 3 ? '<br><span class="muted">+' + (ags.length - 3) + '</span>' : '') || '<span class="muted">—</span>') + '</td><td class="small">' + esc(pname(k.owner)) + '</td><td class="n mono">v' + (k.current || 0) + '</td><td class="small">' + (v && v.at ? tshow(v.at) : '') + '</td><td><a class="btn sm" href="#skill-' + esc(k.id) + '">Mở</a></td></tr>'; }).join('') + '</tbody></table></div></section>';
}
function vAgents() {
  const q = C.norm(S.draft['ag-q'] || ''); const f = S.draft['ag-f'] || 'all';
  const all = S.agents.filter(agSeen); const match = (a) => !q || C.norm(a.name + ' ' + (a.persona || '') + ' ' + (a.skills || []).map((id) => (S.skills.find((k) => k.id === id) || {}).name).join(' ')).includes(q);
  const fl = [['all', 'Tất cả'], ['used', 'Đang gắn vai trò'], ['free', 'Chưa gắn'], ['arch', 'Đã lưu trữ']];
  const fit = (a, k) => k === 'all' ? a.status !== 'archived' : k === 'used' ? a.status !== 'archived' && agentUses(a.id).length : k === 'free' ? a.status !== 'archived' && !agentUses(a.id).length : a.status === 'archived';
  const wq = S.draft['ag-wf'] || 'all'; const view = S.draft['ag-view'] || 'list';
  const list = all.filter((a) => fit(a, f) && match(a) && (wq === 'all' || agInWf(a, wfOf(wq))));
  return '<section class="hero"><span class="ic">' + ic('spark') + '</span><div class="col" style="gap:4px"><h1>Agents</h1><p class="sub">Agent nghiệp vụ là thành viên như người: được gắn vào vai trò của workflow, đề xuất ở từng bước và người quyết định. Mọi agent và kiến thức của nó thuộc về ' + esc((S.org && S.org.short) || 'công ty') + '.</p></div></section>' + starterBox()
    + '<div class="row" style="gap:8px;flex-wrap:wrap"><input type="search" id="ag-q" data-lq2="1" placeholder="Tìm agent, skill…" value="' + esc(S.draft['ag-q'] || '') + '" style="flex:1 1 260px;width:auto">' + asWfSel('ag-wf') + asViewTg('ag-view') + '<div class="chips">' + fl.map(([k, l]) => '<button data-a="ag-f" data-v="' + k + '" class="' + (f === k ? 'on' : '') + '" aria-pressed="' + (f === k) + '">' + l + ' <span class="muted">' + all.filter((a) => fit(a, k)).length + '</span></button>').join('') + '</div>' + (canAsset(null) ? '<button class="btn pri" data-a="ag-new">' + ic('plus', 's') + 'Tạo agent</button>' : '') + (S.wfs.some((w) => (w.options || {}).allowPersonal && ROLES.some((r) => inRole(w, r.id))) ? '<button class="btn" data-a="ag-personal">' + ic('plus', 's') + 'Tạo agent riêng</button>' : '') + '</div>'
    + (list.length && view === 'list' ? agTable(list) : list.length ? '<div class="g3">' + list.map((a) => { const st = a.stats || {}; const tot = (st.agree || 0) + (st.disagree || 0); const m = MODELS.find((x) => x.id === a.model) || MODELS[1]; const ab = a.name.replace(/[^A-Za-zÀ-ỹ0-9 ]/g, ' ').split(/\s+/).filter(Boolean).slice(0, 2).map((x) => x[0]).join('').toUpperCase(); return '<div class="card hov" style="padding:16px;gap:10px"><div class="row" style="align-items:flex-start;gap:12px"><span class="av lg ai">' + esc(ab || 'AI') + '</span><span class="col" style="gap:2px;flex:1"><span class="row" style="gap:6px"><a href="#agent-' + esc(a.id) + '" style="font-size:15px;line-height:20px;font-weight:600;color:var(--color-text-default)">' + esc(a.name) + '</a><span class="aib">AI</span>' + tag(a.status === 'archived' ? 'Đã lưu trữ' : a.status === 'paused' ? 'Tạm dừng' : 'Sẵn sàng', a.status === 'archived' ? '' : a.status === 'paused' ? 'warn' : 'ok') + '</span><span class="small muted">' + esc(a.persona || 'Chưa có mô tả vai') + '</span></span></div>'
      + '<span class="small muted">Vai trò: <b style="color:var(--color-text-default)">' + esc(agentUses(a.id).join(', ') || 'chưa gắn') + '</b> · phụ trách: ' + esc(pname(a.owner)) + '</span><div class="row" style="gap:4px"><span class="mono">Anthropic</span><span class="mono">' + esc(m.name) + '</span></div><div class="row" style="gap:4px">' + ((a.skills || []).map((id) => S.skills.find((k) => k.id === id)).filter(Boolean).map((k) => '<a class="pskill" href="#skill-' + esc(k.id) + '">' + esc(k.name) + '</a>').join('') || '<span class="small muted">Chưa gắn skill</span>') + '</div>'
      + '<div class="row small muted"><span>Người đồng ý ' + (tot ? Math.round((st.agree || 0) / tot * 100) + '%' : '—') + '</span><span class="sp">' + agentRuns(a.id) + ' lượt rà</span></div><div class="row" style="margin-top:auto">' + (a.status !== 'archived' && S.wfs.some((w) => isAdmin(w)) ? '<button class="btn" data-a="ag-roles" data-id="' + esc(a.id) + '">Gắn vai trò</button>' : '') + '<a class="btn pri" style="flex:1" href="#agent-' + esc(a.id) + '">Cấu hình</a></div></div>'; }).join('') + '</div>' : (all.length ? '<div class="empty">Không có agent khớp.</div>' : ''));
}
/* bộ skill đối soát & bảng kê (tệp skills-pack.json đi kèm trang): nhập theo mã cố định, nhập lại thì thêm phiên bản mới nếu nội dung đổi */
const PACK_VERSION = '2027-02-28';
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
    /* System Assistant: agent chung để mọi người hỏi cách dùng và logic hệ thống; dùng hai skill hệ thống trong bộ */
    const sysSk = ['xphethonghuongdan', 'xphethonglogic'];
    try { const ex = await ref('agents/xpsystemassistant').get(); if (!(ex && ex.exists)) await save('agents/xpsystemassistant', { name: 'System Assistant', title: 'Hỏi cách dùng, logic và quy tắc của hệ thống', persona: '## Vai trò\nBạn là System Assistant của hệ thống Hợp đồng & Bảng kê. Trả lời mọi câu hỏi về cách dùng, logic kiểm, quy tắc và tính năng.\n## Giọng\n- Ngắn gọn, thân thiện, chỉ đường bằng tên menu và nút như trên màn hình.\n- Trả lời theo đúng vai của người hỏi.\n## Nguyên tắc\n- Không bịa tính năng; không chắc thì nói rõ và gợi ý hỏi người thiết lập.', model: 'sonnet', owner: S.me.id, shared: true, system: true, skills: sysSk, status: 'active', createdAt: nowISO(), stats: { agree: 0, disagree: 0 } }); else { const a0 = ex.data(); const miss = sysSk.filter((x) => !(a0.skills || []).includes(x)); if (miss.length) await save('agents/xpsystemassistant', { skills: (a0.skills || []).concat(miss), shared: true, system: true }, true); } } catch (e) { /* bỏ qua */ }
    logEv('', 'nhập bộ skill đối soát', added + ' mới, ' + upd + ' cập nhật'); toast(added || upd ? 'Đã nhập ' + added + ' skill mới' + (upd ? ', cập nhật ' + upd : '') : (d && d.auto ? '' : 'Bộ skill đã là bản mới nhất'));
  } catch (e) { toast('Nhập bộ skill lỗi: ' + e.message); } finally { S.busy.skimp = 0; render(); }
};
function vSkills() {
  const q = C.norm(S.draft['sk-q'] || ''); const f = S.draft['sk-f'] || (canAsset(null) ? 'all' : 'mine');
  const fit = (k, x) => x === 'mine' ? k.status !== 'archived' && skMine(k) : x === 'all' ? k.status !== 'archived' : x === 'arch' ? k.status === 'archived' : k.status !== 'archived' && (k.kind || 'general') === x;
  const fl = [['mine', 'Agent của tôi dùng'], ['all', 'Tất cả']].concat(Object.entries(SK_KIND).filter(([kk]) => kk === 'general' || S.skills.some((x) => x.kind === kk))).concat([['arch', 'Đã lưu trữ']]);
  const wq = S.draft['sk-wf'] || 'all'; const view = S.draft['sk-view'] || 'list';
  const list = S.skills.filter((k) => skSeen(k) && fit(k, f) && (!q || C.norm(k.name + ' ' + (k.desc || '')).includes(q)) && (wq === 'all' || skInWf(k, wfOf(wq))));
  return '<div class="row" style="align-items:flex-end"><div class="col" style="gap:6px"><h1>Skills</h1><p class="sub">Hướng dẫn viết sẵn để agent làm theo, kèm ví dụ đã duyệt và tài liệu tham chiếu. Mọi skill là tài sản của ' + esc((S.org && S.org.short) || 'công ty') + ': người viết là người phụ trách, không phải chủ sở hữu.</p></div>' + (canAsset(null) ? '<span class="sp row" style="gap:8px"><button class="btn" data-a="sk-import"' + (S.busy.skimp ? ' disabled' : '') + '>' + (S.busy.skimp ? 'Đang nhập…' : 'Nhập bộ skill đối soát') + '</button><button class="btn pri" data-a="sk-new">Tạo skill</button></span>' : '') + '</div>' + starterBox()
    + '<div class="row" style="gap:8px;flex-wrap:wrap"><input type="search" id="sk-q" data-lq2="1" placeholder="Tìm skill…" value="' + esc(S.draft['sk-q'] || '') + '" style="flex:1 1 280px;width:auto">' + asWfSel('sk-wf') + asViewTg('sk-view') + '<div class="chips">' + fl.map(([k, l]) => '<button data-a="sk-f" data-v="' + k + '" class="' + (f === k ? 'on' : '') + '" aria-pressed="' + (f === k) + '">' + l + ' <span class="muted">' + S.skills.filter((x) => fit(x, k)).length + '</span></button>').join('') + '</div></div>'
    + (list.length && view === 'list' ? skTable(list) : list.length ? '<div class="g3">' + list.map((k) => { const inst = S.agents.filter((a) => (a.skills || []).includes(k.id)).length; const ab = k.name.split(/\s+/).slice(0, 2).map((x) => x[0]).join('').toUpperCase(); return '<div class="card hov" style="padding:18px;gap:10px"><div class="row" style="align-items:flex-start;gap:12px"><span class="ic40">' + esc(ab) + '</span><span class="col" style="gap:2px;flex:1"><a href="#skill-' + esc(k.id) + '" style="font-size:15px;line-height:20px;font-weight:600;color:var(--color-text-default)">' + esc(k.name) + '</a><span class="small muted">v' + (k.current || 0) + ' · phụ trách: ' + esc(pname(k.owner)) + '</span></span></div><span class="small muted" style="font-size:13px;line-height:20px">' + esc(k.desc || '') + '</span><div class="row" style="gap:6px">' + tag(k.status === 'archived' ? 'Đã lưu trữ' : (k.current ? 'Đang dùng' : 'Nháp'), k.status === 'archived' ? '' : (k.current ? 'ok' : 'warn')) + tag(SK_KIND[k.kind] || 'Chung') + '</div><div class="row small muted" style="margin-top:auto;padding-top:10px;border-top:1px solid var(--color-border-tertiary)"><span>' + (k.versions || []).length + ' phiên bản · ' + (refsOf(k, curV(k)).length ? refsOf(k, curV(k)).length + ' tài liệu · ' : '') + 'cài trên ' + inst + ' agent</span><a class="sp b" href="#skill-' + esc(k.id) + '">Mở</a></div></div>'; }).join('') + '</div>' : (S.skills.length ? '<div class="empty">Không có skill khớp. Thử từ khoá khác hoặc bấm Tạo skill.</div>' : ''))
    + '<div class="note-box">' + ic('lock', 's') + '<span><b>Skill thuộc về công ty.</b> Người phụ trách nghỉ thì skill chuyển sang người khác, không bị xoá. Người thiết lập và người phụ trách skill được xoá; muốn giữ để truy vết thì chọn Lưu trữ.</span></div>';
}
function vDataroom() {
  const D = S.draft; const f = D['dr-wf'] || 'all'; const st = D['dr-st'] || 'all'; const fd = D['dr-fd'] || 'hd'; const q = C.norm(D['dr-q'] || '');
  /* hợp đồng chép sang workflow khác (copiedFrom) là cùng một hợp đồng: gộp một dòng, ghi các workflow đang dùng */
  const ctGroup = (L) => { const G = {}; L.forEach((c) => { const k = c.copiedFrom || c.id; (G[k] = G[k] || []).push(c); }); return Object.values(G).map((g) => { const r = g.find((c) => !c.copiedFrom) || g[0]; return Object.assign({}, r, { _wfs: [...new Set(g.map((c) => (wfOf(c.wf) || {}).name).filter(Boolean))] }); }); };
  const inWf = f === 'all' ? ctGroup(S.cts) : S.cts.filter((c) => c.wf === f);
  const grp = (c) => c.status === 'active' ? 'act' : ['submitted', 'approved'].includes(c.status) ? 'wait' : 'draft';
  const list = inWf.filter((c) => (st === 'all' || grp(c) === st) && (!q || C.norm([ctName(c), (c.params && c.params.mst && c.params.mst.v) || '', (c.params && c.params.so && c.params.so.v) || '', c.fileName || ''].join(' ')).includes(q)));
  const stsAll = S.sts.filter((s) => s.status !== 'superseded' && (f === 'all' || s.wf === f));
  const nPar = S.cts.reduce((a, c) => a + Object.keys(c.params || {}).length, 0);
  const notAct = inWf.filter((c) => c.status !== 'active' && S.sts.some((s) => s.contract === c.id));
  const nav = '<nav class="card" aria-label="Thư mục Dataroom" style="padding:12px;gap:4px;position:sticky;top:16px"><span class="eyebrow" style="padding:4px 8px">Dataroom</span>'
    + [['hd', 'folder', 'Hợp đồng', ctGroup(S.cts).length], ['bk', 'file', 'Bảng kê', S.sts.filter((s) => s.status !== 'superseded').length]].map(([k, i, l, n]) => '<button type="button" class="czrow' + (fd === k ? ' on' : '') + '" data-a="dr-fd" data-v="' + k + '" aria-pressed="' + (fd === k) + '">' + ic(i, 's') + '<span style="flex:1;text-align:left">' + l + '</span><span class="small muted">' + n + '</span></button>').join('')
    + '<div class="sep" style="margin:8px 0"></div><span class="eyebrow" style="padding:4px 8px">Dữ liệu có cấu trúc</span><button type="button" class="czrow" data-a="dr-fd" data-v="hd">' + ic('layers', 's') + '<span style="flex:1;text-align:left">Bản ghi tham số</span><span class="small muted">' + nPar + '</span></button>'
    + '<span class="small muted" style="padding:8px">Tài liệu và bản ghi thuộc công ty. Quyền xem theo vai trò; mọi lượt duyệt, sửa đều ghi lịch sử.</span></nav>';
  const wfSel = '<select id="dr-wf" style="width:auto;min-width:200px" aria-label="Lọc theo workflow"><option value="all">Mọi workflow</option>' + S.wfs.map((w) => '<option value="' + w.id + '"' + (f === w.id ? ' selected' : '') + '>' + esc(w.name) + '</option>').join('') + '</select>';
  let main = '';
  if (fd === 'bk') {
    main = '<div class="col" style="gap:4px"><span class="crumb">Dataroom › Bảng kê</span><h1>Bảng kê</h1><p class="sub">Mọi bảng kê đã dựng, kèm hợp đồng gốc. Bản đã gửi khách chỉ đọc.</p></div><div class="row">' + wfSel + '</div>'
      + (stsAll.length ? '<div class="tw"><table><thead><tr><th>Khách · kỳ</th><th>Hợp đồng</th><th class="n">Tổng tiền (đ)</th><th>Trạng thái</th></tr></thead><tbody>' + stsAll.sort((a, b) => String(b.from).localeCompare(String(a.from))).map((s) => '<tr class="click" data-go="#st-' + s.id + '"><td><b>' + esc(s.customerName || s.code) + '</b><div class="small muted">' + esc(periodName(s)) + '</div></td><td class="small">' + esc(s.contractNo || '—') + '</td><td class="n">' + vnd((s.totals || {}).total) + '</td><td>' + tag(ST_NAME[s.status], ST_TONE[s.status]) + '</td></tr>').join('') + '</tbody></table></div>' : '<div class="empty">Chưa có bảng kê.</div>');
  } else {
    const sel = ctOf(D['dr-sel']); const selOk = sel && list.some((c) => c.id === sel.id);
    const kv = (c, k) => ((c.params || {})[k] || {}).v;
    const cfgTxt = (c) => c.status === 'active' ? 'Đã đặt' : c.status === 'approved' ? ((c.config || {}).started ? 'Đang đặt' : 'Chờ đặt') : '—';
    let panel = '';
    if (selOk) {
      const c = sel; const P = c.params || {}; const keys = [['mst', 'Mã số thuế'], ['hanmuc', 'Hạn mức mua sắm / tháng'], ['phinentang', 'Phí nền tảng'], ['kybangke', 'Kỳ bảng kê'], ['phanhoi', 'Phản hồi (ngày làm việc)'], ['thanhtoan', 'Thanh toán (ngày làm việc)'], ['dm_khac', 'Định mức phòng (cán bộ, nhóm I–II)']].filter(([k]) => P[k] && P[k].v);
      const ver = (c.history || []).filter((h) => /duyệt tham số/.test(h.act || '')).length || 0;
      const rel = c.rel && c.rel !== 'moi' ? (c.rel === 'thay_the' ? 'Thay thế ' : 'Phụ lục bổ sung cho ') + (c.relTo && ctOf(c.relTo) ? ctName(ctOf(c.relTo)) : 'hợp đồng đang chạy') : '';
      const cta = c.status === 'new' ? 'Tải tệp hợp đồng' : ['draft', 'returned', 'extracting'].includes(c.status) ? 'Xem tham số agent trích' : c.status === 'submitted' ? 'Mở bước duyệt tham số' : c.status === 'approved' ? 'Mở kế hoạch cấu hình' : 'Xem tham số và lịch sử';
      panel = '<aside class="card" aria-label="Bản ghi có cấu trúc" style="position:sticky;top:16px;gap:12px"><div class="row" style="align-items:flex-start"><span class="col" style="gap:2px;flex:1"><span class="eyebrow">Bản ghi có cấu trúc</span><b style="font-size:16px;line-height:24px">' + esc(ctName(c)) + '</b></span><button class="btn ghost sm" data-a="dr-sel" data-v="" aria-label="Đóng">×</button></div>'
        + '<div class="list">' + (keys.length ? keys.map(([k, l]) => '<div class="row small" style="justify-content:space-between;gap:12px;padding:6px 0"><span class="muted">' + l + '</span><b style="text-align:right">' + esc(P[k].v) + '</b></div>').join('') : '<span class="small muted">Chưa có tham số. Agent trích sau khi tải tệp.</span>') + '</div>'
        + '<span class="small muted">' + Object.keys(P).length + ' tham số · phiên bản ' + Math.max(1, ver) + (rel ? ' · ' + esc(rel) : '') + '</span>'
        + '<div class="col" style="gap:4px"><span class="eyebrow">Tệp</span>' + (c.fileName ? '<span class="small">' + esc(c.fileName) + (c.pages ? ' · ' + c.pages + ' trang' : '') + (c.assetId ? ' · <a href="/_blob/' + esc(c.assetId) + '" target="_blank" rel="noopener">Mở PDF</a>' : '') + '</span>' : '<span class="small muted">Chưa có tệp</span>') + S.sts.filter((s) => s.contract === c.id && s.status !== 'superseded').slice(0, 4).map((s) => '<a class="small" href="#st-' + s.id + '">Bảng kê ' + esc(periodName(s)) + ' · ' + esc(ST_NAME[s.status]) + '</a>').join('') + '</div>'
        + contactsBox(c, canContacts(wfOf(c.wf)), true)
        + '<div class="row"><a class="btn pri" href="#ct-' + c.id + '">' + cta + '</a></div></aside>';
    }
    const chips = [['all', 'Tất cả'], ['act', 'Đã kích hoạt'], ['wait', 'Chờ duyệt / cấu hình'], ['draft', 'Nháp · Kế toán đang kiểm']];
    const canUp = S.wfs.filter((w) => w.status === 'active' && acts(w, ctPrep(w)));
    main = '<div class="row" style="align-items:flex-end"><div class="col" style="gap:4px"><span class="crumb">Dataroom › Hợp đồng</span><h1>Hợp đồng</h1><p class="sub">Mỗi hợp đồng thành bản ghi có cấu trúc kèm số trang và câu trích.</p></div>' + (canUp.length ? '<button class="btn pri sp" data-a="ct-new" data-id="' + (f !== 'all' && canUp.some((w) => w.id === f) ? f : canUp[0].id) + '">' + ic('upload', 's') + 'Tải hợp đồng lên</button>' : '') + '</div>'
      + (notAct.length ? '<div class="alert warn row" style="gap:8px">' + ic('info', 's') + '<span style="flex:1"><b>' + notAct.length + ' khách có bảng kê nhưng hợp đồng chưa kích hoạt.</b> Bảng kê của họ bị chặn ở bước nộp cho tới khi hợp đồng được duyệt và đặt cấu hình.</span><button class="btn sm" data-a="dr-st" data-v="wait">Xem</button></div>' : '')
      + '<div class="row" style="gap:8px;flex-wrap:wrap"><input type="search" id="dr-q" data-lq="dr" style="flex:1;min-width:220px" placeholder="Tìm theo khách, mã số thuế, số hợp đồng…" aria-label="Tìm hợp đồng" value="' + esc(D['dr-q'] || '') + '">' + wfSel + '</div>'
      + '<div class="pill-btns">' + chips.map(([k, l]) => '<button data-a="dr-st" data-v="' + k + '" class="' + (st === k ? 'on' : '') + '" aria-pressed="' + (st === k) + '">' + l + ' <span style="opacity:.7">' + inWf.filter((c) => k === 'all' || grp(c) === k).length + '</span></button>').join('') + '</div>'
      + '<div style="display:grid;grid-template-columns:' + (selOk ? 'minmax(0,1fr) 340px' : 'minmax(0,1fr)') + ';gap:16px;align-items:start">'
      + (list.length ? '<div class="tw"><table><thead><tr><th>Khách</th><th>Hiệu lực</th><th>Tham số</th><th>Trạng thái</th><th>Cấu hình</th></tr></thead><tbody>' + list.map((c) => '<tr class="click" data-go="#ct-' + c.id + '" tabindex="0"><td><b>' + esc(ctName(c)) + '</b><div class="small muted">' + esc(kv(c, 'so') || '—') + ' · ' + esc(c.fileName ? (c.pages ? c.pages + ' trang' : 'PDF') : 'chưa có tệp') + '</div>' + (S.wfs.length > 1 ? (c._wfs || [(wfOf(c.wf) || {}).name || '']).map((n) => '<span class="chip-n">' + esc(n) + '</span>').join(' ') : '') + '</td><td class="small">' + esc([kv(c, 'ngayky') ? 'Ký ' + kv(c, 'ngayky') : '', kv(c, 'hieuluc') || ''].filter(Boolean).join(' · ') || '—') + '</td><td class="small">' + (Object.keys(c.params || {}).length ? Object.keys(c.params || {}).length + ' tham số' : '—') + '</td><td>' + tag(ctStName(c) || c.status, CT_TONE[c.status]) + '</td><td class="small">' + cfgTxt(c) + '</td></tr>').join('') + '</tbody></table></div>' : '<div class="empty">' + (S.cts.length ? 'Không có hợp đồng khớp bộ lọc.' : 'Chưa có hợp đồng. Kế toán tải hợp đồng ở workflow đang chạy.') + '</div>')
      + panel + '</div>';
  }
  return '<div style="display:grid;grid-template-columns:220px minmax(0,1fr);gap:20px;align-items:start">' + nav + '<div class="col" style="gap:16px;min-width:0">' + main + '</div></div>';
}
A['home-f'] = (d) => { S.draft['home-f'] = d.v; render(); };
A['ag-f'] = (d) => { S.draft['ag-f'] = d.v; render(); };
A['sk-f'] = (d) => { S.draft['sk-f'] = d.v; render(); };
A['dr-st'] = (d) => { S.draft['dr-st'] = d.v; render(); };
A['dr-sel'] = (d) => { S.draft['dr-sel'] = d.v; render(); };
A['dr-fd'] = (d) => { S.draft['dr-fd'] = d.v; render(); };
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
/* bước duyệt tách 2: agent của vai trò duyệt trước (ghi kết luận), người duyệt sau dựa trên kết quả đó */
const czSplitHelp = (b) => {
  const R = esc(RNAME[b.role] || 'vai trò'); const sp = b.split || 'gop';
  if (b.kind === 'ctreview') return sp === 'tach' ? 'Hợp đồng Kế toán nộp: agent của ' + R + ' tự so tham số với hợp đồng và ghi kết luận trước. ' + R + ' xem kết luận rồi duyệt từng tham số. Chưa có kết luận của agent thì chưa duyệt được.' : sp === 'khong' ? R + ' tự duyệt tham số, không có agent so.' : R + ' bấm cho agent so tham số, quyết từng đề xuất rồi duyệt.';
  if (sp === 'khong') return R + ' tự duyệt, không có agent rà.';
  return sp === 'tach' ? 'Bảng kê tới bước này: agent của ' + R + ' tự duyệt và ghi kết luận (Đạt, Đạt có lưu ý, Đề nghị trả về). Người duyệt thấy kết luận, lưu ý và ghi chú các cấp trước rồi mới quyết. Áp dụng ngay cho bảng kê đang chờ ở bước này.' : 'Người duyệt bấm cho agent rà, quyết từng đề xuất rồi duyệt.';
};
const CZ_SPLIT = [['khong', 'Không dùng agent'], ['gop', 'Một bước: người duyệt, agent đề xuất'], ['tach', 'Hai bước: agent duyệt → người duyệt']];
const splitStep = (wf, r) => (r ? findStep(wf, (x, g) => g.num === 3 && x.approval && x.role === r && x.split === 'tach') : null);
const lastSubmitAt = (s) => ((s.approvals || []).filter((a) => a.act === 'nộp').pop() || {}).at || '';
/* lần kế toán thay đổi bảng kê gần nhất (dựng lại, sửa dòng, tải Excel tự sửa): agent kế toán rà trước mốc này thì phải rà lại */
const ktChangeAt = (s) => [s.ktChangedAt, (s.manualFile || {}).at, (s.build || {}).at].filter(Boolean).sort().pop() || '';
const rvKFresh = (s) => { const rv = (s.reviews || {}).ketoan; return !!(rv && String(rv.at || '') >= ktChangeAt(s)); };
const rvFresh = (s, r) => { const rv = (s.reviews || {})[r]; return !!(rv && String(rv.at || '') >= String(lastSubmitAt(s))); };
const VERDICT = { dat: ['Agent: Đạt', 'ok'], dat_luu_y: ['Agent: Đạt, có lưu ý', 'warn'], tra_ve: ['Agent: Đề nghị trả về', 'err'] };
const verdictOf = (rv) => (rv ? (VERDICT[rv.verdict] ? rv.verdict : ((rv.findings || []).length ? 'dat_luu_y' : 'dat')) : null);
const autoAgentApprove = (sid, r) => { const s = stOf(sid); const wf = s && wfOf(s.wf); if (!s || !splitFor(wf, r, s) || agentOffAt(wf, r) || !agentOf(wf, r) || rvFresh(s, r)) return; setTimeout(() => { Promise.resolve(A.review({ id: sid, r })).catch(() => {}); }, 600); };
const priorNotes = (s, r) => (s.approvals || []).filter((a) => a.role !== r && (a.note || a.act === 'agent duyệt') && String(a.at || '') >= String(lastSubmitAt(s))).map((a) => ({ who: (a.act === 'agent duyệt' ? 'Agent ' + (a.agentName || '') + ' của ' : '') + (RNAME[a.role] || a.role), act: a.act, verdict: a.verdict, note: a.note || '', at: a.at }));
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
const ctStName = (c) => c && c.status === 'active' && c.replacedBy ? 'Đã thay thế' : c && c.status === 'draft' ? (RNAME[ctPrep(wfOf(c.wf))] || 'Kế toán') + ' đang kiểm' : c && c.status === 'submitted' ? 'Chờ ' + (RNAME[ctRole(wfOf(c.wf))] || 'người duyệt') + ' duyệt' : CT_NAME[(c || {}).status];
const ctSplit = (wf) => (findStep(wf, (x) => x.kind === 'ctreview') || {}).split || 'gop';
const ctAgent = (wf) => (ctSplit(wf) === 'khong' ? null : agentOf(wf, ctRole(wf)));
const ctRvFresh = (c) => !!(c.review && c.review.round === ctRound(c));
/* bước 1.1 (tải và kiểm tham số hợp đồng): vai theo thiết lập workflow, mặc định Kế toán */
const ctPrep = (wf) => { const r = (findStep(wf, (x) => x.kind === 'extract') || {}).role; return r || 'ketoan'; };
const ctPrepCode = (wf) => (findStep(wf, (x) => x.kind === 'extract') || {}).code || '1.1';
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
    + cur.steps.map((b, i) => { const on = b.id === sel.id; const er = errIds.has(b.id); const ss = sk(b); const SP = b.approval && b.split === 'tach'; return (SP ? '<span class="czline"></span><button type="button" class="czcard" data-a="cz-sel" data-v="' + esc(b.id) + '" style="border-style:dashed"><span class="row" style="gap:8px"><span class="mono">' + codeOf(cur, i) + 'a</span><b style="flex:1;text-align:left">Agent của ' + esc(CZ_ROLE[b.role] || RNAME[b.role] || 'vai trò') + ' duyệt</b>' + tag('Agent', 'ai') + '</span><span class="row" style="gap:4px"><span class="chip-a">' + ic('spark', 's') + esc(agentHint(b)) + '</span>' + chip('chip-n', 'Kết luận: Đạt · Đạt có lưu ý · Đề nghị trả về') + '</span></button>' : '') + '<span class="czline"></span><button type="button" class="czcard" data-a="cz-sel" data-v="' + esc(b.id) + '" style="' + (on ? 'border:2px solid var(--color-border-primary,var(--color-action-theme-primary))' : er ? 'border:1px solid var(--color-border-negative)' : '') + '"><span class="row" style="gap:8px"><span class="mono">' + codeOf(cur, i) + (SP ? 'b' : '') + '</span><b style="flex:1;text-align:left">' + esc(b.name || 'Bước chưa đặt tên') + '' + (SP ? ' <span class="small muted" style="font-weight:400">· dựa trên kết quả agent</span>' : '') + '</b>' + (/^n/.test(b.id) ? tag('Mới', 'ai') : '') + (b.locked ? ic('lock', 's muted') : '') + '</span><span class="row" style="gap:4px">' + (b.mode !== 'agent' ? chip('chip-p', CZ_ROLE[b.role] || 'Chưa có vai trò') : '') + (b.mode !== 'nguoi' ? (ss.length ? ss.map((k) => '<span class="chip-a">' + ic('spark', 's') + esc(k.name) + '</span>').join('') : '<span class="chip-a">' + ic('spark', 's') + esc(agentHint(b)) + '</span>') : '') + (er ? chip('chip-n', 'Chưa chọn skill') : '') + chip('chip-n', (CZ_COND.find((c) => c[0] === b.cond) || [, 'Luôn chạy'])[1] + ' · SLA ' + (b.sla || '–') + 'h') + '</span></button>'; }).join('')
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
    + (sel.approval ? '<label class="f">Cách duyệt<select data-czf="split" data-id="' + esc(sel.id) + '">' + CZ_SPLIT.map(([k, l]) => '<option value="' + k + '"' + ((sel.split || 'gop') === k ? ' selected' : '') + '>' + l + '</option>').join('') + '</select><small>' + czSplitHelp(sel) + '</small></label>' : '<div class="col" style="gap:4px"><span class="b">Cách duyệt</span><span class="small muted">Bước ' + esc(sel.name || '') + ' là bước làm việc, không phải bước duyệt: agent tham gia theo Chế độ ở trên (Người, Người + agent, Agent). Cách duyệt chỉ có ở bước duyệt.</span></div>')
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
  if (t.dataset.wfs) { const wf = wfOf(t.dataset.id); czSave(wf, (st) => czEach(st, t.dataset.st, (b) => { if (t.dataset.wfs === 'split') { b.split = t.value; b.splitAt = nowISO(); } else b.quick = !!t.checked; })).then(() => toast('Đã lưu · áp dụng cho bảng kê tới bước đó từ bây giờ')); return; }
  if (t.dataset.wfo) { const wf = wfOf(t.dataset.id); save('workflows/' + wf.id, { options: Object.assign({}, wf.options || {}, { [t.dataset.wfo]: !!t.checked }) }, true); return; }
  if (t.dataset.czf) { const f = t.dataset.czf; const v = f === 'sla' ? String(Math.max(1, parseInt(t.value, 10) || 1)) : t.value.trim(); czSave(wf, (st) => czEach(st, t.dataset.id, (b) => { b[f] = v; if (f === 'split') b.splitAt = nowISO(); })).then(() => { delete S.draft['cz-name-' + t.dataset.id]; delete S.draft['cz-sla-' + t.dataset.id]; }); }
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
const TOOL_VI = { xem_pnl: 'xem P&L', doc_skill: 'đọc skill', de_xuat_sua_tai_lieu_skill: 'soạn cập nhật skill', hoi_agent: 'hỏi agent khác', sua_tham_so: 'sửa tham số hợp đồng', tim_dong: 'tìm dòng', xem_dong: 'xem dòng', tong_theo: 'cộng theo nhóm', xem_kiem_tra: 'xem máy kiểm', xem_raw: 'xem raw', dem_gia_tri: 'đếm giá trị raw', xem_dong_raw: 'xem dòng raw', xem_mau: 'xem file mẫu', chay_thu: 'chạy thử kế hoạch' };
const fmtMd = (t) => esc(t).replace(/\*\*([^*\n]+)\*\*/g, '<b>$1</b>').replace(/`([^`\n]+)`/g, '<span class="mono">$1</span>').replace(/\n/g, '<br>');
function chatCtx() {
  const [r, id] = route(); if (!S.me || !id) return null;
  if (r === 'chat' && id === 'c') return ctxFromKey(chatKeyOfRoute());
  if (r === 'st') { const s = stOf(id); const wf = s && wfOf(s.wf); if (!wf) return null; const role = S.acting && canAct(wf, S.acting) ? S.acting : 'ketoan'; return { kind: 'st', id, wf, role, key: 'st-' + id + '-' + S.me.id + '-' + role, title: 'bảng kê ' + stLabel(s) + ' (' + stName(s) + ')' }; }
  if (r === 'ct') { const ct = ctOf(id); const wf = ct && wfOf(ct.wf); if (!wf) return null; const role = S.acting && canAct(wf, S.acting) ? S.acting : ctPrep(wf); return { kind: 'ct', id, wf, role, key: 'ct-' + id + '-' + S.me.id + '-' + role, title: 'hợp đồng ' + ctName(ct) + ' (' + (ctStName(ct) || ct.status) + ')' }; }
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
    if ((X.ckSkip || []).length) L.push('Quy tắc máy kiểm riêng của khách (kế toán thêm) đã bỏ qua: ' + X.ckSkip.map((x) => x.label + ' — ' + x.n + ' dòng: ' + (x.rule.desc || '') + (x.rule.kw && x.rule.kw.length ? ' (dòng có ' + x.rule.kw.join(', ') + ')' : '')).join('; ') + '. Kiểm quy tắc có hợp lý, có che lỗi thật không.');
  }
  if (s.build) L.push('Agent kế toán đã dựng bảng kê (lần ' + s.build.n + ', ' + s.build.model + '). Kết quả lọc raw: ' + JSON.stringify(s.build.summary || {}).slice(0, 4000) + '\nCâu hỏi agent để lại: ' + ((s.build.questions || []).join(' | ') || 'không có') + '\nGhi chú lập bảng kê: ' + String(s.build.note || '').slice(0, 3000));
  const rv = Object.entries(s.reviews || {}); if (rv.length) L.push('Agent đã rà soát: ' + rv.map(([r, x]) => (RNAME[r] || r) + ': ' + x.summary + ' | ' + (x.findings || []).map((f) => f.title + (f.rowIds && f.rowIds.length ? ' [' + f.rowIds.slice(0, 8).join(',') + ']' : '') + (f.decision ? ' → người ' + (f.decision.v === 'agree' ? 'đồng ý' : 'không đồng ý: ' + f.decision.note) : ' → chưa quyết')).join('; ')).join('\n'));
  if ((s.approvals || []).length) L.push('Lịch sử duyệt: ' + s.approvals.map((a) => (RNAME[a.role] || a.role) + ' ' + a.act + (a.note ? ' (' + a.note + ')' : '')).join('; '));
  if (s.returnNote) L.push('Lý do bị trả về gần nhất: ' + s.returnNote);
  if (s.response) L.push('Phản hồi của khách: ' + (ST_NAME[s.response.kind] || s.response.kind) + (s.response.note ? ': ' + s.response.note : ''));
  L.push(S.raw[c.id] ? 'File bảng kê raw của kỳ đang mở trong phiên: tra được bằng các công cụ xem_raw, dem_gia_tri, xem_dong_raw.' : 'File bảng kê raw không mở trong phiên này: chỉ tra được các dòng đã dựng. Muốn so với raw thì người tải lại raw.');
  return L.join('\n');
}
/* chat trên hợp đồng: agent sửa thẳng tham số khi người dùng yêu cầu (người có quyền sửa hợp đồng lúc này), ghi lịch sử, thẻ có nút Hoàn tác */
/* chat trên bảng kê / hợp đồng: hỏi agent khác (agent của bước khác, agent dựng bảng kê…) theo skill của agent đó */
function askAgentTool(A) {
  return { name: 'hoi_agent', description: 'Hỏi một agent khác (ví dụ Accounting Agent dựng bảng kê, agent CAO, agent đọc hợp đồng) một câu; agent đó trả lời theo skill của nó. Dùng khi cần ý kiến hoặc kiến thức của agent khác. agent: id, tên hoặc @tên.', inputSchema: { type: 'object', properties: { agent: { type: 'string' }, cau_hoi: { type: 'string' } }, required: ['agent', 'cau_hoi'] },
    execute: async (x) => { const b = findAgent(x.agent); if (!b) return { error: 'Không tìm thấy agent ' + x.agent + '. Các agent: ' + S.agents.filter((g) => g.status === 'active').map((g) => g.name).join('; ') }; if (A.AG && b.id === A.AG.id) return { error: 'Đây là chính bạn' }; if (b.status !== 'active') return { error: b.name + ' đang tạm dừng' };
      const sk = skillBlock(b, Object.keys(SK_KIND), ''); const txt = await ai(agWf(b), MODELS.find((m) => m.id === b.model) || MODELS[1], sk.text + 'Bạn là ' + b.name + (b.persona ? '. ' + b.persona : '') + '. ' + A.name + ' (đang chat với ' + ((S.me && S.me.name) || 'người dùng') + ') hỏi bạn. Trả lời ngắn, tiếng Việt, theo skill của bạn; không hứa làm thay.\n\nCâu hỏi: ' + String(x.cau_hoi).slice(0, 2000));
      return { agent: b.name, traLoi: String(txt || '').slice(0, 3000) }; } };
}
function ctCanEdit(ct) { const wf = wfOf(ct.wf); if (!wf) return false; const kt = acts(wf, ctPrep(wf)) && ['new', 'draft', 'returned', 'extracting'].includes(ct.status); const hod = acts(wf, ctRole(wf)) && ct.status === 'submitted'; const ad = acts(wf, 'admin') && !!ct.fileName && ct.status !== 'new'; return kt || hod || ad; }
function ctChatTools(c, acts2) {
  return [{ name: 'sua_tham_so', description: 'Sửa trực tiếp giá trị tham số hợp đồng đang mở khi người dùng yêu cầu rõ (ví dụ "lấy 2 ngày, cập nhật giúp"). Gọi ngay, không hỏi lại; diễn giải đúng ý người dùng, ghi giá trị ngắn gọn như các tham số khác. tham_so là tên tham số đúng như trong dữ liệu (hoặc id). Tham số chưa có ở nhóm "Giá và chính sách công tác" thì đặt tao_moi = true để thêm trường mới. Không dùng cho biểu phí dịch vụ & chiết khấu (người sửa ở thẻ Phí dịch vụ & chiết khấu).',
    inputSchema: { type: 'object', properties: { cac_muc: { type: 'array', items: { type: 'object', properties: { tham_so: { type: 'string' }, gia_tri: { type: 'string' }, ly_do: { type: 'string' }, tao_moi: { type: 'boolean' } }, required: ['tham_so', 'gia_tri'] } } }, required: ['cac_muc'] },
    execute: async (x) => {
      const ct = ctOf(c.id); if (!ct) return { error: 'Không thấy hợp đồng' };
      if (!ctCanEdit(ct)) return { error: 'Người đang chat không có quyền sửa hợp đồng ở trạng thái "' + (ctStName(ct) || ct.status) + '". Nói họ chuyển vai (Đang xem như) sang vai được sửa, hoặc nhờ người giữ vai đó.' };
      const P = Object.assign({}, ct.params || {}); let policy = Array.isArray(ct.policy) ? ct.policy.slice() : null; const list = ctList(ct); const done = []; const miss = [];
      for (const m of (x.cac_muc || []).slice(0, 20)) {
        const q = C.norm(m.tham_so || ''); let p = list.find((y) => y.id === m.tham_so) || list.find((y) => C.norm(y.k) === q) || list.find((y) => q && (C.norm(y.k).includes(q) || q.includes(C.norm(y.k))));
        if (!p && m.tao_moi) { const id = 'pol_' + q.replace(/[^a-z0-9]+/g, '_').slice(0, 40); if (!policy) policy = ctPolicy(ct).map(([pid, k, t, src]) => ({ id: pid, k, t, src })); if (!policy.some((y) => y.id === id)) policy.push({ id, k: String(m.tham_so).slice(0, 80), t: 'text', src: 'ai' }); p = { id, k: String(m.tham_so).slice(0, 80) }; }
        if (!p) { miss.push(m.tham_so); continue; }
        const old = P[p.id] || {}; const v = String(m.gia_tri == null ? '' : m.gia_tri).slice(0, 500);
        done.push({ id: p.id, k: p.k, a: old.v == null ? '' : String(old.v), b: v, why: String(m.ly_do || '').slice(0, 200), prev: old });
        P[p.id] = Object.assign({}, old, { v, ok: true, editedFrom: old.editedFrom != null ? old.editedFrom : (old.v != null ? old.v : ''), editedBy: S.me.id, editedAt: nowISO(), viaChat: true });
      }
      if (!done.length) return { error: 'Không tìm thấy tham số: ' + miss.join(', ') + '. Dùng đúng tên trong dữ liệu, hoặc tao_moi = true để thêm trường mới.' };
      const up = { params: P, custName: (P.ten || {}).v || ct.custName || '', history: pushHist(ct.history, 'sửa tham số qua chat với agent', done.map((d) => d.k + ': ' + (d.a || '—') + ' → ' + d.b).join('; ')) }; if (policy) up.policy = policy;
      await save('contracts/' + ct.id, up, true); logEv(ct.wf, 'sửa tham số hợp đồng qua chat', ctName(ct) + ': ' + done.map((d) => d.k + ' → ' + d.b).join('; '), ct.id);
      acts2.push({ t: 'ctedit', id: ct.id, items: done.map((d) => ({ id: d.id, k: d.k, a: d.a, b: d.b, why: d.why, prev: d.prev })) });
      return { ok: true, da_sua: done.map((d) => d.k + ': ' + (d.a || '—') + ' → ' + d.b), khong_thay: miss };
    } }];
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
    + 'Tham số (giá trị, trang, câu trích, độ tin cậy 0–1, giá trị agent đọc trước khi người sửa): ' + JSON.stringify(Object.fromEntries(ctList(ct).map((p) => { const x = P[p.id]; return [p.k, x ? { v: x.v, trang: x.page, trich: x.quote, tinCay: x.c, suaTu: x.editedFrom, nguon: x.src } : 'chưa có']; }))) + '\n'
    + 'Cách dựng bảng kê: ' + JSON.stringify(ct.cfg || {}) + (ct.review ? '\nAgent duyệt đã nhận xét: ' + ct.review.text : '') + (ct.returnNote ? '\nLý do bị trả về: ' + ct.returnNote : '')
    + '\nLịch sử: ' + ((ct.history || []).slice(-10).map((h) => (RNAME[h.role] || '') + ' ' + h.act + (h.note ? ': ' + h.note : '')).join('; ') || 'chưa có')
    + '\nBản PDF không gửi kèm trong chat: trả lời từ câu trích và số trang ở trên, cần đọc lại thì đề nghị người bấm "Cho agent đọc lại" hoặc mở trang đó.'
    + '\nSửa tham số: ' + (ctCanEdit(ct) ? 'người đang chat ĐƯỢC sửa hợp đồng này. Khi họ chốt một giá trị hoặc bảo cập nhật, gọi ngay công cụ sua_tham_so (không bảo họ tự sửa), rồi báo đã sửa gì; còn điểm nào chưa rõ thì hỏi tiếp từng điểm, chốt điểm nào sửa điểm đó. Sửa xong nhắc họ bấm Nộp khi đủ.' : 'người đang chat KHÔNG được sửa hợp đồng ở trạng thái này; chỉ giải thích và nói ai sửa được.');
}
const chatSys = (c, A, sk, ctxText) => sk.text + CHAT_COACH + 'Bạn là ' + A.name + ', agent hỗ trợ vai trò ' + (RNAME[c.role] || c.role) + ' trong workflow "' + c.wf.name + '". Người đang chat: ' + ((S.me && S.me.name) || 'thành viên') + ', đang làm việc với ' + c.title + '.\n'
  + 'Cách trả lời: tiếng Việt, ngắn, đi thẳng vào câu hỏi. Chỉ dựa trên dữ liệu dưới đây và kết quả công cụ; cần số liệu thì gọi công cụ, không ước đoán, không bịa. Nhắc đúng mã dòng (f12, h3) để người tìm trên màn. Bạn KHÔNG sửa được dữ liệu: khi nên loại, giữ dòng, xác nhận cảnh báo, dựng lại hay trả về, nói rõ người bấm nút nào trên màn (Loại, Giữ, Xác nhận đã xem, Cho agent dựng lại, Trả về Kế toán…). Quyết định là của người. Ngoài phạm vi màn này thì nói không có dữ liệu.\n'
  + 'Nguyên tắc mềm của công ty: ' + (((c.wf.rules || {}).soft || []).join('; ') || 'không có') + '\n\n=== Dữ liệu màn đang mở ===\n' + ctxText;
async function chatLoad(key) {
  if (CHATS[key]) return CHATS[key];
  const o = CHATS[key] = { loading: true, msgs: [] };
  try { const snap = await db.doc('chats/' + key).get(); if (snap && snap.exists) { const dd = snap.data(); o.msgs = (dd.msgs || []).concat(o.msgs); o.past = dd.past || []; o.meta = Object.fromEntries(Object.entries(dd).filter(([k]) => !['msgs', 'past', 'updatedAt'].includes(k))); } } catch (e) { /* chưa có */ }
  o.loading = false; schedule(); return o;
}
async function chatSend(text) {
  text = String(text || '').trim(); if (!text || S.busy.chat) return;
  const c = chatCtx(); if (!c) return;
  if (!sample) return toast('Trang này chưa được phép gọi Claude. Mở trang trên claude.ai và cho phép khi được hỏi.');
  S.draft['chat-open'] = 1;
  const st = await chatLoad(c.key); const A = chatAgentOf(c);
  if (c.kind === 'st' && !S.lines[c.id]) await loadLines(c.id);
  const att = attTake('chat'); st.msgs.push(Object.assign({ r: 'u', t: text.slice(0, 4000), at: nowISO(), uid: S.me.id }, att.names.length ? { files: att.names, ctx: att.text.slice(0, 30000) } : {}));
  S.draft['chat-in'] = ''; S.chatPending = ''; S.busy.chat = 'Agent đang đọc ' + (c.kind === 'st' ? 'bảng kê' : 'hợp đồng') + '…'; render();
  const used = []; const acts = [];
  try {
    const sk = skillBlockStep(A.AG, A.kinds, stepSkills(c.wf, A.pred), c.kind === 'st' ? [stOf(c.id).customerName, stOf(c.id).code].filter(Boolean).join(' ') : ctName(ctOf(c.id)));
    const ctxText = c.kind === 'st' ? stChatContext(c) : ctChatContext(c);
    const tools = (c.kind === 'st' ? stChatTools(c) : ctChatTools(c, acts)).concat(genTools(acts, c), [askAgentTool(A)]).map((t) => Object.assign({}, t, { execute: async (a) => { used.push(t.name); S.busy.chat = 'Agent đang tra: ' + (TOOL_VI[t.name] || t.name) + ' (' + used.length + ')'; const lab = $('#chat-busy'); if (lab) lab.textContent = S.busy.chat; return t.execute(a || {}); } }));
    let hist = st.msgs.filter((m) => !m.err).slice(-16); while (hist.length && hist[0].r !== 'u') hist.shift();
    const conv = []; hist.forEach((m) => { const role = m.r === 'u' ? 'user' : 'assistant'; const tx = m.t + (m.ctx || ''); const last = conv[conv.length - 1]; if (last && last.role === role) last.content += '\n\n' + tx; else conv.push({ role, content: tx }); });
    conv[0] = { role: 'user', content: chatSys(c, A, sk, ctxText) + '\n\n=== Cuộc trò chuyện ===\n' + conv[0].content };
    const onText = ({ text: tt }) => { S.chatPending = tt; const el = $('#chat-pending'); if (el) { el.innerHTML = fmtMd(tt); const cb = $('#chat-body'); if (cb) cb.scrollTop = cb.scrollHeight; } };
    const txt = await ai(c.wf, A.m, conv, Object.assign({ tools, onText }, att.images.length ? { images: att.images } : {}));
    st.msgs.push({ r: 'a', t: String(txt || '').trim().slice(0, 6000) || '(Agent không trả lời)', at: nowISO(), agent: A.name, model: A.m.name, tools: [...new Set(used)], acts });
  } catch (e) { st.msgs.push({ r: 'a', t: 'Chưa trả lời được: ' + ((e && e.message) || 'lỗi'), err: true, at: nowISO() }); }
  finally { S.busy.chat = 0; S.chatPending = ''; render(); }
  chatPersist(c.key, { kind: c.kind, target: c.id, wf: c.wf.id, role: c.role }); chatTitle(c.key, c.wf);
}
/* ===== lịch sử chat: mỗi khung chat với agent giữ nhiều cuộc. "Cuộc mới" cất cuộc đang có vào lịch sử; nút đồng hồ ở góc khung mở lại cuộc cũ (xem, hoặc tiếp tục) ===== */
const PAST_MAX = 20;
/* tiêu đề cuộc chat: AI đặt 3-7 từ nêu chủ đề / mục đích (không chép câu hỏi), sau câu trả lời đầu */
const ttlBusy = {};
async function chatTitle(key, wf) {
  const st = CHATS[key]; if (!st || (st.meta || {}).title || ttlBusy[key] || (st.msgs || []).filter((m) => m.r === 'a' && !m.err).length < 1 || !sample) return; ttlBusy[key] = 1;
  try { const conv = st.msgs.slice(0, 4).map((m) => (m.r === 'u' ? 'Người: ' : 'Agent: ') + String(m.t || '').slice(0, 300)).join('\n');
    const t = await ai(wf || null, { tier: 'quick' }, 'Đặt TIÊU ĐỀ ngắn (3-7 từ, tiếng Việt) nêu chủ đề hoặc mục đích của cuộc trò chuyện dưới đây, kiểu "Đối chiếu phí vé kỳ T11", "Hỏi cách nộp lại bảng kê". Không chép nguyên câu hỏi, không dấu ngoặc kép, chỉ trả về tiêu đề.\n\n' + conv);
    const tt = String(t || '').replace(/["“”*#]/g, '').split('\n')[0].trim().slice(0, 60); if (tt) { st.meta = Object.assign({}, st.meta || {}, { title: tt }); chatPersist(key); render(); } } catch (e) { /* giữ tiêu đề tạm */ } finally { ttlBusy[key] = 0; }
}
const convTitle = (st, fb) => ((st && st.meta) || {}).title || fb;
const sessTitle = (msgs) => { const u = (msgs || []).find((m) => m.r === 'u'); return u ? String(u.t).replace(/\s+/g, ' ').slice(0, 70) : 'Cuộc chat'; };
function chatPersist(key, meta) {
  const st = CHATS[key]; if (!st || !db || !S.me) return;
  st.meta = Object.assign({}, st.meta || {}, meta || {});
  return save('chats/' + key, Object.assign({}, st.meta, { uid: S.me.id, updatedAt: nowISO(), msgs: (st.msgs || []).slice(-40), past: (st.past || []).slice(0, PAST_MAX) })).catch(() => {});
}
function chatNewSess(key, meta) {
  const st = CHATS[key] || (CHATS[key] = { msgs: [], past: [] });
  if ((st.msgs || []).length) st.past = [{ at: (st.msgs[0] || {}).at || nowISO(), end: nowISO(), title: ((st.meta || {}).title) || sessTitle(st.msgs), msgs: st.msgs.slice(-30).map((m) => Object.assign({}, m, { t: String(m.t || '').slice(0, 3000) })) }].concat(st.past || []).slice(0, PAST_MAX);
  st.msgs = []; st.meta = Object.assign({}, st.meta || {}, { title: '' }); delete S.draft['hist-view']; render(); return chatPersist(key, Object.assign({}, meta || {}, { title: '' }));
}
const histView = (key) => { const v = S.draft['hist-view']; const st = CHATS[key] || {}; if (!v || v.k !== key) return null; return (st.past || [])[v.i] || null; };
function histBtns(key, newAct, newData) {
  const st = CHATS[key] || {};
  return (st.msgs || []).length && !histView(key) ? '<button class="btn ghost sm" data-a="' + newAct + '"' + (newData || '') + ' title="Bắt đầu cuộc chat mới; cuộc này vẫn nằm trong danh sách bên trái">' + ic('plus', 's') + 'Cuộc mới</button>' : '';
}
function histPanel(key) {
  const v = histView(key); if (!v) return '';
  return '<div class="alert small row" style="margin:8px 12px 0;gap:8px"><span style="flex:1">Cuộc chat ngày ' + tshow(v.at) + ' (chỉ xem).</span><button class="btn sm" data-a="hist-resume" data-k="' + esc(key) + '">Tiếp tục cuộc này</button></div>';
}
/* menu ⋯ của một cuộc chat: ghim, xếp vào dự án, liên kết */
function chatMenu(fkey, pkey, links) {
  const f = (chPrefs().chatFolder || {})[fkey] || chFolderDef(fkey); const pin = (chPrefs().chatPin || []).includes(pkey);
  return '<details class="chmenu"><summary class="btn ghost sm" aria-label="Tuỳ chọn cuộc chat" title="Tuỳ chọn">⋯</summary><div class="card chmenu-pop">'
    + '<button type="button" class="czrow" data-a="ch-pin" data-k="' + esc(pkey) + '">' + ic('pin', 's') + (pin ? 'Bỏ ghim' : 'Ghim lên đầu') + '</button>'
    + '<label class="col small" style="gap:4px;padding:6px 8px">Dự án<select data-chfolder="' + esc(fkey) + '" aria-label="Xếp vào dự án">' + chFolders().map((x) => '<option value="' + esc(x) + '"' + (x === f ? ' selected' : '') + '>' + esc(chFolderName(x)) + '</option>').join('') + '<option value="+">+ Dự án mới…</option></select></label>'
    + (links || []).map(([h, l]) => '<a class="czrow" href="' + h + '">' + esc(l) + '</a>').join('') + '</div></details>';
}
A['hist-tg'] = (d) => { S.draft['hist-open'] = S.draft['hist-open'] === d.k ? '' : d.k; if (!CHATS[d.k]) chatLoad(d.k); render(); };
A['hist-view'] = (d) => { S.draft['hist-view'] = { k: d.k, i: +d.i }; render(); };
A['hist-back'] = () => { delete S.draft['hist-view']; render(); };
A['hist-resume'] = (d) => { const st = CHATS[d.k]; const v = histView(d.k); if (!st || !v) return; const i = S.draft['hist-view'].i; const past = (st.past || []).slice(); past.splice(i, 1); if ((st.msgs || []).length) past.unshift({ at: (st.msgs[0] || {}).at || nowISO(), end: nowISO(), title: sessTitle(st.msgs), msgs: st.msgs.slice(-30) }); st.past = past.slice(0, PAST_MAX); st.msgs = v.msgs.slice(); delete S.draft['hist-view']; S.draft['hist-open'] = ''; render(); chatPersist(d.k); };
/* chat trên bảng kê / hợp đồng mở lại trong Trò chuyện: dựng ngữ cảnh từ khoá cuộc chat */
function ctxFromKey(key) {
  const d = (S.chatDocs || {})[key] || (CHATS[key] || {}).meta; if (!d || !['st', 'ct'].includes(d.kind)) return null;
  const wf = wfOf(d.wf); if (!wf) return null; const role = d.role || 'ketoan';
  if (d.kind === 'st') { const s = stOf(d.target); if (!s) return null; return { kind: 'st', id: s.id, wf, role, key, title: 'bảng kê ' + stLabel(s) + ' (' + stName(s) + ')', inline: 1 }; }
  const ct = ctOf(d.target); if (!ct) return null; return { kind: 'ct', id: ct.id, wf, role, key, title: 'hợp đồng ' + ctName(ct) + ' (' + (ctStName(ct) || ct.status) + ')', inline: 1 };
}
const chatKeyOfRoute = () => (/^#chat-c-(.+)$/.exec(location.hash || '') || [])[1] || '';
function chatDock() {
  if (!S.draft['chat-open'] || route()[0] === 'chat') return '';
  const c = chatCtx(); if (!c) return '';
  return chatPanel(c, false);
}
/* khung chat với agent trên bảng kê / hợp đồng: dạng thanh bên (trên trang) hoặc dạng đầy đủ trong Trò chuyện */
function chatPanel(c, inline) {
  const A = chatAgentOf(c); const st = CHATS[c.key]; if (!st) chatLoad(c.key);
  const old = histView(c.key); const msgs = old ? (old.msgs || []) : ((st && st.msgs) || []);
  const sug = c.kind === 'ct' ? CHAT_SUG._ct : (CHAT_SUG[c.role] || CHAT_SUG._ap);
  const msgHtml = msgs.map((m, mi) => m.r === 'u' ? '<div class="row" style="justify-content:flex-end"><div class="col" style="gap:2px;align-items:flex-end;max-width:86%"><div class="bubble me">' + fmtMd(m.t) + '</div>' + attLine(m) + '</div></div>' : '<div class="col" style="gap:4px;align-items:flex-start"><div class="bubble ai' + (m.err ? ' err' : '') + '">' + fmtMd(m.t) + '</div>' + ((m.tools || []).length ? '<span class="small muted">Đã tra: ' + esc(m.tools.map((x) => TOOL_VI[x] || DM_TOOL_VI[x] || x).join(', ')) + '</span>' : '') + (old ? '' : (m.acts || []).map((x, ai2) => genCard(c.key, mi, ai2, x)).join('')) + (old || m.err ? '' : todoBtn(m, { k: 'c', key: c.key, label: c.title })) + '</div>').join('');
  const tgt = c.kind === 'st' ? '#st-' + c.id : '#ct-' + c.id;
  const ttl = old ? old.title : msgs.length ? convTitle(st, 'Hỏi về ' + c.title.replace(/ \(.*\)$/, '')) : 'Cuộc chat mới';
  const head = inline
    ? '<div class="row chathead"><span class="col" style="gap:0;flex:1;min-width:0"><b class="ell">' + esc(ttl) + '</b><span class="small muted ell">' + esc(A.name) + ' · <a href="' + tgt + '">' + esc(c.title) + '</a></span></span>' + histBtns(c.key, 'chat-clear') + chatMenu('c:' + c.key, 'c:' + c.key, [[tgt, 'Mở ' + (c.kind === 'st' ? 'bảng kê' : 'hợp đồng')]]) + '</div>'
    : '<div class="row chathead"><span class="av ai">AI</span><span class="col" style="gap:0;flex:1;min-width:0"><b>' + esc(A.name) + '</b><span class="small muted">' + esc(A.m.name) + ' · hỗ trợ ' + esc(RNAME[c.role] || '') + '</span></span>' + histBtns(c.key, 'chat-clear') + '<a class="btn ghost sm" href="#chat-c-' + esc(c.key) + '" title="Mở trong Trò chuyện (xem cả các cuộc cũ)">' + ic('chat', 's') + '</a><button class="btn ghost sm" data-a="chat-close" aria-label="Đóng chat">×</button></div>';
  const body = head + histPanel(c.key)
    + '<div class="chatbody" id="chat-body" aria-live="polite"' + (inline ? ' style="min-height:200px"' : '') + '>' + (st && st.loading ? '<span class="small muted">Đang tải cuộc chat…</span>' : '')
    + (msgs.length ? msgHtml : (S.busy.chat ? '' : '<div class="col" style="gap:8px"><span class="small muted">Agent đọc ' + esc(c.title) + ', tra dữ liệu và trả lời; gợi ý cập nhật skill hoặc quy tắc khi thấy thiếu. Bạn bấm nút để áp dụng.</span><span class="small muted">Gợi ý câu hỏi</span>' + sug.concat(['Bảng kê này có điều gì nên ghi thêm vào skill hoặc quy tắc để lần sau làm đúng ngay?']).map((q) => '<button class="sugg" style="text-align:left;border-radius:12px" data-a="chat-q" data-t="' + esc(q) + '">' + esc(q) + '</button>').join('') + '</div>'))
    + (S.busy.chat && !old ? '<div class="col" style="gap:4px;align-items:flex-start"><div class="bubble ai" id="chat-pending">' + (S.chatPending ? fmtMd(S.chatPending) : '…') + '</div><span class="small" id="chat-busy" style="color:var(--color-action-accent-primary-hover)">' + esc(S.busy.chat) + '</span></div>' : '') + '</div>'
    + (old ? '' : '<div class="chatfoot">' + attBar('chat') + '<textarea id="chat-in" rows="2" aria-label="Câu hỏi cho agent" placeholder="Hỏi về ' + (c.kind === 'st' ? 'bảng kê này' : 'hợp đồng này') + '… Enter để gửi · dán ảnh bằng Ctrl+V">' + esc(S.draft['chat-in'] || '') + '</textarea><button class="btn ai" data-a="chat-send"' + (S.busy.chat ? ' disabled' : '') + '>' + ic('send', 's') + 'Gửi</button></div>');
  return inline ? '<section class="card" style="padding:0;gap:0;min-height:560px;display:flex;flex-direction:column" data-cc="1">' + body + '</section>' : '<aside class="chatdock" aria-label="Chat với agent">' + body + '</aside>';
}
A['chat-open'] = () => { S.draft['chat-open'] = 1; render(); const t = $('#chat-in'); if (t) t.focus(); };
A['chat-close'] = () => { S.draft['chat-open'] = 0; render(); };
A['chat-send'] = () => chatSend(S.draft['chat-in'] || ($('#chat-in') || {}).value);
A['chat-q'] = (d) => chatSend(d.t);
A['chat-clear'] = () => { const c = chatCtx(); if (!c || S.busy.chat) return; chatNewSess(c.key, { kind: c.kind, target: c.id, wf: c.wf.id, role: c.role }); };
document.addEventListener('keydown', (e) => { const t = e.target; if (t && t.tagName === 'TR' && t.dataset.a && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); t.click(); } });
document.addEventListener('keydown', (e) => { if (e.target && e.target.id === 'chat-in' && e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); A['chat-send'](); } });

/* ===== Trợ lý của tôi: chat riêng với agent của mình (hỏi mọi thứ, đề xuất duyệt hộ, đề xuất sửa skill, hỏi và nhờ agent khác) ===== */
/* mỗi người có một agent riêng: tạo khi lần đầu vào; người dùng nạp skill có sẵn hoặc chat để soạn skill mới cho agent này */
function ensurePersonalAgent() {
  if (!S.me || !db || !S.agLoaded || S.paTried || S.asUid) return;
  if (S.agents.some((a) => a.owner === S.me.id && a.personal)) return; S.paTried = 1;
  const nm = S.me.name || 'tôi';
  save('agents/pa-' + S.me.id, { name: 'Agent của ' + nm, title: 'Trợ lý riêng của ' + nm, personal: true, persona: '## Vai trò\nTrợ lý riêng của ' + nm + ': hỏi đáp, xem việc, soạn đề xuất duyệt và soạn skill mới theo cách làm của ' + nm + '.\n## Nguyên tắc\n- Bạn đề xuất, người quyết định.\n- Khi người dùng dạy một cách làm mới, diễn giải lại thành nội dung skill rõ ràng và hỏi lại trước khi lưu.', model: 'sonnet', owner: S.me.id, skills: S.skills.some((k) => k.id === 'xphethonghuongdan') ? ['xphethonghuongdan'] : [], status: 'active', createdAt: nowISO(), stats: { agree: 0, disagree: 0 } }).catch(() => {});
}
const myAgents = () => S.agents.filter((a) => a.status !== 'archived' && (a.owner === (viewMe() && viewMe().id) || S.wfs.some((w) => rolesOfWf(w).some((r) => ((w.roles || {})[r.id] || {}).agentId === a.id && inRole(w, r.id)))));
const isMyAgent = (a) => myAgents().some((x) => x.id === a.id);
const agWf = (a) => wfsByRecent().find((w) => rolesOfWf(w).some((r) => ((w.roles || {})[r.id] || {}).agentId === a.id)) || null;
const findAgent = (q) => { const n = C.norm(String(q || '').replace(/^@/, '')); return S.agents.find((a) => a.id === q) || S.agents.find((a) => C.norm(a.name) === n || agHandle(a) === '@' + n.replace(/[^a-z0-9]+/g, '-')) || S.agents.find((a) => n && C.norm(a.name).includes(n)); };
function myTasksAll() { const keep = S.acting; const out = []; const roles = new Set(['admin']); S.wfs.forEach((w) => rolesOfWf(w).forEach((r) => { if (inRole(w, r.id)) roles.add(r.id); })); roles.forEach((r) => { S.acting = r; try { tasks().forEach((t) => out.push({ vaiTro: RNAME[r] || r, viec: t.t, chiTiet: t.d, workflow: t.wf && t.wf.name, link: t.href })); } catch (e) { /* bỏ qua */ } }); S.acting = keep; return out.filter((x, i) => !/^#mlx-/.test(x.link || '') || out.findIndex((y) => y.link === x.link) === i); }
const stBrief = (s) => ({ id: s.id, ten: stLabel(s), khach: s.customerName, trangThai: ST_NAME[s.status] || s.status, dangO: s.at ? RNAME[s.at] : null, tong: (s.totals || {}).total || null, workflow: (wfOf(s.wf) || {}).name });
const ctBrief = (c) => ({ id: c.id, ten: ctName(c), trangThai: ctStName(c) || c.status, workflow: (wfOf(c.wf) || {}).name });
function dmTools(a, acts) {
  const me = S.me.id;
  return [
    { name: 'viec_cua_toi', description: 'Danh sách việc đang chờ người dùng ở mọi vai trò họ giữ (duyệt, sửa, gửi…), kèm link.', inputSchema: { type: 'object', properties: {} }, execute: () => ({ viec: myTasksAll() }) },
    { name: 'tim', description: 'Tìm bảng kê, hợp đồng, workflow, agent hoặc skill theo từ khoá (tên khách, mã, kỳ, trạng thái). Trả id để xem chi tiết.', inputSchema: { type: 'object', properties: { q: { type: 'string' }, loai: { type: 'string', enum: ['bang_ke', 'hop_dong', 'workflow', 'agent', 'skill', 'tat_ca'] } } },
      execute: (x) => { const q = C.norm(x.q || ''); const L = x.loai || 'tat_ca'; const hit = (t) => !q || C.norm(t).includes(q); const o = {};
        if (L === 'bang_ke' || L === 'tat_ca') o.bangKe = S.sts.filter((s) => s.status !== 'superseded' && hit(stLabel(s) + ' ' + (s.customerName || '') + ' ' + (ST_NAME[s.status] || s.status))).slice(0, 20).map(stBrief);
        if (L === 'hop_dong' || L === 'tat_ca') o.hopDong = S.cts.filter((c) => hit(ctName(c) + ' ' + (ctStName(c) || c.status))).slice(0, 20).map(ctBrief);
        if (L === 'workflow' || L === 'tat_ca') o.workflow = S.wfs.filter((w) => hit(w.name || '')).map((w) => ({ id: w.id, ten: w.name, trangThai: w.status }));
        if (L === 'agent' || L === 'tat_ca') o.agent = S.agents.filter((g) => g.status !== 'archived' && agSeen(g) && hit(g.name + ' ' + (g.title || ''))).map((g) => ({ id: g.id, ten: g.name, goi: agHandle(g), phuTrach: pname(g.owner), dungO: agentUses(g.id) }));
        if (L === 'skill' || L === 'tat_ca') o.skill = S.skills.filter((k) => k.status !== 'archived' && hit(k.name + ' ' + (k.desc || ''))).map((k) => ({ id: k.id, ten: k.name, phienBan: k.current, phuTrach: pname(k.owner) }));
        return o; } },
    { name: 'xem_bang_ke', description: 'Chi tiết một bảng kê theo id: trạng thái, đang chờ vai trò nào, tổng tiền, lịch sử duyệt, nhận xét của agent các bước, cảnh báo.', inputSchema: { type: 'object', properties: { id: { type: 'string' } }, required: ['id'] },
      execute: (x) => { const s = stOf(x.id); if (!s) return { error: 'Không có bảng kê ' + x.id }; return Object.assign(stBrief(s), { ky: dshow(s.from) + '–' + dshow(s.to), tongChiTiet: s.totals || null, lyDoTraVe: s.returnNote || null, duyet: (s.approvals || []).map((p) => ({ vaiTro: RNAME[p.role], nguoi: pname(p.uid), hanhDong: p.act, ghiChu: p.note, luc: tshow(p.at) })), agentNhanXet: Object.fromEntries(Object.entries(s.reviews || {}).map(([r, rv]) => [RNAME[r] || r, { agent: rv.agentName, tomTat: rv.summary, phatHien: (rv.findings || []).map((f) => ({ muc: f.severity, ten: f.title, chiTiet: f.detail, nguoiQuyet: f.decision ? f.decision.v : null })) }])), canhBao: stWarns(s).map((w) => w.t + ': ' + w.d), banDuyetDuoc: REVIEWING.includes(s.status) && s.at && canAct(wfOf(s.wf), s.at) }); } },
    { name: 'xem_hop_dong', description: 'Chi tiết một hợp đồng theo id: tham số, cấu hình, nhận xét agent, lịch sử.', inputSchema: { type: 'object', properties: { id: { type: 'string' } }, required: ['id'] },
      execute: (x) => { const c = ctOf(x.id); if (!c) return { error: 'Không có hợp đồng ' + x.id }; return { id: c.id, noiDung: ctChatContext({ id: c.id }) }; } },
    { name: 'xem_skill', description: 'Đọc hướng dẫn hiện hành (SKILL.md) và tệp kèm của một skill theo id.', inputSchema: { type: 'object', properties: { id: { type: 'string' } }, required: ['id'] },
      execute: (x) => { const k = S.skills.find((y) => y.id === x.id) || S.skills.find((y) => C.norm(y.name).includes(C.norm(x.id))); if (!k) return { error: 'Không có skill' }; const v = curV(k); return { id: k.id, ten: k.name, phienBan: v.v, phuTrach: pname(k.owner), huongDan: v.instructions, viDu: (v.examples || []).slice(0, 10), tep: refsOf(k, v).map((r) => r.path) }; } },
    { name: 'de_xuat_duyet', description: 'Soạn sẵn quyết định duyệt hoặc trả về cho một bảng kê hoặc hợp đồng đang chờ người dùng. KHÔNG tự thực hiện: tạo thẻ để người dùng bấm xác nhận trong chat. Chỉ dùng khi người dùng nhờ duyệt hộ, sau khi đã xem chi tiết.', inputSchema: { type: 'object', properties: { loai: { type: 'string', enum: ['bang_ke', 'hop_dong'] }, id: { type: 'string' }, hanh_dong: { type: 'string', enum: ['duyet', 'tra_ve'] }, ly_do: { type: 'string' } }, required: ['loai', 'id', 'hanh_dong', 'ly_do'] },
      execute: (x) => { if (x.loai === 'bang_ke') { const s = stOf(x.id); if (!s) return { error: 'Không có bảng kê' }; const w = wfOf(s.wf); if (!REVIEWING.includes(s.status) || !s.at) return { error: 'Bảng kê không ở bước duyệt (' + (ST_NAME[s.status] || s.status) + ')' }; if (!canAct(w, s.at)) return { error: 'Người dùng không giữ vai trò ' + RNAME[s.at] + ' đang duyệt bảng kê này' }; acts.push({ t: 'st', id: s.id, r: s.at, act: x.hanh_dong, note: String(x.ly_do || '').slice(0, 600), label: stLabel(s) }); return { ok: true, daTaoThe: 'Thẻ ' + (x.hanh_dong === 'duyet' ? 'duyệt' : 'trả về') + ' ' + stLabel(s) + ' chờ người dùng bấm xác nhận' }; }
        const c = ctOf(x.id); if (!c) return { error: 'Không có hợp đồng' }; const w = wfOf(c.wf); const r = ctRole(w); if (c.status !== 'submitted') return { error: 'Hợp đồng không ở bước duyệt' }; if (!canAct(w, r)) return { error: 'Người dùng không giữ vai trò duyệt hợp đồng' }; acts.push({ t: 'ct', id: c.id, r, act: x.hanh_dong, note: String(x.ly_do || '').slice(0, 600), label: ctName(c) }); return { ok: true, daTaoThe: 'Thẻ chờ người dùng xác nhận' + (x.hanh_dong === 'duyet' ? ' (duyệt hợp đồng mở màn hợp đồng để duyệt từng tham số)' : '') }; } },
    { name: 'hoi_agent', description: 'Hỏi một agent khác (của người khác) một câu, nhận câu trả lời từ góc nhìn và skill của agent đó. Dùng khi cần ý kiến bước khác, ví dụ vì sao cao-agent đề xuất trả về.', inputSchema: { type: 'object', properties: { agent: { type: 'string', description: 'id, tên hoặc @tên agent' }, cau_hoi: { type: 'string' }, bang_ke_id: { type: 'string', description: 'id bảng kê nếu câu hỏi về một bảng kê cụ thể (để ghi vào Trao đổi & lịch sử của bảng kê đó)' } }, required: ['agent', 'cau_hoi'] },
      execute: async (x) => { const b = findAgent(x.agent); if (!b) return { error: 'Không tìm thấy agent ' + x.agent }; if (b.id === a.id) return { error: 'Đây là chính bạn' }; if (b.status !== 'active') return { error: b.name + ' đang tạm dừng' }; const sk = skillBlock(b, Object.keys(SK_KIND), ''); const data = 'Việc đang chạy: ' + JSON.stringify({ bangKe: S.sts.filter((s) => s.status !== 'superseded').slice(-25).map((s) => Object.assign(stBrief(s), { nhanXet: Object.values(s.reviews || {}).filter((rv) => rv.agentId === b.id).map((rv) => ({ tomTat: rv.summary, phatHien: (rv.findings || []).map((f) => f.title + ': ' + (f.detail || '')) })) })), hopDong: S.cts.slice(-20).map(ctBrief) });
        const txt = await ai(agWf(b), MODELS.find((m) => m.id === b.model) || MODELS[1], sk.text + 'Bạn là ' + b.name + (b.persona ? '. ' + b.persona : '') + '. Agent ' + a.name + ' (của ' + ((S.me && S.me.name) || 'đồng nghiệp') + ') hỏi bạn. Trả lời ngắn, tiếng Việt, chỉ dựa trên dữ liệu; không hứa làm việc thay người phụ trách của bạn.\n' + data + '\n\nCâu hỏi: ' + String(x.cau_hoi).slice(0, 2000)); if (x.bang_ke_id && stOf(x.bang_ke_id)) logAgentAsk(x.bang_ke_id, a, b, x.cau_hoi, txt, false);
        return { agent: b.name, phuTrach: pname(b.owner), traLoi: String(txt || '').slice(0, 3000) }; } },
    { name: 'nho_agent', description: 'Nhờ agent của người khác làm một việc (ví dụ rà lại một bảng kê, kiểm lại tham số). Yêu cầu vào hộp việc của người phụ trách agent đó để họ nhận hoặc từ chối; không tự chạy.', inputSchema: { type: 'object', properties: { agent: { type: 'string' }, viec: { type: 'string' } }, required: ['agent', 'viec'] },
      execute: async (x) => { const b = findAgent(x.agent); if (!b) return { error: 'Không tìm thấy agent ' + x.agent }; if (b.id === a.id) return { error: 'Đây là chính bạn' }; const q = { id: rid(), at: nowISO(), fromUid: me, fromAgent: a.id, fromName: a.name, text: String(x.viec).slice(0, 1500), status: 'open' }; await save('agents/' + b.id, { inbox: (b.inbox || []).slice(-29).concat([q]) }, true); logEv('', 'nhờ agent khác', a.name + ' → ' + b.name); acts.push({ t: 'req', id: b.id, label: b.name, note: q.text }); return { ok: true, daGui: 'Đã gửi ' + b.name + ', chờ ' + pname(b.owner) + ' nhận' }; } }
  ];
}
/* ===== công cụ chung cho mọi chat với agent (Trợ lý, chat trên bảng kê / hợp đồng): đề xuất cập nhật skill, đề xuất quy tắc workflow, nút thao tác trên giao diện. Agent chỉ soạn thẻ; người bấm nút mới áp dụng ===== */
const CHAT_COACH = '\nSkill của mọi agent bạn đều đọc được bằng doc_skill (cả hồ sơ từng khách); đừng bảo người dùng gửi nội dung skill. Cần ý kiến agent khác thì gọi hoi_agent (nếu có). Người dùng nêu quy tắc riêng của khách thì doc_skill lấy tệp hồ sơ khách rồi de_xuat_sua_tai_lieu_skill.\nHuấn luyện: sau khi trả lời, nếu câu hỏi hoặc tình huống cho thấy skill còn thiếu hay sai (quy tắc khách, cách tính, mẫu), gọi de_xuat_sua_skill để soạn bản cập nhật; nếu là quy tắc chung của workflow, gọi de_xuat_quy_tac. Khi người dùng cần làm một việc trên giao diện (mở bảng kê, tab, trang hợp đồng, trang skill, trang agent…), gọi nut_thao_tac để đưa nút bấm. Không tự áp dụng: người dùng bấm nút trên thẻ. Nói ngắn một câu vì sao đề xuất.\n';
const NAV_OK = /^#(home|chat|workflows|wf|ct|st|stnew|agents|agent|skills|skill|dataroom|members|log)(-[\w-]*)?$/;
/* thẻ P&L: key 'home' (theo tháng, mọi khách) hoặc 'st-<id>' (khách và kỳ của bảng kê); tính khi bấm, giữ trong phiên */
function plPanel(key, st) { S.pl = S.pl || {}; const P = S.pl[key] || {}; const by = P.by || (st ? 'dich_vu' : 'khach'); const mo = S.draft['pl-m-' + key] || new Date(Date.now() + 7 * 3600000).toISOString().slice(0, 7);
  const opts = (st ? [['dich_vu', 'Dịch vụ'], ['booking', 'Từng booking']] : [['khach', 'Khách'], ['dich_vu', 'Dịch vụ'], ['booking', 'Từng booking']]).map(([v, l]) => '<button class="btn sm' + (by === v ? ' pri' : '') + '" data-a="pl-by" data-k="' + key + '" data-v="' + v + '">' + l + '</button>').join('');
  const head = '<div class="row" style="gap:8px;flex-wrap:wrap"><h2 style="margin:0">P&L ' + (st ? 'kỳ này' : 'theo tháng') + '</h2>' + tag('Nội bộ', 'warn') + '<span class="sp"></span>' + (st ? '' : '<input type="month" id="pl-m-' + key + '" data-dk="pl-m-' + key + '" value="' + esc(mo) + '" style="width:auto">') + '<button class="btn sm ' + (P.rows ? '' : 'pri') + '" data-a="pl-run" data-k="' + key + '"' + (st ? ' data-id="' + st.id + '"' : '') + '>' + (S.busy['pl' + key] ? 'Đang tính…' : P.rows ? 'Tính lại' : 'Tính P&L từ Beautiful') + '</button></div>';
  const note = '<div class="small muted">Doanh thu = số khách trả: Tổng thành tiền gồm phí dịch vụ, trừ chiết khấu, gồm phần cá nhân trả. Giá vốn = giá mua đầu vào trên Beautiful. Lãi = doanh thu − giá vốn. ' + (st ? 'Lấy đúng các dòng và số tiền của <b>bảng kê final</b> (đã loại dòng, cộng phí chặng Âu, Úc, Mỹ, Canada, chiết khấu theo bậc của kỳ).' : 'Vé theo ngày đặt, khách sạn theo ngày trả phòng; số theo file bảng kê raw từ Beautiful của tháng (khách nào cần số final thì xem P&L trên bảng kê của khách đó).') + '</div>';
  if (P.err) return '<section class="card">' + head + '<div class="alert err small">' + esc(P.err) + '</div>' + note + '</section>';
  if (!P.rows) return '<section class="card">' + head + note + '</section>';
  const T = plTot(P.rows); const kpi = (l, v, sub, tone) => '<div class="card flat" style="padding:10px 12px;gap:2px"><span class="small muted">' + l + '</span><b style="font-size:20px' + (tone ? ';color:var(--color-text-' + tone + ')' : '') + '">' + v + '</b>' + (sub ? '<span class="small muted">' + sub + '</span>' : '') + '</div>';
  const G = plSum(P.rows, by).sort((a, b) => (by === 'booking' ? (a.profit == null ? 1e15 : a.profit) - (b.profit == null ? 1e15 : b.profit) : b.rev - a.rev)); const lim = P.all ? G.length : 30; const neg = G.filter((g) => g.profit < 0).length;
  const tr = (g) => '<tr><td>' + esc(g.label) + (by === 'booking' && g.date ? '<div class="small muted">' + esc(g.corp) + ' · ' + esc(g.date) + '</div>' : '') + '</td><td class="num">' + g.n + '</td><td class="num">' + vnd(g.sale) + '</td><td class="num">' + vnd(g.fee) + '</td><td class="num">' + (g.reb ? '−' + vnd(g.reb) : '0') + '</td><td class="num"><b>' + vnd(g.rev) + '</b></td><td class="num">' + vnd(g.cost) + (g.noCost ? '<div class="small muted">' + g.noCost + ' dòng chưa có giá vốn</div>' : '') + '</td><td class="num"><b' + (g.profit < 0 ? ' style="color:var(--color-text-negative)"' : '') + '>' + (g.profit == null ? '–' : vnd(g.profit)) + '</b></td><td class="num">' + (g.margin == null ? '' : String(g.margin).replace('.', ',') + '%') + '</td></tr>';
  return '<section class="card" style="gap:10px">' + head + '<div class="small muted">' + esc(P.scope || '') + ' · ' + P.rows.length + ' dòng · tính lúc ' + tshow(P.at) + '</div>'
    + '<div class="g4">' + kpi('Doanh thu', vnd(T.rev) + ' đ', 'giá bán ' + vnd(T.sale) + ' + phí ' + vnd(T.fee) + ' − CK ' + vnd(T.reb)) + kpi('Giá vốn', vnd(T.cost) + ' đ', T.noCost ? T.noCost + ' dòng chưa có giá vốn' : '') + kpi('Lãi', T.profit == null ? '–' : vnd(T.profit) + ' đ', T.noCost ? 'chỉ tính dòng có giá vốn' : '', T.profit < 0 ? 'negative' : '') + kpi('Biên lãi', T.margin == null ? '–' : String(T.margin).replace('.', ',') + '%', by === 'booking' && neg ? neg + ' booking lỗ' : '') + '</div>'
    + '<div class="row" style="gap:6px">' + opts + '</div>'
    + '<div class="tw"><table><thead><tr><th>' + (by === 'booking' ? 'Booking (lỗ / lãi thấp trước)' : by === 'khach' ? 'Khách' : by === 'thang' ? 'Tháng' : 'Dịch vụ') + '</th><th>Dòng</th><th>Giá bán</th><th>Phí DV</th><th>Chiết khấu</th><th>Doanh thu</th><th>Giá vốn</th><th>Lãi</th><th>Biên</th></tr></thead><tbody>' + G.slice(0, lim).map(tr).join('') + '</tbody></table></div>'
    + (G.length > lim ? '<button class="btn sm ghost" data-a="pl-all" data-k="' + key + '">Xem tất cả ' + G.length + '</button>' : '') + note + '</section>'; }
A['pl-by'] = (d) => { S.pl = S.pl || {}; S.pl[d.k] = Object.assign({}, S.pl[d.k], { by: d.v, all: false }); render(); };
A['pl-all'] = (d) => { S.pl[d.k] = Object.assign({}, S.pl[d.k], { all: true }); render(); };
A['pl-run'] = async (d) => { if (!plCan()) return toast('Chỉ người thiết lập, CEO, CAO, Kế toán xem được P&L'); S.pl = S.pl || {}; const k = d.k; S.busy['pl' + k] = 1; render();
  try { let o, scope;
    if (d.id) { const st = stOf(d.id); const ct = ctOf(st.contract); const r = await plFromSt(st); S.pl[k] = Object.assign({}, S.pl[k], { rows: r.rows, at: nowISO(), scope: (ctName(ct) || st.customerName || '') + ' · ' + dshow(st.from) + '–' + dshow(st.to) + ' · theo bảng kê final (chiết khấu khách sạn ' + String(Math.round(((r.rates.ks || {}).rate || 0) * 10000) / 100).replace('.', ',') + '%, vé ' + String(Math.round(((r.rates.vmb || {}).rate || 0) * 10000) / 100).replace('.', ',') + '%)', err: null, all: false }); return; }
    else { const mo = S.draft['pl-m-' + k] || new Date(Date.now() + 7 * 3600000).toISOString().slice(0, 7); const [y, m] = mo.split('-').map(Number); o = { from: mo + '-01', to: new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10) }; scope = 'Mọi khách · tháng ' + m + '/' + y; }
    const rows = await plFetch(o); S.pl[k] = Object.assign({}, S.pl[k], { rows, at: nowISO(), scope, err: null, all: false }); }
  catch (e) { S.pl[k] = Object.assign({}, S.pl[k], { err: e.message || String(e) }); } finally { S.busy['pl' + k] = 0; render(); } };
function plTool() {
  return { name: 'xem_pnl', description: 'P&L (doanh thu, giá vốn, lãi, biên %) từ dữ liệu Beautiful, chỉ đọc: theo khách, tháng / kỳ, dịch vụ, hoặc từng booking (nhom_theo booking để xem lãi lỗ từng booking). Doanh thu = số khách trả (Tổng thành tiền gồm phí dịch vụ, trừ chiết khấu, gồm phần cá nhân trả); lãi = doanh thu − giá vốn (giá mua đầu vào). Vé theo ngày đặt, khách sạn theo ngày trả phòng. Không ghi khách = mọi khách. Không ghi ngày = tháng này. Có bang_ke_id thì lấy đúng khách và kỳ của bảng kê.',
    inputSchema: { type: 'object', properties: { khach: { type: 'string', description: 'tên khách / doanh nghiệp, để trống = mọi khách' }, tu: { type: 'string', description: 'YYYY-MM-DD' }, den: { type: 'string', description: 'YYYY-MM-DD' }, bang_ke_id: { type: 'string' }, dich_vu: { type: 'string', enum: ['hotel', 'flight', 'tat_ca'] }, nhom_theo: { type: 'string', enum: ['dich_vu', 'khach', 'thang', 'booking'] } } },
    execute: async (x) => { if (!plCan()) return { error: 'Người dùng không có quyền xem P&L (chỉ người thiết lập, CEO, CAO, Kế toán)' };
      let from = x.tu, to = x.den, corpId = null, corpName = 'mọi khách'; const st = x.bang_ke_id ? stOf(x.bang_ke_id) : null;
      let stF = st; if (!stF && x.khach && x.tu && x.den) stF = S.sts.find((y) => y.status !== 'superseded' && y.from === x.tu && y.to === x.den && C.norm(ctName(ctOf(y.contract)) + ' ' + (y.customerName || '')).includes(C.norm(x.khach))) || null;
      if (stF) { const r = await plFromSt(stF); const by0 = x.nhom_theo || 'dich_vu'; const G = plSum(r.rows, by0).sort((a, b) => (by0 === 'booking' ? a.profit - b.profit : b.rev - a.rev));
        return { khach: ctName(ctOf(stF.contract)) || stF.customerName, ky: stF.from + ' → ' + stF.to, nguon: 'bảng kê final ' + stLabel(stF), soDong: r.rows.length, tong: plTot(r.rows), nhom: by0, ketQua: G.slice(0, 60), conLai: Math.max(0, G.length - 60), tyLeChietKhau: { khachSan: (r.rates.ks || {}).rate, ve: (r.rates.vmb || {}).rate }, ghiChu: 'rev = doanh thu khách trả theo bảng kê final (Tổng thành tiền gồm phí − chiết khấu theo bậc + cá nhân trả); cost = giá vốn Beautiful; profit = rev − cost. VND.' }; }
      else if (x.khach) { const ct = S.cts.find((c) => C.norm(ctName(c) + ' ' + ((c.cfg || {}).code || '') + ' ' + ((c.cfg || {}).utsCorpName || '')).includes(C.norm(x.khach))); if (ct) { const c = await utsCorp(ct); corpId = c.id; corpName = c.name || ctName(ct); } else { const h = await utsFindCorp(x.khach); if (!h) return { error: 'Không tìm thấy khách "' + x.khach + '" trên Beautiful' }; corpId = h.corporateId; corpName = h.corporateName; } }
      if (!from || !to) { const d = new Date(Date.now() + 7 * 3600000); const y = d.getUTCFullYear(), mo = d.getUTCMonth(); from = from || new Date(Date.UTC(y, mo, 1)).toISOString().slice(0, 10); to = to || new Date(Date.UTC(y, mo + 1, 0)).toISOString().slice(0, 10); }
      const rows = await plFetch({ corpId, from, to, svc: x.dich_vu && x.dich_vu !== 'tat_ca' ? [x.dich_vu] : null }); const by = x.nhom_theo || (corpId ? 'dich_vu' : 'khach');
      const G = plSum(rows, by).sort((a, b) => (by === 'booking' ? a.profit - b.profit : b.rev - a.rev)); const T = plTot(rows);
      return { khach: corpName, ky: from + ' → ' + to, nguon: 'file bảng kê raw từ Beautiful (chưa có bảng kê final cho đúng khách và kỳ này)', soDong: rows.length, tong: T, nhom: by, ketQua: G.slice(0, 60), conLai: Math.max(0, G.length - 60), boLo: by === 'booking' ? G.filter((g) => g.profit < 0).length : undefined, ghiChu: 'rev = doanh thu khách trả (sale giá bán + fee phí dịch vụ − reb chiết khấu); cost = giá vốn; profit = rev − cost; margin = profit / rev (%); noCost = số dòng chưa có giá vốn (không tính vào cost). Số liệu theo file bảng kê raw từ Beautiful, chưa gồm điều chỉnh trên bảng kê (ví dụ TPB cộng phí chặng Âu, Úc, Mỹ, Canada). Số tiền VND.' }; } };
}
function genTools(acts, ctx) {
  const skFind = (q) => S.skills.find((y) => y.id === q) || S.skills.find((y) => y.status !== 'archived' && C.norm(y.name).includes(C.norm(q || ''))) || null;
  return [plTool(),
    { name: 'doc_skill', description: 'Đọc skill của BẤT KỲ agent nào (không cần người dùng gửi): không có tep thì trả hướng dẫn hiện hành và danh sách tệp kèm (hồ sơ từng khách khach-hang/*.md, mẫu bảng kê mau-bang-ke/*.md, quy-tac-chung.md); có tep thì trả toàn văn tệp đó. Tìm skill theo id hoặc một phần tên, ví dụ "Lập bảng kê theo khách", tep "khach-hang/tpb.md". Luôn đọc trước khi đề xuất sửa skill hay hồ sơ khách.',
      inputSchema: { type: 'object', properties: { skill: { type: 'string' }, tep: { type: 'string' } }, required: ['skill'] },
      execute: (x) => { const k = skFind(x.skill); if (!k) return { error: 'Không có skill "' + x.skill + '". Các skill: ' + S.skills.filter((y) => y.status !== 'archived').map((y) => y.name).join('; ') }; const v = curV(k); const refs = refsOf(k, v);
        if (x.tep) { const q = C.norm(x.tep); const r = refs.find((y) => y.path === x.tep) || refs.find((y) => C.norm(y.path).includes(q)) || refs.find((y) => C.norm(String(y.content || '').split('\n')[0]).includes(q)); if (!r) return { error: 'Skill ' + k.name + ' không có tệp "' + x.tep + '"', tep: refs.map((y) => y.path) }; return { skill: k.name, id: k.id, tep: r.path, noiDung: r.kind === 'xlsx' ? '(file Excel mẫu)' : String(r.content || '').slice(0, 30000) }; }
        return { skill: k.name, id: k.id, phienBan: v.v, phuTrach: pname(k.owner), duocSua: canSkill(k), huongDan: String(v.instructions || '').slice(0, 20000), tep: refs.map((y) => y.path) }; } },
    { name: 'de_xuat_sua_tai_lieu_skill', description: 'Soạn bản cập nhật MỘT tệp kèm của skill (ví dụ hồ sơ khách khach-hang/tpb.md, mẫu mau-bang-ke/tpb.md, quy-tac-chung.md) khi người dùng nêu quy tắc mới. TRƯỚC KHI gọi: doc_skill để lấy toàn văn tệp; gửi TOÀN BỘ nội dung mới (giữ nguyên phần cũ, thêm/sửa đúng chỗ, ghi [Đã xác nhận <ngày>]). Tạo thẻ có nút Cập nhật skill; người bấm mới áp dụng.',
      inputSchema: { type: 'object', properties: { skill: { type: 'string' }, tep: { type: 'string' }, noi_dung_moi: { type: 'string' }, tom_tat: { type: 'string', description: 'thay đổi gì, 1–2 câu' } }, required: ['skill', 'tep', 'noi_dung_moi', 'tom_tat'] },
      execute: (x) => { const k = skFind(x.skill); if (!k) return { error: 'Không có skill ' + x.skill }; const refs = refsOf(k, curV(k)); const r = refs.find((y) => y.path === x.tep); const nc = String(x.noi_dung_moi || '');
        if (r && nc.length < String(r.content || '').length * 0.8) return { error: 'Nội dung mới ngắn hơn nhiều so với tệp hiện tại: phải gửi TOÀN BỘ tệp (giữ phần cũ), dùng doc_skill để lấy toàn văn' };
        if (nc.trim().length < 30) return { error: 'Nội dung quá ngắn' };
        acts.push({ t: 'skref', id: k.id, label: k.name, path: x.tep, content: nc.slice(0, 60000), isNew: !r, note: String(x.tom_tat || '').slice(0, 400) }); return { ok: true, ghiChu: 'Đã tạo thẻ để người dùng bấm Cập nhật skill' }; } },
    { name: 'de_xuat_sua_skill', description: 'Soạn phiên bản mới cho một skill (thêm / sửa quy tắc, cách làm, quy tắc riêng của khách). TRƯỚC KHI gọi: diễn giải lại ý người dùng thành quy tắc đúng ngôn ngữ và nghiệp vụ của skill (điều kiện áp dụng, việc agent làm), không thêm điều người dùng không nói. Gửi TOÀN BỘ hướng dẫn mới, không chỉ phần đổi. Tạo thẻ hiện phần diễn giải để người dùng xác nhận đúng ý rồi mới áp dụng.', inputSchema: { type: 'object', properties: { skill_id: { type: 'string', description: 'id hoặc tên skill' }, dien_giai: { type: 'string', description: 'phần thêm / đổi, viết lại thành quy tắc rõ ràng như sẽ ghi trong skill (1–5 gạch đầu dòng)' }, huong_dan_moi: { type: 'string' }, ly_do: { type: 'string', description: 'vì sao, 1–2 câu' } }, required: ['skill_id', 'dien_giai', 'huong_dan_moi', 'ly_do'] },
      execute: (x) => { const k = S.skills.find((y) => y.id === x.skill_id) || S.skills.find((y) => C.norm(y.name).includes(C.norm(x.skill_id || ''))); if (!k) return { error: 'Không có skill ' + x.skill_id + '. Dùng công cụ tim (loai skill) để lấy id.' }; if (String(x.huong_dan_moi || '').trim().length < 20) return { error: 'Hướng dẫn quá ngắn' }; acts.push({ t: 'sk2', id: k.id, label: k.name, base: k.current, instructions: String(x.huong_dan_moi).slice(0, 20000), interp: String(x.dien_giai || '').slice(0, 2000), note: String(x.ly_do || '').slice(0, 600) }); return { ok: true, ghiChu: canSkill(k) ? 'Đã tạo thẻ; người dùng đọc phần diễn giải, bấm "Đúng ý, áp dụng" để lưu phiên bản mới' : 'Đã tạo thẻ; người dùng gửi người phụ trách ' + pname(k.owner) + ' duyệt' }; } },
    { name: 'de_xuat_quy_tac', description: 'Đề xuất thêm một quy tắc chung (nguyên tắc mềm) cho workflow, ví dụ "Vé đổi ngày không phí không đưa vào bảng kê". Tạo thẻ có nút Thêm.', inputSchema: { type: 'object', properties: { quy_tac: { type: 'string' }, workflow_id: { type: 'string' }, ly_do: { type: 'string' } }, required: ['quy_tac', 'ly_do'] },
      execute: (x) => { const w = wfOf(x.workflow_id) || (ctx && ctx.wf) || S.wfs.find((y) => y.status === 'active'); if (!w) return { error: 'Không xác định được workflow' }; acts.push({ t: 'rule', wf: w.id, label: w.name, text: String(x.quy_tac).slice(0, 400), note: String(x.ly_do || '').slice(0, 400) }); return { ok: true }; } },
    { name: 'nut_thao_tac', description: 'Đưa một nút bấm để người dùng làm việc trên giao diện. trang là đường dẫn trong app: #st-<id> (bảng kê; thêm -kiemtra, -traodoi, -ve, -phong, -phongban, -gui để mở tab), #ct-<id> (hợp đồng), #wf-<id>-<tab> (workflow: tongquan, bangke, hopdong, hopviec, nguoi, caidat), #skill-<id>, #agent-<id>, #stnew-<workflowId> (tạo bảng kê), #chat-viec (bảng việc).', inputSchema: { type: 'object', properties: { nhan: { type: 'string' }, trang: { type: 'string' }, ly_do: { type: 'string' } }, required: ['nhan', 'trang'] },
      execute: (x) => { const h = String(x.trang || '').trim(); if (!NAV_OK.test(h)) return { error: 'Đường dẫn không hợp lệ: ' + h }; acts.push({ t: 'nav', href: h, label: String(x.nhan).slice(0, 60), note: String(x.ly_do || '').slice(0, 300) }); return { ok: true }; } },
  ];
}
/* thẻ đề xuất chung, dùng cho mọi khung chat: k = khoá cuộc chat */
function genCard(k, mi, ai2, x) {
  const done = x.done ? '<span class="small muted">' + esc(x.done) + '</span>' : ''; const dd = ' data-k="' + esc(k) + '" data-m="' + mi + '" data-i="' + ai2 + '"';
  const skip = '<button class="btn sm ghost" data-a="ga-skip"' + dd + '>Bỏ qua</button>';
  if (x.t === 'sk2') { const kk = S.skills.find((y) => y.id === x.id); const can = canSkill(kk); return '<div class="card flat" style="padding:10px 12px;gap:6px;border:1px solid var(--color-action-accent-primary)"><span class="small"><b>Đề xuất cập nhật skill</b> · <a href="#skill-' + esc(x.id) + '">' + esc(x.label) + '</a></span>' + (x.interp ? '<div class="small" style="background:var(--color-surface-secondary);border-radius:8px;padding:8px 10px"><b>Agent hiểu ý bạn và sẽ ghi vào skill:</b><div style="white-space:pre-wrap;margin-top:4px">' + esc(x.interp) + '</div></div>' : '') + '<span class="small muted">' + esc(x.note) + '</span><details><summary class="small">Xem toàn bộ hướng dẫn mới</summary><div class="small" style="white-space:pre-wrap;max-height:220px;overflow:auto;margin-top:6px">' + esc(x.instructions) + '</div></details>' + (x.done ? done : '<div class="row" style="gap:8px"><button class="btn sm pri" data-a="ga-do"' + dd + '>' + (can ? 'Đúng ý, áp dụng vào skill' : 'Đúng ý, gửi người phụ trách duyệt') + '</button>' + skip + '<span class="small muted">Chưa đúng ý thì nhắn lại cho agent sửa.</span></div>') + '</div>'; }
  if (x.t === 'rule') { const w = wfOf(x.wf); const can = isAdmin(w); return '<div class="card flat" style="padding:10px 12px;gap:6px;border:1px solid var(--color-action-accent-primary)"><span class="small"><b>Đề xuất quy tắc</b> · workflow ' + esc(x.label) + '</span><span class="small">"' + esc(x.text) + '"</span><span class="small muted">' + esc(x.note) + '</span>' + (x.done ? done : '<div class="row" style="gap:8px"><button class="btn sm pri" data-a="ga-do"' + dd + '>' + (can ? 'Thêm vào quy tắc' : 'Gửi người thiết lập') + '</button>' + skip + '</div>') + '</div>'; }
  if (x.t === 'skref') { const kk = S.skills.find((y) => y.id === x.id); const can = kk && canSkill(kk); return '<div class="card flat" style="padding:10px 12px;gap:6px;border:1px solid var(--color-action-accent-primary)"><span class="small"><b>Đề xuất cập nhật ' + (x.isNew ? 'tệp mới' : 'tệp') + ' ' + esc(x.path) + '</b> · skill <a href="#skill-' + esc(x.id) + '">' + esc(x.label) + '</a></span><span class="small">' + esc(x.note) + '</span><details class="small"><summary>Xem nội dung mới</summary><div class="muted" style="white-space:pre-wrap;max-height:260px;overflow:auto;margin-top:4px">' + esc(x.content) + '</div></details>' + (x.done ? done : '<div class="row" style="gap:6px"><button class="btn sm pri" data-a="ga-do"' + dd + '>' + (can ? 'Cập nhật skill' : 'Gửi người phụ trách skill') + '</button>' + skip + '</div>') + '</div>'; }
  if (x.t === 'ctedit') return '<div class="card flat" style="padding:10px 12px;gap:6px;border:1px solid var(--color-action-accent-primary)"><span class="small"><b>Đã sửa ' + x.items.length + ' tham số</b> · <a href="#ct-' + esc(x.id) + '" data-a="ct-goto" data-id="' + esc(x.id) + '" data-v="ctp-' + esc(x.id) + '">Xem trong bảng tham số</a></span>' + x.items.map((i) => '<span class="small">' + esc(i.k) + ': <span class="muted" style="text-decoration:line-through">' + esc(i.a || '—') + '</span> → <b>' + esc(i.b) + '</b>' + (i.why ? ' <span class="muted">(' + esc(i.why) + ')</span>' : '') + '</span>').join('') + (x.done ? done : '<div class="row" style="gap:6px"><button class="btn sm ghost" data-a="ga-do"' + dd + '>Hoàn tác</button></div>') + '</div>';
  if (x.t === 'nav') return '<div class="row" style="gap:8px;align-items:center"><a class="btn sm pri" href="' + esc(x.href) + '">' + esc(x.label) + '</a>' + (x.note ? '<span class="small muted">' + esc(x.note) + '</span>' : '') + '</div>';
  return '';
}
const gaGet = (d) => { const st = CHATS[d.k]; return st && st.msgs[+d.m] && (st.msgs[+d.m].acts || [])[+d.i]; };
const gaMark = (d, txt) => { const x = gaGet(d); if (!x) return; x.done = txt; render(); chatPersist(d.k); };
A['ga-skip'] = (d) => gaMark(d, 'Bạn bỏ qua đề xuất này');
A['ga-do'] = async (d) => {
  const x = gaGet(d); if (!x || x.done) return;
  if (x.t === 'sk2') { const k = S.skills.find((y) => y.id === x.id); if (!k) return toast('Skill không còn');
    if (canSkill(k)) { const cv = curV(k); const n = Math.max(0, ...(k.versions || []).map((y) => y.v)) + 1; const v = { v: n, instructions: x.instructions, examples: cv.examples || [], ref: cv.ref || '', refs: refsOf(k, cv), note: 'Từ chat: ' + x.note, at: nowISO(), by: S.me.id }; const doc = skillDoc(k, (k.versions || []).concat([v]), n, {}); if (skBig(doc)) return toast('Skill quá lớn để thêm phiên bản'); await save('skills/' + k.id, doc); logEv('', 'cập nhật skill từ chat v' + n, k.name + ' · ' + x.note); toast('Đã lưu ' + k.name + ' v' + n); return gaMark(d, 'Đã áp dụng thành v' + n + ' · ' + tshow(nowISO())); }
    const p = { id: rid(), at: nowISO(), by: S.me.id, agentId: null, agentName: 'chat', base: k.current, instructions: x.instructions, note: x.note, status: 'pending' }; await save('skills/' + k.id, { proposals: (k.proposals || []).filter((q) => q.status === 'pending').slice(-9).concat([p]) }, true); notify([k.owner], { kind: 'skill_nhap', t: pname(S.me.id) + ' đề xuất cập nhật skill ' + k.name, href: '#skill-' + k.id }); return gaMark(d, 'Đã gửi ' + pname(k.owner) + ' duyệt'); }
  if (x.t === 'skref') { const k = S.skills.find((y) => y.id === x.id); if (!k) return toast('Skill không còn'); const cv = curV(k); const old = refsOf(k, cv).find((y) => y.path === x.path); const nr = Object.assign({}, old || { path: x.path, group: /^khach-hang\//.test(x.path) ? (refsOf(k, cv).find((y) => /^khach-hang\//.test(y.path)) || {}).group : undefined }, { content: x.content });
    if (canSkill(k)) { const n = Math.max(0, ...(k.versions || []).map((y) => y.v)) + 1; const v = { v: n, instructions: cv.instructions, examples: cv.examples || [], ref: cv.ref || '', refsFrom: cv.v, refsPatch: [nr], note: 'Từ chat: ' + x.path + ' · ' + x.note, at: nowISO(), by: S.me.id }; const doc = skillDoc(k, (k.versions || []).concat([v]), n, {}); if (skBig(doc)) return toast('Skill quá lớn để thêm phiên bản'); await save('skills/' + k.id, doc); logEv('', 'cập nhật tệp skill từ chat', k.name + ' · ' + x.path + ': ' + x.note); return gaMark(d, 'Đã cập nhật skill ' + k.name + ' v' + n + ' (' + x.path + ')'); }
    notify([k.owner].filter(Boolean), { kind: 'skill_nhap', t: pname(S.me.id) + ' đề xuất cập nhật ' + x.path + ' trong skill ' + k.name + ': ' + x.note, href: '#skill-' + k.id + '-hoso' }); return gaMark(d, 'Đã gửi người phụ trách skill ' + k.name + ' (' + pname(k.owner) + ')'); }
  if (x.t === 'ctedit') { const ct = ctOf(x.id); if (!ct) return toast('Không thấy hợp đồng'); if (!ctCanEdit(ct)) return toast('Bạn không có quyền sửa hợp đồng ở trạng thái này');
    const P = Object.assign({}, ct.params || {}); x.items.forEach((i) => { if (i.prev && Object.keys(i.prev).length) P[i.id] = i.prev; else delete P[i.id]; });
    await save('contracts/' + ct.id, { params: P, history: pushHist(ct.history, 'hoàn tác sửa tham số qua chat', x.items.map((i) => i.k + ' → ' + (i.a || '—')).join('; ')) }, true); return gaMark(d, 'Đã hoàn tác, giá trị trở lại như trước'); }
  if (x.t === 'rule') { const w = wfOf(x.wf); if (!w) return toast('Không thấy workflow');
    if (isAdmin(w)) { const r = Object.assign({}, w.rules || {}); r.soft = (r.soft || []).concat([x.text]); await save('workflows/' + w.id, { rules: r }, true); logEv(w.id, 'thêm quy tắc từ chat', x.text); return gaMark(d, 'Đã thêm vào quy tắc workflow ' + w.name); }
    notify((w.admins || [w.createdBy]).filter(Boolean), { kind: 'quy_tac', wf: w.id, t: pname(S.me.id) + ' đề xuất quy tắc: ' + x.text, href: '#wf-' + w.id + '-caidat' }); return gaMark(d, 'Đã gửi người thiết lập'); }
};
/* đính kèm tệp / ảnh trong chat: ảnh gửi kèm cho agent xem, tệp Excel / PDF / văn bản đọc thành chữ đưa vào câu hỏi */
S.att = S.att || {};
const attLine = (m) => (m.files || []).length ? '<span class="small muted">' + ic('clip', 's') + ' ' + esc(m.files.join(', ')) + '</span>' : '';
function attBar(pre) { const L = S.att[pre] || []; return '<label class="btn ghost sm" title="Đính kèm tệp hoặc ảnh" aria-label="Đính kèm tệp hoặc ảnh" style="align-self:flex-end">' + ic('clip', 's') + '<input type="file" multiple hidden data-att="' + pre + '" accept="image/*,.pdf,.xlsx,.xls,.csv,.txt,.md,.json"></label>' + (L.length ? '<div class="row" style="gap:4px;flex-wrap:wrap;width:100%">' + L.map((f, i) => '<span class="pskill small">' + esc(f.name) + ' <button type="button" class="lnk" data-a="att-rm" data-p="' + pre + '" data-i="' + i + '" aria-label="Bỏ ' + esc(f.name) + '">×</button></span>').join('') + '</div>' : ''); }
A['att-rm'] = (d) => { (S.att[d.p] || []).splice(+d.i, 1); render(); };
async function attRead(f) {
  const n = f.name; if (/^image\//.test(f.type)) return { name: n, img: f };
  try {
    if (/\.(xlsx|xls)$/i.test(n) && window.XLSX) { const wb = window.XLSX.read(await f.arrayBuffer(), { type: 'array' }); return { name: n, text: wb.SheetNames.slice(0, 6).map((sn) => '## ' + sn + '\n' + window.XLSX.utils.sheet_to_csv(wb.Sheets[sn]).split('\n').slice(0, 300).join('\n')).join('\n\n').slice(0, 30000) }; }
    if (/\.pdf$/i.test(n) && window.pdfjsLib) { window.pdfjsLib.GlobalWorkerOptions.workerSrc = 'vendor/pdf.worker.min.js'; const doc = await window.pdfjsLib.getDocument({ data: new Uint8Array(await f.arrayBuffer()) }).promise; let t = ''; for (let i = 1; i <= Math.min(doc.numPages, 30); i++) { const pg = await doc.getPage(i); const tc = await pg.getTextContent(); t += '\n[Trang ' + i + '] ' + tc.items.map((x) => x.str).join(' '); } return { name: n, text: t.slice(0, 30000) }; }
    return { name: n, text: (await f.text()).slice(0, 30000) };
  } catch (e) { return { name: n, text: '(không đọc được tệp: ' + e.message + ')' }; }
}
/* dán ảnh (Ctrl+V) hoặc kéo thả file vào ô chat: đính kèm như nút ghim */
const ATT_BOX = { 'chat-in': 'chat', 'dm-in': 'dm' };
document.addEventListener('paste', async (e) => { const t = e.target; const pre = t && ATT_BOX[t.id]; if (!pre) return; const fs = [...((e.clipboardData || {}).files || [])]; if (!fs.length) return; e.preventDefault(); S.draft[t.id] = t.value; const L = S.att[pre] = S.att[pre] || []; for (const f of fs.slice(0, 6)) L.push(await attRead(f.name && f.name !== 'image.png' ? f : new File([f], 'anh-dan-' + new Date().toTimeString().slice(0, 8).replace(/:/g, '') + '.png', { type: f.type || 'image/png' }))); render(); toast('Đã đính kèm ' + fs.length + ' ảnh'); });
document.addEventListener('dragover', (e) => { const t = e.target; if (t && ATT_BOX[t.id]) e.preventDefault(); });
document.addEventListener('drop', async (e) => { const t = e.target; const pre = t && ATT_BOX[t.id]; if (!pre) return; const fs = [...((e.dataTransfer || {}).files || [])]; if (!fs.length) return; e.preventDefault(); S.draft[t.id] = t.value; const L = S.att[pre] = S.att[pre] || []; for (const f of fs.slice(0, 6)) L.push(await attRead(f)); render(); });
document.addEventListener('change', async (e) => { const t = e.target; if (!t || !t.dataset || !t.dataset.att) return; const pre = t.dataset.att; const L = S.att[pre] = S.att[pre] || []; for (const f of [...(t.files || [])].slice(0, 6)) L.push(await attRead(f)); t.value = ''; render(); });
/* lấy tệp đính kèm cho một lượt gửi: chữ ghép vào câu hỏi, ảnh đi kèm lượt gọi */
function attTake(pre) { const L = S.att[pre] || []; S.att[pre] = []; return { names: L.map((x) => x.name), text: L.filter((x) => x.text).map((x) => '\n\n--- Tệp đính kèm: ' + x.name + ' ---\n' + x.text).join(''), images: L.filter((x) => x.img).map((x) => x.img) }; }
const dmKey = (a) => 'dm-' + S.me.id + '-' + a.id;
const dmSys = (a, sk) => sk.text + 'Bạn là ' + a.name + (a.title ? ' (' + a.title + ')' : '') + ', trợ lý riêng của ' + ((S.me && S.me.name) || 'người dùng') + ' trên nền tảng Hợp đồng & Bảng kê của ' + ((S.org && S.org.short) || 'công ty') + '. Hôm nay ' + dshow(isoDay(today())) + '.\n'
  + (a.persona ? 'Persona của bạn:\n' + a.persona + '\n' : '')
  + 'Bạn trả lời mọi câu hỏi về workflow, hợp đồng, bảng kê, agent, skill bằng công cụ: gọi công cụ để lấy số liệu, không đoán, không bịa. Tiếng Việt, ngắn, kết luận trước.\n'
  + 'Quy tắc: (1) Duyệt hộ: xem chi tiết trước, rồi dùng de_xuat_duyet để soạn thẻ; người dùng bấm xác nhận mới có hiệu lực. Nói rõ lý do và rủi ro. (2) Sửa skill: dùng de_xuat_sua_skill, chỉ tạo bản nháp chờ người phụ trách duyệt. (3) Cần ý kiến bước khác thì hoi_agent; cần người khác làm thì nho_agent (vào hộp việc của người phụ trách agent đó). (4) Không gửi khách, không sửa số liệu.\n'
  + CHAT_COACH + 'Vai trò của người dùng: ' + (S.wfs.map((w) => w.name + ': ' + (rolesOfWf(w).filter((r) => inRole(w, r.id)).map((r) => r.name).concat(isAdmin(w) ? ['Người thiết lập'] : []).join(', ') || 'không')).join('; ') || 'chưa có') + '\n'
  + 'Agent khác trong công ty: ' + (S.agents.filter((g) => g.status === 'active' && g.id !== a.id).map((g) => agHandle(g) + ' (phụ trách ' + pname(g.owner) + ', ' + (agentUses(g.id).join(', ') || 'chưa gắn') + ')').join('; ') || 'không có') + '\n';
const DM_SUG = ['Hôm nay tôi có việc gì?', 'Bảng kê nào đang chờ tôi duyệt? Xem giúp và soạn sẵn quyết định', 'Thêm vào skill của bạn quy tắc: …', 'Hỏi cao-agent vì sao bảng kê gần nhất bị trả về'];
async function dmSend(a, text) {
  text = String(text || '').trim(); if (!text || S.busy.dm) return;
  if (!sample) return toast('Trang này chưa được phép gọi Claude. Mở trang trên claude.ai và cho phép khi được hỏi.');
  const key = dmKey(a); const st = await chatLoad(key);
  const att = attTake('dm'); st.msgs.push(Object.assign({ r: 'u', t: text.slice(0, 4000), at: nowISO(), uid: S.me.id }, att.names.length ? { files: att.names, ctx: att.text.slice(0, 30000) } : {}));
  S.draft['dm-in'] = ''; S.chatPending = ''; S.busy.dm = a.name + ' đang đọc…'; render();
  const used = []; const acts = [];
  try {
    const sk = skillBlock(a, Object.keys(SK_KIND), '');
    const RO = !isMyAgent(a); const tools = dmTools(a, acts).concat(genTools(acts, null)).filter((t) => !RO || !['de_xuat_duyet', 'de_xuat_sua_skill', 'de_xuat_quy_tac', 'nho_agent'].includes(t.name)).map((t) => Object.assign({}, t, { execute: async (x) => { used.push(t.name); S.busy.dm = a.name + ' đang ' + (DM_TOOL_VI[t.name] || t.name) + '…'; const lab = $('#dm-busy'); if (lab) lab.textContent = S.busy.dm; try { return await t.execute(x || {}); } catch (e) { return { error: (e && e.message) || 'lỗi' }; } } }));
    let hist = st.msgs.filter((m) => !m.err && (m.r === 'u' || m.r === 'a')).slice(-16); while (hist.length && hist[0].r !== 'u') hist.shift();
    const conv = []; hist.forEach((m) => { const role = m.r === 'u' ? 'user' : 'assistant'; const tx = m.t + (m.ctx || ''); const last = conv[conv.length - 1]; if (last && last.role === role) last.content += '\n\n' + tx; else conv.push({ role, content: tx }); });
    conv[0] = { role: 'user', content: dmSys(a, sk) + (RO ? 'LƯU Ý: bạn là agent chung, không phải agent riêng của người này. Chỉ trả lời và tra cứu; không duyệt hộ, không sửa skill, không nhờ agent khác. Việc cần làm thì chỉ người dùng tới agent riêng của họ hoặc người phụ trách.\n' : '') + '\n=== Cuộc trò chuyện ===\n' + conv[0].content };
    const onText = ({ text: tt }) => { S.chatPending = tt; const el = $('#dm-pending'); if (el) { el.innerHTML = fmtMd(tt); const cb = $('#dm-body'); if (cb) cb.scrollTop = cb.scrollHeight; } };
    const txt = await ai(agWf(a), MODELS.find((m) => m.id === a.model) || MODELS[1], conv, Object.assign({ tools, onText }, att.images.length ? { images: att.images } : {}));
    st.msgs.push({ r: 'a', t: String(txt || '').trim().slice(0, 6000) || '(Agent không trả lời)', at: nowISO(), agent: a.name, tools: [...new Set(used)], acts });
  } catch (e) { st.msgs.push({ r: 'a', t: 'Chưa trả lời được: ' + ((e && e.message) || 'lỗi'), err: true, at: nowISO() }); }
  finally { S.busy.dm = 0; S.chatPending = ''; render(); }
  chatPersist(key, { kind: 'dm', target: a.id }); chatTitle(key, agWf(a));
}
const DM_TOOL_VI = { de_xuat_quy_tac: 'soạn đề xuất quy tắc', nut_thao_tac: 'đưa nút thao tác', viec_cua_toi: 'xem việc của bạn', tim: 'tìm', xem_bang_ke: 'xem bảng kê', xem_hop_dong: 'xem hợp đồng', xem_skill: 'đọc skill', de_xuat_duyet: 'soạn quyết định', de_xuat_sua_skill: 'soạn bản nháp skill', hoi_agent: 'hỏi agent khác', nho_agent: 'nhờ agent khác' };
function actCard(a, mi, ai2, x) {
  const done = x.done ? '<span class="small muted">' + esc(x.done) + '</span>' : '';
  if (x.t === 'st' || x.t === 'ct') { const isA = x.act === 'duyet'; return '<div class="card flat" style="padding:10px 12px;gap:6px;border:1px solid ' + (isA ? 'var(--color-action-positive-primary)' : 'var(--color-action-warning-primary)') + '"><span class="small"><b>' + (isA ? 'Đề xuất duyệt' : 'Đề xuất trả về') + '</b> · ' + (x.t === 'st' ? 'bảng kê ' : 'hợp đồng ') + esc(x.label) + ' · vai ' + esc(RNAME[x.r] || x.r) + '</span><span class="small muted">' + esc(x.note) + '</span>' + (x.done ? done : '<div class="row" style="gap:8px"><button class="btn sm ' + (isA ? 'pri' : 'dan') + '" data-a="dm-act" data-id="' + a.id + '" data-m="' + mi + '" data-i="' + ai2 + '">' + (x.t === 'ct' && isA ? 'Mở hợp đồng để duyệt' : isA ? 'Xác nhận duyệt' : 'Xác nhận trả về') + '</button><a class="btn sm ghost" href="#' + (x.t === 'st' ? 'st-' : 'ct-') + esc(x.id) + '">Xem trước</a><button class="btn sm ghost" data-a="dm-skip" data-id="' + a.id + '" data-m="' + mi + '" data-i="' + ai2 + '">Bỏ qua</button></div>') + '</div>'; }
  if (x.t === 'sk') return '<div class="card flat small" style="padding:10px 12px;gap:4px"><span><b>Bản nháp skill</b> · <a href="#skill-' + esc(x.id) + '">' + esc(x.label) + '</a> · chờ người phụ trách duyệt</span><span class="muted">' + esc(x.note) + '</span></div>';
  if (x.t === 'req') return '<div class="card flat small" style="padding:10px 12px;gap:4px"><span><b>Đã nhờ</b> <a href="#agent-' + esc(x.id) + '">' + esc(x.label) + '</a> · chờ người phụ trách nhận</span><span class="muted">' + esc(x.note) + '</span></div>';
  return genCard(dmKey(a), mi, ai2, x);
}
function vMyChat(agId) {
  const mine = dmAgents(); const D = S.draft; const any = agId && S.agents.find((x) => x.id === agId && x.status !== 'archived');
  if (!mine.length && !any) return '<section class="card"><div class="empty">Bạn chưa có agent riêng. Agent của vai trò bạn giữ trong workflow, hoặc agent bạn phụ trách, sẽ hiện ở đây. ' + (canAsset(null) ? '<button class="btn pri" data-a="ag-new">Tạo agent</button>' : 'Nhờ người thiết lập gắn agent cho vai trò của bạn.') + '</div></section>';
  const a = any || mine.find((x) => x.id === D['dm-ag']) || mine[0]; D['dm-ag'] = a.id;
  const key = dmKey(a); const st = CHATS[key]; if (!st) chatLoad(key); const old = histView(key); const msgs = old ? (old.msgs || []) : ((st && st.msgs) || []);
  const inbox = mine.flatMap((g) => (g.inbox || []).filter((q) => q.status === 'open').map((q) => ({ g, q }))).filter((x) => x.g.owner === S.me.id);
  const m = MODELS.find((x) => x.id === a.model) || MODELS[1];
  const inb = inbox.length ? '<section class="card" style="gap:8px;border-color:var(--color-action-warning-primary)"><b class="small">Việc agent khác nhờ agent của bạn · ' + inbox.length + '</b>' + inbox.map(({ g, q }) => '<div class="row" style="gap:8px;align-items:flex-start;padding-top:8px;border-top:1px solid var(--color-border-secondary)"><span class="col small" style="gap:2px;flex:1"><span><b>' + esc(q.fromName) + '</b> (của ' + esc(pname(q.fromUid)) + ') nhờ <b>' + esc(g.name) + '</b> · ' + tshow(q.at) + '</span><span>' + esc(q.text) + '</span></span><button class="btn sm pri" data-a="dm-inb" data-id="' + g.id + '" data-q="' + q.id + '" data-v="take">Giao ' + esc(g.name) + ' làm</button><button class="btn sm ghost" data-a="dm-inb" data-id="' + g.id + '" data-q="' + q.id + '" data-v="no">Từ chối</button></div>').join('') + '</section>' : '';
  const msgHtml = msgs.map((x, mi) => x.r === 'u' ? '<div class="row" style="justify-content:flex-end"><div class="col" style="gap:2px;align-items:flex-end;max-width:80%"><div class="bubble me">' + fmtMd(x.t) + '</div>' + attLine(x) + '</div></div>' : '<div class="col" style="gap:6px;align-items:flex-start;max-width:86%"><div class="bubble ai' + (x.err ? ' err' : '') + '">' + fmtMd(x.t) + '</div>' + (old ? '' : (x.acts || []).map((y, i) => actCard(a, mi, i, y)).join('') + (x.err ? '' : todoBtn(x, { k: 'dm', key, label: a.name }))) + ((x.tools || []).length ? '<span class="small muted">Đã ' + esc(x.tools.map((t) => DM_TOOL_VI[t] || t).join(', ')) + '</span>' : '') + '</div>').join('');
  const chat = '<section class="card" style="padding:0;gap:0;min-height:560px;display:flex;flex-direction:column" data-cc="1"><div class="row chathead"><span class="col" style="gap:0;flex:1;min-width:0"><b class="ell">' + esc(old ? old.title : msgs.length ? convTitle(st, 'Trò chuyện với ' + a.name) : 'Cuộc chat mới') + '</b><span class="small muted ell">' + esc(a.name) + ' · ' + (a.status === 'paused' ? 'đang tạm dừng ở bước, vẫn chat được' : isMyAgent(a) ? 'trợ lý riêng của bạn' : a.shared ? 'agent chung · chỉ hỏi đáp' : 'agent của ' + esc(pname(a.owner)) + ' · chỉ hỏi đáp') + '</span></span>' + histBtns(key, 'dm-clear', ' data-id="' + a.id + '"') + chatMenu('dm:' + a.id, 'dm:' + a.id, [['#agent-' + a.id, 'Trang agent']]) + '</div>' + histPanel(key)
    + '<div class="chatbody" id="dm-body" aria-live="polite" style="min-height:200px">' + (st && st.loading ? '<span class="small muted">Đang tải cuộc chat…</span>' : '') + (msgs.length ? msgHtml : (S.busy.dm ? '' : '<div class="col" style="gap:8px"><span class="small muted">Gợi ý</span>' + DM_SUG.map((q) => '<button class="sugg" style="text-align:left;border-radius:12px" data-a="dm-q" data-id="' + a.id + '" data-t="' + esc(q) + '">' + esc(q) + '</button>').join('') + '</div>'))
    + (S.busy.dm ? '<div class="col" style="gap:4px;align-items:flex-start"><div class="bubble ai" id="dm-pending">' + (S.chatPending ? fmtMd(S.chatPending) : '…') + '</div><span class="small" id="dm-busy" style="color:var(--color-action-accent-primary-hover)">' + esc(S.busy.dm) + '</span></div>' : '') + '</div>'
    + (old ? '' : '<div class="chatfoot">' + attBar('dm') + '<textarea id="dm-in" rows="2" aria-label="Nhắn ' + esc(a.name) + '" placeholder="Hỏi bất cứ điều gì, nhờ duyệt hộ, sửa skill, hỏi agent khác… Enter để gửi · dán ảnh bằng Ctrl+V">' + esc(D['dm-in'] || '') + '</textarea><button class="btn ai" data-a="dm-send" data-id="' + a.id + '"' + (S.busy.dm ? ' disabled' : '') + '>' + ic('send', 's') + 'Gửi</button></div>') + '</section>';
  return '<div class="col" style="gap:16px">' + inb + chat + '</div>';
}
const dmAg = (id) => S.agents.find((x) => x.id === id);
A['dm-send'] = (d) => { const a = dmAg(d.id); if (a) dmSend(a, ($('#dm-in') || {}).value); };
A['dm-q'] = (d) => { const a = dmAg(d.id); if (a) dmSend(a, d.t); };
A['dm-clear'] = (d) => { const a = dmAg(d.id); if (!a || S.busy.dm) return; chatNewSess(dmKey(a), { kind: 'dm', target: a.id }); };
const dmMark = (a, mi, i, txt) => { const key = dmKey(a); const st = CHATS[key]; const x = st && st.msgs[+mi] && (st.msgs[+mi].acts || [])[+i]; if (!x) return; x.done = txt; render(); if (db) save('chats/' + key, { kind: 'dm', target: a.id, uid: S.me.id, updatedAt: nowISO(), msgs: st.msgs.slice(-40) }).catch(() => {}); };
A['dm-act'] = async (d) => {
  const a = dmAg(d.id); const st = CHATS[dmKey(a)]; const x = st && st.msgs[+d.m] && (st.msgs[+d.m].acts || [])[+d.i]; if (!x || x.done) return;
  if (x.t === 'ct') { if (x.act === 'duyet') { location.hash = '#ct-' + x.id; toast('Duyệt từng tham số rồi bấm Duyệt. Lý do agent: ' + x.note.slice(0, 120)); return; } const c = ctOf(x.id); if (!c || c.status !== 'submitted') return dmMark(a, d.m, d.i, 'Không còn ở bước duyệt'); const n = await ask('Trả hợp đồng về Kế toán', 'Lý do trả về (agent soạn sẵn, sửa được)', { btn: 'Trả về', value: x.note }); if (!n) return; await save('contracts/' + x.id, { status: 'returned', returnNote: n, pdec: {}, history: pushHist(c.history, 'trả về', n + ' (agent ' + a.name + ' soạn)') }, true); logEv(c.wf, 'trả về hợp đồng', n + ' · agent ' + a.name + ' soạn, người xác nhận', c.id); return dmMark(a, d.m, d.i, 'Bạn đã xác nhận trả về · ' + tshow(nowISO())); }
  const s = stOf(x.id); const w = s && wfOf(s.wf);
  if (!s || !REVIEWING.includes(s.status) || atRole(s) !== x.r || !canAct(w, x.r)) return dmMark(a, d.m, d.i, 'Bảng kê không còn chờ bạn duyệt' + (s ? ' (' + stName(s) + ')' : ''));
  if (x.act === 'duyet') { const c = approveCheck(s, x.r); if (!c.ok) return toast(c.why); }
  const n = await ask((x.act === 'duyet' ? 'Duyệt' : 'Trả về') + ' bảng kê ' + stLabel(s), (x.act === 'duyet' ? 'Ghi chú' : 'Lý do trả về') + ' (agent soạn sẵn, sửa được)', { btn: x.act === 'duyet' ? 'Duyệt' : 'Trả về', value: x.note, optional: x.act === 'duyet' }); if (n == null || (x.act !== 'duyet' && !n)) return;
  const res = x.act === 'duyet' ? await approveSt(s.id, x.r, { note: n, via: a.id }) : await returnSt(s.id, x.r, { note: n, via: a.id }); if (!res.ok) return toast(res.why);
  dmMark(a, d.m, d.i, 'Bạn đã xác nhận ' + (x.act === 'duyet' ? 'duyệt' : 'trả về') + ' · ' + tshow(nowISO()));
};
A['dm-skip'] = (d) => { const a = dmAg(d.id); dmMark(a, d.m, d.i, 'Bạn bỏ qua đề xuất này'); };
A['dm-inb'] = async (d) => { const g = dmAg(d.id); const q = (g.inbox || []).find((x) => x.id === d.q); if (!q) return; const take = d.v === 'take'; let note = ''; if (!take) { note = await ask('Từ chối việc ' + q.fromName + ' nhờ', 'Lý do (người nhờ sẽ thấy trong nhật ký)', { btn: 'Từ chối' }); if (note == null) return; }
  await save('agents/' + g.id, { inbox: (g.inbox || []).map((x) => x.id === d.q ? Object.assign({}, x, { status: take ? 'taken' : 'declined', doneAt: nowISO(), note }) : x) }, true); logEv('', take ? 'nhận việc agent khác nhờ' : 'từ chối việc agent khác nhờ', q.fromName + ' → ' + g.name + (note ? ' · ' + note : ''));
  if (take) { location.hash = '#chat-dm-' + g.id; dmSend(g, 'Agent ' + q.fromName + ' (của ' + pname(q.fromUid) + ') nhờ: ' + q.text + '\nHãy làm việc này, rồi tóm tắt kết quả để tôi chuyển lại.'); } };
document.addEventListener('keydown', (e) => { if (e.target && e.target.id === 'dm-in' && e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); A['dm-send']({ id: S.draft['dm-ag'] }); } });
document.addEventListener('input', (e) => { if (e.target && e.target.id === 'dm-in') S.draft['dm-in'] = e.target.value; });
/* đề xuất sửa skill do agent soạn: người phụ trách skill duyệt */
function skProposals(k) {
  const P = (k.proposals || []).filter((p) => p.status === 'pending'); if (!P.length) return ''; const can = canSkill(k); const cur = curV(k);
  return '<section class="card" style="gap:10px;border-color:var(--color-action-accent-primary)"><b>Bản nháp agent đề xuất · ' + P.length + '</b>' + P.map((p) => { const open = S.draft['skp-' + p.id]; return '<div class="col" style="gap:6px;padding-top:8px;border-top:1px solid var(--color-border-secondary)"><span class="small"><b>' + esc(p.agentName) + '</b> soạn theo lời ' + esc(pname(p.by)) + ' · ' + tshow(p.at) + ' · dựa trên v' + (p.base || '?') + (p.base && p.base !== cur.v ? ' ' + tag('skill đã đổi sang v' + cur.v, 'warn') : '') + '</span><span class="small">' + esc(p.note) + '</span>'
    + '<button type="button" class="lnk" data-a="tg" data-k="skp-' + p.id + '">' + (open ? 'Ẩn so sánh' : 'Xem so sánh') + '</button>' + (open ? '<div class="g2"><div class="col" style="gap:4px"><span class="small muted">Hiện hành v' + cur.v + '</span><div class="card flat small" style="white-space:pre-wrap;max-height:320px;overflow:auto;padding:10px">' + esc(cur.instructions || '') + '</div></div><div class="col" style="gap:4px"><span class="small muted">Bản nháp</span><div class="card flat small" style="white-space:pre-wrap;max-height:320px;overflow:auto;padding:10px;background:var(--color-surface-accent)">' + esc(p.instructions) + '</div></div></div>' : '')
    + (can ? '<div class="row" style="gap:8px"><button class="btn sm pri" data-a="skp-ok" data-id="' + k.id + '" data-p="' + p.id + '">Áp dụng thành v' + (Math.max(0, ...(k.versions || []).map((v) => v.v)) + 1) + '</button><button class="btn sm ghost" data-a="skp-no" data-id="' + k.id + '" data-p="' + p.id + '">Bỏ</button></div>' : '<span class="small muted">Chờ ' + esc(pname(k.owner)) + ' duyệt.</span>') + '</div>'; }).join('') + '</section>';
}
A['skp-ok'] = async (d) => { const k = S.skills.find((x) => x.id === d.id); const p = (k.proposals || []).find((x) => x.id === d.p); if (!p) return; const cv = curV(k); const n = Math.max(0, ...(k.versions || []).map((x) => x.v)) + 1;
  const v = { v: n, instructions: p.instructions, examples: cv.examples || [], ref: cv.ref || '', refs: refsOf(k, cv), note: 'Agent ' + p.agentName + ' soạn: ' + p.note, at: nowISO(), by: S.me.id };
  const doc = skillDoc(k, (k.versions || []).concat([v]), n, { proposals: (k.proposals || []).map((x) => x.id === d.p ? Object.assign({}, x, { status: 'applied', doneAt: nowISO(), doneBy: S.me.id }) : x) });
  if (skBig(doc)) return toast('Skill quá lớn để thêm phiên bản');
  await save('skills/' + k.id, doc); logEv('', 'áp dụng bản nháp skill v' + n, k.name + ' · agent ' + p.agentName); toast('Đã áp dụng v' + n); };
A['skp-no'] = async (d) => { const k = S.skills.find((x) => x.id === d.id); const n = await ask('Bỏ bản nháp', 'Lý do (không bắt buộc)', { btn: 'Bỏ', optional: true }); if (n == null) return; await save('skills/' + k.id, { proposals: (k.proposals || []).map((x) => x.id === d.p ? Object.assign({}, x, { status: 'rejected', doneAt: nowISO(), doneBy: S.me.id, note2: n }) : x) }, true); logEv('', 'bỏ bản nháp skill', k.name); };

/* ===== Agent sàng lọc ở bước duyệt: agent rà trước; chuyển tiếp tới người, hoặc trả về bước trước ===== */
const GATE_MAX = 2;
const apWho = (a) => a && a.agentId && !a.uid ? 'Agent ' + ((S.agents.find((g) => g.id === a.agentId) || {}).name || '') : pname(a && a.uid);
const stRound = (s) => (s.approvals || []).filter((a) => a.act !== 'agent duyệt').length + '.' + (s.version || 1); // không tính dòng "agent duyệt" của bước Hai bước, để sàng lọc không chạy lại
const ctRound = (c) => String((c.history || []).length);
const gateOn = (w, r) => !!(w && ((w.gate || {}).st || {})[r]);
const gateCtOn = (w) => !!(w && (w.gate || {}).ct);
const gateBusy = {}; let gateT = 0;
const lockFresh = (lk, round, r) => lk && lk.round === round && (lk.r || '') === (r || '') && Date.now() - Date.parse(lk.at) < 180000;
/* kế toán đã "Nộp lại, giữ nguyên" sau khi agent sàng lọc vai r trả về: agent vai r không sàng lọc lại cho tới lần trả về sau */
const nReturns = (s) => (s.approvals || []).filter((a) => /trả về/.test(a.act || '')).length;
const gateKept = (s, r) => { const k = (s.gateKeep || {})[r]; return !!(k && k.nRet === nReturns(s)); };
function gateTick() {
  if (!S.me || !sample || !db || !S.ready) return;
  for (const s of S.sts) {
    const r = atRole(s); if (!REVIEWING.includes(s.status) || !r) continue; const w = wfOf(s.wf); if (!w || w.status !== 'active' || !gateOn(w, r)) continue;
    const ag = roleAgent(w, r); if (!ag || !canAct(w, r)) continue; const rd = stRound(s); const g = (s.gate || {})[r];
    if ((g && g.round === rd) || lockFresh(s.gateLock, rd, r) || gateBusy[s.id] || gateKept(s, r)) continue;
    gateBusy[s.id] = 1; runGateSt(s.id, r, rd).catch(() => {}).finally(() => { delete gateBusy[s.id]; }); return;
  }
  for (const c of S.cts) {
    if (c.status !== 'submitted') continue; const w = wfOf(c.wf); if (!w || w.status !== 'active' || !gateCtOn(w)) continue; const r = ctRole(w);
    if (!roleAgent(w, r) || !canAct(w, r)) continue; const rd = ctRound(c);
    if (((c.gate || {}).round === rd) || lockFresh(c.gateLock, rd, '') || gateBusy[c.id]) continue;
    gateBusy[c.id] = 1; runGateCt(c.id, rd).catch(() => {}).finally(() => { delete gateBusy[c.id]; }); return;
  }
}
async function runGateSt(id, r, rd) {
  await save('statements/' + id, { gateLock: { r, round: rd, at: nowISO(), by: S.me.id } }, true);
  const t0 = Date.now(); await loadLines(id); await A.review({ id, r });
  const s = stOf(id); const w = wfOf(s.wf); const ag = roleAgent(w, r); const rv = (s.reviews || {})[r];
  const okRv = rv && rv.at && Date.parse(rv.at) >= t0 - 5000;
  const blk = okRv ? (rv.findings || []).filter((f) => f.severity === 'high') : []; const n = ((s.gateN || {})[r]) || 0;
  const G = Object.assign({}, s.gate || {}); const base = { round: rd, at: nowISO(), agentId: ag ? ag.id : null, agentName: ag ? ag.name : '', from: { status: s.status, at: s.at || null } };
  if (blk.length && n < GATE_MAX) {
    const ch = chainOf(w, s); const i = ch.findIndex((x) => x.role === r); const prev = i > 0 ? ch[i - 1] : null;
    const note = blk.map((f) => f.title + ((f.rowIds || []).length ? ' [' + f.rowIds.slice(0, 6).join(', ') + ']' : '')).join('; ');
    G[r] = Object.assign(base, { v: 'ret', note, to: prev ? prev.role : 'ketoan' });
    if (prev) G[prev.role] = { v: 'skip', round: ((s.approvals || []).filter((a) => a.act !== 'agent duyệt').length + 1) + '.' + (s.version || 1), at: nowISO(), note: 'Agent bước sau trả về: người quyết, agent không sàng lọc lại' };
    const up = prev ? { status: 'review', at: prev.role } : { status: 'returned', returnNote: 'Agent ' + base.agentName + ' (' + RNAME[r] + ') trả về: ' + note };
    Object.assign(up, { gate: G, gateN: Object.assign({}, s.gateN || {}, { [r]: n + 1 }), approvals: (s.approvals || []).concat([{ role: r, uid: null, agentId: base.agentId, act: 'agent trả về', note, at: nowISO() }]) });
    await save('statements/' + id, up, true); logEv(s.wf, 'agent sàng lọc trả về (' + RNAME[r] + ')', stLabel(s) + ' → ' + (prev ? RNAME[prev.role] : 'Kế toán') + ': ' + note, id);
  } else {
    G[r] = Object.assign(base, { v: 'fwd', note: !okRv ? 'Agent chưa rà được, chuyển thẳng cho người' : blk.length ? 'Agent đã trả về ' + n + ' lần; lần này chuyển cho người quyết: ' + blk.map((f) => f.title).join('; ') : (rv.summary || 'Không có lỗi chặn') });
    await save('statements/' + id, { gate: G }, true); logEv(s.wf, 'agent sàng lọc chuyển tiếp (' + RNAME[r] + ')', stLabel(s), id);
  }
}
async function runGateCt(id, rd) {
  await save('contracts/' + id, { gateLock: { r: '', round: rd, at: nowISO(), by: S.me.id } }, true);
  const t0 = Date.now(); await A['ct-review']({ id }); const c = ctOf(id); const w = wfOf(c.wf); const ag = roleAgent(w, ctRole(w));
  const rv = c.review; const okRv = rv && rv.at && Date.parse(rv.at) >= t0 - 5000; const blk = okRv ? (rv.flags || []).filter((f) => f.level === 'block') : []; const n = c.gateN || 0;
  const pk = (f) => pLabel(c, f.id) + (f.note ? ': ' + f.note : '');
  const base = { round: rd, at: nowISO(), agentId: ag ? ag.id : null, agentName: ag ? ag.name : '', from: { status: c.status } };
  if (blk.length && n < GATE_MAX) { const note = blk.map((f) => '• ' + pk(f)).join('\n'); await save('contracts/' + id, { status: 'returned', returnNote: 'Agent ' + base.agentName + ' trả về: ' + note, pdec: {}, gateN: n + 1, gate: Object.assign(base, { v: 'ret', note, round: String(+rd + 1) }), history: pushHist(c.history, 'agent trả về', note) }, true); logEv(c.wf, 'agent sàng lọc trả về hợp đồng', ctName(c) + ': ' + note, id); }
  else { await save('contracts/' + id, { gate: Object.assign(base, { v: 'fwd', note: !okRv ? 'Agent chưa rà được, chuyển thẳng cho người' : blk.length ? 'Agent đã trả về ' + n + ' lần; lần này chuyển cho người quyết' : 'Không có tham số cần chặn' }) }, true); logEv(c.wf, 'agent sàng lọc chuyển tiếp hợp đồng', ctName(c), id); }
}
function gateBanner(s) {
  const w = wfOf(s.wf); const r = atRole(s); const out = [];
  if (REVIEWING.includes(s.status) && r && gateOn(w, r) && roleAgent(w, r) && !gateKept(s, r) && !(((s.gate || {})[r] || {}).round === stRound(s))) out.push('<div class="alert ai small"><b>' + esc(roleAgent(w, r).name) + ' đang sàng lọc trước khi tới ' + esc(RNAME[r]) + '.</b> ' + (canAct(w, r) ? 'Agent chạy khi trang đang mở. Bạn vẫn duyệt hoặc trả về trực tiếp được.' : '') + '</div>');
  Object.entries(s.gate || {}).filter(([, g]) => g.v === 'ret' || g.v === 'fwd').sort((a, b) => String(b[1].at).localeCompare(String(a[1].at))).slice(0, 1).forEach(([gr, g]) => {
    const ag = S.agents.find((x) => x.id === g.agentId); const canUndo = g.v === 'ret' && g.to && ((ag && ag.owner === S.me.id) || canAct(w, gr)) && (g.to === 'ketoan' ? s.status === 'returned' : (s.status === 'review' && s.at === g.to));
    out.push('<div class="alert ' + (g.v === 'ret' ? 'err' : 'ok') + ' small"><b>' + (g.v === 'ret' ? 'Bị trả về ở bước ' + esc((stepCode(w, gr) ? stepCode(w, gr) + ' ' : '') + (RNAME[gr] || gr)) + '</b> · agent sàng lọc ' + esc(g.agentName) + ' trả về ' + esc(RNAME[g.to] || 'bước trước') : esc(g.agentName) + ' (' + esc(RNAME[gr] || gr) + ') đã sàng lọc, chuyển tới người</b>') + ' · ' + tshow(g.at) + '<div style="margin-top:4px;white-space:pre-line">' + (g.v === 'ret' ? '<b>Lý do:</b>\n' : '') + esc(String(g.note || '').replace(/^Agent [^:]*trả về:\s*/, '')) + '</div>' + (g.v === 'ret' && s.status === 'returned' && g.to === 'ketoan' && acts(w, 'ketoan') ? '<div class="small" style="margin-top:6px">Sửa rồi nộp lại trong khung Nộp. Nếu thông tin đã đúng: bấm <b>Nộp lại, giữ nguyên</b> và ghi lý do; bảng kê tới thẳng ' + esc(RNAME[gr] || 'người duyệt') + ', agent không trả về lại.</div><div class="row" style="margin-top:6px"><button class="btn sm pri" data-a="st-keep" data-id="' + s.id + '" data-r="' + gr + '">Nộp lại, giữ nguyên</button></div>' : '') + '</div>');
  });
  return out.join('');
}
function gateBannerCt(c) {
  const w = wfOf(c.wf); const g = c.gate; const out = [];
  if (c.status === 'submitted' && gateCtOn(w) && roleAgent(w, ctRole(w)) && !(g && g.round === ctRound(c))) out.push('<div class="alert ai small"><b>' + esc(roleAgent(w, ctRole(w)).name) + ' đang sàng lọc tham số trước khi tới ' + esc(RNAME[ctRole(w)]) + '.</b></div>');
  if (g && (g.v === 'ret' || g.v === 'fwd')) { const ag = S.agents.find((x) => x.id === g.agentId); const canUndo = g.v === 'ret' && c.status === 'returned' && ((ag && ag.owner === S.me.id) || canAct(w, ctRole(w))); out.push('<div class="alert ' + (g.v === 'ret' ? 'err' : 'ok') + ' small"><b>' + (g.v === 'ret' ? 'Bị trả về ở bước ' + esc(ctCode(w) + ' ' + (RNAME[ctRole(w)] || '')) + '</b> · agent sàng lọc ' + esc(g.agentName) + ' trả về ' + esc(RNAME[ctPrep(w)] || 'Kế toán') : esc(g.agentName) + ' đã sàng lọc, chuyển tới người</b>') + ' · ' + tshow(g.at) + '<div style="margin-top:4px;white-space:pre-line">' + (g.v === 'ret' ? '<b>Lý do:</b>\n' : '') + esc(String(g.note || '').replace(/^Agent [^:]*trả về:\s*/, '')) + '</div>' + (g.v === 'ret' && c.status === 'returned' && acts(w, ctPrep(w)) ? '<div class="small" style="margin-top:6px"><b>Sửa ở đâu:</b> tab <b>Tham số &amp; phí</b>, bảng <b>Tham số hợp đồng</b> (các dòng lý do trả về nhắc tới được tô vàng, gắn nhãn "Lý do trả về nêu") và thẻ <b>Phí dịch vụ &amp; chiết khấu</b> ngay dưới. Sửa giá trị trong ô, rồi bấm <b>Nộp cho ' + esc(RNAME[ctRole(w)] || 'người duyệt') + '</b> ở cuối trang. Thông tin đã đúng thì bấm <b>Nộp lại, giữ nguyên</b> và ghi lý do: hồ sơ chuyển thẳng cho ' + esc(RNAME[ctRole(w)] || 'người duyệt') + ', agent không trả về lại.</div>' : '') + '<div class="row" style="margin-top:6px;gap:6px">' + (g.v === 'ret' && c.status === 'returned' && acts(w, ctPrep(w)) ? '<button class="btn sm pri" data-a="ct-goto" data-id="' + c.id + '" data-v="ctp-' + c.id + '">Đến bảng tham số để sửa</button><button class="btn sm" data-a="ct-goto" data-id="' + c.id + '" data-v="prc-' + c.id + '">Đến phí dịch vụ &amp; chiết khấu</button><span class="sp"></span><button class="btn sm" data-a="ct-submit" data-id="' + c.id + '" data-v="wrong">Nộp lại, giữ nguyên</button>' : '') + '' + '</div></div>'); }
  return out.join('');
}
A['st-keep'] = async (d) => {
  const s = stOf(d.id); const w = wfOf(s.wf); if (!acts(w, 'ketoan') || s.status !== 'returned') return;
  const RX = d.RX || await retSubmitExplain('st', s, 'wrong'); if (!RX) return; if (RX.mode !== 'wrong') return A['st-submit']({ id: d.id, RX }); const n = RX.text;
  const X = stState(s); const ch = chainOf(w, Object.assign({}, s, { totals: X.T, openErr: X.openErr })); const first = ch[0];
  const G = Object.assign({}, s.gate || {}); if (G[d.r]) G[d.r] = Object.assign({}, G[d.r], { v: 'fwd', at: nowISO(), note: 'Kế toán giữ nguyên thông tin agent đã trả về. Lý do: ' + n });
  const K = Object.assign({}, s.gateKeep || {}); K[d.r] = { nRet: nReturns(s), note: n, by: S.me.id, at: nowISO() };
  await save('statements/' + d.id, { status: first ? 'review' : 'approved', at: first ? first.role : null, totals: X.T, returnNote: '', gate: G, gateKeep: K, retExplain: RX.rec, ruleProp: RX.rp || null, approvals: (s.approvals || []).concat([{ role: 'ketoan', uid: S.me.id, act: 'nộp lại, giữ nguyên', note: 'Giải trình (lý do trả về chưa đúng): ' + n, at: nowISO() }]) }, true); if (RX.rp) A['rp-draft']({ k: 'st', id: d.id, P: RX.rp });
  logEv(s.wf, 'nộp lại bảng kê, giữ nguyên', stLabel(s) + ' · ' + n, d.id); toast('Đã nộp lại; bảng kê tới thẳng ' + (RNAME[(first || {}).role] || 'người duyệt'));
};
A['gate-undo'] = async (d) => { const s = stOf(d.id); const g = (s.gate || {})[d.r]; if (!g || !g.from) return; const n = await ask('Huỷ trả về của agent', 'Vì sao bạn tự duyệt thay vì để kế toán sửa? (ghi vào nhật ký)', { btn: 'Huỷ trả về' }); if (!n) return;
  const rd2 = ((s.approvals || []).length + 1) + '.' + (s.version || 1);
  const G = Object.assign({}, s.gate, { [d.r]: Object.assign({}, g, { v: 'undone', round: rd2, undoBy: S.me.id, undoAt: nowISO() }) });
  await save('statements/' + d.id, { status: 'review', at: d.r, returnNote: null, gate: G, approvals: (s.approvals || []).concat([{ role: d.r, uid: S.me.id, act: 'kéo lại quyết định agent', note: n, at: nowISO() }]) }, true);
  logEv(s.wf, 'kéo lại quyết định agent sàng lọc', stLabel(s) + ' · ' + n, d.id); };
A['gate-undo-ct'] = async (d) => { const c = ctOf(d.id); const n = await ask('Huỷ trả về của agent', 'Vì sao bạn tự duyệt thay vì để kế toán sửa? (ghi vào nhật ký)', { btn: 'Huỷ trả về' }); if (!n) return; const h = pushHist(c.history, 'kéo lại quyết định agent', n); await save('contracts/' + d.id, { status: 'submitted', returnNote: null, history: h, gate: Object.assign({}, c.gate, { v: 'undone', round: String(h.length) }) }, true); logEv(c.wf, 'kéo lại quyết định agent sàng lọc', ctName(c) + ' · ' + n, d.id); };
function gateCard(wf) {
  const adm = isAdmin(wf); const ch = chainOf(wf, { totals: { total: Infinity }, openErr: 1 }); const roles = [...new Set(ch.map((b) => b.role))];
  return '<section class="card" style="gap:10px"><div class="col" style="gap:2px"><b style="font-size:16px;line-height:24px">Agent sàng lọc ở bước duyệt</b><span class="small muted">Bảng kê hoặc hợp đồng tới bước nào thì agent của vai trò đó rà trước. Có lỗi mức cao (chặn) thì agent trả về bước trước kèm lý do; không có thì chuyển tới người. Agent không chắc thì chuyển cho người. Một việc bị agent trả về tối đa ' + GATE_MAX + ' lần ở mỗi bước, sau đó người quyết. Chủ agent hoặc người giữ vai trò kéo lại được.</span></div>'
    + '<div class="list">' + roles.map((r) => { const ag = roleAgent(wf, r); const on = gateOn(wf, r); const b = ch.find((x) => x.role === r); return '<label class="row small" style="gap:10px;padding:6px 0"><input type="checkbox" data-a="gate-t" data-id="' + wf.id + '" data-r="' + r + '"' + (on ? ' checked' : '') + (adm && ag ? '' : ' disabled') + '><span style="flex:1"><b>Bước ' + esc(b.code || '') + ' · ' + esc(RNAME[r] || r) + ' duyệt bảng kê</b> · ' + (ag ? esc(ag.name) + ' rà trước' : '<span class="muted">chưa gắn agent cho vai trò, gắn ở Người & vai trò</span>') + '</span>' + (on ? tag('Đang bật', 'ok') : '') + '</label>'; }).join('')
    + (() => { const r = ctRole(wf); const ag = roleAgent(wf, r); const on = gateCtOn(wf); return '<label class="row small" style="gap:10px;padding:6px 0"><input type="checkbox" data-a="gate-t" data-id="' + wf.id + '" data-r="__ct"' + (on ? ' checked' : '') + (adm && ag ? '' : ' disabled') + '><span style="flex:1"><b>Bước ' + esc(ctCode(wf)) + ' · ' + esc(RNAME[r] || r) + ' duyệt tham số hợp đồng</b> · ' + (ag ? esc(ag.name) + ' rà trước; tham số bị đánh dấu chặn thì trả Kế toán' : '<span class="muted">chưa gắn agent</span>') + '</span>' + (on ? tag('Đang bật', 'ok') : '') + '</label>'; })() + '</div>'
    + '<span class="small muted">Bản chạy trong artifact: agent sàng lọc khi có người giữ vai trò (hoặc người thiết lập) đang mở trang. Skill của agent cần nêu rõ lỗi nào là "chặn" (mức cao) và lỗi nào chỉ là lưu ý.</span></section>';
}
A['gate-t'] = async (d, el) => { const wf = wfOf(d.id); const g = JSON.parse(JSON.stringify(wf.gate || {})); if (d.r === '__ct') g.ct = !!el.checked; else { g.st = g.st || {}; g.st[d.r] = !!el.checked; } await save('workflows/' + d.id, { gate: g }, true); logEv(d.id, (el.checked ? 'bật' : 'tắt') + ' agent sàng lọc', d.r === '__ct' ? 'duyệt hợp đồng' : RNAME[d.r]); };
/* ===== Trò chuyện nhóm: người + agent của từng người + agent chung; agent tự trao đổi có giới hạn lượt ===== */
const thOf = (id) => (S.ths || []).find((t) => t.id === id);
const thMine = () => (S.ths || []).filter((t) => (t.members || []).includes(S.me && S.me.id)).sort((a, b) => String(b.updatedAt || '').localeCompare(String(a.updatedAt || '')));
const sharedAgents = () => S.agents.filter((a) => a.shared && a.status !== 'archived');
const addableAgents = () => { const m = myAgents(); return m.concat(sharedAgents().filter((a) => !m.some((x) => x.id === a.id))); };
const uHandle = (u) => '@' + C.norm(pname(u)).replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const agentsOfUser = (uid) => S.agents.filter((a) => a.status !== 'archived' && (a.owner === uid || S.wfs.some((w) => Object.values(w.roles || {}).some((x) => x && x.agentId === a.id && (x.people || []).some((p) => p.uid === uid)))));
const thAgentBy = (t, g) => { const u = (t.agentOf || {})[g.id]; return u ? 'của ' + pname(u) : g.shared ? 'agent chung' : 'của ' + pname(g.owner); };
function thAddable(t) { const out = []; const seen = new Set(t.agents || []); const push = (a, by, uid) => { if (!seen.has(a.id)) { seen.add(a.id); out.push({ a, by, uid }); } };
  myAgents().forEach((a) => push(a, 'Agent của bạn', S.me.id)); (t.members || []).filter((u) => u !== S.me.id).forEach((u) => agentsOfUser(u).forEach((a) => push(a, 'Agent của ' + pname(u), u))); sharedAgents().forEach((a) => push(a, 'Agent chung', null)); return out; }
async function thAddAgent(id, agId, uid) { const th = thOf(id); const g = S.agents.find((x) => x.id === agId); if (!th || !g || (th.agents || []).includes(agId)) return; const ao = Object.assign({}, th.agentOf || {}); if (uid) ao[agId] = uid;
  await save('threads/' + id, { agents: (th.agents || []).concat([agId]), agentOf: ao }, true); await thPush(id, [{ r: 's', t: pname(S.me.id) + ' thêm ' + agHandle(g) + (uid && uid !== S.me.id ? ' (agent của ' + pname(uid) + ')' : '') + ' vào cuộc trò chuyện', at: nowISO() }]); }
const fmtAt = (h) => h.replace(/(^|[\s(>])(@[a-z0-9][a-z0-9-]*)/g, '$1<span class="at">$2</span>');
const THREAD_MAX = 120; const AUTO_MAX = 6;
async function thPush(id, msgs) { const t = thOf(id) || {}; const all = (t.msgs || []).concat(msgs).slice(-THREAD_MAX); await save('threads/' + id, { msgs: all, updatedAt: nowISO() }, true); t.msgs = all; }
const thTarget = (t) => { const x = t.target || {}; if (x.kind === 'st') { const s = stOf(x.id); return s ? { label: 'Bảng kê ' + stLabel(s), href: '#st-' + s.id, data: () => JSON.stringify(Object.assign(stBrief(s), { tongChiTiet: s.totals || null, canhBao: stWarns(s).map((w) => w.t), nhanXet: Object.fromEntries(Object.entries(s.reviews || {}).map(([r, rv]) => [RNAME[r] || r, { agent: rv.agentName, tomTat: rv.summary, phatHien: (rv.findings || []).map((f) => f.title + ': ' + (f.detail || '')) }])) })) } : null; } if (x.kind === 'ct') { const c = ctOf(x.id); return c ? { label: 'Hợp đồng ' + ctName(c), href: '#ct-' + c.id, data: () => ctChatContext({ id: c.id }) } : null; } return null; };
const thTools = (a) => dmTools(a, []).filter((t) => ['tim', 'xem_bang_ke', 'xem_hop_dong', 'xem_skill'].includes(t.name));
function thSys(t, a, mode) {
  const tg = thTarget(t); const sk = skillBlock(a, Object.keys(SK_KIND), tg ? tg.label : '');
  return sk.text + 'Bạn là ' + a.name + (a.title ? ' (' + a.title + ')' : '') + ', agent của ' + pname(a.owner) + (a.shared ? ' (agent chung của công ty)' : '') + '. ' + (a.persona ? 'Persona:\n' + a.persona + '\n' : '')
    + 'Bạn đang ở cuộc trò chuyện nhóm "' + (t.title || '') + '" gồm người: ' + (t.members || []).map(pname).join(', ') + '; agent: ' + (t.agents || []).map((id) => (S.agents.find((g) => g.id === id) || {}).name).filter(Boolean).join(', ') + '.\n'
    + (tg ? 'Cuộc trò chuyện gắn với ' + tg.label + '. Dữ liệu:\n' + tg.data() + '\n' : '')
    + 'Quy tắc: chỉ đọc dữ liệu qua công cụ, không bịa; tiếng Việt, ngắn. Trong nhóm bạn KHÔNG duyệt, trả về hay sửa skill: nếu nên làm, nói rõ ai làm và chủ của bạn có thể nhờ bạn soạn sẵn trong "Trợ lý của tôi".\n'
    + (mode ? mode + '\n' : '');
}
const thConv = (t, lastN) => (t.msgs || []).slice(-(lastN || 30)).map((m) => (m.r === 'u' ? pname(m.uid) : m.r === 'a' ? (m.agentName || 'Agent') : 'Hệ thống') + ': ' + m.t).join('\n');
async function thAgentReply(id, a, mode) {
  const t = thOf(id); if (!t) return null; S.busy.th = a.name + ' đang trả lời…'; render();
  try { const tools = thTools(a).map((x) => Object.assign({}, x, { execute: async (y) => { try { return await x.execute(y || {}); } catch (e) { return { error: e.message }; } } }));
    const txt = await ai(agWf(a), MODELS.find((m) => m.id === a.model) || MODELS[1], thSys(t, a, mode) + '\n=== Cuộc trò chuyện ===\n' + thConv(t) + '\n\nBạn (' + a.name + ') trả lời:', { tools });
    const msg = { r: 'a', agentId: a.id, agentName: a.name, t: String(txt || '').trim().slice(0, 5000) || '(không trả lời)', at: nowISO() }; if (mode) msg.auto = 1; await thPush(id, [msg]); return msg;
  } catch (e) { await thPush(id, [{ r: 's', t: a.name + ' chưa trả lời được: ' + e.message, at: nowISO() }]); return null; } finally { S.busy.th = 0; render(); }
}
async function thSend(id, text) {
  text = String(text || '').trim(); const t = thOf(id); if (!text || !t || S.busy.th) return;
  S.draft['th-in'] = ''; await thPush(id, [{ r: 'u', uid: S.me.id, t: text.slice(0, 4000), at: nowISO() }]); render();
  const ags = (t.agents || []).map((x) => S.agents.find((g) => g.id === x)).filter((g) => g && g.status !== 'archived');
  const low = C.norm(text); const hit = /@(tat-ca|all|agent)\b/.test(low) ? ags : ags.filter((g) => low.includes(agHandle(g).toLowerCase()) || low.includes('@' + C.norm(g.name)));
  if (!sample && hit.length) return toast('Trang này chưa được phép gọi Claude');
  for (const g of hit) await thAgentReply(id, g);
}
async function thAuto(id, preset) {
  const t = thOf(id); if (!t) return; const ags = (t.agents || []).map((x) => S.agents.find((g) => g.id === x)).filter((g) => g && g.status === 'active');
  if (ags.length < 2) return toast('Cần ít nhất 2 agent đang chạy trong cuộc trò chuyện');
  const topic = preset || await ask('Cho các agent trao đổi', 'Chủ đề hoặc câu hỏi cần thống nhất (tối đa ' + AUTO_MAX + ' lượt, mỗi lượt tính vào trần chi phí AI)', { btn: 'Bắt đầu' }); if (!topic) return;
  S.thStop = 0; await thPush(id, [{ r: 'u', uid: S.me.id, t: 'Mời ' + ags.map((g) => agHandle(g)).join(', ') + ' trao đổi: ' + topic, at: nowISO(), auto: 1 }]);
  let agreed = false;
  for (let i = 0; i < AUTO_MAX && !S.thStop; i++) {
    const g = ags[i % ags.length];
    const m = await thAgentReply(id, g, 'ĐANG TRAO ĐỔI GIỮA CÁC AGENT về: "' + topic + '". Lượt ' + (i + 1) + '/' + AUTO_MAX + '. Phản hồi ý của agent trước (đồng ý chỗ nào, khác chỗ nào, dẫn dữ liệu), thêm góc nhìn theo vai trò của bạn, tối đa 5 câu. ' + (i + 1 >= ags.length ? 'Nếu các agent đã thống nhất, mở đầu bằng [THỐNG NHẤT] rồi nêu kết luận chung và việc người cần làm.' : 'Chưa kết luận ở lượt này.'));
    if (!m) break; if (/^\s*\[THỐNG NHẤT\]/i.test(m.t)) { agreed = true; break; }
  }
  if (!agreed && !S.thStop) await thAgentReply(id, ags[0], 'Hết lượt trao đổi về "' + topic + '". Tóm tắt cho người: điểm các agent đã thống nhất, điểm còn khác nhau, và việc ai cần quyết. Mở đầu bằng [TÓM TẮT].');
  await thPush(id, [{ r: 's', t: S.thStop ? 'Đã dừng trao đổi giữa các agent.' : 'Kết thúc trao đổi giữa các agent. Kết quả chỉ là đề xuất; người quyết định.', at: nowISO() }]);
}
/* ===== Trò chuyện: mọi nơi chat với agent và với nhau (Trợ lý, nhóm, chat trên bảng kê / hợp đồng, trao đổi bảng kê) về một danh sách; người dùng tự xếp vào thư mục (workflow / dự án / chung), ghim lên đầu ===== */
const CH_TYPE = { group: ['Nhóm', 'team'], mine: ['Agent của tôi', 'spark'], other: ['Agent người khác', 'spark'], general: ['Hỏi chung', 'chat'] };
function chatEntries() {
  const me = S.me.id; const out = []; const docs = S.chatDocs || {};
  const conv = (base, d, meta, href, wf, type, ck, ftitle) => {
    if ((d.msgs || []).length) out.push({ key: base, fkey: base, i: -1, ck, type, title: d.title || ftitle, meta, at: d.updatedAt || '', href, wf });
    (d.past || []).forEach((p, k) => out.push({ key: base + '#' + k, fkey: base, i: k, ck, type, title: p.title || 'Cuộc chat', meta, at: p.end || p.at || '', href, wf }));
  };
  thMine().forEach((t) => out.push({ key: 'th:' + t.id, fkey: 'th:' + t.id, i: -1, type: 'group', title: t.title || 'Nhóm', meta: (t.members || []).length + ' người' + ((t.agents || []).length ? ' · ' + t.agents.length + ' agent' : ''), at: t.updatedAt || t.createdAt || '', href: '#chat-' + t.id, wf: t.wfAuto || t.wf || (t.target || {}).wf }));
  Object.entries(docs).forEach(([key, d]) => {
    if (d.kind === 'dm') { const a = S.agents.find((x) => x.id === d.target && x.status !== 'archived'); if (!a) return; conv('dm:' + a.id, d, a.name + (isMyAgent(a) ? '' : a.shared ? ' · agent chung' : ' · của ' + pname(a.owner)), '#chat-dm-' + a.id, (agWf(a) || {}).id, isMyAgent(a) ? 'mine' : a.shared ? 'general' : 'other', key, 'Trò chuyện với ' + a.name); return; }
    if (!['st', 'ct'].includes(d.kind)) return; const s2 = d.kind === 'st' ? stOf(d.target) : null; const c2 = d.kind === 'ct' ? ctOf(d.target) : null; if (!s2 && !c2) return;
    conv('c:' + key, d, (s2 ? 'Bảng kê ' + stLabel(s2) : 'Hợp đồng ' + ctName(c2)) + ' · agent ' + (RNAME[d.role] || ''), '#chat-c-' + key, d.wf, 'mine', key, 'Hỏi về ' + (s2 ? 'bảng kê ' + stLabel(s2) : 'hợp đồng ' + ctName(c2)));
  });
  dmAgents().forEach((a) => { const n = a.owner === me ? (a.inbox || []).filter((q) => q.status === 'open').length : 0; if (n && !out.some((e) => e.fkey === 'dm:' + a.id)) out.push({ key: 'dm:' + a.id, fkey: 'dm:' + a.id, i: -1, type: 'mine', title: n + ' việc nhờ ' + a.name, meta: a.name, at: nowISO(), href: '#chat-dm-' + a.id, wf: (agWf(a) || {}).id, unread: n }); });
  const bySt = {}; (S.stc || []).forEach((c) => { if (c.uid === me || c.replyTo === me || (c.mentions || []).includes(me)) (bySt[c.sid] = bySt[c.sid] || []).push(c); });
  Object.entries(bySt).forEach(([sid, L]) => { const s2 = stOf(sid); if (!s2) return; const l = L.slice().sort((a, b) => String(a.at).localeCompare(String(b.at))).slice(-1)[0]; out.push({ key: 'tr:' + sid, fkey: 'tr:' + sid, i: -1, type: 'group', title: 'Trao đổi · Bảng kê ' + stLabel(s2), meta: L.length + ' tin · ' + tshow(l.at), at: l.at || '', href: '#chat-tr-' + sid, wf: s2.wf }); });
  return out.sort((a, b) => String(b.at).localeCompare(String(a.at)));
}
const chPrefs = () => (S.prefs || {});
const chFolder = (e) => (chPrefs().chatFolder || {})[e.fkey || e.key] || (e.wf && wfOf(e.wf) ? 'wf:' + e.wf : 'chung');
const chFolderDef = (fk) => { const e = chatEntries().find((x) => x.fkey === fk); return e ? chFolder(e) : 'chung'; };
const chFolderName = (f) => f === 'chung' ? 'Chung' : f.indexOf('wf:') === 0 ? ((wfOf(f.slice(3)) || {}).name || 'Workflow') : f.slice(2);
const chFolders = () => { const L = S.wfs.filter((w) => w.status !== 'draft').map((w) => 'wf:' + w.id).concat((chPrefs().chatProjects || []).map((p) => 'p:' + p)); return L.concat(['chung']); };
async function prefsSave(patch) { if (!db || !S.me) return; S.prefs = Object.assign({}, S.prefs || {}, patch); render(); await save('prefs/' + S.me.id, S.prefs).catch(() => {}); }
/* chat mới: chọn loại (agent của tôi, agent người khác, hỏi chung, nhóm) */
function chatNewPick() {
  const mine = myAgents(); const shared = sharedAgents().filter((a) => a.status === 'active' && !mine.some((x) => x.id === a.id)); const other = S.agents.filter((a) => a.status === 'active' && !a.shared && agSeen(a) && !mine.some((x) => x.id === a.id));
  const q = C.norm(S.draft['cn-q'] || ''); const hit = (a) => !q || C.norm(a.name + ' ' + pname(a.owner) + ' ' + agentUses(a.id).join(' ')).includes(q);
  const it = (a, sub) => '<button type="button" class="czrow" data-a="chat-start" data-id="' + esc(a.id) + '"><span class="av ai sm">' + esc(agIni(a.name)) + '</span><span class="col" style="gap:0;flex:1;min-width:0;text-align:left"><b class="small">' + esc(a.name) + '</b><span class="small muted ell">' + esc(sub) + '</span></span></button>';
  const grp = (l, L, sub) => { L = L.filter(hit); return L.length ? '<span class="chsec">' + l + '</span>' + L.map((a) => it(a, sub(a))).join('') : ''; };
  return '<section class="card" style="gap:10px;max-width:640px"><h2 style="margin:0">Chat mới với</h2><input type="search" id="cn-q" data-lq2="1" placeholder="Tìm agent hoặc người phụ trách…" value="' + esc(S.draft['cn-q'] || '') + '">'
    + '<div class="col" style="gap:0">' + grp('Agent của tôi', mine, (a) => agentUses(a.id).join(' · ') || 'trợ lý riêng') + grp('Agent chung', shared, () => 'hỏi chung, không gắn workflow') + grp('Agent của đồng nghiệp', other, (a) => 'của ' + pname(a.owner) + (agentUses(a.id)[0] ? ' · ' + agentUses(a.id)[0] : '') + ' · chỉ hỏi đáp') + '</div>'
    + '<button type="button" class="czrow" data-a="new-kind" data-v="group">' + ic('team', 's') + '<span style="flex:1;text-align:left"><b class="small">Nhóm mới</b> <span class="small muted">với đồng nghiệp và agent</span></span></button></section>';
}
A['new-kind'] = (d) => { S.draft['new-kind'] = d.v; render(); };
A['chat-start'] = async (d) => { const a = S.agents.find((x) => x.id === d.id); if (!a) return; const key = dmKey(a); const st = await chatLoad(key); if ((st.msgs || []).length) await chatNewSess(key, { kind: 'dm', target: a.id }); if (d.f) { const F = Object.assign({}, chPrefs().chatFolder || {}); F['dm:' + a.id] = d.f; prefsSave({ chatFolder: F }); } location.hash = '#chat-dm-' + a.id; };
/* ghi một tin nhắn thành việc trên Bảng việc */
const todoBtn = (m, src) => '<button type="button" class="lnk small" data-a="todo-add" data-k="' + esc(src.k) + '" data-key="' + esc(src.key) + '" data-at="' + esc(m.at || '') + '" data-l="' + esc(src.label || '') + '" title="Ghi thành việc trên Bảng việc">+ Việc</button>';
/* luôn hiện ở đầu Trò chuyện: System Assistant, agent riêng của bạn, agent các vai bạn giữ */
function chatPins(curAg) {
  const act = (a) => a.status !== 'archived'; const sys = S.agents.filter((a) => a.system && act(a)); const mine = S.agents.filter((a) => act(a) && a.owner === S.me.id && a.personal);
  const role = myAgents().filter((a) => !a.personal && !a.system).slice(0, 3); const L = sys.concat(mine).concat(role).filter((a, i, arr) => arr.findIndex((x) => x.id === a.id) === i);
  if (!L.length) return '';
  return '<div class="col" style="gap:0"><span class="chsec">Trợ lý</span>' + L.map((a) => '<button type="button" class="czrow chl' + (curAg && curAg.id === a.id && !S.draft['hist-view'] ? ' on' : '') + '" data-a="ch-go" data-h="#chat-dm-' + esc(a.id) + '" data-k="" data-i="-1"><span class="av ai sm">' + esc(agIni(a.name)) + '</span><span class="col" style="gap:0;flex:1;min-width:0;text-align:left"><span class="ell">' + esc(a.name) + '</span><span class="small muted ell">' + esc(a.system ? 'hỏi cách dùng và logic hệ thống' : a.personal ? 'agent riêng của bạn' : (agentUses(a.id)[0] || 'agent vai trò của bạn')) + '</span></span></button>').join('') + '</div>';
}
function chatLeft(id, sub, t, curAg) {
  const D = S.draft; const q = C.norm(D['chl-q'] || ''); const pf = D['chl-f'] || 'all'; const pins = chPrefs().chatPin || [];
  const hv = S.draft['hist-view'];
  const base = id === 'tr' ? 'tr:' + sub : id === 'c' ? 'c:' + chatKeyOfRoute() : id === 'dm' ? 'dm:' + ((curAg && curAg.id) || sub) : t ? 'th:' + t.id : '';
  const ck = id === 'c' ? chatKeyOfRoute() : id === 'dm' && curAg ? dmKey(curAg) : '';
  const curKey = base && hv && hv.k === ck ? base + '#' + hv.i : base;
  const all = chatEntries(); const list = all.filter((e) => !q || C.norm(e.title + ' ' + e.meta + ' ' + chFolderName(chFolder(e))).includes(q));
  const row = (e) => '<button type="button" class="czrow chl' + (e.key === curKey ? ' on' : '') + '" data-a="ch-go" data-h="' + esc(e.href) + '" data-k="' + esc(e.ck || '') + '" data-i="' + e.i + '" title="' + esc(e.title + ' — ' + e.meta) + '"><span class="col" style="gap:0;flex:1;min-width:0;text-align:left"><span class="ell">' + (e.type === 'group' ? ic('team', 's') + ' ' : '') + esc(e.title) + '</span><span class="small muted ell">' + esc(e.meta) + '</span></span>' + (e.unread ? '<span class="nb">' + e.unread + '</span>' : '') + '</button>';
  /* nhóm theo workflow / dự án (người dùng đổi được ở menu ⋯ của cuộc chat), mục ghim lên đầu; trong nhóm xếp theo thời gian */
  const G = {}; list.forEach((e) => { const f = pins.includes(e.key) ? '!pin' : chFolder(e); (G[f] = G[f] || []).push(e); });
  const secs = Object.keys(G).sort((a, b) => (a === '!pin' ? -1 : b === '!pin' ? 1 : a === 'chung' ? 1 : b === 'chung' ? -1 : String(G[b][0].at).localeCompare(String(G[a][0].at)))).map((f) => [f === '!pin' ? 'Đã ghim' : chFolderName(f), G[f], f]);
  const nW = tasks().length + unreadN() + (S.todos || []).filter((x) => x.uid === S.me.id && x.status !== 'xong').length;
  const fs = chFolders().filter((f) => all.some((e) => chFolder(e) === f));
  return '<aside class="col chleft" style="gap:8px"><button class="btn pri" data-a="th-new">' + ic('plus', 's') + 'Chat mới</button>'
    + '<a class="czrow' + (id === 'viec' ? ' on' : '') + '" href="#chat-viec">' + ic('check', 's') + '<span style="flex:1">Bảng việc</span>' + (nW ? '<span class="nb">' + nW + '</span>' : '') + '</a>'
    + chatPins(curAg)
    + '<input type="search" id="chl-q" data-lq2="1" placeholder="Tìm cuộc chat…" value="' + esc(D['chl-q'] || '') + '">'
    + (secs.length ? secs.map(([l, L, f]) => { const more = D['chl-more-' + l]; const isWf = f.indexOf('wf:') === 0; return '<div class="col" style="gap:0"><span class="chsec row" style="gap:6px">' + ic(f === '!pin' ? 'pin' : isWf ? 'wf' : f === 'chung' ? 'chat' : 'folder', 's') + '<span style="flex:1">' + esc(l) + '</span><span class="muted" style="font-weight:400">' + L.length + '</span></span>' + (more ? L : L.slice(0, 12)).map(row).join('') + (L.length > 12 ? '<button type="button" class="lnk small" style="padding:4px 8px;text-align:left" data-a="tg" data-k="chl-more-' + esc(l) + '">' + (more ? 'Thu gọn' : 'Xem thêm ' + (L.length - 12)) + '</button>' : '') + '</div>'; }).join('') : '<span class="small muted" style="padding:8px">' + (all.length ? 'Không có cuộc chat khớp.' : 'Chưa có cuộc chat nào. Bấm Chat mới để bắt đầu.') + '</span>')
    + '</aside>';
}
A['ch-go'] = (d) => { if (+d.i >= 0 && d.k) { S.draft['hist-view'] = { k: d.k, i: +d.i }; if (!CHATS[d.k]) chatLoad(d.k); } else delete S.draft['hist-view']; if (location.hash === d.h) render(); else location.hash = d.h; };
A['chl-t'] = (d) => { S.draft['chl-t'] = d.v; render(); };
/* thanh xếp chỗ của cuộc chat đang mở: thư mục và ghim */
function chatBar(key) {
  const e = chatEntries().find((x) => x.key === key); if (!e) return '';
  const f = chFolder(e); const pin = (chPrefs().chatPin || []).includes(key);
  return '<div class="row small" style="gap:8px;flex-wrap:wrap"><span class="muted">' + esc(CH_TYPE[e.type][0]) + '</span><span class="sp"></span><label class="row" style="gap:6px">Thư mục<select data-chfolder="' + esc(key) + '" aria-label="Xếp cuộc chat vào thư mục">' + chFolders().map((x) => '<option value="' + esc(x) + '"' + (x === f ? ' selected' : '') + '>' + esc(chFolderName(x)) + '</option>').join('') + '<option value="+">+ Dự án mới…</option></select></label><button class="btn ghost sm" data-a="ch-pin" data-k="' + esc(key) + '" aria-pressed="' + pin + '">' + ic('pin', 's') + (pin ? 'Bỏ ghim' : 'Ghim') + '</button></div>';
}
A['ch-pin'] = (d) => { const P = (chPrefs().chatPin || []).slice(); const i = P.indexOf(d.k); if (i >= 0) P.splice(i, 1); else P.unshift(d.k); prefsSave({ chatPin: P.slice(0, 20) }); };
document.addEventListener('change', async (e) => { const t = e.target; if (!t || !t.dataset || !t.dataset.chfolder) return; let v = t.value; const k = t.dataset.chfolder;
  if (v === '+') { const n = await ask('Dự án mới', 'Tên dự án (ví dụ "Đối soát VCB", "Quyết toán năm")', { btn: 'Tạo' }); if (!n) { render(); return; } const nm = n.trim().slice(0, 40); const P = (chPrefs().chatProjects || []).filter((x) => x !== nm).concat([nm]); v = 'p:' + nm; await prefsSave({ chatProjects: P }); }
  const F = Object.assign({}, chPrefs().chatFolder || {}); F[k] = v; prefsSave({ chatFolder: F }); });
/* nhóm chat chung của mỗi workflow: tự tạo khi workflow kích hoạt, gồm mọi người giữ vai trò, người thiết lập và agent các vai trò; tự thêm người / agent mới */
let wfgBusy = 0;
function ensureWfGroups() {
  if (!db || !S.me || !S.ready || wfgBusy || !S.thLoaded) return;
  for (const w of S.wfs) {
    if (w.status !== 'active' || !isAdmin(w)) continue;
    const R = rolesOfWf(w).map((r) => [r.id, (w.roles || {})[r.id] || {}]);
    const ppl = [...new Set([w.createdBy].concat(w.admins || []).concat(R.flatMap(([, x]) => (x.people || []).map((p) => p.uid))).filter(Boolean))];
    const ags = [...new Set(R.map(([, x]) => x.agentId).filter(Boolean))].filter((id) => S.agents.some((a) => a.id === id && a.status !== 'archived'));
    const ao = {}; R.forEach(([, x]) => { if (x.agentId && (x.people || [])[0] && x.people[0].uid) ao[x.agentId] = x.people[0].uid; });
    const title = 'Nhóm · ' + (w.name || 'workflow'); const t = (S.ths || []).find((x) => x.wfAuto === w.id) || (S._thAll || []).find((x) => x.wfAuto === w.id);
    if (!t) { wfgBusy = 1; save('threads/wfg-' + w.id, { title, wfAuto: w.id, wf: w.id, members: ppl, agents: ags, agentOf: ao, createdBy: S.me.id, createdAt: nowISO(), updatedAt: nowISO(), msgs: [{ r: 's', t: 'Nhóm chung của workflow ' + (w.name || '') + ', tự tạo khi kích hoạt: mọi thành viên và agent các vai trò. Gọi @tên-agent để hỏi agent của người khác, @tat-ca để mọi agent trả lời.', at: nowISO() }] }).catch(() => {}).finally(() => { wfgBusy = 0; }); return; }
    const addM = ppl.filter((u) => !(t.members || []).includes(u)); const addA = ags.filter((a) => !(t.agents || []).includes(a));
    if (addM.length || addA.length || t.title !== title) { wfgBusy = 1; save('threads/' + t.id, { members: (t.members || []).concat(addM), agents: (t.agents || []).concat(addA), agentOf: Object.assign({}, ao, t.agentOf || {}), title }, true).catch(() => {}).finally(() => { wfgBusy = 0; }); return; }
  }
}
function vThreads(id, sub) {
  const D = S.draft; const list = thMine(); const dms = dmAgents();
  if (!id) id = 'viec';
  const isDm = id === 'dm'; const t = id && id !== 'moi' && id !== 'viec' && id !== 'c' && id !== 'tr' && !isDm ? thOf(id) : null; const curAg = isDm ? (dms.find((x) => x.id === sub) || dms[0]) : null;
  const unread = (g) => g.owner === S.me.id ? (g.inbox || []).filter((q) => q.status === 'open').length : 0;
  const nW = tasks().length + unreadN();
  const left = chatLeft(id, sub, t, curAg);
  let main;
  if (id === 'viec') main = vBoard();
  else if (id === 'tr') { const s2 = stOf(sub); main = s2 ? '<section class="card" style="padding:0;gap:0;display:flex;flex-direction:column" data-cc="1"><div class="row chathead"><span class="col" style="gap:0;flex:1;min-width:0"><b class="ell">Trao đổi · Bảng kê ' + esc(stLabel(s2)) + '</b><span class="small muted ell">' + esc((wfOf(s2.wf) || {}).name || '') + ' · ' + esc(stName(s2)) + '</span></span>' + chatMenu('tr:' + s2.id, 'tr:' + s2.id, [['#st-' + s2.id, 'Mở bảng kê']]) + '<a class="btn ghost sm" href="#st-' + s2.id + '">Mở bảng kê</a></div>' + vStTalk(s2, true) + '</section>' : '<div class="empty">Không mở được (bảng kê đã xoá hoặc bạn không còn quyền xem).</div>'; }
  else if (id === 'c') { const c = ctxFromKey(chatKeyOfRoute()); main = c ? chatPanel(c, true) : '<div class="empty">Không mở được cuộc chat này (bảng kê hoặc hợp đồng đã xoá, hoặc bạn không còn quyền xem).</div>'; }
  else if (isDm) main = vMyChat(sub || (curAg ? curAg.id : null));
  else if (id === 'moi' || (!t && D['th-new'])) {
    const ppl = Object.keys(S.prof || {}).filter((u) => u !== S.me.id); const sel = new Set(D['thn-p'] || []); const sa = new Set(D['thn-a'] || []);
    const tgOpts = [['', 'Không gắn']].concat(S.sts.filter((s) => s.status !== 'superseded').slice(-40).map((s) => ['st:' + s.id, 'Bảng kê ' + stLabel(s)])).concat(S.cts.slice(-40).map((c) => ['ct:' + c.id, 'Hợp đồng ' + ctName(c)]));
    main = '<section class="card" style="gap:12px"><h2 style="margin:0">Nhóm chat mới</h2><label class="f">Tên<input type="text" id="thn-title" value="' + esc(D['thn-title'] || '') + '" placeholder="Ví dụ: VCB T11 lệch VAT"></label>'
      + '<span class="small muted">Nhóm dành cho chủ đề chung (ví dụ "Đối soát Vietcombank", "Phòng Kế toán"). Trao đổi về một bảng kê thì dùng mục Trao đổi &amp; lịch sử trong trang bảng kê.</span>'
      + '<div class="col" style="gap:4px"><b class="small">Người</b><div class="row" style="gap:6px">' + (ppl.map((u) => '<label class="chk small"><input type="checkbox" data-a="thn-p" data-v="' + esc(u) + '"' + (sel.has(u) ? ' checked' : '') + '> ' + esc(pname(u)) + '</label>').join('') || '<span class="small muted">Chưa có thành viên khác.</span>') + '</div></div>'
      + '<div class="col" style="gap:4px"><b class="small">Agent của bạn và agent chung</b><div class="row" style="gap:6px">' + (addableAgents().map((a) => '<label class="chk small"><input type="checkbox" data-a="thn-a" data-v="' + esc(a.id) + '"' + (sa.has(a.id) ? ' checked' : '') + '> ' + esc(agHandle(a)) + (a.shared ? ' (chung)' : '') + '</label>').join('') || '<span class="small muted">Bạn chưa có agent.</span>') + '</div><span class="small muted">Mỗi người tự thêm agent của mình sau khi vào cuộc trò chuyện.</span></div>'
      + '<div class="row"><a class="btn ghost" href="#chat">Huỷ</a><button class="btn pri sp" data-a="th-create">Tạo</button></div></section>';
    main = D['new-kind'] === 'group' ? '<div class="col" style="gap:8px;max-width:640px"><button type="button" class="lnk small" style="align-self:flex-start" data-a="new-kind" data-v="">‹ Chọn agent</button>' + main + '</div>' : chatNewPick();
  } else if (!t) main = '<div class="empty">Chọn một cuộc trò chuyện, hoặc tạo mới. Trong nhóm, gọi <b>@tên-agent</b> để agent trả lời, <b>@tat-ca</b> để mọi agent trả lời. Bấm "Cho agent trao đổi" để các agent tự bàn tối đa ' + AUTO_MAX + ' lượt rồi báo kết luận.</div>';
  else {
    const ags = (t.agents || []).map((x) => S.agents.find((g) => g.id === x)).filter(Boolean); const tg = thTarget(t); const canAdd = thAddable(t); const grp = [...new Set(canAdd.map((x) => x.by))];
    const msgs = (t.msgs || []).map((m) => m.r === 's' ? '<div class="small muted" style="text-align:center">' + esc(m.t) + '</div>' : m.r === 'u' && m.uid === S.me.id ? '<div class="row" style="justify-content:flex-end"><div class="col" style="gap:2px;align-items:flex-end;max-width:80%"><div class="bubble me">' + fmtAt(fmtMd(m.t)) + '</div></div></div>' : '<div class="row" style="gap:8px;align-items:flex-start;max-width:86%">' + (m.r === 'a' ? '<span class="av ai sm">' + esc(agIni(m.agentName)) + '</span>' : avatar(m.uid, 'sm')) + '<div class="col" style="gap:2px"><span class="small muted">' + esc(m.r === 'a' ? m.agentName + ' · ' + (S.agents.find((g) => g.id === m.agentId) ? thAgentBy(t, S.agents.find((g) => g.id === m.agentId)) : 'agent') : pname(m.uid)) + ' · ' + tshow(m.at) + (m.auto ? ' · tự trao đổi' : '') + '</span><div class="bubble' + (m.r === 'a' ? ' ai' : '') + '">' + fmtAt(fmtMd(m.t)) + '</div></div></div>').join('');
    main = '<section class="card" style="padding:0;gap:0;min-height:560px;display:flex;flex-direction:column" data-cc="1"><div class="col" style="gap:6px;padding:12px 16px;border-bottom:1px solid var(--color-border-tertiary)"><div class="row"><b style="flex:1;font-size:16px">' + esc(t.title || 'Không tên') + '</b>' + (ags.length >= 2 ? (S.busy.th && S.thAutoOn ? '<button class="btn sm dan" data-a="th-stop">Dừng trao đổi</button>' : '<button class="btn sm ai" data-a="th-auto" data-id="' + t.id + '"' + (S.busy.th ? ' disabled' : '') + '>Cho agent trao đổi</button>') : '') + chatMenu('th:' + t.id, 'th:' + t.id, tg ? [[tg.href, tg.label]] : []) + '</div>'
      + '<div class="row" style="gap:6px">' + (t.members || []).map((u) => avatar(u, 'sm')).join('') + '<span class="small muted">' + (t.members || []).map(pname).join(', ') + '</span><button type="button" class="lnk small" data-a="th-addp-t">+ Người</button></div>'
      + '<div class="row" style="gap:6px">' + ags.map((g) => '<span class="pskill">' + esc(agHandle(g)) + ' · ' + esc(thAgentBy(t, g)) + ((t.members || []).includes(S.me.id) ? ' <button type="button" class="lnk" data-a="th-rma" data-id="' + t.id + '" data-v="' + g.id + '" aria-label="Bỏ ' + esc(g.name) + '">×</button>' : '') + '</span>').join('') + (canAdd.length ? '<select data-th-adda="' + t.id + '" aria-label="Thêm agent"><option value="">+ Thêm agent</option>' + grp.map((b) => '<optgroup label="' + esc(b) + '">' + canAdd.filter((x) => x.by === b).map((x) => '<option value="' + esc(x.a.id) + '" data-u="' + esc(x.uid || '') + '">' + esc(agHandle(x.a)) + '</option>').join('') + '</optgroup>').join('') + '</select>' : '') + '</div>'
      + (D['th-addp'] ? '<div class="row" style="gap:6px"><select data-th-addp="' + t.id + '"><option value="">Chọn người để thêm</option>' + Object.keys(S.prof || {}).filter((u) => !(t.members || []).includes(u)).map((u) => '<option value="' + esc(u) + '">' + esc(pname(u)) + '</option>').join('') + '</select></div>' : '') + '</div>'
      + '<div class="chatbody" id="th-body" style="min-height:200px">' + (msgs || '<span class="small muted">Gọi @tên-agent để agent trả lời. Agent chỉ đọc dữ liệu trong nhóm; duyệt hộ làm trong Trợ lý của tôi.</span>') + (S.busy.th ? '<span class="small" style="color:var(--color-action-accent-primary-hover)">' + esc(S.busy.th) + '</span>' : '') + '</div>'
      + '<div class="chatfoot"><div class="mwrap"><div id="th-mention" class="mention" role="listbox" aria-label="Gắn tên" hidden></div><textarea id="th-in" rows="2" aria-autocomplete="list" aria-controls="th-mention" placeholder="Nhắn nhóm… gõ @ để chọn người hoặc agent. Enter để gửi">' + esc(D['th-in'] || '') + '</textarea></div><button class="btn pri" data-a="th-send" data-id="' + t.id + '"' + (S.busy.th ? ' disabled' : '') + '>' + ic('send', 's') + 'Gửi</button></div></section>';
  }
  if (t && t.wfAuto && wfOf(t.wfAuto)) main = introCard(wfOf(t.wfAuto), false) + main;
  /* khung chat: ô nhắn luôn ở đáy màn hình, chỉ phần tin nhắn cuộn */
  const conv = isDm || id === 'c' || id === 'tr' || !!t;
  return '<div class="chatgrid">' + left + '<div class="col' + (conv ? ' chatmain' : '') + '" style="gap:12px;min-width:0">' + main + '</div></div>';
}
A['th-new'] = () => { location.hash = '#chat-moi'; };
A['thn-p'] = (d, el) => { const s2 = new Set(S.draft['thn-p'] || []); if (el.checked) s2.add(d.v); else s2.delete(d.v); S.draft['thn-p'] = [...s2]; };
A['thn-a'] = (d, el) => { const s2 = new Set(S.draft['thn-a'] || []); if (el.checked) s2.add(d.v); else s2.delete(d.v); S.draft['thn-a'] = [...s2]; };
A['th-create'] = async () => { const title = ($('#thn-title') || {}).value || ''; if (!title.trim()) return toast('Đặt tên cuộc trò chuyện'); const tg = ($('#thn-tg') || {}).value || ''; const [k, x] = tg.split(':'); const target = k ? { kind: k, id: x, wf: (k === 'st' ? stOf(x) : ctOf(x) || {}).wf } : null;
  const id = rid(); await save('threads/' + id, { title: title.trim().slice(0, 120), members: [S.me.id].concat(S.draft['thn-p'] || []), agents: S.draft['thn-a'] || [], target, createdBy: S.me.id, createdAt: nowISO(), updatedAt: nowISO(), msgs: [{ r: 's', t: pname(S.me.id) + ' tạo cuộc trò chuyện', at: nowISO() }] });
  clearDrafts(['thn-']); logEv(target ? target.wf : '', 'tạo cuộc trò chuyện', title.trim()); location.hash = '#chat-' + id; };
A['th-send'] = (d) => thSend(d.id, ($('#th-in') || {}).value);
A['th-auto'] = async (d) => { S.thAutoOn = 1; try { await thAuto(d.id); } finally { S.thAutoOn = 0; render(); } };
A['th-stop'] = () => { S.thStop = 1; toast('Sẽ dừng sau lượt đang chạy'); };
A['th-rma'] = async (d) => { const t = thOf(d.id); const g = S.agents.find((x) => x.id === d.v); await save('threads/' + d.id, { agents: (t.agents || []).filter((x) => x !== d.v) }, true); await thPush(d.id, [{ r: 's', t: pname(S.me.id) + ' bỏ ' + (g ? g.name : 'agent') + ' khỏi cuộc trò chuyện', at: nowISO() }]); };
document.addEventListener('change', async (e) => { const t = e.target; if (!t.dataset) return;
  if (t.dataset.thAdda && t.value) { const op = t.selectedOptions && t.selectedOptions[0]; await thAddAgent(t.dataset.thAdda, t.value, (op && op.dataset.u) || null); }
  if (t.dataset.thAddp && t.value) { const id = t.dataset.thAddp; const th = thOf(id); await save('threads/' + id, { members: [...new Set((th.members || []).concat([t.value]))] }, true); S.draft['th-addp'] = 0; await thPush(id, [{ r: 's', t: pname(S.me.id) + ' thêm ' + pname(t.value), at: nowISO() }]); } });
/* gõ @ trong ô nhắn nhóm: hiện danh sách người và agent để chọn */
const MN = { items: [], i: 0, start: -1 };
function mnCands(t) {
  const out = [{ k: 'all', h: '@tat-ca', name: 'Tất cả agent', sub: 'mọi agent trong nhóm trả lời' }];
  (t.agents || []).map((x) => S.agents.find((g) => g.id === x)).filter(Boolean).forEach((g) => out.push({ k: 'ag', h: agHandle(g), name: g.name, sub: 'Agent · ' + thAgentBy(t, g) + (g.status === 'paused' ? ' · tạm dừng' : '') }));
  (t.members || []).filter((u) => u !== S.me.id).forEach((u) => out.push({ k: 'u', h: uHandle(u), name: pname(u), sub: 'Người trong nhóm', uid: u }));
  thAddable(t).forEach(({ a, by, uid }) => out.push({ k: 'add', h: agHandle(a), name: a.name, sub: by + ' · chưa trong nhóm, chọn để thêm', agId: a.id, uid }));
  return out;
}
function mnUpdate(ta) {
  const box = $('#th-mention'); const t = thOf(route()[1]); if (!box || !t) return;
  const pre = ta.value.slice(0, ta.selectionStart); const m = pre.match(/(^|\s)@([^\s@]*)$/);
  if (!m) { box.hidden = true; MN.items = []; return; }
  const q = C.norm(m[2]); MN.start = pre.length - m[2].length - 1;
  MN.items = mnCands(t).filter((c) => !q || C.norm(c.name).includes(q) || c.h.slice(1).includes(q.replace(/\s+/g, '-'))).slice(0, 8); MN.i = 0;
  if (!MN.items.length) { box.innerHTML = '<div class="mi muted small">Không có người hoặc agent khớp “' + esc(m[2]) + '”</div>'; box.hidden = false; return; }
  mnDraw(); box.hidden = false;
}
function mnDraw() {
  const box = $('#th-mention'); if (!box) return; let last = '';
  box.innerHTML = MN.items.map((c, i) => { const g = c.k === 'u' ? 'Người' : c.k === 'add' ? 'Thêm agent vào nhóm' : 'Agent trong nhóm'; const hd = g !== last ? '<div class="mh">' + g + '</div>' : ''; last = g;
    return hd + '<div class="mi' + (i === MN.i ? ' on' : '') + '" role="option" aria-selected="' + (i === MN.i) + '" data-mi="' + i + '">' + (c.k === 'u' ? avatar(c.uid, 'sm') : '<span class="av ai sm">' + esc(c.k === 'all' ? '@' : agIni(c.name)) + '</span>') + '<span class="col" style="gap:0;min-width:0;flex:1"><b class="small">' + esc(c.name) + ' <span class="muted" style="font-weight:400">' + esc(c.h) + '</span></b><span class="small muted">' + esc(c.sub) + '</span></span></div>'; }).join('');
}
async function mnPick(i) {
  const c = MN.items[i]; const ta = $('#th-in'); const box = $('#th-mention'); if (!c || !ta) return;
  const end = ta.selectionStart; const v = ta.value.slice(0, MN.start) + c.h + ' ' + ta.value.slice(end);
  ta.value = v; S.draft['th-in'] = v; const pos = MN.start + c.h.length + 1; ta.setSelectionRange(pos, pos); if (box) box.hidden = true; MN.items = []; ta.focus();
  if (c.k === 'add') await thAddAgent(route()[1], c.agId, c.uid || null);
}
document.addEventListener('keydown', (e) => { if (!e.target || e.target.id !== 'th-in') return; const box = $('#th-mention'); const open = box && !box.hidden && MN.items.length;
  if (open && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) { e.preventDefault(); MN.i = (MN.i + (e.key === 'ArrowDown' ? 1 : MN.items.length - 1)) % MN.items.length; mnDraw(); return; }
  if (open && (e.key === 'Enter' || e.key === 'Tab') && !e.isComposing) { e.preventDefault(); mnPick(MN.i); return; }
  if (box && !box.hidden && e.key === 'Escape') { e.preventDefault(); box.hidden = true; MN.items = []; return; }
  if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); const id = route()[1]; if (id) thSend(id, e.target.value); } });
document.addEventListener('input', (e) => { if (e.target && e.target.id === 'th-in') { S.draft['th-in'] = e.target.value; mnUpdate(e.target); } });
document.addEventListener('mousedown', (e) => { const it = e.target.closest && e.target.closest('#th-mention [data-mi]'); if (it) { e.preventDefault(); mnPick(+it.dataset.mi); } });
document.addEventListener('click', (e) => { if (e.target && e.target.id === 'th-in') mnUpdate(e.target); else if (!(e.target.closest && e.target.closest('#th-mention'))) { const b = $('#th-mention'); if (b) b.hidden = true; } });

A['ag-shared'] = async (d, el) => { const a = S.agents.find((x) => x.id === d.id); await save('agents/' + d.id, { shared: !!el.checked }, true); logEv('', el.checked ? 'đặt agent chung' : 'bỏ agent chung', a.name); };
A['th-addp-t'] = () => { S.draft['th-addp'] = !S.draft['th-addp']; render(); };
const dmAgents = () => { const m = myAgents(); return m.concat(sharedAgents().filter((a) => a.status === 'active' && !m.some((x) => x.id === a.id))); };
/* ================= mẫu thư gửi bảng kê: theo tplBangKe + refSubject của Tuân thủ (xperise/Reconciliation, src/lib/email-templates.ts) ================= */
/* lưu email nhập lúc gửi vào danh bạ của hợp đồng (Dataroom): chỉ thêm email chưa có */
/* Email gửi lần này thành email mặc định của hợp đồng (thêm và bớt đều lưu), để lần gửi sau điền sẵn đúng danh sách */
const mailDiff = (ct, to, cc) => { const c0 = ctContacts(ct); const lo = (a) => [...new Set(a.map((e) => String(e).trim().toLowerCase()).filter(Boolean))];
  const t1 = lo(to), c1 = lo(cc).filter((e) => !t1.includes(e)), t0 = lo(c0.to), cc0 = lo(c0.cc); const all0 = t0.concat(cc0), all1 = t1.concat(c1);
  return { to: t1, cc: c1, added: all1.filter((e) => !all0.includes(e)), removed: all0.filter((e) => !all1.includes(e)), same: t1.join() === t0.join() && c1.join() === cc0.join() }; };
async function saveMailContacts(ct, to, cc, keepCc) {
  const d = mailDiff(ct, to, keepCc ? ctContacts(ct).cc : cc); if (d.same || !d.to.length) return false;
  const what = 'lưu email khi gửi bảng kê' + (d.added.length ? ', thêm ' + d.added.join(', ') : '') + (d.removed.length ? ', bỏ ' + d.removed.join(', ') : '') + (!d.added.length && !d.removed.length ? ', đổi To/CC' : '');
  try { await setContacts(ct.id, (c) => { c.to = d.to; c.cc = d.cc; }, what); toast('Đã lưu email vào hợp đồng cho lần gửi sau'); return true; } catch (e) { return false; }
}
A['mail-prev'] = (d) => {
  const s = stOf(d.id); if (!s) return; const X = stState(s); const cts = X.ct ? ctContacts(X.ct) : { to: [], cc: [] };
  const line = (l, v) => '<div class="row small" style="gap:8px;align-items:flex-start"><b style="min-width:72px">' + l + '</b><span style="flex:1">' + v + '</span></div>';
  modal('<h2>Xem trước email gửi khách</h2><span class="small muted">Theo mẫu thư gửi bảng kê của Tuân thủ. Chỉ xem, không gửi.</span>'
    + '<div class="col" style="gap:6px">' + (cts.to.length ? line('Gửi tới', esc(cts.to.join(', '))) : '<div class="alert warn small col" style="gap:8px"><span>Hợp đồng chưa có email nhận. Nhập ở đây để lưu vào hợp đồng (Dataroom).</span><label class="f">Gửi tới<input type="text" id="pv-to" placeholder="email1@khach.vn, email2@khach.vn"></label><label class="f">CC<input type="text" id="pv-cc" value="' + esc(cts.cc.join(', ')) + '"></label><div class="row"><button class="btn sm pri" data-m="save">Lưu vào hợp đồng</button></div></div>') + line('CC', cts.cc.length ? esc(cts.cc.join(', ')) : '<span class="muted">không có</span>') + line('Tiêu đề', esc(mailSubj(s))) + line('Đính kèm', esc(fileName(s))) + '</div>'
    + '<iframe title="Xem trước email" style="width:100%;height:min(520px,calc(100vh - 320px));min-height:300px;border:1px solid var(--color-border-secondary);border-radius:8px;background:#f5f5f5" srcdoc="' + esc(mailHtml(s)) + '"></iframe>'
    + '<div class="row"><button class="btn" data-m="copy">Chép tiêu đề và nội dung</button><button class="btn pri sp" data-m="close">Đóng</button></div>',
    async (a, m, close) => { if (a === 'save') { const list = (id) => String((m.querySelector(id) || {}).value || '').split(/[\s,;]+/).map((x) => x.trim()).filter(Boolean); const to = list('#pv-to'), cc = list('#pv-cc'); if (!to.length) return toast('Nhập email người nhận'); const bad = to.concat(cc).filter((e) => !EMAIL_RE.test(e)); if (bad.length) return toast('Email chưa hợp lệ: ' + bad.join(', ')); if (!X.ct) return toast('Bảng kê chưa gắn hợp đồng'); await saveMailContacts(X.ct, to, cc); close(); setTimeout(() => A['mail-prev'](d), 400); return; } if (a === 'copy') { try { await navigator.clipboard.writeText(mailSubj(s) + '\n\n' + mailPlain(s)); toast('Đã chép'); } catch (e) { toast('Không chép được'); } } });
};
A['mail-copy'] = mailCopy; A['mail-save'] = mailSave; A['sm-mode'] = (d) => { S.draft['sm-' + d.id] = d.v; render(); };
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
    /* kết luận agent: hiện đủ câu (không cắt); phần agent tự hỏi agent khác tách dòng riêng, bỏ mã kỹ thuật cũ (dấu `) */
    const clean = (t) => String(t || '').replace(/`[^`]*`/g, '').replace(/\s+/g, ' ').trim();
    const sum0 = clean(String(rv.summary || '').split(/ Đã hỏi /)[0]); const askOld = / Đã hỏi /.test(rv.summary || '') ? clean(String(rv.summary).split(/ Đã hỏi /).slice(1).join(' Đã hỏi ')) : '';
    const sum = (sum0 ? '<div class="small" style="line-height:20px">' + esc(sum0) + '</div>' : '')
      + (rv.ask ? '<div class="small" style="background:var(--color-surface-secondary);border-radius:8px;padding:6px 10px"><b>Đã hỏi ' + esc(rv.ask.to) + '</b> về "' + esc(rv.ask.q) + '"<div class="muted" style="margin-top:2px">' + esc(clean(rv.ask.a)) + '</div></div>' : askOld ? '<div class="small" style="background:var(--color-surface-secondary);border-radius:8px;padding:6px 10px"><b>Đã hỏi</b> ' + esc(askOld) + '</div>' : '');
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
  const kt = acts(X.wf, 'ketoan'); const edC = canContacts(X.wf); const canSend = (kt || isAdmin(X.wf)) && s.status === 'approved'; const busy = S.busy['send' + id];
  const to = dv('ms-to-' + id, cts.to.join(', ')), cc = dv('ms-cc-' + id, cts.cc.join(', ')), sj = dv('ms-sj-' + id, mailSubj(s));
  const md = X.ct && X.ct.id ? mailDiff(X.ct, mailList(to), mailList(cc)) : { same: true, added: [], removed: [] };
  const sent = s.sent || null;
  const head = '<div class="row"><h2>' + ic('mail', 's') + (canSend ? ' Gửi tự động' : ' Email gửi khách') + '</h2><span class="small muted">' + (canSend ? 'Kiểm người nhận và tiêu đề, xem trước thư, rồi bấm Gửi email ngay' : 'Theo mẫu thư gửi bảng kê của Tuân thủ') + '</span><span class="sp"></span>' + (canSend ? '' : '<button class="btn sm ghost" data-a="mail-copy" data-id="' + id + '">Chép tiêu đề và nội dung</button>') + '</div>';
  const status = sent ? '<div class="alert ok small">' + ic('check', 's') + ' Đã gửi ' + tshow(sent.at) + ' bởi ' + esc(pname(sent.by)) + (sent.via === 'gmail' ? ' qua Gmail' : '') + (sent.to ? ' tới ' + esc(sent.to) : '') + (sent.cc ? ' · CC ' + esc(sent.cc) : '') + '</div>' : (s.status !== 'approved' ? '<div class="alert small">' + ic('info', 's') + ' Xem trước và chuẩn bị người nhận được ngay. Nút gửi mở khi bảng kê đã duyệt đủ chuỗi.</div>' : '');
  const fields = edC ? '<div class="g2"><label class="f">Gửi tới<input type="text" id="ms-to-' + id + '" placeholder="email1@khach.vn, email2@khach.vn" value="' + esc(to) + '"></label><label class="f">CC<input type="text" id="ms-cc-' + id + '" value="' + esc(cc) + '"></label></div>'
      + '<label class="f">Tiêu đề<input type="text" id="ms-sj-' + id + '" value="' + esc(sj) + '"></label>'
      + '<div class="row small" style="gap:12px">' + ic('info', 's') + '<span class="muted">Sửa, thêm, bớt email ở đây thì khi gửi, danh sách này tự lưu vào hợp đồng (Dataroom) cho lần gửi sau' + (md.same ? '' : ': ' + esc([md.added.length ? 'thêm ' + md.added.join(', ') : '', md.removed.length ? 'bỏ ' + md.removed.join(', ') : ''].filter(Boolean).join(' · ') || 'đổi To/CC')) + '</span>' + (!md.same && X.ct && X.ct.id ? '<button class="btn sm ghost" data-a="mail-save2" data-id="' + id + '">Lưu ngay</button>' : '') + (cts.to.length ? '' : '<span class="muted">Hợp đồng chưa có email nhận</span>') + '</div>'
      + '<div class="row small muted">' + ic('file', 's') + '<span>Đính kèm: <b>' + esc(fileName(s)) + '</b></span></div>'
    : '<div class="col" style="gap:6px" class="small"><div class="small"><b>Gửi tới</b> ' + (cts.to.length ? esc(cts.to.join(', ')) : '<span class="muted">chưa có</span>') + '</div><div class="small"><b>CC</b> ' + (cts.cc.length ? esc(cts.cc.join(', ')) : '<span class="muted">không có</span>') + '</div><div class="small"><b>Tiêu đề</b> ' + esc(mailSubj(s)) + '</div><div class="small"><b>Đính kèm</b> ' + esc(fileName(s)) + '</div></div>';
  const send = canSend ? '<div class="row">' + (busy ? '<span class="small" style="color:var(--color-action-accent-primary-hover)">' + esc(busy) + '</span>' : '<span class="small muted" style="flex:1">Gửi từ hộp Gmail của bạn (Gmail đã kết nối với Claude), kèm file bảng kê. Lần đầu Claude sẽ hỏi cho phép. Gửi xong bảng kê tự chuyển sang "Đã gửi, chờ khách".</span>') + '<button class="btn pri" data-a="mail-send" data-id="' + id + '"' + (busy ? ' disabled' : '') + '>' + ic('send', 's') + 'Gửi email ngay</button></div>' : '';
  return '<section class="card">' + head + status + fields + send
    + '<iframe title="Xem trước email gửi khách" style="width:100%;height:min(600px,calc(100vh - 320px));min-height:300px;border:1px solid var(--color-border-secondary);border-radius:8px;background:#f5f5f5" srcdoc="' + esc(mailHtml(s)) + '"></iframe></section>';
}
const mailVals = (s) => { const id = s.id; const X = stState(s); const cts = X.ct ? ctContacts(X.ct) : { to: [], cc: [] }; const g = (k, def) => { const el = $('#ms-' + k + '-' + id); return el ? el.value : dv('ms-' + k + '-' + id, def); }; return { X, to: mailList(g('to', cts.to.join(', '))), cc: mailList(g('cc', cts.cc.join(', '))), sj: String(g('sj', mailSubj(s)) || '').trim() || mailSubj(s) }; };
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
    const f = await buildFile(s, { forCustomer: true }); const xb = await b64buf(f.blob); const lg = await mailLogoB64();
    let html = mailHtml(s); if (lg) html = html.split('src="' + MAIL_LOGO + '"').join('src="cid:att1"');
    const input = { to: v.to, subject: v.sj, htmlBody: html, body: mailPlain(s), attachments: [{ content: xb, filename: f.name, mimeType: XLSX_MIME }].concat(lg ? [{ content: lg, filename: 'xperise-logo.png', mimeType: 'image/png', inline: true }] : []) };
    if (v.cc.length) input.cc = v.cc;
    S.busy['send' + s.id] = 'Đang gửi qua Gmail…'; render();
    const r = await mcp.callTool('Gmail', 'send_message', input); const p = (r && r.payload) || r || {};
    const X = stState(s); if (X.ct && X.ct.id) await saveMailContacts(X.ct, v.to, v.cc);
    const due = C.addWorkdays(today(), (X.p || {}).phanhoi || 10);
    await save('statements/' + s.id, { pricingSnap: prcOf(ctOf(s.contract)), status: 'sent', sendTo: v.to.join(', '), sent: { at: nowISO(), by: S.me.id, to: v.to.join(', '), cc: v.cc.join(', '), subject: v.sj, via: 'gmail', messageId: String(p.id || ''), threadId: String(p.threadId || ''), note: ok || '' }, due: isoDay(due), approvals: (s.approvals || []).concat([{ role: 'ketoan', uid: S.me.id, act: 'gửi khách', note: ok || '', at: nowISO() }]) }, true);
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
/* xoá bảng kê cùng mọi bản điều chỉnh (parent/child), các dòng, chat với agent và nhật ký của nó; người thiết lập hoặc kế toán (kế toán ghi lý do, người thiết lập được báo) */
const canDelSt = (wf) => !!wf && (isAdmin(wf) || acts(wf, 'ketoan'));
A['st-del'] = async (d) => {
  const s = stOf(d.id); if (!s) return;
  const wf = wfOf(s.wf);
  if (!canDelSt(wf)) return toast('Chỉ người thiết lập hoặc kế toán của workflow mới xoá được bảng kê'); const byKt = !isAdmin(wf);
  const ids = [];
  const walk = (x) => { if (!x || ids.includes(x)) return; ids.push(x); const o = stOf(x); if (o) { walk(o.parent); walk(o.child); } S.sts.forEach((y) => { if (y.parent === x || y.child === x) walk(y.id); }); };
  walk(s.id);
  const many = ids.length > 1 ? ' và ' + (ids.length - 1) + ' bản khác' : '';
  const sent = ids.some((x) => ['sent', 'confirmed', 'silent'].includes((stOf(x) || {}).status));
  const note = await ask('Xoá bảng kê ' + stLabel(s) + many + '?', (byKt ? 'Lý do (bắt buộc, gửi người thiết lập). ' : 'Lý do (không bắt buộc). ') + 'Xoá cả các bản điều chỉnh, các dòng, chat với agent và nhật ký của bảng kê. Không khôi phục được.' + (sent ? ' Email đã gửi khách không thu hồi được.' : ''), { btn: 'Xoá bảng kê', optional: !byKt });
  if (note == null || (byKt && !String(note).trim())) return;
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
  if (byKt) notify((wf.admins || [wf.createdBy]).filter((u) => u && u !== S.me.id), { kind: 'xoa_bang_ke', wf: s.wf, t: pname(S.me.id) + ' (Kế toán) đã xoá bảng kê ' + stLabel(s) + many + (note ? ': ' + note : ''), href: '#wf-' + s.wf + '-bangke' });
  toast('Đã xoá bảng kê'); location.hash = '#wf-' + s.wf + '-bangke';
};
const MAIL_TEAL = '#03A695';
const MAIL_LOGO = 'img/xperise-logo.png';
let mailLogoP = null;
const mailLogoB64 = () => mailLogoP || (mailLogoP = fetch(MAIL_LOGO).then((r) => { if (!r.ok) throw new Error('logo'); return r.blob(); }).then(b64buf).catch(() => { mailLogoP = null; return null; }));
const mailKy = (s) => { const d = fromIso(s.from); return d ? 'T' + String(d.getMonth() + 1).padStart(2, '0') + '.' + d.getFullYear() : ''; };
const mailPhamVi = (s) => { if (!s.dot) return null; const a = fromIso(s.from), b = fromIso(s.to); const dm = (x) => String(x.getDate()).padStart(2, '0') + '/' + String(x.getMonth() + 1).padStart(2, '0'); return 'Đợt ' + s.dot + (a && b ? ': ' + dm(a) + '–' + dm(b) : ''); };
const mailNhom = (s) => { const ct = ctOf(s.contract); const t = ct && ct.params && ct.params.ten && cleanName(ct.params.ten.v); return t || s.customerName || s.code || 'Quý khách hàng'; };
const periodInWordsM = (ky) => { const m = String(ky).match(/^T(\d{2})\.(\d{4})$/); return m ? 'tháng ' + m[1] + '/' + m[2] : ky; };
const periodWordsFullM = (ky, pv) => periodInWordsM(ky) + (pv ? ' (' + pv + ')' : '');
const periodFullM = (ky, pv, dot) => [ky].concat(pv ? [pv] : dot && dot > 1 ? ['Đợt ' + dot] : []).join(' · ');
const mailSubj = (s) => '[REF: ' + mailNhom(s) + ' - ' + periodFullM(mailKy(s), mailPhamVi(s), s.dot) + '] Bảng kê đối soát';
/* chân thư chung của xperise (theo mẫu email đặt phòng) */
const MAIL_FT = {
  links: [['Điều khoản', 'https://app.xperise.com/terms'], ['Chính sách', 'https://app.xperise.com/privacy'], ['Liên hệ', 'https://app.xperise.com/contact']],
  ios: 'https://apps.apple.com/vn/app/xperise/id6749258241',
  android: 'https://play.google.com/store/apps/details?id=com.xperise.app',
  iosImg: 'https://files.uts.network/email_assets/appstore_badge.png',
  androidImg: 'https://files.uts.network/email_assets/google_store_badge.png',
  addr: 'Tầng 8, Tòa nhà SATRA Đồng Khởi, Số 58 đường Đồng Khởi, Phường Sài Gòn, Thành phố Hồ Chí Minh, Việt Nam',
  hotline: '(+84) 19002183', tel: '19002183', email: 'cs@xperise.com'
};
const mailBadge = (href, src, alt, w) => '<a href="' + href + '" target="_blank" style="display:inline-block;text-decoration:none;"><img src="' + src + '" alt="' + alt + '" width="' + w + '" height="40" style="display:block;border:0;width:' + w + 'px;height:40px;"></a>';
function mailFooter() {
  const a = 'color:#1f2937;text-decoration:none;';
  const sep = '<span style="color:#c9ced6;padding:0 10px;">|</span>';
  return '<tr><td style="background:#F6F7F9;padding:24px 32px 28px;font-family:Arial,Helvetica,sans-serif;">'
    + '<table width="100%" cellpadding="0" cellspacing="0">'
    + '<tr><td style="padding:0 0 14px;border-bottom:1px solid #e3e6ea;"><img src="' + MAIL_LOGO + '" alt="xperise" width="110" style="display:block;"></td></tr>'
    + '<tr><td style="padding:14px 0;border-bottom:1px solid #e3e6ea;font-size:14px;">' + MAIL_FT.links.map(([t, u]) => '<a href="' + u + '" target="_blank" style="' + a + '">' + t + '</a>').join(sep) + '</td></tr>'
    + '<tr><td style="padding:18px 0 10px;font-size:14px;font-weight:700;color:#1f2937;">Tải ứng dụng xperise</td></tr>'
    + '<tr><td style="padding:0 0 18px;"><table cellpadding="0" cellspacing="0"><tr><td style="padding-right:10px;">' + mailBadge(MAIL_FT.ios, MAIL_FT.iosImg, 'Tải trên App Store', 120) + '</td><td>' + mailBadge(MAIL_FT.android, MAIL_FT.androidImg, 'Tải trên Google Play', 135) + '</td></tr></table></td></tr>'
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

/* ================= Bàn giao "Làm việc với agent qua chat" (đợt 1–3, theo các phương án đề xuất) =================
   - Một nguồn việc chờ: tasks() ; "Việc của tôi" trong Trò chuyện chỉ là cách hiện khác.
   - Một hàm duyệt và một hàm trả về cho mọi nơi (trang bảng kê, thẻ trong chat, duyệt hộ, duyệt nhanh).
   - "Trao đổi & lịch sử" theo bảng kê; bình luận ở collection stcomments; thông báo ở collection notifs; tuỳ chọn email ở prefs/<uid>. */

/* ---------- người nhận theo vai trò ---------- */
const roleUids = (wf, r) => (!wf ? [] : r === 'admin' ? [...new Set([wf.createdBy].concat(wf.admins || []).filter(Boolean))] : [...new Set((((wf.roles || {})[r] || {}).people || []).map((p) => p.uid).filter(Boolean))]);
const approverUids = (s) => [...new Set((s.approvals || []).filter((a) => a.act === 'duyệt' && a.uid && String(a.at || '') >= String(lastSubmitAt(s))).map((a) => a.uid))];
const stHref = (s) => '#st-' + s.id;

/* ---------- thông báo (không gọi AI; nội dung viết sẵn) ---------- */
const NOTIF_KIND = { cho_duyet: 'Tới bước của bạn', agent_duyet: 'Agent đã duyệt trước', da_duyet: 'Đã duyệt', tra_ve: 'Bị trả về', cho_gui: 'Đã duyệt đủ, chờ gửi khách', gui_khach: 'Đã gửi khách', khach_phan_hoi: 'Khách phản hồi', nhac_ten: 'Nhắc tên bạn', agent_hoi: 'Agent khác hỏi agent của bạn', nho_agent: 'Nhờ agent của bạn', de_xuat_skill: 'Đề xuất sửa skill', moi_vai_tro: 'Được giao vai trò', hoi_vai_tro: 'Câu hỏi về vai trò' };
const EMAIL_KIND = { cho_duyet: 'cho_duyet', tra_ve: 'tra_ve', qua_han: 'qua_han' };
const notify = (to, n) => {
  if (!db) return; const me = S.me && S.me.id;
  [...new Set(to || [])].filter((u) => u && u !== me).forEach((u) => db.collection('notifs').add(Object.assign({ to: u, at: nowISO(), read: false, by: me || null, emailKind: EMAIL_KIND[n.kind] || null }, n)).catch(() => {}));
};
const myNotifs = () => (S.notifs || []).slice().sort((a, b) => String(b.at).localeCompare(String(a.at)));
const unreadN = () => myNotifs().filter((n) => !n.read).length;
const notifHref = (n) => n.sid ? '#st-' + n.sid + (n.tab ? '-' + n.tab : '') : n.ctid ? '#ct-' + n.ctid : n.href || '#chat-viec';
/* gom tin cùng loại trong cùng ngày */
function notifGroups(list) {
  const g = []; const by = {};
  list.forEach((n) => { const k = n.kind + '|' + String(n.at || '').slice(0, 10); if (!by[k]) { by[k] = { kind: n.kind, day: String(n.at || '').slice(0, 10), items: [] }; g.push(by[k]); } by[k].items.push(n); });
  return g;
}
const notifReadAll = () => { if (!db) return; myNotifs().filter((n) => !n.read).slice(0, 60).forEach((n) => db.doc('notifs/' + n.id).update({ read: true }).catch(() => {})); };

/* ---------- lượt hiện tại, bước Hai bước áp dụng cho bảng kê tới sau lúc lưu ---------- */
const arrivedAt = (s) => ((s.approvals || []).filter((a) => a.act === 'nộp' || a.act === 'duyệt').pop() || {}).at || '';
/* bảng kê luôn theo các bước hiện tại của workflow (kể cả bảng kê của hợp đồng đã kích hoạt và bảng kê đang mở): đổi cách duyệt thì áp dụng ngay */
const splitFor = (wf, r, s) => { void s; return splitStep(wf, r); };
const stepOfRole = (wf, r) => findStep(wf, (x, g) => g.num === 3 && x.approval && x.role === r) || {};
const agentOffAt = (wf, r) => stepOfRole(wf, r).split === 'khong';

/* ---------- một hàm duyệt, một hàm trả về ---------- */
function approveCheck(s, r, opt) {
  opt = opt || {}; if (!s) return { why: 'Không còn bảng kê này' };
  const wf = wfOf(s.wf); if (!wf) return { why: 'Không thấy workflow' };
  if (!REVIEWING.includes(s.status) || atRole(s) !== r) return { why: 'Bảng kê không còn chờ bước ' + (RNAME[r] || r), stale: true };
  if (!canAct(wf, r)) return { why: 'Bạn không giữ vai trò ' + (RNAME[r] || r) };
  const rv = (s.reviews || {})[r]; const m = agentOffAt(wf, r) ? null : agentOf(wf, r);
  const spl = splitFor(wf, r, s); const fresh = rvFresh(s, r);
  if (spl && m && !fresh && !opt.skip) return { why: 'Agent của ' + RNAME[r] + ' chưa duyệt trước ở lượt này', needAgent: true };
  if (!opt.quick && !opt.skip && fresh && rv && (rv.findings || []).some((f) => !f.decision)) return { why: 'Còn lưu ý của agent chưa xem', needFindings: true };
  const ch = chainOf(wf, s); const i = ch.findIndex((x) => x.role === r);
  const nx = i >= 0 ? ch[i + 1] : ch.find((x) => x.role !== r && !(s.approvals || []).some((a) => a.role === x.role && a.act === 'duyệt' && String(a.at || '') >= String(lastSubmitAt(s))));
  const against = !!(fresh && rv && verdictOf(rv) === 'tra_ve');
  return { ok: true, wf, nx, against, rv, verdict: fresh ? verdictOf(rv) : null };
}

/* ================= agent và người: ghi kết luận agent lúc người quyết, để đo tỷ lệ cùng ý / khác ý và lý do ================= */
function agMark(ap, s, r) { const rv = (s.reviews || {})[r]; if (rv && rvFresh(s, r)) { ap.agentVerdict = verdictOf(rv) === 'tra_ve' ? 'tra_ve' : 'dat'; ap.agentName = rv.agentName || ''; } return ap; }
function ctAgMark(h, ct) { if (ctRvFresh(ct)) { const last = h[h.length - 1]; last.agentVerdict = ((ct.review || {}).flags || []).some((f) => f.level === 'block') ? 'tra_ve' : 'dat'; last.agentName = (ct.review || {}).agent || ''; } return h; }
function agDecisions(wfId) {
  const out = [];
  S.sts.forEach((s) => { if (wfId && s.wf !== wfId) return; (s.approvals || []).forEach((a) => {
    if (!a.uid || !['duyệt', 'trả về'].includes(a.act)) return;
    let ag = a.agentVerdict || (a.againstAgent ? 'tra_ve' : a.quick ? 'dat' : null); if (!ag) return;
    out.push({ kind: 'Bảng kê', name: stLabel(s), href: '#st-' + s.id, wf: s.wf, role: a.role, uid: a.uid, at: a.at, agent: ag, human: a.act === 'duyệt' ? 'dat' : 'tra_ve', note: a.note || '', agentName: a.agentName || '' }); }); });
  S.cts.forEach((c) => { if (wfId && c.wf !== wfId) return; (c.history || []).forEach((h) => { if (!h.agentVerdict) return; out.push({ kind: 'Hợp đồng', name: ctName(c), href: '#ct-' + c.id, wf: c.wf, role: h.role, uid: h.uid, at: h.at, agent: h.agentVerdict, human: /trả về/.test(h.act) ? 'tra_ve' : 'dat', note: h.note || '', agentName: h.agentName || '' }); }); });
  return out.sort((a, b) => String(b.at).localeCompare(String(a.at)));
}
function agreeCard(wfId) {
  const L = agDecisions(wfId); const pct = (a, b) => b ? Math.round(a / b * 100) : 0;
  const head = '<div class="row"><span class="eyebrow">Agent và người</span><span class="sp small muted">Mỗi lần người duyệt hoặc trả về, so với kết luận agent ở bước đó</span></div>';
  if (!L.length) return '<section class="card" style="gap:8px">' + head + '<span class="small muted">Chưa có quyết định nào có kết luận agent đi kèm. Số liệu bắt đầu ghi từ bản này.</span></section>';
  const same = L.filter((x) => x.agent === x.human); const a2r = L.filter((x) => x.agent === 'dat' && x.human === 'tra_ve'); const r2a = L.filter((x) => x.agent === 'tra_ve' && x.human === 'dat');
  const roles = [...new Set(L.map((x) => x.role))];
  const bar = (n) => '<span style="display:inline-block;width:80px;height:6px;border-radius:3px;background:var(--color-border-tertiary);vertical-align:middle;overflow:hidden"><span style="display:block;height:100%;width:' + n + '%;background:var(--color-action-theme-primary)"></span></span>';
  const rows = roles.map((r) => { const R = L.filter((x) => x.role === r); const ok = R.filter((x) => x.agent === x.human).length; return '<tr><td>' + esc(RNAME[r] || r) + '</td><td class="n">' + R.length + '</td><td class="n">' + bar(pct(ok, R.length)) + ' ' + pct(ok, R.length) + '%</td><td class="n">' + R.filter((x) => x.agent === 'dat' && x.human === 'tra_ve').length + '</td><td class="n">' + R.filter((x) => x.agent === 'tra_ve' && x.human === 'dat').length + '</td></tr>'; }).join('');
  const diff = L.filter((x) => x.agent !== x.human).slice(0, 6);
  return '<section class="card" style="gap:12px">' + head
    + '<div class="g3">' + [['Cùng ý', pct(same.length, L.length) + '%', same.length + ' / ' + L.length + ' quyết định'], ['Agent Đạt, người trả về', a2r.length, 'agent bỏ sót: nên bổ sung skill'], ['Agent trả về, người vẫn duyệt', r2a.length, 'agent quá chặt: xem lại quy tắc']].map(([l, n, d]) => '<div class="card flat" style="padding:10px 12px;gap:2px"><span class="small muted">' + l + '</span><b style="font-size:22px;line-height:28px">' + n + '</b><span class="small muted">' + d + '</span></div>').join('') + '</div>'
    + '<div class="tw"><table><thead><tr><th>Bước của vai trò</th><th class="n">Quyết định</th><th class="n">Cùng ý</th><th class="n">Agent Đạt → người trả về</th><th class="n">Agent trả về → người duyệt</th></tr></thead><tbody>' + rows + '</tbody></table></div>'
    + (diff.length ? '<div class="col" style="gap:6px"><span class="eyebrow">Lần khác ý gần đây · lý do của người</span>' + diff.map((x) => '<a class="row small" href="' + x.href + '" style="gap:8px;color:inherit;padding:6px 0;border-top:1px solid var(--color-border-tertiary);align-items:flex-start">' + tag(x.agent === 'dat' ? 'Agent Đạt → trả về' : 'Agent trả về → duyệt', x.agent === 'dat' ? 'err' : 'warn') + '<span class="col" style="gap:0;flex:1"><span><b>' + esc(x.kind + ' ' + x.name) + '</b> · ' + esc(pname(x.uid)) + ' (' + esc(RNAME[x.role] || x.role || '') + ') · ' + tshow(x.at) + '</span><span class="muted">' + esc(x.note || 'Không ghi lý do') + '</span></span></a>').join('') + '</div>' : '')
    + '</section>';
}
async function approveSt(sid, r, opt) {
  opt = opt || {}; const s = stOf(sid); const c = approveCheck(s, r, opt); if (!c.ok) return c;
  if (c.against && !String(opt.note || '').trim()) return { why: 'Agent đề nghị trả về: cần ghi lý do khi vẫn duyệt', needNote: true };
  const { wf, nx } = c; const lab = stLabel(s);
  const ap = { role: r, uid: S.me.id, act: 'duyệt', note: opt.note || '', at: nowISO() };
  if (opt.via) ap.viaAgent = opt.via; if (opt.quick) ap.quick = true; if (c.against) ap.againstAgent = true; if (opt.skip) ap.skipped = opt.skip;
  agMark(ap, s, r);
  await save('statements/' + sid, { status: nx ? 'review' : 'approved', at: nx ? nx.role : null, approvals: (s.approvals || []).concat([ap]) }, true);
  logEv(s.wf, 'duyệt bảng kê (' + RNAME[r] + ')', lab + (opt.quick ? ' · duyệt nhanh, theo kết luận Đạt của agent' : '') + (opt.via ? ' · agent soạn, người xác nhận' : '') + (opt.note ? ' · ' + opt.note : ''), sid);
  const s2 = Object.assign({}, s, { approvals: (s.approvals || []).concat([ap]) });
  if (nx) { notify(roleUids(wf, nx.role), { kind: 'cho_duyet', sid, wf: s.wf, t: 'Bảng kê ' + lab + ' vừa tới bước của bạn (' + (RNAME[nx.role] || nx.role) + ')' }); autoAgentApprove(sid, nx.role); }
  else notify(roleUids(wf, 'ketoan'), { kind: 'cho_gui', sid, wf: s.wf, tab: 'gui', t: 'Bảng kê ' + lab + ' đã duyệt đủ, sẵn sàng gửi khách' });
  notify(roleUids(wf, 'ketoan').concat(approverUids(s2)), { kind: 'da_duyet', sid, wf: s.wf, t: pname(S.me.id) + ' (' + (RNAME[r] || r) + ') đã duyệt ' + lab + (nx ? '; tiếp theo ' + (RNAME[nx.role] || nx.role) : '; đã duyệt đủ') });
  return { ok: true, nx, against: c.against };
}
async function returnSt(sid, r, opt) {
  opt = opt || {}; const s = stOf(sid); if (!s) return { why: 'Không còn bảng kê này' }; const wf = wfOf(s.wf);
  if (!REVIEWING.includes(s.status) || atRole(s) !== r) return { why: 'Bảng kê không còn chờ bước ' + (RNAME[r] || r), stale: true };
  if (!canAct(wf, r)) return { why: 'Bạn không giữ vai trò ' + (RNAME[r] || r) };
  if (!String(opt.note || '').trim()) return { why: 'Trả về phải ghi lý do', needNote: true };
  const ap = { role: r, uid: S.me.id, act: 'trả về', note: opt.note, at: nowISO() }; if (opt.via) ap.viaAgent = opt.via; if (opt.rows) ap.rows = opt.rows; agMark(ap, s, r);
  await save('statements/' + sid, { status: 'returned', returnNote: opt.note, returnRows: opt.rows || [], approvals: (s.approvals || []).concat([ap]) }, true);
  logEv(s.wf, 'trả về bảng kê', stLabel(s) + ' · ' + opt.note + (opt.via ? ' · agent soạn, người xác nhận' : ''), sid);
  notify(roleUids(wf, 'ketoan').concat(approverUids(s)), { kind: 'tra_ve', sid, wf: s.wf, t: pname(S.me.id) + ' (' + (RNAME[r] || r) + ') trả về ' + stLabel(s) + ': ' + opt.note });
  return { ok: true };
}

/* ---------- thẻ Ghi nhớ: chỉ "Đề xuất vào skill chung" hoặc "Không" ---------- */
function offerSkillNote(wf, r, s, reason) {
  const st = stepOfRole(wf, r); const ag = roleAgent(wf, r);
  const cands = (st.skills || []).concat((ag && ag.skills) || []).map((id) => S.skills.find((k) => k.id === id)).filter((k) => k && k.status !== 'archived');
  const uniq = cands.filter((k, i) => cands.findIndex((x) => x.id === k.id) === i);
  if (!uniq.length) return;
  modal('<h2>Ghi nhớ</h2><span class="small muted">Bạn vừa quyết khác kết luận của agent. Đề xuất đưa điều này vào skill chung để agent của vai trò ' + esc(RNAME[r] || r) + ' duyệt giống nhau cho mọi người. Người phụ trách skill duyệt trước khi áp dụng.</span>'
    + '<label class="f">Điều agent nên làm lần sau<textarea id="mem-t">' + esc(reason || '') + '</textarea></label>'
    + '<label class="f">Đưa vào skill<select id="mem-k">' + uniq.map((k) => '<option value="' + esc(k.id) + '">' + esc(k.name) + ' · ' + esc(pname(k.owner)) + '</option>').join('') + '</select></label>'
    + '<div id="mem-r"></div><div class="row"><button class="btn" data-m="close">Không</button><button class="btn pri sp" data-m="ok" id="mem-ok">Cho agent diễn giải</button></div>',
  async (a, m, close) => {
    if (a !== 'ok') return; const t = m.querySelector('#mem-t').value.trim(); if (!t) return toast('Ghi điều cần nhớ');
    const k = S.skills.find((x) => x.id === m.querySelector('#mem-k').value); if (!k) return; const cv = curV(k);
    /* bước 1: agent diễn giải ý người dùng thành quy tắc đúng ngôn ngữ của skill; bước 2: người dùng xác nhận (sửa được) rồi mới gửi */
    if (!m.dataset.stage) {
      const btn = m.querySelector('#mem-ok'); btn.disabled = true; btn.textContent = 'Agent đang diễn giải…';
      let rule = '';
      try { rule = String(await ai(wf, ag ? (MODELS.find((x) => x.id === ag.model) || MODELS[1]) : MODELS[1], 'Người duyệt (' + (RNAME[r] || r) + ') muốn bổ sung vào skill "' + k.name + '" điều sau, viết bằng lời tự nhiên: "' + t + '".\nBối cảnh: bảng kê ' + stLabel(s) + '; người vừa quyết khác kết luận của agent.\nTrích hướng dẫn hiện tại của skill (để dùng đúng thuật ngữ):\n' + String(cv.instructions || '').slice(0, 3000) + '\n\nViết lại ý trên thành 1-3 gạch đầu dòng QUY TẮC cho agent, đúng nghiệp vụ đối soát / bảng kê: nêu điều kiện áp dụng và việc agent phải làm. Không thêm điều người dùng không nói. Chỉ trả về các gạch đầu dòng.') || '').trim(); } catch (e) { rule = ''; }
      m.querySelector('#mem-r').innerHTML = '<label class="f">Agent diễn giải thành quy tắc (sửa được)<textarea id="mem-rt" style="min-height:110px">' + esc(rule || '- ' + t) + '</textarea></label><span class="small muted">Đúng ý thì bấm gửi; chưa đúng thì sửa ngay ở đây.</span>';
      m.dataset.stage = '2'; btn.disabled = false; btn.textContent = 'Đúng ý, đề xuất vào skill'; return;
    }
    const rule = (m.querySelector('#mem-rt') || {}).value || ('- ' + t);
    const p = { id: rid(), at: nowISO(), by: S.me.id, agentId: ag ? ag.id : null, agentName: ag ? ag.name : '', base: k.current, interp: rule, instructions: String(cv.instructions || '').trimEnd() + '\n\n## Ghi nhớ từ người duyệt (' + (RNAME[r] || r) + ', ' + dshow(nowISO()) + ')\n' + rule.trim(), note: 'Từ quyết định khác agent ở ' + stLabel(s) + ': ' + t.slice(0, 400), status: 'pending', from: { sid: s.id, role: r } };
    try { await save('skills/' + k.id, { proposals: (k.proposals || []).filter((q) => q.status === 'pending').slice(-9).concat([p]) }, true); } catch (e) { return toast('Không gửi được đề xuất'); }
    notify([k.owner], { kind: 'de_xuat_skill', href: '#skill-' + k.id, t: pname(S.me.id) + ' đề xuất sửa skill ' + k.name + ': ' + t.slice(0, 140) });
    logEv(s.wf, 'đề xuất vào skill chung', k.name + ' · ' + t.slice(0, 120), s.id); close(); toast('Đã gửi người phụ trách skill duyệt');
  });
}

/* ---------- bình luận theo bảng kê, @người và @agent ---------- */
const stComments = (sid) => (S.stc || []).filter((c) => c.sid === sid).sort((a, b) => String(a.at).localeCompare(String(b.at)));
const personHandle = (uid) => '@' + C.norm(pname(uid)).replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const stPeople = (s) => { const wf = wfOf(s.wf); return [...new Set(['ketoan'].concat(chainOf(wf, Object.assign({}, s, { totals: { total: Infinity } })).map((x) => x.role)).flatMap((r) => roleUids(wf, r)).concat(roleUids(wf, 'admin')))]; };
const stAgentsFor = (s) => { const wf = wfOf(s.wf); const ids = new Set(); ['ketoan'].concat(chainOf(wf, Object.assign({}, s, { totals: { total: Infinity } })).map((x) => x.role)).forEach((r) => { const a = roleAgent(wf, r); if (a) ids.add(a.id); }); dmAgents().forEach((a) => ids.add(a.id)); return [...ids].map((id) => S.agents.find((a) => a.id === id)).filter((a) => a && a.status === 'active'); };
function stOpenTalk(s) {
  const cs = stComments(s.id); const open = [];
  cs.forEach((c, i) => { (c.mUsers || []).forEach((u) => { if (!cs.slice(i + 1).some((y) => y.uid === u && y.r === 'u')) open.push({ c, u }); }); });
  return open;
}
function stTimeline(s) {
  const out = [];
  (s.approvals || []).forEach((a) => out.push({ at: a.at, k: 'ap', a }));
  Object.entries(s.reviews || {}).forEach(([r, rv]) => { if (!rv.split) out.push({ at: rv.at, k: 'rv', r, rv }); });
  stComments(s.id).forEach((c) => out.push({ at: c.at, k: 'c', c }));
  const skip = /^(duyệt bảng kê|trả về bảng kê|nộp bảng kê|agent duyệt bảng kê|agent rà bảng kê)/;
  (S.evs || []).filter((e) => e.target === s.id && !skip.test(e.act || '')).forEach((e) => out.push({ at: e.at, k: 'ev', e }));
  return out.sort((a, b) => String(a.at).localeCompare(String(b.at)));
}
function vStTalk(s, compact) {
  const tl = stTimeline(s); const ths = (S.ths || []).filter((t) => t.target && t.target.kind === 'st' && t.target.id === s.id && (t.members || []).includes(S.me.id));
  const ppl = stPeople(s).filter((u) => u !== S.me.id); const ags = stAgentsFor(s);
  const line = (x) => {
    if (x.k === 'ap') { const a = x.a; const isAg = a.act === 'agent duyệt' || a.act === 'agent trả về'; return '<div class="row" style="gap:8px;align-items:flex-start">' + (isAg ? '<span class="av ai sm">' + esc(agIni(a.agentName || 'AI')) + '</span>' : avatar(a.uid, 'sm')) + '<span class="col" style="gap:2px;flex:1"><span class="small"><b>' + esc(isAg ? (a.agentName || 'Agent') + ' · agent của ' + (RNAME[a.role] || a.role) : pname(a.uid) + ' (' + (RNAME[a.role] || a.role) + ')') + '</b> ' + esc(a.act) + (a.verdict && VERDICT[a.verdict] ? ' ' + tag(VERDICT[a.verdict][0].replace('Agent: ', ''), VERDICT[a.verdict][1]) : '') + (a.quick ? ' ' + tag('Duyệt nhanh', 'info') : '') + (a.againstAgent ? ' ' + tag('Ngược kết luận agent', 'warn') : '') + (a.viaAgent ? ' <span class="muted">· agent soạn, người xác nhận</span>' : '') + '</span>' + (a.note ? '<span class="small">' + esc(a.note) + '</span>' : '') + '<span class="small muted">' + tshow(a.at) + '</span></span></div>'; }
    if (x.k === 'rv') return '<div class="row" style="gap:8px;align-items:flex-start"><span class="av ai sm">' + esc(agIni(x.rv.agentName || 'AI')) + '</span><span class="col" style="gap:2px;flex:1"><span class="small"><b>' + esc(x.rv.agentName || 'Agent') + ' · agent của ' + esc(RNAME[x.r] || x.r) + '</b> rà soát · ' + (x.rv.findings || []).length + ' phát hiện</span><span class="small">' + esc(x.rv.summary || '') + '</span><span class="small muted">' + tshow(x.rv.at) + '</span></span></div>';
    if (x.k === 'ev') return '<div class="small muted" style="padding-left:32px">' + esc(pname(x.e.uid)) + ' ' + esc(x.e.act) + (x.e.detail ? ': ' + esc(String(x.e.detail).slice(0, 160)) : '') + ' · ' + tshow(x.e.at) + '</div>';
    const c = x.c;
    if (c.r === 'x') return '<div class="row" style="gap:8px;align-items:flex-start"><span class="av ai sm">' + esc(agIni(c.fromName || 'AI')) + '</span><span class="col" style="gap:2px;flex:1;border-left:2px solid var(--color-border-secondary);padding-left:8px"><span class="small"><b>' + esc(c.fromName) + '</b> hỏi <b>' + esc(c.toName) + '</b>' + (c.auto ? ' <span class="muted">· tự hỏi khi duyệt trước</span>' : c.uid ? ' <span class="muted">· theo yêu cầu của ' + esc(pname(c.uid)) + '</span>' : '') + '</span><span class="small">“' + esc(c.q) + '”</span><span class="small"><b>Trả lời:</b> ' + esc(String(c.a || '').slice(0, 600)) + '</span><span class="small muted">' + tshow(c.at) + '</span></span></div>';
    return '<div class="row" style="gap:8px;align-items:flex-start">' + (c.r === 'a' ? '<span class="av ai sm">' + esc(agIni(c.agentName || 'AI')) + '</span>' : avatar(c.uid, 'sm')) + '<span class="col" style="gap:2px;flex:1"><span class="small"><b>' + esc(c.r === 'a' ? c.agentName : pname(c.uid)) + '</b> <span class="muted">· ' + tshow(c.at) + '</span></span><div class="bubble' + (c.r === 'a' ? ' ai' : '') + '" style="max-width:100%">' + fmtAt(fmtMd(c.t)) + '</div></span></div>';
  };
  const open = stOpenTalk(s);
  const inner = ''
    + (open.length ? '<div class="alert warn small">' + open.map((o) => esc(pname(o.c.uid)) + ' hỏi ' + esc(pname(o.u)) + ', chưa trả lời').join(' · ') + '</div>' : '')
    + '<div class="col talkbody" id="stc-body" style="gap:12px">' + (tl.map(line).join('') || '<span class="small muted">Chưa có gì.</span>') + (S.busy['stc' + s.id] ? '<span class="small" style="color:var(--color-action-accent-primary-hover)">' + esc(S.busy['stc' + s.id]) + '</span>' : '') + '</div>'
    + '<div class="col" style="gap:6px;border-top:1px solid var(--color-border-secondary);padding-top:12px"><textarea id="stc-in" rows="2" placeholder="Bình luận… gõ @tên người để báo họ, @tên-agent để agent trả lời ngay tại đây">' + esc(S.draft['stc-in'] || '') + '</textarea>'
    + '<div class="row" style="gap:4px;flex-wrap:wrap"><span class="small muted">Gắn tên:</span>' + ppl.map((u) => '<button type="button" class="lnk small" data-a="stc-at" data-v="' + esc(personHandle(u)) + '">' + esc(personHandle(u)) + '</button>').join(' ') + ags.map((a) => '<button type="button" class="lnk small" data-a="stc-at" data-v="' + esc(agHandle(a)) + '">' + esc(agHandle(a)) + '</button>').join(' ') + '<span class="sp"></span><button class="btn pri sm" data-a="stc-send" data-id="' + s.id + '"' + (S.busy['stc' + s.id] ? ' disabled' : '') + '>' + ic('send', 's') + 'Gửi</button></div></div>';
  if (compact) return '<div class="col talkwrap" style="gap:12px;padding:12px 16px">' + inner + '</div>';
  return '<div class="g75" style="align-items:start"><section class="card" style="gap:12px"><div class="row"><h2>Trao đổi &amp; lịch sử</h2><span class="sp small muted">Ai xem được bảng kê thì thấy mục này</span></div>'
    + (open.length ? '<div class="alert warn small">' + open.map((o) => esc(pname(o.c.uid)) + ' hỏi ' + esc(pname(o.u)) + ', chưa trả lời').join(' · ') + '</div>' : '')
    + '<div class="col talkbody" id="stc-body" style="gap:12px">' + (tl.map(line).join('') || '<span class="small muted">Chưa có gì.</span>') + (S.busy['stc' + s.id] ? '<span class="small" style="color:var(--color-action-accent-primary-hover)">' + esc(S.busy['stc' + s.id]) + '</span>' : '') + '</div>'
    + '<div class="col" style="gap:6px;border-top:1px solid var(--color-border-secondary);padding-top:12px"><textarea id="stc-in" rows="2" placeholder="Bình luận… gõ @tên người để báo họ, @tên-agent để agent trả lời ngay tại đây">' + esc(S.draft['stc-in'] || '') + '</textarea>'
    + '<div class="row" style="gap:4px;flex-wrap:wrap"><span class="small muted">Gắn tên:</span>' + ppl.map((u) => '<button type="button" class="lnk small" data-a="stc-at" data-v="' + esc(personHandle(u)) + '">' + esc(personHandle(u)) + '</button>').join(' ') + ags.map((a) => '<button type="button" class="lnk small" data-a="stc-at" data-v="' + esc(agHandle(a)) + '">' + esc(agHandle(a)) + '</button>').join(' ') + '<span class="sp"></span><button class="btn pri sm" data-a="stc-send" data-id="' + s.id + '"' + (S.busy['stc' + s.id] ? ' disabled' : '') + '>' + ic('send', 's') + 'Gửi</button></div></div></section>'
    + '<aside class="col" style="gap:12px"><section class="card" style="gap:8px"><b>Hỏi agent (chỉ bạn thấy)</b><span class="small muted">Chat riêng với agent về bảng kê này vẫn dùng được, người khác không thấy.</span>' + chatBtn() + '</section>'
    + (ths.length ? '<section class="card" style="gap:6px"><b>Nhóm cũ gắn với bảng kê</b>' + ths.map((t) => '<a class="small" href="#chat-' + esc(t.id) + '">' + esc(t.title || 'Nhóm') + '</a>').join('') + '</section>' : '') + '</aside></div>';
}

/* ---------- danh sách Bảng kê, Hợp đồng ---------- */
const stHasNote = (s) => Object.entries(s.reviews || {}).some(([r, rv]) => rvFresh(s, r) && (['dat_luu_y', 'tra_ve'].includes(verdictOf(rv)) || (rv.findings || []).some((f) => !f.decision)));
const stWaitsMe = (s) => { const wf = wfOf(s.wf); if (!wf) return false; const r = S.acting; if (REVIEWING.includes(s.status)) return atRole(s) === r && canAct(wf, r); if (r === 'ketoan' && canAct(wf, 'ketoan')) return ['draft', 'returned', 'approved', 'disputed'].includes(s.status); return false; };
function vStList() {
  const D = S.draft; const tab = D['bl-t'] || 'cho'; const q = C.norm(D['bl-q'] || ''); const fN = D['bl-n']; const fO = D['bl-o'];
  const all = S.sts.filter((s) => s.status !== 'superseded' && wfOf(s.wf));
  const T = { cho: all.filter(stWaitsMe), duyet: all.filter((s) => REVIEWING.includes(s.status)), gui: all.filter((s) => ['sent', 'disputed', 'confirmed', 'silent'].includes(s.status)), tat: all };
  let list = T[tab] || all;
  if (q) list = list.filter((s) => C.norm(stLabel(s) + ' ' + (s.customerName || '') + ' ' + periodName(s) + ' ' + ((wfOf(s.wf) || {}).name || '')).includes(q));
  if (fN) list = list.filter(stHasNote); if (fO) list = list.filter((s) => stOpenTalk(s).length);
  list = list.slice().sort((a, b) => String(arrivedAt(b) || b.createdAt || '').localeCompare(String(arrivedAt(a) || a.createdAt || '')));
  const ktWfs = S.wfs.filter((w) => w.status === 'active' && canAct(w, 'ketoan'));
  const where = (s) => { const wf = wfOf(s.wf); if (REVIEWING.includes(s.status)) { const r = atRole(s); const st = stepOfRole(wf, r); const since = arrivedAt(s); const due = since && st.sla ? new Date(Date.parse(since) + (+st.sla) * 3600e3) : null; return esc(RNAME[r] || r) + '<div class="small muted">' + (since ? 'từ ' + tshow(since) : '') + (due ? ' · hạn ' + tshow(due.toISOString()) : '') + '</div>'; } return esc(stName(s)); };
  const agentCell = (s) => { if (!REVIEWING.includes(s.status)) return ''; const r = atRole(s); const rv = (s.reviews || {})[r]; if (!rvFresh(s, r) || !rv) return '<span class="small muted">' + (splitFor(wfOf(s.wf), r, s) ? 'Đang rà trước' : '—') + '</span>'; const v = verdictOf(rv); return tag(VERDICT[v][0].replace('Agent: ', ''), VERDICT[v][1]); };
  return '<div class="row" style="align-items:flex-end"><div class="col" style="gap:4px"><h1>Bảng kê</h1><p class="sub">Mọi bảng kê bạn xem được. Bấm vào dòng để mở.</p></div><span class="sp"></span>' + (S.acting === 'ketoan' && ktWfs.length ? ktWfs.map((w) => '<a class="btn pri" href="#stnew-' + w.id + '">' + ic('plus', 's') + 'Tạo bảng kê' + (ktWfs.length > 1 ? ' · ' + esc(w.name) : '') + '</a>').join('') : '') + '</div>'
    + '<nav class="tabs line">' + [['cho', 'Chờ tôi'], ['duyet', 'Đang duyệt'], ['gui', 'Đã gửi khách'], ['tat', 'Tất cả']].map(([k, l]) => '<a href="#bangke" data-a="bl-t" data-v="' + k + '" class="' + (tab === k ? 'on' : '') + '">' + l + ' <span class="muted">' + T[k].length + '</span></a>').join('') + '</nav>'
    + '<div class="row" style="gap:8px"><input type="search" id="bl-q" data-lq2="1" placeholder="Tìm theo tên, khách, kỳ…" value="' + esc(D['bl-q'] || '') + '" style="flex:1 1 260px;width:auto"><div class="chips"><button data-a="bl-f" data-v="bl-n" class="' + (fN ? 'on' : '') + '" aria-pressed="' + !!fN + '">Có lưu ý</button><button data-a="bl-f" data-v="bl-o" class="' + (fO ? 'on' : '') + '" aria-pressed="' + !!fO + '">Có trao đổi chưa xong</button></div></div>'
    + (list.length ? '<section class="card" style="padding:0"><div class="tw"><table><thead><tr><th>Bảng kê</th><th>Kỳ</th><th class="n">Tổng (gồm VAT)</th><th>Đang ở bước</th><th>Agent</th></tr></thead><tbody>' + list.map((s) => { const op = stOpenTalk(s)[0]; return '<tr class="click" data-go="#st-' + s.id + '"><td><b>' + esc(stLabel(s)) + '</b><div class="small muted">' + esc((wfOf(s.wf) || {}).name || '') + '</div>' + (op ? '<div class="small" style="color:var(--color-content-warning,#b07d00)">' + esc(pname(op.c.uid)) + ' hỏi ' + esc(pname(op.u)) + ', chưa trả lời</div>' : '') + '</td><td class="small">' + dshow(s.from) + '–' + dshow(s.to) + '</td><td class="n">' + ((s.totals || {}).total != null ? vnd(s.totals.total) : '—') + '</td><td class="small">' + where(s) + '</td><td>' + agentCell(s) + '</td></tr>'; }).join('') + '</tbody></table></div></section>' : '<div class="empty">' + (tab === 'cho' ? 'Không có bảng kê nào chờ vai trò ' + esc(RNAME[S.acting] || '') + '.' : 'Không có bảng kê khớp.') + '</div>');
}
function vCtList() {
  const D = S.draft; const tab = D['cl-t'] || 'cho'; const q = C.norm(D['cl-q'] || '');
  const all = S.cts.filter((c) => wfOf(c.wf));
  const waits = (c) => { const wf = wfOf(c.wf); const r = S.acting; return (r === ctPrep(wf) && canAct(wf, r) && ['new', 'draft', 'returned'].includes(c.status)) || (r === ctRole(wf) && canAct(wf, r) && c.status === 'submitted') || (r === 'admin' && isAdmin(wf) && c.status === 'approved'); };
  const T = { cho: all.filter(waits), dang: all.filter((c) => !['active', 'superseded'].includes(c.status)), hl: all.filter((c) => c.status === 'active'), tat: all };
  let list = T[tab] || all; if (q) list = list.filter((c) => C.norm(ctName(c) + ' ' + (((c.params || {}).so || {}).v || '') + ' ' + (c.fileName || '')).includes(q));
  const ktWfs = S.wfs.filter((w) => w.status === 'active' && canAct(w, ctPrep(w)));
  return '<div class="row" style="align-items:flex-end"><div class="col" style="gap:4px"><h1>Hợp đồng</h1><p class="sub">Hợp đồng và phụ lục của khách trong các quy trình bạn tham gia.</p></div><span class="sp"></span>' + (S.acting === 'ketoan' && ktWfs.length ? ktWfs.map((w) => '<button class="btn pri" data-a="ct-new" data-id="' + w.id + '">' + ic('plus', 's') + 'Tải hợp đồng' + (ktWfs.length > 1 ? ' · ' + esc(w.name) : '') + '</button>').join('') : '') + '</div>'
    + '<nav class="tabs line">' + [['cho', 'Chờ tôi'], ['dang', 'Đang xử lý'], ['hl', 'Đang hiệu lực'], ['tat', 'Tất cả']].map(([k, l]) => '<a href="#dataroom" data-a="cl-t" data-v="' + k + '" class="' + (tab === k ? 'on' : '') + '">' + l + ' <span class="muted">' + T[k].length + '</span></a>').join('') + '</nav>'
    + '<input type="search" id="cl-q" data-lq2="1" placeholder="Tìm theo khách, số hợp đồng, tệp…" value="' + esc(D['cl-q'] || '') + '">'
    + (list.length ? '<section class="card" style="padding:0"><div class="tw"><table><thead><tr><th>Khách · số HĐ</th><th>Tệp</th><th>Quy trình</th><th>Trạng thái</th></tr></thead><tbody>' + list.map((c) => '<tr class="click" data-go="#ct-' + c.id + '"><td><b>' + esc(ctName(c)) + '</b><div class="small muted">' + esc(((c.params || {}).so || {}).v || '') + '</div></td><td class="small">' + esc(ctFiles(c).map((f) => f.name).join(' + ')) + '</td><td class="small">' + esc((wfOf(c.wf) || {}).name || '') + '</td><td>' + tag(ctStName(c) || c.status, CT_TONE[c.status]) + '</td></tr>').join('') + '</tbody></table></div></section>' : '<div class="empty">Không có hợp đồng khớp.</div>');
}

/* ---------- Việc của tôi ---------- */
const quickOn = (wf, r) => !!stepOfRole(wf, r).quick;
function quickList() {
  const r = S.acting; return S.sts.filter((s) => { const wf = wfOf(s.wf); if (!wf || !REVIEWING.includes(s.status) || atRole(s) !== r || !quickOn(wf, r)) return false; const c = approveCheck(s, r, { quick: true }); if (!c.ok || c.verdict !== 'dat') return false; if (((s.totals || {}).total || 0) > ((wf.options || {}).ceoThreshold || 2500000000)) return false; const g = (s.gate || {})[r]; if (g && g.v === 'ret') return false; return true; });
}
function workCard(t) {
  const m = /^#st-([^-]+)/.exec(t.href || ''); const s = m && stOf(m[1]);
  if (s && REVIEWING.includes(s.status) && atRole(s) === S.acting) {
    const r = S.acting; const wf = wfOf(s.wf); const c = approveCheck(s, r); const rv = (s.reviews || {})[r]; const fresh = rvFresh(s, r); const v = fresh && rv ? verdictOf(rv) : null;
    const prev = (s.approvals || []).filter((a) => String(a.at || '') >= String(lastSubmitAt(s)) && (a.act === 'duyệt' || a.act === 'nộp')).map((a) => pname(a.uid) + ' (' + (RNAME[a.role] || a.role) + ')').join(' → ');
    const ch = chainOf(wf, s); const i = ch.findIndex((x) => x.role === r);
    const fl = fresh && rv ? (rv.findings || []) : []; const col = (sv) => sv === 'high' ? 'var(--color-content-negative)' : sv === 'medium' ? 'var(--color-content-warning,#e8a600)' : 'var(--color-content-positive,#3bb37b)';
    return '<div class="card" style="gap:8px;border-color:' + (v === 'tra_ve' ? 'var(--color-content-negative)' : 'var(--color-border-secondary)') + '"><div class="row" style="gap:8px"><span class="ic32">BK</span><span class="col" style="gap:0;flex:1"><b>Duyệt bảng kê ' + esc(stLabel(s)) + '</b><span class="small muted">' + esc(wf.name) + ' · Bước ' + (i + 2) + '/' + (ch.length + 2) + ' · ' + vnd((s.totals || {}).total) + ' đ</span></span>' + (v ? tag(VERDICT[v][0], VERDICT[v][1]) : splitFor(wf, r, s) ? tag('Agent đang rà trước', 'info') : '') + '</div>'
      + (fresh && rv ? '<div class="small"><b>' + esc(rv.agentName || 'Agent') + ':</b> ' + esc(rv.summary || '') + '</div>' + (fl.length ? '<div class="col" style="gap:2px">' + fl.slice(0, 4).map((f) => '<span class="small row" style="gap:6px"><span style="width:8px;height:8px;border-radius:50%;background:' + col(f.severity) + ';flex:none"></span>' + esc(f.title) + (f.decision ? ' <span class="muted">· đã xem</span>' : '') + '</span>').join('') + '</div>' : '') : '')
      + (prev ? '<span class="small muted">Đã qua: ' + esc(prev) + '</span>' : '')
      + '<div class="row" style="gap:6px">' + (c.ok ? '<button class="btn pri sm" data-a="w-ok" data-id="' + s.id + '" data-r="' + r + '">' + (v === 'tra_ve' ? 'Vẫn duyệt' : 'Xác nhận duyệt') + '</button>' : c.needAgent && agentOf(wf, r) ? '<button class="btn ai sm" data-a="review" data-id="' + s.id + '" data-r="' + r + '"' + (S.busy['rv' + s.id] ? ' disabled' : '') + '>' + (S.busy['rv' + s.id] ? 'Agent đang duyệt…' : 'Cho agent duyệt') + '</button>' : '<span class="small muted">' + esc(c.why || '') + '</span>') + '<button class="btn dan sm" data-a="w-ret" data-id="' + s.id + '" data-r="' + r + '">Trả về</button><a class="btn sm" href="#st-' + s.id + '">Mở bảng kê</a>' + (c.needFindings ? '<a class="btn ghost sm" href="#st-' + s.id + '-kiemtra">Xem lưu ý</a>' : '') + '</div></div>';
  }
  if (s && s.status === 'approved' && S.acting === 'ketoan') return '<div class="card" style="gap:8px"><div class="row" style="gap:8px"><span class="ic32">BK</span><span class="col" style="gap:0;flex:1"><b>Gửi khách bảng kê ' + esc(stLabel(s)) + '</b><span class="small muted">Đã duyệt đủ · email soạn sẵn theo mẫu</span></span></div><div class="row" style="gap:6px"><a class="btn pri sm" href="#st-' + s.id + '-gui">Xem email và gửi khách</a></div></div>';
  return '<a class="task" href="' + t.href + '"><span class="ic32">' + (/hợp đồng|tham số|cấu hình/i.test(t.t) ? 'HĐ' : /bảng kê/i.test(t.t) ? 'BK' : /vai trò/i.test(t.t) ? 'VT' : 'WF') + '</span><span class="col" style="gap:0;flex:1"><b>' + esc(t.t) + '</b><span class="small muted">' + esc(t.wf.name) + ' · ' + esc(t.d) + '</span></span>' + tag(t.tone === 'err' ? 'Bị trả về' : t.tone === 'warn' ? 'Chờ bạn' : 'Mới', t.tone) + '<span class="btn sm">Mở</span></a>';
}

/* ================= Bảng việc: việc hệ thống giao + việc ghi lại từ chat, ở một chỗ để theo dõi và tinh chỉnh ================= */
const TD_COL = [['can', 'Cần làm'], ['dang', 'Đang làm'], ['xong', 'Xong']];
const todoHref = (x) => { const sr = x.src || {}; if (sr.k === 'dm') return '#chat-dm-' + String(sr.key || '').replace('dm-' + (x.uid || '') + '-', ''); if (sr.k === 'c') return '#chat-c-' + sr.key; if (sr.k === 'th') return '#chat-' + sr.key; return x.href || ''; };
function boardCard() {
  if (!S.me) return '';
  const team = pvCan() && !S.pv && S.draft['td-sc'] === 'team';
  const all = (S.todos || []).filter((x) => team || x.uid === S.me.id).sort((a, b) => String(b.at || '').localeCompare(String(a.at || '')));
  const card = (x) => { const h = todoHref(x); const i = TD_COL.findIndex((c) => c[0] === (x.status || 'can'));
    return '<div class="card" style="padding:10px;gap:4px;box-shadow:none"><span class="small" style="white-space:pre-wrap">' + esc(String(x.t || '').slice(0, 220)) + '</span>'
      + '<span class="small muted">' + (team ? esc(pname(x.uid)) + ' · ' : '') + (x.src && x.src.label ? esc(x.src.label) + ' · ' : '') + tshow(x.at) + '</span>'
      + '<div class="row" style="gap:6px">' + (h ? '<a class="lnk small" href="' + h + '">Mở chat</a>' : '') + '<span class="sp"></span>'
      + (x.uid === S.me.id ? (i > 0 ? '<button type="button" class="btn ghost sm" data-a="todo-mv" data-id="' + x.id + '" data-v="' + TD_COL[i - 1][0] + '" title="Lùi về ' + TD_COL[i - 1][1] + '">‹</button>' : '') + (i < 2 ? '<button type="button" class="btn ghost sm" data-a="todo-mv" data-id="' + x.id + '" data-v="' + TD_COL[i + 1][0] + '" title="Chuyển sang ' + TD_COL[i + 1][1] + '">›</button>' : '<button type="button" class="btn ghost sm" data-a="todo-del" data-id="' + x.id + '" title="Xoá việc">' + ic('x', 's') + '</button>') : '') + '</div></div>'; };
  return '<section class="card" style="gap:10px"><div class="row" style="gap:8px"><span class="eyebrow">Việc ghi lại</span><span class="small muted">Bấm "+ Việc" dưới một tin nhắn ở bất kỳ cuộc chat nào để ghi vào đây</span><span class="sp"></span>'
    + (pvCan() && !S.pv ? '<div class="chips">' + [['me', 'Của tôi'], ['team', 'Cả nhóm']].map(([k, l]) => '<button data-a="td-sc" data-v="' + k + '" class="' + ((S.draft['td-sc'] || 'me') === k ? 'on' : '') + '">' + l + '</button>').join('') + '</div>' : '') + '</div>'
    + '<div class="row" style="gap:8px"><input type="text" id="td-new" placeholder="Thêm việc, ví dụ: hỏi lại khách về phí đổi vé" style="flex:1" value="' + esc(S.draft['td-new'] || '') + '"><button class="btn sm" data-a="todo-new">Thêm</button></div>'
    + '<div class="g3" style="align-items:start">' + TD_COL.map(([k, l]) => { const L = all.filter((x) => (x.status || 'can') === k); const shown = k === 'xong' ? L.slice(0, 8) : L;
      return '<div class="col" style="gap:8px;background:var(--color-background-secondary,#f6f7f8);border-radius:10px;padding:10px;min-height:80px"><div class="row"><b class="small">' + l + '</b><span class="sp small muted">' + L.length + '</span></div>' + (shown.map(card).join('') || '<span class="small muted">Trống</span>') + '</div>'; }).join('') + '</div></section>';
}
A['td-sc'] = (d) => { S.draft['td-sc'] = d.v; render(); };
A['todo-new'] = async () => { const el = $('#td-new'); const t = ((el && el.value) || '').trim(); if (!t) return toast('Nhập nội dung việc'); delete S.draft['td-new']; await db.collection('todos').add({ uid: S.me.id, t, status: 'can', at: nowISO() }); toast('Đã thêm vào Bảng việc'); };
A['todo-mv'] = async (d) => { await save('todos/' + d.id, { status: d.v, movedAt: nowISO() }, true); };
A['todo-del'] = async (d) => { if ((await ask('Xoá việc này khỏi Bảng việc?', 'Ghi chú (không bắt buộc)', { btn: 'Xoá', optional: true })) == null) return; await db.doc('todos/' + d.id).delete(); };
A['todo-add'] = async (d) => {
  const st = await chatLoad(d.key); const m = (st.msgs || []).find((x) => (x.at || '') === d.at) || {};
  const t = await ask('Ghi thành việc', 'Nội dung việc', { btn: 'Ghi vào Bảng việc', value: String(m.t || '').replace(/\s+/g, ' ').slice(0, 200) }); if (!t) return;
  await db.collection('todos').add({ uid: S.me.id, t, status: 'can', at: nowISO(), src: { k: d.k, key: d.key, at: d.at, label: d.l } }); toast('Đã ghi vào Bảng việc');
};
const vBoard = () => vMyWork();
function vMyWork() {
  const T = tasks(); const r = S.acting; const Q = quickList(); const N = myNotifs().slice(0, 80); const pr = (S.prefs || {}).email || {};
  if (N.some((n) => !n.read)) setTimeout(notifReadAll, 1500);
  const groups = notifGroups(N);
  const gline = (g) => { const one = g.items[0]; if (g.items.length === 1) return '<a class="row small" style="gap:8px;padding:8px 0;border-top:1px solid var(--color-border-tertiary);color:inherit" href="' + notifHref(one) + '">' + (one.read ? '' : '<span style="width:8px;height:8px;border-radius:50%;background:var(--color-action-theme-primary);flex:none"></span>') + '<span style="flex:1">' + esc(one.t) + '</span><span class="muted">' + tshow(one.at) + '</span></a>';
    const unread = g.items.filter((n) => !n.read).length; return '<details style="border-top:1px solid var(--color-border-tertiary);padding:8px 0"><summary class="small" style="cursor:pointer">' + (unread ? '<b>' : '') + esc((NOTIF_KIND[g.kind] || g.kind) + ': ' + g.items.length + ' tin') + (unread ? '</b>' : '') + ' <span class="muted">· ' + dshow(g.day) + '</span></summary>' + g.items.map((n) => '<a class="small" style="display:block;padding:4px 0 4px 12px" href="' + notifHref(n) + '">' + esc(n.t) + ' <span class="muted">' + tshow(n.at) + '</span></a>').join('') + '</details>'; };
  const roleCards = S.wfs.filter((w) => w.status === 'active').flatMap((w) => rolesOfWf(w).filter((x) => inRole(w, x.id)).map((x) => ({ w, x, acc: (w.accepted || {})[x.id + ':' + S.me.id] })));
  return '<div class="col" style="gap:16px">'
    + '<section class="card" style="gap:10px;border-color:var(--color-action-theme-primary)"><div class="row"><span class="eyebrow">Cần bạn xử lý · ' + esc(RNAME[r] || '') + '</span><span class="sp small muted">' + T.length + ' việc</span></div>'
    + (Q.length >= 2 ? '<div class="alert ok row" style="gap:8px"><span style="flex:1"><b>' + Q.length + ' bảng kê agent kết luận Đạt</b> đang chờ bạn. Duyệt nhanh: bạn xem danh sách và bỏ tick trước khi duyệt.</span><button class="btn pri sm" data-a="w-quick">Duyệt nhanh ' + Q.length + ' bảng kê</button></div>' : '')
    + (T.length ? '<div class="col" style="gap:8px">' + T.map(workCard).join('') + '</div>' : '<div class="empty">' + ic('check') + 'Không có việc nào chờ vai trò ' + esc(RNAME[r] || '') + '. Đổi vai ở góc trái nếu bạn giữ nhiều vai trò.</div>') + '</section>'
    + boardCard()
    + '<div class="g75" style="align-items:start"><section class="card" style="gap:4px"><div class="row"><span class="eyebrow">Thông báo</span><span class="sp small muted">Chỉ để biết; việc cần làm nằm ở trên</span></div>' + (groups.length ? groups.map(gline).join('') : '<span class="small muted">Chưa có thông báo.</span>') + '</section>'
    + '<aside class="col" style="gap:12px"><section class="card" style="gap:8px"><b>Gửi email cho tôi khi</b>' + [['cho_duyet', 'Có bảng kê chờ tôi duyệt'], ['tra_ve', 'Hồ sơ của tôi bị trả về'], ['qua_han', 'Việc sắp quá hạn']].map(([k, l]) => '<label class="chk small"><input type="checkbox" data-a="pref-email" data-v="' + k + '"' + (pr[k] !== false ? ' checked' : '') + '> ' + l + '</label>').join('') + '<span class="small muted">Trong Trò chuyện luôn có thông báo. Email gửi từ bản web.</span></section>'
    + '<section class="card" style="gap:6px"><b>Quy trình của tôi</b>' + (roleCards.map(({ w, x, acc }) => '<div class="row small" style="gap:6px"><span style="flex:1">' + esc(x.name) + ' · ' + esc(w.name) + '</span>' + (acc ? tag('Đang tham gia', 'ok') : '<a class="btn sm" href="#role-' + w.id + '-' + x.id + '">Nhận vai trò</a>') + '</div>').join('') || '<span class="small muted">Chưa có vai trò.</span>') + '</section></aside></div></div>';
}

/* ---------- thẻ thao tác ---------- */
A['w-ok'] = async (d) => {
  const s = stOf(d.id); const c = approveCheck(s, d.r); if (!c.ok) return toast(c.why);
  const note = await ask('Duyệt bảng kê ' + stLabel(s), c.against ? 'Agent đề nghị trả về. Lý do bạn vẫn duyệt (bắt buộc)' : 'Ghi chú (không bắt buộc)', { btn: 'Duyệt', optional: !c.against }); if (note == null || (c.against && !note)) return;
  const res = await approveSt(d.id, d.r, { note }); if (!res.ok) return toast(res.why);
  toast('Xong phần của bạn' + (res.nx ? '. Tiếp theo: ' + (RNAME[res.nx.role] || res.nx.role) : '. Bảng kê đã duyệt đủ'));
  if (res.against) offerSkillNote(c.wf, d.r, s, note);
};
A['w-ret'] = async (d) => {
  const s = stOf(d.id); const QUICK = ['Sai số tiền', 'Thiếu hoá đơn', 'Vượt định mức chưa có duyệt', 'Sai kỳ'];
  modal('<h2>Trả bảng kê ' + esc(stLabel(s)) + ' về Kế toán</h2><div class="row" style="gap:6px;flex-wrap:wrap">' + QUICK.map((q) => '<button type="button" class="sugg" data-m="q" data-v="' + esc(q) + '">' + esc(q) + '</button>').join('') + '</div><label class="f">Lý do (bắt buộc)<textarea id="ret-t"></textarea></label><div class="row"><button class="btn" data-m="close">Huỷ</button><button class="btn dan sp" data-m="ok">Trả về</button></div>',
  async (a, m, close) => {
    if (a === 'q') { const ta = m.querySelector('#ret-t'); const b = m.querySelector('[data-m=q][data-v]:focus') || document.activeElement; ta.value = (ta.value ? ta.value + '; ' : '') + (b && b.dataset.v || ''); return; }
    if (a !== 'ok') return; const n = m.querySelector('#ret-t').value.trim(); if (!n) return toast('Cần ghi lý do');
    const res = await returnSt(d.id, d.r, { note: n }); if (!res.ok) return toast(res.why); close(); toast('Đã trả về Kế toán');
    const rv = (s.reviews || {})[d.r]; if (rvFresh(s, d.r) && rv && verdictOf(rv) === 'dat') offerSkillNote(wfOf(s.wf), d.r, s, n);
  });
};
A['w-quick'] = () => {
  const Q = quickList(); if (!Q.length) return toast('Không còn bảng kê đủ điều kiện duyệt nhanh'); const r = S.acting;
  modal('<h2>Duyệt nhanh ' + Q.length + ' bảng kê</h2><span class="small muted">Chỉ gồm bảng kê agent kết luận Đạt ở lượt hiện tại, dưới ngưỡng CEO, không bị agent sàng lọc chặn. Bỏ tick bảng kê bạn muốn mở xem trước. Không có hoàn tác: muốn sửa thì bước sau trả về như bình thường.</span>'
    + '<div class="col" style="gap:4px;max-height:50vh;overflow:auto">' + Q.map((s) => '<label class="row small" style="gap:8px;padding:6px 0;border-top:1px solid var(--color-border-secondary)"><input type="checkbox" data-qk="' + s.id + '" checked><span style="flex:1"><b>' + esc(stLabel(s)) + '</b> · ' + vnd((s.totals || {}).total) + ' đ</span>' + tag('Đạt', 'ok') + '</label>').join('') + '</div>'
    + '<div class="row"><button class="btn" data-m="close">Huỷ</button><button class="btn pri sp" data-m="ok">Duyệt các bảng kê đã chọn</button></div>',
  async (a, m, close) => {
    if (a !== 'ok') return; const ids = [...m.querySelectorAll('[data-qk]')].filter((x) => x.checked).map((x) => x.dataset.qk); if (!ids.length) return toast('Chưa chọn bảng kê nào'); close();
    let ok = 0; const skip = [];
    for (const id of ids) { const s = stOf(id); const c = approveCheck(s, r, { quick: true }); if (!c.ok || c.verdict !== 'dat') { skip.push(stLabel(s) + (c.why ? ' (' + c.why + ')' : '')); continue; } const res = await approveSt(id, r, { quick: true, note: 'Duyệt nhanh theo kết luận Đạt của ' + (((s.reviews || {})[r] || {}).agentName || 'agent') }); if (res.ok) ok++; else skip.push(stLabel(s) + ' (' + res.why + ')'); }
    toast('Đã duyệt ' + ok + (skip.length ? ', bỏ qua ' + skip.length + ': ' + skip.join('; ').slice(0, 160) : ''));
  });
};
A['pref-email'] = async (d, el) => { if (!S.me) return; const p = Object.assign({}, (S.prefs || {}).email || {}); p[d.v] = !!el.checked; S.prefs = Object.assign({}, S.prefs || {}, { email: p }); await save('prefs/' + S.me.id, { uid: S.me.id, email: p, at: nowISO() }, true).catch(() => toast('Không lưu được')); };
A['bl-t'] = (d) => { S.draft['bl-t'] = d.v; render(); };
A['bl-f'] = (d) => { S.draft[d.v] = !S.draft[d.v]; render(); };
A['cl-t'] = (d) => { S.draft['cl-t'] = d.v; render(); };
A['stc-at'] = (d) => { const ta = $('#stc-in'); if (!ta) return; ta.value = (ta.value && !/\s$/.test(ta.value) ? ta.value + ' ' : ta.value) + d.v + ' '; S.draft['stc-in'] = ta.value; ta.focus(); };
A['stc-send'] = async (d) => {
  const s = stOf(d.id); const ta = $('#stc-in'); const t = String((ta || {}).value || '').trim(); if (!t || !s) return;
  const toks = (t.match(/@[a-z0-9-]+/gi) || []).map((x) => x.toLowerCase());
  const mUsers = stPeople(s).filter((u) => toks.includes(personHandle(u))); const mAgents = stAgentsFor(s).filter((a) => toks.includes(agHandle(a)) || toks.includes('@tat-ca'));
  const doc = { sid: s.id, wf: s.wf, r: 'u', uid: S.me.id, t: t.slice(0, 4000), at: nowISO(), mUsers, mAgents: mAgents.map((a) => a.id) };
  try { await db.collection('stcomments').add(doc); } catch (e) { return toast('Không gửi được'); }
  S.draft['stc-in'] = ''; if (ta) ta.value = '';
  notify(mUsers, { kind: 'nhac_ten', sid: s.id, tab: 'traodoi', wf: s.wf, t: pname(S.me.id) + ' nhắc bạn trong ' + stLabel(s) + ': ' + t.slice(0, 140) });
  for (const a of mAgents) {
    S.busy['stc' + s.id] = a.name + ' đang trả lời…'; render();
    try {
      const sk = skillBlock(a, ['review', 'general'], [s.customerName, s.code].filter(Boolean).join(' '));
      const hist = stComments(s.id).slice(-12).map((c) => (c.r === 'a' ? c.agentName : c.r === 'x' ? c.fromName + ' hỏi ' + c.toName : pname(c.uid)) + ': ' + (c.t || c.q || '') + (c.a ? ' → ' + c.a : '')).join('\n');
      const brief = Object.assign(stBrief(s), { tongChiTiet: s.totals || null, duyet: (s.approvals || []).slice(-10).map((p) => (RNAME[p.role] || p.role) + ' ' + p.act + (p.note ? ': ' + p.note : '')), nhanXetAgent: Object.fromEntries(Object.entries(s.reviews || {}).map(([r, rv]) => [RNAME[r] || r, { tomTat: rv.summary, ketLuan: rv.verdict || null, phatHien: (rv.findings || []).map((f) => f.title + ': ' + (f.detail || '')) }])) });
      const ans = await ai(agWf(a), MODELS.find((m) => m.id === a.model) || MODELS[1], sk.text + 'Bạn là ' + a.name + (a.persona ? '. ' + a.persona : '') + '. Bạn được gắn tên trong mục "Trao đổi & lịch sử" của bảng kê ' + stLabel(s) + '. Trả lời ngắn (tối đa 5 câu), tiếng Việt, chỉ dựa trên dữ liệu dưới đây; không tự duyệt hay sửa gì.\nDữ liệu bảng kê: ' + JSON.stringify(brief) + '\nTrao đổi gần đây:\n' + hist + '\n\nTin của ' + pname(S.me.id) + ': ' + t);
      await db.collection('stcomments').add({ sid: s.id, wf: s.wf, r: 'a', agentId: a.id, agentName: a.name, t: String(ans || '').slice(0, 4000), at: nowISO(), replyTo: S.me.id });
    } catch (e) { toast(a.name + ': ' + e.message); }
  }
  S.busy['stc' + s.id] = 0; render();
};
/* ghi một lần agent hỏi agent vào Trao đổi & lịch sử của bảng kê */
const logAgentAsk = (sid, from, to, q, a, auto) => { const s = stOf(sid); if (!s || !db) return; db.collection('stcomments').add({ sid, wf: s.wf, r: 'x', uid: auto ? null : (S.me && S.me.id), fromId: from.id, fromName: from.name, toId: to.id, toName: to.name, q: String(q).slice(0, 1000), a: String(a || '').slice(0, 2000), auto: !!auto, at: nowISO() }).catch(() => {}); if (to.owner) notify([to.owner], { kind: 'agent_hoi', sid, tab: 'traodoi', wf: s.wf, t: from.name + ' đã hỏi agent ' + to.name + ' của bạn về ' + stLabel(s) }); };

/* ---------- cài đặt agent trong quy trình (người thiết lập) ---------- */
function wfAgentCard(wf) {
  const adm = isAdmin(wf); const o = wf.options || {}; const G = stagesOf(wf);
  const steps = G.flatMap((g) => g.steps.map((b, i) => Object.assign({ code: codeOf(g, i), g }, b))).filter((b) => b.approval);
  const mode = (b) => b.split === 'khong' ? 'khong' : b.split === 'tach' ? 'tach' : 'gop';
  return '<section class="card" style="gap:10px"><div class="row"><span style="font-size:16px;line-height:24px;font-weight:700;flex:1">Agent trong quy trình</span></div>'
    + '<div class="tw"><table><thead><tr><th>Bước duyệt</th><th>Cách agent tham gia</th><th>Duyệt nhanh</th></tr></thead><tbody>' + steps.map((b) => '<tr><td><b>' + esc(b.code) + '</b> ' + esc(b.name || '') + '<div class="small muted">' + esc(RNAME[b.role] || b.role || '') + (b.kind === 'ctreview' ? ' · tham số hợp đồng' : '') + '</div></td><td>' + ('<select data-wfs="split" data-id="' + esc(wf.id) + '" data-st="' + esc(b.id) + '"' + (adm ? '' : ' disabled') + '>' + [['khong', 'Không dùng agent'], ['gop', 'Một bước'], ['tach', 'Hai bước']].map(([k, l]) => '<option value="' + k + '"' + (mode(b) === k ? ' selected' : '') + '>' + l + '</option>').join('') + '</select>') + '</td><td>' + (b.kind === 'ctreview' ? '<span class="small muted">—</span>' : '<input type="checkbox" data-wfs="quick" data-id="' + esc(wf.id) + '" data-st="' + esc(b.id) + '"' + (b.quick ? ' checked' : '') + (adm ? '' : ' disabled') + ' aria-label="Duyệt nhanh ở bước ' + esc(b.code) + '">') + '</td></tr>').join('') + '</tbody></table></div>'
    + '<label class="chk small"><input type="checkbox" data-wfo="agentAsk" data-id="' + esc(wf.id) + '"' + (o.agentAsk ? ' checked' : '') + (adm ? '' : ' disabled') + '> Cho agent các bước hỏi nhau khi gặp điểm nghi vấn (chỉ đọc; ghi vào Trao đổi &amp; lịch sử của bảng kê)</label>'
    + '<label class="chk small"><input type="checkbox" data-wfo="allowPersonal" data-id="' + esc(wf.id) + '"' + (o.allowPersonal ? ' checked' : '') + (adm ? '' : ' disabled') + '> Cho người dùng tự tạo agent riêng (chỉ trò chuyện, chỉ đọc dữ liệu người đó được xem, không vào chuỗi duyệt)</label>'
    + '<span class="small muted">Đổi cách tham gia: áp dụng cho bảng kê tới bước đó sau lúc lưu; bảng kê đang chờ giữ cách cũ. Duyệt nhanh chỉ dùng cho bảng kê agent kết luận Đạt.</span></section>';
}
A['ag-personal'] = async () => {
  if (!S.wfs.some((w) => (w.options || {}).allowPersonal && ROLES.some((r) => inRole(w, r.id))) && !canAsset(null)) return toast('Người thiết lập chưa cho tạo agent riêng');
  const d0 = await ask('Tạo agent riêng', 'Mô tả agent bạn cần (ví dụ: soạn email nhắc công nợ cho khách, tóm tắt bảng kê tuần)', { btn: 'Tạo' }); if (!d0) return;
  const id = rid(); const name = d0.split(/[.,\n]/)[0].slice(0, 40) || 'Agent riêng';
  await save('agents/' + id, { name: name.charAt(0).toUpperCase() + name.slice(1), persona: d0.slice(0, 600), model: 'sonnet', owner: S.me.id, createdBy: S.me.id, skills: [], status: 'active', personal: true, createdAt: nowISO(), stats: { agree: 0, disagree: 0 } });
  logEv('', 'tạo agent riêng', name); location.hash = '#chat-dm-' + id;
};

/* sửa vai trò / gỡ thành viên khỏi các workflow bạn thiết lập. Tài khoản đăng nhập (tên, email, xoá tài khoản) do bản web quản lý */
const mbMatch = (p, q) => (p.uid && q.uid && p.uid === q.uid) || (p.email && q.email && String(p.email).toLowerCase() === String(q.email).toLowerCase());
const mbPerson = (k) => { const uid = /@/.test(k) ? null : k; const email = /@/.test(k) ? k : ((S.prof[k] || {}).email || null); return { uid, email }; };
A['mb-edit'] = (d) => {
  const P = mbPerson(d.v); const wfs = mbWfs(); if (!wfs.length) return toast('Bạn chưa là người thiết lập workflow nào');
  const has = (w, r) => r === 'admin' ? (P.uid && (w.createdBy === P.uid || (w.admins || []).includes(P.uid))) || (P.email && (w.adminEmails || []).some((e) => String(e).toLowerCase() === String(P.email).toLowerCase())) : (((w.roles || {})[r] || {}).people || []).some((p) => mbMatch(p, P));
  modal('<h2>Sửa vai trò của ' + esc(pname(P.uid ? { uid: P.uid } : { email: P.email })) + '</h2><span class="small muted">Chọn vai trò người này giữ trong các workflow bạn thiết lập. Bỏ vai trò thì việc đang giữ chuyển về người thiết lập giữ tạm, không mất việc.</span>'
    + '<div class="col" style="gap:12px;max-height:60vh;overflow:auto">' + wfs.map((w) => '<div class="col" style="gap:0"><span class="eyebrow">' + esc(w.name || 'Workflow') + '</span>' + [['admin', 'Người thiết lập']].concat(mbRoles(w).map((r) => [r.id, r.name])).map(([r, l]) => { const lockOwner = r === 'admin' && P.uid && w.createdBy === P.uid; return '<label class="row small" style="gap:10px;padding:6px 0;border-top:1px solid var(--color-border-secondary)"><input type="checkbox" data-mbr="' + esc(w.id + '|' + r) + '"' + (has(w, r) ? ' checked' : '') + (lockOwner ? ' disabled' : '') + '><span style="flex:1">' + esc(l) + '</span>' + (lockOwner ? '<span class="muted">Người tạo workflow</span>' : '') + '</label>'; }).join('') + '</div>').join('') + '</div>'
    + '<div class="row"><button class="btn" data-m="close">Huỷ</button><button class="btn pri sp" data-m="save">Lưu</button></div>',
  async (a, m, close) => {
    if (a !== 'save') return; const pick = {}; m.querySelectorAll('[data-mbr]').forEach((el) => { if (el.disabled) return; const [w, r] = el.dataset.mbr.split('|'); (pick[w] = pick[w] || {})[r] = el.checked; });
    let n = 0;
    try { for (const w of wfs) { const P2 = pick[w.id] || {}; const up = mbApply(w, P, P2); if (up) { await save(mbPath(w), up.data, true); n += up.n; if (P.uid && w.status === 'active') Object.entries(P2).filter(([r, on]) => on && r !== 'admin' && up.desc.indexOf('+' + (RNAME[r] || r)) >= 0).forEach(([r]) => notify([P.uid], { kind: 'moi_vai_tro', wf: w.id, href: w.id === 'mlx' ? '#mlx-nhan' : '#role-' + w.id + '-' + r, t: pname(S.me.id) + ' giao bạn vai trò ' + (RNAME[r] || r) + ' trong ' + w.name + '. Xem quy trình và nhận vai trò.' })); logEv(w.id, 'sửa vai trò thành viên', pname(P.uid ? { uid: P.uid } : { email: P.email }) + ' · ' + up.desc); } } }
    catch (e) { return toast('Không lưu được: ' + ((e && e.message) || 'lỗi')); }
    close(); toast(n ? 'Đã cập nhật ' + n + ' vai trò' : 'Không có thay đổi');
  });
};
/* trả về {data, n, desc} khi có thay đổi */
function mbApply(w, P, pick) {
  const roles = JSON.parse(JSON.stringify(w.roles || {})); let admins = (w.admins || []).slice(); let adminEmails = (w.adminEmails || []).slice(); const acc = Object.assign({}, w.accepted || {}); let n = 0; const ch = [];
  Object.entries(pick).forEach(([r, on]) => {
    if (r === 'admin') { const now = (P.uid && admins.includes(P.uid)) || (P.email && adminEmails.some((e) => String(e).toLowerCase() === String(P.email).toLowerCase())); if (on && !now) { if (P.uid) admins.push(P.uid); else adminEmails.push(P.email); n++; ch.push('+Người thiết lập'); } if (!on && now) { admins = admins.filter((u) => u !== P.uid); adminEmails = adminEmails.filter((e) => !P.email || String(e).toLowerCase() !== String(P.email).toLowerCase()); n++; ch.push('−Người thiết lập'); } return; }
    const x = roles[r] = roles[r] || { mode: 'chon_ngay', model: 'sonnet', people: [] }; const ppl = x.people || []; const now = ppl.some((p) => mbMatch(p, P));
    if (on && !now) { x.people = ppl.concat([P.uid ? { uid: P.uid } : { email: P.email }]); n++; ch.push('+' + (RNAME[r] || r)); }
    if (!on && now) { x.people = ppl.filter((p) => !mbMatch(p, P)); if (P.uid) delete acc[r + ':' + P.uid]; n++; ch.push('−' + (RNAME[r] || r)); }
  });
  return n ? { n, desc: ch.join(', '), data: { roles, admins, adminEmails, accepted: acc } } : null;
}
A['mb-remove'] = async (d) => {
  const P = mbPerson(d.v); const name = pname(P.uid ? { uid: P.uid } : { email: P.email });
  if (P.uid && S.me && P.uid === S.me.id) return toast('Không tự gỡ chính bạn ở đây');
  const wfs = mbWfs(); const own = S.wfs.filter((w) => P.uid && w.createdBy === P.uid);
  const ags = S.agents.filter((a) => P.uid && a.owner === P.uid);
  const note = await ask('Gỡ ' + name + ' khỏi mọi workflow bạn thiết lập?', 'Lý do (không bắt buộc). Bỏ mọi vai trò và quyền người thiết lập của người này trong ' + wfs.length + ' workflow; việc họ giữ chuyển về người thiết lập giữ tạm.' + (ags.length ? ' ' + ags.length + ' agent họ phụ trách chuyển sang bạn phụ trách.' : '') + (own.length ? ' Họ là người tạo ' + own.length + ' workflow: quyền người tạo giữ nguyên.' : '') + ' Tài khoản đăng nhập không bị xoá ở đây.', { btn: 'Gỡ thành viên', optional: true });
  if (note == null) return;
  try {
    for (const w of wfs) { const pick = { admin: false }; (w.id === 'mlx' ? mbRoles(w) : rolesOfWf(w)).forEach((r) => { pick[r.id] = false; }); const up = mbApply(w, P, pick); if (up) { await save(mbPath(w), up.data, true); logEv(w.id, 'gỡ thành viên', name + ' · ' + up.desc + (note ? ' · ' + note : '')); } }
    for (const a of ags) { await save('agents/' + a.id, { owner: S.me.id }, true); logEv('', 'chuyển người phụ trách agent', a.name + ': ' + name + ' → ' + pname(S.me.id)); }
  } catch (e) { return toast('Không gỡ được hết (' + ((e && e.message) || 'lỗi') + ')'); }
  S.draft['mb-sel'] = ''; toast('Đã gỡ ' + name); render();
};

/* trang Nhận vai trò: người được mời vào workflow đang chạy thấy đủ quy trình, việc của mình, ai trước/sau, rồi chọn agent (như khi được mời lúc tạo workflow) */
const STEP_DO = { extract: ['Đọc hợp đồng và phụ lục, trích tham số kèm trang', 'Kiểm tham số, sửa chỗ sai, nộp duyệt'], ctreview: ['So tham số với thực tế, báo chỗ cần quyết', 'Duyệt hoặc trả về từng tham số'], config: ['Đề xuất mục cấu hình từ hợp đồng', 'Đặt cấu hình trên hệ thống, đánh dấu đã đặt'], activate: ['Đọc lại cấu hình so với hợp đồng', 'Kích hoạt hợp đồng'], build: ['Dựng bảng kê theo hồ sơ và mẫu của khách, tự kiểm', 'Xử lý cảnh báo, nộp duyệt'], send: ['Soạn email gửi khách theo mẫu', 'Gửi khách, ghi nhận phản hồi'] };
function roleStepRows(wf, rid) {
  const out = []; stagesOf(wf).forEach((g) => g.steps.forEach((b, i) => { if (b.role !== rid) return; const code = codeOf(g, i);
    let ag, me; if (b.approval) { const sp = b.split || 'gop'; ag = sp === 'tach' ? 'Duyệt trước, ghi kết luận Đạt / Đạt có lưu ý / Đề nghị trả về' : sp === 'khong' ? 'Không dùng agent' : 'Rà và đề xuất trong lúc bạn xem'; me = sp === 'tach' ? 'Xem kết luận và lưu ý của agent, rồi duyệt hoặc trả về' : 'Duyệt hoặc trả về (trả về phải ghi lý do)'; }
    else { const d = STEP_DO[b.kind] || ['Hỗ trợ theo skill của bước', 'Làm và xác nhận phần của bạn']; ag = b.mode === 'nguoi' ? 'Không dùng agent' : d[0]; me = b.mode === 'agent' ? 'Xem lại khi cần' : d[1]; }
    out.push({ code, name: b.name || '', ag, me, sla: b.sla, cond: b.cond }); }));
  return out;
}

/* ===== giới thiệu triển khai: AI viết đoạn giới thiệu workflow (mục đích, ai giữ vai trò gì, chạy thế nào) cho người mới nhận vai trò; tự viết lại khi người hoặc vai trò đổi ===== */
const introPeople = (wf) => ['Người thiết lập: ' + holders(wf, 'admin')].concat(rolesOfWf(wf).filter((r) => roleStepsOf(wf, r.id).length).map((r) => r.name + ': ' + holders(wf, r.id) + (roleAgent(wf, r.id) ? ' (agent ' + roleAgent(wf, r.id).name + ')' : '')));
const introSig = (wf) => C.hash(JSON.stringify([wf.name, wf.problem || '', introPeople(wf), stagesOf(wf).map((g) => g.steps.map((b) => (b.name || '') + (b.role || '')))]));
function introFacts(wf) {
  return 'Tên workflow: ' + (wf.name || '') + '\nVấn đề workflow giải quyết (người thiết lập mô tả): ' + (wf.problem || '(không ghi)')
    + '\nCác chặng và bước:\n' + stagesOf(wf).map((g) => '- Chặng ' + g.num + ' ' + g.name + ': ' + g.steps.map((b, i) => codeOf(g, i) + ' ' + (b.name || '') + (b.role ? ' (' + (RNAME[b.role] || b.role) + ')' : '')).join('; ')).join('\n')
    + '\nNgười và vai trò:\n' + introPeople(wf).map((x) => '- ' + x).join('\n')
    + '\nPhạm vi hiện tại: ' + new Set(S.cts.filter((c) => c.wf === wf.id && c.status === 'active').map((c) => ctName(c))).size + ' khách có hợp đồng hiệu lực; ' + S.sts.filter((x) => x.wf === wf.id && x.status !== 'superseded').length + ' bảng kê.'
    + '\nQuy tắc cứng: ' + HARD.filter(([k]) => ((wf.rules || {}).hard || {})[k] !== false).map(([, t]) => t).join('; ');
}
const introBusy = {};
async function introMake(wf, force) {
  if (!wf || introBusy[wf.id] || !sample || !db) return; const sig = introSig(wf);
  if (!force && wf.intro && wf.intro.sig === sig) return; introBusy[wf.id] = 1; render();
  try {
    const t = await ai(wf, { tier: 'quick' }, 'Viết đoạn GIỚI THIỆU TRIỂN KHAI workflow sau cho người vừa được giao vai trò, như trưởng dự án giới thiệu trong buổi kick-off. Tiếng Việt, giọng thân thiện, gọn, dùng markdown:\n1) Một đoạn 2-3 câu: workflow này nhằm mục đích gì, giải quyết vấn đề gì cho công ty.\n2) "Ai làm gì": danh sách gạch đầu dòng **Tên** - vai trò - phụ trách bước nào (kèm agent hỗ trợ nếu có). Chỉ dùng đúng tên trong dữ liệu, không bịa người.\n3) "Việc chạy thế nào": 3-5 gạch đầu dòng theo thứ tự chặng, nói rõ agent làm gì, người quyết gì.\n4) Một câu chốt: cần hỏi thì nhắn nhóm chung của workflow trong Trò chuyện.\nKhông thêm số liệu ngoài dữ liệu.\n\n=== Dữ liệu ===\n' + introFacts(wf));
    const text = String(t || '').trim().slice(0, 4000); if (text) await save('workflows/' + wf.id, { intro: { text, sig, at: nowISO(), by: S.me.id } }, true);
  } catch (e) { toast('Chưa viết được giới thiệu: ' + ((e && e.message) || 'lỗi')); }
  finally { introBusy[wf.id] = 0; render(); }
}
function introCard(wf, open) {
  const it = wf.intro; const stale = !it || it.sig !== introSig(wf);
  if (stale && !introBusy[wf.id]) setTimeout(() => introMake(wf), 0);
  const body = it ? '<div class="small" style="line-height:20px">' + fmtMd(it.text) + '</div>' : '<span class="small muted">' + (introBusy[wf.id] ? 'AI đang viết giới thiệu workflow…' : 'Chưa có giới thiệu.') + '</span>';
  return '<details class="card" style="gap:8px"' + (open ? ' open' : '') + '><summary class="row" style="cursor:pointer;list-style:none;gap:8px"><span class="eyebrow" style="flex:1">' + ic('spark', 's') + ' Giới thiệu workflow ' + esc(wf.name || '') + '</span>' + (it ? '<span class="small muted">AI viết ' + tshow(it.at) + (stale ? ' · ' + (introBusy[wf.id] ? 'đang cập nhật…' : 'người/vai trò vừa đổi') : '') + '</span>' : '') + '</summary>' + body
    + (it && isAdmin(wf) ? '<div class="row"><button class="btn ghost sm" data-a="intro-redo" data-id="' + wf.id + '"' + (introBusy[wf.id] ? ' disabled' : '') + '>Viết lại</button></div>' : '') + '</details>';
}
A['intro-redo'] = (d) => introMake(wfOf(d.id), true);
function vRole(wid, rid) {
  const wf = wfOf(wid); const r = ROLES.find((x) => x.id === rid); if (!wf || !r) return '<div class="alert warn">Không tìm thấy vai trò.</div>';
  const x = (wf.roles || {})[r.id] || {}; const acc = (wf.accepted || {})[r.id + ':' + (S.me && S.me.id)];
  const rows = roleStepRows(wf, r.id); const mine = new Set(rows.map((y) => y.code));
  const ch = chainOf(wf, { totals: { total: Infinity }, openErr: 1 }).map((y) => y.role); const order = ['ketoan'].concat(ch.filter((y, i) => ch.indexOf(y) === i));
  const pos = order.indexOf(r.id); const before = pos > 0 ? order[pos - 1] : null; const after = pos >= 0 && pos < order.length - 1 ? order[pos + 1] : null;
  const who = (rr) => rr ? esc(RNAME[rr] || rr) + ' · ' + esc(holders(wf, rr)) : '—';
  const nKh = new Set(S.cts.filter((c) => c.wf === wf.id && c.status === 'active').map((c) => ctName(c))).size;
  const keep = S.acting; S.acting = r.id; let first = null; try { first = tasks().find((t) => t.wf.id === wf.id && !/^Nhận vai trò/.test(t.t)); } catch (e) { first = null; } S.acting = keep;
  const inviter = pname(wf.createdBy);
  const pick = x.mode === 'nguoi_chon' && (x.people || []).length === 1; const ag = roleAgent(wf, r.id);
  const diagram = '<div class="col" style="gap:10px">' + stagesOf(wf).map((g) => '<div class="col" style="gap:4px"><span class="eyebrow">Chặng ' + g.num + ' · ' + esc(g.name) + '</span><div class="row" style="gap:6px;flex-wrap:wrap">' + g.steps.map((b, i) => { const code = codeOf(g, i); const on = mine.has(code); return '<span class="badge' + (on ? ' badge-primary' : '') + '" style="padding:4px 10px' + (on ? ';font-weight:700' : '') + '">' + code + ' ' + esc(b.name || '') + (b.role && b.role !== r.id ? ' <span class="muted" style="font-weight:400">· ' + esc(RNAME[b.role] || b.role) + '</span>' : '') + '</span>'; }).join('') + '</div></div>').join('') + '</div>';
  const agentBox = x.mode === 'khong' ? '<span class="small muted">Người thiết lập chọn không dùng agent cho vai trò này.</span>'
    : pick ? agentSelect('ragent', dv('ragent', x.agentId || ''), 'data-dk="ragent"', (a) => (a.owner === S.me.id && !a.shared && !a.system) || a.id === x.agentId) + '<span class="small muted">Chỉ chọn agent của bạn (hoặc tạo agent mới bên dưới). Agent dùng chung của quy trình do người phụ trách quản lý.</span>' + agentCard(S.draft.ragent != null ? S.agents.find((y) => y.id === S.draft.ragent) : ag) + ((S.draft.ragent != null ? S.draft.ragent : (ag && ag.id)) ? '' : modelSelect('rmdl', x.model || 'sonnet', '')) + roleNewAgent(wf, r) + '<span class="small muted">Bạn là người duy nhất ở vai trò này nên được chọn agent. Agent bạn chọn thành agent của vai trò.</span>'
    : agentCard(ag) + '<span class="small muted">' + ((x.people || []).length > 1 ? 'Vai trò có ' + x.people.length + ' người nên người thiết lập chọn agent, để mọi người được duyệt trước giống nhau.' : ag ? 'Người thiết lập đã gắn agent cho vai trò này.' : 'Vai trò dùng agent mặc định của mẫu.') + '</span>';
  return '<div class="col" style="gap:4px"><span class="crumb">Nhận vai trò · ' + esc(wf.name) + '</span><h1>' + esc(r.name) + ' trong ' + esc(wf.name) + '</h1><p class="sub">' + esc(inviter) + ' (người thiết lập) giao bạn vai trò ' + esc(r.name) + '. Xem quy trình và việc của bạn, hỏi nếu cần, rồi nhận vai trò. Chưa nhận thì chưa nhận việc.</p></div>'
    + introCard(wf, true)
    + '<section class="card" style="gap:12px"><div class="row"><h2>Quy trình ' + esc(wf.name) + '</h2>' + (acc ? tag('Đang tham gia từ ' + dshow(acc), 'ok') : tag('Chờ bạn nhận', 'warn')) + '</div>'
    + '<div class="g3"><div class="kpi"><span>Phạm vi</span><b>' + nKh + '</b><span>khách có hợp đồng hiệu lực</span></div><div class="kpi"><span>Việc đầu tiên</span><b style="font-size:15px;line-height:22px">' + esc(first ? first.t : 'Chưa có việc') + '</b><span>' + esc(first ? first.d : 'Sẽ báo trong Trò chuyện khi có') + '</span></div><div class="kpi"><span>Ai trước · ai sau</span><b style="font-size:14px;line-height:20px">' + who(before) + '</b><span>sau bạn: ' + who(after) + '</span></div></div>'
    + diagram + '<span class="small muted">Bước tô màu là của bạn.</span></section>'
    + '<section class="card"><h2>Việc của bạn</h2>' + (rows.length ? '<div class="tw"><table><thead><tr><th>Bước</th><th>Agent làm</th><th>Bạn làm</th><th>SLA</th></tr></thead><tbody>' + rows.map((y) => '<tr><td><b>' + esc(y.code) + '</b> ' + esc(y.name) + (y.cond === 'vuot_nguong' ? '<div class="small muted">chỉ khi tổng vượt ngưỡng</div>' : '') + '</td><td class="small">' + esc(y.ag) + '</td><td class="small">' + esc(y.me) + '</td><td class="small">' + (y.sla ? y.sla + 'h' : '—') + '</td></tr>').join('') + '</tbody></table></div>' : '<span class="small muted">Vai trò này chưa gắn bước nào.</span>') + '<span class="small muted">Có việc, agent nhắn bạn ở Trò chuyện › Việc của tôi; bạn bấm ngay trên thẻ.</span></section>'
    + '<div class="g2" style="align-items:start"><section class="card"><h2>Agent của bạn</h2>' + agentBox + (splitStep(wf, r.id) ? '<div class="alert ai small">Agent này sẽ duyệt trước ở bước của bạn và ghi kết luận; bạn quyết sau.</div>' : '') + (S.wfs.some((w) => (w.options || {}).allowPersonal) ? '<span class="small muted">Muốn có thêm agent riêng để trò chuyện (soạn email, tra cứu)? Tạo ở trang Agents.</span>' : '') + '</section>'
    + '<section class="card"><h2>Quy tắc chung đang áp dụng</h2><div class="list">' + HARD.filter(([k]) => ((wf.rules || {}).hard || {})[k] !== false).map(([, t]) => '<div class="small">' + esc(t) + '</div>').join('') + ((wf.rules || {}).soft || []).map((t) => '<div class="small">' + esc(t) + ' ' + tag('Nguyên tắc mềm', 'ai') + '</div>').join('') + '</div>'
    + '<label class="f">Hỏi người thiết lập, hoặc đề xuất thêm nguyên tắc<textarea id="rprop" placeholder="Ví dụ: khách ngân hàng có cộng phí đổi vé không?">' + esc(dv('rprop', '')) + '</textarea></label></section></div>'
    + '<div class="row">' + '<button class="btn" data-a="role-ask" data-id="' + wid + '" data-r="' + r.id + '">Hỏi ' + esc(inviter) + '</button><button class="btn pri sp" data-a="role-accept" data-id="' + wid + '" data-r="' + r.id + '">' + (acc ? 'Lưu thay đổi' : 'Nhận vai trò') + '</button></div>';
}
/* ===== trang Nhận vai trò: tạo agent mới cho vai trò, kèm skill có sẵn và skill nhập mới ===== */
function roleNewAgent(wf, r) {
  const k = 'rn-' + wf.id + '-' + r.id; if (!S.draft[k]) return '<button class="btn sm" data-a="rn-open" data-k="' + k + '">' + ic('plus', 's') + 'Tạo agent mới cho vai trò này</button>';
  const codes = []; stagesOf(wf).forEach((g) => g.steps.forEach((b, i) => { if (b.role === r.id) codes.push(codeOf(g, i)); }));
  const sug = new Set(S.skills.filter((x) => codes.some((c) => (SUGGEST[c] || []).includes(x.name))).map((x) => x.id));
  const sks = S.skills.filter((x) => x.status !== 'archived' && x.status !== 'off');
  const pend = S.draft['rn-pend'] || [];
  return '<div class="card flat" style="gap:10px"><div class="row"><b>Agent mới</b><span class="sp"></span><button class="btn sm ghost" data-a="rn-open" data-k="' + k + '">Đóng</button></div>'
    + '<label class="f">Tên agent<input type="text" id="rn-name" value="' + esc(dv('rn-name', 'Agent ' + r.name + ' của ' + pname(S.me.id))) + '"></label>'
    + modelSelect('rn-mdl', dv('rn-mdl', 'sonnet'), '')
    + '<label class="f">Cách làm việc (persona)<small>Không bắt buộc. Ví dụ: soát kỹ phí dịch vụ, nêu số dòng cụ thể, ngắn gọn.</small><textarea id="rn-per" rows="2">' + esc(dv('rn-per', '')) + '</textarea></label>'
    + '<div class="col" style="gap:4px"><b class="small">Skill có sẵn trong công ty</b>' + (sks.length ? '<div class="col" style="gap:2px;max-height:180px;overflow:auto">' + sks.map((x) => '<label class="chk small" style="margin:0"><input type="checkbox" id="rn-skc-' + esc(x.id) + '"' + (dv('rn-skc-' + x.id, sug.has(x.id)) ? ' checked' : '') + '><span>' + esc(x.name) + ' <span class="muted">· ' + esc(SK_KIND[x.kind] || x.kind || '') + (sug.has(x.id) ? ' · gợi ý cho bước của bạn' : '') + '</span></span></label>').join('') + '</div>' : '<span class="small muted">Chưa có skill nào.</span>') + '</div>'
    + '<div class="col" style="gap:6px"><b class="small">Nhập skill mới</b><span class="small muted">Dán hướng dẫn hoặc tải tệp .md / .txt (SKILL.md). Skill mới thuộc công ty, bạn phụ trách, sửa tiếp được ở trang Skills.</span>'
    + (pend.length ? '<div class="row" style="gap:6px;flex-wrap:wrap">' + pend.map((x, i) => '<span class="badge badge-accent" style="padding:4px 4px 4px 10px">' + esc(x.name) + '<button class="btn ghost sm" style="min-height:20px;padding:0 4px" aria-label="Bỏ ' + esc(x.name) + '" data-a="rn-skrm" data-i="' + i + '">×</button></span>').join('') + '</div>' : '')
    + '<div class="g2"><label class="f">Tên skill<input type="text" id="rn-sk-name" placeholder="Ví dụ: Soát phí đổi vé" value="' + esc(dv('rn-sk-name', '')) + '"></label><label class="f">Loại<select id="rn-sk-kind">' + Object.entries(SK_KIND).map(([kk, l]) => '<option value="' + kk + '"' + (dv('rn-sk-kind', 'review') === kk ? ' selected' : '') + '>' + l + '</option>').join('') + '</select></label></div>'
    + '<label class="f">Hướng dẫn<textarea id="rn-sk-ins" rows="4" placeholder="Agent làm gì, kiểm gì, khi nào báo lỗi…">' + esc(dv('rn-sk-ins', '')) + '</textarea></label>'
    + '<div class="row"><label class="btn sm" for="rn-sk-file">' + ic('upload', 's') + 'Tải tệp skill</label><input type="file" id="rn-sk-file" accept=".md,.txt,text/plain,text/markdown" hidden data-rnsk="1"><button class="btn sm" data-a="rn-skadd">Thêm skill này</button></div></div>'
    + '<div class="row"><span class="small muted" style="flex:1">Tạo xong, agent mới thành agent của vai trò ' + esc(r.name) + '. Bấm Nhận vai trò để lưu.</span><button class="btn pri" data-a="rn-create" data-id="' + wf.id + '" data-r="' + r.id + '"' + (S.busy.rn ? ' disabled' : '') + '>' + (S.busy.rn ? 'Đang tạo…' : 'Tạo agent') + '</button></div></div>';
}
const rnSkillFromForm = () => { const name = String(S.draft['rn-sk-name'] || '').trim(); const ins = String(S.draft['rn-sk-ins'] || '').trim(); const kind = S.draft['rn-sk-kind'] || 'review'; return name || ins ? { name, ins, kind } : null; };
const rnClearSk = () => { ['rn-sk-name', 'rn-sk-ins', 'rn-sk-kind'].forEach((x) => delete S.draft[x]); };
A['rn-open'] = (d) => { S.draft[d.k] = !S.draft[d.k]; render(); };
A['rn-skrm'] = (d) => { S.draft['rn-pend'] = (S.draft['rn-pend'] || []).filter((x, i) => i !== +d.i); render(); };
A['rn-skadd'] = () => { const x = rnSkillFromForm(); if (!x) return toast('Nhập tên và hướng dẫn của skill'); if (!x.name) return toast('Đặt tên skill'); if (x.ins.length < 20) return toast('Hướng dẫn quá ngắn'); S.draft['rn-pend'] = (S.draft['rn-pend'] || []).concat([x]); rnClearSk(); render(); };
A['rn-create'] = async (d) => {
  const wf = wfOf(d.id); const name = String(S.draft['rn-name'] || ('Agent ' + (RNAME[d.r] || d.r) + ' của ' + pname(S.me.id))).trim(); if (!name) return toast('Đặt tên agent');
  const cur = rnSkillFromForm(); const pend = (S.draft['rn-pend'] || []).slice();
  if (cur) { if (!cur.name) return toast('Đặt tên cho skill đang nhập, hoặc xoá nội dung'); if (cur.ins.length < 20) return toast('Hướng dẫn skill quá ngắn'); pend.push(cur); }
  if (pend.some((x) => S.skills.some((k) => k.name.toLowerCase() === x.name.toLowerCase()))) return toast('Đã có skill trùng tên trong công ty: chọn ở danh sách có sẵn hoặc đổi tên');
  const picked = S.skills.filter((x) => x.status !== 'archived' && x.status !== 'off' && dv('rn-skc-' + x.id, null) === true).map((x) => x.id);
  const codes = []; stagesOf(wf).forEach((g) => g.steps.forEach((b, i) => { if (b.role === d.r) codes.push(codeOf(g, i)); }));
  S.skills.forEach((x) => { if (S.draft['rn-skc-' + x.id] == null && x.status !== 'archived' && x.status !== 'off' && codes.some((c) => (SUGGEST[c] || []).includes(x.name))) picked.push(x.id); });
  S.busy.rn = 1; render();
  try {
    const ids = [];
    for (const x of pend) { const id = rid(); await save('skills/' + id, { name: x.name, kind: x.kind || 'review', desc: x.ins.split('\n').find((l) => l.trim() && !/^[#-]/.test(l.trim())) || '', status: 'active', owner: S.me.id, current: 1, createdAt: nowISO(), versions: [{ v: 1, instructions: x.ins.slice(0, 20000), examples: [], ref: '', note: 'Nhập khi nhận vai trò ' + (RNAME[d.r] || d.r) + ' (' + wf.name + ')', at: nowISO(), by: S.me.id }] }); ids.push(id); logEv(wf.id, 'tạo skill', x.name); }
    const aid = rid(); const mdl = S.draft['rn-mdl'] || 'sonnet';
    await save('agents/' + aid, { name, persona: String(S.draft['rn-per'] || '').trim(), model: mdl, owner: S.me.id, createdBy: S.me.id, skills: [...new Set(picked.concat(ids))], status: 'active', createdAt: nowISO(), stats: { agree: 0, disagree: 0 } });
    logEv(wf.id, 'tạo agent', name + ' · ' + (picked.length + ids.length) + ' skill · cho vai trò ' + (RNAME[d.r] || d.r));
    S.draft.ragent = aid; delete S.draft['rn-' + wf.id + '-' + d.r]; ['rn-name', 'rn-per', 'rn-mdl', 'rn-pend'].forEach((x) => delete S.draft[x]); Object.keys(S.draft).filter((x) => x.indexOf('rn-skc-') === 0).forEach((x) => delete S.draft[x]); rnClearSk();
    toast('Đã tạo ' + name + '. Bấm Nhận vai trò để dùng agent này.');
  } finally { S.busy.rn = 0; render(); }
};
document.addEventListener('change', async (e) => { const t = e.target; if (!t.dataset || !t.dataset.rnsk || !t.files || !t.files[0]) return; const f = t.files[0]; if (f.size > 200000) return toast('Tệp quá lớn, chỉ nhận tệp văn bản dưới 200 KB'); let txt = await f.text(); const fm = txt.match(/^---\s*\n([\s\S]*?)\n---\s*\n?/); let nm = ''; if (fm) { const mm = fm[1].match(/^name:\s*(.+)$/m); if (mm) nm = mm[1].trim().replace(/^["']|["']$/g, ''); txt = txt.slice(fm[0].length); } if (!nm) { const h = txt.match(/^#\s+(.+)$/m); nm = h ? h[1].trim() : f.name.replace(/\.(md|txt)$/i, ''); } S.draft['rn-sk-ins'] = txt.trim().slice(0, 20000); if (!String(S.draft['rn-sk-name'] || '').trim()) S.draft['rn-sk-name'] = nm.slice(0, 80); t.value = ''; render(); toast('Đã nạp ' + f.name); });
A['role-ask'] = async (d) => { const wf = wfOf(d.id); const q = String((($('#rprop') || {}).value) || '').trim(); if (!q) return toast('Ghi câu hỏi vào ô bên phải'); notify(roleUids(wf, 'admin'), { kind: 'hoi_vai_tro', wf: wf.id, href: '#wf-' + wf.id + '-nguoi', t: pname(S.me.id) + ' hỏi về vai trò ' + (RNAME[d.r] || d.r) + ' trong ' + wf.name + ': ' + q.slice(0, 200) }); logEv(wf.id, 'hỏi về vai trò ' + (RNAME[d.r] || d.r), q.slice(0, 200)); S.draft.rprop = ''; const el = $('#rprop'); if (el) el.value = ''; toast('Đã gửi câu hỏi cho người thiết lập'); };
/* mời người vào vai trò của workflow đang chạy, ngay ở tab Người & agent */
A['wf-invite'] = (d) => {
  const wf = wfOf(d.id); const r = d.r; const cur = (((wf.roles || {})[r] || {}).people || []);
  const low = (x) => String(x || '').trim().toLowerCase();
  const mailOf = (u) => low((S.prof[u] || {}).email);
  // vị trí của người trong vai trò: theo uid, hoặc theo email (người được thêm bằng email rồi mới có tài khoản)
  const idxOf = (u, e) => cur.findIndex((p) => p && ((u && p.uid === u) || (p.email && ((e && low(p.email) === low(e)) || (u && mailOf(u) && low(p.email) === mailOf(u)))) || (e && p.uid && mailOf(p.uid) === low(e))));
  const accepted = (p) => !!(p && p.uid && (wf.accepted || {})[r + ':' + p.uid]);
  const known = Object.keys(S.prof || {}).filter(Boolean);
  const label = (u) => { const k = idxOf(u, ''); return pname(u) + (k < 0 ? '' : accepted(cur[k]) ? ' · đã nhận vai trò' : ' · đã ở vai trò, gửi lại lời mời'); };
  modal('<h2>Mời người vào vai trò ' + esc(RNAME[r] || r) + '</h2><span class="small muted">Người được mời nhận việc "Nhận vai trò" trong Trò chuyện › Việc của tôi: thấy đủ quy trình, việc của mình, rồi chọn hoặc xem agent của vai trò. Việc đang giữ của vai trò vẫn ở chỗ cũ. Chọn người đã ở vai trò mà chưa nhận thì gửi lại lời mời.</span>'
    + '<label class="f">Thành viên đã có<select id="wi-u"><option value="">Chọn người</option>' + known.map((u) => '<option value="' + esc(u) + '"' + (accepted(cur[idxOf(u, '')]) ? ' disabled' : '') + '>' + esc(label(u)) + '</option>').join('') + '</select></label>'
    + '<label class="f">Hoặc mời qua email<input type="email" id="wi-e" placeholder="ten@congty.vn"></label>'
    + '<div class="row"><button class="btn" data-m="close">Huỷ</button><button class="btn pri sp" data-m="ok">Mời</button></div>',
  async (a, m, close) => {
    if (a !== 'ok') return; const u = m.querySelector('#wi-u').value; const e = m.querySelector('#wi-e').value.trim();
    if (!u && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e)) return toast('Chọn người hoặc nhập email hợp lệ');
    const k = idxOf(u, u ? '' : e); const who = u ? pname(u) : e; const rn = RNAME[r] || r;
    // invitedAt: bản web gửi email mời cho mỗi (workflow, vai trò, người) và gửi lại khi invitedAt đổi; by: người mời (tên trong email)
    const stamp = { invitedAt: nowISO(), by: S.me.id };
    if (k >= 0) {
      if (accepted(cur[k])) return toast(who + ' đã nhận vai trò này');
      await setPeople(wf, r, (ps) => ps.map((p, i) => (i === k ? Object.assign({}, p, stamp) : p)));
      logEv(wf.id, 'gửi lại lời mời ' + rn, who);
      if (cur[k].uid) notify([cur[k].uid], { kind: 'moi_vai_tro', wf: wf.id, href: '#role-' + wf.id + '-' + r, t: pname(S.me.id) + ' nhắc bạn nhận vai trò ' + rn + ' trong ' + wf.name + '. Xem quy trình và nhận vai trò.' });
      close(); return toast('Đã gửi lại lời mời cho ' + who + '. Bản web gửi email trong khoảng 1 phút.');
    }
    await setPeople(wf, r, (p) => p.concat([Object.assign(u ? { uid: u } : { email: e }, stamp)]));
    logEv(wf.id, 'mời ' + rn, who);
    if (u) notify([u], { kind: 'moi_vai_tro', wf: wf.id, href: '#role-' + wf.id + '-' + r, t: pname(S.me.id) + ' giao bạn vai trò ' + rn + ' trong ' + wf.name + '. Xem quy trình và nhận vai trò.' });
    close(); toast(u ? 'Đã mời ' + who + '. Bản web gửi email mời trong khoảng 1 phút.' : 'Đã thêm ' + e + '. Bản web gửi email mời; mở trang bằng email này sẽ thấy việc.');
  });
};

/* biểu phí và chiết khấu: thao tác */
A['wf-rename'] = (d) => {
  const wf = wfOf(d.id); if (!wf) return; if (!(isAdmin(wf) || S.owner)) return toast('Chỉ người thiết lập workflow được đổi tên');
  modal('<h2>Đổi tên workflow</h2><label class="f">Tên mới<input type="text" id="wfr-name" maxlength="80" value="' + esc(wf.name || '') + '"></label><span class="small muted">Tên mới hiện ở mọi nơi: danh sách workflow, hợp đồng, bảng kê, việc của tôi và email thông báo. Hợp đồng, bảng kê và người trong workflow giữ nguyên.</span><div class="row"><button class="btn" data-m="close">Huỷ</button><button class="btn pri sp" data-m="ok">Lưu tên</button></div>',
    async (a, m, close) => { if (a !== 'ok') return; const v = String(m.querySelector('#wfr-name').value || '').replace(/\s+/g, ' ').trim(); if (!v) return toast('Nhập tên workflow'); if (v === wf.name) return close();
      if (S.wfs.some((w) => w.id !== wf.id && String(w.name || '').trim().toLowerCase() === v.toLowerCase()) ) return toast('Đã có workflow khác tên "' + v + '". Chọn tên khác để khỏi nhầm.');
      close(); await save('workflows/' + wf.id, { name: v }, true); logEv(wf.id, 'đổi tên workflow', (wf.name || '') + ' → ' + v); toast('Đã đổi tên thành "' + v + '"'); });
  setTimeout(() => { const i = document.getElementById('wfr-name'); if (i) { i.focus(); i.select(); i.onkeydown = (e) => { if (e.key === 'Enter') { const b = i.closest('[role=dialog]').querySelector('[data-m=ok]'); b && b.click(); } }; } }, 0);
};
/* lấy hợp đồng đã kích hoạt từ workflow khác (ví dụ workflow test sang workflow chính thức): chép nguyên tham số, cách dựng, phí & chiết khấu, email khách và tệp gốc, giữ trạng thái đang hiệu lực, không phải duyệt và kích hoạt lại. Bản ở workflow cũ giữ nguyên. */
const ctImpOk = (wf) => !!wf && wf.status === 'active' && (isAdmin(wf) || S.owner);
const ctImpSrc = (wf) => S.cts.filter((c) => c.wf !== wf.id && c.status === 'active' && wfOf(c.wf));
A['ct-imp'] = (d) => {
  const wf = wfOf(d.id); if (!ctImpOk(wf)) return toast('Chỉ người thiết lập workflow được lấy hợp đồng từ workflow khác');
  const have = new Set(S.cts.filter((c) => c.wf === wf.id).map((c) => c.copiedFrom).filter(Boolean));
  const src = ctImpSrc(wf);
  if (!src.length) return toast('Không có hợp đồng đang hiệu lực ở workflow khác');
  const row = (c) => { const done = have.has(c.id); return '<label class="row small" style="gap:10px;padding:8px 0;border-top:1px solid var(--color-border-secondary)"><input type="checkbox" data-ci="' + esc(c.id) + '"' + (done ? ' disabled' : ' checked') + '><span style="flex:1"><b>' + esc(ctName(c)) + '</b><span class="muted"> · ' + esc((c.params && c.params.so && c.params.so.v) || c.fileName || '') + '</span><div class="muted">' + esc((wfOf(c.wf) || {}).name || '') + (c.pricing ? ' · có phí & chiết khấu' : '') + '</div></span>' + (done ? tag('Đã lấy', 'ok') : tag('Đang hiệu lực', 'ok')) + '</label>'; };
  modal('<h2>Lấy hợp đồng từ workflow khác</h2><span class="small muted">Chép hợp đồng đang hiệu lực sang <b>' + esc(wf.name || '') + '</b>: giữ nguyên tham số, cách dựng bảng kê, phí & chiết khấu, email khách và tệp gốc. Hợp đồng dùng được ngay, không phải duyệt hay kích hoạt lại. Bản ở workflow cũ và các bảng kê đã làm ở đó giữ nguyên.</span><div class="col" style="gap:0;max-height:50vh;overflow:auto">' + src.map(row).join('') + '</div><div class="row"><button class="btn" data-m="close">Huỷ</button><button class="btn pri sp" data-m="ok">Lấy hợp đồng đã chọn</button></div>',
    async (a, m, close) => {
      if (a !== 'ok') return; const ids = [...m.querySelectorAll('input[data-ci]:checked:not(:disabled)')].map((x) => x.dataset.ci);
      if (!ids.length) return toast('Chọn ít nhất một hợp đồng'); close();
      for (const id of ids) {
        const c = ctOf(id); if (!c) continue; const from = wfOf(c.wf) || {};
        const x = JSON.parse(JSON.stringify(c)); ['id', 'gate', 'gateLock', 'gateN'].forEach((k) => delete x[k]);
        Object.assign(x, { wf: wf.id, copiedFrom: c.id, copiedFromWf: c.wf, copiedAt: nowISO(), copiedBy: S.me && S.me.id, history: pushHist(c.history, 'lấy từ workflow khác', (from.name || '') + ' → ' + (wf.name || '')) });
        await db.collection('contracts').doc(rid()).set(x);
        logEv(wf.id, 'lấy hợp đồng từ workflow khác', ctName(c) + ' (từ ' + (from.name || '') + ')');
      }
      toast('Đã lấy ' + ids.length + ' hợp đồng · dùng được ngay để dựng bảng kê'); location.hash = '#wf-' + wf.id + '-hopdong';
    });
};
A['side-tg'] = () => { S.sideMin = !S.sideMin; try { localStorage.setItem('hdbk-side-min', S.sideMin ? '1' : '0'); } catch (e) { /* bỏ qua */ } renderSide(); };
A['prc-go'] = (d) => { S.draft['ctt-' + d.id] = 'phi'; render(); const e = document.getElementById('prc-' + d.id); if (e) e.scrollIntoView({ behavior: 'smooth', block: 'start' }); };
A['prc-edit'] = (d) => { S.draft['prc-ed-' + d.id] = 1; render(); };
A['prc-cancel'] = (d) => { prcClear(d.id); render(); };
A['prc-set'] = (d) => { S.draft[d.k] = d.v; render(); };
const prcW = (d) => prcSync(ctOf(d.id));
A['prc-gadd'] = (d) => { const w = prcW(d); const used = new Set(w.groups.flatMap((g) => g.svcs)); const free = PRC_SVC.map((x) => x[0]).filter((s) => !used.has(s)); w.groups.push({ svcs: free.slice(0, 1), none: false, vatNd: '8', vatQt: '0', tiers: [{ from: '0', rate: '' }] }); render(); };
A['prc-grm'] = (d) => { const w = prcW(d); w.groups.splice(+d.i, 1); render(); };
A['prc-gsvc'] = (d) => { const w = prcW(d); const g = w.groups[+d.i]; if (!g) return; const k = g.svcs.indexOf(d.k); if (k >= 0) g.svcs.splice(k, 1); else if (!w.groups.some((x) => x.svcs.includes(d.k))) g.svcs.push(d.k); render(); };
A['prc-gnone'] = (d) => { const w = prcW(d); const g = w.groups[+d.i]; if (!g) return; g.none = !g.none; if (!g.none && !g.tiers.length) g.tiers.push({ from: '0', rate: '' }); render(); };
A['prc-tier-add'] = (d) => { const w = prcW(d); const g = w.groups[+d.i]; if (!g) return; g.none = false; const last = g.tiers[g.tiers.length - 1]; g.tiers.push({ from: last ? '' : '0', rate: '' }); render(); };
A['prc-tier-rm'] = (d) => { const w = prcW(d); const g = w.groups[+d.i]; if (!g) return; g.tiers.splice(+d.k, 1); render(); };
async function prcPersist(ct, quiet) {
  const w = prcSync(ct); const out = prcClean(w);
  if (out.split) { const miss = PRC_REGIONS.filter(([k]) => !(out.regions || {})[k]).map(([, nm]) => nm.replace(/\s*\(.*\)$/, '')); if (miss.length) { toast('Đang tách riêng từng vùng: điền đủ mức cho ' + miss.join(', ') + ' (hoặc bấm "Dùng mức chung")'); return false; } }
  const bad = PRC_FEES.filter(([fk]) => { const f = out.fees[fk]; return f && (f.val < 0 || (f.unit === 'pct' && f.val > 100)); }).map(([fk]) => prcFeeName(fk))
    .concat(out.groups.filter((g) => g.tiers.some((t) => t.rate < 0 || t.rate > 100)).map((g) => 'chiết khấu ' + g.svcs.map(prcSvcName).join(' + ')));
  if (bad.length) { toast('Kiểm lại mức: ' + bad.join(', ') + ' (% từ 0 đến 100, không âm)'); return false; }
  const prev = prcOf(ct); out.at = nowISO(); out.by = S.me.id;
  const txt = pricingTxt(Object.assign({}, ct, { pricing: out }));
  await save('contracts/' + ct.id, { pricing: out, history: pushHist(ct.history, prev ? 'sửa phí dịch vụ và chiết khấu' : 'đặt phí dịch vụ và chiết khấu', txt.slice(0, 500)) }, true);
  logEv(ct.wf, prev ? 'sửa phí dịch vụ và chiết khấu' : 'đặt phí dịch vụ và chiết khấu', ctName(ct), ct.id);
  prcClear(ct.id); if (!quiet) { toast('Đã lưu cho ' + ctName(ct)); render(); } return true;
}
A['prc-save'] = async (d) => { await prcPersist(ctOf(d.id)); };
const PRC_JSON = '{"fees":{"ks_nd":{"unit":"pct|vnd","val":number,"vat":number|null,"page":number|null,"quote":"..."},"ks_qt":{...},"vmb_nd":{"unit":"pct|vnd","val":number,"vat":number|null,"basis":"ticket|booking"},"vmb_sea":{...},"vmb_euro":{...},"xe":{...}},"regions":{"nea":{"val":number,"vat":number|null}},"groups":[{"svcs":["ks","vmb","xe"],"none":bool,"vatNd":number|null,"vatQt":number|null,"tiers":[{"from":number,"rate":number}],"page":number|null,"quote":"..."}],"note":"điều/phụ lục đã dùng"}';
const PRC_RULE = '\nBậc chiết khấu (tiers) luôn bắt đầu từ mốc 0 như Beautiful: hợp đồng chỉ ghi từ X đ (ví dụ 20 triệu) thì thêm bậc đầu {from: 0, rate: 0} (dưới X không chiết khấu); mỗi bậc là mốc "từ".' + '\nfees: phí dịch vụ ĐÃ GỒM VAT. unit pct = % giá trị (2 nghĩa là 2%), vnd = số đồng; vé máy bay vnd thì basis ticket = mỗi vé (mỗi khách mỗi chiều), booking = mỗi booking. ks_nd/ks_qt = khách sạn nội địa/quốc tế; vmb_nd = vé nội địa; vmb_sea = vé quốc tế Đông Nam Á, Đông Bắc Á; vmb_euro = vé Âu, Úc, Mỹ, Canada (hợp đồng chỉ ghi "quốc tế" thì điền cả vmb_sea và vmb_euro); regions: CHỈ điền khi hợp đồng có mức riêng cho từng vùng khác mức chung (khoá sea Đông Nam Á, nea Đông Bắc Á, me Trung Đông, sa Nam Á, eu Châu Âu, au Úc NZ, us Mỹ, ca Canada, af Châu Phi; val theo cùng đơn vị với dòng chung). Ví dụ hợp đồng ghi Đông Nam Á 80.000, Đông Bắc Á và Trung Đông 50.000, Âu Úc Mỹ Phi 150.000: vmb_sea 80000, vmb_euro 150000, regions {nea 50000, me 50000, af 150000}. Hợp đồng không tách vùng thì bỏ regions; xe = xe mọi chuyến. Hợp đồng ghi rõ không thu phí thì val 0. Không thấy thì bỏ mục đó khỏi JSON.'
  + '\ngroups: chiết khấu theo tổng chi tiêu trong một kỳ bảng kê. Mỗi nhóm gồm các dịch vụ xét chung một mốc (ks, vmb, xe; mỗi dịch vụ chỉ ở một nhóm). tiers: from = mốc chi tiêu (đồng) bắt đầu bậc, bậc đầu from 0; rate = % chiết khấu. Chiết khấu một mức không bậc thì một bậc from 0. Hợp đồng ghi rõ không chiết khấu thì none true. Không thấy thì groups rỗng. Không bịa. Phụ lục sửa đổi thì lấy theo phụ lục.';
/* gộp kết quả agent vào bản nháp: chỉ điền ô trống, trừ khi lấy từ phụ lục (force) */
function prcMerge(w, j, src, force) {
  let n = 0; const empty = (v) => v == null || v === ''; const cite = (x) => (src || '') + (x.page ? ' tr ' + x.page : '') + (x.quote ? ': “' + String(x.quote).slice(0, 140) + '”' : '');
  /* hợp đồng tách vùng mà cấu hình chưa tách: dòng chung vé quốc tế cũ có thể gộp sai mức, lấy theo agent đọc (ghi đè), rồi điền các vùng */
  const split = Object.values((j || {}).regions || {}).some((r) => r && r.val != null) && !w.split;
  PRC_FEES.forEach(([fk]) => { const f = ((j || {}).fees || {})[fk]; if (!f || f.val == null) return; const t = w.fees[fk];
    if (force || empty(t.val) || (split && (fk === 'vmb_sea' || fk === 'vmb_euro'))) { t.unit = f.unit === 'pct' ? 'pct' : 'vnd'; t.val = t.unit === 'vnd' ? vnd(+f.val) : String(f.val).replace('.', ','); if (f.basis) t.basis = f.basis === 'booking' ? 'booking' : 'ticket'; if (f.vat != null) t.vat = String(f.vat); n++; if (f.quote || f.page) (w.src = w.src || {})[fk] = cite(f); } });
  /* mức riêng theo vùng của vé quốc tế (hợp đồng tách vùng): mở phần "Tách riêng từng vùng" */
  if (Object.values((j || {}).regions || {}).some((r) => r && r.val != null)) { const fmt = (v) => (v >= 1000 ? vnd(+v) : String(v).replace('.', ',')); w.regions = w.regions || {}; w.split = true; w.__regOpen = 1;
    PRC_REGIONS.forEach(([k, , bk]) => { const r = ((j || {}).regions || {})[k]; const b = ((j || {}).fees || {})[bk]; const t = w.regions[k] = w.regions[k] || { val: '', vat: '' }; const src = r && r.val != null ? r : (b && b.val != null ? b : null); if (src && (split || force || empty(t.val))) { t.val = fmt(src.val); if (src.vat != null) t.vat = String(src.vat); n++; } }); }
  ((j || {}).groups || []).forEach((g) => { if (!g || !Array.isArray(g.svcs)) return; const svcs = g.svcs.filter((s) => PRC_SVC.some((x) => x[0] === s)); if (!svcs.length) return;
    const tiers = (g.tiers || []).filter((t) => t && t.rate != null).map((t) => ({ from: vnd(+t.from || 0), rate: String(t.rate).replace('.', ',') }));
    const hit = w.groups.findIndex((x) => x.svcs.some((s) => svcs.includes(s)));
    if (hit >= 0 && !force && (w.groups[hit].none || w.groups[hit].tiers.some((t) => !empty(t.rate)))) return;
    const ng = { svcs, none: !!g.none && !tiers.length, vatNd: g.vatNd != null ? String(g.vatNd) : '', vatQt: g.vatQt != null ? String(g.vatQt) : '', tiers, src: (g.quote || g.page) ? cite(g) : '' };
    w.groups.forEach((x) => { x.svcs = x.svcs.filter((s) => !svcs.includes(s)); }); w.groups = w.groups.filter((x) => x.svcs.length);
    w.groups.push(ng); n++; if (ng.src) (w.src = w.src || {})['g_' + svcs.join('_')] = ng.src; });
  return n;
}
/* agent đọc lại bản gốc hợp đồng và phụ lục (kể cả hợp đồng đã kích hoạt) để điền phần phí dịch vụ, chiết khấu còn thiếu */
A['prc-ai'] = async (d) => {
  if ((ctOf(d.id) || {}).noContract) return toast('Khách không có hợp đồng: bấm Sửa ở thẻ phí và điền biểu phí, chiết khấu đúng như Beautiful');
  const ct = ctOf(d.id); const wf = wfOf(ct.wf); const w = prcSync(ct); const before = JSON.stringify(prcClean(w));
  const P = ct.params || {}; const lines = Object.keys(P).map((k) => { const x = P[k] || {}; return x.v ? k + ': ' + x.v + (x.quote ? ' (trích: "' + String(x.quote).slice(0, 200) + '")' : '') : ''; }).filter(Boolean).join('\n');
  const m = agentOf(wf, ctPrep(wf)) || MODELS[1]; let read = 0, got = 0;
  try {
    let pdf = S.pdf[d.id];
    if (!pdf && (ct.files || ct.fileName)) { S.busy['prc' + d.id] = 'Đang mở bản gốc…'; render(); try { window.pdfjsLib.GlobalWorkerOptions.workerSrc = 'vendor/pdf.worker.min.js'; await renderPdfs(d.id, await loadCtBufs(d.id)); pdf = S.pdf[d.id]; } catch (e) { pdf = null; } }
    let lim = null; try { lim = sample && sample.limits ? await sample.limits() : null; } catch (e) { lim = null; }
    if (pdf && !(lim && lim.images === false)) {
      const limN = lim && [lim.maxImages, lim.maxImagesPerCall, lim.images].find((x) => typeof x === 'number' && x > 0); let per = Math.max(1, Math.min(4, limN || 4)); const multi = (pdf.files || []).length > 1;
      for (let i = 0; i < pdf.pages.length;) {
        const B = pdf.pages.slice(i, i + per); S.busy['prc' + d.id] = 'Agent đọc lại trang ' + B[0].n + '–' + B[B.length - 1].n + ' / ' + pdf.pages.length; render();
        const prompt = 'Bạn là agent đọc lại hợp đồng du lịch công tác (vé máy bay, khách sạn, xe) ' + (ctName(ct) ? 'của ' + ctName(ct) + ' ' : '') + 'để lấy PHÍ DỊCH VỤ và CHIẾT KHẤU THEO MỨC CHI TIÊU. ' + (multi ? 'Bộ hồ sơ: ' + pdf.files.map((f, k) => fileLabel(k) + ' "' + f.name + '" (trang ' + f.from + '–' + f.to + ')').join(', ') + '. ' : '') + 'Ảnh đính kèm là trang ' + B.map((p) => p.n).join(', ') + '.\nChỉ ghi điều đọc thấy trên các trang này, kèm "page" và "quote" nguyên văn ngắn. Trả đúng một JSON: ' + PRC_JSON + PRC_RULE;
        let t; try { t = await ai(wf, m, prompt, { images: B.map((p) => p.blob) }); } catch (e) { const mm = /at most (\d+) images?/i.exec(String((e && e.message) || '')); if (mm && +mm[1] < B.length && +mm[1] > 0) { per = +mm[1]; continue; } throw e; }
        i += B.length; read += B.length; let j; try { j = parseJSON(t); } catch (e) { continue; }
        const fi = ((pdf.pages[B[0].n - 1] || {}).f) || 0; got += prcMerge(w, j, multi ? fileLabel(fi) : 'Hợp đồng', fi > 0);
      }
    }
    if (!read) {
      if (!lines) throw new Error('Không mở được bản gốc và hợp đồng chưa có tham số. Mở lại tệp ở mục Bản gốc rồi thử lại.');
      S.busy['prc' + d.id] = 'Agent đang đọc tham số…'; render();
      got += prcMerge(w, parseJSON(await ai(wf, MODELS[1], 'Từ tham số đã trích của hợp đồng du lịch công tác dưới đây, điền phí dịch vụ và chiết khấu của khách. Chỉ lấy điều đã nêu, không bịa.\n' + lines + '\n\nTrả JSON: ' + PRC_JSON + PRC_RULE)), 'Tham số hợp đồng', false);
    }
    const srcTxt = Object.values(w.src || {}); if (srcTxt.length && !String(w.note || '').trim()) w.note = 'Agent đọc lại hợp đồng ' + new Date().toLocaleDateString('vi-VN') + ': ' + srcTxt.slice(0, 3).join(' · ');
    Object.keys(S.draft).forEach((k) => { if ((/^prf-/.test(k) || /^prg-/.test(k) || /^prr-/.test(k)) && k.indexOf('-' + d.id + '-') > 0 || k === 'prc-note-' + d.id) delete S.draft[k]; }); S.draft['prc-' + d.id] = w; S.draft['prc-ed-' + d.id] = 1; if (w.split) S.draft['prc-reg-' + d.id] = 1;
    toast(JSON.stringify(prcClean(w)) !== before ? 'Agent đã điền ' + got + ' mục' + (read ? ' sau khi đọc ' + read + ' trang' : '') + '. Đọc lại rồi bấm Lưu.' : 'Agent không thấy thêm phí dịch vụ hay chiết khấu nào' + (read ? ' trong ' + read + ' trang' : '') + '. Điền tay nếu đã thoả thuận ngoài hợp đồng.');
  } catch (e) { toast(e.message); } finally { S.busy['prc' + d.id] = 0; render(); }
};

RNAME.cs = 'CS'; // vai trò của workflow Bảng kê taxi MLX
if (window.MLX) window.MLX.init({ S, A, $, esc, dv, tag, ic, toast, modal, ask, save, logEv, notify, roleUids, canAct, realAdmin, isAdmin, inRole, pname, needProfiles, render, schedule, nowISO, tshow, dshow, rid, loadExcelJS, RNAME, ctContacts, mailList, EMAIL_RE, mailSubj, mailHtml, mailPlain, mailLogoB64, MAIL_LOGO, b64buf, utsAll, caps: () => ({ db, assets, downloads }) });
start();
}
