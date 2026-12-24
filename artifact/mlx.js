/* ================= Workflow "Bảng kê taxi MLX" =================
   Giao diện và cách làm theo đúng tab MLX của Reconciliation (Chuyển đổi bảng kê · Lịch sử bảng kê · Master data khách hàng), không có bước duyệt:
   CS tải file → khớp khách, kiểm tra → xác nhận: tải về và lưu lịch sử → kiểm email người nhận → CS xác nhận thì gửi.
   Rule đọc file, khớp khách, chiết khấu, dựng Excel nằm ở mlx-core.js (sinh từ repo Reconciliation, không sửa tay). Kiểu dáng: mlx.css.
   app.js gọi vào qua window.MLX (init, start, keep, view, card, tasks, wf).
   Dữ liệu: mlxwf/main (thiết lập, người dùng) · mlxkh/<nhóm> (khách, mỗi trường là một khách) · mlxalias/main (tên trên file → khách)
            mlxad/<nhóm> (công ty trên admin: ID, tên) · mlxck/<nhóm> (bảng phân loại chiết khấu) · mlxls/<lần>-<n> (lịch sử: trường _ là thông tin lần xuất, mỗi trường còn lại là một bảng kê)
            dòng giao dịch của mỗi lần xuất: 1 tệp JSON trong assets, file Excel dựng lại từ đó.
   KHÔNG đồng bộ master data từ Admin hay Mobility. */
(function () {
'use strict';
const K = window.MlxCore; let X = null;
const XLSX_MIME = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
const nf = new Intl.NumberFormat('vi-VN'); const N = (n) => nf.format(Math.round(n || 0)); const e = (v) => X.esc(v);
const FIELDS = [['ma_khach_hang', 'Mã khách hàng', 120], ['ma_hop_dong', 'Mã hợp đồng', 120], ['ten_viet_tat', 'Tên viết tắt', 140], ['ten_cong_ty', 'Tên công ty *', 340], ['dia_chi', 'Địa chỉ', 420], ['mst', 'MST', 140], ['loai_ck', 'Chiết khấu', 250], ['email', 'Email nhận bảng kê', 260], ['email_cc', 'CC', 220]];
const HEAD = FIELDS.map((f) => f[1].replace(' *', '')); const FK = FIELDS.map((f) => f[0]);
const KH_DOC = 200, CK_DOC = 500, AD_DOC = 800, IT_DOC = 100, SHOW_MAX = 200;

/* ---------- kho dữ liệu: thật (db) hoặc thử (trong bộ nhớ, không lưu, không gửi email thật) ---------- */
const blank = () => ({ khDocs: {}, alias: {}, ck: [], ad: [], ls: {}, blobs: {}, v: 1 });
const R = blank(); let D = null, wfReal = null, heavy = 0; const loaded = {};
const st = () => D || R; const caps = () => X.caps();
const W = { v: 1 }; const fresh = () => Object.assign(W, { items: [], per: null, busy: '', msg: null, v: W.v + 1, nk: null, tab: 'moi', hist: { ky: '', q: '', nhom: '', sel: new Set(), msg: null }, mail: null, stop: 0 });
const G = {}; const freshG = () => Object.assign(G, { rows: null, base: null, q: '', ck: '', data: '', sort: 0, msg: null, up: null, ckMsg: '', ckErr: '', saving: false, t: 0, keep: {}, src: 0 });
fresh(); freshG();
const touch = () => { st().v++; W.v++; };
const canUse = () => { const w = wfReal; return !!w && (X.realAdmin(w) && !X.S.asUid || X.inRole(w, 'cs')); };
const isAdm = () => !!wfReal && X.isAdmin(wfReal);
const canCreate = () => !!(X.S.owner || X.S.wfs.some((w) => X.isAdmin(w)));

const memo = {}; const cached = (k, key, f) => { const m = memo[k]; if (m && m.key === key) return m.val; const val = f(); memo[k] = { key, val }; return val; };
const sk = () => (D ? 'd' : 'r') + st().v;
const khs = () => cached('kh', sk(), () => Object.entries(st().khDocs).flatMap(([doc, o]) => Object.entries(o).map(([id, c]) => Object.assign({ ad: '', email: '', email_cc: '', loai_ck: '', chiet_khau: 0 }, c, { id, _doc: doc }))).sort((a, b) => a.ten_cong_ty.localeCompare(b.ten_cong_ty, 'vi') || (a.id < b.id ? -1 : 1)));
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
  else if (nk.length >= 6) { const w = ' ' + nk + ' '; let b = null; ix.all.forEach((a) => { if (a.k.length >= 6 && (w.includes(' ' + a.k + ' ') || (' ' + a.k + ' ').includes(w)) && (!b || Math.abs(a.k.length - nk.length) < Math.abs(b.k.length - nk.length))) b = a; }); if (b) o = { k: 'duyet', a: b }; }
  ix.memo.set(name, o); return o;
}
const adOf = (c) => { if (!hasAd()) return { k: '', a: null }; if (c.ad === '-') return { k: 'khong', a: null }; const a = c.ad && adIx().id.get(c.ad); return a ? { k: 'ok', a } : adByName(c.ten_cong_ty); };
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
const recs = () => cached('recs', sk(), () => Object.entries(st().ls).flatMap(([doc, o]) => Object.entries(o).filter(([k, v]) => k !== '_' && v).map(([id, v]) => Object.assign({}, v, { id, doc, at: o._.at, by: o._.by, blob: o._.blob }))));
const recOf = (id) => recs().find((r) => r.id === id);

/* ---------- ghi dữ liệu ---------- */
const strip = (c) => { const o = {}; FK.forEach((k) => { o[k] = String(c[k] == null ? '' : c[k]).trim(); }); o.ad = c.ad || ''; return o; };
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
const BAC = { XPAY: 0, CMS: 1, BE: 2 };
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
      g.files.sort((a, b) => (BAC[a.parsed.source] || 0) - (BAC[b.parsed.source] || 0)); // XPAY, CMS, Be; trong mỗi nguồn giữ thứ tự tải lên
      g.rows = g.files.flatMap((f) => f.parsed.rows); g.sources = g.files.flatMap((f) => f.parsed.rows.map(() => f.parsed.source));
      g.ck = ckFor(by.get(g.customerId)); g.disc = K.computeDiscount(g.rows.map((r) => r.soTien || 0), g.ck.rule, 0);
      g.total = g.files.reduce((n, f) => n + f.parsed.total, 0); g.zero = g.files.reduce((n, f) => n + f.parsed.zeroRows, 0);
      g.hash = g.files.map((f) => f.hash || '').sort().join('+');
      const c0 = by.get(g.customerId), ao = adOf(c0), fa = g.files.filter((f) => f.parsed.source !== 'CMS').map((f) => adByName(f.parsed.companyFromFile)).find((x) => x.k === 'ok'); g.sys = g.files.some((f) => f.parsed.source !== 'CMS');
      g.adk = ao.k; g.a = ao.k === 'ok' ? ao.a : null; if (hasAd() && !g.a && c0.ad !== '-' && fa) { g.a = fa.a; g.adk = 'ok'; g.adLink = true; } g.goiy = g.adk === 'duyet' ? ao.a : null; g.lechAd = !!(fa && g.a && fa.a.id !== g.a.id) && fa.a; g.ten = named(c0, g.a);
      const ky = K.periodToKy(g.period), ids = (dup.get(g.customerId) || {}).ids || [g.customerId];
      const same = old.filter((o) => ids.includes(o.c) && o.ky === ky); const eq = same.find((o) => o.hash === g.hash);
      g.kind = eq ? { type: 'duplicate', reason: 'Đã xử lý ngày ' + dmy(eq.at) + ' (' + eq.file + ')' } : same.length ? { type: 'replace', old: same } : { type: 'new' };
    }
    const groups = [...map.values()]; const gr = (uid) => map.get(gOf.get(uid)); const kindOf = (uid) => (gr(uid) || {}).kind;
    const boQua = (it) => trung.has(it.uid) || (kindOf(it.uid) || {}).type === 'duplicate';
    const xuat = groups.filter((g) => g.kind.type !== 'duplicate'); const active = W.items.filter((i) => !boQua(i)); const ready = active.filter((i) => i.status === 'ready');
    const khop = (i) => i.customerId && by.has(i.customerId); const all = W.items.filter((i) => i.status === 'ready' && i.parsed); const sum = (l) => l.reduce((n, i) => n + i.parsed.total, 0);
    const chua = all.filter((i) => !boQua(i) && !khop(i)), daXl = all.filter(boQua); const la = (g) => !!(g && g.ck.rule && g.ck.rule.kind === 'UNKNOWN'); const ck0 = (g) => !!g && !g.ck.rule && g.disc.discount === 0;
    const rank = (it) => { if (it.status === 'error') return 0; if (it.status !== 'ready') return 4; const g = gr(it.uid); if (!khop(it) || la(g) || (g && g.goiy && !boQua(it))) return 0; if (boQua(it)) return 4; if (ck0(g)) return 1; if (g && dup.has(g.customerId)) return 2; return 3; };
    const blocking = active.filter((i) => i.status !== 'ready' || !khop(i)).length, ckLa = xuat.filter(la), duyet = xuat.filter((g) => g.goiy);
    return { groups, gr, trung, boQua, xuat, active, ready, matched: ready.filter(khop), la, ck0, rank, blocking, ckLa, duyet, rieng: xuat.filter((g) => g.adk === 'khong').length, chua, chuaT: sum(chua), daXl, daXlT: sum(daXl), fileT: sum(all), ckChua: xuat.filter((g) => !g.ck.rule).length,
      rows: xuat.reduce((n, g) => n + g.rows.length, 0), total: xuat.reduce((n, g) => n + g.total, 0), disc: xuat.reduce((n, g) => n + g.disc.discount, 0), zero: xuat.reduce((n, g) => n + g.zero, 0),
      nDup: new Set(xuat.filter((g) => dup.has(g.customerId)).map((g) => g.customerId)).size, can: xuat.length > 0 && !blocking && !ckLa.length && !duyet.length && !W.busy };
  });
}
const aliasHit = (p) => { const a = st().alias[K.aliasKey(p.companyFromFile)]; return a && khMap().has(a.c) ? a.c : ''; };
/* chắc chắn (MST, mã, đúng tên) thì tự nhận; tên chỉ gần giống thì gợi ý để CS chọn, tránh nhầm chi nhánh với công ty mẹ */
const bare = (n) => K.companyKey(String(n || '').replace(/^\s*[A-Za-z0-9]{2,12}\s*[-–_]\s*/, '')); const nkIx = () => cached('nkix', sk(), () => { const m = new Map(); khs().forEach((c) => { const k = K.nameKey(c.ten_cong_ty); if (k) (m.get(k) || m.set(k, []).get(k)).push(c); }); return m; });
function autoMatch(p) {
  const a = aliasHit(p); if (a) return { customerId: a, goiy: '' }; const ten = p.companyFromFile;
  if (p.source !== 'CMS' && hasAd()) { const o = adByName(ten), L = o.k === 'ok' && khByAd().get(o.a.id); if (L && L.length) return { customerId: K.bestOf(L).id, goiy: '' }; } // XPAY, Be lấy tên từ admin
  const m = K.matchCustomer(K.hintsFromFile(p), khs()), mst = digits(p.mstFromFile), code = K.companyKey(p.codeFromFile), nm = [K.companyKey(ten), bare(ten)];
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
      const buf = await list[i].arrayBuffer(); const hash = await sha(buf); const p = await K.parseRawFile(EJ, list[i].name, buf);
      if (p.parts) { // file master: mỗi công ty = 1 file raw riêng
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
  if (name) { const k = K.aliasKey(name), had = st().alias[k], m = K.matchCustomer(K.hintsFromFile(it.parsed), khs()); W.items.forEach((x) => { if (x.status === 'ready' && K.aliasKey(x.parsed.companyFromFile) === k) x.customerId = cid; }); W.v++; paint(); if (!(m && m.id === cid && !had)) await putAlias([[name, cid]]); }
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
const buildOne = async (o) => K.buildStatement(await X.loadExcelJS(), o);
async function buildRec(r) { const b = await loadBlob(r.blob); const fs = r.fi.map((i) => b.files[i]); const rows = fs.flatMap((f) => f.rows); return buildOne({ customer: b.kh[r.c], period: K.inputToPeriod(r.ky), rows, sources: fs.flatMap((f) => f.rows.map(() => f.source)), discount: K.computeDiscount(rows.map((x) => x.soTien || 0), r.raw ? K.parseRule(r.raw) : null, 0) }); }
let zipP = null; const loadZip = () => zipP || (zipP = new Promise((res, rej) => { if (window.JSZip) return res(window.JSZip); const s = document.createElement('script'); s.src = 'https://cdnjs.cloudflare.com/ajax/libs/jszip/3.10.1/jszip.min.js'; s.onload = () => res(window.JSZip); s.onerror = () => { zipP = null; rej(new Error('không tải được thư viện nén ZIP')); }; document.head.appendChild(s); }));
async function saveFile(name, data) { const d = caps().downloads; if (!d) throw new Error('trang này chưa được phép tải file'); try { await d.save({ filename: name, data }); return true; } catch (err) { if (err && err.code === 'declined') return false; throw new Error((err && (err.message || err.code)) || 'bị từ chối'); } }
async function saveMany(outs, zipName) { // outs: [{fileName, buffer}]
  if (outs.length === 1) return saveFile(outs[0].fileName, new Blob([outs[0].buffer], { type: XLSX_MIME }));
  const Z = new (await loadZip())(), seen = new Map(); outs.forEach((o) => { const f = (o.dir || '') + o.fileName, n = seen.get(f) || 0; seen.set(f, n + 1); Z.file(n ? f.replace(/\.xlsx$/i, ' (' + (n + 1) + ').xlsx') : f, o.buffer); });
  return saveFile(zipName, await Z.generateAsync({ type: 'blob' }));
}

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
      its.push([X.rid(), { c: c.id, ad, ten, vt: c.ten_viet_tat, ky: K.periodToKy(g.period), file: out.fileName, src: src.length > 400 ? src.slice(0, 400) + '…' : src, hash: g.hash, n: g.rows.length, total: out.total, pay: out.payable, raw: g.ck.rule ? g.ck.rule.raw : '', fi: g.files.map((f) => idx.get(f.uid)), m: null }]);
      if (g.kind.type === 'replace') g.kind.old.forEach((o) => { oldIds[o.id] = null; });
    }
    let fillMsg = ''; if (fill.size) { const nf1 = [...fill.values()].filter((c) => { const o = by.get(c.id); return o.mst !== c.mst || o.dia_chi !== c.dia_chi; }).length; try { await putKh([...fill.values()]); if (nf1) fillMsg = ' Đã bổ sung MST / địa chỉ còn thiếu cho ' + nf1 + ' khách vào master data (lấy từ file CMS).'; } catch (err) { fillMsg = ' Chưa bổ sung được MST / địa chỉ vào master data.'; } }
    let blob = 'demo' + X.rid(); if (!D) blob = (await caps().assets.upload(new Blob([JSON.stringify({ v: 2, kh, files: files.map((f) => ({ source: f.source, rows: f.rows.map(enc) })) })], { type: 'application/json' }))).id; st().blobs[blob] = { kh, files };
    const run = X.rid(), info = { at: X.nowISO(), by: (X.S.me && X.S.me.id) || null, blob };
    for (let i = 0; i < its.length; i += IT_DOC) { const d = Object.assign({ _: info }, Object.fromEntries(its.slice(i, i + IT_DOC))), key = run + '-' + i / IT_DOC; if (!D) await X.save('mlxls/' + key, d); st().ls = Object.assign({}, st().ls, { [key]: d }); saved += Object.keys(d).length - 1; }
    if (Object.keys(oldIds).length) await patchRecs(oldIds); touch();
    const kys = [...new Set(its.map((i) => i[1].ky))]; const gone = new Set(C.xuat.flatMap((g) => g.files.map((f) => f.uid))); W.items = W.items.filter((i) => !gone.has(i.uid) && !C.boQua(i)); W.v++;
    if (!D) X.logEv('mlx', 'xuất bảng kê MLX', its.length + ' bảng kê ' + kys.map(K.kyShort).join(', '), run);
    openMail(its.map((i) => i[0]), 'moi'); const kt = kys.map(K.kyLabel).join(', ');
    const dir = thuMuc(outs); outs.forEach((o) => { o.dir = dir(o); });
    try { const ok = await saveMany(outs, 'Bang_ke_MLX_' + (kys.length === 1 ? K.kyShort(kys[0]) : X.nowISO().slice(0, 10)) + '.zip'); W.msg = ok ? ['ok', 'Đã tải ' + outs.length + ' bảng kê và lưu vào Lịch sử bảng kê (' + kt + ').' + fillMsg] : ['err', 'Đã lưu ' + outs.length + ' bảng kê vào Lịch sử (' + kt + ') nhưng bạn chưa nhận file. Vào Lịch sử bảng kê để tải lại.' + fillMsg]; } catch (err) { W.msg = ['err', 'Đã lưu ' + outs.length + ' bảng kê vào Lịch sử (' + kt + ') nhưng chưa tải được file: ' + err.message + '. Vào Lịch sử bảng kê để tải lại.' + fillMsg]; }
  } catch (err) { console.error(err); W.msg = ['err', 'Lỗi khi tạo file: ' + ((err && err.message) || err) + (saved ? '. Đã lưu ' + saved + ' bảng kê vào lịch sử.' : '')]; }
  finally { W.busy = ''; W.v++; paint(); const m = document.getElementById('m-mailcard'); if (m && W.mail) m.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); }
}

/* ---------- gửi email ---------- */
const digits = (v) => String(v || '').replace(/\D/g, '');
/* email nhận: cột Email trong master data (kể cả dòng trùng của cùng khách); chưa có thì lấy danh bạ hợp đồng trong Dataroom cùng MST hoặc cùng tên */
function mailOf(r) {
  const ids = (dupRep().get(r.c) || {}).ids || [r.c]; const L = [r.c].concat(ids).map((i) => khMap().get(i)).filter(Boolean).concat((r.ad && khByAd().get(r.ad)) || []); const c = L.find((x) => x.email.trim()); if (c) return { to: c.email, cc: c.email_cc, src: 'Master data' };
  const mst = digits((L[0] || {}).mst), nk = K.companyKey(r.ten); const ct = (X.S.cts || []).find((x) => X.ctContacts(x).to.length && ((mst && digits((((x.params || {}).mst) || {}).v) === mst) || (nk && K.companyKey((((x.params || {}).ten) || {}).v || '') === nk)));
  if (ct) { const k = X.ctContacts(ct); return { to: k.to.join(', '), cc: k.cc.join(', '), src: 'Hợp đồng trong Dataroom' }; } return { to: '', cc: '', src: '' };
}
const badMail = (v) => X.mailList(v).filter((x) => !X.EMAIL_RE.test(x));
function openMail(ids, at) { const to = {}, cc = {}, src = {}, sel = new Set(); ids.forEach((id) => { const r = recOf(id); if (!r) return; const m = r.m ? { to: r.m.to, cc: r.m.cc, src: '' } : mailOf(r); to[id] = m.to; cc[id] = m.cc; src[id] = m.src; if (!r.m && X.mailList(m.to).length && !badMail(m.to).length) sel.add(id); }); W.mail = { at, ids: ids.filter((id) => id in to), to, cc, src, sel, err: {}, busy: '', keep: true, msg: null }; const gs = new Set(W.mail.ids.map((id) => nhomOf(recOf(id)))); W.mail.grp = gs.size > 1 ? (gs.has('ad') ? 'ad' : [...gs][0]) : 'all'; }
const inGrp = (r) => W.mail.grp === 'all' || nhomOf(r) === W.mail.grp; // mỗi nhóm khách gửi một lượt riêng
const mailS = (r) => { const p = K.inputToPeriod(r.ky); return { customerName: r.ten, from: p.year + '-' + String(p.month).padStart(2, '0') + '-01' }; };
function preMail(id) {
  const r = recOf(id), M = W.mail; if (!r || !M) return; const s = mailS(r); const line = (l, v) => '<div class="row small" style="gap:8px"><b style="min-width:72px">' + l + '</b><span style="flex:1">' + e(v || 'chưa có') + '</span></div>';
  X.modal('<h2>Xem trước email</h2><div class="col" style="gap:6px">' + line('Gửi tới', M.to[id]) + (M.cc[id] ? line('CC', M.cc[id]) : '') + line('Tiêu đề', X.mailSubj(s)) + line('Đính kèm', r.file) + '</div><iframe title="Xem trước email" style="width:100%;height:min(520px,calc(100vh - 300px));min-height:280px;border:1px solid var(--color-border-secondary);border-radius:8px;background:#f5f5f5" srcdoc="' + e(X.mailHtml(s)) + '"></iframe><div class="row"><button class="btn pri sp" data-m="close">Đóng</button></div>');
}
function askSend() {
  const M = W.mail; if (!M || M.busy) return; const L = M.ids.filter((id) => M.sel.has(id)).map(recOf).filter((r) => r && inGrp(r)); if (!L.length) return;
  const no = L.filter((r) => !X.mailList(M.to[r.id]).length), bad = L.flatMap((r) => badMail(M.to[r.id]).concat(badMail(M.cc[r.id]))); if (no.length) return X.toast('Còn ' + no.length + ' khách chưa có email nhận'); if (bad.length) return X.toast('Email chưa hợp lệ: ' + bad.slice(0, 3).join(', '));
  const again = L.filter((r) => r.m).length;
  X.modal('<h2>Gửi ' + N(L.length) + ' email bảng kê cho khách?</h2>' + (D ? '<div class="alert info small">Đang thử với dữ liệu mẫu: không gửi email thật.</div>' : '<span class="small muted">Gửi từ hộp Gmail của bạn, mỗi khách một email kèm đúng file Excel của khách đó. Gửi rồi không thu hồi được.</span>') + (again ? '<div class="alert warn small">' + again + ' bảng kê đã gửi trước đó, sẽ gửi lại.</div>' : '') + '<div class="tw" style="max-height:44vh;overflow:auto"><table class="mini"><thead><tr><th>Khách</th><th>Gửi tới</th><th>CC</th></tr></thead><tbody>' + L.map((r) => '<tr><td>' + e(r.ten) + '</td><td>' + e(X.mailList(M.to[r.id]).join(', ')) + '</td><td>' + e(X.mailList(M.cc[r.id]).join(', ')) + '</td></tr>').join('') + '</tbody></table></div><div class="row"><button class="btn" data-m="close">Huỷ</button><button class="btn pri sp" data-m="ok">Xác nhận gửi</button></div>', (a, m, close) => { if (a === 'ok') { close(); sendAll(L.map((r) => r.id)); } });
}
async function sendAll(ids) {
  const M = W.mail; if (M.busy) return; let mcp = null; W.stop = 0; M.msg = null; M.err = {};
  M.busy = 'Đang chuẩn bị…'; paint(); let ok = 0, fail = 0, stopped = '';
  try {
    if (!D) { try { mcp = await window.claude.use('mcp'); } catch (err) { mcp = null; } if (!mcp) { stopped = 'Trang chưa dùng được Gmail. Kết nối Gmail trong claude.ai rồi mở lại trang.'; return; } }
    if (M.keep) { const ch = []; ids.forEach((id) => { const r = recOf(id), c = khMap().get((dupRep().get(r.c) || {}).rep || r.c); const to = X.mailList(M.to[id]).join(', '), cc = X.mailList(M.cc[id]).join(', '); if (c && (c.email !== to || c.email_cc !== cc)) ch.push(Object.assign({}, c, { email: to, email_cc: cc })); }); if (ch.length) { try { await putKh(ch); } catch (err) { /* save đã báo */ } } }
    const lg = D ? null : await X.mailLogoB64();
    for (let i = 0; i < ids.length; i++) {
      if (W.stop) { stopped = 'Đã dừng theo yêu cầu.'; break; } const id = ids[i], r = recOf(id); if (!r) continue; M.busy = 'Đang gửi ' + (i + 1) + '/' + ids.length + '…'; paint();
      const to = X.mailList(M.to[id]), cc = X.mailList(M.cc[id]), s = mailS(r), subject = X.mailSubj(s); let res = {};
      try {
        const o = await buildRec(r);
        if (D) await new Promise((q) => setTimeout(q, 250)); else {
          let html = X.mailHtml(s); if (lg) html = html.split('src="' + X.MAIL_LOGO + '"').join('src="cid:att1"');
          const input = { to, subject, htmlBody: html, body: X.mailPlain(s), attachments: [{ content: await X.b64buf(new Blob([o.buffer])), filename: r.file, mimeType: XLSX_MIME }].concat(lg ? [{ content: lg, filename: 'xperise-logo.png', mimeType: 'image/png', inline: true }] : []) }; if (cc.length) input.cc = cc;
          const q = await mcp.callTool('Gmail', 'send_message', input); if (q && q.isError) throw new Error('Gmail từ chối gửi'); res = (q && q.payload) || q || {};
        }
      } catch (err) {
        const c = String((err && err.code) || ''); fail++; M.err[id] = (err && err.message) || c || 'lỗi';
        if (c === 'server_not_connected') { stopped = 'Chưa kết nối Gmail trên claude.ai. Kết nối rồi thử lại.'; break; } if (/denied|consent|permission|declined/i.test(c)) { stopped = 'Bạn chưa cho phép trang gửi email qua Gmail.'; break; } continue;
      }
      ok++; M.sel.delete(id); const { doc, at, by, blob, id: _i, ...keep } = recOf(id) || r;
      try { await patchRecs({ [id]: Object.assign(keep, { m: { at: X.nowISO(), by: (X.S.me && X.S.me.id) || null, to: to.join(', '), cc: cc.join(', '), id: String(res.id || '') } }) }); if (!D) X.logEv('mlx', 'gửi email bảng kê MLX', r.ten + ' ' + K.kyShort(r.ky) + ' tới ' + to.join(', '), id); }
      catch (err) { stopped = 'Email cho ' + r.ten + ' đã gửi nhưng chưa ghi được vào lịch sử. Đừng gửi lại khách này; tải lại trang rồi gửi tiếp các khách còn lại.'; break; }
    }
  } finally { M.busy = ''; M.msg = [fail || stopped ? 'err' : 'ok', (ok ? 'Đã gửi ' + ok + ' email' + (D ? ' (chạy thử, không gửi thật)' : '') + '. ' : '') + (fail ? fail + ' email chưa gửi được. ' : '') + stopped]; paint(); }
}
function mailCard() {
  const M = W.mail; if (!M || M.at !== W.tab) return ''; const L0 = M.ids.map(recOf).filter(Boolean); if (!L0.length) return ''; const L = L0.filter(inGrp); const sent = L.filter((r) => r.m).length, no = L.filter((r) => !X.mailList(M.to[r.id]).length && !r.m).length, n = L.filter((r) => M.sel.has(r.id)).length; const dis = M.busy ? ' disabled' : ''; const all = L.filter((r) => !r.m);
  return '<div class="m-card m-mail" id="m-mailcard"><div class="m-cardHead"><div><div class="m-eyebrow">' + (M.at === 'moi' ? 'Bước 3' : 'Gửi email') + '</div><h2 class="m-title">Gửi bảng kê cho khách</h2><div class="m-note">Kiểm tra email người nhận, bỏ chọn khách chưa muốn gửi, rồi bấm gửi. Mỗi khách nhận một email kèm file bảng kê của mình.</div></div><div class="m-row">'
    + (sent ? '<span class="m-chip m-chipOk">Đã gửi ' + sent + '/' + L.length + '</span>' : '') + (no ? '<span class="m-chip m-chipErr">' + no + ' khách chưa có email</span>' : '') + (M.busy ? '<button class="m-btn" data-a="mlx-stop">Dừng</button>' : '<button class="m-btn" data-a="mlx-mclose">Để sau</button>') + '<button class="m-btn m-btnPrimary" data-a="mlx-send"' + (n && !M.busy ? '' : ' disabled') + '>' + (M.busy || 'Gửi email' + (n ? ' (' + n + ')' : '')) + '</button></div></div>'
    + (M.msg ? '<div class="m-banner ' + (M.msg[0] === 'ok' ? 'm-bannerOk' : 'm-bannerErr') + '" style="margin-bottom:12px">' + e(M.msg[1]) + '</div>' : '')
    + (M.grp !== 'all' ? '<div class="m-periodChips" style="margin-bottom:12px">' + ['ad', 'rieng', ''].map((g) => [g, L0.filter((r) => nhomOf(r) === g)]).filter((x) => x[1].length).map(([g, l]) => '<button class="m-periodChip' + (g === M.grp ? ' m-periodChipActive' : '') + '" data-a="mlx-mgrp" data-v="' + g + '"' + dis + '><span>' + (NHOM[g] || 'Chưa phân loại') + '</span><span class="m-periodCount">' + l.length + ' khách' + (l.some((r) => r.m) ? ' · đã gửi ' + l.filter((r) => r.m).length : '') + '</span></button>').join('') + '</div>' : '')
    + '<div class="m-tableWrap"><table class="m-table"><thead><tr><th style="width:36px"><input type="checkbox" data-x="mall" aria-label="Chọn tất cả khách chưa gửi"' + (all.length && all.every((r) => M.sel.has(r.id)) ? ' checked' : '') + dis + '></th><th>Khách hàng · file đính kèm</th><th style="text-align:right">Thanh toán</th><th style="min-width:220px">Gửi tới</th><th style="min-width:200px">CC</th><th>Trạng thái</th><th></th></tr></thead><tbody>'
    + L.map((r) => { const bad = badMail(M.to[r.id]).concat(badMail(M.cc[r.id])); return '<tr><td><input type="checkbox" data-x="msel" data-id="' + r.id + '" data-f="ms' + r.id + '" aria-label="Chọn ' + e(r.ten) + '"' + (M.sel.has(r.id) ? ' checked' : '') + dis + '></td><td style="min-width:200px"><div style="font-weight:600">' + e(r.ten) + '</div><div class="m-note">' + K.kyLabel(r.ky) + ' · ' + e(r.file) + '</div></td><td class="m-num">' + N(r.pay) + '</td>'
      + '<td><input type="text" class="m-input" data-x="mto" data-id="' + r.id + '" data-f="mt' + r.id + '" value="' + e(M.to[r.id]) + '" placeholder="Nhập email khách" aria-label="Gửi tới ' + e(r.ten) + '"' + dis + '>' + (bad.length ? '<div class="m-note" style="color:var(--critical)">Chưa hợp lệ: ' + e(bad.join(', ')) + '</div>' : M.src[r.id] ? '<div class="m-note">' + M.src[r.id] + '</div>' : '') + '</td><td><input type="text" class="m-input" data-x="mcc" data-id="' + r.id + '" data-f="mc' + r.id + '" value="' + e(M.cc[r.id]) + '" aria-label="CC ' + e(r.ten) + '"' + dis + '></td>'
      + '<td>' + (r.m ? '<span class="m-chip m-chipOk">Đã gửi</span><div class="m-note">' + X.tshow(r.m.at) + '</div>' : M.err[r.id] ? '<span class="m-chip m-chipErr">Lỗi gửi</span><div class="m-note">' + e(M.err[r.id]) + '</div>' : X.mailList(M.to[r.id]).length ? '<span class="m-chip">Chờ gửi</span>' : '<span class="m-chip m-chipErr">Chưa có email</span>') + '</td><td><button class="m-linkBtn" data-a="mlx-mpre" data-id="' + r.id + '">Xem email</button></td></tr>'; }).join('')
    + '</tbody></table></div><label class="m-row" style="margin-top:10px;font-size:12px"><input type="checkbox" data-x="mkeep"' + (M.keep ? ' checked' : '') + dis + '> Lưu email vào master data để kỳ sau tự điền</label></div>';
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
  moi: () => '<div class="m-page">' + reg('kpi', 'm-kpis') + '<div class="m-card">' + reg('up') + '</div><div class="m-card">' + reg('rhead') + reg('rmsg') + reg('rtab') + '</div>' + reg('mail') + '</div>',
  lichsu: () => '<div class="m-page">' + reg('hper', 'm-card') + reg('hkpi', 'm-kpis') + reg('mail') + '<div class="m-card" data-hcard>' + reg('hhead') + reg('hmsg') + reg('htab') + '</div></div>',
  khach: () => '<div class="m-page">' + reg('gad', 'm-card') + reg('gck', 'm-card') + '<div class="m-card">' + reg('ghead') + reg('gmsg') + '<div class="m-tableWrap" style="max-height:70vh;overflow:auto">' + reg('gtab') + '</div></div></div>'
};
function paint() {
  const h = host(); if (!h) return; const t = W.tab;
  if (h._t !== t) { h._t = t; h.innerHTML = reg('nav') + SKEL[t](); }
  put('nav', (D ? '<div class="m-demo"><span style="flex:1"><b>Đang thử với dữ liệu mẫu.</b> Khách và số tiền là giả, không lưu vào hệ thống, không gửi email thật.</span><button class="m-btn" data-a="mlx-demo-x">Thoát chế độ thử</button></div>' : '')
    + '<nav class="m-subnav">' + TABS.map(([k, l]) => '<a href="#mlx-' + k + '" class="m-subtab' + (k === t ? ' m-subtabActive' : '') + '"' + (k === t ? ' aria-current="page"' : '') + '>' + l + '</a>').join('') + '<span class="m-end">' + (!D ? '<button class="m-iconBtn" data-a="mlx-demo">Dữ liệu mẫu</button>' : '') + (!D && isAdm() ? '<button class="m-iconBtn" data-a="mlx-people">Người dùng</button>' : '') + '<a class="m-iconBtn" style="display:inline-flex;align-items:center;text-decoration:none" href="#workflows">Tất cả workflow</a></span></nav>');
  ({ moi: pConv, lichsu: pHist, khach: pGrid })[t](); put('mail', mailCard());
}
const kpi = (l, n, s) => '<div class="m-kpi m-card" style="padding:14px 16px"><div class="m-kpiLabel">' + l + '</div><div class="m-kpiNum">' + n + '</div>' + s + '</div>'; const sub = (h, st1) => '<div class="m-kpiSub"' + (st1 ? ' style="' + st1 + '"' : '') + '>' + h + '</div>';
const banner = (m, extra) => (m ? '<div class="m-banner ' + (m[0] === 'ok' ? 'm-bannerOk' : 'm-bannerErr') + '" style="margin-bottom:12px' + (extra || '') + '">' + e(m[1]) + '</div>' : '');
const nhan = (c) => { const ma = c.ma_hop_dong.trim() || c.ma_khach_hang.trim() || c.ten_viet_tat.trim(); return ma ? ma + ' — ' + c.ten_cong_ty : c.ten_cong_ty; };

function pConv() {
  const C = calc(), by = khMap(), dup = dupRep(); const nS = (s) => C.active.filter((i) => i.parsed && i.parsed.source === s).length, bo = W.items.length - C.active.length, dis = W.busy ? ' disabled' : '';
  put('kpi', kpi('File đã tải lên', C.active.length, sub(nS('XPAY') + ' XPAY · ' + nS('CMS') + ' CMS · ' + nS('BE') + ' Be' + (bo ? ' · bỏ qua ' + bo : ''))) + kpi('Bảng kê sẽ xuất', C.xuat.length, sub('đã khớp ' + C.matched.length + '/' + C.ready.length + ' file · master data ' + khs().length + ' khách')) + kpi('Tổng giao dịch', N(C.rows), sub('gộp cả XPAY, CMS và Be' + (C.zero ? ' · đã bỏ ' + C.zero + ' dòng 0đ' : '')))
    + kpi('Tổng số tiền', N(C.total), sub('trước chiết khấu, đã gồm VAT · chỉ tính bảng kê sẽ xuất') + (C.disc > 0 ? sub('Chiết khấu (tính trên tổng 3 nguồn): <b>' + N(C.disc) + '</b>' + (C.ckChua ? ' · ' + C.ckChua + ' khách chưa có loại CK, tính 0%' : ''), 'margin-top:4px') : '') + (C.fileT > C.total ? sub('Tổng file đã tải: <b>' + N(C.fileT) + '</b>' + (C.chuaT > 0 ? '<br><span style="color:var(--critical)">Chưa khớp khách: <b>' + N(C.chuaT) + '</b> (' + C.chua.length + ' dòng) — chọn khách để tính vào</span>' : '') + (C.daXlT > 0 ? '<br>Đã xử lý trước / trùng: ' + N(C.daXlT) + ' (' + C.daXl.length + ' dòng, bỏ qua)' : ''), 'margin-top:4px;line-height:1.5') : '')));
  put('up', '<div class="m-cardHead"><div><div class="m-eyebrow">Bước 1</div><h2 class="m-title">Tải lên file XPAY, CMS và Be</h2></div><div class="m-row"><label class="m-label" for="m-per">Kỳ mặc định</label><input type="month" id="m-per" class="m-input" data-x="per" data-f="per" value="' + K.periodToInput(defPer()) + '"><span class="m-note">Dùng khi file không cho biết kỳ</span></div></div>'
    + '<label class="m-drop" data-mdrop="raw" style="display:block"><div class="m-dropTitle">Kéo thả file raw XPAY, file master (nhiều công ty), bảng kê CMS và bảng kê Be vào đây hoặc bấm để chọn</div><div class="m-note" style="margin-top:4px">Hệ thống tự nhận loại file, khớp khách theo tên công ty / mã hợp đồng / MST, rồi gộp giao dịch của cùng một khách trong cùng một kỳ vào <b>một bảng kê</b>. Dòng 0đ và file đã xử lý trước đó được bỏ qua.<br><b>File master</b> (raw XPAY có cột <b>Công ty</b>): tự tách thành từng công ty, mỗi công ty một bảng kê đã format; kỳ tính theo ngày đi thực tế (26 → 25). Chỉ bỏ giao dịch có đơn vị phát sinh là Cygnus.</div><input type="file" accept=".xlsx" multiple class="sr" data-x="raw"></label>'
    + (!khs().length ? '<div class="m-banner m-bannerErr" style="margin-top:12px">Master data đang trống nên chưa khớp được khách. Vào <a href="#mlx-khach">Master data khách hàng</a>, bấm Upload file và chọn file tải từ nút “Tải template” bên tab MLX cũ.</div>' : '') + (!hasAd() ? '<div class="m-banner m-bannerErr" style="margin-top:12px">Chưa có danh sách công ty trên admin nên tên file đang theo master data và chưa tách được nhóm gửi riêng. <button class="m-iconBtn m-ul" data-a="mlx-adload"' + (G.adBusy ? ' disabled' : '') + '>' + (G.adBusy ? 'Đang lấy…' : 'Lấy từ admin') + '</button></div>' : '') + (G.adMsg && G.adMsg[0] === 'err' ? banner(G.adMsg, ';margin-top:12px') : ''));
  put('rhead', '<div class="m-cardHead"><div><div class="m-eyebrow">Bước 2</div><h2 class="m-title">Kiểm tra &amp; xác nhận</h2><div class="m-note">Bảng kê tải về được lưu tự động vào <a href="#mlx-lichsu">Lịch sử bảng kê</a></div></div><div class="m-row">' + (C.blocking ? '<span class="m-chip m-chipErr">' + C.blocking + ' file cần xử lý</span>' : '') + (C.nDup ? '<span class="m-chip m-chipWarn">' + C.nDup + ' khách bị trùng trong master data — đã gộp 1 bảng kê/khách</span>' : '') + (C.duyet.length ? '<span class="m-chip m-chipErr">' + C.duyet.length + ' khách cần xác nhận tên trên admin</span>' : '') + (C.rieng ? '<span class="m-chip">' + C.rieng + ' khách gửi riêng</span>' : '') + (C.ckLa.length ? '<span class="m-chip m-chipWarn">' + C.ckLa.length + ' khách thuộc rule khác — cần define</span>' : '')
    + '<button class="m-btn" data-a="mlx-clear"' + (W.items.length && !W.busy ? '' : ' disabled') + '>Xoá tất cả</button><button class="m-btn m-btnPrimary" data-a="mlx-confirm"' + (C.can ? '' : ' disabled') + '>' + (W.busy || 'Xác nhận &amp; tải bảng kê' + (C.xuat.length ? ' (' + C.xuat.length + ')' : '')) + '</button></div></div>');
  put('rmsg', banner(W.msg));
  const nhomTd = (g) => (!g || !g.adk ? '' : g.goiy ? '<div class="m-note" style="color:var(--critical)">Trên admin có phải “' + e(g.goiy.ten) + '”? <button class="m-linkBtn" data-a="mlx-adyes" data-id="' + g.customerId + '" data-v="' + g.goiy.id + '">Đúng</button><button class="m-linkBtn" data-a="mlx-adyes" data-id="' + g.customerId + '" data-v="-">Không phải</button></div>' : g.a ? '<div class="m-note">Có trên admin</div>' + (g.lechAd ? '<div class="m-note" style="color:var(--critical)">Tên trong file là “' + e(g.lechAd.ten) + '” trên admin, khác khách đang chọn. Kiểm tra lại khách.</div>' : '') : '<div class="m-note" style="color:#b45309">Gửi riêng · chưa có trên admin' + (g.sys ? '. File XPAY / Be lấy tên từ admin nên khách này phải có, kiểm tra lại ở Master data' : '') + '</div>');
  const row = ({ it, i }) => {
    const c = by.get(it.customerId), per = it.period || defPer(), g = C.gr(it.uid), kd = (g || {}).kind, tl = C.trung.get(it.uid), p = it.parsed, unk = C.la(g), z = C.ck0(g), gc = g ? by.get(g.customerId) : c, d = g && dup.get(g.customerId);
    const chip = it.status === 'reading' ? '<span class="m-chip">Đang đọc…</span>' : it.status === 'error' ? '<span class="m-chip m-chipErr" style="white-space:normal">Lỗi: ' + e(it.error) + '</span>' : !c ? '<span class="m-chip m-chipErr">Cần xử lý · chưa khớp khách</span>' : g && g.goiy && !C.boQua(it) ? '<span class="m-chip m-chipErr">Cần xử lý · xác nhận tên trên admin</span>' : tl ? '<span class="m-chip">Trùng – bỏ qua</span><div class="m-note">' + e(tl) + '</div>' : kd.type === 'duplicate' ? '<span class="m-chip">Đã xử lý – bỏ qua</span><div class="m-note">' + e(kd.reason) + '</div>' : unk ? '<span class="m-chip m-chipErr">Cần xử lý · rule chiết khấu khác</span>'
      : '<span class="m-chip ' + (z ? 'm-ck0" title="Khách chưa có loại chiết khấu — xuất với chiết khấu 0%' : 'm-chipOk') + '">Mới' + (kd.type === 'replace' ? ' · thay bản cũ' : '') + (z ? ' · Chiết khấu 0%' : '') + '</span>';
    return '<tr class="' + (C.boQua(it) ? 'm-rowDim' : '') + '"><td class="m-muted">' + (i + 1) + '</td><td><div class="m-fileName" title="' + e(it.fileName) + '">' + e(it.fileName) + '</div>' + (p ? '<div class="m-note">Đọc được: ' + e(p.companyFromFile) + (p.codeFromFile ? ' · mã ' + e(p.codeFromFile) : '') + (p.mstFromFile ? ' · MST ' + e(p.mstFromFile) : '') + '</div>' : '') + '</td>'
      + '<td>' + (p ? '<span class="m-chip ' + (p.source === 'CMS' ? 'm-srcCms' : p.source === 'BE' ? 'm-srcBe' : 'm-srcXpay') + '">' + (p.source === 'BE' ? 'Be' : p.source) + '</span>' : '') + '</td>'
      + '<td style="min-width:240px"><button type="button" class="m-picker' + (c ? '' : ' m-pickerTrong') + '" data-a="mlx-pick" data-id="' + it.uid + '" data-f="pk' + it.uid + '"' + (it.status !== 'ready' || W.busy ? ' disabled' : '') + ' title="' + e(c ? c.ten_cong_ty : 'Chọn khách hàng') + '"><span class="m-pickerText">' + (c ? e(nhan(c)) : '— Chọn khách hàng —') + '</span><span class="m-pickerIcon" aria-hidden="true">▾</span></button>' + (it.status === 'ready' && !c && !W.busy && by.has(it.goiy) ? '<div class="m-note">Gần giống: ' + e(by.get(it.goiy).ten_cong_ty) + ' <button class="m-linkBtn" data-a="mlx-goiy" data-id="' + it.uid + '">Đúng khách này</button></div>' : '') + (it.status === 'ready' && !c && !W.busy ? '<button type="button" class="m-linkBtn" style="margin-top:4px;font-size:12px" data-a="mlx-new" data-id="' + it.uid + '">+ Tạo khách mới</button>' : '') + (c && p && aliasHit(p) === c.id ? '<div class="m-note" style="font-size:11px">khớp theo tên đã ghi nhớ</div>' : '') + '</td>'
      + '<td><input type="month" class="m-input" data-x="iper" data-id="' + it.uid + '" data-f="ip' + it.uid + '" aria-label="Kỳ" value="' + K.periodToInput(per) + '"' + dis + '>' + (!it.period && it.status === 'ready' ? '<div class="m-note">theo kỳ mặc định</div>' : '') + '</td><td class="m-num">' + (p ? N(p.rows.length) + (p.zeroRows ? '<div class="m-note">bỏ ' + p.zeroRows + ' dòng 0đ</div>' : '') : '—') + '</td><td class="m-num">' + (p ? N(p.total) : '—') + '</td>'
      + '<td class="m-muted">' + (gc ? e(K.outputNames(g ? g.ten : gc, per).fileName) + nhomTd(g) : '—') + (d ? '<div class="m-note" style="color:var(--critical)">Khách bị trùng ' + d.ids.length + ' dòng trong master data (' + e(d.label) + ') — đã gộp 1 bảng kê theo dòng “' + e(gc.ten_cong_ty) + '”. Vào Master data để chỉ giữ 1 dòng.</div>' : '') + (g ? '<div class="m-note"' + (unk ? ' style="color:var(--critical)"' : !g.ck.rule ? ' style="color:#b45309"' : '') + '>' + (unk ? 'Rule khác: "' + e(g.ck.rule.label) + '" — cần define, báo Vân để cập nhật hệ thống' : 'CK: <b>' + e(g.disc.rule.label) + '</b> · ' + N(g.disc.discount) + ' trên tổng ' + N(g.disc.total) + (!g.ck.rule ? ' · ' + e(g.ck.note || 'chưa có trong bảng phân loại') : '')) + '</div>' : '') + (g && g.files.length > 1 ? '<div class="m-note">gộp ' + g.files.length + ' file · ' + N(g.rows.length) + ' dòng · ' + N(g.total) + '</div>' : '') + '</td>'
      + '<td>' + chip + '</td><td><button class="m-iconBtn" title="Bỏ file" aria-label="Bỏ file" data-a="mlx-rm" data-id="' + it.uid + '"' + dis + '>✕</button></td></tr>';
  };
  put('rtab', W.items.length ? '<div class="m-tableWrap"><table class="m-table"><thead><tr><th>#</th><th>File tải lên</th><th>Nguồn</th><th>Khách hàng (master data)</th><th>Kỳ</th><th style="text-align:right">Số dòng</th><th style="text-align:right">Tổng tiền</th><th style="min-width:230px">Bảng kê xuất ra</th><th>Trạng thái</th><th></th></tr></thead><tbody>' + W.items.map((it, i) => ({ it, i, r: C.rank(it) })).sort((a, b) => a.r - b.r || a.i - b.i).map(row).join('') + '</tbody></table></div>' : '<div class="m-empty">Chưa có file nào.</div>');
}

/* ---------- lịch sử ---------- */
const hList = () => { const H = W.hist, Q = K.companyKey(H.q); return recs().filter((r) => r.ky === H.ky).sort((a, b) => (b.at > a.at ? 1 : b.at < a.at ? -1 : a.ten.localeCompare(b.ten, 'vi'))).filter((r) => !Q || [r.ten, r.vt, r.file, r.src].some((v) => K.companyKey(v).includes(Q))).filter((r) => !H.nhom || nhomOf(r) === H.nhom); };
function pHist() {
  const H = W.hist, by = {}; recs().forEach((r) => { const o = by[r.ky] = by[r.ky] || { n: 0, kh: new Set(), rows: 0, t: 0, p: 0, at: '' }; o.n++; o.kh.add(r.c); o.rows += r.n; o.t += r.total; o.p += r.pay; if (r.at > o.at) o.at = r.at; });
  const kys = Object.keys(by).sort().reverse(); if (!by[H.ky]) H.ky = kys[0] || ''; const cur = by[H.ky]; [...H.sel].forEach((id) => { const r = recOf(id); if (!r || r.ky !== H.ky) H.sel.delete(id); });
  put('hper', '<div class="m-cardHead"><div><div class="m-eyebrow">Lịch sử bảng kê</div><h2 class="m-title">Chọn kỳ</h2></div><span class="m-note">' + kys.length + ' kỳ đã lưu</span></div>' + (kys.length ? '<div class="m-periodChips">' + kys.map((k) => '<button class="m-periodChip' + (k === H.ky ? ' m-periodChipActive' : '') + '" data-a="mlx-ky" data-v="' + k + '"><span>' + K.kyLabel(k) + '</span><span class="m-periodCount">' + by[k].n + ' file</span></button>').join('') + '</div>' : '<div class="m-empty">Chưa có bảng kê nào. File sẽ xuất hiện ở đây sau khi bạn bấm “Xác nhận &amp; tải”.</div>'));
  const card = host().querySelector('[data-hcard]'); if (card) card.style.display = cur ? '' : 'none'; if (!cur) return put('hkpi', '');
  put('hkpi', kpi('Số file', N(cur.n), sub(K.kyLabel(H.ky))) + kpi('Số khách hàng', N(cur.kh.size), sub('có bảng kê trong kỳ')) + kpi('Tổng giao dịch', N(cur.rows), sub('trên ' + cur.n + ' file')) + kpi('Tổng số tiền', N(cur.t), sub('Thanh toán sau CK: ' + N(cur.p))));
  const ns = H.sel.size, b = W.busy ? ' disabled' : '', bs = ns && !W.busy ? '' : ' disabled', cn = ns ? ' (' + ns + ')' : '';
  put('hhead', '<div class="m-cardHead"><div><div class="m-eyebrow">' + K.kyLabel(H.ky) + '</div><h2 class="m-title">File bảng kê</h2><div class="m-note">Cập nhật gần nhất: ' + X.tshow(cur.at) + '</div></div><div class="m-row"><input class="m-input" type="text" data-x="hq" data-f="hq" placeholder="Tìm khách, tên file…" aria-label="Tìm khách, tên file" value="' + e(H.q) + '"><select class="m-input" data-x="hnh" data-f="hnh" aria-label="Lọc theo nhóm">' + [['', 'Nhóm: tất cả'], ['ad', NHOM.ad], ['rieng', NHOM.rieng]].map(([v, l]) => '<option value="' + v + '"' + (v === H.nhom ? ' selected' : '') + '>' + l + '</option>').join('') + '</select><button class="m-btn" data-a="mlx-hall"' + b + '>' + (W.busy || 'Tải cả kỳ') + '</button><button class="m-btn" data-a="mlx-hsel"' + bs + '>Tải đã chọn' + cn + '</button><button class="m-btn m-btnPrimary" data-a="mlx-hmail"' + bs + '>Gửi email đã chọn' + cn + '</button><button class="m-btn m-btnDanger" data-a="mlx-hdel"' + bs + '>Xoá đã chọn' + cn + '</button></div></div>');
  put('hmsg', banner(H.msg)); const L = hList();
  put('htab', L.length ? '<div class="m-tableWrap"><table class="m-table"><thead><tr><th style="width:36px"><input type="checkbox" data-x="hsa" aria-label="Chọn tất cả"' + (L.every((r) => H.sel.has(r.id)) ? ' checked' : '') + '></th><th>Khách hàng</th><th>File bảng kê</th><th style="text-align:right">Số dòng</th><th style="text-align:right">Tổng tiền</th><th style="text-align:right">Thanh toán</th><th>Email</th><th>File raw</th><th>Tạo lúc</th><th>Người tạo</th><th></th></tr></thead><tbody>'
    + L.map((r) => '<tr><td><input type="checkbox" data-x="hs" data-id="' + r.id + '" data-f="hs' + r.id + '" aria-label="Chọn ' + e(r.ten) + '"' + (H.sel.has(r.id) ? ' checked' : '') + '></td><td style="min-width:240px"><div style="font-weight:600">' + e(r.vt || '—') + '</div><div class="m-note">' + e(r.ten) + '</div>' + (nhomOf(r) === 'rieng' ? '<span class="m-chip">Gửi riêng</span>' : '') + '</td><td class="m-fileName" title="' + e(r.file) + '">' + e(r.file) + '</td><td class="m-num">' + N(r.n) + '</td><td class="m-num">' + N(r.total) + '</td><td class="m-num">' + N(r.pay) + '</td><td>' + (r.m ? '<span class="m-chip m-chipOk" title="' + e(r.m.to) + '">Đã gửi</span><div class="m-note">' + X.tshow(r.m.at) + '</div>' : '<span class="m-chip">Chưa gửi</span>') + '</td><td class="m-muted m-fileName" title="' + e(r.src) + '">' + e(r.src) + '</td><td class="m-muted" style="white-space:nowrap">' + X.tshow(r.at) + '</td><td class="m-muted" style="white-space:nowrap">' + e(X.pname(r.by)) + '</td><td style="white-space:nowrap"><button class="m-linkBtn" data-a="mlx-h1" data-id="' + r.id + '"' + b + '>Tải lại</button><button class="m-linkBtn" data-a="mlx-hm1" data-id="' + r.id + '"' + b + '>' + (r.m ? 'Gửi lại' : 'Gửi email') + '</button><button class="m-linkBtn m-linkDanger" data-a="mlx-hd1" data-id="' + r.id + '"' + b + '>Xoá</button></td></tr>').join('') + '</tbody></table></div>' : '<div class="m-empty">Không có file phù hợp.</div>');
}
async function hDown(L, name) { if (W.busy || !L.length) return; const dir = thuMuc(L); W.busy = 'Đang tải…'; W.hist.msg = null; paint(); try { const outs = []; for (const r of L) { const o = await buildRec(r); outs.push({ fileName: r.file, buffer: o.buffer, dir: dir(r) }); if (outs.length % 5 === 0) { W.busy = 'Đang tải ' + outs.length + '/' + L.length + '…'; paint(); await breathe(); } } await saveMany(outs, name); } catch (err) { W.hist.msg = ['err', 'Tải thất bại: ' + err.message]; } finally { W.busy = ''; paint(); } }
function hDel(L) { if (W.busy || !L.length) return; X.modal('<h2>Xoá khỏi lịch sử?</h2><span>' + (L.length === 1 ? 'File “' + e(L[0].file) + '”' : N(L.length) + ' file') + ' sẽ bị xoá khỏi lịch sử, không khôi phục được. File raw của các bảng kê này sẽ được nhận lại như file mới.' + (L.some((r) => r.m) ? ' Email đã gửi khách không thu hồi được.' : '') + '</span><div class="row"><button class="btn" data-m="close">Huỷ</button><button class="btn dan sp" data-m="ok">Xoá</button></div>', async (a, m, close) => { if (a !== 'ok') return; close(); try { await patchRecs(Object.fromEntries(L.map((r) => [r.id, null]))); W.hist.sel.clear(); W.hist.msg = ['ok', 'Đã xoá ' + L.length + ' file.']; if (!D) X.logEv('mlx', 'xoá bảng kê MLX khỏi lịch sử', L.map((r) => r.ten + ' ' + K.kyShort(r.ky)).slice(0, 10).join('; ')); } catch (err) { W.hist.msg = ['err', 'Xoá thất bại']; } paint(); }); }

/* ---------- master data: bảng sửa trực tiếp như Excel, tự lưu ---------- */
const pct = (v) => { const t = String(v).replace('%', '').replace(',', '.').trim(); return t === '' ? 0 : /^\d+(\.\d+)?$/.test(t) ? Number(t) : NaN; };
const isBlank = (r) => FK.every((k) => !String(r[k] || '').trim());
const ruleText = (r) => (!r ? '' : r.kind === 'CK4' ? 'CK 4' : r.kind === 'CK5' ? 'CK 5' : r.kind === 'FLAT' ? 'CK đặc biệt ' + String(r.pct || 0).replace('.', ',') + '%' : r.kind === 'SGS' ? 'SGS' : 'Khác: ' + r.raw.replace(/^khác\s*:?\s*/i, ''));
const ckOf = (t) => { const m = /^CK đặc biệt (.*)%$/.exec(t || ''); if (m) return { kind: 'DB', x: m[1] === '?' ? '' : m[1], note: '' }; if (/^khác\s*:/i.test(t || '')) return { kind: 'KHAC', x: '', note: t.replace(/^khác\s*:\s?/i, '') }; const r = K.parseRule(t); return !r ? { kind: '', x: '', note: '' } : r.kind === 'FLAT' ? { kind: 'DB', x: String(r.pct || '').replace('.', ','), note: '' } : r.kind === 'UNKNOWN' ? { kind: 'KHAC', x: '', note: t } : { kind: r.kind, x: '', note: '' }; };
const ckMake = (k, x, n) => ({ CK4: 'CK 4', CK5: 'CK 5', DB: 'CK đặc biệt ' + (String(x).trim() || '?') + '%', SGS: 'SGS', KHAC: 'Khác: ' + n }[k] || '');
const ckCell = (v) => (/^\d+([.,]\d+)?\s*%?$/.test(v.trim()) && pct(v) > 0 ? 'CK đặc biệt ' + v.replace('%', '').trim() + '%' : ruleText(K.parseRule(v)));
const newRow = () => { const o = { id: X.rid(), _new: 1 }; FK.forEach((k) => { o[k] = ''; }); o.ad = ''; return o; }; const rk = (r) => JSON.stringify(FK.concat('ad').map((k) => String(r[k] || '').trim()));
let weakOk = []; try { weakOk = JSON.parse(localStorage.getItem('mlx_dup_ok') || '[]'); } catch (err) { /* bỏ qua */ }
function gSync(force) { // lấy lại từ kho khi không có thay đổi chờ lưu; giữ thứ tự dòng đang hiện
  if (!force && G.rows && (G.src === sk() || gDirty())) return; const L = khs().map((c) => { const o = { id: c.id, ad: c.ad || '' }; FK.forEach((k) => { o[k] = c[k]; }); return o; }); const pos = new Map((force ? [] : G.rows || []).map((r, i) => [r.id, i])); const tail = force ? [] : (G.rows || []).filter((r) => r._new && isBlank(r));
  L.sort((a, b) => (pos.has(a.id) ? pos.get(a.id) : 1e9) - (pos.has(b.id) ? pos.get(b.id) : 1e9)); G.rows = L.concat(tail); if (!G.rows.length) G.rows = [newRow()]; G.base = new Map(L.map((r) => [r.id, rk(r)])); G.src = sk(); G.v = (G.v || 0) + 1;
}
const gDiff = () => { const now = G.rows.filter((r) => !isBlank(r)), ids = new Set(now.map((r) => r.id)); return { doi: now.filter((r) => G.base.get(r.id) !== rk(r)), xoa: [...G.base.keys()].filter((id) => !ids.has(id)) }; };
const gDirty = () => { if (!G.rows || !G.base) return false; const d = gDiff(); return !!(d.doi.length || d.xoa.length); };
const gDups = () => K.findDupes(G.rows.filter((r) => !isBlank(r)), (r) => r.id).filter((g) => g.strong || !weakOk.includes([...g.ids].sort().join('|')));
function gIssues(dups) {
  const bad = new Set(), list = [], canh = [], seen = new Map(); const nm = new Map(G.rows.map((r) => [r.id, r]));
  G.rows.forEach((r, i) => { if (isBlank(r)) return; if (!r.ten_cong_ty.trim()) { bad.add(r.id + ':ten_cong_ty'); list.push('Dòng ' + (i + 1) + ': thiếu tên công ty'); } const c = ckOf(r.loai_ck); if (c.kind === 'DB') { const x = pct(c.x); if (Number.isNaN(x) || x <= 0 || x > 100) { bad.add(r.id + ':loai_ck'); list.push('Dòng ' + (i + 1) + ': CK đặc biệt cần nhập % từ 0 đến 100'); } } ['email', 'email_cc'].forEach((k) => { const b = badMail(r[k]); if (b.length) { bad.add(r.id + ':' + k); list.push('Dòng ' + (i + 1) + ': email chưa hợp lệ (' + b[0] + ')'); } }); const key = r.ten_cong_ty.trim().toLowerCase(); if (key) { if (seen.has(key)) { bad.add(r.id + ':ten_cong_ty'); canh.push('Dòng ' + (i + 1) + ' trùng tên với dòng ' + (seen.get(key) + 1) + ': ' + r.ten_cong_ty.trim()); } else seen.set(key, i); } });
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
async function gMerge(gid) {
  const g = gDups().find((x) => [...x.ids].sort().join('|') === gid); if (!g || G.saving) return; const R0 = g.ids.map((i) => G.rows.find((r) => r.id === i)).filter(Boolean); const keep = R0.find((r) => r.id === (G.keep[gid] || K.bestOf(R0).id)); const oth = R0.filter((r) => r !== keep);
  oth.forEach((o) => FK.concat('ad').forEach((k) => { if (!String(keep[k] || '').trim() && String(o[k] || '').trim()) keep[k] = o[k]; })); const ids = new Set(oth.map((o) => o.id));
  try { const al = Object.values(st().alias).filter((a) => ids.has(a.c)).map((a) => [a.t, keep.id]).concat(oth.map((o) => [o.ten_cong_ty, keep.id])); await putAlias(al); W.items.forEach((i) => { if (ids.has(i.customerId)) i.customerId = keep.id; }); G.rows = G.rows.filter((r) => !ids.has(r.id)); G.v++; await gSave(); if (!gDirty()) G.msg = ['ok', 'Đã gộp và lưu: giữ “' + keep.ten_cong_ty + '”, xoá ' + oth.length + ' dòng trùng.']; } catch (err) { G.msg = ['err', 'Chưa gộp được: ' + ((err && err.message) || 'lỗi')]; } paint();
}
const goiY = (r) => { const L = lookCk()(Object.assign({ chiet_khau: 0 }, r)); return L.rule ? ruleText(L.rule) : ''; };
const dien = (chiTrong) => { let n = 0; G.rows.forEach((r) => { if (isBlank(r) || (chiTrong && r.loai_ck.trim())) return; const t = goiY(r); if (t && t !== r.loai_ck) { r.loai_ck = t; n++; } }); if (n) gEdit(); return n; };
function pGrid() {
  gSync(); const T = st().ck, live = G.rows.filter((r) => !isBlank(r)); const nk = (k) => live.filter((r) => ckOf(r.loai_ck).kind === k).length; const chua = nk(''), khac = nk('KHAC');
  const dem = {}; T.forEach((x) => { let k = ruleText(K.parseRule(x.loai_ck)).replace(/^Khác:.*$/, 'Khác') || '(trống)'; if (/^CK đặc biệt/.test(k)) k = 'CK đặc biệt'; dem[k] = (dem[k] || 0) + 1; });
  put('gck', '<div class="m-cardHead"><div style="flex:1 1 420px"><div class="m-eyebrow">Chiết khấu</div><h2 class="m-title">Bảng phân loại chiết khấu</h2><div class="m-note">Chiết khấu tính trên <b>tổng giao dịch cả 3 nguồn</b> (CMS + XPAY + Be) theo loại CK chọn ở cột <b>Chiết khấu</b> bên dưới: CK 4, CK 5 (lũy tiến từng phần), CK đặc biệt x% (phẳng), SGS (cuốc ≥ 700k CK 2%, phần còn lại 8,5%). Nạp file THOP_AR02 (sheet C NGUYET) để điền loại CK tự động theo mã hợp đồng = SO_HD CMS, mã khách hàng = SO_HD_CU, hoặc MST.</div></div><div class="m-row">' + (T.length ? '<span class="m-chip">' + T.length + ' hợp đồng · ' + e(Object.entries(dem).map(([k, n]) => k + ': ' + n).join(' · ')) + '</span>' : '') + (T.length && chua ? '<button class="m-btn" data-a="mlx-gfill">Điền cho ' + chua + ' khách chưa chọn</button>' : '') + '<label class="m-btn" style="cursor:pointer">Nạp file phân loại CK<input type="file" accept=".xlsx" class="sr" data-x="ckf"></label></div></div>' + (G.ckMsg ? banner(['ok', G.ckMsg]) : '') + (G.ckErr ? banner(['err', G.ckErr]) : '') + (khac ? '<div class="m-banner m-bannerErr">' + khac + ' khách chọn <b>Rule khác</b>: cần define cách tính và báo Vân để cập nhật hệ thống. Bảng kê của các khách này chưa xuất được.</div>' : ''));
  const aks = live.map((r) => adOf(r).k), na = (k) => aks.filter((x) => x === k).length, coMail = live.filter((r) => r.email.trim()).length, daCo = new Set(live.map((r) => adOf(r)).filter((o) => o.k === 'ok').map((o) => o.a.id)).size;
  put('gad', '<div class="m-cardHead"><div style="flex:1 1 420px"><div class="m-eyebrow">Đối chiếu</div><h2 class="m-title">Tên chuẩn trên admin và email nhận bảng kê</h2><div class="m-note">Tên file xuất = <b>Mã hợp đồng_Tên trên admin</b>. Khách không có trên admin vẫn xuất được, xếp vào nhóm <b>gửi riêng</b>. File email của CS khớp vào khách theo số hợp đồng, rồi MST, rồi tên.</div></div><div class="m-row">' + (!D ? '<button class="m-btn" data-a="mlx-adload"' + (G.adBusy ? ' disabled' : '') + '>' + (G.adBusy ? 'Đang lấy…' : hasAd() ? 'Cập nhật từ admin' : 'Lấy danh sách admin') + '</button>' : '') + '<label class="m-btn" style="cursor:pointer">Nạp email từ file CS<input type="file" accept=".xlsx" class="sr" data-x="mlf"></label></div></div><div class="m-row">' + (hasAd() ? '<span class="m-chip m-chipOk">' + N(na('ok')) + ' khách có trên admin</span>' + (na('duyet') ? '<span class="m-chip m-chipErr">' + N(na('duyet')) + ' cần duyệt</span><button class="m-iconBtn m-ul" data-a="mlx-gd" data-v="ad_duyet">Xem để duyệt</button>' : '') + '<span class="m-chip">' + N(na('khong')) + ' gửi riêng</span><span class="m-note">Admin có ' + N(st().ad.length) + ' công ty, ' + N(st().ad.length - daCo) + ' công ty chưa có dòng trong master data' + (st().adAt ? ' · lấy lúc ' + X.tshow(st().adAt) : '') + '</span>' : '<span class="m-chip m-chipWarn">Chưa có danh sách admin</span>') + '<span class="m-chip">' + N(coMail) + '/' + N(live.length) + ' khách có email</span></div>' + (G.adMsg ? '<div style="height:12px"></div>' + banner(G.adMsg) : '') + (G.mail ? '<div style="height:12px"></div>' + banner(G.mail) : '') + (G.miss && G.miss.length ? '<button class="m-btn" data-a="mlx-miss">Tải ' + N(G.miss.length) + ' dòng chưa khớp</button>' : ''));
  const dups = gDups(), dOf = new Map(); dups.forEach((g, i) => g.ids.forEach((k) => dOf.set(k, i))); const iss = gIssues(dups), dirty = gDirty(); const op = (v, l, cur) => '<option value="' + v + '"' + (v === cur ? ' selected' : '') + '>' + l + '</option>';
  put('ghead', '<div class="m-cardHead"><div style="flex:1 1 360px"><div class="m-eyebrow">Master data</div><h2 class="m-title">Khách hàng MLX</h2><div class="m-note">' + live.length + ' khách · Copy dữ liệu từ Excel rồi dán vào ô bất kỳ (theo thứ tự cột bên dưới, bỏ qua cột Tên trên admin) · cột Chiết khấu dán được chữ như “CK 5”, “CK đặc biệt 7%”, “SGS”</div></div><div class="m-row"><input class="m-input" type="text" data-x="gq" data-f="gq" placeholder="Tìm tên, MST, viết tắt…" aria-label="Tìm khách" value="' + e(G.q) + '"><select class="m-input" data-x="gckf" data-f="gckf" aria-label="Lọc theo chiết khấu">' + op('', 'Chiết khấu: tất cả', G.ck) + op('NONE', 'Chưa chọn (' + chua + ')', G.ck) + op('CK4', 'CK 4 (' + nk('CK4') + ')', G.ck) + op('CK5', 'CK 5 (' + nk('CK5') + ')', G.ck) + op('DB', 'CK đặc biệt (' + nk('DB') + ')', G.ck) + op('SGS', 'SGS (' + nk('SGS') + ')', G.ck) + op('KHAC', 'Rule khác (' + khac + ')', G.ck) + '</select><select class="m-input" data-x="gdf" data-f="gdf" aria-label="Lọc theo dữ liệu">' + op('', 'Dữ liệu: tất cả', G.data) + (hasAd() ? op('ad_duyet', 'Admin: cần duyệt (' + na('duyet') + ')', G.data) + op('ad_khong', 'Admin: không có, gửi riêng (' + na('khong') + ')', G.data) + op('ad_ok', 'Admin: đã có (' + na('ok') + ')', G.data) : '') + op('dup', 'Bị trùng nhiều dòng (' + dups.reduce((n, g) => n + g.ids.length, 0) + ')', G.data) + [['ma_hop_dong', 'mã hợp đồng'], ['ma_khach_hang', 'mã khách hàng'], ['mst', 'MST'], ['dia_chi', 'địa chỉ'], ['ten_viet_tat', 'tên viết tắt'], ['email', 'email nhận bảng kê']].map(([k, l]) => op(k, 'Thiếu ' + l, G.data)).join('') + '</select>' + (G.ck || G.data || G.q ? '<button class="m-iconBtn m-ul" data-a="mlx-gclr">Xoá lọc</button>' : '')
    + '<button class="m-btn" data-a="mlx-gtpl" title="Tải file Excel cùng cột với bảng, kèm dữ liệu hiện có">Tải template</button><label class="m-btn" style="cursor:pointer" title="Upload file theo template: cập nhật khách có sẵn, thêm khách mới">Upload file<input type="file" accept=".xlsx" class="sr" data-x="khf"></label><button class="m-btn" data-a="mlx-gadd">+ Thêm dòng</button><button class="m-btn" data-a="mlx-gundo"' + (dirty && !G.saving ? '' : ' disabled') + '>Hoàn tác</button><span class="m-muted" style="font-size:12px">' + (G.saving ? 'Đang lưu…' : dirty ? 'Đang chờ lưu…' : 'Đã lưu tự động') + '</span></div></div>');
  const nm = new Map(G.rows.map((r) => [r.id, r])); const strong = dups.filter((g) => g.strong).length;
  put('gmsg', (!live.length ? '<div class="m-banner m-bannerOk" style="margin-bottom:12px"><b>Mang danh sách khách hiện tại qua:</b> mở tab MLX cũ › Master data khách hàng, bấm <b>Tải template</b> (file có sẵn toàn bộ khách), rồi bấm <b>Upload file</b> ở trên và chọn file đó.</div>' : '') + banner(G.msg)
    + (dups.length ? '<div class="m-banner m-bannerErr" style="margin-bottom:12px"><b>' + strong + ' khách bị nhập thành nhiều dòng</b>' + (dups.length > strong ? ' · ' + (dups.length - strong) + ' nhóm nghi trùng (cùng tên, khác mã hợp đồng)' : '') + ' — mỗi khách chỉ giữ 1 dòng, nếu không bảng kê sẽ bị tách nhiều file.<div style="display:flex;flex-direction:column;gap:6px;margin-top:8px;max-height:320px;overflow:auto">' + dups.map((g) => { const L = g.ids.map((k) => nm.get(k)).filter(Boolean), gid = [...g.ids].sort().join('|'), kp = G.keep[gid] || K.bestOf(L).id; return '<div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;background:#fff;border-radius:8px;padding:6px 8px"><span style="font-weight:600;color:' + (g.strong ? '#c81e1e' : '#b45309') + '">' + (g.strong ? 'Trùng' : 'Nghi trùng') + ' · ' + e(g.label) + ':</span><span>Giữ dòng</span><select class="m-input" style="max-width:520px" data-x="gkeep" data-id="' + e(gid) + '" aria-label="Dòng giữ lại">' + L.map((r) => op(r.id, e([r.ma_hop_dong, r.ma_khach_hang, r.ten_cong_ty].filter(Boolean).join(' · ')), kp)).join('') + '</select><button class="m-btn m-btnPrimary" data-a="mlx-gmerge" data-id="' + e(gid) + '"' + (G.saving ? ' disabled' : '') + '>Gộp, giữ 1 dòng</button>' + (g.strong ? '' : '<button class="m-btn" data-a="mlx-gweak" data-id="' + e(gid) + '">Không phải trùng</button>') + '<button class="m-iconBtn m-ul" data-a="mlx-gdup">Xem các dòng</button></div>'; }).join('') + '</div><div style="font-size:12px;margin-top:6px">Gộp: giữ dòng được chọn, các ô trống được điền từ dòng còn lại, tên của dòng bị bỏ được ghi nhớ để file upload sau vẫn khớp vào dòng giữ lại. Bấm Gộp là lưu ngay.</div></div>' : '')
    + banner(G.up) + (chua && G.ck !== 'NONE' ? '<div class="m-banner" style="margin-bottom:12px;background:#fff7e6;color:#8a6200">' + chua + ' khách chưa chọn chiết khấu (tô vàng bên dưới) — tra bảng phân loại khi lập bảng kê, không có thì tính 0%. <button class="m-iconBtn m-ul" data-a="mlx-gnone">Chỉ xem khách chưa chọn</button></div>' : '')
    + (iss.canh.length ? '<div class="m-banner" style="margin-bottom:12px">Cảnh báo trùng (vẫn lưu được, nên gộp): ' + e(iss.canh.slice(0, 5).join(' · ')) + (iss.canh.length > 5 ? ' · và ' + (iss.canh.length - 5) + ' cảnh báo khác' : '') + '</div>' : '') + (iss.list.length ? banner(['err', 'Chưa lưu được, sửa các ô tô đỏ: ' + iss.list.slice(0, 5).join(' · ') + (iss.list.length > 5 ? ' · và ' + (iss.list.length - 5) + ' lỗi khác' : '')]) : ''));
  const Q = K.companyKey(G.q), ORD = { '': 0, CK4: 1, CK5: 2, DB: 3, SGS: 4, KHAC: 5 }; const all = G.rows.map((r, i) => ({ r, i, c: ckOf(r.loai_ck) })).filter(({ r, c }) => (!Q || FK.some((k) => K.companyKey(r[k]).includes(Q))) && (!G.ck || (!isBlank(r) && (G.ck === 'NONE' ? !c.kind : c.kind === G.ck))) && (!G.data || (!isBlank(r) && (/^ad_/.test(G.data) ? adOf(r).k === G.data.slice(3) : G.data === 'dup' ? dOf.has(r.id) : !r[G.data].trim())))).sort((a, b) => (G.sort ? G.sort * (ORD[a.c.kind] - ORD[b.c.kind] || (a.c.kind === 'DB' ? (pct(a.c.x) || 0) - (pct(b.c.x) || 0) : 0)) : (a.r._new ? 0 : 1) - (b.r._new ? 0 : 1)) || a.i - b.i);
  const vis = all.slice(0, SHOW_MAX); const ckTd = (r, c) => { const gy = !c.kind && T.length ? goiY(r) : ''; return '<td' + (iss.bad.has(r.id + ':loai_ck') ? ' class="m-cellInvalid"' : '') + '><div style="display:flex;flex-direction:column;gap:3px;padding:2px 4px"><div style="display:flex;gap:4px;align-items:center"><select class="m-cell" style="flex:1" data-x="gk" data-id="' + r.id + '" data-f="gk' + r.id + '" aria-label="Chiết khấu">' + op('', 'Chưa chọn', c.kind) + op('CK4', 'CK 4 — lũy tiến', c.kind) + op('CK5', 'CK 5 — lũy tiến', c.kind) + op('DB', 'CK đặc biệt x%', c.kind) + op('SGS', 'SGS — cuốc ≥ 700k', c.kind) + op('KHAC', 'Rule khác…', c.kind) + '</select>' + (c.kind === 'DB' ? '<input type="text" class="m-cellNum" style="width:52px;min-width:52px" value="' + e(c.x) + '" placeholder="x" data-x="gkx" data-f="gx' + r.id + '" data-id="' + r.id + '" aria-label="Phần trăm"><span>%</span>' : '') + '</div>' + (c.kind === 'KHAC' ? '<input type="text" class="m-cell" value="' + e(c.note) + '" placeholder="Mô tả cách tính" data-x="gkn" data-f="gn' + r.id + '" data-id="' + r.id + '"><span style="font-size:11px;color:#b45309">Cần define — báo Vân để cập nhật hệ thống</span>' : '') + (gy ? '<button class="m-iconBtn" style="font-size:11px;text-align:left" data-a="mlx-ggy" data-id="' + r.id + '">Bảng phân loại: ' + e(gy) + ' · áp dụng</button>' : '') + '</div></td>'; };
  const adTd = (r) => { if (isBlank(r)) return '<td></td>'; const o = adOf(r), pick = '<button class="m-linkBtn" data-a="mlx-adpick" data-id="' + r.id + '" data-f="ad' + r.id + '">' + (o.a ? 'Đổi' : 'Chọn') + '</button>'; return '<td><div style="padding:4px 10px;line-height:1.45">' + (!hasAd() ? '<span class="m-note">—</span>' : o.k === 'ok' ? e(o.a.ten) + (o.a.goc !== o.a.ten ? '<div class="m-note">Trên admin: ' + e(o.a.goc) + '</div>' : '') + ' ' + pick : o.k === 'duyet' ? '<span style="color:var(--critical)">' + e(o.a.ten) + '?</span><br><button class="m-linkBtn" data-a="mlx-gad" data-id="' + r.id + '" data-v="' + o.a.id + '">Đúng</button><button class="m-linkBtn" data-a="mlx-gad" data-id="' + r.id + '" data-v="-">Không phải</button>' + pick : '<span class="m-note">Không có · gửi riêng</span> ' + pick) + '</div></td>'; };
  put('gtab', '<table class="m-table m-grid"><thead><tr><th style="width:40px">#</th>' + FIELDS.map(([k, l, w]) => (k === 'loai_ck' ? '<th style="min-width:' + w + 'px;cursor:pointer" data-a="mlx-gsort" title="Bấm để sắp xếp theo chiết khấu">' + l + (G.sort === 1 ? ' ▲' : G.sort === -1 ? ' ▼' : ' ⇅') + '</th>' : '<th style="min-width:' + w + 'px">' + l + '</th>' + (k === 'ten_cong_ty' ? '<th style="min-width:300px">Tên trên admin</th>' : ''))).join('') + '<th style="width:40px"></th></tr></thead><tbody>' + vis.map(({ r, i, c }) => { const s0 = dOf.has(r.id) ? (dups[dOf.get(r.id)].strong ? 'background:#fdecec;box-shadow:inset 3px 0 0 #e83c3f' : 'background:#fff4e5;box-shadow:inset 3px 0 0 #e8a600') : !isBlank(r) && !c.kind ? 'background:#fff7e6;box-shadow:inset 3px 0 0 #e8a600' : ''; return '<tr' + (s0 ? ' style="' + s0 + '"' : '') + '><td class="m-rowNo">' + (i + 1) + '</td>' + FIELDS.map(([k, l]) => (k === 'loai_ck' ? ckTd(r, c) : '<td><input type="text" class="m-cell' + (iss.bad.has(r.id + ':' + k) ? ' m-cellInvalid' : '') + '" value="' + e(r[k]) + '" data-x="gc" data-id="' + r.id + '" data-k="' + k + '" data-f="g' + k + r.id + '" aria-label="' + l + '"></td>' + (k === 'ten_cong_ty' ? adTd(r) : ''))).join('') + '<td><button class="m-iconBtn" title="Xoá dòng" aria-label="Xoá dòng" data-a="mlx-gdel" data-id="' + r.id + '">✕</button></td></tr>'; }).join('') + '</tbody></table>' + (all.length > vis.length ? '<div class="m-row" style="justify-content:center;padding:10px"><span class="m-note">Đang hiện ' + vis.length + ' / ' + N(all.length) + ' dòng — dùng ô tìm hoặc bộ lọc để thu hẹp</span></div>' : !all.length ? '<div class="m-empty">Không có khách phù hợp.</div>' : ''));
}
function gPaste(ev, id, fi) {
  const t = ev.clipboardData.getData('text/plain'); if (!/[\t\n]/.test(t.replace(/\r?\n$/, ''))) return; ev.preventDefault(); const at = G.rows.findIndex((r) => r.id === id); if (at < 0) return;
  t.replace(/\r/g, '').replace(/\n$/, '').split('\n').map((l) => l.split('\t')).forEach((cells, dr) => { while (G.rows.length <= at + dr) G.rows.push(newRow()); const r = G.rows[at + dr]; cells.forEach((v, dc) => { const k = FK[fi + dc]; if (k) r[k] = k === 'loai_ck' ? ckCell(v) : v.trim(); }); });
  ev.target.blur(); gEdit(); later();
}
const fold = (x) => String(x).normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/gi, 'd').toLowerCase().replace(/[^a-z0-9%]+/g, ' ').trim();
const cell = (v) => { if (v == null) return ''; if (typeof v === 'object') { if (Array.isArray(v.richText)) return v.richText.map((r) => r.text).join('').trim(); if ('text' in v) return cell(v.text); if ('result' in v) return cell(v.result); if ('formula' in v || 'sharedFormula' in v || 'error' in v) return ''; if (v instanceof Date) return ''; } return String(v).trim(); };
async function impKh(file) {
  G.up = null; gSync();
  try {
    const EJ = await X.loadExcelJS(), wb = new EJ.Workbook(); await wb.xlsx.load(await file.arrayBuffer()); const ws = wb.worksheets.find((w) => /master/i.test(w.name)) || wb.worksheets[0];
    let hr = 0, col = {}; for (let r = 1; r <= Math.min(10, ws.rowCount) && !hr; r++) { const m = {}; ws.getRow(r).eachCell((c, i) => { const h = fold(cell(c.value)); let j = HEAD.findIndex((l) => fold(l) === h); if (j < 0 && /chiet khau/.test(h)) j = 6; if (j < 0 && h === 'email') j = 7; if (j < 0 && /^(email )?cc$/.test(h)) j = 8; if (j >= 0 && !m[FK[j]]) m[FK[j]] = i; }); if (m.ten_cong_ty) { hr = r; col = m; } }
    if (!hr) throw new Error('Không thấy cột "Tên công ty". Hãy dùng file tải từ nút "Tải template".');
    const next = G.rows.filter((r) => !isBlank(r)), old = new Set(next), byHd = new Map(next.filter((r) => r.ma_hop_dong.trim()).map((r) => [r.ma_hop_dong.trim(), r])), byTen = new Map(next.map((r) => [r.ten_cong_ty.trim().toLowerCase(), r])); let sua = 0, them = 0, bo = 0, gop = 0;
    for (let r = hr + 1; r <= ws.rowCount; r++) {
      const v = {}; Object.keys(col).forEach((k) => { v[k] = cell(ws.getRow(r).getCell(col[k]).value); }); if (!Object.values(v).some(Boolean)) continue; if (v.loai_ck) v.loai_ck = ckCell(v.loai_ck);
      /* như bản gốc: cùng mã HĐ hoặc cùng tên thì cập nhật. Riêng hai dòng mới trong cùng một file chỉ gộp khi trùng tên, để không mất dòng nào của danh sách mang qua; dòng sau chỉ điền ô còn trống, không đè mã HĐ của dòng trước */
      const ten = (v.ten_cong_ty || '').toLowerCase(), h = v.ma_hop_dong && byHd.get(v.ma_hop_dong), cur = (ten && byTen.get(ten)) || (h && old.has(h) && h);
      if (cur) { let ch = 0; Object.keys(v).forEach((k) => { if (v[k] && v[k] !== cur[k] && (old.has(cur) || !cur[k])) { cur[k] = v[k]; ch = 1; } }); if (!old.has(cur)) gop++; else if (ch) sua++; } else if (v.ten_cong_ty) { const n = Object.assign(newRow(), v); next.push(n); byTen.set(ten, n); if (n.ma_hop_dong && !byHd.has(n.ma_hop_dong)) byHd.set(n.ma_hop_dong, n); them++; } else bo++;
    }
    G.rows = next.length ? next : [newRow()]; G.up = ['ok', 'Đã đọc "' + file.name + '": cập nhật ' + sua + ' khách, thêm ' + them + ' khách' + (gop ? ', gộp ' + gop + ' dòng trùng tên' : '') + (bo ? ', bỏ qua ' + bo + ' dòng thiếu tên công ty' : '') + '. Hệ thống tự lưu sau giây lát.']; gEdit(); if (!D) X.logEv('mlx', 'nạp master data MLX', them + ' thêm, ' + sua + ' cập nhật');
  } catch (err) { G.up = ['err', (err && err.message) || 'Không đọc được file']; } paint();
}
async function expKh() {
  gSync(); const EJ = await X.loadExcelJS(), wb = new EJ.Workbook(), ws = wb.addWorksheet('Master data'); ws.addRow(HEAD.concat(['Tên trên admin (chỉ xem)', 'Đối chiếu (chỉ xem)'])); ws.getRow(1).font = { bold: true, color: { argb: 'FFFFFFFF' } }; ws.getRow(1).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0D6E63' } }; [16, 16, 18, 48, 56, 16, 22, 36, 36, 48, 20].forEach((w, i) => { ws.getColumn(i + 1).width = w; }); [1, 2, 6].forEach((i) => { ws.getColumn(i).numFmt = '@'; }); G.rows.filter((r) => !isBlank(r)).forEach((r) => { const o = adOf(r); ws.addRow(FK.map((k) => r[k]).concat([o.a ? o.a.ten : '', { ok: 'Có trên admin', duyet: 'Cần duyệt', khong: 'Gửi riêng' }[o.k] || ''])); });
  const hd = wb.addWorksheet('Huong dan'); [['Cột', 'Cách nhập'], ['Tên công ty', 'Bắt buộc. Dòng có tên trùng (không phân biệt hoa/thường) hoặc cùng Mã hợp đồng sẽ được cập nhật, còn lại thêm mới.'], ['Chiết khấu', 'CK 4 · CK 5 · CK đặc biệt 7% (hoặc chỉ ghi 7) · SGS · Khác: <mô tả cách tính> · để trống = chưa chọn'], ['Email nhận bảng kê, CC', 'Nhiều email cách nhau bằng dấu phẩy'], ['Ô để trống', 'Giữ nguyên giá trị đang có trên hệ thống'], ['Mã hợp đồng, MST', 'Định dạng Text để không mất số 0 đầu']].forEach((x) => hd.addRow(x)); hd.getColumn(1).width = 24; hd.getColumn(2).width = 110; hd.getRow(1).font = { bold: true };
  await saveFile('Master_data_MLX_' + X.nowISO().slice(0, 10) + '.xlsx', new Blob([await wb.xlsx.writeBuffer()], { type: XLSX_MIME }));
}
/* file email của CS: tự tìm cột trên mọi sheet; khớp số hợp đồng → MST → tên; không ghi đè email đã có */
async function impMail(file) {
  G.mail = null; G.miss = null; gSync();
  try {
    const EJ = await X.loadExcelJS(), wb = new EJ.Workbook(); await wb.xlsx.load(await file.arrayBuffer()); const L = G.rows.filter((r) => !isBlank(r)); const ix = (f) => { const m = new Map(); L.forEach((r) => { const k = f(r); if (k) (m.get(k) || m.set(k, []).get(k)).push(r); }); return m; };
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
  X.modal('<h2>Tạo khách mới</h2><span class="small muted">Thêm vào master data. Tên trên file: <b>' + e(p.companyFromFile) + '</b> — sẽ được ghi nhớ để lần sau tự khớp vào khách này.' + (ad ? ' Đã có trên admin.' : hasAd() ? ' Chưa thấy trên admin.' : '') + '</span>' + [['ten_cong_ty', 'Tên công ty *'], ['ma_khach_hang', 'Mã khách hàng'], ['ma_hop_dong', 'Mã hợp đồng'], ['ten_viet_tat', 'Tên viết tắt'], ['dia_chi', 'Địa chỉ'], ['mst', 'MST'], ['email', 'Email nhận bảng kê']].map(([k, l]) => '<label class="f">' + l + '<input type="text" id="mk-' + k + '" value="' + e(f[k]) + '"></label>').join('') + '<div class="g2"><label class="f">Chiết khấu<select id="mk-ck"><option value="">Chưa chọn</option><option value="CK 4">CK 4 — lũy tiến</option><option value="CK 5">CK 5 — lũy tiến</option><option value="DB">CK đặc biệt x%</option><option value="SGS">SGS — cuốc ≥ 700k</option></select></label><label class="f">% (chỉ cho CK đặc biệt)<input type="text" id="mk-x"></label></div><div class="row"><button class="btn sp" data-m="close">Huỷ</button><button class="btn pri" data-m="ok">Lưu vào master data</button></div>', async (a, m, close) => {
    const g = (k) => m.querySelector('#mk-' + k).value.trim(), o = { id: X.rid(), email_cc: '', ad: ad ? ad.id : '' }; ['ten_cong_ty', 'ma_khach_hang', 'ma_hop_dong', 'ten_viet_tat', 'dia_chi', 'mst', 'email'].forEach((k) => { o[k] = g(k); }); if (!o.ten_cong_ty) return X.toast('Cần nhập tên công ty'); if (khs().some((x) => x.ten_cong_ty.trim().toLowerCase() === o.ten_cong_ty.toLowerCase())) return X.toast('Đã có khách trùng tên trong master data, hãy chọn khách đó'); if (badMail(o.email).length) return X.toast('Email chưa hợp lệ');
    const v = g('ck'), x = pct(g('x')); if (v === 'DB' && !(x > 0 && x <= 100)) return X.toast('CK đặc biệt cần nhập % từ 0 đến 100'); o.loai_ck = v === 'DB' ? 'CK đặc biệt ' + g('x').replace('%', '').trim() + '%' : v; const b = m.querySelector('[data-m="ok"]'); if (b.disabled) return; b.disabled = true; try { await putKh([o]); await pickCus(it.uid, o.id); close(); } catch (err) { b.disabled = false; }
  });
}
function people() {
  const L = (((wfReal.roles || {}).cs || {}).people || []); const nm = (p) => p.email || X.pname(p.uid); X.modal('<h2>Người dùng workflow</h2><label class="f">Email CS được dùng workflow này, cách nhau bằng dấu phẩy<textarea id="mp">' + e(L.map(nm).join(', ')) + '</textarea></label><span class="small muted">Người thiết lập luôn dùng được. Người có tên ở đây sẽ thấy workflow trong mục Quy trình. Họ cần quyền chỉnh sửa trang POC thì mới lưu được bảng kê.</span><div class="row"><button class="btn sp" data-m="close">Huỷ</button><button class="btn pri" data-m="ok">Lưu</button></div>', async (a, m, close) => { const P = m.querySelector('#mp').value.split(/[,;\n]+/).map((x) => x.trim()).filter(Boolean).map((t) => L.find((p) => nm(p) === t) || (X.EMAIL_RE.test(t) ? { email: t } : null)); if (P.includes(null)) return X.toast('Có email chưa hợp lệ'); await X.save('mlxwf/main', { roles: { cs: { people: P } } }, true); close(); X.toast('Đã lưu'); });
}

/* ---------- dữ liệu mẫu: tạo file Excel thật rồi đưa qua đúng bộ đọc file ---------- */
async function demoOn() {
  if (W.items.length || W.busy || (W.mail && W.mail.busy) || (G.rows && gDirty())) return X.toast('Đang làm dở. Xử lý xong rồi thử dữ liệu mẫu');
  const EJ = await X.loadExcelJS(); D = blank(); fresh(); freshG();
  const kh = [['K001', '20990001', 'MAU AN BINH', 'CÔNG TY TNHH MẪU AN BÌNH', '1 Đường Mẫu, TP.HCM', '0999000001', 'CK 4', 'ketoan@anbinh.example', 'giamdoc@anbinh.example'], ['K002', '20990002', 'MAU BACH DANG', 'CÔNG TY CỔ PHẦN MẪU BẠCH ĐẰNG', '2 Đường Mẫu, Hà Nội', '0999000002', 'CK 5', 'taichinh@bachdang.example', ''], ['K003', '20990003', 'MAU CUU LONG', 'CÔNG TY TNHH MẪU CỬU LONG', '', '', 'CK đặc biệt 7%', 'ketoan@cuulong.example', ''], ['K004', '20990004', 'MAU DONG A', 'CÔNG TY CỔ PHẦN MẪU ĐÔNG Á', '4 Đường Mẫu, TP.HCM', '0999000004', 'SGS', 'ap@donga.example', ''], ['K005', '20990005', 'MAU GIA LONG', 'CÔNG TY TNHH MẪU GIA LONG', '5 Đường Mẫu, Đà Nẵng', '0999000005', '', '', ''], ['', '20990005', '', 'MẪU GIA LONG CO., LTD', '', '', '', '', '']];
  await putKh(kh.map((r) => Object.fromEntries(FK.map((k, i) => [k, r[i]]))));
  D.ad = ['CÔNG TY TNHH MẪU AN BÌNH', '0175 - CÔNG TY CỔ PHẦN MẪU BẠCH ĐẰNG', 'CÔNG TY CỔ PHẦN MẪU ĐÔNG Á', 'CÔNG TY TNHH MẪU GIA LONG', 'MẪU HOÀNG GIA'].map((n, i) => ({ i: 'ad' + i, n })); touch();
  const per = prevMonth(), rg = K.periodRange(per); const day = (i) => new Date(rg.start.getTime() + (i % 28) * 864e5 + 8 * 36e5 + i * 6e5); const amt = (i, a) => a + ((i * 37) % 23) * 9000;
  const col = K.COLUMNS.map((c) => c.header); const tr = (i, a, dv) => [i + 1, '9704 0000 ' + String(1000 + i), 'Taxi 4 chỗ', day(i), day(i), day(i), 'NHAN VIEN ' + ((i % 9) + 1), '51A-' + (10000 + i * 13), '00' + (i + 1), a, 'GD' + (700000 + i), 'Văn phòng', 'Sân bay', dv || 'Mai Linh', 12 + (i % 9)];
  const mk = async (name, fn) => { const wb = new EJ.Workbook(); fn(wb.addWorksheet('Sheet1')); return new File([await wb.xlsx.writeBuffer()], name, { type: XLSX_MIME }); };
  const f1 = await mk('Master_XPAY_mau_' + K.periodLabel(per) + '.xlsx', (ws) => { ws.addRow(col.concat(['Công ty'])); let i = 0; [['CÔNG TY TNHH MẪU AN BÌNH', 64, 420000], ['CÔNG TY CỔ PHẦN MẪU BẠCH ĐẰNG', 120, 510000], ['CÔNG TY CỔ PHẦN MẪU ĐÔNG Á', 40, 610000], ['CÔNG TY TNHH MẪU GIA LONG', 18, 230000], ['MẪU HOÀNG GIA', 9, 180000]].forEach(([t, n, a]) => { for (let k = 0; k < n; k++, i++) ws.addRow(tr(i, k === 3 ? 0 : amt(k, a)).concat([t])); }); ws.addRow(tr(i, 10000, 'Cygnus').concat(['CÔNG TY TNHH MẪU AN BÌNH'])); });
  const f2 = await mk('20990003_MẪU CỬU LONG.xlsx', (ws) => { ws.addRow(['CÔNG TY TNHH VẬN TẢI CÔNG NGHỆ MAI LINH XPERISE']); ws.addRow([K.STATEMENT_TITLE]); ws.addRow([K.periodRangeText(per)]); ws.addRow(['K003 - CÔNG TY TNHH MẪU CỬU LONG']); ws.addRow(['Địa chỉ: 3 Đường Mẫu, Cần Thơ - MST: 0999000003']); ws.addRow(col); for (let i = 0; i < 25; i++) ws.addRow(tr(i, amt(i, 300000))); });
  const f3 = await mk('Be statement MẪU AN BÌNH.xlsx', (ws) => { ws.addRow(['Ngày giao dịch / Date', 'Giờ giao dịch / Time', 'Họ tên khách / Name', 'Mã NV / Staff ID', 'Điểm đi / From', 'Điểm đến / To', 'Biển số / Plate', 'Trip ID', 'Session ID', 'Mã booking / Booking', 'Total amount']); for (let i = 0; i < 12; i++) { const d = day(i), r = [String(d.getUTCDate()).padStart(2, '0') + '/' + String(d.getUTCMonth() + 1).padStart(2, '0') + '/' + d.getUTCFullYear(), '09:15:00', 'Nhân viên ' + (i + 1), 'NV' + i, 'Quận 1', 'Quận 7', '51H-' + (20000 + i), 'T' + i, 'S' + i, 'B' + (9000 + i)]; ws.addRow(r.concat([amt(i, 95000)])); if (i % 4 === 0) ws.addRow(r.concat([15000])); } });
  if (location.hash !== '#mlx-moi') location.hash = '#mlx-moi'; else X.render(); await addFiles([f1, f2, f3]);
}

/* ---------- thao tác bấm ---------- */
function acts(A) {
  const P = (k, f) => { A['mlx-' + k] = async (d, el) => { await f(d, el); paint(); }; };
  A['mlx-on'] = async () => { if (!canCreate()) return X.toast('Chỉ người thiết lập tạo được workflow'); await X.save('mlxwf/main', { name: 'Bảng kê taxi MLX', status: 'active', roles: { cs: { people: [] } }, admins: [], createdBy: X.S.me.id, createdAt: X.nowISO() }); X.logEv('mlx', 'kích hoạt workflow', 'Bảng kê taxi MLX'); location.hash = '#mlx-khach'; };
  A['mlx-demo'] = () => demoOn(); A['mlx-demo-x'] = () => { if (W.mail && W.mail.busy) return; clearTimeout(G.t); D = null; fresh(); freshG(); location.hash = wfReal ? '#mlx-moi' : '#workflows'; X.render(); }; A['mlx-people'] = people;
  A['mlx-pick'] = (d) => pkCus(d.id); A['mlx-goiy'] = (d) => { const it = W.items.find((x) => x.uid === d.id); if (it && it.goiy) return pickCus(it.uid, it.goiy); }; A['mlx-adload'] = () => { if (!G.adBusy && !D) return loadAdmin(); }; A['mlx-adyes'] = (d) => setAd(d.id, d.v); A['mlx-adpick'] = (d) => pkAd(d.id); A['mlx-miss'] = expMiss; A['mlx-new'] = (d) => { const it = W.items.find((x) => x.uid === d.id); if (it) newCus(it); };
  P('rm', (d) => { W.items = W.items.filter((x) => x.uid !== d.id); W.v++; }); P('clear', () => { W.items = []; W.msg = null; W.v++; }); A['mlx-confirm'] = confirmAll;
  A['mlx-send'] = askSend; A['mlx-stop'] = () => { W.stop = 1; X.toast('Dừng sau email đang gửi'); }; P('mclose', () => { W.mail = null; }); A['mlx-mpre'] = (d) => preMail(d.id);
  P('ky', (d) => { W.hist.ky = d.v; W.hist.q = ''; W.hist.sel.clear(); W.hist.msg = null; if (W.mail && !W.mail.busy && W.mail.at === 'lichsu') W.mail = null; }); const sel = () => [...W.hist.sel].map(recOf).filter(Boolean), zn = (x) => 'Bang_ke_MLX_' + K.kyShort(W.hist.ky) + (x || '') + '.zip';
  A['mlx-hall'] = () => hDown(recs().filter((r) => r.ky === W.hist.ky), zn()); A['mlx-hsel'] = () => hDown(sel(), zn('_chon')); A['mlx-h1'] = (d) => hDown([recOf(d.id)].filter(Boolean)); A['mlx-hdel'] = () => hDel(sel()); A['mlx-hd1'] = (d) => hDel([recOf(d.id)].filter(Boolean));
  const mail = (ids, one) => { if (W.mail && W.mail.busy) return X.toast('Đang gửi email, đợi xong'); openMail(ids, 'lichsu'); if (one && X.mailList(W.mail.to[one]).length) W.mail.sel.add(one); paint(); document.getElementById('m-mailcard').scrollIntoView({ block: 'nearest', behavior: 'smooth' }); }; A['mlx-hmail'] = () => mail([...W.hist.sel]); A['mlx-hm1'] = (d) => mail([d.id], d.id);
  P('gfill', () => { const n = dien(true); G.ckMsg = n ? 'Đã điền loại CK cho ' + n + ' khách chưa chọn.' : 'Không tìm thấy khách chưa chọn nào có trong bảng phân loại.'; }); P('gad', (d) => { const r = G.rows.find((x) => x.id === d.id); if (r) { r.ad = d.v; gEdit(); } }); P('gd', (d) => { G.data = d.v; G.q = G.ck = ''; }); P('mgrp', (d) => { W.mail.grp = d.v; W.mail.msg = null; }); P('gclr', () => { G.q = G.ck = G.data = ''; }); A['mlx-gtpl'] = expKh; P('gadd', () => { G.q = G.ck = G.data = ''; G.sort = 0; G.rows.push(newRow()); G.v++; }); P('gundo', () => { clearTimeout(G.t); gSync(true); G.msg = null; G.up = null; });
  A['mlx-gmerge'] = (d) => gMerge(d.id); P('gweak', (d) => { weakOk.push(d.id); try { localStorage.setItem('mlx_dup_ok', JSON.stringify(weakOk)); } catch (err) { /* bỏ qua */ } }); P('gdup', () => { G.data = 'dup'; G.q = ''; }); P('gnone', () => { G.ck = 'NONE'; }); P('gsort', () => { G.sort = G.sort === 0 ? 1 : G.sort === 1 ? -1 : 0; }); P('ggy', (d) => { const r = G.rows.find((x) => x.id === d.id); if (r) { r.loai_ck = goiY(r); gEdit(); } }); P('gdel', (d) => { G.rows = G.rows.filter((x) => x.id !== d.id); if (!G.rows.length) G.rows = [newRow()]; gEdit(); });
}
const files = { raw: (f) => addFiles(f), khf: (f) => impKh(f[0]), ckf: (f) => impCk(f[0]), mlf: (f) => impMail(f[0]) };
const run = (k, f) => { if (f.length) Promise.resolve(files[k](f)).catch((err) => { console.error(err); X.toast((err && err.message) || 'Không đọc được file'); }); };
function listen() {
  const inH = (ev) => ev.target && ev.target.closest && ev.target.closest('#mlxr'); const gr = (t) => G.rows.find((r) => r.id === t.dataset.id);
  document.addEventListener('pointerdown', (ev) => { down = true; if (pk && !pk.box.contains(ev.target) && !(ev.target.closest && ev.target.closest('[data-f="' + pk.uid + '"]'))) closePk(); }, true); ['pointerup', 'pointercancel'].forEach((n) => document.addEventListener(n, () => { down = false; }, true)); window.addEventListener('blur', () => { down = false; });
  document.addEventListener('focusout', (ev) => { hot = null; if (inH(ev)) later(30); });
  document.addEventListener('input', (ev) => { if (!inH(ev)) return; const t = ev.target, x = t.dataset.x; if (t.type === 'text') hot = t; if (x === 'hq') { W.hist.q = t.value; later(150); } else if (x === 'gq') { G.q = t.value; later(150); } else if (x === 'mto') { W.mail.to[t.dataset.id] = t.value; W.mail.src[t.dataset.id] = ''; } else if (x === 'mcc') W.mail.cc[t.dataset.id] = t.value; else if (x === 'gc') { gr(t)[t.dataset.k] = t.value; gEdit(); } else if (x === 'gkx') { gr(t).loai_ck = ckMake('DB', t.value); gEdit(); } else if (x === 'gkn') { gr(t).loai_ck = ckMake('KHAC', '', t.value); gEdit(); } });
  document.addEventListener('change', (ev) => {
    if (!inH(ev)) return; const t = ev.target, x = t.dataset.x, M = W.mail, H = W.hist; if (!x) return; if (files[x]) { const f = [...t.files]; t.value = ''; return run(x, f); }
    const tg = (s, id, on) => { if (on) s.add(id); else s.delete(id); };
    if (x === 'per') { const p = K.inputToPeriod(t.value); if (p) W.per = p; W.v++; } else if (x === 'iper') { const it = W.items.find((i) => i.uid === t.dataset.id); if (it) it.period = K.inputToPeriod(t.value); W.v++; } else if (x === 'msel') tg(M.sel, t.dataset.id, t.checked); else if (x === 'mall') M.ids.forEach((id) => { const r = recOf(id); if (r && !r.m && inGrp(r)) tg(M.sel, id, t.checked && X.mailList(M.to[id]).length > 0); }); else if (x === 'mkeep') M.keep = t.checked; else if (x === 'mto') { const r = recOf(t.dataset.id); tg(M.sel, t.dataset.id, X.mailList(t.value).length > 0 && !badMail(t.value).length && !(r && r.m)); }
    else if (x === 'hs') tg(H.sel, t.dataset.id, t.checked); else if (x === 'hsa') hList().forEach((r) => tg(H.sel, r.id, t.checked)); else if (x === 'hnh') { H.nhom = t.value; H.sel.clear(); } else if (x === 'gckf') G.ck = t.value; else if (x === 'gdf') G.data = t.value; else if (x === 'gkeep') { G.keep[t.dataset.id] = t.value; } else if (x === 'gk') { gr(t).loai_ck = ckMake(t.value, '', ''); gEdit(); } else return; if (t.type === 'text') later(30); else paint();
  });
  document.addEventListener('paste', (ev) => { if (!inH(ev)) return; const t = ev.target; if (t.dataset.x === 'gc') gPaste(ev, t.dataset.id, FK.indexOf(t.dataset.k)); });
  document.addEventListener('dragover', (ev) => { const b = ev.target.closest && ev.target.closest('[data-mdrop]'); if (b) { ev.preventDefault(); b.classList.add('m-dropActive'); } }); document.addEventListener('dragleave', (ev) => { const b = ev.target.closest && ev.target.closest('[data-mdrop]'); if (b && !b.contains(ev.relatedTarget)) b.classList.remove('m-dropActive'); }); document.addEventListener('drop', (ev) => { const b = ev.target.closest && ev.target.closest('[data-mdrop]'); if (!b) return; ev.preventDefault(); b.classList.remove('m-dropActive'); run(b.dataset.mdrop, [...ev.dataTransfer.files]); });
  window.addEventListener('beforeunload', (ev) => { if ((W.mail && W.mail.busy) || (G.rows && !D && gDirty())) ev.preventDefault(); });
}
function subHeavy() { // khách, lịch sử: chỉ tải khi mở workflow
  const db = caps().db; if (heavy || !db) return; heavy = 1; const er = (k) => () => { loaded[k] = 'err'; X.schedule(); };
  const on = (c, f) => db.collection(c).onSnapshot((s) => { f(s.docs.map((d) => [d.id, d.data()])); loaded[c] = 1; R.v++; if (!D && (c === 'mlxkh' || c === 'mlxad')) rematch(); X.schedule(); }, er(c));
  on('mlxkh', (L) => { R.khDocs = Object.fromEntries(L); }); on('mlxls', (L) => { R.ls = Object.fromEntries(L); X.needProfiles(L.map((x) => (x[1]._ || {}).by)); }); on('mlxck', (L) => { L.sort((a, b) => (a[0] < b[0] ? -1 : 1)); R.nCk = L.length; R.ck = L.flatMap((x) => x[1].rows || []); });
  on('mlxad', (L) => { L.sort((a, b) => (a[0] < b[0] ? -1 : 1)); R.nAd = L.length; R.ad = L.flatMap((x) => x[1].rows || []); R.adAt = (L[0] || [0, {}])[1].at || ''; });
  db.doc('mlxalias/main').onSnapshot((s) => { R.alias = s.exists ? Object.assign({}, s.data()) : {}; R.aliasDoc = !!s.exists; R.v++; if (!D) rematch(); X.schedule(); }, er('alias'));
}
/* trả về lý do chưa mở được, hoặc '' */
function block() {
  if (D) return ''; if (!wfReal) return '<div class="alert">Workflow Bảng kê taxi MLX chưa kích hoạt. <a href="#workflows">Về danh sách workflow</a></div>'; if (!canUse()) return '<div class="alert warn">Bạn chưa được thêm vào workflow này.</div>'; subHeavy();
  if (['mlxkh', 'mlxls'].some((k) => loaded[k] === 'err')) return '<div class="alert err">Không đọc được dữ liệu của workflow. Tải lại trang để thử lại.</div>'; return loaded.mlxkh && loaded.mlxls ? '' : '<p class="sub">Đang tải danh sách khách…</p>';
}
const setTab = (rest) => { const t = SKEL[rest[0]] ? rest[0] : 'moi'; if (t !== W.tab) { W.tab = t; closePk(); } };
window.MLX = {
  init(x) { X = x; acts(x.A); listen(); },
  start() { const db = caps().db; if (db) db.doc('mlxwf/main').onSnapshot((s) => { wfReal = s.exists ? Object.assign({ name: 'Bảng kê taxi MLX', status: 'active', roles: {}, admins: [] }, s.data(), { id: 'mlx' }) : null; X.schedule(); }, () => {}); },
  wf: () => wfReal, tasks: () => [],
  /* trang đang mở sẵn thì chỉ vẽ lại phần đổi, để không mất ô đang gõ */
  keep(rest) { if (!host() || block()) return false; setTab(rest); paint(); return true; },
  view(rest) { const b = block(); if (b) return b; setTab(rest); setTimeout(paint, 0); return '<div id="mlxr" class="mlxr"></div>'; },
  card() {
    const w = wfReal; if (!w && !canCreate()) return ''; if (w && !canUse()) return '';
    return '<article class="card big" style="' + (w ? 'border:2px solid var(--color-border-primary,var(--color-action-theme-primary))' : 'border-style:dashed') + '"><div class="row"><div class="col" style="gap:4px;flex:1;min-width:240px"><div class="row" style="gap:8px"><span style="font-size:17px;line-height:24px;font-weight:700">Bảng kê taxi MLX</span>' + X.tag(w ? 'Đang chạy' : 'Mẫu mới', w ? 'ok' : 'info') + '</div><span class="small muted">CS tải file XPAY, CMS, Be lên, kiểm tra rồi tải bảng kê từng khách, sau đó xác nhận gửi email. Chuyển từ tab MLX của Reconciliation.</span></div><button class="btn" data-a="mlx-demo">Thử với dữ liệu mẫu</button>' + (w ? '<a class="btn pri" href="#mlx-moi">Mở workflow</a>' : '<button class="btn pri" data-a="mlx-on">Kích hoạt</button>') + '</div></article>';
  }
};
})();
