/* ================= Workflow "Bảng kê taxi MLX" =================
   Giao diện và cách làm theo đúng tab MLX của Reconciliation (Chuyển đổi bảng kê · Lịch sử bảng kê · Master data khách hàng), không có bước duyệt:
   CS tải file → khớp khách, kiểm tra → xác nhận: tải về và lưu lịch sử → CS bấm gửi, API của admin gửi tới email đã cấu hình trên admin.
   Rule đọc file, khớp khách, chiết khấu, dựng Excel nằm ở mlx-core.js (sinh từ repo Reconciliation, không sửa tay). Kiểu dáng: mlx.css.
   app.js gọi vào qua window.MLX (init, start, keep, view, card, tasks, wf).
   Dữ liệu: mlxwf/main (thiết lập, người dùng) · mlxkh/<nhóm> (khách, mỗi trường là một khách) · mlxalias/main (tên trên file → khách)
            mlxad/<nhóm> (công ty trên admin: ID, tên) · mlxck/<nhóm> (bảng phân loại chiết khấu) · mlxthe/<nhóm> (danh mục thẻ CMS) · mlxls/<lần>-<n> (lịch sử: trường _ là thông tin lần xuất, mỗi trường còn lại là một bảng kê)
            dòng giao dịch của mỗi lần xuất: 1 tệp JSON trong assets, file Excel dựng lại từ đó.
   KHÔNG đồng bộ master data từ Admin hay Mobility. */
(function () {
'use strict';
const K = window.MlxCore; let X = null;
const XLSX_MIME = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
const nf = new Intl.NumberFormat('vi-VN'); const N = (n) => nf.format(Math.round(n || 0)); const e = (v) => X.esc(v);
const FIELDS = [['ma_khach_hang', 'Mã khách hàng', 120], ['ma_hop_dong', 'Mã hợp đồng', 120], ['ten_viet_tat', 'Tên viết tắt', 140], ['ten_cong_ty', 'Tên công ty *', 340], ['dia_chi', 'Địa chỉ', 420], ['mst', 'MST', 140], ['loai_ck', 'Chiết khấu', 250], ['email', 'Email nhận bảng kê', 260], ['email_cc', 'CC', 220], ['pic', 'PIC', 110]];
const HEAD = FIELDS.map((f) => f[1].replace(' *', '')); const FK = FIELDS.map((f) => f[0]);
/* email người nhận do admin giữ: vẫn đọc và lưu theo file master, nhưng không hiện trên bảng */
const COT = FIELDS.filter((f) => f[0] !== 'email' && f[0] !== 'email_cc'), COTK = COT.map((f) => f[0]);
const COTV = COT.filter((f) => f[0] !== 'pic'); COTV.splice(COTV.findIndex((f) => f[0] === 'ten_cong_ty'), 0, COT.find((f) => f[0] === 'pic')); // PIC hiện cạnh tên công ty; dán từ Excel vẫn theo thứ tự cột của file
const KH_DOC = 200, CK_DOC = 500, AD_DOC = 800, IT_DOC = 100, SHOW_MAX = 200;

/* ---------- kho dữ liệu: thật (db) hoặc thử (trong bộ nhớ, không lưu, không gửi email thật) ---------- */
const blank = () => ({ khDocs: {}, alias: {}, pics: {}, ck: [], ad: [], the: [], ls: {}, blobs: {}, v: 1 });
const R = blank(); let D = null, wfReal = null, heavy = 0; const loaded = {};
const st = () => D || R; const caps = () => X.caps();
const W = { v: 1 }; const fresh = () => Object.assign(W, { lam: false, items: [], chuaThe: [], per: null, busy: '', msg: null, v: W.v + 1, nk: null, tab: 'moi', hist: { ky: '', q: '', nhom: '', gui: '', sel: new Set(), msg: null }, mail: { sel: new Set(), err: {}, busy: '', dang: '', msg: null, grp: '' }, stop: 0 });
const G = {}; const freshG = () => Object.assign(G, { rows: null, base: null, q: '', ck: '', data: '', pic: '', sort: 0, msg: null, up: null, ckMsg: '', ckErr: '', saving: false, t: 0, keep: {}, src: 0 });
fresh(); freshG();
const touch = () => { st().v++; W.v++; };
const canUse = () => { const w = wfReal; return !!w && (X.realAdmin(w) && !X.S.asUid || w.status !== 'draft' && X.inRole(w, 'cs')); };
const isAdm = () => !!wfReal && X.isAdmin(wfReal);
const canCreate = () => !!(X.S.owner || X.S.wfs.some((w) => X.isAdmin(w)));

const memo = {}; const cached = (k, key, f) => { const m = memo[k]; if (m && m.key === key) return m.val; const val = f(); memo[k] = { key, val }; return val; };
const sk = () => (D ? 'd' : 'r') + st().v;
const khs = () => cached('kh', sk(), () => Object.entries(st().khDocs).flatMap(([doc, o]) => Object.entries(o).map(([id, c]) => Object.assign({ ad: '', pic: '', email: '', email_cc: '', loai_ck: '', chiet_khau: 0 }, c, { id, _doc: doc }))).sort((a, b) => a.ten_cong_ty.localeCompare(b.ten_cong_ty, 'vi') || (a.id < b.id ? -1 : 1)));
/* PIC: người phụ trách khách, có email ở mlxwf/main.pics để đối chiếu với cấu hình trên admin, không dùng khi gửi.
   cho: email / tên admin đang chờ quyết định, mỗi mục { i mã, t 'email' | 'admin', n tên trong nguồn, to, cc, a id admin, w lý do, g gợi ý, p PIC, x 1 = không, 2 = đồng ý } */
const PICS = ['Hiền', 'Nguyệt'];
const picMap = () => (D ? D.pics : (wfReal || {}).pics) || {};
const picOf = (v) => { const t = fold(v || ''); return t ? PICS.concat(Object.keys(picMap())).find((p) => fold(p) === t) || String(v).trim() : ''; };
const picMail = (p) => String(picMap()[p] || '').trim();
const choOf = (c) => (Array.isArray(c.cho) ? c.cho.filter((d) => !d.x) : []);
const bo = (v, off) => { const o = X.mailList(off).map((x) => x.toLowerCase()); return X.mailList(v).filter((x) => !o.includes(x.toLowerCase())).join(', '); };
const them1 = (a, b) => { const L = X.mailList(a); X.mailList(b).forEach((x) => { if (!L.some((y) => y.toLowerCase() === x.toLowerCase())) L.push(x); }); return L.join(', '); };
const khMap = () => cached('khm', sk(), () => new Map(khs().map((c) => [c.id, c])));
const lookCk = () => cached('ck', sk(), () => K.makeLookup(st().ck));
const dupRep = () => cached('dupr', sk(), () => { const m = new Map(), by = khMap(); K.findDupes(khs()).filter((g) => g.strong).forEach((g) => { const rep = K.bestOf(g.ids.map((i) => by.get(i)).filter(Boolean)).id; g.ids.forEach((i) => m.set(i, { rep, ids: g.ids, label: g.label })); }); return m; });
const ckFor = (c) => (c.loai_ck && c.loai_ck.trim() ? { rule: K.parseRule(c.loai_ck), row: null, via: null } : lookCk()(c)); // loại CK chọn trong master data được ưu tiên
/* ---------- đối chiếu với công ty trên admin (tên chuẩn) ----------
   Mỗi khách có trường ad: ID công ty trên admin do người dùng chốt, '-' = đã xác nhận không có trên admin, trống = tự khớp theo tên.
   Tự nhận khi trùng tên (bỏ dấu, viết tắt, loại hình) và không lệch loại hình cổ phần / TNHH; tên chỉ gần giống thì chờ người duyệt. */
const adClean = (n) => String(n || '').replace(/^\s*[A-Z]{0,3}\d{2,4}\s*[-–]\s*/, '').replace(/\s+/g, ' ').trim(); // bỏ mã đứng đầu kiểu "0538 - "
const hinh = (n) => { const t = K.normalizeText(n); return /\b(co phan|cp|ctcp)\b/.test(t) ? 'cp' : /\b(tnhh|trach nhiem huu han)\b/.test(t) ? 'tnhh' : ''; };
const lech = (a, b) => { const x = hinh(a), y = hinh(b); return !!(x && y && x !== y); };
const adIx = () => cached('adix', sk(), () => { const ix = { id: new Map(), ck: new Map(), nk: new Map(), all: [], memo: new Map() }; const add = (m, k, a) => { if (k) (m.get(k) || m.set(k, []).get(k)).push(a); }; st().ad.forEach((x) => { const a = { id: x.i, ten: adClean(x.n), goc: x.n }; a.k = K.nameKey(a.ten); ix.id.set(a.id, a); ix.all.push(a); add(ix.ck, K.companyKey(a.ten), a); add(ix.nk, a.k, a); }); return ix; });
const hasAd = () => st().ad.length > 0;
function adByName(name) { // { k: 'ok' | 'duyet' | 'khong', a }
  const ix = adIx(), had = ix.memo.get(name); if (had) return had; const t = adClean(name), e1 = ix.ck.get(K.companyKey(t)) || [], nk = K.nameKey(t), e2 = ix.nk.get(nk) || []; let o = { k: 'khong', a: null };
  if (e1.length === 1) o = { k: 'ok', a: e1[0] }; else if (e2.length === 1 && !lech(t, e2[0].ten)) o = { k: 'ok', a: e2[0] }; else if (e1.length || e2.length) o = { k: 'duyet', a: e1[0] || e2[0] };
  else if (nk.length >= 6 && !/^cong doan\b/.test(K.normalizeText(t))) { // công đoàn là pháp nhân riêng, không phải công ty cùng tên
    const w = ' ' + nk + ' '; let b = null; ix.all.forEach((a) => { if (a.k.length >= 6 && (w.includes(' ' + a.k + ' ') || (' ' + a.k + ' ').includes(w)) && (!b || Math.abs(a.k.length - nk.length) < Math.abs(b.k.length - nk.length))) b = a; }); if (b) o = { k: 'duyet', a: b }; }
  ix.memo.set(name, o); return o;
}
const adOf = (c) => { if (!hasAd()) return { k: '', a: null }; if (c.ad === '-') return { k: 'khong', a: null }; const a = c.ad && adIx().id.get(c.ad); return a ? { k: 'ok', a } : adByName(c.ten_cong_ty); };
/* tạm bỏ ra: khách mà tên chỉ gần giống một công ty trên admin (chưa chốt). Không xoá: ẩn khỏi danh sách, không xuất bảng kê, không chặn khách khác; chốt Đúng / Không phải là vào lại. */
const tamBo = (c) => adOf(c).k === 'duyet';
const khByAd = () => cached('khad', sk(), () => { const m = new Map(); khs().forEach((c) => { const o = adOf(c); if (o.k === 'ok') (m.get(o.a.id) || m.set(o.a.id, []).get(o.a.id)).push(c); }); return m; });
const named = (c, a) => (a ? Object.assign({}, c, { ten_cong_ty: a.ten }) : c); // tên trên bảng kê và tên file theo admin
async function loadAdmin() {
  G.adBusy = true; G.adMsg = null; paint();
  try { const L = await X.utsAll('list_corporates', {}); const rows = L.filter((x) => x.corporate_id && String(x.name || '').trim()).map((x) => ({ i: String(x.corporate_id), n: String(x.name).trim() })).sort((a, b) => (a.i < b.i ? -1 : 1)); if (!rows.length) throw new Error('admin không trả về công ty nào');
    const n = Math.ceil(rows.length / AD_DOC), pn = (i) => 'mlxad/p' + String(i).padStart(3, '0'); for (let i = 0; i < n; i++) await X.save(pn(i), { rows: rows.slice(i * AD_DOC, (i + 1) * AD_DOC), at: X.nowISO() }); for (let i = n; i < (R.nAd || 0); i++) await caps().db.doc(pn(i)).delete();
    R.nAd = n; R.ad = rows; R.adAt = X.nowISO(); touch(); rematch(); G.adMsg = ['ok', 'Đã lấy ' + N(rows.length) + ' công ty từ admin.'];
  } catch (err) { G.adMsg = ['err', 'Chưa lấy được danh sách admin: ' + ((err && err.message) || 'lỗi')]; } G.adBusy = false; paint();
}
const NHOM = { ad: 'Có trên admin', rieng: 'Gửi riêng · chưa có trên admin' }; const nhomOf = (r) => (r.ad ? 'ad' : r.ad === '' ? 'rieng' : ''); const thuMuc = (L) => (new Set(L.map(nhomOf)).size > 1 ? (r) => ({ ad: 'Khach tren admin/', rieng: 'CMS gui rieng/' }[nhomOf(r)] || '') : () => '');
/* bảng kê xuất lúc khách chưa có trên admin: nay khách đã khớp admin thì gửi được luôn, không cần xuất lại */
const adSau = (v) => { const c = khMap().get(v.c), o = c && adOf(c); return o && o.k === 'ok' ? o.a.id : v.ad; };
const recs = () => cached('recs', sk(), () => Object.entries(st().ls).flatMap(([doc, o]) => Object.entries(o).filter(([k, v]) => k !== '_' && v).map(([id, v]) => Object.assign({}, v, { id, doc, at: o._.at, by: o._.by, blob: o._.blob }, !v.ad && !v.m ? { ad: adSau(v) } : null))));
/* nguồn của bảng kê: lưu ở ng khi xuất; bảng kê cũ chưa có thì đọc từ file giao dịch của lần xuất đó, chỉ giữ trong bộ nhớ */
/* File CMS chép sang mẫu raw (không còn tiêu đề "Bảng kê") trông giống file XPAY. Giao dịch CMS có đơn vị phát sinh dạng mã "111-ML-HCM" và số giao dịch toàn số; XPAY thì không. */
const ngDong = (s, x) => (s === 'XPAY' && /^\s*\d{3}\s*-\s*[A-Z]{2,4}\s*-/i.test(x.donViPhatSinh || '') && /^\s*\d{0,9}\s*$/.test(x.soGiaoDich == null ? '' : x.soGiaoDich) ? 'CMS' : s);
const ngFile = (f) => (f.rows && f.rows.length ? [...new Set(f.rows.map((x) => ngDong(f.source, x)))] : [f.source]);
const nhanNg = (p) => { const L = ngFile(p); if (L.length === 1) p.source = L[0]; return p; };
const TT_NG = ['XPAY', 'CMS', 'BE', 'MCC'], NG = new Map(), NQ = new Map(); let ngBan = 0;
const ngOf = (r) => { const f = NG.get(r.blob), L = r.ng && (r.nv || !r.ng.includes('XPAY')) ? r.ng : f ? (r.fi || []).flatMap((i) => f[i] || []) : f === null ? r.ng : null; // bản ghi cũ ghi XPAY thì xem lại theo từng giao dịch
  return L ? TT_NG.filter((x) => L.includes(x)) : f === null ? [] : null; };
async function docNg(L, het) {
  if (ngBan) return; const q = [...new Set(L.filter((r) => (het || !(r.ng && (r.nv || !r.ng.includes('XPAY')))) && r.blob && !NG.has(r.blob)).map((r) => r.blob))]; if (!q.length) return; ngBan = 1;
  await Promise.all([0, 1, 2].map(async () => { while (q.length) { const b = q.shift(), c = st().blobs[b]; try { let F = c; if (!F) { const res = await fetch('/_blob/' + b); if (!res.ok) throw new Error(res.status); F = await res.json(); } NG.set(b, F.files.map(ngFile)); NQ.set(b, F.files.map((f) => f.rows.filter((x) => theHong(x.soThe) && ngDong(f.source, x) !== 'XPAY').map((x) => x.soThe))); } catch (err) { NG.set(b, null); } } })); ngBan = 0; if (host()) paint();
}
const chipNg = (x) => '<span class="m-chip ' + (x === 'CMS' ? 'm-srcCms' : x === 'BE' ? 'm-srcBe' : x === 'MCC' ? 'm-srcMcc' : 'm-srcXpay') + '">' + (x === 'BE' ? 'Be' : x) + '</span>';
const ngTd = (r) => { const L = ngOf(r); return '<td><div style="display:flex;flex-wrap:wrap;gap:4px;min-width:64px">' + (L ? L.map(chipNg).join('') || '—' : '<span class="m-note">…</span>') + '</div></td>'; };
const picTdR = (r) => { const c = khMap().get(r.c), p = c && c.pic; return '<td style="white-space:nowrap">' + (p ? e(p) : '<span class="m-note">Chưa có</span>') + '</td>'; };
const recOf = (id) => recs().find((r) => r.id === id);

/* ---------- ghi dữ liệu ---------- */
const strip = (c) => { const o = {}; FK.forEach((k) => { o[k] = String(c[k] == null ? '' : c[k]).trim(); }); o.ad = c.ad || ''; if (Array.isArray(c.cho) && c.cho.length) o.cho = c.cho; return o; };
async function putKh(list) {
  const s = st(), docs = {}; Object.entries(s.khDocs).forEach(([k, o]) => { docs[k] = Object.assign({}, o); });
  const where = new Map(); Object.entries(docs).forEach(([d, o]) => Object.keys(o).forEach((id) => where.set(id, d)));
  const patch = {}, isNew = new Set(); let seq = Object.keys(docs).length;
  for (const c of list) {
    const id = c.id || X.rid(); let d = where.get(id);
    if (!d) { d = Object.keys(docs).find((k) => Object.keys(docs[k]).length < KH_DOC); if (!d) { do { d = 'p' + String(seq++).padStart(3, '0'); } while (docs[d]); docs[d] = {}; isNew.add(d); } }
    docs[d][id] = strip(c); where.set(id, d); (patch[d] = patch[d] || {})[id] = docs[d][id]; c.id = id;
  }
  if (!D) for (const [d, o] of Object.entries(patch)) await X.save('mlxkh/' + d, isNew.has(d) ? docs[d] : o, !isNew.has(d));
  s.khDocs = docs; touch();
}
async function delKh(ids) {
  const s = st(), by = khMap(), docs = {}; ids.forEach((id) => { const c = by.get(id); if (!c) return; docs[c._doc] = docs[c._doc] || Object.assign({}, s.khDocs[c._doc]); delete docs[c._doc][id]; });
  if (!D) for (const [d, o] of Object.entries(docs)) await X.save('mlxkh/' + d, o);
  s.khDocs = Object.assign({}, s.khDocs, docs); touch();
}
async function putAlias(rows) { // rows: [[tên trên file, mã khách]]
  const o = {}; rows.forEach(([n, c]) => { const k = K.aliasKey(n); if (k && c) o[k] = { t: String(n).trim(), c }; }); if (!Object.keys(o).length) return;
  if (!D) await X.save('mlxalias/main', o, !!st().aliasDoc); st().aliasDoc = true; st().alias = Object.assign({}, st().alias, o); touch();
}
async function putCk(rows) {
  if (!D) { const n = Math.ceil(rows.length / CK_DOC); for (let i = 0; i < n; i++) await X.save('mlxck/p' + String(i).padStart(3, '0'), { rows: rows.slice(i * CK_DOC, (i + 1) * CK_DOC) }); for (let i = n; i < (R.nCk || 0); i++) await caps().db.doc('mlxck/p' + String(i).padStart(3, '0')).delete(); R.nCk = n; }
  st().ck = rows; touch();
}
/* sửa / xoá từng bảng kê trong lịch sử: null = đã xoá */
async function patchRecs(map) {
  const s = st(), by = {}; Object.entries(map).forEach(([id, v]) => { const r = recOf(id); if (r) (by[r.doc] = by[r.doc] || {})[id] = v; });
  for (const [d, o] of Object.entries(by)) { if (!D) await X.save('mlxls/' + d, o, true); s.ls = Object.assign({}, s.ls, { [d]: Object.assign({}, s.ls[d], o) }); }
  touch();
}

/* ---------- gom file thành bảng kê (theo ConverterView bản gốc) ---------- */
const prevMonth = () => { const d = new Date(); d.setDate(1); d.setMonth(d.getMonth() - 1); return { year: d.getFullYear(), month: d.getMonth() + 1 }; };
const defPer = () => W.per || prevMonth(); const dmy = (iso) => new Date(iso).toLocaleDateString('vi-VN');
const BAC = { XPAY: 0, CMS: 1, BE: 2, MCC: 3 }, tenAdmin = (s) => s === 'XPAY' || s === 'BE'; // XPAY, Be lấy tên công ty từ admin; CMS, MCC thì không
function calc() {
  return cached('calc', sk() + '|' + W.v, () => {
    const by = khMap(), dup = dupRep(), map = new Map(), gOf = new Map(), trung = new Map(), hs = new Map();
    for (const it of W.items) {
      if (it.status !== 'ready' || !it.parsed || !it.customerId || !by.has(it.customerId)) continue;
      const period = it.period || defPer(); const cid = (dup.get(it.customerId) || {}).rep || it.customerId; const key = cid + '|' + K.periodToKy(period);
      if (!map.has(key)) { map.set(key, { key, customerId: cid, period, files: [] }); hs.set(key, new Set()); }
      const h = hs.get(key); if (it.hash && h.has(it.hash)) { trung.set(it.uid, 'Trùng nội dung với file khác trong lần tải này'); continue; }
      if (it.hash) h.add(it.hash); map.get(key).files.push(it); gOf.set(it.uid, key);
    }
    const old = recs();
    for (const g of map.values()) {
      g.files.sort((a, b) => (BAC[a.parsed.source] || 0) - (BAC[b.parsed.source] || 0)); // XPAY, CMS, Be, MCC; trong mỗi nguồn giữ thứ tự tải lên
      g.rows = g.files.flatMap((f) => f.parsed.rows); g.sources = g.files.flatMap((f) => f.parsed.rows.map((x) => ngDong(f.parsed.source, x)));
      g.ck = ckFor(by.get(g.customerId)); g.disc = K.computeDiscount(g.rows.map((r) => r.soTien || 0), g.ck.rule, 0);
      g.total = g.files.reduce((n, f) => n + f.parsed.total, 0); g.zero = g.files.reduce((n, f) => n + f.parsed.zeroRows, 0);
      g.hash = g.files.map((f) => f.hash || '').sort().join('+');
      const c0 = by.get(g.customerId), ao = adOf(c0), fa = g.files.filter((f) => tenAdmin(f.parsed.source)).map((f) => adByName(f.parsed.companyFromFile)).find((x) => x.k === 'ok'); g.sys = g.files.some((f) => tenAdmin(f.parsed.source));
      g.adk = ao.k; g.a = ao.k === 'ok' ? ao.a : null; if (hasAd() && !g.a && c0.ad !== '-' && fa) { g.a = fa.a; g.adk = 'ok'; g.adLink = true; } g.goiy = g.adk === 'duyet' ? ao.a : null; g.lechAd = !!(fa && g.a && fa.a.id !== g.a.id) && fa.a; g.ten = named(c0, g.a);
      const ky = K.periodToKy(g.period), ids = (dup.get(g.customerId) || {}).ids || [g.customerId];
      const same = old.filter((o) => ids.includes(o.c) && o.ky === ky); const eq = same.find((o) => o.hash === g.hash);
      g.cu = !!eq; g.daGui = same.some((o) => o.m); // W.lam: người dùng muốn làm lại cả khách đã xử lý, bản mới thay bản cũ
      g.kind = eq && !W.lam ? { type: 'duplicate', reason: 'Đã xử lý ngày ' + dmy(eq.at) + ' (' + eq.file + ')' } : same.length ? { type: 'replace', old: same } : { type: 'new' };
    }
    const groups = [...map.values()]; const gr = (uid) => map.get(gOf.get(uid)); const kindOf = (uid) => (gr(uid) || {}).kind;
    const boQua = (it) => trung.has(it.uid) || (kindOf(it.uid) || {}).type === 'duplicate';
    const xuat = groups.filter((g) => g.kind.type !== 'duplicate' && !g.goiy); const active = W.items.filter((i) => !boQua(i)); const ready = active.filter((i) => i.status === 'ready');
    const khop = (i) => i.customerId && by.has(i.customerId); const all = W.items.filter((i) => i.status === 'ready' && i.parsed); const sum = (l) => l.reduce((n, i) => n + i.parsed.total, 0);
    const chua = all.filter((i) => !boQua(i) && !khop(i)), daXl = all.filter(boQua); const la = (g) => !!(g && g.ck.rule && g.ck.rule.kind === 'UNKNOWN'); const ck0 = (g) => !!g && !g.ck.rule && g.disc.discount === 0;
    const rank = (it) => { if (it.status === 'error') return 0; if (it.status !== 'ready') return 4; const g = gr(it.uid); if (!khop(it) || la(g) || (g && g.goiy && !boQua(it))) return 0; if (boQua(it)) return 4; if (ck0(g)) return 1; if (g && dup.has(g.customerId)) return 2; return 3; };
    const blocking = active.filter((i) => i.status !== 'ready' || !khop(i)).length, ckLa = xuat.filter(la), duyet = groups.filter((g) => g.kind.type !== 'duplicate' && g.goiy);
    const cu = groups.filter((g) => g.cu && !g.goiy);
    return { cu, cuGui: cu.filter((g) => g.daGui).length, groups, gr, trung, boQua, xuat, active, ready, matched: ready.filter(khop), la, ck0, rank, blocking, ckLa, duyet, rieng: xuat.filter((g) => g.adk === 'khong').length, chua, chuaT: sum(chua), daXl, daXlT: sum(daXl), fileT: sum(all), ckChua: xuat.filter((g) => !g.ck.rule).length,
      rows: xuat.reduce((n, g) => n + g.rows.length, 0), total: xuat.reduce((n, g) => n + g.total, 0), disc: xuat.reduce((n, g) => n + g.disc.discount, 0), zero: xuat.reduce((n, g) => n + g.zero, 0),
      nDup: new Set(xuat.filter((g) => dup.has(g.customerId)).map((g) => g.customerId)).size, can: xuat.length > 0 && !blocking && !ckLa.length && !W.busy };
  });
}
const aliasHit = (p) => { const a = st().alias[K.aliasKey(p.companyFromFile)]; return a && khMap().has(a.c) ? a.c : ''; };
/* chắc chắn (MST, mã, đúng tên) thì tự nhận; tên chỉ gần giống thì gợi ý để CS chọn, tránh nhầm chi nhánh với công ty mẹ */
const bare = (n) => K.companyKey(String(n || '').replace(/^\s*[A-Za-z0-9]{2,12}\s*[-–_]\s*/, '')); const nkIx = () => cached('nkix', sk(), () => { const m = new Map(); khs().forEach((c) => { const k = K.nameKey(c.ten_cong_ty); if (k) (m.get(k) || m.set(k, []).get(k)).push(c); }); return m; });
/* một công ty có nhiều mã hợp đồng, mỗi mã một dòng master data: file ghi mã thì vào đúng dòng, không ghi thì CS chọn mã, không tự đoán */
function cacMa(id) {
  const c = khMap().get(id); if (!c) return []; const o = adOf(c), L = (nkIx().get(K.nameKey(c.ten_cong_ty)) || []).filter((x) => !lech(x.ten_cong_ty, c.ten_cong_ty)).concat((o.k === 'ok' && khByAd().get(o.a.id)) || []), by = new Map();
  [c].concat(L).forEach((x) => { const h = K.companyKey(x.ma_hop_dong); if (h && !by.has(h)) by.set(h, x); }); return by.size > 1 ? [...by.values()].sort((a, b) => (a.ma_hop_dong < b.ma_hop_dong ? -1 : 1)) : [];
}
function autoMatch(p) {
  const m = khopKhach(p), L = m.customerId ? cacMa(m.customerId) : [], code = [p.codeFromFile, (/^\s*([A-Za-z0-9]{3,12})[\s_-]/.exec(p.fileName || '') || [])[1]].map((v) => K.companyKey(v)).filter((v) => v.length >= 2); if (!L.length) return Object.assign(m, { chon: null, theoMa: false });
  const hit = L.find((c) => code.includes(K.companyKey(c.ma_hop_dong))); return hit ? { customerId: hit.id, goiy: '', chon: null, theoMa: true } : { customerId: '', goiy: '', chon: L.map((c) => c.id), theoMa: false };
}
function khopKhach(p) {
  const a = aliasHit(p); if (a) return { customerId: a, goiy: '' }; const ten = p.companyFromFile;
  if (tenAdmin(p.source) && hasAd()) { const o = adByName(ten), L = o.k === 'ok' && khByAd().get(o.a.id); if (L && L.length) return { customerId: K.bestOf(L).id, goiy: '' }; } // XPAY, Be lấy tên từ admin
  const m = K.matchCustomer(K.hintsFromFile(p), khs()), mst = digits(p.mstFromFile), code = K.companyKey(p.codeFromFile), nm = [K.companyKey(ten), bare(ten)];
  if (p.source === 'MCC' && m && !(K.nameKey(m.ten_cong_ty) === K.nameKey(ten) && !lech(m.ten_cong_ty, ten))) { const L = (nkIx().get(K.nameKey(ten)) || []).filter((c) => !lech(c.ten_cong_ty, ten)); return L.length ? { customerId: K.bestOf(L).id, goiy: '' } : { customerId: '', goiy: m.id }; } // MCC: trùng mã mà khác tên thì để CS xác nhận
  if (m && ((mst.length >= 10 && digits(m.mst) === mst) || (code.length >= 2 && [m.ma_hop_dong, m.ma_khach_hang, m.ten_viet_tat].some((v) => K.companyKey(v) === code)) || nm.includes(K.companyKey(m.ten_cong_ty)) || (m.ten_viet_tat && nm.includes(K.companyKey(m.ten_viet_tat))))) return { customerId: m.id, goiy: '' };
  const L = (nkIx().get(K.nameKey(ten)) || []).filter((c) => !lech(c.ten_cong_ty, ten)), rep = new Set(L.map((c) => (dupRep().get(c.id) || {}).rep || c.id)); if (rep.size === 1) return { customerId: [...rep][0], goiy: '' };
  return { customerId: '', goiy: (L[0] || m || {}).id || '' };
}
const rematch = () => { W.items.forEach((i) => { if (i.status === 'ready' && i.parsed && (!i.customerId || !khMap().has(i.customerId))) Object.assign(i, autoMatch(i.parsed)); }); W.v++; };
const sha = async (buf) => Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', buf))).map((b) => b.toString(16).padStart(2, '0')).join('');
const breathe = () => new Promise((r) => setTimeout(r, 0));

async function addFiles(files) {
  const all = Array.from(files), list = all.filter((f) => /\.xlsx$/i.test(f.name)); const bad = all.length - list.length;
  W.msg = bad ? ['err', 'Bỏ qua ' + bad + ' file không phải .xlsx'] : null; if (!list.length) return paint();
  const nw = list.map((f) => ({ uid: X.rid(), fileName: f.name, status: 'reading', customerId: '', period: null })); W.items = W.items.concat(nw); W.v++; paint();
  const EJ = await X.loadExcelJS();
  for (let i = 0; i < list.length; i++) {
    const it = nw[i]; let add;
    try {
      const buf = await list[i].arrayBuffer(); const hash = await sha(buf); const p = await K.parseRawFile(EJ, list[i].name, buf); nhanNg(p); if (p.parts) p.parts.forEach(nhanNg);
      if (p.the) await putThe(p.the).catch(() => {}); if (p.source === 'MCC') { // file nhập tay của kế toán: mỗi công ty một phần, thẻ chưa có trong danh mục để riêng
        add = p.parts.map((q, k) => ({ uid: it.uid + 'x' + k, fileName: q.fileName, status: 'ready', parsed: q, hash: hash + '#' + q.codeFromFile + K.companyKey(q.companyFromFile), ...autoMatch(q), period: q.periodFromFile }));
        if (p.chuaThe && !W.chuaThe.some((x) => x.hash === hash)) W.chuaThe = W.chuaThe.concat([Object.assign({ uid: it.uid, hash, fileName: list[i].name, period: p.periodFromFile }, p.chuaThe)]);
        W.msg = ['ok', 'File MCC "' + list[i].name + '", sheet ' + p.sheet + ': ' + N(p.rows.length) + ' giao dịch, ' + N(p.total) + '. Khớp theo ' + p.parts.length + ' công ty: ' + N(p.parts.reduce((n, q) => n + q.total, 0)) + (p.chuaThe ? '. Thẻ chưa có trong danh mục: ' + N(p.chuaThe.total) + ', để file riêng' : '') + '.'];
      } else if (p.parts) { // file master: mỗi công ty = 1 file raw riêng
        add = p.parts.map((q, k) => ({ uid: it.uid + 'x' + k, fileName: q.fileName, status: 'ready', parsed: q, hash: hash + '#' + K.companyKey(q.companyFromFile), ...autoMatch(q), period: q.periodFromFile }));
        W.msg = p.parts.length ? ['ok', 'File master "' + list[i].name + '": tách thành ' + p.parts.length + ' công ty, ' + p.parts.reduce((n, q) => n + q.rows.length, 0) + ' giao dịch' + (p.internalRows ? ' · bỏ ' + p.internalRows + ' giao dịch đơn vị Cygnus' : '') + '. Kiểm tra khách được khớp ở bảng dưới.'] : ['err', 'File master "' + list[i].name + '" không có giao dịch nào để lập bảng kê.'];
      } else add = [Object.assign(it, { status: 'ready', parsed: p, hash, ...autoMatch(p), period: p.periodFromFile })];
    } catch (err) { add = [Object.assign(it, { status: 'error', error: (err && err.message) || 'Không đọc được file' })]; }
    const at = W.items.findIndex((x) => x.uid === it.uid); if (at >= 0) W.items = W.items.slice(0, at).concat(add, W.items.slice(at + 1)); W.v++; paint(); await breathe();
  }
}
async function setAd(id, ad) { const c = khMap().get(id); if (c) { await putKh([Object.assign({}, c, { ad })]); W.v++; paint(); } }
async function pickCus(uid, cid) {
  const it = W.items.find((x) => x.uid === uid); if (!it) return; it.customerId = cid; const name = String((it.parsed || {}).companyFromFile || '').trim();
  if (name) { const k = K.aliasKey(name), had = st().alias[k], m = K.matchCustomer(K.hintsFromFile(it.parsed), khs()); W.items.forEach((x) => { if (x === it || (x.status === 'ready' && !x.theoMa && (K.aliasKey(x.parsed.companyFromFile) === k || (it.chon && x.chon && x.chon.includes(cid))))) x.customerId = cid; }); W.v++; paint(); if (!(m && m.id === cid && !had)) await putAlias([[name, cid]]); }
  W.v++; paint();
}

/* ---------- dòng giao dịch của một lần xuất ---------- */
const DK = ['ngayGiaoDich', 'ngayDiThucTe', 'ngayHieuLuc'];
const enc = (r) => { const o = Object.assign({}, r); DK.forEach((k) => { if (o[k] instanceof Date) o[k] = { d: o[k].getTime() }; }); return o; };
const dec = (r) => { DK.forEach((k) => { if (r[k] && typeof r[k] === 'object') r[k] = new Date(r[k].d); }); return r; };
async function loadBlob(id) {
  const s = st(); if (s.blobs[id]) return s.blobs[id]; const res = await fetch('/_blob/' + id); if (!res.ok) throw new Error('không mở được dữ liệu giao dịch (' + res.status + ')');
  const b = await res.json(); b.files.forEach((f) => f.rows.forEach(dec)); s.blobs[id] = b; return b;
}
const buildOne = async (o) => K.buildStatement(await X.loadExcelJS(), Object.assign({}, o, { rows: o.rows.map((x, i) => (o.sources[i] === 'XPAY' ? x : dienThe(x, o.customer))) }));

/* ---------- danh mục thẻ CMS (sheet DM_THE trong file nhập của kế toán) ----------
   Số thẻ CMS đi qua file trung gian bị che và mất số cuối ("**** 004?"): tìm trong các thẻ của đúng khách đó. Chỉ điền khi còn đúng một thẻ khớp, không đoán. */
const theIx = () => cached('theix', sk(), () => { const ma = new Map(), ten = new Map(), du = new Map(), add = (m, k, v) => { if (k) (m.get(k) || m.set(k, []).get(k)).push(...v); }; st().the.forEach((x) => { add(ma, K.companyKey(x.m), x.k); add(ten, K.nameKey(x.t), x.k); (x.f || []).forEach((s) => du.set(s.slice(0, 6) + s.slice(-6), s)); }); return { ma, ten, du }; });
const theHong = (s) => /[?*]/.test(String(s || ''));
function timThe(s, kh) {
  const m = /(\d{3})\s*\?\s*$|(\d{4})\s*$/.exec(String(s)); if (!m || !kh) return ''; const ix = theIx(), L = ix.ma.get(K.companyKey(kh.ma_hop_dong)) || ix.ten.get(K.nameKey(kh.ten_cong_ty)) || [];
  const hit = [...new Set(L.filter((k) => (m[1] ? k.slice(-4, -1) === m[1] : k.slice(-4) === m[2])))]; if (hit.length !== 1) return ''; const k = hit[0];
  return ix.du.get(k) || k.slice(0, 4) + ' ' + k.slice(4, 6) + '** **' + k.slice(6, 8) + ' ' + k.slice(8);
}
const dienThe = (x, kh) => { const s = theHong(x.soThe) && timThe(x.soThe, kh); return s ? Object.assign({}, x, { soThe: s }) : x; };
const THE_DOC = 400;
async function putThe(the) { // gộp với danh mục đã có, thẻ mới đè thẻ cũ
  if (!the || !(the.the.length || the.du.length)) return 0; const by = new Map(), du = new Map(); st().the.forEach((x) => { x.k.forEach((k) => by.set(k, { ma: x.m, ten: x.t })); (x.f || []).forEach((s) => du.set(s.slice(0, 6) + s.slice(-6), s)); });
  the.the.forEach((x) => by.set(x.k, x)); the.du.forEach((s) => du.set(s.slice(0, 6) + s.slice(-6), s)); const g = new Map();
  [...by].sort((a, b) => (a[0] < b[0] ? -1 : 1)).forEach(([k, x]) => { const o = g.get(x.ma) || { m: x.ma, t: x.ten, k: [] }; g.set(x.ma, o); o.k.push(k); if (du.has(k)) (o.f = o.f || []).push(du.get(k)); }); const rows = [...g.values()].sort((a, b) => (a.m < b.m ? -1 : 1));
  if (JSON.stringify(rows) !== JSON.stringify(st().the.map((x) => Object.assign({ m: x.m, t: x.t, k: x.k }, x.f ? { f: x.f } : null)))) {
    if (!D && loaded.mlxthe !== 1) throw new Error('danh mục thẻ đang tải, thử lại sau vài giây');
    if (!D) { const n = Math.ceil(rows.length / THE_DOC), pn = (i) => 'mlxthe/p' + String(i).padStart(3, '0'); for (let i = 0; i < n; i++) await X.save(pn(i), { rows: rows.slice(i * THE_DOC, (i + 1) * THE_DOC) }); for (let i = n; i < (R.nThe || 0); i++) await caps().db.doc(pn(i)).delete(); R.nThe = n; }
    st().the = rows; touch();
  } return by.size;
}
async function impThe(file) {
  W.mail.msg = null; W.theBusy = 1; paint();
  try { const p = await K.parseRawFile(await X.loadExcelJS(), file.name, await file.arrayBuffer()); if (!p.the || !p.the.the.length) throw new Error('file này không có sheet DM_THE'); const n = await putThe(p.the), c = choGui().filter((r) => theThieu(r)).length; W.mail.msg = ['ok', 'Đã nạp ' + N(n) + ' thẻ. ' + (c ? 'Còn ' + N(c) + ' bảng kê có thẻ chưa tìm ra số.' : 'Số thẻ trong các bảng kê chờ gửi đã đủ.')]; }
  catch (err) { W.mail.msg = ['err', 'Chưa nạp được danh mục thẻ: ' + ((err && err.message) || 'lỗi')]; } W.theBusy = 0; paint();
}
/* số giao dịch CMS của một bảng kê còn thiếu số thẻ */
const theThieu = (r) => { const f = NQ.get(r.blob), kh = khMap().get(r.c); return f ? (r.fi || []).flatMap((i) => f[i] || []).filter((s) => !timThe(s, kh)).length : 0; };
async function buildRec(r) { const b = await loadBlob(r.blob); const fs = r.fi.map((i) => b.files[i]); const rows = fs.flatMap((f) => f.rows); return buildOne({ customer: b.kh[r.c], period: K.inputToPeriod(r.ky), rows, sources: fs.flatMap((f) => f.rows.map((x) => ngDong(f.source, x))), discount: K.computeDiscount(rows.map((x) => x.soTien || 0), r.raw ? K.parseRule(r.raw) : null, 0) }); }
let zipP = null; const loadZip = () => zipP || (zipP = new Promise((res, rej) => { if (window.JSZip) return res(window.JSZip); const s = document.createElement('script'); s.src = 'https://cdnjs.cloudflare.com/ajax/libs/jszip/3.10.1/jszip.min.js'; s.onload = () => res(window.JSZip); s.onerror = () => { zipP = null; rej(new Error('không tải được thư viện nén ZIP')); }; document.head.appendChild(s); }));
async function saveFile(name, data) { const d = caps().downloads; if (!d) throw new Error('trang này chưa được phép tải file'); try { await d.save({ filename: name, data }); return true; } catch (err) { if (err && err.code === 'declined') return false; throw new Error((err && (err.message || err.code)) || 'bị từ chối'); } }
async function saveMany(outs, zipName) { // outs: [{fileName, buffer}]
  if (outs.length === 1) return saveFile(outs[0].fileName, new Blob([outs[0].buffer], { type: XLSX_MIME }));
  const Z = new (await loadZip())(), seen = new Map(); outs.forEach((o) => { const f = (o.dir || '') + o.fileName, n = seen.get(f) || 0; seen.set(f, n + 1); Z.file(n ? f.replace(/\.xlsx$/i, ' (' + (n + 1) + ').xlsx') : f, o.buffer); });
  return saveFile(zipName, await Z.generateAsync({ type: 'blob' }));
}

/* thẻ chưa có trong danh mục (file MCC): không vào bảng kê công ty nào, gom hết vào một file riêng */
const nChuaThe = () => W.chuaThe.reduce((n, x) => n + x.rows.length, 0);
const fileChuaThe = async () => K.buildChuaThe(await X.loadExcelJS(), W.chuaThe, W.chuaThe[0].period || defPer());
async function taiChuaThe() { if (W.busy || !W.chuaThe.length) return; try { const o = await fileChuaThe(); await saveFile(o.fileName, new Blob([o.buffer], { type: XLSX_MIME })); } catch (err) { X.toast('Tải thất bại: ' + err.message); } }
const canhBao = (p) => (p.canhBao && p.canhBao.length ? '<div class="m-note" style="color:var(--critical);white-space:normal">Ngày cần sửa trong file rồi tải lại: ' + e(p.canhBao.slice(0, 5).join('; ')) + (p.canhBao.length > 5 ? '; và ' + (p.canhBao.length - 5) + ' dòng nữa' : '') + '</div>' : '') + (p.ngoaiKy ? '<div class="m-note">' + N(p.ngoaiKy) + ' giao dịch đi ngoài kỳ, vẫn tính vào kỳ này</div>' : '');
/* ---------- xác nhận: lưu lịch sử, tải file, rồi mở phần gửi email ---------- */
async function confirmAll() {
  const C = calc(); if (!C.can) return; if (!D && !caps().assets) { W.msg = ['err', 'Tài khoản này chưa được lưu tệp trên trang: cần quyền chỉnh sửa trang POC.']; return paint(); }
  W.busy = 'Đang tạo…'; W.v++; W.msg = null; paint(); let saved = 0;
  try {
    const by = khMap(), fill = new Map(); // MST / địa chỉ còn trống: lấy từ file CMS, dùng cho bảng kê và lưu ngược về master data
    for (const g of C.xuat) { const c = by.get(g.customerId), cms = g.files.map((f) => f.parsed).filter((p) => p.source === 'CMS'); const mst = cms.map((p) => (p.mstFromFile || '').trim()).find(Boolean) || '', dc = cms.map((p) => (p.addrFromFile || '').trim()).find(Boolean) || ''; if ((!c.mst.trim() && mst) || (!c.dia_chi.trim() && dc)) fill.set(c.id, Object.assign({}, c, { mst: c.mst.trim() ? c.mst : mst, dia_chi: c.dia_chi.trim() ? c.dia_chi : dc })); if (g.adLink) fill.set(c.id, Object.assign({}, fill.get(c.id) || c, { ad: g.a.id })); }
    const files = [], idx = new Map(), kh = {}, its = [], outs = []; const oldIds = {};
    for (const g of C.xuat) {
      const c = fill.get(g.customerId) || by.get(g.customerId); kh[c.id] = Object.assign({ chiet_khau: 0 }, strip(named(c, g.a)), { id: c.id }); const ten = kh[c.id].ten_cong_ty, ad = g.a ? g.a.id : g.adk === 'khong' ? '' : null; g.files.forEach((f) => { if (!idx.has(f.uid)) { idx.set(f.uid, files.length); files.push({ source: f.parsed.source, rows: f.parsed.rows }); } });
      const out = await buildOne({ customer: kh[c.id], period: g.period, rows: g.rows, sources: g.sources, discount: g.disc }); outs.push({ fileName: out.fileName, buffer: out.buffer, ad }); if (outs.length % 5 === 0) { W.busy = 'Đang tạo ' + outs.length + '/' + C.xuat.length + '…'; W.v++; paint(); await breathe(); }
      const src = g.files.map((f) => f.fileName).join(' + ');
      its.push([X.rid(), { c: c.id, ad, ten, vt: c.ten_viet_tat, ky: K.periodToKy(g.period), file: out.fileName, src: src.length > 400 ? src.slice(0, 400) + '…' : src, hash: g.hash, n: g.rows.length, total: out.total, pay: out.payable, raw: g.ck.rule ? g.ck.rule.raw : '', fi: g.files.map((f) => idx.get(f.uid)), ng: [...new Set(g.sources)], nv: 1, m: null }]);
      if (g.kind.type === 'replace') g.kind.old.forEach((o) => { oldIds[o.id] = null; });
    }
    let fillMsg = ''; if (fill.size) { const nf1 = [...fill.values()].filter((c) => { const o = by.get(c.id); return o.mst !== c.mst || o.dia_chi !== c.dia_chi; }).length; try { await putKh([...fill.values()]); if (nf1) fillMsg = ' Đã bổ sung MST / địa chỉ còn thiếu cho ' + nf1 + ' khách vào master data (lấy từ file CMS).'; } catch (err) { fillMsg = ' Chưa bổ sung được MST / địa chỉ vào master data.'; } }
    let blob = 'demo' + X.rid(); if (!D) blob = (await caps().assets.upload(new Blob([JSON.stringify({ v: 2, kh, files: files.map((f) => ({ source: f.source, rows: f.rows.map(enc) })) })], { type: 'application/json' }))).id; st().blobs[blob] = { kh, files };
    const run = X.rid(), info = { at: X.nowISO(), by: (X.S.me && X.S.me.id) || null, blob };
    for (let i = 0; i < its.length; i += IT_DOC) { const d = Object.assign({ _: info }, Object.fromEntries(its.slice(i, i + IT_DOC))), key = run + '-' + i / IT_DOC; if (!D) await X.save('mlxls/' + key, d); st().ls = Object.assign({}, st().ls, { [key]: d }); saved += Object.keys(d).length - 1; }
    if (Object.keys(oldIds).length) await patchRecs(oldIds); touch();
    const kys = [...new Set(its.map((i) => i[1].ky))]; const gone = new Set(C.xuat.flatMap((g) => g.files.map((f) => f.uid))); W.items = W.items.filter((i) => !gone.has(i.uid) && !C.boQua(i)); W.lam = false; W.v++;
    if (!D) X.logEv('mlx', 'xuất bảng kê MLX', its.length + ' bảng kê ' + kys.map(K.kyShort).join(', '), run);
    W.mail.msg = null; W.mail.grp = ''; const kt = kys.map(K.kyLabel).join(', ');
    const dir = thuMuc(outs), nBk = outs.length; outs.forEach((o) => { o.dir = dir(o); }); if (W.chuaThe.length) { outs.push(await fileChuaThe()); fillMsg += ' Kèm 1 file riêng cho ' + N(nChuaThe()) + ' giao dịch thẻ chưa có trong danh mục.'; }
    try { const ok = await saveMany(outs, 'Bang_ke_MLX_' + (kys.length === 1 ? K.kyShort(kys[0]) : X.nowISO().slice(0, 10)) + '.zip'); if (ok) W.chuaThe = []; W.msg = ok ? ['ok', 'Đã tải ' + nBk + ' bảng kê và lưu vào Lịch sử bảng kê (' + kt + ').' + fillMsg] : ['err', 'Đã lưu ' + nBk + ' bảng kê vào Lịch sử (' + kt + ') nhưng bạn chưa nhận file. Vào Lịch sử bảng kê để tải lại.' + fillMsg]; } catch (err) { W.msg = ['err', 'Đã lưu ' + nBk + ' bảng kê vào Lịch sử (' + kt + ') nhưng chưa tải được file: ' + err.message + '. Vào Lịch sử bảng kê để tải lại.' + fillMsg]; }
  } catch (err) { console.error(err); W.msg = ['err', 'Lỗi khi tạo file: ' + ((err && err.message) || err) + (saved ? '. Đã lưu ' + saved + ' bảng kê vào lịch sử.' : '')]; }
  finally { W.busy = ''; W.v++; paint(); const m = document.getElementById('m-mailcard'); if (m && W.msg && saved) m.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); }
}

/* ---------- gửi bảng kê ----------
   Người nhận, CC và mẫu thư cấu hình trên admin theo từng công ty; trang chỉ gọi API với mã bảng kê và file (web: /api/mlx-send).
   Khách chưa có trên admin (r.ad trống) không gửi qua API được: tải file để gửi riêng. */
const digits = (v) => String(v || '').replace(/\D/g, '');
const badMail = (v) => X.mailList(v).filter((x) => !X.EMAIL_RE.test(x));
const guiDuoc = (r) => !!r.ad;
async function hoiApi() { // đã gắn API gửi email chưa
  let ok = false; if (web()) try { const q = await (await window.claude.use('mcp')).callTool('xperise-bangke', 'status', {}); ok = !!(q && q.payload && q.payload.configured); } catch (err) { ok = false; }
  if (W.api !== ok) { W.api = ok; paint(); } return ok;
}
/* chờ gửi: mọi bảng kê chưa gửi trong lịch sử, kể cả kỳ trước; gửi hoặc đánh dấu xong thì rời danh sách, chỉ còn ở Lịch sử */
const choGui = () => recs().filter((r) => !r.m).sort((a, b) => (a.ky < b.ky ? 1 : a.ky > b.ky ? -1 : a.ten.localeCompare(b.ten, 'vi')));
const goiApi = () => { if (!D && W.api === undefined && !W.hoi) { W.hoi = 1; hoiApi(); } };
/* người nhận đã lưu trên hệ thống cho từng công ty (web: /api/mlx-send recipients); công ty chưa có email chính thì không gửi */
async function nguoiNhan(L) {
  if (D) return {}; const mcp = await window.claude.use('mcp'); const out = {};
  const tra = async (r) => { try { const q = await mcp.callTool('xperise-bangke', 'recipients', { doc: r.doc, id: r.id }); out[r.id] = (q && q.payload) || {}; } catch (err) { out[r.id] = { err: (err && err.message) || 'lỗi' }; } };
  const q = L.slice(); await Promise.all(Array.from({ length: 6 }, async () => { while (q.length) await tra(q.shift()); })); // tra đủ mọi công ty, mỗi lúc 6 công ty
  return out;
}
async function askSend(ids) {
  const M = W.mail; if (M.busy || M.tra) return; if (!(D || W.api)) return X.toast('Chưa gắn API gửi email nên chưa gửi được'); let L = ids.map(recOf).filter((r) => r && guiDuoc(r)); if (!L.length) return;
  if (!D) X.toast('Đang lấy người nhận…'); M.tra = 1;
  /* máy chủ tìm người nhận theo ID công ty đã lưu trong bảng kê: lưu ID vừa khớp trước khi tra */
  const luu = L.filter((r) => ((st().ls[r.doc] || {})[r.id] || {}).ad !== r.ad); if (luu.length) try { await patchRecs(Object.fromEntries(luu.map(({ doc, at, by, blob, id, ...keep }) => [id, keep]))); } catch (err) { M.tra = 0; return X.toast('Chưa lưu được công ty vừa khớp trên admin, thử lại'); }
  const R = await nguoiNhan(L).catch(() => ({})); M.tra = 0;
  const thieu = D ? [] : L.filter((r) => !(R[r.id] && R[r.id].to)); if (!D) L = L.filter((r) => R[r.id] && R[r.id].to);
  const ds = D ? '' : '<div class="small" style="max-height:220px;overflow:auto;margin:8px 0">' + L.map((r) => { const x = R[r.id]; return '<div><b>' + e(r.ten) + '</b>: ' + e(x.to) + (x.cc && x.cc.length ? ' · CC ' + e(x.cc.join(', ')) : '') + (x.bcc && x.bcc.length ? ' · BCC ' + e(x.bcc.join(', ')) : '') + '</div>'; }).join('') + '</div>';
  const warn = thieu.length ? '<div class="alert warn small">' + N(thieu.length) + ' công ty chưa có email chính trên hệ thống nên sẽ không gửi: ' + e(thieu.map((r) => r.ten + (R[r.id] && R[r.id].err ? ' (' + R[r.id].err + ')' : '')).join('; ')) + '. Cập nhật email của doanh nghiệp rồi gửi lại.</div>' : '';
  if (!L.length) return X.modal('<h2>Chưa gửi được</h2>' + warn + '<div class="row"><button class="btn pri sp" data-m="close">Đóng</button></div>', () => {});
  const again = L.filter((r) => r.m).length;
  X.modal('<h2>' + (L.length === 1 ? 'Gửi bảng kê cho ' + e(L[0].ten) + '?' : 'Gửi bảng kê cho ' + N(L.length) + ' công ty?') + '</h2>' + (D ? '<div class="alert info small">Đang thử với dữ liệu mẫu: không gửi email thật.</div>' : '<span class="small muted">Email đi tới người nhận đã lưu trên hệ thống của từng công ty, kèm nút mở trang tải bảng kê (link dùng được 7 ngày). Gửi rồi không thu hồi được.</span>') + ds + warn + (again ? '<div class="alert warn small">' + (L.length === 1 ? 'Bảng kê này đã gửi lúc ' + X.tshow(L[0].m.at) + ', sẽ gửi lại.' : again + ' bảng kê đã gửi trước đó, sẽ gửi lại.') + '</div>' : '')
    + '<div class="row"><button class="btn" data-m="close">Huỷ</button><button class="btn pri sp" data-m="ok">Xác nhận gửi</button></div>', (a, m, close) => { if (a === 'ok') { close(); sendAll(L.map((r) => r.id)); } });
}
async function sendAll(ids) {
  const M = W.mail; if (M.busy) return; let mcp = null; const lai = W.tab === 'lichsu'; W.stop = 0; M.msg = null; ids.forEach((id) => { delete M.err[id]; });
  M.busy = 'Đang gửi…'; paint(); let ok = 0, fail = 0, stopped = '';
  try {
    if (!D) mcp = await window.claude.use('mcp');
    for (let i = 0; i < ids.length; i++) {
      if (W.stop) { stopped = 'Đã dừng theo yêu cầu.'; break; } const id = ids[i], r = recOf(id); if (!r) continue; M.busy = 'Đang gửi ' + (i + 1) + '/' + ids.length; M.dang = id; paint(); let res = {};
      try {
        if (D) await new Promise((q) => setTimeout(q, 250)); else { const o = await buildRec(r); const q = await mcp.callTool('xperise-bangke', 'send', { doc: r.doc, id, file: await X.b64buf(new Blob([o.buffer])), resend: !!r.m }); if (q && q.isError) throw new Error('API gửi email báo lỗi'); res = (q && q.payload) || {}; }
      } catch (err) {
        const c = String((err && err.code) || ''); fail++; M.err[id] = (err && err.message) || 'lỗi'; M.sel.delete(id); if (c === 'not_configured') { W.api = false; break; } if (/unauthenticated|forbidden/.test(c)) { stopped = M.err[id]; break; } continue;
      }
      ok++; M.sel.delete(id); const { doc, at, by, blob, id: _i, ...keep } = recOf(id) || r;
      try { await patchRecs({ [id]: Object.assign(keep, { m: { at: X.nowISO(), by: (X.S.me && X.S.me.id) || null, id: String(res.id || '') } }) }); if (!D) X.logEv('mlx', 'gửi bảng kê MLX', r.ten + ' ' + K.kyShort(r.ky), id); }
      catch (err) { stopped = 'Bảng kê của ' + r.ten + ' đã gửi nhưng chưa ghi được vào lịch sử. Đừng gửi lại công ty này; tải lại trang rồi gửi tiếp các công ty còn lại.'; break; }
    }
  } catch (err) { stopped = (err && err.message) || 'Chưa gửi được.'; }
  finally { M.busy = ''; M.dang = ''; const msg = [fail || stopped ? 'err' : 'ok', (ok ? 'Đã gửi ' + ok + ' bảng kê' + (D ? ' (chạy thử, không gửi thật)' : '') + '. ' : '') + (fail ? fail + ' bảng kê chưa gửi được, ' + (lai ? Object.values(M.err).slice(-1)[0] + '. ' : 'xem lý do ở cột Trạng thái. ') : '') + stopped]; if (lai) W.hist.msg = msg; else M.msg = msg; paint(); }
}
/* khách chưa có trên admin: CS tự gửi ngoài hệ thống rồi đánh dấu; bỏ đánh dấu ở Lịch sử */
async function danhDau(ids, xong) {
  const L = ids.map(recOf).filter((r) => r && (xong ? !r.m && !guiDuoc(r) : r.m && r.m.rieng)); if (!L.length || W.mail.busy) return;
  try { await patchRecs(Object.fromEntries(L.map((r) => { const { doc, at, by, blob, id, ...keep } = r; return [r.id, Object.assign(keep, { m: xong ? { at: X.nowISO(), by: (X.S.me && X.S.me.id) || null, id: '', rieng: 1 } : null })]; }))); L.forEach((r) => W.mail.sel.delete(r.id)); if (!D) X.logEv('mlx', xong ? 'đánh dấu đã gửi riêng bảng kê MLX' : 'bỏ đánh dấu đã gửi riêng', L.map((r) => r.ten + ' ' + K.kyShort(r.ky)).slice(0, 10).join('; ')); if (xong) W.mail.msg = ['ok', 'Đã đánh dấu ' + N(L.length) + ' bảng kê là đã gửi riêng. Xem lại ở Lịch sử bảng kê.']; else X.toast('Đã đưa về Chờ gửi'); }
  catch (err) { X.toast('Chưa lưu được'); } paint();
}
/* lọc theo PIC ('-' = chưa có) và nguồn, dùng chung cho Chờ gửi và Lịch sử; bảng kê gộp nhiều nguồn khớp với từng nguồn của nó */
const picR = (r) => (khMap().get(r.c) || {}).pic || '';
const locR = (F) => (r) => (!F.pic || (F.pic === '-' ? !picR(r) : picR(r) === F.pic)) && (!F.ng || (ngOf(r) || []).includes(F.ng));
const oLoc = (x, F, L, dis) => { const dem = (k, v) => N(L.filter(locR(Object.assign({ pic: F.pic, ng: F.ng }, { [k]: v }))).length), o = (v, l, c) => '<option value="' + e(v) + '"' + (v === (c || '') ? ' selected' : '') + '>' + l + '</option>', ps = [...new Set(PICS.concat(L.map(picR).filter(Boolean)))], ns = TT_NG.filter((n) => n === F.ng || L.some((r) => (ngOf(r) || []).includes(n)));
  return '<select class="m-input" data-x="' + x + 'pic" data-f="' + x + 'pic" aria-label="Lọc theo PIC"' + dis + '>' + o('', 'Mọi PIC', F.pic) + ps.map((p) => o(p, 'PIC ' + e(p) + ' (' + dem('pic', p) + ')', F.pic)).join('') + o('-', 'Chưa có PIC (' + dem('pic', '-') + ')', F.pic) + '</select><select class="m-input" data-x="' + x + 'ng" data-f="' + x + 'ng" aria-label="Lọc theo nguồn"' + dis + '>' + o('', 'Mọi nguồn', F.ng) + ns.map((n) => o(n, (n === 'BE' ? 'Be' : n) + ' (' + dem('ng', n) + ')', F.ng)).join('') + '</select>'; };
/* các dòng đang hiện ở Chờ gửi: chọn tất cả và các nút chỉ tác động lên những dòng này */
const guiL = () => choGui().filter((r) => guiDuoc(r) === (W.mail.grp === 'ad')).filter(locR(W.mail)), guiSel = () => guiL().filter((r) => W.mail.sel.has(r.id));
function mailCard() {
  if (W.tab !== 'moi') return ''; goiApi(); const M = W.mail, L0 = choGui(), co = { ad: L0.filter(guiDuoc), rieng: L0.filter((r) => !guiDuoc(r)) }; if (!M.grp || (!co[M.grp].length && !M.busy)) M.grp = co.ad.length ? 'ad' : co.rieng.length ? 'rieng' : 'ad';
  docNg(L0, 1); const tt = L0.filter((r) => theThieu(r)).length, LG = co[M.grp], L = LG.filter(locR(M)), ad = M.grp === 'ad', san = !ad || D || W.api, ch = L.filter((r) => M.sel.has(r.id)), n = ch.length, dis = M.busy ? ' disabled' : '', cn = n ? ' (' + N(n) + ')' : '';
  return '<div class="m-card m-mail" id="m-mailcard"><div class="m-cardHead m-guiHead"><div><div class="m-eyebrow">Bước 3</div><h2 class="m-title">Chờ gửi' + (L0.length ? ' (' + N(L0.length) + ')' : '') + '</h2><div class="m-note">Bảng kê chưa gửi khách, gồm cả kỳ trước còn sót. Gửi xong thì chuyển sang <a href="#mlx-lichsu">Lịch sử bảng kê</a>.</div></div>'
    + (L0.length ? '<div class="m-guiNut">' + (M.busy ? '<button class="m-btn" data-a="mlx-stop">Dừng</button>' : !ad ? '<button class="m-btn" data-a="mlx-taichon"' + (n && !W.busy ? '' : ' disabled') + '>' + (W.busy || 'Tải file') + '</button>' : '') + '<button class="m-btn m-btnPrimary" data-a="' + (ad ? 'mlx-send' : 'mlx-dachon') + '"' + (n && san && !M.busy ? '' : ' disabled') + '>' + (M.busy || (ad ? 'Gửi đã chọn' : 'Đã gửi riêng') + cn) + '</button></div>' : '') + '</div>'
    + (M.msg ? '<div class="m-banner ' + (M.msg[0] === 'ok' ? 'm-bannerOk' : 'm-bannerErr') + '" style="margin-bottom:12px">' + e(M.msg[1]) + '</div>' : '')
    + (!L0.length ? '<div class="m-empty">' + (recs().length ? 'Đã gửi hết, không còn bảng kê nào chờ gửi.' : 'Chưa có bảng kê nào. Xác nhận ở Bước 2 xong thì bảng kê hiện ở đây.') + '</div></div>'
      : (ad && !D && W.api === false ? '<div class="m-tin"><div>Chưa gắn API gửi email nên nút gửi đang khoá. Bảng kê vẫn nằm ở đây, gắn xong thì gửi tiếp.</div></div>' : '')
    + (tt ? '<div class="m-tin"><div>' + N(tt) + ' bảng kê có số thẻ CMS bị mất số cuối (dấu ?).' + (st().the.length ? ' Danh mục thẻ đang có chưa tìm ra, nạp bản mới hơn.' : ' Nạp file nhập của kế toán (có sheet DM_THE) một lần, số thẻ sẽ tự điền đúng.') + '</div><label class="m-btn m-nho">' + (W.theBusy ? 'Đang nạp…' : 'Nạp danh mục thẻ') + '<input type="file" accept=".xlsx" data-x="thef" hidden' + (W.theBusy ? ' disabled' : '') + '></label></div>' : '')
    + (co.ad.length && co.rieng.length ? '<div class="m-periodChips" style="margin-bottom:12px">' + ['ad', 'rieng'].map((g) => '<button class="m-periodChip' + (g === M.grp ? ' m-periodChipActive' : '') + '" data-a="mlx-mgrp" data-v="' + g + '"' + dis + '><span>' + NHOM[g] + '</span><span class="m-periodCount">' + N(co[g].length) + ' khách</span></button>').join('') + '</div>' : '')
    + (!ad ? '<div class="m-note" style="margin-bottom:10px">Khách chưa có trên admin nên hệ thống không gửi tự động được. Tải file, tự gửi cho khách, rồi bấm Đã gửi riêng.' + (D ? '' : '<br>Vừa tạo công ty trên admin? <button class="m-linkBtn" data-a="mlx-adload2"' + (G.adBusy ? ' disabled' : '') + '>' + (G.adBusy ? 'Đang lấy…' : 'Cập nhật từ admin') + '</button> để gửi được ngay tại đây.') + '</div>' : '')
    + '<div class="m-row" style="margin-bottom:12px">' + oLoc('m', M, LG, dis) + (M.pic || M.ng ? '<span class="m-note">' + N(L.length) + ' / ' + N(LG.length) + ' khách</span><button class="m-linkBtn" data-a="mlx-mclr"' + dis + '>Xoá lọc</button>' : '') + '</div>'
    + (!L.length ? '<div class="m-empty">Không có bảng kê nào khớp bộ lọc.</div></div>' : ''    + '<div class="m-tableWrap m-gwrap"><table class="m-table"><thead><tr><th style="width:36px"><input type="checkbox" data-x="mall" aria-label="Chọn tất cả"' + (n === L.length ? ' checked' : '') + dis + '></th><th>Khách hàng · file đính kèm</th><th>Nguồn</th><th>PIC</th><th style="text-align:right">Thanh toán</th><th style="width:220px">Trạng thái</th><th style="width:96px"></th></tr></thead><tbody>'
    + L.map((r) => '<tr><td><input type="checkbox" data-x="msel" data-id="' + r.id + '" data-f="ms' + r.id + '" aria-label="Chọn ' + e(r.ten) + '"' + (M.sel.has(r.id) ? ' checked' : '') + dis + '></td><td style="min-width:200px"><div style="font-weight:600">' + e(r.ten) + '</div><div class="m-note">' + K.kyLabel(r.ky) + ' · ' + e(r.file) + '</div></td>' + ngTd(r) + picTdR(r) + '<td class="m-num">' + N(r.pay) + '</td>'
      + '<td>' + (M.dang === r.id ? '<span class="m-chip m-chipWarn">Đang gửi</span>' : M.err[r.id] ? '<span class="m-chip m-chipErr">Lỗi gửi</span><div class="m-note">' + e(M.err[r.id]) + '</div>' : '<span class="m-chip">Chưa gửi</span>') + '</td>'
      + '<td style="text-align:right;white-space:nowrap">' + (ad ? '<button class="m-btn m-nho" data-a="mlx-send1" data-id="' + r.id + '"' + (san && !M.busy ? '' : ' disabled') + '>Gửi</button>' : '<button class="m-linkBtn" data-a="mlx-h1" data-id="' + r.id + '"' + (W.busy ? ' disabled' : '') + '>Tải file</button><button class="m-btn m-nho m-nhoR" data-a="mlx-da1" data-id="' + r.id + '">Đã gửi riêng</button>') + '</td></tr>').join('')
    + '</tbody></table></div></div>'));
}

/* ---------- vẽ: mỗi vùng chỉ thay khi nội dung đổi; vùng đang gõ chữ thì đợi rời ô ---------- */
const host = () => document.getElementById('mlxr'); let down = false, pend = 0;
let hot = null; // ô chữ đang gõ dở (đã gõ từ lúc bấm vào)
const typing = (el) => !!hot && hot === document.activeElement && el.contains(hot);
function put(r, html) {
  const el = host().querySelector('[data-r="' + r + '"]'); if (!el || el._h === html) return; if (typing(el)) return;
  const a = document.activeElement, f = a && el.contains(a) && a.dataset.f, c = f && a.type === 'text' ? [a.selectionStart, a.selectionEnd] : null; el.innerHTML = html; el._h = html;
  if (f) { const n = el.querySelector('[data-f="' + f + '"]'); if (n) { n.focus({ preventScroll: true }); if (c && n.type === 'text') n.setSelectionRange(c[0], c[1]); } }
}
const later = (ms) => { clearTimeout(pend); pend = setTimeout(() => { if (down) return later(60); paint(); }, ms || 0); };
const TABS = [['moi', 'Chuyển đổi bảng kê'], ['lichsu', 'Lịch sử bảng kê'], ['khach', 'Master data khách hàng']];
const reg = (r, cls, st0) => '<div data-r="' + r + '"' + (cls ? ' class="' + cls + '"' : '') + (st0 ? ' style="' + st0 + '"' : '') + '></div>';
const SKEL = {
  moi: () => '<div class="m-page">' + reg('lan') + reg('kpi', 'm-kpis') + '<div class="m-card">' + reg('up') + '</div><div class="m-card">' + reg('rhead') + reg('rmsg') + reg('rtab') + '</div>' + reg('mail') + '</div>',
  lichsu: () => '<div class="m-page">' + reg('hper', 'm-card') + reg('hkpi', 'm-kpis') + '<div class="m-card" data-hcard>' + reg('hhead') + reg('hmsg') + reg('htab') + '</div></div>',
  khach: () => '<div class="m-page">' + reg('gtop') + '<div class="m-card">' + reg('ghead') + reg('gad') + reg('gchip') + reg('gbar') + reg('gmsg') + '<div class="m-tableWrap m-gwrap">' + reg('gtab') + '</div></div></div>',
  setup: () => '<div class="m-page m-hep">' + reg('su', 'm-card') + reg('sunav') + '</div>', nhan: () => '<div class="m-page m-hep">' + reg('su', 'm-card') + reg('sunav') + '</div>'
};
function paint() {
  const h = host(); if (!h) return; const t = W.tab;
  if (h._t !== t) { h._t = t; h.innerHTML = reg('nav') + SKEL[t](); }
  if (t === 'setup') { put('nav', wiz()); return pSetup(); } if (t === 'nhan') { put('nav', ''); return pNhan(); }
  const nCho = choGui().length; put('nav', (D ? '<div class="m-demo"><span style="flex:1"><b>Đang thử với dữ liệu mẫu.</b> Khách và số tiền là giả, không lưu vào hệ thống, không gửi email thật.</span><button class="m-btn" data-a="mlx-demo-x">Thoát chế độ thử</button></div>' : nhap() ? '<div class="m-demo"><span style="flex:1"><b>Workflow đang thiết lập, chưa kích hoạt.</b> CS chưa thấy workflow này.</span><a class="m-btn m-abtn" href="#mlx-setup-' + (wfReal.step || 1) + '">Tiếp tục thiết lập</a></div>' : '')
    + '<nav class="m-subnav">' + TABS.map(([k, l]) => '<a href="#mlx-' + k + '" class="m-subtab' + (k === t ? ' m-subtabActive' : '') + '"' + (k === t ? ' aria-current="page"' : '') + '>' + l + (k === 'moi' && nCho ? '<span class="m-tabN" title="Bảng kê chờ gửi">' + N(nCho) + ' chờ gửi</span>' : '') + '</a>').join('') + '<span class="m-end">' + (!D ? '<button class="m-iconBtn" data-a="mlx-demo">Dữ liệu mẫu</button>' : '') + (!D && isAdm() ? '<a class="m-iconBtn m-abtn" href="#mlx-setup-4">Người dùng</a><a class="m-iconBtn m-abtn" href="#mlx-setup-' + (nhap() ? wfReal.step || 1 : 5) + '">Thiết lập</a>' : '') + '<a class="m-iconBtn" style="display:inline-flex;align-items:center;text-decoration:none" href="#workflows">Tất cả workflow</a></span></nav>');
  ({ moi: pConv, lichsu: pHist, khach: pGrid })[t](); put('mail', mailCard());
}
const kpi = (l, n, s) => '<div class="m-kpi m-card" style="padding:14px 16px"><div class="m-kpiLabel">' + l + '</div><div class="m-kpiNum">' + n + '</div>' + s + '</div>'; const sub = (h, st1) => '<div class="m-kpiSub"' + (st1 ? ' style="' + st1 + '"' : '') + '>' + h + '</div>';
const banner = (m, extra) => (m ? '<div class="m-banner ' + (m[0] === 'ok' ? 'm-bannerOk' : 'm-bannerErr') + '" style="margin-bottom:12px' + (extra || '') + '">' + e(m[1]) + '</div>' : '');
const nhan = (c) => { const ma = c.ma_hop_dong.trim() || c.ma_khach_hang.trim() || c.ten_viet_tat.trim(); return ma ? ma + ' — ' + c.ten_cong_ty : c.ten_cong_ty; };

function pConv() {
  put('lan', lanDau());
  const C = calc(), by = khMap(), dup = dupRep(); const nS = (s) => C.active.filter((i) => i.parsed && i.parsed.source === s).length, bo = W.items.length - C.active.length, dis = W.busy ? ' disabled' : '';
  put('kpi', kpi('File đã tải lên', C.active.length, sub(nS('XPAY') + ' XPAY · ' + nS('CMS') + ' CMS · ' + nS('BE') + ' Be' + (nS('MCC') ? ' · ' + nS('MCC') + ' MCC' : '') + (bo ? ' · bỏ qua ' + bo : ''))) + kpi('Bảng kê sẽ xuất', C.xuat.length, sub('đã khớp ' + C.matched.length + '/' + C.ready.length + ' file · master data ' + N(khs().filter((c) => !tamBo(c)).length) + ' khách')) + kpi('Tổng giao dịch', N(C.rows), sub('gộp cả XPAY, CMS, Be và MCC' + (C.zero ? ' · đã bỏ ' + C.zero + ' dòng 0đ' : '')))
    + kpi('Tổng số tiền', N(C.total), sub('trước chiết khấu, đã gồm VAT · chỉ tính bảng kê sẽ xuất') + (C.disc > 0 ? sub('Chiết khấu (tính trên tổng các nguồn): <b>' + N(C.disc) + '</b>' + (C.ckChua ? ' · ' + C.ckChua + ' khách chưa có loại CK, tính 0%' : ''), 'margin-top:4px') : '') + (C.fileT > C.total ? sub('Tổng file đã tải: <b>' + N(C.fileT) + '</b>' + (C.chuaT > 0 ? '<br><span style="color:var(--critical)">Chưa khớp khách: <b>' + N(C.chuaT) + '</b> (' + C.chua.length + ' dòng) — chọn khách để tính vào</span>' : '') + (C.duyet.length ? '<br><span style="color:#b45309">Tạm bỏ ra: <b>' + N(C.duyet.reduce((n, g) => n + g.total, 0)) + '</b> (' + C.duyet.length + ' khách)</span>' : '') + (C.daXlT > 0 ? '<br>Đã xử lý trước / trùng: ' + N(C.daXlT) + ' (' + C.daXl.length + ' dòng, bỏ qua)' : ''), 'margin-top:4px;line-height:1.5') : '')));
  put('up', '<div class="m-cardHead"><div><div class="m-eyebrow">Bước 1</div><h2 class="m-title">Tải lên file XPAY, CMS, Be và MCC</h2></div><div class="m-row"><label class="m-label" for="m-per">Kỳ mặc định</label><input type="month" id="m-per" class="m-input" data-x="per" data-f="per" value="' + K.periodToInput(defPer()) + '"><span class="m-note">Dùng khi file không cho biết kỳ</span></div></div>'
    + '<label class="m-drop" data-mdrop="raw" style="display:block"><div class="m-dropTitle">Kéo thả file raw XPAY, file master (nhiều công ty), bảng kê CMS, bảng kê Be và file nhập MCC vào đây hoặc bấm để chọn</div><div class="m-note" style="margin-top:4px">Hệ thống tự nhận loại file, khớp khách theo tên công ty / mã hợp đồng / MST, rồi gộp giao dịch của cùng một khách trong cùng một kỳ vào <b>một bảng kê</b>. Dòng 0đ và file đã xử lý trước đó được bỏ qua.<br><b>File master</b> (raw XPAY có cột <b>Công ty</b>): tự tách thành từng công ty, mỗi công ty một bảng kê đã format; kỳ tính theo ngày đi thực tế (26 → 25). Chỉ bỏ giao dịch có đơn vị phát sinh là Cygnus.<br><b>File nhập MCC</b> (sheet NHAP của kế toán): tách theo mã khách hàng và tên công ty, ngày hiệu lực lấy bằng ngày giao dịch. Thẻ chưa có trong danh mục gom vào một file riêng.</div><input type="file" accept=".xlsx" multiple class="sr" data-x="raw"></label>'
    + (!khs().length ? '<div class="m-banner m-bannerErr" style="margin-top:12px">Master data đang trống nên chưa khớp được khách. Vào <a href="#mlx-khach">Master data khách hàng</a>, bấm Upload file và chọn file tải từ nút “Tải template” bên tab MLX cũ.</div>' : '') + (!hasAd() ? '<div class="m-banner m-bannerErr" style="margin-top:12px">Chưa có danh sách công ty trên admin nên tên file đang theo master data và chưa tách được nhóm gửi riêng. <button class="m-iconBtn m-ul" data-a="mlx-adload"' + (G.adBusy ? ' disabled' : '') + '>' + (G.adBusy ? 'Đang lấy…' : 'Lấy từ admin') + '</button></div>' : '') + (G.adMsg && G.adMsg[0] === 'err' ? banner(G.adMsg, ';margin-top:12px') : ''));
  put('rhead', '<div class="m-cardHead"><div><div class="m-eyebrow">Bước 2</div><h2 class="m-title">Kiểm tra &amp; xác nhận</h2><div class="m-note">Bảng kê tải về được lưu tự động vào <a href="#mlx-lichsu">Lịch sử bảng kê</a></div></div><div class="m-row">' + (C.blocking ? '<span class="m-chip m-chipErr">' + C.blocking + ' file cần xử lý</span>' : '') + (C.nDup ? '<span class="m-chip m-chipWarn">' + C.nDup + ' khách bị trùng trong master data — đã gộp 1 bảng kê/khách</span>' : '') + (C.duyet.length ? '<span class="m-chip m-chipWarn">' + C.duyet.length + ' khách tạm bỏ ra, chưa xuất</span>' : '') + (C.rieng ? '<span class="m-chip">' + C.rieng + ' khách gửi riêng</span>' : '') + (C.ckLa.length ? '<span class="m-chip m-chipWarn">' + C.ckLa.length + ' khách thuộc rule khác — cần define</span>' : '')
    + '<button class="m-btn" data-a="mlx-clear"' + ((W.items.length || W.chuaThe.length) && !W.busy ? '' : ' disabled') + '>Xoá tất cả</button><button class="m-btn m-btnPrimary" data-a="mlx-confirm"' + (C.can ? '' : ' disabled') + '>' + (W.busy || 'Xác nhận &amp; tải bảng kê' + (C.xuat.length ? ' (' + C.xuat.length + ')' : '')) + '</button></div></div>');
  put('rmsg', banner(W.msg) + (C.cu.length ? '<div class="m-tin"><div>' + (W.lam ? 'Đang làm lại cả <b>' + N(C.cu.length) + ' khách</b> đã có bảng kê từ đúng file này. Xác nhận xong thì bản mới thay bản cũ.' : '<b>' + N(C.cu.length) + ' khách</b> đã có bảng kê từ đúng file này nên đang bỏ qua, xem ở <a href="#mlx-lichsu">Lịch sử bảng kê</a>.')
    + (C.cuGui ? ' <span style="color:var(--critical)">' + N(C.cuGui) + ' khách trong số này đã gửi rồi, làm lại thì quay về Chờ gửi.</span>' : '') + '</div><button class="m-btn m-nho" data-a="mlx-lam"' + dis + '>' + (W.lam ? 'Bỏ qua như cũ' : 'Làm lại tất cả') + '</button></div>' : '') + (W.chuaThe.length ? '<div class="m-tin m-chua"><div><b>' + N(nChuaThe()) + ' giao dịch thẻ chưa có trong danh mục · ' + N(W.chuaThe.reduce((n, x) => n + x.total, 0)) + '</b><div class="m-note">Không gộp vào bảng kê công ty nào. Bấm Xác nhận thì file này tải kèm.</div>' + W.chuaThe.map((x) => canhBao(x)).join('') + '</div><button class="m-btn" data-a="mlx-chuathe"' + dis + '>Tải file riêng</button></div>' : ''));
  const nhomTd = (g) => (!g || !g.adk ? '' : g.goiy ? '<div class="m-note" style="color:var(--critical)">Trên admin có phải “' + e(g.goiy.ten) + '”? <button class="m-linkBtn" data-a="mlx-adyes" data-id="' + g.customerId + '" data-v="' + g.goiy.id + '">Đúng</button><button class="m-linkBtn" data-a="mlx-adyes" data-id="' + g.customerId + '" data-v="-">Không phải</button></div>' : g.a ? '<div class="m-note">Có trên admin</div>' + (g.lechAd ? '<div class="m-note" style="color:var(--critical)">Tên trong file là “' + e(g.lechAd.ten) + '” trên admin, khác khách đang chọn. Kiểm tra lại khách.</div>' : '') : '<div class="m-note" style="color:#b45309">Gửi riêng · chưa có trên admin' + (g.sys ? '. File XPAY / Be lấy tên từ admin nên khách này phải có, kiểm tra lại ở Master data' : '') + '</div>');
  const row = ({ it, i }) => {
    const c = by.get(it.customerId), per = it.period || defPer(), g = C.gr(it.uid), kd = (g || {}).kind, tl = C.trung.get(it.uid), p = it.parsed, unk = C.la(g), z = C.ck0(g), gc = g ? by.get(g.customerId) : c, d = g && dup.get(g.customerId);
    const chip = it.status === 'reading' ? '<span class="m-chip">Đang đọc…</span>' : it.status === 'error' ? '<span class="m-chip m-chipErr" style="white-space:normal">Lỗi: ' + e(it.error) + '</span>' : !c ? '<span class="m-chip m-chipErr">Cần xử lý · ' + (it.chon ? 'chọn mã hợp đồng' : 'chưa khớp khách') + '</span>' : g && g.goiy && !C.boQua(it) ? '<span class="m-chip m-chipWarn">Tạm bỏ ra · chưa xuất</span><div class="m-note">Chốt tên ở cột bên cạnh thì xuất được</div>' : tl ? '<span class="m-chip">Trùng – bỏ qua</span><div class="m-note">' + e(tl) + '</div>' : kd.type === 'duplicate' ? '<span class="m-chip">Đã xử lý – bỏ qua</span><div class="m-note">' + e(kd.reason) + '</div>' : unk ? '<span class="m-chip m-chipErr">Cần xử lý · rule chiết khấu khác</span>'
      : '<span class="m-chip ' + (z ? 'm-ck0" title="Khách chưa có loại chiết khấu — xuất với chiết khấu 0%' : 'm-chipOk') + '">Mới' + (kd.type === 'replace' ? ' · thay bản cũ' : '') + (z ? ' · Chiết khấu 0%' : '') + '</span>';
    return '<tr class="' + (C.boQua(it) ? 'm-rowDim' : '') + '"><td class="m-muted">' + (i + 1) + '</td><td><div class="m-fileName" title="' + e(it.fileName) + '">' + e(it.fileName) + '</div>' + (p ? '<div class="m-note">Đọc được: ' + e(p.companyFromFile) + (p.codeFromFile ? ' · mã ' + e(p.codeFromFile) : '') + (p.mstFromFile ? ' · MST ' + e(p.mstFromFile) : '') + '</div>' + canhBao(p) : '') + '</td>'
      + '<td>' + (p ? chipNg(p.source) : '') + '</td>'
      + '<td style="min-width:240px"><button type="button" class="m-picker' + (c ? '' : ' m-pickerTrong') + '" data-a="mlx-pick" data-id="' + it.uid + '" data-f="pk' + it.uid + '"' + (it.status !== 'ready' || W.busy ? ' disabled' : '') + ' title="' + e(c ? c.ten_cong_ty : 'Chọn khách hàng') + '"><span class="m-pickerText">' + (c ? e(nhan(c)) : '— Chọn khách hàng —') + '</span><span class="m-pickerIcon" aria-hidden="true">▾</span></button>' + (it.status === 'ready' && it.chon && !W.busy ? '<div class="m-note"' + (c ? '' : ' style="color:var(--critical)"') + '>' + (c ? 'Mã hợp đồng khác: ' : e((by.get(it.chon[0]) || {}).ten_cong_ty || '') + ' có ' + it.chon.length + ' mã hợp đồng, chọn mã cho file này: ') + it.chon.filter((i) => by.has(i) && i !== it.customerId).map((i) => '<button class="m-linkBtn" data-a="mlx-ma" data-id="' + it.uid + '" data-v="' + i + '">' + e(by.get(i).ma_hop_dong) + '</button>').join(' ') + '</div>' : '') + (it.status === 'ready' && !c && !W.busy && by.has(it.goiy) ? '<div class="m-note">Gần giống: ' + e(by.get(it.goiy).ten_cong_ty) + ' <button class="m-linkBtn" data-a="mlx-goiy" data-id="' + it.uid + '">Đúng khách này</button></div>' : '') + (it.status === 'ready' && !c && !it.chon && !W.busy ? '<button type="button" class="m-linkBtn" style="margin-top:4px;font-size:12px" data-a="mlx-new" data-id="' + it.uid + '">+ Tạo khách mới</button>' : '') + (c && p && !it.chon && !it.theoMa && aliasHit(p) === c.id ? '<div class="m-note" style="font-size:11px">khớp theo tên đã ghi nhớ</div>' : '') + '</td>'
      + '<td><input type="month" class="m-input" data-x="iper" data-id="' + it.uid + '" data-f="ip' + it.uid + '" aria-label="Kỳ" value="' + K.periodToInput(per) + '"' + dis + '>' + (!it.period && it.status === 'ready' ? '<div class="m-note">theo kỳ mặc định</div>' : '') + '</td><td class="m-num">' + (p ? N(p.rows.length) + (p.zeroRows ? '<div class="m-note">bỏ ' + p.zeroRows + ' dòng 0đ</div>' : '') : '—') + '</td><td class="m-num">' + (p ? N(p.total) : '—') + '</td>'
      + '<td class="m-muted">' + (gc ? e(K.outputNames(g ? g.ten : gc, per).fileName) + nhomTd(g) : '—') + (d ? '<div class="m-note" style="color:var(--critical)">Khách bị trùng ' + d.ids.length + ' dòng trong master data (' + e(d.label) + ') — đã gộp 1 bảng kê theo dòng “' + e(gc.ten_cong_ty) + '”. Vào Master data để chỉ giữ 1 dòng.</div>' : '') + (g ? '<div class="m-note"' + (unk ? ' style="color:var(--critical)"' : !g.ck.rule ? ' style="color:#b45309"' : '') + '>' + (unk ? 'Rule khác: "' + e(g.ck.rule.label) + '" — cần define, báo Vân để cập nhật hệ thống' : 'CK: <b>' + e(g.disc.rule.label) + '</b> · ' + N(g.disc.discount) + ' trên tổng ' + N(g.disc.total) + (!g.ck.rule ? ' · ' + e(g.ck.note || 'chưa có trong bảng phân loại') : '')) + '</div>' : '') + (g && g.files.length > 1 ? '<div class="m-note">gộp ' + g.files.length + ' file · ' + N(g.rows.length) + ' dòng · ' + N(g.total) + '</div>' : '') + '</td>'
      + '<td>' + chip + '</td><td><button class="m-iconBtn" title="Bỏ file" aria-label="Bỏ file" data-a="mlx-rm" data-id="' + it.uid + '"' + dis + '>✕</button></td></tr>';
  };
  put('rtab', W.items.length ? '<div class="m-tableWrap"><table class="m-table"><thead><tr><th>#</th><th>File tải lên</th><th>Nguồn</th><th>Khách hàng (master data)</th><th>Kỳ</th><th style="text-align:right">Số dòng</th><th style="text-align:right">Tổng tiền</th><th style="min-width:230px">Bảng kê xuất ra</th><th>Trạng thái</th><th></th></tr></thead><tbody>' + W.items.map((it, i) => ({ it, i, r: C.rank(it) })).sort((a, b) => a.r - b.r || a.i - b.i).map(row).join('') + '</tbody></table></div>' : '<div class="m-empty">Chưa có file nào.</div>');
}

/* ---------- lịch sử ---------- */
const hList = () => { const H = W.hist, Q = K.companyKey(H.q); return recs().filter((r) => r.ky === H.ky).sort((a, b) => (b.at > a.at ? 1 : b.at < a.at ? -1 : a.ten.localeCompare(b.ten, 'vi'))).filter((r) => !Q || [r.ten, r.vt, r.file, r.src].some((v) => K.companyKey(v).includes(Q))).filter((r) => !H.nhom || nhomOf(r) === H.nhom).filter((r) => !H.gui || !!r.m === (H.gui === 'da')).filter(locR(H)); };
function pHist() {
  const H = W.hist, by = {}; recs().forEach((r) => { const o = by[r.ky] = by[r.ky] || { n: 0, kh: new Set(), rows: 0, t: 0, p: 0, at: '' }; o.n++; o.kh.add(r.c); o.rows += r.n; o.t += r.total; o.p += r.pay; if (r.at > o.at) o.at = r.at; });
  const kys = Object.keys(by).sort().reverse(); if (!by[H.ky]) H.ky = kys[0] || ''; const cur = by[H.ky]; [...H.sel].forEach((id) => { const r = recOf(id); if (!r || r.ky !== H.ky) H.sel.delete(id); });
  put('hper', '<div class="m-cardHead"><div><div class="m-eyebrow">Lịch sử bảng kê</div><h2 class="m-title">Chọn kỳ</h2></div><span class="m-note">' + kys.length + ' kỳ đã lưu</span></div>' + (kys.length ? '<div class="m-periodChips">' + kys.map((k) => '<button class="m-periodChip' + (k === H.ky ? ' m-periodChipActive' : '') + '" data-a="mlx-ky" data-v="' + k + '"><span>' + K.kyLabel(k) + '</span><span class="m-periodCount">' + by[k].n + ' file</span></button>').join('') + '</div>' : '<div class="m-empty">Chưa có bảng kê nào. File sẽ xuất hiện ở đây sau khi bạn bấm “Xác nhận &amp; tải”.</div>'));
  const card = host().querySelector('[data-hcard]'); if (card) card.style.display = cur ? '' : 'none'; if (!cur) return put('hkpi', '');
  const daG = recs().filter((r) => r.ky === H.ky && r.m).length; goiApi(); put('hkpi', kpi('Đã gửi khách', N(daG) + '/' + N(cur.n), sub(cur.n > daG ? '<a href="#mlx-moi" data-a="mlx-toicho">' + N(cur.n - daG) + ' bảng kê chờ gửi</a>' : 'đã gửi hết')) + kpi('Số khách hàng', N(cur.kh.size), sub('có bảng kê trong kỳ')) + kpi('Tổng giao dịch', N(cur.rows), sub('trên ' + cur.n + ' file')) + kpi('Tổng số tiền', N(cur.t), sub('Thanh toán sau CK: ' + N(cur.p))));
  const ns = H.sel.size, b = W.busy ? ' disabled' : '', bs = ns && !W.busy ? '' : ' disabled', cn = ns ? ' (' + ns + ')' : '';
  put('hhead', '<div class="m-cardHead"><div><div class="m-eyebrow">' + K.kyLabel(H.ky) + '</div><h2 class="m-title">File bảng kê</h2><div class="m-note">Cập nhật gần nhất: ' + X.tshow(cur.at) + '</div></div><div class="m-row"><input class="m-input" type="text" data-x="hq" data-f="hq" placeholder="Tìm khách, tên file…" aria-label="Tìm khách, tên file" value="' + e(H.q) + '"><select class="m-input" data-x="hnh" data-f="hnh" aria-label="Lọc theo nhóm">' + [['', 'Nhóm: tất cả'], ['ad', NHOM.ad], ['rieng', NHOM.rieng]].map(([v, l]) => '<option value="' + v + '"' + (v === H.nhom ? ' selected' : '') + '>' + l + '</option>').join('') + '</select><select class="m-input" data-x="hgui" data-f="hgui" aria-label="Lọc theo trạng thái gửi">' + [['', 'Đã gửi và chưa gửi'], ['da', 'Đã gửi'], ['chua', 'Chưa gửi']].map(([v, l]) => '<option value="' + v + '"' + (v === H.gui ? ' selected' : '') + '>' + l + '</option>').join('') + '</select>' + oLoc('h', H, recs().filter((r) => r.ky === H.ky), '') + '<button class="m-btn" data-a="mlx-hall"' + b + '>' + (W.busy || 'Tải cả kỳ') + '</button><button class="m-btn" data-a="mlx-hsel"' + bs + '>Tải đã chọn' + cn + '</button><button class="m-btn m-btnDanger" data-a="mlx-hdel"' + bs + '>Xoá đã chọn' + cn + '</button></div></div>');
  put('hmsg', banner(H.msg)); const L = hList(); docNg(recs().filter((r) => r.ky === H.ky));
  put('htab', L.length ? '<div class="m-tableWrap"><table class="m-table"><thead><tr><th style="width:36px"><input type="checkbox" data-x="hsa" aria-label="Chọn tất cả"' + (L.every((r) => H.sel.has(r.id)) ? ' checked' : '') + '></th><th>Khách hàng</th><th>Nguồn</th><th>PIC</th><th>File bảng kê</th><th style="text-align:right">Số dòng</th><th style="text-align:right">Tổng tiền</th><th style="text-align:right">Thanh toán</th><th>Gửi khách</th><th>File raw</th><th>Tạo lúc</th><th>Người tạo</th><th></th></tr></thead><tbody>'
    + L.map((r) => '<tr><td><input type="checkbox" data-x="hs" data-id="' + r.id + '" data-f="hs' + r.id + '" aria-label="Chọn ' + e(r.ten) + '"' + (H.sel.has(r.id) ? ' checked' : '') + '></td><td style="min-width:240px"><div style="font-weight:600">' + e(r.vt || '—') + '</div><div class="m-note">' + e(r.ten) + '</div>' + (nhomOf(r) === 'rieng' ? '<span class="m-chip">Gửi riêng</span>' : '') + '</td>' + ngTd(r) + picTdR(r) + '<td class="m-fileName" title="' + e(r.file) + '">' + e(r.file) + '</td><td class="m-num">' + N(r.n) + '</td><td class="m-num">' + N(r.total) + '</td><td class="m-num">' + N(r.pay) + '</td><td>' + (W.mail.dang === r.id ? '<span class="m-chip m-chipWarn">Đang gửi</span>' : r.m ? '<span class="m-chip m-chipOk">' + (r.m.rieng ? 'Đã gửi riêng' : 'Đã gửi') + '</span><div class="m-note" style="white-space:nowrap">' + X.tshow(r.m.at) + (r.m.by ? '<br>' + e(X.pname(r.m.by)) : '') + '</div>' : '<span class="m-chip">Chưa gửi</span><div><a class="m-note" href="#mlx-moi" data-a="mlx-toicho" style="white-space:nowrap">Tới Chờ gửi</a></div>') + '</td><td class="m-muted m-fileName" title="' + e(r.src) + '">' + e(r.src) + '</td><td class="m-muted" style="white-space:nowrap">' + X.tshow(r.at) + '</td><td class="m-muted" style="white-space:nowrap">' + e(X.pname(r.by)) + '</td><td style="white-space:nowrap"><button class="m-linkBtn" data-a="mlx-h1" data-id="' + r.id + '"' + b + '>Tải lại</button>' + (r.m ? r.m.rieng ? '<button class="m-linkBtn" data-a="mlx-hbo" data-id="' + r.id + '">Bỏ đánh dấu</button>' : '<button class="m-linkBtn" data-a="mlx-send1" data-id="' + r.id + '"' + ((D || W.api) && !W.mail.busy ? '' : ' disabled') + '>Gửi lại</button>' : '') + '<button class="m-linkBtn m-linkDanger" data-a="mlx-hd1" data-id="' + r.id + '"' + b + '>Xoá</button></td></tr>').join('') + '</tbody></table></div>' : '<div class="m-empty">Không có file phù hợp.</div>');
}
async function hDown(L, name) { if (W.busy || !L.length) return; const dir = thuMuc(L); W.busy = 'Đang tải…'; W.hist.msg = null; paint(); try { const outs = []; for (const r of L) { const o = await buildRec(r); outs.push({ fileName: r.file, buffer: o.buffer, dir: dir(r) }); if (outs.length % 5 === 0) { W.busy = 'Đang tải ' + outs.length + '/' + L.length + '…'; paint(); await breathe(); } } await saveMany(outs, name); } catch (err) { W.hist.msg = ['err', 'Tải thất bại: ' + err.message]; X.toast('Tải thất bại: ' + err.message); } finally { W.busy = ''; paint(); } }
function hDel(L) { if (W.busy || !L.length) return; X.modal('<h2>Xoá khỏi lịch sử?</h2><span>' + (L.length === 1 ? 'File “' + e(L[0].file) + '”' : N(L.length) + ' file') + ' sẽ bị xoá khỏi lịch sử, không khôi phục được. File raw của các bảng kê này sẽ được nhận lại như file mới.' + (L.some((r) => r.m) ? ' Email đã gửi khách không thu hồi được.' : '') + '</span><div class="row"><button class="btn" data-m="close">Huỷ</button><button class="btn dan sp" data-m="ok">Xoá</button></div>', async (a, m, close) => { if (a !== 'ok') return; close(); try { await patchRecs(Object.fromEntries(L.map((r) => [r.id, null]))); W.hist.sel.clear(); W.hist.msg = ['ok', 'Đã xoá ' + L.length + ' file.']; if (!D) X.logEv('mlx', 'xoá bảng kê MLX khỏi lịch sử', L.map((r) => r.ten + ' ' + K.kyShort(r.ky)).slice(0, 10).join('; ')); } catch (err) { W.hist.msg = ['err', 'Xoá thất bại']; } paint(); }); }

/* ---------- master data: bảng sửa trực tiếp như Excel, tự lưu ---------- */
const pct = (v) => { const t = String(v).replace('%', '').replace(',', '.').trim(); return t === '' ? 0 : /^\d+(\.\d+)?$/.test(t) ? Number(t) : NaN; };
const isBlank = (r) => FK.every((k) => !String(r[k] || '').trim());
const ruleText = (r) => (!r ? '' : r.kind === 'CK4' ? 'CK 4' : r.kind === 'CK5' ? 'CK 5' : r.kind === 'FLAT' ? 'CK đặc biệt ' + String(r.pct || 0).replace('.', ',') + '%' : r.kind === 'SGS' ? 'SGS' : 'Khác: ' + r.raw.replace(/^khác\s*:?\s*/i, ''));
const ckOf = (t) => { const m = /^CK đặc biệt (.*)%$/.exec(t || ''); if (m) return { kind: 'DB', x: m[1] === '?' ? '' : m[1], note: '' }; if (/^khác\s*:/i.test(t || '')) return { kind: 'KHAC', x: '', note: t.replace(/^khác\s*:\s?/i, '') }; const r = K.parseRule(t); return !r ? { kind: '', x: '', note: '' } : r.kind === 'FLAT' ? { kind: 'DB', x: String(r.pct || '').replace('.', ','), note: '' } : r.kind === 'UNKNOWN' ? { kind: 'KHAC', x: '', note: t } : { kind: r.kind, x: '', note: '' }; };
const ckMake = (k, x, n) => ({ CK4: 'CK 4', CK5: 'CK 5', DB: 'CK đặc biệt ' + (String(x).trim() || '?') + '%', SGS: 'SGS', KHAC: 'Khác: ' + n }[k] || '');
const ckCell = (v) => (/^\d+([.,]\d+)?\s*%?$/.test(v.trim()) && pct(v) > 0 ? 'CK đặc biệt ' + v.replace('%', '').trim() + '%' : ruleText(K.parseRule(v)));
const newRow = () => { const o = { id: X.rid(), _new: 1 }; FK.forEach((k) => { o[k] = ''; }); o.ad = ''; o.cho = []; return o; }; const rk = (r) => JSON.stringify(FK.concat('ad').map((k) => String(r[k] || '').trim()).concat((r.cho || []).map((d) => d.i + ':' + (d.x || 0)).join()));
let weakOk = []; try { weakOk = JSON.parse(localStorage.getItem('mlx_dup_ok') || '[]'); } catch (err) { /* bỏ qua */ }
function gSync(force) { // lấy lại từ kho khi không có thay đổi chờ lưu; giữ thứ tự dòng đang hiện
  if (!force && G.rows && (G.src === sk() || gDirty())) return; const L = khs().map((c) => { const o = { id: c.id, ad: c.ad || '', cho: c.cho || [] }; FK.forEach((k) => { o[k] = c[k]; }); return o; }); const pos = new Map((force ? [] : G.rows || []).map((r, i) => [r.id, i])); const tail = force ? [] : (G.rows || []).filter((r) => r._new && isBlank(r));
  L.sort((a, b) => (pos.has(a.id) ? pos.get(a.id) : 1e9) - (pos.has(b.id) ? pos.get(b.id) : 1e9)); G.rows = L.concat(tail); if (!G.rows.length) G.rows = [newRow()]; G.base = new Map(L.map((r) => [r.id, rk(r)])); G.src = sk(); G.v = (G.v || 0) + 1;
}
const gDiff = () => { const now = G.rows.filter((r) => !isBlank(r)), ids = new Set(now.map((r) => r.id)); return { doi: now.filter((r) => G.base.get(r.id) !== rk(r)), xoa: [...G.base.keys()].filter((id) => !ids.has(id)) }; };
const gDirty = () => { if (!G.rows || !G.base) return false; const d = gDiff(); return !!(d.doi.length || d.xoa.length); };
/* một công ty có nhiều mã hợp đồng (đúng cùng tên, khác mã): giữ riêng từng dòng, không báo trùng */
const nhieuMa = (L) => L.length > 1 && new Set(L.map((r) => r.ten_cong_ty.trim().toLowerCase())).size === 1 && L.every((r) => r.ma_hop_dong.trim()) && new Set(L.map((r) => r.ma_hop_dong.trim())).size === L.length;
const gDups = () => { const by = new Map(G.rows.map((r) => [r.id, r])); return dups0().filter((g) => g.strong || !nhieuMa(g.ids.map((i) => by.get(i)).filter(Boolean))); };
const dups0 = () => K.findDupes(G.rows.filter((r) => !isBlank(r)), (r) => r.id).filter((g) => g.strong || !weakOk.includes([...g.ids].sort().join('|')));
function gIssues(dups) {
  const bad = new Set(), list = [], canh = [], seen = new Map(); const nm = new Map(G.rows.map((r) => [r.id, r]));
  G.rows.forEach((r, i) => { if (isBlank(r)) return; if (!r.ten_cong_ty.trim()) { bad.add(r.id + ':ten_cong_ty'); list.push('Dòng ' + (i + 1) + ': thiếu tên công ty'); } const c = ckOf(r.loai_ck); if (c.kind === 'DB') { const x = pct(c.x); if (Number.isNaN(x) || x <= 0 || x > 100) { bad.add(r.id + ':loai_ck'); list.push('Dòng ' + (i + 1) + ': CK đặc biệt cần nhập % từ 0 đến 100'); } } const key = r.ten_cong_ty.trim().toLowerCase(); if (key) { if (seen.has(key) && nhieuMa([G.rows[seen.get(key)], r])) return; if (seen.has(key)) { bad.add(r.id + ':ten_cong_ty'); canh.push('Dòng ' + (i + 1) + ' trùng tên với dòng ' + (seen.get(key) + 1) + ': ' + r.ten_cong_ty.trim()); } else seen.set(key, i); } });
  dups.filter((g) => g.strong).forEach((g) => { g.ids.forEach((k) => bad.add(k + ':ten_cong_ty')); canh.push('Khách bị nhập ' + g.ids.length + ' dòng (' + g.label + '): ' + ((nm.get(g.ids[0]) || {}).ten_cong_ty || '') + ' — gộp để chỉ giữ 1 dòng'); }); return { bad, list, canh };
}
const gEdit = () => { G.v++; clearTimeout(G.t); G.t = setTimeout(gSave, 800); };
async function gSave() {
  if (G.saving || !G.rows) return; if (!gDirty()) { later(); return; } if (gIssues([]).list.length) { later(); return; }
  G.saving = true; later(); const { doi, xoa } = gDiff(); const snap = doi.map((r) => [r.id, rk(r)]); const them = doi.filter((r) => !G.base.has(r.id)).length;
  try { if (doi.length) await putKh(doi.map((r) => Object.assign({}, r))); if (xoa.length) await delKh(xoa); snap.forEach(([id, k]) => G.base.set(id, k)); xoa.forEach((id) => G.base.delete(id)); G.rows.forEach((r) => { if (G.base.has(r.id)) delete r._new; }); G.src = sk(); rematch(); const t = [them && 'thêm ' + them, doi.length - them && 'cập nhật ' + (doi.length - them), xoa.length && 'xoá ' + xoa.length].filter(Boolean).join(' · '); G.msg = ['ok', 'Đã tự lưu (' + t + ' khách) lúc ' + new Date().toLocaleTimeString('vi-VN') + '.']; }
  catch (err) { G.msg = ['err', 'Lưu thất bại: ' + ((err && err.message) || 'lỗi')]; G.saving = false; later(); return; }
  G.saving = false; later(); if (gDirty()) gEdit();
}
/* đồng ý / không với một mục chờ quyết định; mục có cùng mã ở nhiều dòng (công ty có 2 mã hợp đồng) thì áp dụng cho cả các dòng đó */
function quyet(d) {
  const v = +d.v; let n = 0; G.rows.forEach((r) => { const q = choOf(r).find((x) => x.i === d.i); if (!q) return; n++; r.cho = r.cho.map((x) => (x.i === d.i ? Object.assign({}, x, { x: v, by: (X.S.me && X.S.me.id) || null, at: X.nowISO() }) : x));
    if (v === 2 && q.t === 'admin' && q.a) r.ad = q.a; if (v === 2 && q.t === 'email') { r.email = them1(r.email, q.to); r.email_cc = them1(r.email_cc, bo(q.cc, r.email)); if (!r.pic && q.p) r.pic = q.p; } });
  if (n) { gEdit(); if (!D) X.logEv('mlx', v === 2 ? 'đồng ý mục chờ quyết định' : 'bỏ mục chờ quyết định', d.i); }
}
function suaPic() {
  const o = picMap(), L = [...new Set(PICS.concat(Object.keys(o)))]; X.modal('<h2>Email PIC</h2><span class="small muted">Dùng để đối chiếu. Người nhận khi gửi bảng kê lấy theo cấu hình trên admin.</span>' + L.map((p, i) => '<label class="f">PIC ' + e(p) + '<input type="text" id="mp' + i + '" value="' + e(o[p] || '') + '" placeholder="ten@congty.com"></label>').join('') + '<div class="row"><button class="btn sp" data-m="close">Huỷ</button><button class="btn pri" data-m="ok">Lưu</button></div>', async (a, m, close) => {
    const n = Object.assign({}, o); for (let i = 0; i < L.length; i++) { const v = m.querySelector('#mp' + i).value.trim(); if (v && !X.EMAIL_RE.test(v)) return X.toast('Email PIC ' + L[i] + ' chưa hợp lệ'); n[L[i]] = v; }
    await putPic(n); close(); X.toast('Đã lưu'); paint();
  });
}
async function gMerge(gid) {
  const g = gDups().find((x) => [...x.ids].sort().join('|') === gid); if (!g || G.saving) return; const R0 = g.ids.map((i) => G.rows.find((r) => r.id === i)).filter(Boolean); const keep = R0.find((r) => r.id === (G.keep[gid] || K.bestOf(R0).id)); const oth = R0.filter((r) => r !== keep);
  oth.forEach((o) => FK.concat('ad').forEach((k) => { if (!String(keep[k] || '').trim() && String(o[k] || '').trim()) keep[k] = o[k]; })); oth.forEach((o) => { keep.cho = (keep.cho || []).concat((o.cho || []).filter((d) => !(keep.cho || []).some((q) => q.i === d.i))); }); const ids = new Set(oth.map((o) => o.id));
  try { const al = Object.values(st().alias).filter((a) => ids.has(a.c)).map((a) => [a.t, keep.id]).concat(oth.map((o) => [o.ten_cong_ty, keep.id])); await putAlias(al); W.items.forEach((i) => { if (ids.has(i.customerId)) i.customerId = keep.id; }); G.rows = G.rows.filter((r) => !ids.has(r.id)); G.v++; await gSave(); if (!gDirty()) G.msg = ['ok', 'Đã gộp và lưu: giữ “' + keep.ten_cong_ty + '”, xoá ' + oth.length + ' dòng trùng.']; } catch (err) { G.msg = ['err', 'Chưa gộp được: ' + ((err && err.message) || 'lỗi')]; } paint();
}
const goiY = (r) => { const L = lookCk()(Object.assign({ chiet_khau: 0 }, r)); return L.rule ? ruleText(L.rule) : ''; };
const dien = (chiTrong) => { let n = 0; G.rows.forEach((r) => { if (isBlank(r) || (chiTrong && r.loai_ck.trim())) return; const t = goiY(r); if (t && t !== r.loai_ck) { r.loai_ck = t; n++; } }); if (n) gEdit(); return n; };
function pGrid() {
  gSync(); put('gtop', !D && !khs().length && !gDirty() ? '<div class="m-card"><div class="m-cardHead"><div><div class="m-eyebrow">Bắt đầu ở đây</div><h2 class="m-title">Nạp file master khách hàng</h2></div></div><label class="m-drop" data-mdrop="khf" style="display:block"><div class="m-dropTitle">Kéo thả file master khách hàng (.xlsx) vào đây hoặc bấm để chọn</div><div class="m-note" style="margin-top:4px">Gồm khách, mã hợp đồng, chiết khấu, email và PIC</div><input type="file" accept=".xlsx" class="sr" data-x="khf"></label></div>' : ''); const T = st().ck, live = G.rows.filter((r) => !isBlank(r)); const nk = (k) => live.filter((r) => ckOf(r.loai_ck).kind === k).length; const chua = nk(''), khac = nk('KHAC');
  const dem = {}; T.forEach((x) => { let k = ruleText(K.parseRule(x.loai_ck)).replace(/^Khác:.*$/, 'Khác') || '(trống)'; if (/^CK đặc biệt/.test(k)) k = 'CK đặc biệt'; dem[k] = (dem[k] || 0) + 1; });
  const nCho = live.filter((r) => choOf(r).length).length, np = (p) => live.filter((r) => r.pic === p).length, noP = live.filter((r) => !r.pic).length, pics = [...new Set(PICS.concat(Object.keys(picMap()), live.map((r) => r.pic).filter(Boolean)))]; const aks = live.map((r) => adOf(r).k), na = (k) => aks.filter((x) => x === k).length, coMail = live.filter((r) => r.email.trim()).length, daCo = new Set(live.map((r) => adOf(r)).filter((o) => o.k === 'ok').map((o) => o.a.id)).size;
  const dups = gDups(), dOf = new Map(); dups.forEach((g, i) => g.ids.forEach((k) => dOf.set(k, i))); const iss = gIssues(dups), dirty = gDirty(); const op = (v, l, cur) => '<option value="' + v + '"' + (v === cur ? ' selected' : '') + '>' + l + '</option>';
  const nm = new Map(G.rows.map((r) => [r.id, r])), nDup = dups.reduce((n, g) => n + g.ids.length, 0), tb = na('duyet'), KY0 = kyNay(), co = live.length > 0, mo = !!G.nguon;
  const nut = (x, t, k) => '<label class="m-btn" style="cursor:pointer">' + t + '<input type="file" accept=".xlsx" class="sr" data-x="' + x + '"' + (k || '') + '></label>';
  put('ghead', '<div class="m-cardHead m-ghead"><div><h2 class="m-title">Khách hàng MLX</h2><div class="m-note">' + N(live.length - tb) + ' khách · ' + (G.saving ? 'đang lưu…' : dirty ? 'đang chờ lưu…' : G.msg && G.msg[0] === 'ok' ? e(G.msg[1]) : 'đã lưu tự động') + '</div></div><div class="m-row">' + (dirty && !G.saving ? '<button class="m-btn" data-a="mlx-gundo">Hoàn tác</button>' : '') + '<button class="m-btn" data-a="mlx-nguon" aria-expanded="' + mo + '">Nguồn dữ liệu ' + (mo ? '▴' : '▾') + '</button><button class="m-btn m-btnPrimary" data-a="mlx-gadd">+ Thêm khách</button></div></div>');
  const dong = (t, n, b) => '<div class="m-src"><div style="flex:1;min-width:240px"><b>' + t + '</b><div class="m-note">' + n + '</div></div><div class="m-row">' + b + '</div></div>';
  put('gad', '<div class="m-nguon"' + (mo ? '' : ' style="display:none"') + '>' + dong('File master khách hàng', 'Cập nhật khách đã có, thêm khách mới, không xoá khách cũ. Cũng dán thẳng từ Excel vào bảng được.', '<button class="m-btn" data-a="mlx-gtpl">Tải xuống</button>' + nut('khf', 'Upload file'))
    + dong('Danh sách công ty trên admin', hasAd() ? N(st().ad.length) + ' công ty' + (st().adAt ? ', lấy lúc ' + X.tshow(st().adAt) : '') + ' · ' + N(na('ok')) + ' khách có trên admin · ' + N(na('khong')) + ' gửi riêng' + (tb ? ' · ' + N(tb) + ' tạm bỏ ra' : '') : 'Chưa có. Cần để đặt tên file theo tên chuẩn.', D ? '' : '<button class="m-btn" data-a="mlx-adload"' + (G.adBusy ? ' disabled' : '') + '>' + (G.adBusy ? 'Đang lấy…' : hasAd() ? 'Cập nhật' : 'Lấy từ admin') + '</button>')
    + dong('Công ty kỳ này', KY0 ? N(KY0.rows.length) + ' công ty, từ file ' + e(KY0.file) + ', nạp lúc ' + X.tshow(KY0.at) : 'Danh sách công ty có giao dịch trong kỳ, để lọc và xem trạng thái. Chỉ đánh dấu, không sửa dữ liệu khách.', nut('kyf', KY0 ? 'Nạp danh sách mới' : 'Nạp file'))
    + dong('Email từ file CS', N(coMail) + '/' + N(live.length) + ' khách có email. Khớp theo số hợp đồng, MST, rồi tên.', nut('mlf', 'Nạp file email'))
    + dong('Email PIC', pics.map((p) => e(p) + ': ' + N(np(p)) + ' khách, ' + (picMail(p) ? e(picMail(p)) : '<span style="color:var(--critical)">chưa có email</span>')).join(' · '), '<button class="m-btn" data-a="mlx-pics">Sửa</button>')
    + dong('Bảng phân loại chiết khấu', T.length ? N(T.length) + ' hợp đồng · ' + e(Object.entries(dem).map(([k, n]) => k + ': ' + n).join(' · ')) : 'File THOP_AR02, sheet C NGUYET. Dùng để điền loại CK cho khách chưa chọn.', (T.length && chua ? '<button class="m-btn" data-a="mlx-gfill">Điền cho ' + N(chua) + ' khách</button>' : '') + nut('ckf', 'Nạp file')) + '</div>');
  /* việc cần xử lý: mỗi nút lọc bảng, bấm lại thì bỏ lọc */
  const vc = [['data', 'cho', 'Chờ quyết định', nCho, 1], ['data', 'dup', 'Nghi trùng', dups.length, 1], ['ck', 'KHAC', 'Rule chiết khấu khác', khac, 1], ['ck', 'NONE', 'Chưa có chiết khấu', chua], ['pic', '-', 'Chưa có PIC', noP], ['data', 'ad_duyet', 'Tạm bỏ ra', tb]].filter((x) => x[3]);
  const ky = kyTT(live), KY = kyNay(), onKy = !!(G.ky && KY), nt = (f) => ky.L.filter(f).length, loc = G.ck || G.data || G.q || G.pic || onKy;
  const nutL = (on, w, a, l, n) => '<button class="m-lc' + (on ? ' on' : '') + (w ? ' w' : '') + '" ' + a + ' aria-pressed="' + !!on + '">' + l + ' <b>' + N(n) + '</b></button>';
  put('gchip', co ? '<div class="m-loc">' + (KY ? nutL(onKy, 0, 'data-a="mlx-ky"', 'Công ty kỳ này', KY.rows.length) : '<label class="m-lc m-lcF">Công ty kỳ này <b>nạp danh sách</b><input type="file" accept=".xlsx" class="sr" data-x="kyf"></label>')
    + (onKy ? '<span class="m-lcS"></span>' + Object.keys(TT).map((k) => nutL(G.tt === k, 0, 'data-a="mlx-tt" data-v="' + k + '"', TT[k][0], nt((y) => y.k === k))).join('') + '<span class="m-lcS"></span>' + Object.keys(VUONG).map((k) => [k, nt((y) => y.v.includes(k))]).filter((x) => x[1] && x[0] !== 'khach').map(([k, n]) => nutL(G.tt === k, 1, 'data-a="mlx-tt" data-v="' + k + '"', VUONG[k], n)).join('')
      : vc.map(([k, v, l, n, w]) => nutL(G[k] === v, w, 'data-a="mlx-loc" data-k="' + k + '" data-v="' + v + '"', l, n)).join('')) + (loc ? '<button class="m-linkBtn" data-a="mlx-gclr">Xoá lọc</button>' : '') + '<button class="m-linkBtn" style="margin-left:auto" data-a="mlx-gxls">Tải Excel danh sách đang xem</button></div>' : '');
  put('gbar', co ? '<div class="m-gbar"><input class="m-input" type="text" data-x="gq" data-f="gq" placeholder="Tìm tên, mã hợp đồng, MST…" aria-label="Tìm khách" value="' + e(G.q) + '"><select class="m-input" data-x="gpf" data-f="gpf" aria-label="Lọc theo PIC">' + op('', 'Mọi PIC', G.pic) + pics.map((p) => op(e(p), 'PIC ' + e(p) + ' (' + N(np(p)) + ')', G.pic)).join('') + op('-', 'Chưa có PIC (' + N(noP) + ')', G.pic) + '</select><select class="m-input" data-x="gckf" data-f="gckf" aria-label="Lọc theo chiết khấu">' + op('', 'Mọi chiết khấu', G.ck) + [['NONE', 'Chưa có', chua], ['CK4', 'CK 4', nk('CK4')], ['CK5', 'CK 5', nk('CK5')], ['DB', 'CK đặc biệt', nk('DB')], ['SGS', 'SGS', nk('SGS')], ['KHAC', 'Rule khác', khac]].map(([v, l, n]) => op(v, l + ' (' + N(n) + ')', G.ck)).join('') + '</select><select class="m-input" data-x="gdf" data-f="gdf" aria-label="Lọc theo dữ liệu">' + op('', 'Mọi dữ liệu', G.data) + (hasAd() ? op('ad_ok', 'Có trên admin (' + N(na('ok')) + ')', G.data) + op('ad_khong', 'Gửi riêng (' + N(na('khong')) + ')', G.data) + op('ad_duyet', 'Tạm bỏ ra (' + N(tb) + ')', G.data) : '') + op('cho', 'Chờ quyết định (' + N(nCho) + ')', G.data) + op('dup', 'Nghi trùng (' + N(nDup) + ' dòng)', G.data) + [['ma_hop_dong', 'mã hợp đồng'], ['ma_khach_hang', 'mã khách hàng'], ['mst', 'MST'], ['dia_chi', 'địa chỉ'], ['ten_viet_tat', 'tên viết tắt'], ['pic', 'PIC']].map(([k, l]) => op(k, 'Thiếu ' + l, G.data)).join('') + '</select></div>' : '');
  const tin = [G.msg && G.msg[0] === 'err' && G.msg, G.up, G.kyMsg, G.adMsg, G.mail, G.ckMsg && ['ok', G.ckMsg], G.ckErr && ['err', G.ckErr]].filter(Boolean), canh = iss.canh.filter((x) => !/^Khách bị nhập/.test(x));
  put('gmsg', (iss.list.length ? banner(['err', 'Chưa lưu được, sửa các ô tô đỏ: ' + iss.list.slice(0, 5).join(' · ') + (iss.list.length > 5 ? ' · và ' + (iss.list.length - 5) + ' lỗi khác' : '')]) : '')
    + (tin.length ? '<div class="m-tin"><div style="flex:1">' + tin.map((m) => '<div' + (m[0] === 'err' ? ' style="color:var(--critical)"' : '') + '>' + e(m[1]) + '</div>').join('') + (G.miss && G.miss.length ? '<button class="m-linkBtn" data-a="mlx-miss">Tải ' + N(G.miss.length) + ' dòng chưa khớp</button>' : '') + '</div><button class="m-iconBtn" data-a="mlx-tinx" aria-label="Đóng thông báo">✕</button></div>' : '')
    + (canh.length ? '<details class="m-note" style="margin-bottom:10px"><summary style="cursor:pointer">' + N(canh.length) + ' cảnh báo khác, vẫn lưu được</summary>' + canh.slice(0, 30).map((x) => '<div>' + e(x) + '</div>').join('') + '</details>' : '')
    + (onKy && nt((y) => y.v.includes('khach')) ? '<div class="m-note" style="margin-bottom:10px">Chưa có trong master data: ' + ky.L.filter((y) => y.v.includes('khach')).slice(0, 20).map((y) => e(y.t)).join(' · ') + '</div>' : '')
    + (G.data === 'ad_duyet' && tb ? '<div class="m-note" style="margin-bottom:10px">Tên chỉ gần giống công ty trên admin nên tạm không xuất bảng kê. Bấm Đúng hoặc Không phải ở cột Tên trên admin thì khách vào lại danh sách.</div>' : '')
    + (G.data === 'dup' && dups.length ? '<div class="m-dup"><div class="m-note" style="padding:8px 12px">Chọn dòng giữ lại rồi bấm Gộp. Ô trống được điền từ dòng kia, tên bị bỏ vẫn được nhớ để khớp file. Khách có hai mã hợp đồng đều đang dùng thì bấm Không trùng.</div>' + dups.map((g) => { const L = g.ids.map((k) => nm.get(k)).filter(Boolean), gid = [...g.ids].sort().join('|'), kp = G.keep[gid] || K.bestOf(L).id; return '<div class="m-dupR"><span class="m-chip ' + (g.strong ? 'm-chipErr' : 'm-chipWarn') + '" title="' + e(g.label) + '">' + (g.strong ? 'Trùng' : 'Nghi trùng') + '</span><select class="m-input" data-x="gkeep" data-id="' + e(gid) + '" aria-label="Dòng giữ lại">' + L.map((r) => op(r.id, e([r.ma_hop_dong, r.ma_khach_hang, r.ten_cong_ty].filter(Boolean).join(' · ')), kp)).join('') + '</select><button class="m-btn" data-a="mlx-gmerge" data-id="' + e(gid) + '"' + (G.saving ? ' disabled' : '') + '>Gộp</button>' + (g.strong ? '' : '<button class="m-linkBtn" data-a="mlx-gweak" data-id="' + e(gid) + '">Không trùng</button>') + '</div>'; }).join('') + '</div>' : ''));
  const Q = K.companyKey(G.q), ORD = { '': 0, CK4: 1, CK5: 2, DB: 3, SGS: 4, KHAC: 5 }; const all = G.rows.map((r, i) => ({ r, i, c: ckOf(r.loai_ck) })).filter(({ r, c }) => (!onKy || r._new || (ky.of.has(r.id) && (!G.tt || ky.of.get(r.id).k === G.tt || ky.of.get(r.id).v.includes(G.tt)))) && (onKy || Q || G.data || r._new || isBlank(r) || !tamBo(r)) && (!Q || FK.some((k) => K.companyKey(r[k]).includes(Q))) && (!G.pic || (!isBlank(r) && (G.pic === '-' ? !r.pic : r.pic === G.pic))) && (!G.ck || (!isBlank(r) && (G.ck === 'NONE' ? !c.kind : c.kind === G.ck))) && (!G.data || (!isBlank(r) && (/^ad_/.test(G.data) ? adOf(r).k === G.data.slice(3) : G.data === 'cho' ? choOf(r).length > 0 : G.data === 'dup' ? dOf.has(r.id) : !r[G.data].trim())))).sort((a, b) => (G.sort ? G.sort * (ORD[a.c.kind] - ORD[b.c.kind] || (a.c.kind === 'DB' ? (pct(a.c.x) || 0) - (pct(b.c.x) || 0) : 0)) : (a.r._new ? 0 : 1) - (b.r._new ? 0 : 1)) || a.i - b.i);
  G.xem = () => ({ L: all.map((x) => x.r).filter((x) => !isBlank(x)), of: onKy ? ky.of : null, thieu: onKy && (!G.tt || ky.L.some((y) => y.k === G.tt && G.tt === 'chua')) && !(G.q || G.pic || G.ck || G.data) ? ky.L.filter((y) => y.v.includes('khach')) : [] });
  const vis = all.slice(0, onKy ? SHOW_MAX * 3 : SHOW_MAX); const ckTd = (r, c) => { const gy = !c.kind && T.length ? goiY(r) : ''; return '<td' + (iss.bad.has(r.id + ':loai_ck') ? ' class="m-cellInvalid"' : '') + '><div style="display:flex;flex-direction:column;gap:3px;padding:2px 4px"><div style="display:flex;gap:4px;align-items:center"><select class="m-cell" style="flex:1' + (c.kind ? '' : ';color:var(--ink-3)') + '" data-x="gk" data-id="' + r.id + '" data-f="gk' + r.id + '" aria-label="Chiết khấu">' + op('', 'Chưa chọn', c.kind) + op('CK4', 'CK 4 — lũy tiến', c.kind) + op('CK5', 'CK 5 — lũy tiến', c.kind) + op('DB', 'CK đặc biệt x%', c.kind) + op('SGS', 'SGS — cuốc ≥ 700k', c.kind) + op('KHAC', 'Rule khác…', c.kind) + '</select>' + (c.kind === 'DB' ? '<input type="text" class="m-cellNum" style="width:52px;min-width:52px" value="' + e(c.x) + '" placeholder="x" data-x="gkx" data-f="gx' + r.id + '" data-id="' + r.id + '" aria-label="Phần trăm"><span>%</span>' : '') + '</div>' + (c.kind === 'KHAC' ? '<input type="text" class="m-cell" value="' + e(c.note) + '" placeholder="Mô tả cách tính" data-x="gkn" data-f="gn' + r.id + '" data-id="' + r.id + '"><span style="font-size:11px;color:#b45309">Cần define — báo Vân để cập nhật hệ thống</span>' : '') + (gy ? '<button class="m-iconBtn" style="font-size:11px;text-align:left" data-a="mlx-ggy" data-id="' + r.id + '">Bảng phân loại: ' + e(gy) + ' · áp dụng</button>' : '') + '</div></td>'; };
  const choDiv = (r) => choOf(r).map((d) => { const t = d.t === 'admin'; const nb = (v, l, c) => '<button class="m-btn m-nho' + c + '" data-a="mlx-cho" data-id="' + r.id + '" data-i="' + e(d.i) + '" data-v="' + v + '">' + l + '</button>'; return '<div class="m-cho"><div style="flex:1;min-width:180px"><b>' + (t ? 'Trên admin là ' + e(d.n) + '?' : e(d.to || '') + (d.cc ? ', CC ' + e(d.cc) : '')) + '</b><div class="m-note">' + (t ? '' : 'File ' + (d.p ? e(d.p) : 'CS') + ' ghi: ' + e(d.n) + '. ') + e(d.w) + (d.g ? '. <span style="color:#8a6200">' + e(d.g) + '</span>' : '') + (!t && r.email.trim() ? '. Đang có: ' + e(r.email) : '') + '</div></div><div class="m-row" style="gap:6px">' + nb(2, 'Đồng ý', ' m-btnPrimary') + nb(1, 'Không', '') + '</div></div>'; }).join('');
  const ttTd = (r) => { const y = ky.of.get(r.id); return '<td>' + (y ? '<div style="padding:5px 10px"><span class="m-chip ' + TT[y.k][1] + '">' + TT[y.k][0] + '</span>' + (y.v.length ? '<div class="m-note" style="margin-top:3px">' + y.v.map((q) => VUONG[q]).join('<br>') + '</div>' : '') + '</div>' : '') + '</td>'; };
  const picTd = (r) => '<td><select class="m-cell" data-x="gp" data-id="' + r.id + '" data-f="gp' + r.id + '" aria-label="PIC">' + op('', 'Chưa có', r.pic) + pics.map((p) => op(e(p), e(p), r.pic)).join('') + '</select></td>';
  const adTd = (r) => { if (isBlank(r)) return '<td></td>'; const o = adOf(r), pick = '<button class="m-linkBtn" data-a="mlx-adpick" data-id="' + r.id + '" data-f="ad' + r.id + '">' + (o.a ? 'Đổi' : 'Chọn') + '</button>'; return '<td><div style="padding:4px 10px;line-height:1.45">' + (!hasAd() ? '<span class="m-note">—</span>' : o.k === 'ok' ? e(o.a.ten) + (o.a.goc !== o.a.ten ? '<div class="m-note">Trên admin: ' + e(o.a.goc) + '</div>' : '') + ' ' + pick : o.k === 'duyet' ? '<span style="color:var(--critical)">' + e(o.a.ten) + '?</span><br><button class="m-linkBtn" data-a="mlx-gad" data-id="' + r.id + '" data-v="' + o.a.id + '">Đúng</button><button class="m-linkBtn" data-a="mlx-gad" data-id="' + r.id + '" data-v="-">Không phải</button>' + pick : '<span class="m-note">Không có · gửi riêng</span> ' + pick) + '</div></td>'; };
  put('gtab', '<table class="m-table m-grid"><thead><tr><th style="width:40px">#</th>' + (onKy ? '<th style="min-width:150px">Trạng thái</th>' : '') + COTV.map(([k, l, w]) => (k === 'loai_ck' ? '<th style="min-width:' + w + 'px;cursor:pointer" data-a="mlx-gsort" title="Bấm để sắp xếp theo chiết khấu">' + l + (G.sort === 1 ? ' ▲' : G.sort === -1 ? ' ▼' : ' ⇅') + '</th>' : '<th style="min-width:' + w + 'px">' + l + '</th>' + (k === 'ten_cong_ty' ? '<th style="min-width:300px">Tên trên admin</th>' : ''))).join('') + '<th style="width:40px"></th></tr></thead><tbody>' + vis.map(({ r, i, c }) => { const s0 = dOf.has(r.id) ? (dups[dOf.get(r.id)].strong ? 'box-shadow:inset 3px 0 0 #e83c3f' : 'box-shadow:inset 3px 0 0 #e8a600') : choOf(r).length ? 'background:#fff8d6;box-shadow:inset 3px 0 0 #e8a600' : ''; return '<tr' + (s0 ? ' style="' + s0 + '"' : '') + '><td class="m-rowNo">' + (i + 1) + '</td>' + (onKy ? ttTd(r) : '') + COTV.map(([k, l]) => (k === 'loai_ck' ? ckTd(r, c) : k === 'pic' ? picTd(r) : '<td><input type="text" class="m-cell' + (iss.bad.has(r.id + ':' + k) ? ' m-cellInvalid' : '') + '" value="' + e(r[k]) + '" data-x="gc" data-id="' + r.id + '" data-k="' + k + '" data-f="g' + k + r.id + '" aria-label="' + l + '">' + (k === 'ten_cong_ty' ? choDiv(r) : '') + '</td>' + (k === 'ten_cong_ty' ? adTd(r) : ''))).join('') + '<td><button class="m-iconBtn" title="Xoá dòng" aria-label="Xoá dòng" data-a="mlx-gdel" data-id="' + r.id + '">✕</button></td></tr>'; }).join('') + '</tbody></table>' + (all.length > vis.length ? '<div class="m-row" style="justify-content:center;padding:10px"><span class="m-note">Đang hiện ' + vis.length + ' / ' + N(all.length) + ' dòng — dùng ô tìm hoặc bộ lọc để thu hẹp</span></div>' : !all.length ? '<div class="m-empty">Không có khách phù hợp.</div>' : ''));
}
function gPaste(ev, id, key) {
  const t = ev.clipboardData.getData('text/plain'); if (!/[\t\n]/.test(t.replace(/\r?\n$/, ''))) return; ev.preventDefault(); const at = G.rows.findIndex((r) => r.id === id); if (at < 0) return;
  t.replace(/\r/g, '').replace(/\n$/, '').split('\n').map((l) => l.split('\t')).forEach((cells, dr, all) => { const n = Math.max(...all.map((c) => c.length)), v0 = COTK.slice(COTK.indexOf(key)), K0 = n > v0.length ? FK.slice(FK.indexOf(key)) : v0; /* dán đủ cột như file master thì có cả email, còn lại theo cột đang hiện */ while (G.rows.length <= at + dr) G.rows.push(newRow()); const r = G.rows[at + dr]; cells.forEach((v, dc) => { const k = K0[dc]; if (k) r[k] = k === 'loai_ck' ? ckCell(v) : k === 'pic' ? picOf(v) : v.trim(); }); });
  ev.target.blur(); gEdit(); later();
}
const fold = (x) => String(x).normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/gi, 'd').toLowerCase().replace(/[^a-z0-9%]+/g, ' ').trim();
const cell = (v) => { if (v == null) return ''; if (typeof v === 'object') { if (Array.isArray(v.richText)) return v.richText.map((r) => r.text).join('').trim(); if ('text' in v) return cell(v.text); if ('result' in v) return cell(v.result); if ('formula' in v || 'sharedFormula' in v || 'error' in v) return ''; if (v instanceof Date) return ''; } return String(v).trim(); };
/* sheet "Cần quyết định": dòng chưa chọn thì đưa vào master data để quyết định trên trang */
function docCho(wb) {
  const m = new Map(), ws = wb.worksheets.find((w) => fold(w.name) === 'can quyet dinh'); if (!ws) return m; const H = {}; ws.getRow(1).eachCell((c, i) => { H[fold(cell(c.value))] = i; }); const at = (re) => H[Object.keys(H).find((k) => re.test(k))];
  const c = { q: at(/^quyet dinh/), i: at(/^ma$/), t: at(/^loai$/), g: at(/^goi y/), n: at(/^ten trong/), w: at(/^ly do/), to: at(/^email nhan/), cc: at(/^cc$/), a: at(/^id admin/), p: at(/^pic$/) }; if (!c.i || !c.t) return m;
  for (let r = 2; r <= ws.rowCount; r++) { const g = (k) => (c[k] ? cell(ws.getRow(r).getCell(c[k]).value) : ''); if (!g('i') || g('q')) continue; const ad = /admin/i.test(g('t')); const d = { i: g('i'), t: ad ? 'admin' : 'email', n: g('n'), w: g('w'), g: g('g') }; if (ad) d.a = g('a'); else { d.to = g('to'); d.cc = g('cc'); d.p = picOf(g('p')); } m.set(d.i, d); }
  return m;
}
/* sheet "PIC": tên, email */
async function docPic(wb) {
  const ws = wb.worksheets.find((w) => fold(w.name) === 'pic'); if (!ws) return ''; const o = {}; ws.eachRow((r) => { const p = cell(r.getCell(1).value), m = cell(r.getCell(2).value); if (p && X.EMAIL_RE.test(m)) o[picOf(p)] = m; }); const n = Object.keys(o).filter((p) => !picMail(p)); if (!n.length) return ''; const w = Object.assign({}, picMap()); n.forEach((p) => { w[p] = o[p]; }); await putPic(w); return ' Đã lấy email PIC ' + n.join(', ') + '.';
}
async function putPic(pics) { if (D) D.pics = pics; else { await X.save('mlxwf/main', { pics }, true); wfReal = Object.assign({}, wfReal, { pics }); } touch(); }
/* công ty kỳ này: danh sách công ty có giao dịch trong kỳ, giữ ở mlxwf/main.ky { at, file, rows: [{ i: ID admin, t: tên, h: [mã HĐ] }] }.
   Nạp danh sách chỉ đánh dấu, không sửa dữ liệu khách. */
const kyNay = () => { const k = D ? D.ky : (wfReal || {}).ky; return k && Array.isArray(k.rows) && k.rows.length ? k : null; };
function docKy(wb) { // file master thì lấy dòng "Trên admin" = Có; danh sách khác thì lấy mọi dòng có tên công ty
  const L = [...wb.worksheets].sort((a, b) => /theo cong ty/.test(fold(b.name)) - /theo cong ty/.test(fold(a.name)));
  for (const ws of L) for (let r = 1; r <= Math.min(10, ws.rowCount); r++) {
    const c = {}; ws.getRow(r).eachCell((x, i) => { const h = fold(cell(x.value)); if (/^(ten )?(cong ty|cty|khach hang)( tren admin)?$/.test(h) && !c.t) c.t = i; if (h === 'ten tren admin') c.a = i; if (h === 'tren admin') c.co = i; if (h === 'id admin') c.i = i; if (/^(ma|so) (hop dong|hd)$/.test(h)) c.h = i; });
    if (!c.t) continue; const m = new Map();
    for (let q = r + 1; q <= ws.rowCount; q++) { const g = (k) => (c[k] ? cell(ws.getRow(q).getCell(c[k]).value) : ''); const t = g('a') || g('t'); if (!t || (c.co && fold(g('co')) !== 'co')) continue; const k = g('i') || K.companyKey(t); const o = m.get(k) || m.set(k, { i: g('i'), t, h: [] }).get(k); if (g('h') && !o.h.includes(g('h'))) o.h.push(g('h')); }
    if (m.size) return [...m.values()];
  }
  return [];
}
async function impKy(file) {
  G.kyMsg = null;
  try {
    const EJ = await X.loadExcelJS(), wb = new EJ.Workbook(); await wb.xlsx.load(await file.arrayBuffer()); const rows = docKy(wb); if (!rows.length) throw new Error('Không thấy cột "Tên công ty" trong file.'); if (rows.length > 2000) throw new Error('File có ' + N(rows.length) + ' công ty, nhiều hơn một danh sách kỳ. Dùng file chỉ gồm công ty có giao dịch kỳ này.');
    const ky = { at: X.nowISO(), file: file.name, rows }; if (D) D.ky = ky; else { await X.save('mlxwf/main', { ky }, true); wfReal = Object.assign({}, wfReal, { ky }); X.logEv('mlx', 'nạp danh sách công ty kỳ này', rows.length + ' công ty'); }
    touch(); G.q = G.ck = G.data = G.pic = G.tt = ''; G.ky = true; G.kyMsg = ['ok', 'Đã đánh dấu ' + N(rows.length) + ' công ty kỳ này. Dữ liệu khách giữ nguyên.'];
  } catch (err) { G.kyMsg = ['err', (err && err.message) || 'Không đọc được file']; } paint();
}
/* trạng thái từng công ty kỳ này. chua: chưa gửi được (chưa có khách, chưa chốt tên, chưa có trên admin nên không có email cấu hình); bo: gửi được nhưng master data cần bổ sung; ok: sẵn sàng */
const TT = { ok: ['Sẵn sàng', 'm-chipOk'], bo: ['Cần bổ sung', 'm-chipWarn'], chua: ['Chưa gửi được', 'm-chipErr'] };
const VUONG = { khach: 'Chưa có trong master data', tam: 'Chưa chốt tên admin', ad: 'Chưa có trên admin', cho: 'Chờ quyết định', pic: 'Thiếu PIC', ck: 'Thiếu chiết khấu' };
function kyTT(live) {
  const k = kyNay(), of = new Map(), L = []; if (!k) return { L, of }; const add = (m, x, r) => { if (x) (m.get(x) || m.set(x, []).get(x)).push(r); }, hd = new Map(), ad = new Map(), ten = new Map();
  live.forEach((r) => { add(hd, r.ma_hop_dong.trim(), r); const o = adOf(r); if (o.k === 'ok') add(ad, o.a.id, r); add(ten, K.companyKey(r.ten_cong_ty), r); });
  k.rows.forEach((x) => {
    const o = hasAd() ? adByName(x.t) : {}, id = x.i && adIx().id.has(x.i) ? x.i : o.k === 'ok' ? o.a.id : ''; let R0 = [...new Set((x.h || []).flatMap((h) => hd.get(h) || []).concat(ad.get(id) || []))]; if (!R0.length) R0 = ten.get(K.companyKey(x.t)) || [];
    const v = []; if (!R0.length) v.push('khach'); else { if (R0.every(tamBo)) v.push('tam'); else if (hasAd() && !R0.some((r) => adOf(r).k === 'ok')) v.push('ad'); if (R0.some((r) => choOf(r).length)) v.push('cho'); if (!R0.some((r) => r.pic)) v.push('pic'); if (R0.some((r) => !ckOf(r.loai_ck).kind)) v.push('ck'); }
    const y = { t: x.t, i: x.i || id, v, k: v.some((q) => q === 'khach' || q === 'tam' || q === 'ad') ? 'chua' : v.length ? 'bo' : 'ok' }; L.push(y); R0.forEach((r) => { if (!of.has(r.id)) of.set(r.id, y); });
  });
  return { L, of };
}
async function impKh(file) {
  G.up = null; gSync();
  try {
    const EJ = await X.loadExcelJS(), wb = new EJ.Workbook(); await wb.xlsx.load(await file.arrayBuffer()); const ws = wb.worksheets.find((w) => /master/i.test(w.name)) || wb.worksheets[0];
    const Q = docCho(wb); let hr = 0, col = {}, xc = 0; for (let r = 1; r <= Math.min(10, ws.rowCount) && !hr; r++) { const m = {}; ws.getRow(r).eachCell((c, i) => { const h = fold(cell(c.value)); let j = HEAD.findIndex((l) => fold(l) === h); if (j < 0 && /chiet khau/.test(h)) j = 6; if (j < 0 && h === 'email') j = 7; if (j < 0 && /^(email )?cc$/.test(h)) j = 8; if (h === 'id admin') m.ad = i; if (h === 'can de y') xc = i; if (j >= 0 && !m[FK[j]]) m[FK[j]] = i; }); if (m.ten_cong_ty) { hr = r; col = m; } }
    if (!hr) throw new Error('Không thấy cột "Tên công ty". Hãy dùng file tải từ nút "Tải template".');
    const next = G.rows.filter((r) => !isBlank(r)), old = new Set(next), byHd = new Map(next.filter((r) => r.ma_hop_dong.trim()).map((r) => [r.ma_hop_dong.trim(), r])), byTen = new Map(next.map((r) => [r.ten_cong_ty.trim().toLowerCase(), r])); let sua = 0, them = 0, bo = 0, gop = 0; const maTen = new Map(); if (col.ma_hop_dong) for (let r = hr + 1; r <= ws.rowCount; r++) { const t = cell(ws.getRow(r).getCell(col.ten_cong_ty).value).toLowerCase(), h = cell(ws.getRow(r).getCell(col.ma_hop_dong).value); if (t && h) (maTen.get(t) || maTen.set(t, new Set()).get(t)).add(h); }
    for (let r = hr + 1; r <= ws.rowCount; r++) {
      const v = {}; Object.keys(col).forEach((k) => { v[k] = cell(ws.getRow(r).getCell(col[k]).value); }); if (!Object.values(v).some(Boolean)) continue; if (v.loai_ck) v.loai_ck = ckCell(v.loai_ck); if (v.pic) v.pic = picOf(v.pic); const cho = xc && Q.size ? (cell(ws.getRow(r).getCell(xc).value).match(/\bD\d{3,}\b/g) || []).map((i) => Q.get(i)).filter(Boolean) : [];
      /* cùng mã HĐ hoặc cùng tên thì cập nhật; một tên có nhiều mã HĐ trong file thì mỗi mã giữ một dòng; dòng trùng còn lại trong cùng file chỉ điền ô trống */
      const ten = (v.ten_cong_ty || '').toLowerCase(), h = v.ma_hop_dong && byHd.get(v.ma_hop_dong), cungTen = h && h.ten_cong_ty.trim().toLowerCase() === ten, nhieu = (maTen.get(ten) || { size: 0 }).size > 1 && v.ma_hop_dong; const cur = (cungTen && h) || (!nhieu && ten && byTen.get(ten)) || (h && old.has(h) && h);
      if (cur) { let ch = 0; Object.keys(v).forEach((k) => { if (v[k] && v[k] !== cur[k] && (old.has(cur) || !cur[k])) { cur[k] = v[k]; ch = 1; } }); cho.forEach((d) => { if (!(cur.cho || []).some((q) => q.i === d.i)) { cur.cho = (cur.cho || []).concat(Object.assign({}, d)); ch = 1; } }); if (!old.has(cur)) gop++; else if (ch) sua++; } else if (v.ten_cong_ty) { const n = Object.assign(newRow(), v, { cho: cho.map((d) => Object.assign({}, d)) }); next.push(n); if (!byTen.has(ten)) byTen.set(ten, n); if (n.ma_hop_dong && !byHd.has(n.ma_hop_dong)) byHd.set(n.ma_hop_dong, n); them++; } else bo++;
    }
    G.rows = next.length ? next : [newRow()]; G.up = ['ok', 'Đã đọc "' + file.name + '": cập nhật ' + sua + ' khách, thêm ' + them + ' khách' + (gop ? ', gộp ' + gop + ' dòng trùng tên' : '') + (bo ? ', bỏ qua ' + bo + ' dòng thiếu tên công ty' : '') + '. Hệ thống tự lưu sau giây lát.' + await docPic(wb)]; gEdit(); if (!D && !hasAd() && !G.adBusy) loadAdmin(); if (!D) X.logEv('mlx', 'nạp master data MLX', them + ' thêm, ' + sua + ' cập nhật');
  } catch (err) { G.up = ['err', (err && err.message) || 'Không đọc được file']; } paint();
}
/* tải đúng danh sách đang lọc trên màn hình, cột như trên bảng */
async function expXem() {
  const v = G.xem && G.xem(); if (!v || !(v.L.length + v.thieu.length)) return X.toast('Không có khách nào để tải');
  const EJ = await X.loadExcelJS(), wb = new EJ.Workbook(), ws = wb.addWorksheet('Danh sach', { views: [{ state: 'frozen', ySplit: 1 }] }), of = v.of;
  const C = [['STT', 6]].concat(of ? [['Trạng thái', 16], ['Còn vướng', 30]] : [], [['Mã khách hàng', 18], ['Mã hợp đồng', 16], ['Tên viết tắt', 30], ['Tên công ty', 50], ['Tên trên admin', 50], ['ID admin', 32], ['Địa chỉ', 56], ['MST', 16], ['Chiết khấu', 20], ['Email nhận bảng kê', 38], ['CC', 32], ['PIC', 12], ['Email chờ quyết định', 60]]);
  ws.columns = C.map(([header, width]) => ({ header, width, style: /^(Mã|MST)/.test(header) ? { numFmt: '@' } : {} })); const h = ws.getRow(1); h.font = { bold: true, color: { argb: 'FFFFFFFF' } }; h.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0D6E63' } };
  const vuong = (y) => (y ? [TT[y.k][0], y.v.map((q) => VUONG[q]).join(', ')] : ['', '']); let n = 0;
  v.L.forEach((r) => { const o = adOf(r); ws.addRow([++n].concat(of ? vuong(of.get(r.id)) : [], [r.ma_khach_hang, r.ma_hop_dong, r.ten_viet_tat, r.ten_cong_ty, o.k === 'ok' ? o.a.ten : o.k === 'duyet' ? o.a.ten + ' (chưa chốt)' : hasAd() ? 'Không có, gửi riêng' : '', (o.a && o.a.id) || (of && of.get(r.id) && of.get(r.id).i) || '', r.dia_chi, r.mst, r.loai_ck, r.email, r.email_cc, r.pic, choOf(r).map((d) => (d.t === 'admin' ? 'Tên trên admin: ' + d.n : d.to + (d.cc ? ', CC ' + d.cc : '') + ' (' + d.w + ')')).join('; ')])); });
  v.thieu.forEach((y) => ws.addRow([++n].concat(vuong(y), ['', '', '', y.t, '', y.i])));
  if (of) { const m = { 'Sẵn sàng': 'FFD8F3E3', 'Cần bổ sung': 'FFFFF0CC', 'Chưa gửi được': 'FFFDE0E0' }; ws.eachRow((r, i) => { const f = i > 1 && m[r.getCell(2).value]; if (f) r.getCell(2).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: f } }; }); }
  ws.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: C.length } };
  await saveFile((of ? 'Cong_ty_ky_nay_MLX_' : 'Khach_hang_MLX_') + X.nowISO().slice(0, 10) + '.xlsx', new Blob([await wb.xlsx.writeBuffer()], { type: XLSX_MIME })); if (!D) X.logEv('mlx', 'tải danh sách khách MLX', n + ' dòng');
}
async function expKh() {
  gSync(); const EJ = await X.loadExcelJS(), wb = new EJ.Workbook(), ws = wb.addWorksheet('Master data'); ws.addRow(HEAD.concat(['Tên trên admin (chỉ xem)', 'Đối chiếu (chỉ xem)', 'Chờ quyết định (chỉ xem)'])); ws.getRow(1).font = { bold: true, color: { argb: 'FFFFFFFF' } }; ws.getRow(1).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0D6E63' } }; [16, 16, 18, 48, 56, 16, 22, 36, 36, 12, 48, 20, 60].forEach((w, i) => { ws.getColumn(i + 1).width = w; }); [1, 2, 6].forEach((i) => { ws.getColumn(i).numFmt = '@'; }); G.rows.filter((r) => !isBlank(r)).forEach((r) => { const o = adOf(r); ws.addRow(FK.map((k) => r[k]).concat([o.a ? o.a.ten : '', { ok: 'Có trên admin', duyet: 'Cần duyệt', khong: 'Gửi riêng' }[o.k] || '', choOf(r).map((d) => d.n + ': ' + (d.t === 'admin' ? 'tên trên admin' : d.to)).join(' · ')])); });
  const hd = wb.addWorksheet('Huong dan'); [['Cột', 'Cách nhập'], ['Tên công ty', 'Bắt buộc. Dòng có tên trùng (không phân biệt hoa/thường) hoặc cùng Mã hợp đồng sẽ được cập nhật, còn lại thêm mới.'], ['Chiết khấu', 'CK 4 · CK 5 · CK đặc biệt 7% (hoặc chỉ ghi 7) · SGS · Khác: <mô tả cách tính> · để trống = chưa chọn'], ['Email nhận bảng kê, CC', 'Nhiều email cách nhau bằng dấu phẩy'], ['PIC', 'Hiền hoặc Nguyệt. Email của PIC tự vào CC khi gửi bảng kê.'], ['Ô để trống', 'Giữ nguyên giá trị đang có trên hệ thống'], ['Mã hợp đồng, MST', 'Định dạng Text để không mất số 0 đầu']].forEach((x) => hd.addRow(x)); hd.getColumn(1).width = 24; hd.getColumn(2).width = 110; hd.getRow(1).font = { bold: true };
  await saveFile('Master_data_MLX_' + X.nowISO().slice(0, 10) + '.xlsx', new Blob([await wb.xlsx.writeBuffer()], { type: XLSX_MIME }));
}
/* file email của CS: tự tìm cột trên mọi sheet; khớp số hợp đồng → MST → tên; không ghi đè email đã có */
/* file master khách hàng chọn nhầm ở nút email: có sheet tên Master với cột Tên công ty và Chiết khấu */
const laMaster = (wb) => wb.worksheets.some((ws) => { if (!/master/i.test(ws.name)) return false; for (let r = 1; r <= Math.min(10, ws.rowCount); r++) { const h = new Set(); ws.getRow(r).eachCell((c) => h.add(fold(cell(c.value)))); if (h.has('ten cong ty') && h.has('chiet khau')) return true; } return false; });
async function impMail(file) {
  G.mail = null; G.miss = null; gSync();
  try {
    const EJ = await X.loadExcelJS(), wb = new EJ.Workbook(); await wb.xlsx.load(await file.arrayBuffer()); if (laMaster(wb)) { X.toast('Đây là file master khách hàng, đang nạp vào Master data'); return impKh(file); } const L = G.rows.filter((r) => !isBlank(r)); const ix = (f) => { const m = new Map(); L.forEach((r) => { const k = f(r); if (k) (m.get(k) || m.set(k, []).get(k)).push(r); }); return m; };
    const byHd = ix((r) => K.companyKey(r.ma_hop_dong)), byMst = ix((r) => (digits(r.mst).length >= 10 ? digits(r.mst) : '')), byAd = ix((r) => { const o = adOf(r); return o.k === 'ok' ? o.a.id : ''; }), byNk = ix((r) => K.nameKey(r.ten_cong_ty)); const got = new Map(), miss = []; let nRow = 0, nSheet = 0;
    for (const ws of wb.worksheets) {
      let hr = 0, c = {}; for (let r = 1; r <= Math.min(10, ws.rowCount) && !hr; r++) { const m = { ten: [] }; ws.getRow(r).eachCell((x, i) => { const h = fold(cell(x.value)); if (/^(so|ma) (hop dong|hd)/.test(h)) m.hd = m.hd || i; else if (/^(mst|ma so thue)/.test(h)) m.mst = m.mst || i; else if (/loai email/.test(h)) m.loai = i; else if (/^(email )?cc\b/.test(h)) m.cc = m.cc || i; else if (/^email|^e mail/.test(h) && !/con thieu|nay da/.test(h)) m.to = m.to || i; else if (/cong ty|ten khach|khach hang|ten cty/.test(h) && !/^(stt|dang|khop|so|ma) /.test(h)) m.ten.push(i); }); if (m.to && m.ten.length) { hr = r; c = m; } }
      if (!hr) continue; nSheet++;
      for (let r = hr + 1; r <= ws.rowCount; r++) {
        const g = (i) => (i ? cell(ws.getRow(r).getCell(i).value) : ''), ms = (i) => X.mailList(g(i)).filter((x) => X.EMAIL_RE.test(x)); let to = ms(c.to), cc = ms(c.cc); if (!to.length && !cc.length) continue; if (/^cc$/i.test(g(c.loai))) { cc = to.concat(cc); to = []; } nRow++; const tens = c.ten.map(g).filter(Boolean), mst = digits(g(c.mst));
        let hit = byHd.get(K.companyKey(g(c.hd))) || (mst.length >= 10 && byMst.get(mst)) || null; for (const t of hit ? [] : tens) { const o = hasAd() ? adByName(t) : { k: '' }; hit = (o.k === 'ok' && byAd.get(o.a.id)) || null; if (!hit) { const q = (byNk.get(K.nameKey(t)) || []).filter((x) => !lech(x.ten_cong_ty, t)); if (q.length) hit = q; } if (hit) break; }
        if (!hit) { miss.push([ws.name, r, g(c.hd), tens[0] || '', g(c.mst), to.join(', '), cc.join(', ')]); continue; }
        hit.forEach((x) => { const o = got.get(x) || { to: [], cc: [] }; const add = (l, v) => v.forEach((q) => { if (!l.some((z) => z.toLowerCase() === q.toLowerCase())) l.push(q); }); add(o.to, to); add(o.cc, cc); got.set(x, o); });
      }
    }
    if (!nSheet) throw new Error('Không thấy cột Email và cột tên công ty trong file'); let moi = 0, giu = 0;
    got.forEach((o, x) => { const low = o.to.map((q) => q.toLowerCase()), cc = o.cc.filter((q) => !low.includes(q.toLowerCase())); let ch = 0, k = 0; [['email', o.to], ['email_cc', cc]].forEach(([f, v]) => { if (!v.length) return; if (!x[f].trim()) { x[f] = v.join(', '); ch = 1; } else if (v.some((q) => !x[f].toLowerCase().includes(q.toLowerCase()))) k = 1; }); moi += ch; giu += k; });
    G.miss = miss; G.mail = ['ok', 'Đã đọc ' + N(nRow) + ' dòng email từ "' + file.name + '": điền cho ' + N(moi) + ' khách' + (giu ? ', ' + N(giu) + ' khách đã có email khác trong master data nên giữ nguyên' : '') + (miss.length ? ', ' + N(miss.length) + ' dòng chưa khớp khách nào' : '') + '.']; if (moi) gEdit(); if (!D) X.logEv('mlx', 'nạp email nhận bảng kê MLX', moi + ' khách');
  } catch (err) { G.mail = ['err', (err && err.message) || 'Không đọc được file']; } paint();
}
async function expMiss() { const EJ = await X.loadExcelJS(), wb = new EJ.Workbook(), ws = wb.addWorksheet('Chua khop'); ws.addRow(['Sheet', 'Dòng', 'Số hợp đồng', 'Tên công ty', 'MST', 'Email', 'CC', 'Gần giống trên admin']); ws.getRow(1).font = { bold: true }; [16, 8, 16, 56, 18, 40, 40, 56].forEach((w, i) => { ws.getColumn(i + 1).width = w; }); G.miss.forEach((m) => { const o = hasAd() ? adByName(m[3]) : {}; ws.addRow(m.concat([o.a ? o.a.ten : ''])); }); await saveFile('Email_chua_khop_' + X.nowISO().slice(0, 10) + '.xlsx', new Blob([await wb.xlsx.writeBuffer()], { type: XLSX_MIME })); }
async function impCk(file) { G.ckErr = ''; G.ckMsg = 'Đang đọc file phân loại…'; paint(); try { const T = await K.parseLoaiCkFile(await X.loadExcelJS(), await file.arrayBuffer()); gSync(); await putCk(T); const n = dien(false); G.ckMsg = 'Đã nạp ' + T.length + ' hợp đồng từ "' + file.name + '". ' + (n ? 'Đã điền loại CK cho ' + n + ' khách theo bảng.' : 'Loại CK của các khách đã khớp với bảng.'); } catch (err) { G.ckMsg = ''; G.ckErr = (err && err.message) || 'Không đọc được file'; } paint(); }

/* ---------- ô chọn khách có tìm kiếm (theo CustomerPicker) ---------- */
let pk = null; const closePk = () => { if (!pk) return; pk.box.remove(); window.removeEventListener('scroll', pk.pos, true); window.removeEventListener('resize', pk.pos); pk = null; };
const pkCus = (uid) => { const it = W.items.find((x) => x.uid === uid); if (it) openPk('pk' + uid, khs().map((c) => ({ id: c.id, ten: c.ten_cong_ty, meta: [c.ma_hop_dong && 'HĐ ' + c.ma_hop_dong, c.ma_khach_hang, c.mst && 'MST ' + c.mst].filter(Boolean).join(' · '), key: [c.ten_cong_ty, c.ten_viet_tat, c.ma_khach_hang, c.ma_hop_dong, c.mst].filter(Boolean).map((v) => K.normalizeText(v)).join(' ') })), it.customerId, (id) => pickCus(uid, id).catch(() => {})); };
const pkAd = (id) => { const r = G.rows.find((x) => x.id === id); if (r) openPk('ad' + id, [{ id: '-', ten: 'Không có trên admin', meta: 'gửi riêng', key: 'khong co' }].concat(adIx().all.map((a) => ({ id: a.id, ten: a.ten, meta: a.goc !== a.ten ? a.goc : '', key: K.normalizeText(a.goc) }))), (adOf(r).a || {}).id, (v) => { r.ad = v; gEdit(); paint(); }); };
function openPk(uid, L, sel, done) {
  if (pk && pk.uid === uid) return closePk(); closePk(); const btn = () => host() && host().querySelector('[data-f="' + uid + '"]'); if (!btn()) return;
  let on = 0, cur = []; const box = document.createElement('div'); box.className = 'mlxr m-float'; box.innerHTML = '<div class="m-pickerBox"><input class="m-pickerSearch" type="text" placeholder="Gõ tên, mã hợp đồng, MST…" aria-label="Tìm khách"><div class="m-pickerList"></div><div class="m-pickerFoot"></div></div>'; document.body.appendChild(box); const B = box.firstChild, inp = B.children[0], list = B.children[1];
  const pos = (ev) => { if (ev && ev.target instanceof Node && box.contains(ev.target)) return; const b = btn(); if (!b) return closePk(); const r = b.getBoundingClientRect(), a = innerHeight - r.bottom - 12, u = r.top - 12, x = a >= Math.min(320, u), h = Math.max(180, Math.min(320, x ? a : u)), w = Math.min(Math.max(r.width, 360), innerWidth - 16); Object.assign(B.style, { top: (x ? r.bottom + 4 : Math.max(8, r.top - h - 4)) + 'px', left: Math.max(8, Math.min(r.left, innerWidth - w - 8)) + 'px', width: w + 'px', maxHeight: h + 'px' }); };
  const draw = () => { const t = K.normalizeText(inp.value).split(' ').filter(Boolean), M = L.filter((x) => t.every((k) => x.key.includes(k))); cur = M.slice(0, 60); list.innerHTML = cur.length ? cur.map((c, i) => '<button type="button" data-i="' + i + '" class="m-pickerItem' + (i === on ? ' m-pickerItemOn' : '') + (c.id === sel ? ' m-pickerItemSel' : '') + '"><span class="m-pickerName">' + e(c.ten) + '</span><span class="m-pickerMeta">' + e(c.meta || '—') + '</span></button>').join('') : '<div class="m-pickerEmpty">Không tìm thấy khách hàng phù hợp.</div>'; B.children[2].textContent = M.length > cur.length ? 'Hiện ' + cur.length + '/' + M.length + ' khách — gõ thêm từ khoá để thu hẹp' : M.length + ' khách'; const o = list.querySelector('.m-pickerItemOn'); if (o) o.scrollIntoView({ block: 'nearest' }); };
  const pick = (c) => { closePk(); if (c) done(c.id); };
  inp.addEventListener('input', () => { on = 0; draw(); }); inp.addEventListener('keydown', (ev) => { if (ev.isComposing) return; if (ev.key === 'ArrowDown' || ev.key === 'ArrowUp') { ev.preventDefault(); on = Math.max(0, Math.min(cur.length - 1, on + (ev.key === 'ArrowDown' ? 1 : -1))); draw(); } else if (ev.key === 'Enter') { ev.preventDefault(); pick(cur[on]); } else if (ev.key === 'Escape') { ev.preventDefault(); closePk(); } });
  list.addEventListener('click', (ev) => { const b = ev.target.closest('[data-i]'); if (b) pick(cur[+b.dataset.i]); }); pk = { uid, box, pos }; window.addEventListener('scroll', pos, true); window.addEventListener('resize', pos); pos(); draw(); inp.focus({ preventScroll: true });
}
function newCus(it) {
  const p = it.parsed, code = (p.codeFromFile || '').trim(), hd = /^\d{6,}$/.test(code); const ao = hasAd() ? adByName(p.companyFromFile) : {}, ad = ao.k === 'ok' ? ao.a : null; const f = { ten_cong_ty: ad ? ad.ten : p.companyFromFile.replace(/^\s*[A-Za-z0-9]{2,12}\s*[-–_]\s*/, '').trim(), ma_khach_hang: hd ? '' : code, ma_hop_dong: hd ? code : '', ten_viet_tat: '', dia_chi: p.addrFromFile || '', mst: p.mstFromFile || '', email: '', email_cc: '' };
  X.modal('<h2>Tạo khách mới</h2><span class="small muted">Thêm vào master data. Tên trên file: <b>' + e(p.companyFromFile) + '</b> — sẽ được ghi nhớ để lần sau tự khớp vào khách này.' + (ad ? ' Đã có trên admin.' : hasAd() ? ' Chưa thấy trên admin.' : '') + '</span>' + [['ten_cong_ty', 'Tên công ty *'], ['ma_khach_hang', 'Mã khách hàng'], ['ma_hop_dong', 'Mã hợp đồng'], ['ten_viet_tat', 'Tên viết tắt'], ['dia_chi', 'Địa chỉ'], ['mst', 'MST']].map(([k, l]) => '<label class="f">' + l + '<input type="text" id="mk-' + k + '" value="' + e(f[k]) + '"></label>').join('') + '<div class="g2"><label class="f">Chiết khấu<select id="mk-ck"><option value="">Chưa chọn</option><option value="CK 4">CK 4 — lũy tiến</option><option value="CK 5">CK 5 — lũy tiến</option><option value="DB">CK đặc biệt x%</option><option value="SGS">SGS — cuốc ≥ 700k</option></select></label><label class="f">% (chỉ cho CK đặc biệt)<input type="text" id="mk-x"></label></div><div class="row"><button class="btn sp" data-m="close">Huỷ</button><button class="btn pri" data-m="ok">Lưu vào master data</button></div>', async (a, m, close) => {
    const g = (k) => m.querySelector('#mk-' + k).value.trim(), o = { id: X.rid(), email: '', email_cc: '', ad: ad ? ad.id : '' }; ['ten_cong_ty', 'ma_khach_hang', 'ma_hop_dong', 'ten_viet_tat', 'dia_chi', 'mst'].forEach((k) => { o[k] = g(k); }); if (!o.ten_cong_ty) return X.toast('Cần nhập tên công ty'); if (khs().some((x) => x.ten_cong_ty.trim().toLowerCase() === o.ten_cong_ty.toLowerCase())) return X.toast('Đã có khách trùng tên trong master data, hãy chọn khách đó');
    const v = g('ck'), x = pct(g('x')); if (v === 'DB' && !(x > 0 && x <= 100)) return X.toast('CK đặc biệt cần nhập % từ 0 đến 100'); o.loai_ck = v === 'DB' ? 'CK đặc biệt ' + g('x').replace('%', '').trim() + '%' : v; const b = m.querySelector('[data-m="ok"]'); if (b.disabled) return; b.disabled = true; try { await putKh([o]); await pickCus(it.uid, o.id); close(); } catch (err) { b.disabled = false; }
  });
}

/* ---------- dữ liệu mẫu: tạo file Excel thật rồi đưa qua đúng bộ đọc file ---------- */
async function demoOn() {
  if (W.items.length || W.busy || W.mail.busy || (G.rows && gDirty())) return X.toast('Đang làm dở. Xử lý xong rồi thử dữ liệu mẫu');
  nho('mlx_da_thu', '1'); const EJ = await X.loadExcelJS(); D = blank(); fresh(); freshG();
  const kh = [['K001', '20990001', 'MAU AN BINH', 'CÔNG TY TNHH MẪU AN BÌNH', '1 Đường Mẫu, TP.HCM', '0999000001', 'CK 4', 'ketoan@anbinh.example', 'giamdoc@anbinh.example'], ['K002', '20990002', 'MAU BACH DANG', 'CÔNG TY CỔ PHẦN MẪU BẠCH ĐẰNG', '2 Đường Mẫu, Hà Nội', '0999000002', 'CK 5', 'taichinh@bachdang.example', ''], ['K003', '20990003', 'MAU CUU LONG', 'CÔNG TY TNHH MẪU CỬU LONG', '', '', 'CK đặc biệt 7%', 'ketoan@cuulong.example', ''], ['K004', '20990004', 'MAU DONG A', 'CÔNG TY CỔ PHẦN MẪU ĐÔNG Á', '4 Đường Mẫu, TP.HCM', '0999000004', 'SGS', 'ap@donga.example', ''], ['K005', '20990005', 'MAU GIA LONG', 'CÔNG TY TNHH MẪU GIA LONG', '5 Đường Mẫu, Đà Nẵng', '0999000005', '', '', ''], ['', '20990005', '', 'MẪU GIA LONG CO., LTD', '', '', '', '', '']];
  D.pics = { 'Hiền': 'hien@noibo.example', 'Nguyệt': 'nguyet@noibo.example' };
  await putKh(kh.map((r, j) => Object.assign(Object.fromEntries(FK.map((k, i) => [k, r[i]])), { pic: ['Hiền', 'Nguyệt', 'Hiền', 'Nguyệt', '', ''][j] }, j === 4 ? { cho: [{ i: 'D001', t: 'email', n: 'CTY TNHH GIA LONG (MẪU)', to: 'ketoan@gialong.example', cc: '', p: 'Hiền', w: 'Cùng số HĐ, tên viết khác', g: 'Nên đồng ý' }] } : {})));
  D.ad = ['CÔNG TY TNHH MẪU AN BÌNH', '0175 - CÔNG TY CỔ PHẦN MẪU BẠCH ĐẰNG', 'CÔNG TY CỔ PHẦN MẪU ĐÔNG Á', 'CÔNG TY TNHH MẪU GIA LONG', 'MẪU HOÀNG GIA'].map((n, i) => ({ i: 'ad' + i, n })); touch();
  const per = prevMonth(), rg = K.periodRange(per); const day = (i) => new Date(rg.start.getTime() + (i % 28) * 864e5 + 8 * 36e5 + i * 6e5); const amt = (i, a) => a + ((i * 37) % 23) * 9000;
  const col = K.COLUMNS.map((c) => c.header); const tr = (i, a, dv) => [i + 1, '9704 0000 ' + String(1000 + i), 'Taxi 4 chỗ', day(i), day(i), day(i), 'NHAN VIEN ' + ((i % 9) + 1), '51A-' + (10000 + i * 13), '00' + (i + 1), a, 'GD' + (700000 + i), 'Văn phòng', 'Sân bay', dv || 'Mai Linh', 12 + (i % 9)];
  const mk = async (name, fn) => { const wb = new EJ.Workbook(); fn(wb.addWorksheet('Sheet1')); return new File([await wb.xlsx.writeBuffer()], name, { type: XLSX_MIME }); };
  const f1 = await mk('Master_XPAY_mau_' + K.periodLabel(per) + '.xlsx', (ws) => { ws.addRow(col.concat(['Công ty'])); let i = 0; [['CÔNG TY TNHH MẪU AN BÌNH', 64, 420000], ['CÔNG TY CỔ PHẦN MẪU BẠCH ĐẰNG', 120, 510000], ['CÔNG TY CỔ PHẦN MẪU ĐÔNG Á', 40, 610000], ['CÔNG TY TNHH MẪU GIA LONG', 18, 230000], ['MẪU HOÀNG GIA', 9, 180000]].forEach(([t, n, a]) => { for (let k = 0; k < n; k++, i++) ws.addRow(tr(i, k === 3 ? 0 : amt(k, a)).concat([t])); }); ws.addRow(tr(i, 10000, 'Cygnus').concat(['CÔNG TY TNHH MẪU AN BÌNH'])); });
  const f2 = await mk('20990003_MẪU CỬU LONG.xlsx', (ws) => { ws.addRow(['CÔNG TY TNHH VẬN TẢI CÔNG NGHỆ MAI LINH XPERISE']); ws.addRow([K.STATEMENT_TITLE]); ws.addRow([K.periodRangeText(per)]); ws.addRow(['K003 - CÔNG TY TNHH MẪU CỬU LONG']); ws.addRow(['Địa chỉ: 3 Đường Mẫu, Cần Thơ - MST: 0999000003']); ws.addRow(col); for (let i = 0; i < 25; i++) ws.addRow(tr(i, amt(i, 300000))); });
  const f3 = await mk('Be statement MẪU AN BÌNH.xlsx', (ws) => { ws.addRow(['Ngày giao dịch / Date', 'Giờ giao dịch / Time', 'Họ tên khách / Name', 'Mã NV / Staff ID', 'Điểm đi / From', 'Điểm đến / To', 'Biển số / Plate', 'Trip ID', 'Session ID', 'Mã booking / Booking', 'Total amount']); for (let i = 0; i < 12; i++) { const d = day(i), r = [String(d.getUTCDate()).padStart(2, '0') + '/' + String(d.getUTCMonth() + 1).padStart(2, '0') + '/' + d.getUTCFullYear(), '09:15:00', 'Nhân viên ' + (i + 1), 'NV' + i, 'Quận 1', 'Quận 7', '51H-' + (20000 + i), 'T' + i, 'S' + i, 'B' + (9000 + i)]; ws.addRow(r.concat([amt(i, 95000)])); if (i % 4 === 0) ws.addRow(r.concat([15000])); } });
  if (location.hash !== '#mlx-moi') location.hash = '#mlx-moi'; else X.render(); await addFiles([f1, f2, f3]);
}

/* ================= thiết lập ban đầu (người thiết lập) và nhận vai trò (CS) =================
   mlxwf/main: status draft | active, step (bước đang dừng), roles.cs.people [{ uid | email, by, invitedAt }], admins, adminEmails, accepted { 'cs:<uid>': giờ nhận }, activatedAt.
   Nháp: chỉ người thiết lập vào được. Kích hoạt: gửi lời mời; CS nhận vai trò xong mới vào làm. */
const BUOC = ['Khách hàng', 'Danh sách admin', 'Email PIC', 'Người dùng', 'Kích hoạt'];
const VIEC = [['Tải file kỳ này', 'Nhận file XPAY, CMS, Be, MCC; tách theo công ty; bỏ dòng 0đ và file đã xử lý', 'Kéo thả file vào trang Chuyển đổi bảng kê'], ['Kiểm tra khớp khách', 'Khớp theo tên, mã hợp đồng, MST; tính chiết khấu; báo dòng cần xem', 'Chọn khách cho dòng chưa khớp, chọn mã hợp đồng nếu khách có hai mã'], ['Xác nhận và tải', 'Dựng Excel từng khách, đặt tên theo mã hợp đồng và tên trên admin, lưu lịch sử', 'Bấm Xác nhận & tải bảng kê, mở kiểm vài file'], ['Gửi khách', 'Gửi file tới các email đã cấu hình trên admin của từng công ty, ghi lại ai gửi lúc nào', 'Gửi từng công ty hoặc chọn nhiều rồi gửi. Khách chưa có trên admin thì tải file gửi riêng']];
const low = (x) => String(x || '').trim().toLowerCase(), meId = () => (X.S.me && X.S.me.id) || '';
const web = () => window.hdbkOrg || null, nhap = () => !!wfReal && wfReal.status === 'draft';
const csL = () => (((wfReal || {}).roles || {}).cs || {}).people || [];
const thanhVien = () => { const m = new Map(); Object.entries(X.S.prof || {}).forEach(([u, p]) => { if (p && u.indexOf('e:') !== 0) m.set(u, { id: u, ten: p.name || p.email || '', email: p.email || '' }); }); const O = web(); ((O && O.list) || []).forEach((p) => { if (low(p.email) !== low(O.bot)) m.set(p.id, { id: p.id, ten: p.name || p.email || '', email: p.email || '' }); }); return [...m.values()].filter((p) => p.ten).sort((a, b) => a.ten.localeCompare(b.ten, 'vi')); };
const uidOf = (p) => p.uid || (p.email && (thanhVien().find((x) => low(x.email) === low(p.email)) || {}).id) || '';
const daNhan = (u) => (u && ((wfReal || {}).accepted || {})['cs:' + u]) || '';
const laCs = () => !!wfReal && X.inRole(wfReal, 'cs');
const choNhan = () => !D && !!wfReal && !nhap() && laCs() && !X.realAdmin(wfReal) && !X.S.asUid && !daNhan(meId());
const ghiWf = (o) => X.save('mlxwf/main', o, true);
const ghiCs = (people, more) => ghiWf(Object.assign({ roles: Object.assign({}, wfReal.roles, { cs: Object.assign({}, (wfReal.roles || {}).cs, { people }) }) }, more));
const baoMoi = (u, nhac) => X.notify([u], { kind: 'moi_vai_tro', wf: 'mlx', href: '#mlx-nhan', t: X.pname(meId()) + (nhac ? ' nhắc bạn nhận vai trò CS trong ' : ' giao bạn vai trò CS trong ') + wfReal.name + '. Xem quy trình và nhận vai trò.' });
const guiMail = () => (web() ? ' Email mời gửi trong khoảng 1 phút.' : '');

async function moi(list, vai) { // list: [{ uid } | { email }]
  const them = list.map((p) => { const u = uidOf(p); return u ? { uid: u } : { email: low(p.email) }; }); const active = !nhap();
  if (vai === 'admin') {
    const a = (wfReal.admins || []).slice(), m = (wfReal.adminEmails || []).slice(); let n = 0; them.forEach((p) => { if (p.uid ? p.uid !== wfReal.createdBy && !a.includes(p.uid) : !m.some((x) => low(x) === p.email)) { n++; if (p.uid) a.push(p.uid); else m.push(p.email); } });
    if (!n) return X.toast('Người này đã là người thiết lập'); await ghiWf({ admins: a, adminEmails: m }); X.logEv('mlx', 'thêm người thiết lập', them.map((p) => X.pname(p)).join(', ')); return X.toast('Đã thêm ' + n + ' người thiết lập.' + (active ? guiMail() : ''));
  }
  const L = csL().slice(), moiL = them.filter((p) => !L.some((x) => (p.uid && uidOf(x) === p.uid) || (p.email && low(x.email) === p.email))); if (!moiL.length) return X.toast('Người này đã có trong danh sách CS');
  await ghiCs(L.concat(moiL.map((p) => Object.assign({}, p, { by: meId() }, active ? { invitedAt: X.nowISO() } : {})))); X.logEv('mlx', 'mời CS', moiL.map((p) => X.pname(p)).join(', ')); if (active) moiL.forEach((p) => p.uid && baoMoi(p.uid)); X.toast(active ? 'Đã mời ' + moiL.length + ' người.' + guiMail() : 'Đã thêm ' + moiL.length + ' người. Lời mời gửi khi kích hoạt.');
}
async function kichHoat() {
  if (!nhap()) return; if (!khs().length) return X.toast('Chưa có khách hàng nào. Quay lại bước 1 để nạp file master'); const at = X.nowISO(), P = csL().map((p) => Object.assign({}, p, { by: p.by || meId(), invitedAt: at }));
  await ghiCs(P, { status: 'active', activatedAt: at, step: BUOC.length }); X.logEv('mlx', 'kích hoạt workflow', wfReal.name); P.forEach((p) => { const u = uidOf(p); if (u) baoMoi(u); }); X.toast('Workflow đang chạy.' + (P.length ? ' Đã mời ' + P.length + ' CS.' + guiMail() : '')); location.hash = '#mlx-moi';
}
async function nhanVai() {
  if (!laCs() || X.S.asUid) return X.toast('Đây là bản xem trước, bạn không ở vai trò CS'); const em = low((X.S.me || {}).email);
  await ghiCs(csL().map((p) => (!p.uid && p.email && low(p.email) === em ? Object.assign({}, p, { uid: meId() }) : p)), { accepted: Object.assign({}, wfReal.accepted, { ['cs:' + meId()]: X.nowISO() }) }); X.logEv('mlx', 'nhận vai trò CS', wfReal.name); X.toast('Đã nhận vai trò CS'); location.hash = '#mlx-moi';
}
async function luuPic() { // false: có email sai
  const s = G.sp || {}; if (!Object.keys(s).length) return true; const o = Object.assign({}, picMap()); for (const p in s) { const v = s[p].trim(); if (v && !X.EMAIL_RE.test(v)) { X.toast('Email PIC ' + p + ' chưa hợp lệ'); return false; } o[p] = v; } await putPic(o); G.sp = {}; return true;
}
/* ---------- trang thiết lập ---------- */
const thieuPic = () => [...new Set(PICS.concat(khs().map((c) => c.pic).filter(Boolean)))].filter((p) => !picMail(p));
const xong = () => [khs().length > 0, hasAd(), !thieuPic().length, csL().length > 0, !!wfReal && !nhap()];
function kiemTra() {
  const L = khs(), o = [], n = (f) => L.filter(f).length; const add = (t, x, b, h) => o.push({ t, x, b, h }); if (!L.length) { add('err', 'Chưa có khách hàng nào, chưa kích hoạt được.', 1); return o; }
  add('ok', N(L.length) + ' khách hàng, ' + N(n((c) => c.email.trim())) + ' khách có email nhận bảng kê.');
  if (!hasAd()) add('warn', 'Chưa có danh sách công ty trên admin: tên file sẽ theo master data, chưa tách được nhóm gửi riêng.', 2); else add('ok', 'Đã có ' + N(st().ad.length) + ' công ty trên admin.');
  const tb = n(tamBo); if (tb) add('warn', N(tb) + ' khách tạm bỏ ra vì tên chỉ gần giống công ty trên admin: chưa xuất bảng kê cho tới khi chốt tên.', 0, '<button class="lnk small" data-a="mlx-xemtam">Mở danh sách</button>');
  const c = n((x) => choOf(x).length); if (c) add('warn', N(c) + ' khách có email hoặc tên admin chờ quyết định. Xử lý dần được, không chặn kích hoạt.', 0, '<button class="lnk small" data-a="mlx-xemcho">Mở danh sách</button>');
  const t = thieuPic(); if (t.length) add('warn', 'PIC ' + t.join(', ') + ' chưa có email trong master data. Chỉ để đối chiếu, không chặn gửi.', 3); else add('ok', 'Đủ email PIC.'); const k = n((x) => !x.pic); if (k) add('warn', N(k) + ' khách chưa gán PIC. Gán ở cột PIC của Master data.');
  if (!csL().length) add('warn', 'Chưa mời CS nào: chỉ người thiết lập dùng được workflow.', 4); else add('ok', N(csL().length) + ' CS trong workflow.'); return o;
}
const nguoi = (ten, phu, tt, nut) => '<div class="m-nguoi"><span style="flex:1;min-width:180px"><b>' + e(ten) + '</b>' + (phu && phu !== ten ? '<div class="m-note">' + e(phu) + '</div>' : '') + '</span>' + tt + nut + '</div>';
function pSetup() {
  const n = W.buoc, ok = xong(), L = khs(), a = !nhap(), k = (l, v, s) => kpi(l, v, sub(s)); let h = '', hd = '';
  const chon = (c, t, x) => '<label class="m-btn' + (c ? ' m-btnPrimary' : '') + '" style="cursor:pointer;display:inline-flex;align-items:center">' + t + '<input type="file" accept=".xlsx" class="sr" data-x="' + x + '"></label>';
  if (n === 1) { const f = (q) => N(L.filter(q).length); hd = ['Nạp danh sách khách hàng', 'File master gồm mã hợp đồng, tên, chiết khấu, email nhận bảng kê, CC và PIC. Nạp một lần, sau này sửa thẳng ở Master data khách hàng.'];
    h = '<label class="m-drop" data-mdrop="khf" style="display:block"><div class="m-dropTitle">Kéo thả file master khách hàng (.xlsx) vào đây hoặc bấm để chọn</div><div class="m-note" style="margin-top:4px">Nạp lại file mới thì cập nhật khách đã có, thêm khách mới, không xoá khách cũ.</div><input type="file" accept=".xlsx" class="sr" data-x="khf"></label>' + (G.up ? '<div style="margin-top:12px">' + banner(G.up) + '</div>' : '') + (G.msg ? banner(G.msg) : '') + (L.length ? '<div class="m-kpis" style="margin-top:12px">' + k('Khách hàng', N(L.length), 'trong master data') + k('Có email', f((c) => c.email.trim()), 'nhận bảng kê') + k('Đã gán PIC', f((c) => c.pic), f((c) => !c.pic) + ' khách chưa gán') + k('Chờ quyết định', f((c) => choOf(c).length), '<button class="m-linkBtn" data-a="mlx-xemcho">Mở danh sách</button>') + '</div>' : '') + '<div class="m-row" style="margin-top:12px"><button class="m-btn" data-a="mlx-gtpl">Tải template</button><a class="m-linkBtn" href="#mlx-khach">Mở Master data khách hàng</a></div>';
  } else if (n === 2) { hd = ['Lấy danh sách công ty trên admin', 'Tên trên admin là tên chuẩn để đặt tên file. Khách không có trên admin vẫn xuất được, xếp vào nhóm gửi riêng.'];
    const q = (z) => L.filter((c) => adOf(c).k === z).length; h = '<div class="m-row"><button class="m-btn' + (hasAd() ? '' : ' m-btnPrimary') + '" data-a="mlx-adload"' + (G.adBusy ? ' disabled' : '') + '>' + (G.adBusy ? 'Đang lấy…' : hasAd() ? 'Cập nhật từ admin' : 'Lấy danh sách admin') + '</button>' + (st().adAt ? '<span class="m-note">Lấy lúc ' + X.tshow(st().adAt) + '</span>' : '') + '</div>' + (G.adMsg ? '<div style="margin-top:12px">' + banner(G.adMsg) + '</div>' : '') + (hasAd() ? '<div class="m-kpis" style="margin-top:12px">' + k('Công ty trên admin', N(st().ad.length), 'đã lấy về') + k('Khách khớp admin', N(q('ok')), 'dùng tên chuẩn') + k('Tạm bỏ ra', N(q('duyet')), 'tên chỉ gần giống, chốt sau') + k('Gửi riêng', N(q('khong')), 'không có trên admin') + '</div>' : '');
  } else if (n === 3) { hd = ['Email của PIC', 'Mỗi khách có một PIC phụ trách. Email giữ ở master data để đối chiếu; người nhận khi gửi lấy theo cấu hình trên admin.'];
    h = [...new Set(PICS.concat(Object.keys(picMap()), L.map((c) => c.pic).filter(Boolean)))].map((p, i) => '<div class="m-row" style="margin-bottom:10px"><label for="m-sp' + i + '" style="width:200px"><b>PIC ' + e(p) + '</b><div class="m-note">' + N(L.filter((c) => c.pic === p).length) + ' khách</div></label><input type="text" id="m-sp' + i + '" class="m-input" style="flex:1;min-width:220px;max-width:420px" data-x="sp" data-id="' + e(p) + '" data-f="sp' + i + '" value="' + e((G.sp || {})[p] != null ? G.sp[p] : picMap()[p] || '') + '" placeholder="ten@congty.com"></div>').join('') + (a ? '<button class="m-btn" data-a="mlx-splu">Lưu email PIC</button>' : '');
  } else if (n === 4) { hd = ['Ai dùng workflow này', a ? 'Người được mời nhận việc "Nhận vai trò CS", xem hướng dẫn rồi mới vào làm.' : 'Thêm CS ngay bây giờ, lời mời gửi khi bạn kích hoạt.'];
    const P = csL(), co = new Set(P.map(uidOf).filter(Boolean)), adm = [...new Set([wfReal.createdBy].concat(wfReal.admins || []).filter(Boolean))]; X.needProfiles(adm.concat([...co]));
    const goi = thieuMoi(); const o = (bo) => '<option value="">Chọn thành viên</option>' + thanhVien().filter((x) => !bo.has(x.id)).map((x) => '<option value="' + e(x.id) + '"' + (G.su === x.id ? ' selected' : '') + '>' + e(x.ten + (x.email && x.email !== x.ten ? ' · ' + x.email : '')) + '</option>').join('');
    h = '<h3 class="m-h3">CS</h3><div class="m-note">Tải file, xuất và gửi bảng kê, sửa master data.' + (web() ? '' : ' Trên bản POC, người được mời cần có quyền chỉnh sửa trang này thì mới lưu được.') + '</div>' + (P.length ? P.map((p, i) => { const u = uidOf(p), n1 = daNhan(u); return nguoi(X.pname(u || p), p.email || ((X.S.prof || {})[u] || {}).email || '', n1 ? '<span class="m-chip m-chipOk">Đã nhận ' + X.dshow(n1) + '</span>' : a ? '<span class="m-chip m-chipWarn">Chờ nhận' + (p.invitedAt ? ' · mời ' + X.dshow(p.invitedAt) : '') + '</span>' : '<span class="m-chip">Mời khi kích hoạt</span>', (a && !n1 ? '<button class="m-iconBtn m-ul" data-a="mlx-nhac" data-i="' + i + '">Gửi lại lời mời</button>' : '') + '<button class="m-iconBtn m-ul" data-a="mlx-bocs" data-i="' + i + '" aria-label="Gỡ ' + e(X.pname(u || p)) + '">Gỡ</button>'); }).join('') : '<div class="m-empty">Chưa có CS nào</div>')
      + '<div class="m-row" style="margin-top:12px"><select class="m-select" data-x="su" data-f="su" aria-label="Thành viên có sẵn" style="max-width:300px">' + o(co) + '</select><span class="m-note">hoặc</span><input type="text" class="m-input" data-x="se" data-f="se" aria-label="Email người được mời" placeholder="Email, nhiều người cách nhau bằng dấu phẩy" style="flex:1;min-width:240px" value="' + e(G.se || '') + '"><button class="m-btn m-btnPrimary" data-a="mlx-moics">' + (a ? 'Mời làm CS' : 'Thêm CS') + '</button><button class="m-btn" data-a="mlx-moiad">Thêm làm người thiết lập</button></div>'
      + (goi.length ? '<div class="m-row" style="margin-top:10px"><span class="m-note">PIC chưa có trong danh sách:</span>' + goi.map((p) => '<button class="m-btn" data-a="mlx-moipic" data-v="' + e(p) + '">+ ' + e(p) + ' (' + e(picMail(p)) + ')</button>').join('') + '</div>' : '')
      + '<h3 class="m-h3" style="margin-top:22px">Người thiết lập</h3><div class="m-note">Làm được mọi việc của CS, thêm quyền sửa thiết lập và mời người.</div>' + adm.map((u) => nguoi(X.pname(u), ((X.S.prof || {})[u] || {}).email || '', u === wfReal.createdBy ? '<span class="m-chip">Người tạo</span>' : '', u === wfReal.createdBy ? '' : '<button class="m-iconBtn m-ul" data-a="mlx-boad" data-v="' + e(u) + '">Gỡ</button>')).join('') + (wfReal.adminEmails || []).map((m) => nguoi(m, 'Mời qua email', '', '<button class="m-iconBtn m-ul" data-a="mlx-boad" data-v="' + e(m) + '">Gỡ</button>')).join('')
      + '<div class="m-row" style="margin-top:16px"><a class="m-linkBtn" href="#mlx-nhan">Xem trước trang người được mời sẽ thấy</a></div>';
  } else { hd = [a ? 'Tình trạng workflow' : 'Kiểm tra và kích hoạt', a ? 'Đang chạy từ ' + X.dshow(wfReal.activatedAt || wfReal.createdAt) + '.' : 'Dòng đỏ thì chưa kích hoạt được. Dòng vàng vẫn kích hoạt được, làm sau cũng được.'];
    h = kiemTra().map((c) => '<div class="alert ' + (c.t === 'ok' ? 'ok' : c.t) + '" style="margin-bottom:8px">' + e(c.x) + ' ' + (c.b ? '<a class="small" href="#mlx-setup-' + c.b + '">Tới bước ' + c.b + '</a>' : c.h || '') + '</div>').join('') + '<div class="m-note" style="margin-top:12px">' + 'Bảng kê gửi qua API của admin, tới các email đã cấu hình trên admin.' + ' Kích hoạt không gửi email nào cho khách.</div>';
  }
  put('su', '<div class="m-cardHead"><div><div class="m-eyebrow">Bước ' + n + '/' + BUOC.length + '</div><h2 class="m-title">' + hd[0] + '</h2><div class="m-note">' + hd[1] + '</div></div></div>' + h);
  put('sunav', '<div class="m-row">' + (n > 1 ? '<a class="m-btn m-abtn" href="#mlx-setup-' + (n - 1) + '">Quay lại</a>' : '') + '<span style="flex:1"></span>' + (n < BUOC.length ? (ok[n - 1] || n === 1 ? '' : '<span class="m-note">Bỏ qua được, làm sau cũng được</span>') + '<button class="m-btn m-btnPrimary" data-a="mlx-tiep"' + (n === 1 && !ok[0] ? ' disabled' : '') + '>Lưu và tiếp tục</button>' : a ? '<a class="m-btn m-btnPrimary m-abtn" href="#mlx-moi">Mở workflow</a>' : '<button class="m-btn m-btnPrimary" data-a="mlx-kh"' + (ok[0] ? '' : ' disabled') + '>Kích hoạt' + (csL().length ? ' và mời ' + csL().length + ' CS' : '') + '</button>') + '</div>');
}
const thieuMoi = () => { const L = csL(), co = new Set(L.map(uidOf).filter(Boolean)); return Object.keys(picMap()).filter((p) => { const m = low(picMail(p)); if (!m || L.some((x) => low(x.email) === m)) return false; const u = uidOf({ email: m }); return !(u && (co.has(u) || u === wfReal.createdBy)); }); };
const wiz = () => { const ok = xong(); return '<header class="wiz m-wiz"><div class="row"><div class="col" style="gap:2px"><span class="small muted">Workflows · Thiết lập workflow</span><span style="font-size:18px;line-height:24px;font-weight:700">' + e(wfReal.name) + '</span></div><span class="sp small muted row" style="gap:6px">' + X.ic('check', 's') + (nhap() ? 'Đã lưu nháp' : 'Đang chạy') + '</span><a class="btn" href="' + (nhap() ? '#workflows' : '#mlx-moi') + '">' + (nhap() ? 'Lưu &amp; thoát' : 'Về workflow') + '</a></div><ol aria-label="Các bước thiết lập">' + BUOC.map((l, i) => { const c = i + 1 === W.buoc; return '<li><a href="#mlx-setup-' + (i + 1) + '" class="' + (c ? 'cur' : ok[i] ? 'done' : '') + '"' + (c ? ' aria-current="step"' : '') + '><span class="c">' + (ok[i] && !c ? X.ic('check', 's') : i + 1) + '</span>' + l + '</a>' + (i < BUOC.length - 1 ? X.ic('right', 's muted') : '') + '</li>'; }).join('') + '</ol></header>'; };
/* ---------- trang nhận vai trò ---------- */
function pNhan() {
  const cs = laCs() && !X.S.asUid, me = csL().find((p) => uidOf(p) === meId() || (p.email && low(p.email) === low((X.S.me || {}).email))) || {}, at = daNhan(meId()), by = X.pname(me.by || wfReal.createdBy), em = low((X.S.me || {}).email), pic = em && Object.keys(picMap()).find((p) => low(picMail(p)) === em), L = khs(), cuaToi = pic ? L.filter((c) => c.pic === pic).length : 0; X.needProfiles([me.by, wfReal.createdBy].filter(Boolean));
  put('su', (!cs ? '<div class="alert info" style="margin-bottom:14px">Bản xem trước: đây là trang CS thấy khi được mời. <a href="#mlx-setup-4">Về danh sách người dùng</a></div>' : '') + '<div class="m-cardHead"><div><div class="m-eyebrow">Nhận vai trò</div><h2 class="m-title" style="font-size:20px">CS trong ' + e(wfReal.name) + '</h2><div class="m-note" style="font-size:13px;margin-top:4px">' + e(by) + ' giao bạn vai trò CS: làm bảng kê taxi hằng kỳ cho khách và gửi email. Xem việc của bạn, chạy thử nếu cần, rồi bấm Nhận vai trò.</div></div>' + (at ? '<span class="m-chip m-chipOk">Đang tham gia từ ' + X.dshow(at) + '</span>' : '<span class="m-chip m-chipWarn">Chờ bạn nhận</span>') + '</div>'
    + '<div class="m-kpis m-k3">' + kpi('Khách hàng', N(L.length), sub(N(L.filter((c) => c.email.trim()).length) + ' khách có email nhận bảng kê')) + kpi(pic ? 'Bạn là PIC ' + e(pic) : 'PIC', pic ? N(cuaToi) : Object.keys(picMap()).filter(picMail).length, sub(pic ? 'khách do bạn phụ trách' : 'người phụ trách khách')) + kpi('Duyệt', 'Không', sub('bạn xác nhận là gửi được, không qua bước duyệt')) + '</div>'
    + '<h3 class="m-h3" style="margin-top:20px">Việc của bạn mỗi kỳ</h3><div class="m-tableWrap"><table class="m-table"><thead><tr><th>Bước</th><th>Hệ thống làm</th><th>Bạn làm</th></tr></thead><tbody>' + VIEC.map((v, i) => '<tr><td style="min-width:150px"><b>' + (i + 1) + '. ' + v[0] + '</b></td><td>' + v[1] + '</td><td>' + e(v[2]) + '</td></tr>').join('') + '</tbody></table></div>'
    + '<div class="m-hai"><div><h3 class="m-h3">Cần nhớ</h3><ul class="m-ul2"><li>Chưa bấm gửi thì chưa có email nào đi tới khách.</li><li>Dòng tô vàng trong Master data là email hoặc tên đang chờ quyết định, bấm Đồng ý hoặc Không.</li><li>Khách có hai mã hợp đồng thì bạn chọn mã khi khớp.</li><li>' + 'Người nhận và mẫu email cấu hình trên admin. Cần đổi thì sửa trên admin.' + '</li></ul></div><div><h3 class="m-h3">Làm thử trước</h3><div class="m-note" style="margin-bottom:8px">Đủ các bước với khách và số tiền giả. Không lưu, không gửi email thật.</div><button class="m-btn" data-a="mlx-demo">Chạy thử với dữ liệu mẫu</button><h3 class="m-h3" style="margin-top:16px">Hỏi người thiết lập</h3><div class="m-row"><input type="text" class="m-input" style="flex:1;min-width:180px" data-x="hoi" data-f="hoi" aria-label="Câu hỏi" placeholder="Ví dụ: khách ngoài admin gửi thế nào?" value="' + e(G.hoi || '') + '"><button class="m-btn" data-a="mlx-hoi"' + (cs ? '' : ' disabled') + '>Gửi câu hỏi</button></div></div></div>');
  put('sunav', '<div class="m-row"><a class="m-btn m-abtn" href="#workflows">Để sau</a><span style="flex:1"></span>' + (at ? '<a class="m-btn m-btnPrimary m-abtn" href="#mlx-moi">Vào làm việc</a>' : '<button class="m-btn m-btnPrimary" data-a="mlx-nhan"' + (cs ? '' : ' disabled') + '>Nhận vai trò</button>') + '</div>');
}
/* ---------- hướng dẫn lần đầu ở trang Chuyển đổi: tự ẩn khi làm đủ ---------- */
const nho = (k, v) => { try { if (v) localStorage.setItem(k, v); return localStorage.getItem(k); } catch (err) { return ''; } };
function lanDau() {
  if (D || nhap() || !laCs() && !isAdm() || nho('mlx_hd_an')) return ''; const L = recs().filter((r) => r.by === meId()), V = [['Chạy thử với dữ liệu mẫu', !!nho('mlx_da_thu') || L.length > 0, '<button class="m-linkBtn" data-a="mlx-demo">Chạy thử</button>'], ['Xuất bảng kê đầu tiên', L.length > 0, '<span class="m-note">Tải file ở Bước 1 bên dưới</span>'], ['Gửi bảng kê đầu tiên', recs().some((r) => r.m && r.m.by === meId()), '<span class="m-note">Hiện ngay sau khi xác nhận</span>']]; if (V.every((v) => v[1])) return '';
  return '<div class="m-card m-lan"><div class="m-row"><b style="flex:1">Bắt đầu với workflow này</b><button class="m-iconBtn m-ul" data-a="mlx-anhd">Ẩn</button></div><div class="m-row" style="gap:22px;margin-top:8px">' + V.map((v, i) => '<span class="m-row" style="gap:8px"><span class="m-so' + (v[1] ? ' on' : '') + '">' + (v[1] ? X.ic('check', 's') : i + 1) + '</span><span' + (v[1] ? ' class="m-muted"' : '') + '>' + v[0] + '</span>' + (v[1] ? '' : v[2]) + '</span>').join('') + '</div></div>';
}
function actsOnb(A) {
  const chan = (f) => async (d) => { if (!isAdm()) return X.toast('Chỉ người thiết lập làm được'); try { await f(d); } catch (err) { console.error(err); } paint(); };
  A['mlx-tiep'] = chan(async () => { const n = W.buoc; if (n === 3 && !await luuPic()) return; if (nhap()) await ghiWf({ step: Math.max(wfReal.step || 1, n + 1) }); location.hash = '#mlx-setup-' + (n + 1); });
  A['mlx-splu'] = chan(async () => { if (await luuPic()) X.toast('Đã lưu email PIC'); }); A['mlx-kh'] = chan(kichHoat); A['mlx-nhan'] = nhanVai; A['mlx-anhd'] = () => { nho('mlx_hd_an', '1'); paint(); };
  const lay = async (vai) => { const m = X.mailList(G.se || ''); if (m.some((x) => !X.EMAIL_RE.test(x))) return X.toast('Có email chưa hợp lệ'); if (!m.length && !G.su) return X.toast('Chọn thành viên hoặc nhập email'); await moi((G.su ? [{ uid: G.su }] : []).concat(m.map((x) => ({ email: x }))), vai); G.su = G.se = ''; hot = null; };
  A['mlx-moics'] = chan(() => lay('cs')); A['mlx-moiad'] = chan(() => lay('admin')); A['mlx-moipic'] = chan((d) => moi([{ email: picMail(d.v) }], 'cs'));
  A['mlx-nhac'] = chan(async (d) => { const p = csL()[+d.i]; if (!p) return; await ghiCs(csL().map((x, i) => (i === +d.i ? Object.assign({}, x, { invitedAt: X.nowISO(), by: meId() }) : x))); const u = uidOf(p); if (u) baoMoi(u, 1); X.logEv('mlx', 'gửi lại lời mời CS', X.pname(u || p)); X.toast('Đã gửi lại lời mời.' + guiMail()); });
  A['mlx-bocs'] = chan(async (d) => { const p = csL()[+d.i]; if (!p) return; const u = uidOf(p), acc = Object.assign({}, wfReal.accepted); if (u) acc['cs:' + u] = ''; await ghiCs(csL().filter((x) => x !== p), { accepted: acc }); X.logEv('mlx', 'gỡ CS', X.pname(u || p)); X.toast('Đã gỡ ' + X.pname(u || p)); });
  A['mlx-boad'] = chan(async (d) => { await ghiWf({ admins: (wfReal.admins || []).filter((x) => x !== d.v), adminEmails: (wfReal.adminEmails || []).filter((x) => x !== d.v) }); X.logEv('mlx', 'gỡ người thiết lập', /@/.test(d.v) ? d.v : X.pname(d.v)); });
  A['mlx-xemcho'] = () => { G.data = 'cho'; G.q = G.ck = G.pic = ''; location.hash = '#mlx-khach'; };
  A['mlx-xemtam'] = () => { G.data = 'ad_duyet'; G.q = G.ck = G.pic = ''; location.hash = '#mlx-khach'; };
  A['mlx-hoi'] = async () => { const q = String(G.hoi || '').trim(); if (!q) return X.toast('Ghi câu hỏi trước'); X.notify(X.roleUids(wfReal, 'admin'), { kind: 'hoi_vai_tro', wf: 'mlx', href: '#mlx-setup-4', t: X.pname(meId()) + ' hỏi về vai trò CS trong ' + wfReal.name + ': ' + q.slice(0, 200) }); X.logEv('mlx', 'hỏi về vai trò CS', q.slice(0, 200)); G.hoi = ''; hot = null; X.toast('Đã gửi câu hỏi cho người thiết lập'); paint(); };
}
function viecCho() {
  const w = wfReal; if (!w || X.S.asUid) return []; if (nhap()) return isAdm() ? [{ wf: w, t: 'Tiếp tục thiết lập "' + w.name + '"', d: 'Bước ' + (w.step || 1) + '/' + BUOC.length, href: '#mlx-setup-' + (w.step || 1), tone: 'warn' }] : [];
  return laCs() && !daNhan(meId()) && !X.realAdmin(w) ? [{ wf: w, t: 'Nhận vai trò CS', d: w.name, href: '#mlx-nhan', tone: 'info' }] : [];
}

/* ---------- thao tác bấm ---------- */
function acts(A) {
  actsOnb(A);
  const P = (k, f) => { A['mlx-' + k] = async (d, el) => { await f(d, el); paint(); }; };
  A['mlx-on'] = async () => { if (!canCreate()) return X.toast('Chỉ người thiết lập tạo được workflow'); await X.save('mlxwf/main', { name: 'Bảng kê taxi MLX', status: 'draft', step: 1, roles: { cs: { people: [] } }, admins: [], createdBy: X.S.me.id, createdAt: X.nowISO() }); X.logEv('mlx', 'bắt đầu thiết lập workflow', 'Bảng kê taxi MLX'); location.hash = '#mlx-setup-1'; };
  A['mlx-demo'] = () => demoOn(); A['mlx-demo-x'] = () => { if (W.mail.busy) return; clearTimeout(G.t); D = null; fresh(); freshG(); location.hash = wfReal && canUse() ? choNhan() ? '#mlx-nhan' : '#mlx-moi' : '#workflows'; X.render(); };
  A['mlx-pick'] = (d) => pkCus(d.id); A['mlx-goiy'] = (d) => { const it = W.items.find((x) => x.uid === d.id); if (!it || !it.goiy) return; const L = cacMa(it.goiy); if (L.length) { it.chon = L.map((c) => c.id); it.goiy = ''; W.v++; return paint(); } return pickCus(it.uid, it.goiy); }; A['mlx-ma'] = (d) => pickCus(d.id, d.v); A['mlx-adload'] = () => { if (!G.adBusy && !D) return loadAdmin(); }; A['mlx-adload2'] = async () => { if (G.adBusy || D || W.mail.busy) return; const n = () => choGui().filter(guiDuoc).length, n0 = n(); await loadAdmin(); const k = n() - n0; W.mail.msg = G.adMsg[0] === 'err' ? G.adMsg : ['ok', k > 0 ? N(k) + ' bảng kê đã chuyển sang nhóm Có trên admin, gửi được.' : 'Đã lấy danh sách mới, chưa có khách nào khớp thêm. Nếu tên trên admin khác Master data, vào Master data khách hàng, bấm Chọn ở cột Tên trên admin.']; if (k > 0) W.mail.grp = 'ad'; paint(); }; A['mlx-adyes'] = (d) => setAd(d.id, d.v); A['mlx-adpick'] = (d) => pkAd(d.id); A['mlx-miss'] = expMiss; A['mlx-new'] = (d) => { const it = W.items.find((x) => x.uid === d.id); if (it) newCus(it); };
  P('rm', (d) => { W.items = W.items.filter((x) => x.uid !== d.id); W.v++; }); A['mlx-chuathe'] = taiChuaThe; P('clear', () => { W.items = []; W.lam = false; W.chuaThe = []; W.msg = null; W.v++; }); A['mlx-confirm'] = confirmAll;
  A['mlx-send'] = () => askSend(guiSel().filter(guiDuoc).map((r) => r.id)); A['mlx-send1'] = (d) => askSend([d.id]); A['mlx-stop'] = () => { W.stop = 1; X.toast('Dừng sau bảng kê đang gửi'); }; const rg = () => guiSel().filter((r) => !guiDuoc(r)); A['mlx-mclr'] = () => { if (W.mail.busy) return; W.mail.pic = W.mail.ng = ''; W.mail.sel.clear(); paint(); }; A['mlx-da1'] = (d) => danhDau([d.id], true); A['mlx-dachon'] = () => danhDau(rg().map((r) => r.id), true); A['mlx-hbo'] = (d) => danhDau([d.id], false); A['mlx-taichon'] = () => hDown(rg(), 'Bang_ke_MLX_gui_rieng.zip');
  A['mlx-lam'] = () => { if (W.busy) return; W.lam = !W.lam; W.v++; paint(); };
  A['mlx-toicho'] = () => { W.mail.msg = null; location.hash = '#mlx-moi'; setTimeout(() => { const m = document.getElementById('m-mailcard'); if (m) m.scrollIntoView({ block: 'start', behavior: 'smooth' }); }, 350); };
  P('ky', (d) => { W.hist.ky = d.v; W.hist.q = ''; W.hist.sel.clear(); W.hist.msg = null; }); const sel = () => [...W.hist.sel].map(recOf).filter(Boolean), zn = (x) => 'Bang_ke_MLX_' + K.kyShort(W.hist.ky) + (x || '') + '.zip';
  A['mlx-hall'] = () => hDown(recs().filter((r) => r.ky === W.hist.ky), zn()); A['mlx-hsel'] = () => hDown(sel(), zn('_chon')); A['mlx-h1'] = (d) => hDown([recOf(d.id)].filter(Boolean)); A['mlx-hdel'] = () => hDel(sel()); A['mlx-hd1'] = (d) => hDel([recOf(d.id)].filter(Boolean));
  P('gfill', () => { const n = dien(true); G.ckMsg = n ? 'Đã điền loại CK cho ' + n + ' khách chưa chọn.' : 'Không tìm thấy khách chưa chọn nào có trong bảng phân loại.'; }); P('gad', (d) => { const r = G.rows.find((x) => x.id === d.id); if (r) { r.ad = d.v; gEdit(); } }); P('gd', (d) => { G.ky = false; G.data = d.v; G.q = G.ck = G.pic = ''; }); P('cho', quyet); A['mlx-pics'] = suaPic; P('mgrp', (d) => { W.mail.grp = d.v; W.mail.msg = null; }); P('gclr', () => { G.q = G.ck = G.data = G.pic = G.tt = ''; G.ky = false; }); A['mlx-gtpl'] = expKh; A['mlx-gxls'] = expXem; P('gadd', () => { G.q = G.ck = G.data = G.pic = G.tt = ''; G.ky = false; G.sort = 0; G.rows.push(newRow()); G.v++; }); P('gundo', () => { clearTimeout(G.t); gSync(true); G.msg = null; G.up = null; });
  P('ky', () => { G.q = G.ck = G.data = G.pic = G.tt = ''; G.ky = !G.ky; }); P('tt', (d) => { G.tt = G.tt === d.v ? '' : d.v; });
  P('nguon', () => { G.nguon = !G.nguon; }); P('tinx', () => { G.msg = G.up = G.kyMsg = G.adMsg = G.mail = G.miss = null; G.ckMsg = G.ckErr = ''; }); P('loc', (d) => { const on = G[d.k] === d.v; G.q = G.ck = G.data = G.pic = ''; if (!on) G[d.k] = d.v; });
  A['mlx-gmerge'] = (d) => gMerge(d.id); P('gweak', (d) => { weakOk.push(d.id); try { localStorage.setItem('mlx_dup_ok', JSON.stringify(weakOk)); } catch (err) { /* bỏ qua */ } }); P('gdup', () => { G.data = 'dup'; G.q = ''; }); P('gnone', () => { G.ck = 'NONE'; }); P('gsort', () => { G.sort = G.sort === 0 ? 1 : G.sort === 1 ? -1 : 0; }); P('ggy', (d) => { const r = G.rows.find((x) => x.id === d.id); if (r) { r.loai_ck = goiY(r); gEdit(); } }); P('gdel', (d) => { G.rows = G.rows.filter((x) => x.id !== d.id); if (!G.rows.length) G.rows = [newRow()]; gEdit(); });
}
const files = { raw: (f) => addFiles(f), khf: (f) => impKh(f[0]), kyf: (f) => impKy(f[0]), ckf: (f) => impCk(f[0]), thef: (f) => impThe(f[0]), mlf: (f) => impMail(f[0]) };
const run = (k, f) => { if (f.length) Promise.resolve(files[k](f)).catch((err) => { console.error(err); X.toast((err && err.message) || 'Không đọc được file'); }); };
function listen() {
  const inH = (ev) => ev.target && ev.target.closest && ev.target.closest('#mlxr'); const gr = (t) => G.rows.find((r) => r.id === t.dataset.id);
  document.addEventListener('pointerdown', (ev) => { down = true; if (pk && !pk.box.contains(ev.target) && !(ev.target.closest && ev.target.closest('[data-f="' + pk.uid + '"]'))) closePk(); }, true); ['pointerup', 'pointercancel'].forEach((n) => document.addEventListener(n, () => { down = false; }, true)); window.addEventListener('blur', () => { down = false; });
  document.addEventListener('focusout', (ev) => { hot = null; if (inH(ev)) later(30); });
  document.addEventListener('input', (ev) => { if (!inH(ev)) return; const t = ev.target, x = t.dataset.x; if (t.type === 'text') hot = t; if (x === 'hq') { W.hist.q = t.value; later(150); } else if (x === 'gq') { G.q = t.value; later(150); } else if (x === 'sp') { (G.sp = G.sp || {})[t.dataset.id] = t.value; } else if (x === 'se') G.se = t.value; else if (x === 'hoi') G.hoi = t.value; else if (x === 'gc') { gr(t)[t.dataset.k] = t.value; gEdit(); } else if (x === 'gkx') { gr(t).loai_ck = ckMake('DB', t.value); gEdit(); } else if (x === 'gkn') { gr(t).loai_ck = ckMake('KHAC', '', t.value); gEdit(); } });
  document.addEventListener('change', (ev) => {
    if (!inH(ev)) return; const t = ev.target, x = t.dataset.x, M = W.mail, H = W.hist; if (!x) return; if (files[x]) { const f = [...t.files]; t.value = ''; return run(x, f); }
    const tg = (s, id, on) => { if (on) s.add(id); else s.delete(id); };
    if (x === 'su') G.su = t.value; else if (x === 'sp' || x === 'se' || x === 'hoi') { /* đã giữ khi gõ */ } else if (x === 'per') { const p = K.inputToPeriod(t.value); if (p) W.per = p; W.v++; } else if (x === 'iper') { const it = W.items.find((i) => i.uid === t.dataset.id); if (it) it.period = K.inputToPeriod(t.value); W.v++; } else if (x === 'msel') tg(M.sel, t.dataset.id, t.checked); else if (x === 'mall') guiL().forEach((r) => tg(M.sel, r.id, t.checked)); else if (x === 'mpic' || x === 'mng') { M[x.slice(1)] = t.value; M.sel.clear(); } else if (x === 'hpic' || x === 'hng') { H[x.slice(1)] = t.value; H.sel.clear(); }
    else if (x === 'hs') tg(H.sel, t.dataset.id, t.checked); else if (x === 'hsa') hList().forEach((r) => tg(H.sel, r.id, t.checked)); else if (x === 'hnh') { H.nhom = t.value; H.sel.clear(); } else if (x === 'hgui') { H.gui = t.value; H.sel.clear(); } else if (x === 'gckf') G.ck = t.value; else if (x === 'gdf') G.data = t.value; else if (x === 'gpf') G.pic = t.value; else if (x === 'gp') { gr(t).pic = t.value; gEdit(); } else if (x === 'gkeep') { G.keep[t.dataset.id] = t.value; } else if (x === 'gk') { gr(t).loai_ck = ckMake(t.value, '', ''); gEdit(); } else return; if (t.type === 'text') later(30); else paint();
  });
  document.addEventListener('paste', (ev) => { if (!inH(ev)) return; const t = ev.target; if (t.dataset.x === 'gc') gPaste(ev, t.dataset.id, t.dataset.k); });
  document.addEventListener('dragover', (ev) => { const b = ev.target.closest && ev.target.closest('[data-mdrop]'); if (b) { ev.preventDefault(); b.classList.add('m-dropActive'); } }); document.addEventListener('dragleave', (ev) => { const b = ev.target.closest && ev.target.closest('[data-mdrop]'); if (b && !b.contains(ev.relatedTarget)) b.classList.remove('m-dropActive'); }); document.addEventListener('drop', (ev) => { const b = ev.target.closest && ev.target.closest('[data-mdrop]'); if (!b) return; ev.preventDefault(); b.classList.remove('m-dropActive'); run(b.dataset.mdrop, [...ev.dataTransfer.files]); });
  window.addEventListener('beforeunload', (ev) => { if (W.mail.busy || (G.rows && !D && gDirty())) ev.preventDefault(); });
}
function subHeavy() { // khách, lịch sử: chỉ tải khi mở workflow
  const db = caps().db; if (heavy || !db) return; heavy = 1; const er = (k) => () => { loaded[k] = 'err'; X.schedule(); };
  const on = (c, f) => db.collection(c).onSnapshot((s) => { f(s.docs.map((d) => [d.id, d.data()])); loaded[c] = 1; R.v++; if (!D && (c === 'mlxkh' || c === 'mlxad')) rematch(); X.schedule(); }, er(c));
  on('mlxkh', (L) => { R.khDocs = Object.fromEntries(L); }); on('mlxls', (L) => { R.ls = Object.fromEntries(L); X.needProfiles(L.map((x) => (x[1]._ || {}).by)); }); on('mlxck', (L) => { L.sort((a, b) => (a[0] < b[0] ? -1 : 1)); R.nCk = L.length; R.ck = L.flatMap((x) => x[1].rows || []); });
  on('mlxthe', (L) => { L.sort((a, b) => (a[0] < b[0] ? -1 : 1)); R.nThe = L.length; R.the = L.flatMap((x) => x[1].rows || []); });
  on('mlxad', (L) => { L.sort((a, b) => (a[0] < b[0] ? -1 : 1)); R.nAd = L.length; R.ad = L.flatMap((x) => x[1].rows || []); R.adAt = (L[0] || [0, {}])[1].at || ''; });
  db.doc('mlxalias/main').onSnapshot((s) => { R.alias = s.exists ? Object.assign({}, s.data()) : {}; R.aliasDoc = !!s.exists; R.v++; if (!D) rematch(); X.schedule(); }, er('alias'));
}
/* trả về lý do chưa mở được, hoặc '' */
function block(rest) {
  if (D) return ''; if (!wfReal) return '<div class="alert">Workflow Bảng kê taxi MLX chưa kích hoạt. <a href="#workflows">Về danh sách workflow</a></div>'; if (!canUse()) return '<div class="alert warn">' + (nhap() ? 'Workflow này đang được thiết lập. Bạn sẽ nhận thông báo khi được mời.' : 'Bạn chưa được thêm vào workflow này.') + '</div>'; if (rest[0] === 'setup' && !isAdm()) return '<div class="alert warn">Chỉ người thiết lập workflow mới mở được phần này. <a href="#mlx-moi">Về workflow</a></div>'; subHeavy();
  if (['mlxkh', 'mlxls'].some((k) => loaded[k] === 'err')) return '<div class="alert err">Không đọc được dữ liệu của workflow. Tải lại trang để thử lại.</div>'; return loaded.mlxkh && loaded.mlxls ? '' : '<p class="sub">Đang tải danh sách khách…</p>';
}
const setTab = (rest) => { let t = Object.prototype.hasOwnProperty.call(SKEL, rest[0]) ? rest[0] : 'moi'; if (D && (t === 'setup' || t === 'nhan')) t = 'moi'; if (choNhan()) t = 'nhan'; if (t === 'setup') { const n = Math.min(BUOC.length, Math.max(1, +rest[1] || 1)); if (n !== W.buoc) { W.buoc = n; const h = host(); if (h) { h._t = ''; window.scrollTo(0, 0); } } } if (t !== W.tab) { W.tab = t; closePk(); } };
const MAU = ['#1E8C7A', '#3A6FD8', '#C2662D', '#7A4FD0', '#2E7D9A', '#8A5A00', '#B0365B']; // cùng màu và chữ tắt với avatar ở app.js
const avt = (u) => { const n = X.pname(u); return '<span class="av sm" style="background:' + MAU[parseInt(window.Core.hash(String(u)), 36) % 7] + '" title="' + e(n) + '">' + e(n.split(/\s+/).filter(Boolean).slice(-2).map((x) => x[0]).join('').toUpperCase() || '?') + '</span>'; };
window.MLX = {
  init(x) { X = x; acts(x.A); listen(); },
  start() { const db = caps().db; if (db) db.doc('mlxwf/main').onSnapshot((s) => { wfReal = s.exists ? Object.assign({ name: 'Bảng kê taxi MLX', status: 'active', roles: {}, admins: [] }, s.data(), { id: 'mlx' }) : null; X.schedule(); }, () => {}); },
  wf: () => wfReal, can: () => canUse(), tasks: viecCho,
  /* trang đang mở sẵn thì chỉ vẽ lại phần đổi, để không mất ô đang gõ */
  keep(rest) { if (!host() || block(rest)) return false; setTab(rest); paint(); return true; },
  view(rest) { const b = block(rest); if (b) return b; setTab(rest); setTimeout(paint, 0); return '<div id="mlxr" class="mlxr"></div>'; },
  card() {
    const w = wfReal; if (!w && !canCreate()) return ''; if (w && !canUse()) return '';
    const dr = nhap(), cn = !!w && choNhan(), P = w ? csL() : [];
/* cùng khung với thẻ workflow Hợp đồng & Bảng kê: tên, người tham gia, 4 số, một nút */
    if (w) subHeavy(); const da = w && loaded.mlxls && loaded.mlxls !== 'err' && loaded.mlxkh && loaded.mlxkh !== 'err', L = da ? Object.values(R.ls).flatMap((o) => Object.entries(o).filter(([k, v]) => k !== '_' && v).map((x) => x[1])) : [], n = (x) => (da ? N(x) : '–');
    const so = [['Khách hàng', n(da ? Object.values(R.khDocs).reduce((t, o) => t + Object.keys(o).length, 0) : 0)], ['Bảng kê đã xuất', n(L.length)], ['Chờ gửi', n(L.filter((r) => !r.m).length)], ['Đã gửi khách', n(L.filter((r) => r.m).length)]];
    const ppl = w ? [w.createdBy].concat(P.map(uidOf)).filter((u, i, a) => u && a.indexOf(u) === i) : [], cho = P.filter((p) => !uidOf(p)).length; if (ppl.length) X.needProfiles(ppl);
    return '<article class="card big" style="display:grid;grid-template-columns:minmax(0,1.4fr) minmax(0,2fr) auto;gap:20px;align-items:center;' + (w && !dr ? 'border:2px solid var(--color-border-primary,var(--color-action-theme-primary))' : '') + '"><div class="col" style="gap:4px"><div class="row" style="gap:8px"><span style="font-size:17px;line-height:24px;font-weight:700">' + e((w && w.name) || 'Bảng kê taxi MLX') + '</span>' + X.tag(!w ? 'Mẫu mới' : dr ? 'Đang thiết lập' : cn ? 'Chờ bạn nhận vai trò' : 'Đang chạy', !w ? 'info' : dr || cn ? 'warn' : 'ok') + '</div><span class="small muted">Từ mẫu xperise' + (!w ? '' : dr ? ' · dừng ở bước ' + (w.step || 1) + '/' + BUOC.length : ' · kích hoạt ' + X.dshow(w.activatedAt || w.createdAt)) + '</span>' + (w ? '<div class="row" style="gap:4px;margin-top:4px">' + ppl.slice(0, 6).map((u) => avt(u)).join('') + '<span class="small muted">' + N(ppl.length + cho) + ' người</span></div>' : '') + '</div>'
      + (w ? '<div class="g4" style="gap:8px">' + so.map(([l, v]) => '<span class="col" style="gap:0;padding:8px 10px;border-radius:10px;background:var(--color-surface-secondary)"><b style="font-size:18px;line-height:24px">' + v + '</b><span class="small muted">' + l + '</span></span>').join('') + '</div>' : '<span class="small muted">Tải file taxi lên, khớp khách, xuất và gửi bảng kê từng công ty.</span>')
      + (!w ? '<div class="row" style="gap:6px"><button class="btn" data-a="mlx-demo">Thử với dữ liệu mẫu</button><button class="btn pri" data-a="mlx-on">Bắt đầu thiết lập</button></div>' : dr ? '<a class="btn" href="#mlx-setup-' + (w.step || 1) + '">Tiếp tục thiết lập</a>' : cn ? '<a class="btn pri" href="#mlx-nhan">Nhận vai trò</a>' : '<a class="btn pri" href="#mlx-moi">Mở workflow</a>') + '</article>';
  }
};
})();
