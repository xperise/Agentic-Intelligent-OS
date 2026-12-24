/* ================= Workflow "Bảng kê taxi MLX" =================
   Rule đọc file, khớp khách, chiết khấu, dựng Excel nằm ở mlx-core.js (sinh từ repo Reconciliation, không sửa tay).
   File này: màn hình, đợt bảng kê, duyệt, master data. app.js gọi vào qua window.MLX (init, start, view, card, tasks, wf).
   Dữ liệu: mlxwf/main (thiết lập) · mlxkh/<nhóm> (khách, mỗi trường là một khách) · mlxalias/main (tên trên file → khách)
            mlxck/<nhóm> (bảng phân loại chiết khấu) · mlxruns/<đợt> · mlxparts/<đợt>-<n> (dòng tóm tắt bảng kê) · dòng giao dịch: 1 tệp JSON trong assets.
   KHÔNG đồng bộ master data từ Admin hay Mobility: danh sách mang qua một lần, sau đó sửa tại đây. */
(function () {
'use strict';
const K = window.MlxCore; let X = null; // X: tiện ích app.js cấp
const XLSX_MIME = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
const nf = new Intl.NumberFormat('vi-VN'); const N = (n) => nf.format(Math.round(n || 0));
const FIELDS = [['ma_khach_hang', 'Mã khách hàng'], ['ma_hop_dong', 'Mã hợp đồng'], ['ten_viet_tat', 'Tên viết tắt'], ['ten_cong_ty', 'Tên công ty'], ['dia_chi', 'Địa chỉ'], ['mst', 'MST'], ['loai_ck', 'Chiết khấu']];
const RUN_ST = { cho_duyet: ['Chờ duyệt', 'warn'], tra_ve: ['Bị trả về', 'err'], da_duyet: ['Đã duyệt, chờ phát hành', 'pri'], phat_hanh: ['Đã phát hành', 'ok'], huy: ['Đã huỷ', ''] };
const SRC = { XPAY: 'XPAY', CMS: 'CMS', BE: 'Be' };
const PER = 50, KH_DOC = 200, CK_DOC = 500, IT_DOC = 150;

/* ---------- kho dữ liệu: thật (db) hoặc thử (trong bộ nhớ, không lưu) ---------- */
const blank = () => ({ khDocs: {}, alias: {}, ck: [], runs: [], parts: {}, blobs: {}, v: 1 });
const R = blank(); let D = null; let wfReal = null; let heavy = 0, loaded = {};
const W = { items: [], rev: null, v: 1, busy: '', msg: null, per: null }; // bàn làm việc của đợt đang dựng
const st = () => D || R;
const touch = () => { st().v++; W.v++; };
const caps = () => X.caps();
const WF_DEF = { id: 'mlx', name: 'Bảng kê taxi MLX', status: 'active', approver: 'cao', roles: {}, admins: [] };
const wf = () => (D ? Object.assign({}, WF_DEF, { createdBy: X.S.me && X.S.me.id, demo: 1, approver: D.approver == null ? 'cao' : D.approver }) : wfReal);
const isPrep = () => { const w = wf(); return !!w && (D ? true : X.S.pv ? X.S.acting === 'ketoan' && X.canAct(w, 'ketoan') : X.canAct(w, 'ketoan')); };
const isAppr = () => { const w = wf(); return !!w && !!w.approver && (D ? true : X.S.pv ? X.S.acting === w.approver && X.canAct(w, w.approver) : X.canAct(w, w.approver)); };
const isAdm = () => { const w = wf(); return !!w && (D ? true : X.isAdmin(w)); };
const canCreate = () => !!(X.S.owner || X.S.wfs.some((w) => X.isAdmin(w)));
const sees = () => { const w = wfReal; return !!w && (X.realAdmin(w) || X.inRole(w, 'ketoan') || (w.approver && X.inRole(w, w.approver))); };

const memo = {}; const cached = (k, key, f) => { const m = memo[k]; if (m && m.key === key) return m.val; const val = f(); memo[k] = { key, val }; return val; };
const stKey = () => (D ? 'd' : 'r') + st().v;
const khs = () => cached('kh', stKey(), () => Object.entries(st().khDocs).flatMap(([doc, o]) => Object.entries(o).map(([id, c]) => Object.assign({ chiet_khau: 0, loai_ck: '' }, c, { id, _doc: doc }))).sort((a, b) => a.ten_cong_ty.localeCompare(b.ten_cong_ty, 'vi') || (a.id < b.id ? -1 : 1)));
const khMap = () => cached('khm', stKey(), () => new Map(khs().map((c) => [c.id, c])));
const lookCk = () => cached('ck', stKey(), () => K.makeLookup(st().ck));
const dupGroups = () => cached('dup', stKey(), () => K.findDupes(khs()));
const dupRep = () => cached('dupr', stKey(), () => { const m = new Map(), by = khMap(); dupGroups().filter((g) => g.strong).forEach((g) => { const rep = K.bestOf(g.ids.map((i) => by.get(i)).filter(Boolean)).id; g.ids.forEach((i) => m.set(i, { rep, ids: g.ids, label: g.label })); }); return m; });
/* loại CK chọn trong master data ưu tiên; chưa chọn thì tra bảng phân loại */
const ckFor = (c) => (c.loai_ck && c.loai_ck.trim() ? { rule: K.parseRule(c.loai_ck), row: null, via: null } : lookCk()(c));

/* ---------- ghi dữ liệu ---------- */
const strip = (c) => { const o = {}; FIELDS.forEach(([k]) => { o[k] = String(c[k] == null ? '' : c[k]).trim(); }); return o; };
const wdoc = async (p, data, merge) => { await X.save(p, data, merge); };
async function putKh(list) { // thêm / sửa nhiều khách
  const s = st(), docs = {}; Object.entries(s.khDocs).forEach(([k, o]) => { docs[k] = Object.assign({}, o); });
  const where = new Map(); Object.entries(docs).forEach(([d, o]) => Object.keys(o).forEach((id) => where.set(id, d)));
  const patch = {}, fresh = new Set();
  let seq = Object.keys(docs).length;
  for (const c of list) {
    const id = c.id || X.rid(); let d = where.get(id);
    if (!d) { d = Object.keys(docs).find((k) => Object.keys(docs[k]).length < KH_DOC); if (!d) { do { d = 'p' + String(seq++).padStart(3, '0'); } while (docs[d]); docs[d] = {}; fresh.add(d); } }
    docs[d][id] = strip(c); where.set(id, d); (patch[d] = patch[d] || {})[id] = docs[d][id]; c.id = id;
  }
  if (!D) for (const [d, o] of Object.entries(patch)) await wdoc('mlxkh/' + d, fresh.has(d) ? docs[d] : o, !fresh.has(d));
  s.khDocs = docs; touch(); return list;
}
async function delKh(id) { const c = khMap().get(id); if (!c) return; const o = Object.assign({}, st().khDocs[c._doc]); delete o[id]; if (!D) await wdoc('mlxkh/' + c._doc, o); st().khDocs = Object.assign({}, st().khDocs, { [c._doc]: o }); touch(); }
async function putAlias(name, cid) {
  const k = K.aliasKey(name); if (!k || !cid) return; const row = { t: name.trim(), c: cid }; const had = Object.keys(st().alias).length > 0;
  if (!D) await wdoc('mlxalias/main', had ? { [k]: row } : { [k]: row }, had);
  st().alias = Object.assign({}, st().alias, { [k]: row }); touch();
}
async function putCk(rows) {
  if (!D) { const n = Math.ceil(rows.length / CK_DOC); for (let i = 0; i < n; i++) await wdoc('mlxck/p' + String(i).padStart(3, '0'), { rows: rows.slice(i * CK_DOC, (i + 1) * CK_DOC) }); for (let i = n; i < (R.nCk || 0); i++) await caps().db.doc('mlxck/p' + String(i).padStart(3, '0')).delete(); R.nCk = n; }
  st().ck = rows; touch();
}

/* ---------- gom file thành bảng kê: một khách + một kỳ = một bảng kê (theo ConverterView bản gốc) ---------- */
const prevMonth = () => { const d = new Date(); d.setDate(1); d.setMonth(d.getMonth() - 1); return { year: d.getFullYear(), month: d.getMonth() + 1 }; };
const defPer = () => W.per || prevMonth();
const liveItems = (exceptRun) => { const ok = new Map(st().runs.filter((r) => r.id !== exceptRun && !['tra_ve', 'huy'].includes(r.status)).map((r) => [r.id, r])); return Object.values(st().parts).flatMap((p) => (ok.has(p.run) ? p.items.map((it) => ({ it, run: ok.get(p.run) })) : [])); };
const BAC = { XPAY: 0, CMS: 1, BE: 2 };
function calc() {
  return cached('calc', stKey() + '|' + W.v, () => {
    const by = khMap(), dup = dupRep(), map = new Map(), gOf = new Map(), trung = new Map(), hs = new Map();
    for (const it of W.items) {
      if (it.status !== 'ready' || !it.parsed || !it.customerId || !by.has(it.customerId)) continue;
      const period = it.period || defPer(); const cid = (dup.get(it.customerId) || {}).rep || it.customerId; const key = cid + '|' + K.periodToKy(period);
      if (!map.has(key)) { map.set(key, { key, customerId: cid, period, files: [], rows: [], sources: [] }); hs.set(key, new Set()); }
      const h = hs.get(key); if (it.hash && h.has(it.hash)) { trung.set(it.uid, 'Trùng nội dung với file khác trong lần tải này'); continue; }
      if (it.hash) h.add(it.hash); map.get(key).files.push(it); gOf.set(it.uid, key);
    }
    const old = liveItems(W.rev);
    for (const g of map.values()) {
      g.files.sort((a, b) => (BAC[a.parsed.source] || 0) - (BAC[b.parsed.source] || 0)); // XPAY, CMS, Be; trong mỗi nguồn giữ thứ tự tải lên
      g.rows = g.files.flatMap((f) => f.parsed.rows); g.sources = g.files.flatMap((f) => f.parsed.rows.map(() => f.parsed.source));
      const c = by.get(g.customerId); g.ck = ckFor(c); g.disc = K.computeDiscount(g.rows.map((r) => r.soTien || 0), g.ck.rule, 0);
      g.total = g.files.reduce((n, f) => n + f.parsed.total, 0); g.zero = g.files.reduce((n, f) => n + f.parsed.zeroRows, 0);
      g.hash = g.files.map((f) => f.hash || '').sort().join('+');
      const ky = K.periodToKy(g.period), ids = (dup.get(g.customerId) || {}).ids || [g.customerId];
      const same = old.filter((o) => ids.includes(o.it.c) && o.it.ky === ky); const eq = same.find((o) => o.it.hash === g.hash);
      g.kind = eq ? { type: 'dup', reason: 'Đã có ở đợt ' + X.dshow(eq.run.at) + ' (' + eq.it.file + ')' } : same.length ? { type: 'rep' } : { type: 'new' };
    }
    const groups = [...map.values()]; const G = (uid) => map.get(gOf.get(uid));
    const skip = (it) => trung.has(it.uid) || (G(it.uid) || { kind: {} }).kind.type === 'dup';
    const out = groups.filter((g) => g.kind.type !== 'dup'); const act = W.items.filter((i) => !skip(i));
    const okc = (i) => i.status === 'ready' && i.customerId && by.has(i.customerId);
    const unk = (g) => !!(g && g.ck.rule && g.ck.rule.kind === 'UNKNOWN'); const ck0 = (g) => !!g && !g.ck.rule && g.disc.discount === 0;
    const cls = (it) => { if (it.status === 'error') return 'fix'; if (it.status !== 'ready') return 'skip'; const g = G(it.uid); if (trung.has(it.uid) || (g && g.kind.type === 'dup')) return 'skip'; if (!okc(it) || unk(g)) return 'fix'; if (ck0(g)) return 'ck0'; if (g && dup.has(g.customerId)) return 'dup'; return 'ok'; };
    const cnt = { fix: 0, ck0: 0, dup: 0, ok: 0, skip: 0 }; const clsOf = new Map(); W.items.forEach((i) => { const c = cls(i); clsOf.set(i.uid, c); cnt[c]++; });
    const reading = W.items.some((i) => i.status === 'reading'); const block = act.filter((i) => !okc(i)).length;
    const nomatch = act.filter((i) => i.status === 'ready' && !okc(i));
    return { groups, G, trung, skip, out, act, cnt, clsOf, reading, block, nomatch, unk, ck0,
      rows: out.reduce((n, g) => n + g.rows.length, 0), total: out.reduce((n, g) => n + g.total, 0), disc: out.reduce((n, g) => n + g.disc.discount, 0), zero: out.reduce((n, g) => n + g.zero, 0),
      nomatchSum: nomatch.reduce((n, i) => n + i.parsed.total, 0), can: out.length > 0 && !block && !out.some(unk) && !reading };
  });
}
/* đúng công thức khối tổng hợp của file Excel */
const totalsOf = (total, disc) => { const net = total - disc, bv = Math.round(net / (1 + K.VAT_RATE)); return { bv, vat: net - bv, pay: net }; };
const autoMatch = (p) => { const a = st().alias[K.aliasKey(p.companyFromFile)]; if (a && khMap().has(a.c)) return a.c; const m = K.matchCustomer(K.hintsFromFile(p), khs()); return (m && m.id) || ''; };
const sha = async (buf) => Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', buf))).map((b) => b.toString(16).padStart(2, '0')).join('');
const breathe = () => new Promise((r) => setTimeout(r, 0));

async function addFiles(files) {
  const all = Array.from(files), list = all.filter((f) => /\.xlsx$/i.test(f.name)); const bad = all.length - list.length;
  W.msg = bad ? ['warn', 'Bỏ qua ' + bad + ' file không phải .xlsx'] : null; if (!list.length) { X.render(); return; }
  const fresh = list.map((f) => ({ uid: X.rid(), fileName: f.name, status: 'reading', customerId: '', period: null }));
  W.items = W.items.concat(fresh); W.v++; X.render();
  const EJ = await X.loadExcelJS(); const notes = [];
  for (let i = 0; i < list.length; i++) {
    const it = fresh[i]; let add;
    try {
      const buf = await list[i].arrayBuffer(); const hash = await sha(buf); const p = await K.parseRawFile(EJ, list[i].name, buf);
      if (p.parts) { // file master: mỗi công ty = 1 file raw riêng
        add = p.parts.map((q, k) => ({ uid: it.uid + 'x' + k, fileName: q.fileName, status: 'ready', parsed: q, hash: hash + '#' + K.companyKey(q.companyFromFile), customerId: autoMatch(q), period: q.periodFromFile }));
        notes.push(p.parts.length ? 'File master "' + list[i].name + '": tách thành ' + p.parts.length + ' công ty, ' + N(p.parts.reduce((n, q) => n + q.rows.length, 0)) + ' giao dịch' + (p.internalRows ? ' · bỏ ' + p.internalRows + ' giao dịch đơn vị Cygnus' : '') : 'File master "' + list[i].name + '" không có giao dịch nào để lập bảng kê');
      } else add = [Object.assign(it, { status: 'ready', parsed: p, hash, customerId: autoMatch(p), period: p.periodFromFile })];
    } catch (e) { add = [Object.assign(it, { status: 'error', error: (e && e.message) || 'Không đọc được file' })]; }
    const at = W.items.findIndex((x) => x.uid === it.uid); if (at >= 0) W.items = W.items.slice(0, at).concat(add, W.items.slice(at + 1));
    W.v++; X.schedule(); await breathe();
  }
  if (notes.length) W.msg = ['ok', notes.join('. ') + '.'];
  X.render();
}
async function pickCus(uid, cid) {
  const it = W.items.find((x) => x.uid === uid); if (!it) return; it.customerId = cid; W.v++;
  const name = String((it.parsed || {}).companyFromFile || '').trim(); if (!name) { X.render(); return; }
  const k = K.aliasKey(name); const m = K.matchCustomer(K.hintsFromFile(it.parsed), khs());
  W.items.forEach((x) => { if (x.status === 'ready' && K.aliasKey(x.parsed.companyFromFile) === k) x.customerId = cid; });
  if (!(m && m.id === cid && !st().alias[k])) { try { await putAlias(name, cid); X.toast('Đã ghi nhớ tên này cho lần sau'); } catch (e) { /* save đã báo lỗi */ } }
  W.v++; X.render();
}

/* ---------- lưu / mở lại dòng giao dịch của một đợt ---------- */
const DK = ['ngayGiaoDich', 'ngayDiThucTe', 'ngayHieuLuc'];
const enc = (r) => { const o = Object.assign({}, r); DK.forEach((k) => { if (o[k] instanceof Date) o[k] = { d: o[k].getTime() }; }); return o; };
const dec = (r) => { DK.forEach((k) => { if (r[k] && typeof r[k] === 'object') r[k] = new Date(r[k].d); }); return r; };
async function loadBlob(run) {
  const s = st(); if (s.blobs[run.blob]) return s.blobs[run.blob];
  if (D) throw new Error('Không còn dữ liệu thử của đợt này');
  const res = await fetch('/_blob/' + run.blob); if (!res.ok) throw new Error('Không mở được dữ liệu giao dịch của đợt (' + res.status + ')');
  const b = await res.json(); b.files.forEach((f) => f.parsed.rows.forEach(dec)); s.blobs[run.blob] = b; return b;
}
const itemsOf = (rid) => cached('it' + rid, stKey(), () => Object.values(st().parts).filter((p) => p.run === rid).sort((a, b) => a.n - b.n).flatMap((p) => p.items));
const runOf = (id) => st().runs.find((r) => r.id === id);
function groupInput(b, it) { const fs = it.fi.map((i) => b.files[i].parsed); const rows = fs.flatMap((f) => f.rows); return { customer: b.kh[it.c], period: K.inputToPeriod(it.ky), rows, sources: fs.flatMap((f) => f.rows.map(() => f.source)), discount: K.computeDiscount(rows.map((r) => r.soTien || 0), it.raw ? K.parseRule(it.raw) : null, 0) }; }

async function submit() {
  const C = calc(); if (!C.can || W.busy) return; const c0 = caps(); const w = wf();
  if (!D && !c0.assets) return X.toast('Tài khoản này chưa được lưu tệp trên trang (cần quyền chỉnh sửa trang)');
  W.busy = 'Đang lưu đợt…'; X.render();
  try {
    /* bổ sung MST / địa chỉ còn trống từ phần đầu file CMS: dùng cho bảng kê và ghi lại master data */
    const by = khMap(), fill = new Map();
    for (const g of C.out) {
      const c = by.get(g.customerId); const cms = g.files.map((f) => f.parsed).filter((p) => p.source === 'CMS');
      const mst = cms.map((p) => (p.mstFromFile || '').trim()).find(Boolean) || '', addr = cms.map((p) => (p.addrFromFile || '').trim()).find(Boolean) || '';
      if ((!c.mst.trim() && mst) || (!c.dia_chi.trim() && addr)) fill.set(c.id, Object.assign({}, c, { mst: c.mst.trim() ? c.mst : mst, dia_chi: c.dia_chi.trim() ? c.dia_chi : addr }));
    }
    const files = [], idx = new Map(), kh = {}, items = [];
    for (const g of C.out) {
      const c = fill.get(g.customerId) || by.get(g.customerId); kh[c.id] = Object.assign({ chiet_khau: 0 }, strip(c), { id: c.id });
      g.files.forEach((f) => { if (!idx.has(f.uid)) { idx.set(f.uid, files.length); files.push({ fileName: f.fileName, hash: f.hash, customerId: f.customerId, period: f.period, parsed: f.parsed }); } });
      const T = totalsOf(g.total, g.disc.discount), src = {}; g.sources.forEach((s) => { src[s] = (src[s] || 0) + 1; });
      const fl = []; if (C.ck0(g)) fl.push('ck0'); if (dupRep().has(g.customerId)) fl.push('dup'); if (g.kind.type === 'rep') fl.push('rep'); if (g.files.some((f) => !f.period)) fl.push('ky');
      items.push({ c: c.id, ten: c.ten_cong_ty, ma: c.ma_hop_dong || c.ma_khach_hang || '', ky: K.periodToKy(g.period), file: K.outputNames(c, g.period).fileName, n: g.rows.length, z: g.zero, total: g.total, disc: g.disc.discount, pay: T.pay, ck: g.disc.rule.label, raw: g.ck.rule ? g.ck.rule.raw : '', src, hash: g.hash, fi: g.files.map((f) => idx.get(f.uid)), fl });
    }
    if (fill.size) await putKh([...fill.values()]);
    const blob = { v: 1, files, kh }; let blobId = 'demo' + X.rid();
    if (!D) { const js = JSON.stringify({ v: 1, kh, files: files.map((f) => Object.assign({}, f, { parsed: Object.assign({}, f.parsed, { rows: f.parsed.rows.map(enc) }) })) }); const a = await c0.assets.upload(new Blob([js], { type: 'application/json' })); blobId = a.id; }
    const s = st(); s.blobs[blobId] = blob;
    const prev = W.rev ? runOf(W.rev) : null; const id = prev ? prev.id : X.rid(); const now = X.nowISO(); const need = !!w.approver; const nP = Math.ceil(items.length / IT_DOC);
    const note = C.act.length !== W.items.length ? 'Bỏ qua ' + (W.items.length - C.act.length) + ' file đã xử lý hoặc trùng' : '';
    const run = { at: prev ? prev.at : now, by: X.S.me && X.S.me.id, subAt: now, status: need ? 'cho_duyet' : 'da_duyet', round: ((prev || {}).round || 0) + 1, kys: [...new Set(items.map((i) => i.ky))].sort(), nFile: files.length, nBk: items.length, nRow: C.rows, total: C.total, disc: C.disc, pay: C.total - C.disc, nCk0: items.filter((i) => i.fl.includes('ck0')).length, nDup: items.filter((i) => i.fl.includes('dup')).length, nRep: items.filter((i) => i.fl.includes('rep')).length, blob: blobId, nPart: nP,
      hist: ((prev || {}).hist || []).concat([{ at: now, uid: (X.S.me && X.S.me.id) || null, act: prev ? 'nộp lại' : need ? 'dựng và nộp duyệt' : 'dựng bảng kê (không cần duyệt)', note }]) };
    const parts = {}; for (let i = 0; i < nP; i++) parts[id + '-' + i] = { run: id, n: i, items: items.slice(i * IT_DOC, (i + 1) * IT_DOC) };
    if (!D) { for (const [k, p] of Object.entries(parts)) await wdoc('mlxparts/' + k, p); await wdoc('mlxruns/' + id, run); for (let i = nP; i < ((prev || {}).nPart || 0); i++) await c0.db.doc('mlxparts/' + id + '-' + i).delete(); }
    const keep = {}; Object.entries(s.parts).forEach(([k, p]) => { if (p.run !== id) keep[k] = p; }); s.parts = Object.assign(keep, parts);
    s.runs = s.runs.filter((r) => r.id !== id).concat([Object.assign({ id }, run)]);
    if (!D) { X.logEv('mlx', run.hist[run.hist.length - 1].act, N(items.length) + ' bảng kê MLX ' + run.kys.map(K.kyShort).join(', '), id); if (need) X.notify(X.roleUids(w, w.approver), { kind: 'cho_duyet', href: '#mlx-dot-' + id, t: 'Đợt ' + N(items.length) + ' bảng kê taxi MLX ' + run.kys.map(K.kyShort).join(', ') + ' chờ bạn duyệt' }); }
    W.items = []; W.rev = null; W.msg = null; touch(); location.hash = '#mlx-dot-' + id;
    X.toast((need ? 'Đã nộp duyệt ' : 'Đã dựng ') + N(items.length) + ' bảng kê' + (fill.size ? ' · bổ sung MST / địa chỉ cho ' + fill.size + ' khách' : ''));
  } finally { W.busy = ''; X.render(); }
}
async function setRun(id, patch, act, note) {
  const r = runOf(id); const hist = (r.hist || []).concat([{ at: X.nowISO(), uid: (X.S.me && X.S.me.id) || null, act, note: note || '' }]); const p = Object.assign({}, patch, { hist });
  if (!D) { await wdoc('mlxruns/' + id, p, true); X.logEv('mlx', act, 'đợt bảng kê MLX ' + r.kys.map(K.kyShort).join(', ') + (note ? ': ' + note : ''), id); }
  st().runs = st().runs.map((x) => (x.id === id ? Object.assign({}, x, p) : x)); touch(); X.render();
}
let zipP = null; const loadZip = () => zipP || (zipP = new Promise((res, rej) => { if (window.JSZip) return res(window.JSZip); const s = document.createElement('script'); s.src = 'https://cdnjs.cloudflare.com/ajax/libs/jszip/3.10.1/jszip.min.js'; s.onload = () => res(window.JSZip); s.onerror = () => { zipP = null; rej(new Error('Không tải được thư viện nén ZIP')); }; document.head.appendChild(s); }));
async function saveFile(name, data) { const d = caps().downloads; if (!d) throw new Error('Trang này chưa được phép tải file'); try { await d.save({ filename: name, data }); return true; } catch (e) { if (e && e.code === 'declined') return false; throw new Error('Chưa tải được file: ' + ((e && e.code) || 'bị từ chối')); } }
async function dlOne(input) { const EJ = await X.loadExcelJS(); const o = await K.buildStatement(EJ, input); return saveFile(o.fileName, new Blob([o.buffer], { type: XLSX_MIME })); }
async function dlAll(run) {
  const b = await loadBlob(run), its = itemsOf(run.id); if (!its.length) throw new Error('Đang tải danh sách bảng kê, thử lại sau giây lát');
  if (its.length === 1) return dlOne(groupInput(b, its[0]));
  const EJ = await X.loadExcelJS(); const Z = new (await loadZip())(); const seen = new Map();
  for (let i = 0; i < its.length; i++) {
    const o = await K.buildStatement(EJ, groupInput(b, its[i])); let f = o.fileName; const n = seen.get(f) || 0; seen.set(f, n + 1); if (n) f = f.replace(/\.xlsx$/i, ' (' + (n + 1) + ').xlsx');
    Z.file(f, o.buffer); if (i % 5 === 0) { W.busy = 'Đang dựng Excel ' + (i + 1) + '/' + its.length; X.render(); await breathe(); }
  }
  return saveFile('Bang_ke_MLX_' + (run.kys.length === 1 ? K.kyShort(run.kys[0]) : X.nowISO().slice(0, 10)) + '.zip', await Z.generateAsync({ type: 'blob' }));
}

/* ---------- giao diện: mảnh dùng chung ---------- */
const e = (v) => X.esc(v);
const kpi = (l, v, s) => '<div class="kpi" style="cursor:default"><span>' + l + '</span><b>' + v + '</b><span>' + (s || '') + '</span></div>';
const pager = (k, n) => { const p = Math.min(+(X.S.draft['lp-' + k] || 0), Math.max(0, Math.ceil(n / PER) - 1)); return { p, from: p * PER, to: Math.min(n, (p + 1) * PER), html: n > PER ? '<div class="row small"><span class="muted">' + N(p * PER + 1) + '–' + N(Math.min(n, (p + 1) * PER)) + ' / ' + N(n) + '</span><button class="btn sm sp" data-a="lp" data-k="' + k + '" data-v="' + (p - 1) + '"' + (p ? '' : ' disabled') + '>Trước</button><button class="btn sm" data-a="lp" data-k="' + k + '" data-v="' + (p + 1) + '"' + ((p + 1) * PER < n ? '' : ' disabled') + '>Sau</button></div>' : '' }; };
const search = (k, ph) => '<input type="search" id="lq-' + k + '" data-lq="' + k + '" value="' + e(X.S.draft['lq-' + k] || '') + '" placeholder="' + ph + '" aria-label="' + ph + '" style="max-width:320px">';
const q = (k) => K.companyKey(X.S.draft['lq-' + k] || '');
const chips = (k, cur, list) => '<div class="chips" role="group">' + list.filter(Boolean).map(([v, l, n]) => '<button data-a="mlx-f" data-k="' + k + '" data-v="' + v + '" class="' + (cur === v ? 'on' : '') + '" aria-pressed="' + (cur === v) + '">' + l + (n == null ? '' : ' <b>' + N(n) + '</b>') + '</button>').join('') + '</div>';
const flt = (k, d) => (X.S.draft['mlxf-' + k] == null ? d : X.S.draft['mlxf-' + k]);
const alertBox = (t, h) => '<div class="alert ' + t + '">' + h + '</div>';
const FL = { ck0: ['Chiết khấu 0%', 'warn', 'Khách chưa có loại chiết khấu'], dup: ['Trùng master data', 'warn', 'Khách có nhiều dòng trong master data, đã gộp thành một bảng kê'], rep: ['Thay bản cũ', 'info', 'Kỳ này đã có bảng kê cho khách từ bộ file khác'], ky: ['Kỳ mặc định', '', 'File không cho biết kỳ'] };
const flags = (fl) => (fl || []).map((f) => '<span title="' + e(FL[f][2]) + '">' + X.tag(FL[f][0], FL[f][1]) + '</span>').join(' ');
const TABS = [['tongquan', 'Tổng quan'], ['moi', 'Dựng đợt mới'], ['khach', 'Master data khách'], ['lichsu', 'Lịch sử bảng kê'], ['quytrinh', 'Quy trình & rule']];
function head(tab) {
  const w = wf(); const nW = W.items.length;
  return (D ? '<div class="alert info"><div class="row"><span style="flex:1"><b>Đang thử với dữ liệu mẫu.</b> Khách và số tiền là giả, không lưu vào hệ thống. Bạn đóng được cả vai Kế toán lẫn người duyệt.</span><button class="btn sm" data-a="mlx-demo-x">Thoát chế độ thử</button></div></div>' : '')
    + '<div class="wfhead"><div class="row"><div class="col" style="gap:2px"><a class="small b" href="#workflows">‹ Tất cả workflow</a><div class="row" style="gap:8px"><span style="font-size:20px;line-height:28px;font-weight:700">' + e(w.name) + '</span>' + X.tag(D ? 'Chạy thử' : 'Đang chạy', D ? 'info' : 'ok') + '</div><span class="small muted">' + N(khs().length) + ' khách · ' + N(st().runs.length) + ' đợt · duyệt: ' + e(w.approver ? X.RNAME[w.approver] || w.approver : 'không cần') + '</span></div><span class="sp"></span>' + (isPrep() && tab !== 'moi' ? '<a class="btn pri" href="#mlx-moi">' + X.ic('upload', 's') + (nW ? 'Tiếp tục đợt đang dựng' : 'Dựng đợt mới') + '</a>' : '') + '</div>'
    + '<nav class="tabs" aria-label="Các phần của workflow">' + TABS.filter(([k]) => k !== 'moi' || isPrep()).map(([k, l]) => '<a href="#mlx-' + k + '" class="' + (k === tab ? 'on' : '') + '"' + (k === tab ? ' aria-current="page"' : '') + '>' + l + (k === 'moi' && nW ? '<span class="cnt">' + N(nW) + '</span>' : '') + '</a>').join('') + '</nav></div>';
}
const chain = (i, run) => { const w = wf(); const S4 = [['1', 'Tải file, khớp khách', 'Kế toán'], ['2', 'Kiểm, dựng bảng kê', 'Kế toán']].concat(w.approver || (run && run.status === 'cho_duyet') ? [['3', 'Duyệt cả đợt', X.RNAME[w.approver] || '']] : []).concat([[w.approver ? '4' : '3', 'Phát hành', 'Kế toán']]); return '<div class="chain">' + S4.map(([n, l, r], k) => '<div class="st' + (k < i ? ' done' : k === i ? ' cur' : '') + '"><span class="small muted">Bước ' + n + '</span><b>' + l + '</b><span class="small muted">' + e(r) + '</span></div>').join('') + '</div>'; };
const runLine = (r) => '<a class="task" href="#mlx-dot-' + r.id + '"><span class="ic32" style="background:var(--color-surface-primary);color:var(--color-action-theme-primary-active)">' + X.ic('file', 's') + '</span><span class="col" style="gap:0;flex:1"><b>' + r.kys.map(K.kyLabel).join(', ') + ' · ' + N(r.nBk) + ' bảng kê</b><span class="small muted">' + X.tshow(r.subAt || r.at) + ' · ' + e(X.pname(r.by)) + ' · thanh toán ' + N(r.pay) + ' đ</span></span>' + X.tag(RUN_ST[r.status][0], RUN_ST[r.status][1]) + '</a>';
const runsNew = () => st().runs.slice().sort((a, b) => String(b.subAt || b.at).localeCompare(String(a.subAt || a.at)));

/* ---------- các trang ---------- */
function vHome() {
  const L = runsNew(), n = (s) => L.filter((r) => r.status === s).length; const no = !khs().length;
  const done = L.filter((r) => r.status === 'phat_hanh');
  return (no ? '<section class="card big"><h2>Bắt đầu: nạp danh sách khách hiện tại</h2><ol class="small" style="margin:0;padding-left:18px;line-height:22px"><li>Mở tab <b>MLX › Master data khách hàng</b> trên trang Reconciliation, bấm <b>Tải template</b>. File tải về có sẵn toàn bộ khách.</li><li>Thả file đó vào đây. Danh sách được mang qua nguyên vẹn, không đồng bộ với nơi khác.</li></ol>' + (isPrep() ? dropKh() : '') + '</section>' : '')
    + '<div class="g4">' + kpi('Khách trong master data', N(khs().length), N(khs().filter((c) => !ckFor(c).rule).length) + ' chưa có loại chiết khấu') + kpi('Đợt chờ duyệt', n('cho_duyet'), 'ở ' + e(X.RNAME[wf().approver] || 'không cần duyệt')) + kpi('Chờ phát hành', n('da_duyet'), 'đã duyệt, chưa tải gửi khách') + kpi('Bảng kê đã phát hành', N(done.reduce((s, r) => s + r.nBk, 0)), done.length + ' đợt') + '</div>'
    + '<section class="card"><div class="row"><h2>Các đợt bảng kê</h2>' + (!D ? '<button class="btn ghost sm sp" data-a="mlx-demo">Thử với dữ liệu mẫu</button>' : '') + '</div>' + (L.length ? '<div class="col">' + L.slice(0, 20).map(runLine).join('') + '</div>' : '<div class="empty">Chưa có đợt nào.' + (isPrep() ? '<a class="btn pri" href="#mlx-moi">Dựng đợt mới</a>' : '') + '</div>') + '</section>';
}
const dropKh = () => '<label class="drop" data-mlxdrop="kh"><b>Thả file Master_data_MLX_….xlsx vào đây hoặc bấm để chọn</b><span class="small muted">Dòng cùng mã hợp đồng hoặc cùng tên được cập nhật, còn lại thêm mới</span><input type="file" accept=".xlsx" data-mlxf="kh" class="sr"></label>';

function vNew() {
  if (!isPrep()) return alertBox('warn', 'Chỉ Kế toán của workflow này dựng được bảng kê.');
  const C = calc(), by = khMap(), has = W.items.length > 0; const f = flt('new', 'all');
  const Q = q('mlxnew'); const RK = { fix: 0, ck0: 1, dup: 2, ok: 3, skip: 4 };
  const list = W.items.map((it, i) => ({ it, i, c: C.clsOf.get(it.uid) })).filter((x) => (f === 'all' || x.c === f) && (!Q || K.companyKey(x.it.fileName + ' ' + ((by.get(x.it.customerId) || {}).ten_cong_ty || '')).includes(Q))).sort((a, b) => RK[a.c] - RK[b.c] || a.i - b.i);
  const P = pager('mlxnew', list.length); const rev = W.rev && runOf(W.rev); const lastRet = rev && (rev.hist || []).slice().reverse().find((h) => h.act === 'trả về');
  const row = ({ it, c }) => {
    const cu = by.get(it.customerId), g = C.G(it.uid), p = it.parsed, per = it.period || defPer(); const unk = C.unk(g);
    const stt = it.status === 'reading' ? X.tag('Đang đọc…') : it.status === 'error' ? X.tag('Lỗi đọc file', 'err') + '<div class="small">' + e(it.error) + '</div>' : c === 'skip' ? X.tag('Bỏ qua') + '<div class="small muted">' + e(C.trung.get(it.uid) || g.kind.reason) + '</div>' : !cu ? X.tag('Chưa khớp khách', 'err') : unk ? X.tag('Rule chiết khấu khác', 'err') + '<div class="small">“' + e(g.ck.rule.label) + '” cần được khai báo</div>' : (c === 'ok' ? X.tag('Sẵn sàng', 'ok') : c === 'ck0' ? flags(['ck0']) : flags(['dup'])) + (g.kind.type === 'rep' ? ' ' + flags(['rep']) : '');
    return '<tr' + (c === 'skip' ? ' style="opacity:.6"' : '') + '><td style="min-width:230px"><div class="row" style="gap:6px;flex-wrap:nowrap;align-items:flex-start">' + (p ? X.tag(SRC[p.source], p.source === 'XPAY' ? 'info' : p.source === 'CMS' ? 'ai' : 'pri') : '') + '<b>' + e(p ? p.companyFromFile : it.fileName) + '</b></div>' + (p ? '<div class="small muted" style="word-break:break-word">' + e(it.fileName.split(' › ')[0]) + (p.mstFromFile ? ' · MST ' + e(p.mstFromFile) : '') + '</div>' : '') + '<div style="margin-top:4px">' + stt + '</div></td>'
      + '<td>' + (it.status !== 'ready' ? '' : cu ? '<button class="lnk" style="text-align:left" data-a="mlx-pick" data-id="' + it.uid + '" title="Đổi khách">' + e(cu.ten_cong_ty) + '</button><div class="small muted">' + e([cu.ma_hop_dong && 'HĐ ' + cu.ma_hop_dong, cu.mst && 'MST ' + cu.mst].filter(Boolean).join(' · ')) + ((st().alias[K.aliasKey(p.companyFromFile)] || {}).c === cu.id ? ' · khớp theo tên đã ghi nhớ' : '') + '</div>' : '<div class="row" style="gap:6px"><button class="btn sm pri" data-a="mlx-pick" data-id="' + it.uid + '">Chọn khách</button><button class="btn sm" data-a="mlx-newkh" data-id="' + it.uid + '">Tạo khách mới</button></div>') + '</td>'
      + '<td><input type="month" id="mlxp-' + it.uid + '" data-mlxper="' + it.uid + '" value="' + K.periodToInput(per) + '" aria-label="Kỳ" style="width:150px;min-height:32px;padding:4px 8px"' + (it.status === 'ready' ? '' : ' disabled') + '>' + (it.status === 'ready' && !it.period ? '<div class="small muted">kỳ mặc định</div>' : '') + '</td>'
      + '<td class="n">' + (p ? N(p.total) + '<div class="small muted">' + N(p.rows.length) + ' dòng' + (p.zeroRows ? ', bỏ ' + p.zeroRows + ' dòng 0đ' : '') + '</div>' : '') + '</td>'
      + '<td>' + (g && c !== 'skip' && !unk ? '<button class="lnk" style="text-align:left" data-a="mlx-pv" data-k="' + e(g.key) + '" title="Xem cách tính">' + e(g.disc.rule.label) + '</button><div class="small muted">' + N(g.disc.discount) + ' đ trên ' + N(g.disc.total) + (g.files.length > 1 ? ' · gộp ' + g.files.length + ' file' : '') + '</div>' + (g.ck.note ? '<div class="small muted">' + e(g.ck.note) + '</div>' : '') : '') + '</td><td><button class="btn ghost sm" data-a="mlx-rm" data-id="' + it.uid + '" aria-label="Bỏ file này">✕</button></td></tr>';
  };
  return chain(has ? 1 : 0)
    + (rev ? alertBox('err', '<b>Đang sửa đợt bị trả về.</b> ' + e((lastRet && lastRet.note) || '')) : '')
    + (!khs().length ? alertBox('warn', 'Master data đang trống nên chưa khớp được khách. <a href="#mlx-tongquan">Nạp danh sách khách trước</a>.') : '')
    + '<label class="drop" data-mlxdrop="raw"' + (has ? ' style="padding:14px"' : '') + '><b>Thả file XPAY, file master nhiều công ty, bảng kê CMS và Be vào đây hoặc bấm để chọn</b><span class="small muted">Tự nhận loại file, khớp khách và gộp giao dịch cùng khách, cùng kỳ (26 đến 25) vào một bảng kê</span><input type="file" accept=".xlsx" multiple data-mlxf="raw" class="sr"></label>'
    + (W.msg ? alertBox(W.msg[0], e(W.msg[1])) : '')
    + (!has ? '<div class="row small muted"><label class="row" style="gap:8px">Kỳ dùng khi file không ghi kỳ <input type="month" id="mlx-defper" data-mlxper="*" value="' + K.periodToInput(defPer()) + '" style="width:160px"></label></div>' : '<div class="g4">' + kpi('Bảng kê sẽ dựng', N(C.out.length), 'từ ' + N(C.act.length) + ' file / công ty') + kpi('Giao dịch', N(C.rows), C.zero ? 'đã bỏ ' + N(C.zero) + ' dòng 0đ' : 'gộp XPAY, CMS và Be') + kpi('Tổng tiền', N(C.total), C.nomatchSum ? '<span style="color:var(--color-content-negative)">chưa tính ' + N(C.nomatchSum) + ' đ chưa khớp khách</span>' : 'trước chiết khấu, gồm VAT') + kpi('Chiết khấu', N(C.disc), 'còn thanh toán ' + N(C.total - C.disc)) + '</div>'
      + '<section class="card"><div class="row"><h2>Kiểm trước khi nộp</h2><span class="sp"></span><button class="btn ghost" data-a="mlx-clear"' + (W.busy ? ' disabled' : '') + '>Xoá hết</button><button class="btn pri" data-a="mlx-submit"' + (C.can && !W.busy ? '' : ' disabled') + '>' + (W.busy || (wf().approver ? 'Nộp duyệt ' : 'Dựng ') + N(C.out.length) + ' bảng kê') + '</button></div>'
      + (C.reading ? alertBox('', 'Đang đọc file…') : C.cnt.fix ? alertBox('err', '<b>' + N(C.cnt.fix) + ' dòng cần xử lý</b> trước khi nộp: chọn khách, tạo khách mới, hoặc bỏ file.') : C.can ? alertBox('ok', 'Đã khớp đủ khách.' + (C.cnt.ck0 ? ' ' + N(C.cnt.ck0) + ' dòng chiết khấu 0% vẫn nộp được, người duyệt sẽ thấy.' : '')) : '')
      + '<div class="row">' + chips('new', f, [['all', 'Tất cả', W.items.length], ['fix', 'Cần xử lý', C.cnt.fix], ['ck0', 'Chiết khấu 0%', C.cnt.ck0], ['dup', 'Trùng master data', C.cnt.dup], ['ok', 'Sẵn sàng', C.cnt.ok], C.cnt.skip ? ['skip', 'Bỏ qua', C.cnt.skip] : null]) + '<span class="sp"></span>' + search('mlxnew', 'Tìm theo công ty, tên file') + '</div>'
      + '<div class="tw"><table><thead><tr><th>Trên file</th><th>Khách (master data)</th><th>Kỳ</th><th class="n">Tổng tiền</th><th>Chiết khấu</th><th></th></tr></thead><tbody>' + (list.slice(P.from, P.to).map(row).join('') || '<tr><td colspan="6" class="muted">Không có dòng nào.</td></tr>') + '</tbody></table></div>' + P.html + '</section>');
}

function vRun(id) {
  const r = runOf(id); if (!r) return alertBox('', heavy && !D && !loaded.runs ? 'Đang tải…' : 'Không tìm thấy đợt này.');
  const its = itemsOf(id), f = flt('run', 'all'), Q = q('mlxrun'); const has = (k) => its.filter((i) => i.fl.includes(k)).length;
  const L = its.filter((i) => (f === 'all' || i.fl.includes(f)) && (!Q || K.companyKey(i.ten + ' ' + i.ma).includes(Q))).sort((a, b) => b.fl.length - a.fl.length || b.pay - a.pay); const P = pager('mlxrun', L.length);
  const step = { cho_duyet: 2, tra_ve: 1, da_duyet: wf().approver ? 3 : 2, phat_hanh: 9, huy: 0 }[r.status]; const bz = !!W.busy; const ret = (r.hist || []).slice().reverse().find((h) => h.act === 'trả về');
  const btn = r.status === 'cho_duyet' ? (isAppr() ? '<button class="btn dan" data-a="mlx-ret" data-id="' + id + '">Trả về</button><button class="btn pri" data-a="mlx-ok" data-id="' + id + '">' + X.ic('check', 's') + 'Duyệt cả đợt</button>' : '<span class="small muted">Chờ ' + e(X.RNAME[wf().approver] || '') + ' duyệt</span>')
    : r.status === 'tra_ve' ? (isPrep() ? '<button class="btn dan" data-a="mlx-huy" data-id="' + id + '">Huỷ đợt</button><button class="btn pri" data-a="mlx-fix" data-id="' + id + '"' + (bz ? ' disabled' : '') + '>Mở lại để sửa</button>' : '')
    : (r.status === 'da_duyet' || r.status === 'phat_hanh') && isPrep() ? '<button class="btn ' + (r.status === 'da_duyet' ? 'pri' : '') + '" data-a="mlx-pub" data-id="' + id + '"' + (bz ? ' disabled' : '') + '>' + X.ic('down', 's') + (W.busy || (r.status === 'da_duyet' ? 'Tải ' + N(r.nBk) + ' bảng kê & phát hành' : 'Tải lại cả đợt')) + '</button>' : '';
  return chain(step, r)
    + (r.status === 'tra_ve' && ret ? alertBox('err', '<b>' + e(X.pname(ret.uid)) + ' trả về:</b> ' + e(ret.note)) : '')
    + '<section class="card"><div class="row"><div class="col" style="gap:2px"><div class="row" style="gap:8px"><h1 style="font-size:24px;line-height:32px">Bảng kê ' + r.kys.map((k) => K.kyLabel(k).toLowerCase()).join(', ') + '</h1>' + X.tag(RUN_ST[r.status][0], RUN_ST[r.status][1]) + '</div><span class="small muted">' + e(X.pname(r.by)) + ' nộp ' + X.tshow(r.subAt) + (r.round > 1 ? ' · lần ' + r.round : '') + '</span></div><span class="sp"></span>' + btn + '</div>'
    + '<div class="g4">' + kpi('Bảng kê', N(r.nBk), 'từ ' + N(r.nFile) + ' file / công ty') + kpi('Cước phí', N(r.total), N(r.nRow) + ' giao dịch') + kpi('Chiết khấu', N(r.disc), (r.total ? (r.disc / r.total * 100).toFixed(1).replace('.', ',') : '0') + '% cước phí') + kpi('Tổng thanh toán', N(r.pay), 'gồm VAT 8%') + '</div>'
    + (r.status === 'cho_duyet' && (r.nCk0 || r.nDup || r.nRep) ? alertBox('warn', '<b>Nên xem trước khi duyệt:</b> ' + [r.nCk0 && N(r.nCk0) + ' khách chiết khấu 0% vì chưa có loại chiết khấu', r.nDup && N(r.nDup) + ' khách trùng dòng trong master data', r.nRep && N(r.nRep) + ' bảng kê thay bản cũ cùng kỳ'].filter(Boolean).join('; ') + '.') : '') + '</section>'
    + '<section class="card"><div class="row">' + chips('run', f, [['all', 'Tất cả', its.length], ['ck0', 'Chiết khấu 0%', has('ck0')], ['dup', 'Trùng master data', has('dup')], ['rep', 'Thay bản cũ', has('rep')], has('ky') ? ['ky', 'Kỳ mặc định', has('ky')] : null]) + '<span class="sp"></span>' + search('mlxrun', 'Tìm khách, mã hợp đồng') + '</div>'
    + '<div class="tw"><table><thead><tr><th>Khách</th><th>Kỳ</th><th>Nguồn</th><th class="n">Cước phí</th><th>Loại chiết khấu</th><th class="n">Chiết khấu</th><th class="n">Thanh toán</th><th></th></tr></thead><tbody>' + (L.slice(P.from, P.to).map((i) => '<tr><td><button class="lnk b" data-a="mlx-pvr" data-id="' + id + '" data-c="' + e(i.c) + '" data-ky="' + i.ky + '" style="text-align:left">' + e(i.ten) + '</button><div class="small muted">' + e(i.ma) + '</div>' + (i.fl.length ? '<div class="row" style="gap:4px;margin-top:4px">' + flags(i.fl) + '</div>' : '') + '</td><td>' + K.kyShort(i.ky) + '</td><td class="small">' + Object.entries(i.src).map(([s, n]) => SRC[s] + ' ' + N(n)).join('<br>') + '</td><td class="n">' + N(i.total) + '</td><td class="small">' + e(i.ck) + '</td><td class="n">' + N(i.disc) + '</td><td class="n"><b>' + N(i.pay) + '</b></td><td><button class="btn sm ghost" data-a="mlx-dl1" data-id="' + id + '" data-c="' + e(i.c) + '" data-ky="' + i.ky + '" aria-label="Tải Excel ' + e(i.ten) + '">' + X.ic('down', 's') + 'Excel</button></td></tr>').join('') || '<tr><td colspan="8" class="muted">' + (its.length ? 'Không có bảng kê nào khớp.' : 'Đang tải danh sách…') + '</td></tr>') + '</tbody></table></div>' + P.html + '</section>'
    + '<section class="card"><h2>Nhật ký đợt</h2><div class="list">' + (r.hist || []).slice().reverse().map((h) => '<div class="small"><b>' + e(X.pname(h.uid)) + '</b> ' + e(h.act) + ' <span class="muted">· ' + X.tshow(h.at) + '</span>' + (h.note ? '<div>' + e(h.note) + '</div>' : '') + '</div>').join('') + '</div></section>';
}

function vKh() {
  const all = khs(), Q = q('mlxkh'), f = flt('kh', 'all'), dupIds = new Set(dupGroups().flatMap((g) => g.ids));
  const ckk = (c) => { const r = ckFor(c).rule; return r ? r.kind : 'NONE'; }; const T = { all: () => 1, none: (c) => ckk(c) === 'NONE', CK4: (c) => ckk(c) === 'CK4', CK5: (c) => ckk(c) === 'CK5', FLAT: (c) => ckk(c) === 'FLAT', SGS: (c) => ckk(c) === 'SGS', UNKNOWN: (c) => ckk(c) === 'UNKNOWN', dup: (c) => dupIds.has(c.id), miss: (c) => !c.mst || !c.dia_chi || !c.ma_hop_dong };
  const cnt = cached('khcnt', stKey(), () => Object.fromEntries(Object.keys(T).map((k) => [k, all.filter(T[k]).length])));
  const L = all.filter((c) => T[f](c) && (!Q || FIELDS.some(([k]) => K.companyKey(c[k]).includes(Q)))); const P = pager('mlxkh', L.length); const ed = isPrep() || isAdm();
  return '<section class="card"><div class="row"><div class="col" style="gap:2px"><h2>Master data khách</h2><span class="small muted">Danh sách độc lập, không tự đồng bộ từ Admin hay Mobility. Sửa ở đây thì đợt dựng sau dùng ngay.</span></div><span class="sp"></span>' + (all.length ? '<button class="btn" data-a="mlx-khdl">' + X.ic('down', 's') + 'Tải danh sách</button>' : '') + (ed ? '<button class="btn pri" data-a="mlx-khed">' + X.ic('plus', 's') + 'Thêm khách</button>' : '') + '</div>'
    + (W.khMsg ? alertBox(W.khMsg[0], e(W.khMsg[1])) : '')
    + (all.length ? '<div class="row">' + chips('kh', f, [['all', 'Tất cả', cnt.all], ['none', 'Chưa có chiết khấu', cnt.none], ['CK4', 'CK 4', cnt.CK4], ['CK5', 'CK 5', cnt.CK5], ['FLAT', 'CK đặc biệt', cnt.FLAT], ['SGS', 'SGS', cnt.SGS], cnt.UNKNOWN ? ['UNKNOWN', 'Rule khác', cnt.UNKNOWN] : null, ['dup', 'Nghi trùng', cnt.dup], ['miss', 'Thiếu mã HĐ / MST / địa chỉ', cnt.miss]]) + '</div>' + search('mlxkh', 'Tìm tên, mã, MST, địa chỉ')
      + '<div class="tw"><table><thead><tr><th>Mã KH</th><th>Mã HĐ</th><th>Tên công ty</th><th>MST</th><th>Địa chỉ</th><th>Chiết khấu</th></tr></thead><tbody>' + (L.slice(P.from, P.to).map((c) => { const r = ckFor(c); return '<tr><td>' + e(c.ma_khach_hang) + '</td><td>' + e(c.ma_hop_dong) + '</td><td>' + (ed ? '<button class="lnk b" data-a="mlx-khed" data-id="' + e(c.id) + '" style="text-align:left">' + e(c.ten_cong_ty) + '</button>' : '<b>' + e(c.ten_cong_ty) + '</b>') + '<div class="small muted">' + e(c.ten_viet_tat) + '</div>' + (dupIds.has(c.id) ? X.tag('Nghi trùng', 'warn') : '') + '</td><td>' + e(c.mst) + '</td><td class="small" style="max-width:280px">' + e(c.dia_chi) + '</td><td class="small">' + (r.rule ? e(r.rule.label) + (r.via ? '<div class="muted">theo bảng phân loại</div>' : '') : '<span class="muted">Chưa có, tính 0%</span>') + '</td></tr>'; }).join('') || '<tr><td colspan="6" class="muted">Không có khách nào khớp.</td></tr>') + '</tbody></table></div>' + P.html : '<div class="empty">Chưa có khách nào.</div>') + '</section>'
    + (ed ? '<div class="g2"><section class="card"><h2>Nạp danh sách khách</h2><span class="small muted">Dùng file từ nút “Tải template” ở tab MLX (đã kèm toàn bộ khách), hoặc file “Tải danh sách” ở trên. Ô trống giữ giá trị đang có.</span>' + dropKh() + '</section><section class="card"><h2>Bảng phân loại chiết khấu</h2><span class="small muted">File THOP_AR02 (sheet C NGUYET). Dùng cho khách chưa chọn chiết khấu, tra theo mã hợp đồng, mã khách, rồi MST. ' + (st().ck.length ? 'Đang có <b>' + N(st().ck.length) + '</b> hợp đồng.' : 'Chưa nạp; nếu chiết khấu đã đủ trong danh sách khách thì không cần.') + '</span><label class="drop" data-mlxdrop="ck"><b>Thả file phân loại vào đây hoặc bấm để chọn</b><input type="file" accept=".xlsx" data-mlxf="ck" class="sr"></label></section></div>' : '');
}
function vHist() {
  const L = liveItems(null).filter((x) => x.run.status !== 'cho_duyet'); const by = {}; L.forEach((x) => { const k = by[x.it.ky] = by[x.it.ky] || { n: 0, r: 0, t: 0, p: 0, L: new Map() }; const o = k.L.get(x.it.c); if (o && String(o.run.subAt) > String(x.run.subAt)) return; k.L.set(x.it.c, x); });
  const kys = Object.keys(by).sort().reverse(); if (!kys.length) return '<div class="empty">Chưa có bảng kê nào được duyệt.</div>';
  const cur = kys.includes(flt('hist')) ? flt('hist') : kys[0]; const Q = q('mlxhist'); const rows = [...by[cur].L.values()].filter((x) => !Q || K.companyKey(x.it.ten + ' ' + x.it.ma).includes(Q)).sort((a, b) => a.it.ten.localeCompare(b.it.ten, 'vi')); const P = pager('mlxhist', rows.length); const sum = (k) => [...by[cur].L.values()].reduce((s, x) => s + x.it[k], 0);
  return '<section class="card"><div class="row">' + chips('hist', cur, kys.map((k) => [k, K.kyLabel(k), by[k].L.size])) + '<span class="sp"></span>' + search('mlxhist', 'Tìm khách, mã hợp đồng') + '</div><div class="g3">' + kpi('Bảng kê', N(by[cur].L.size), K.kyLabel(cur)) + kpi('Cước phí', N(sum('total')), N(sum('n')) + ' giao dịch') + kpi('Tổng thanh toán', N(sum('pay')), 'sau chiết khấu, gồm VAT') + '</div><div class="tw"><table><thead><tr><th>Khách</th><th class="n">Số dòng</th><th class="n">Cước phí</th><th class="n">Chiết khấu</th><th class="n">Thanh toán</th><th>Đợt</th><th></th></tr></thead><tbody>' + rows.slice(P.from, P.to).map(({ it, run }) => '<tr><td><b>' + e(it.ten) + '</b><div class="small muted">' + e(it.ma) + '</div></td><td class="n">' + N(it.n) + '</td><td class="n">' + N(it.total) + '</td><td class="n">' + N(it.disc) + '</td><td class="n"><b>' + N(it.pay) + '</b></td><td class="small"><a href="#mlx-dot-' + run.id + '">' + X.dshow(run.subAt) + '</a><br>' + e(RUN_ST[run.status][0]) + '</td><td><button class="btn sm ghost" data-a="mlx-dl1" data-id="' + run.id + '" data-c="' + e(it.c) + '" data-ky="' + it.ky + '">Excel</button></td></tr>').join('') + '</tbody></table></div>' + P.html + '</section>';
}
function vFlow() {
  const w = wf(), adm = isAdm(); const ppl = (r) => (((w.roles || {})[r] || {}).people || []).map((p) => p.email || X.pname(p.uid)).join(', ');
  const steps = [['1', 'Tải file, khớp khách', 'Kế toán', 'Đọc XPAY, file master, CMS, Be. Khớp theo tên đã ghi nhớ, MST, mã hợp đồng / mã khách / tên viết tắt, tên đầy đủ, rồi khớp một phần.'], ['2', 'Kiểm, dựng bảng kê', 'Kế toán', 'Mọi file phải có khách; rule chiết khấu lạ phải khai báo. Chưa có loại chiết khấu thì tính 0% và gắn cờ.']].concat(w.approver ? [['3', 'Duyệt cả đợt', X.RNAME[w.approver], 'Xem các bảng kê bị gắn cờ, duyệt hoặc trả về kèm lý do.']] : [], [[w.approver ? '4' : '3', 'Phát hành', 'Kế toán', 'Tải Excel từng khách hoặc ZIP cả đợt. Lưu vào lịch sử theo kỳ.']]);
  const rules = [['Nguồn dữ liệu', 'XPAY (tiêu đề ở dòng đầu), file master XPAY có cột “Công ty” (tách từng công ty, bỏ giao dịch đơn vị Cygnus), bảng kê CMS (đọc tên, mã, MST, địa chỉ, kỳ ở đầu file), Be (gộp cước và phụ phí theo Session ID).'], ['Dòng 0đ', 'Không đưa vào bảng kê.'], ['Kỳ', 'Từ ngày 26 tháng trước đến ngày 25. File master và Be lấy kỳ xuất hiện nhiều nhất theo ngày.'], ['Gộp', 'Một khách, một kỳ là một bảng kê; thứ tự XPAY, CMS, Be. Khách trùng dòng trong master data vẫn ra một bảng kê.'], ['Chiết khấu', 'Tính trên tổng cả 3 nguồn: CK 4 và CK 5 lũy tiến từng phần (0% đến 8%); CK đặc biệt x% phẳng; SGS cuốc từ 700.000 đ 2%, phần còn lại 8,5%.'], ['Tổng hợp', 'Chưa VAT = làm tròn((cước − chiết khấu) ÷ 1,08); VAT = phần còn lại; tổng thanh toán = cước − chiết khấu.'], ['Chống trùng', 'Bộ file đã xử lý thì bỏ qua; cùng khách cùng kỳ nhưng bộ file khác thì thay bản cũ.'], ['File xuất', 'mã hợp đồng_tên công ty.xlsx, 15 cột, dòng Tổng, khối tổng hợp, chữ ký, thêm sheet “Chiết khấu”.']];
  return '<section class="card"><h2>Các bước</h2><div class="list">' + steps.map(([n, t, r, d]) => '<div class="row" style="flex-wrap:nowrap;align-items:flex-start"><span class="ic32" style="background:var(--color-surface-primary);color:var(--color-action-theme-primary-active)">' + n + '</span><div class="col" style="gap:2px;flex:1"><b>' + t + '</b><span class="small muted">' + d + '</span></div>' + X.tag(r) + '</div>').join('') + '</div></section>'
    + '<section class="card"><h2>Người phụ trách</h2>' + (adm ? '<div class="g3"><label class="f">Người duyệt<select id="mlx-appr">' + [['cao', 'CAO'], ['hod', 'Head of Demand'], ['ceo', 'CEO'], ['', 'Không cần duyệt']].map(([v, l]) => '<option value="' + v + '"' + ((w.approver || '') === v ? ' selected' : '') + '>' + l + '</option>').join('') + '</select></label>' + (D ? '' : '<label class="f">Email Kế toán<input type="text" id="mlx-pkt" value="' + e(X.dv('mlx-pkt', ppl('ketoan'))) + '" placeholder="Cách nhau bằng dấu phẩy"></label><label class="f">Email người duyệt<input type="text" id="mlx-pap" value="' + e(X.dv('mlx-pap', ppl(w.approver))) + '" placeholder="Cách nhau bằng dấu phẩy"></label>') + '</div><div class="row"><span class="small muted">Người thiết lập luôn làm thay được mọi bước.</span><button class="btn pri sp" data-a="mlx-wfsave">Lưu</button></div>' : '<div class="small">Kế toán: ' + e(ppl('ketoan') || 'chưa gán') + (w.approver ? '<br>' + e(X.RNAME[w.approver]) + ': ' + e(ppl(w.approver) || 'chưa gán') : '') + '</div>') + '</section>'
    + '<section class="card"><h2>Rule lập bảng kê</h2><span class="small muted">Mang nguyên từ tab MLX của Reconciliation. Không mang: đồng bộ master data từ Admin và Mobility.</span><div class="list">' + rules.map(([a, b]) => '<div class="row" style="align-items:flex-start;flex-wrap:nowrap"><b class="small" style="width:120px;flex:none">' + a + '</b><span class="small">' + b + '</span></div>').join('') + '</div></section>';
}

/* xem một bảng kê: khối tổng hợp, diễn giải chiết khấu, vài dòng đầu */
function preview(inp, dl) {
  const { customer: c, period, rows, sources, discount: Dd } = inp, T = totalsOf(Dd.total, Dd.discount); const pc = (x) => (x * 100).toFixed(1).replace(/\.0$/, '').replace('.', ',') + '%';
  const dt = (d) => (d instanceof Date ? String(d.getUTCDate()).padStart(2, '0') + '/' + String(d.getUTCMonth() + 1).padStart(2, '0') + '/' + d.getUTCFullYear() : e(d || ''));
  const kv = (l, v, b) => '<tr><td' + (b ? ' class="b"' : '') + '>' + l + '</td><td class="n' + (b ? ' b' : '') + '">' + v + '</td></tr>';
  const how = Dd.tiers ? '<table class="mini"><thead><tr><th>Bậc</th><th class="n">%</th><th class="n">Tiền CK</th></tr></thead><tbody>' + Dd.tiers.filter((t) => t.rest > 0).map((t) => '<tr><td>' + (t.width == null ? 'Phần còn lại ' + N(t.rest) : N(Math.min(t.rest, t.width)) + (t.rest < t.width ? ' (trong bậc ' + N(t.width) + ')' : '')) + '</td><td class="n">' + pc(t.pct) + '</td><td class="n">' + N(t.amount) + '</td></tr>').join('') + '</tbody></table>'
    : Dd.rule.kind === 'SGS' ? '<table class="mini"><tbody>' + kv('Cuốc từ 700.000 đ (' + Dd.trips700.length + ' cuốc) ' + N(Dd.t700) + ' × 2%', N(Dd.ck1)) + kv('Phần còn lại ' + N(Dd.total - Dd.ck1) + ' × 8,5%', N(Dd.ck2)) + '</tbody></table>' : '<span class="small">' + N(Dd.total) + ' × ' + String(Dd.rule.pct || 0).replace('.', ',') + '%</span>';
  const close = X.modal('<div class="row" style="flex-wrap:nowrap;align-items:flex-start"><div class="col" style="gap:2px;flex:1"><h2>' + e(c.ten_cong_ty) + '</h2><span class="small muted">' + K.periodRangeText(period) + (c.mst ? ' · MST ' + e(c.mst) : '') + '</span></div><button class="btn ghost sm" data-m="close">Đóng</button></div>'
    + '<div class="g2"><div class="tw"><table class="mini"><tbody>' + kv('Cước phí taxi', N(Dd.total)) + kv('Chiết khấu', N(Dd.discount)) + kv('Chưa gồm VAT', N(T.bv)) + kv('VAT 8%', N(T.vat)) + kv('Tổng thanh toán', N(T.pay), 1) + '</tbody></table></div><div class="col" style="gap:6px"><b class="small">Chiết khấu: ' + e(Dd.rule.label) + '</b>' + how + '</div></div>'
    + '<div class="tw"><table class="mini"><thead><tr><th>#</th><th>Nguồn</th><th>Ngày</th><th>Thẻ / người đi</th><th class="n">Số tiền</th><th>Điểm đón → trả</th></tr></thead><tbody>' + rows.slice(0, 30).map((r, i) => '<tr><td>' + (i + 1) + '</td><td>' + SRC[sources[i]] + '</td><td>' + dt(r.ngayDiThucTe || r.ngayGiaoDich) + '</td><td>' + e(r.soThe || r.tenTrenThe) + '</td><td class="n">' + N(r.soTien) + '</td><td class="small">' + e([r.diemDon, r.diemTra].filter(Boolean).join(' → ')) + '</td></tr>').join('') + '</tbody></table></div>' + (rows.length > 30 ? '<span class="small muted">30 dòng đầu trong ' + N(rows.length) + ' dòng. File Excel có đủ.</span>' : '')
    + '<div class="row"><button class="btn pri sp" data-m="dl">' + X.ic('down', 's') + 'Tải Excel</button></div>', (a) => { if (a === 'dl') dl().catch((err) => X.toast(err.message)); });
  const m = X.$('#layer').lastElementChild; if (m && m.firstElementChild) m.firstElementChild.style.width = 'min(860px,100%)'; return close;
}
function pickModal(uid) {
  const it = W.items.find((x) => x.uid === uid); if (!it) return;
  const rows = (s) => { const k = K.companyKey(s); const L = khs().filter((c) => !k || ['ten_cong_ty', 'ma_hop_dong', 'ma_khach_hang', 'ten_viet_tat', 'mst'].some((f) => K.companyKey(c[f]).includes(k))); return L.slice(0, 40).map((c) => '<button class="czrow" data-m="c:' + e(c.id) + '"><span class="col" style="gap:0;text-align:left"><b>' + e(c.ten_cong_ty) + '</b><span class="small muted">' + e([c.ma_hop_dong && 'HĐ ' + c.ma_hop_dong, c.mst && 'MST ' + c.mst].filter(Boolean).join(' · ')) + '</span></span></button>').join('') + (L.length > 40 ? '<span class="small muted" style="padding:8px">Còn ' + N(L.length - 40) + ' khách, gõ thêm để thu hẹp</span>' : '') || '<span class="small muted" style="padding:8px">Không thấy khách nào</span>'; };
  X.modal('<h2>Chọn khách</h2><span class="small muted">Tên trên file: <b>' + e(it.parsed.companyFromFile) + '</b>. Lần sau gặp tên này sẽ tự khớp.</span><input type="search" id="mlx-pq" placeholder="Tìm tên, mã hợp đồng, MST" aria-label="Tìm khách"><div id="mlx-pl" style="max-height:46vh;overflow:auto">' + rows('') + '</div><div class="row"><button class="btn" data-m="close">Huỷ</button><button class="btn sp" data-m="new">Tạo khách mới</button></div>',
    (a, m, close) => { close(); if (a === 'new') khModal(null, it); else if (a.slice(0, 2) === 'c:') pickCus(uid, a.slice(2)); });
  X.$('#mlx-pq').addEventListener('input', (ev) => { X.$('#mlx-pl').innerHTML = rows(ev.target.value); });
}
function khModal(id, it) {
  const p = it && it.parsed; const code = (p && p.codeFromFile) || '';
  const c = id ? khMap().get(id) : { ten_cong_ty: p ? p.companyFromFile.replace(/^\s*[A-Za-z0-9]{2,12}\s*[-–_]\s*/, '').trim() : '', ma_khach_hang: code && !/^\d{6,}$/.test(code) ? code : '', ma_hop_dong: /^\d{6,}$/.test(code) ? code : '', mst: (p && p.mstFromFile) || '', dia_chi: '', ten_viet_tat: '', loai_ck: '' };
  if (!c) return; const r = K.parseRule(c.loai_ck); const kd = !r ? '' : { CK4: 'CK 4', CK5: 'CK 5', FLAT: 'DB', SGS: 'SGS', UNKNOWN: 'KH' }[r.kind];
  X.modal('<h2>' + (id ? 'Sửa khách' : 'Thêm khách') + '</h2>' + (p ? '<span class="small muted">Tên trên file: <b>' + e(p.companyFromFile) + '</b>, sẽ được ghi nhớ cho khách này.</span>' : '') + ['ten_cong_ty', 'ma_hop_dong', 'ma_khach_hang', 'ten_viet_tat', 'mst', 'dia_chi'].map((k) => '<label class="f">' + FIELDS.find((x) => x[0] === k)[1] + '<input type="text" id="mk-' + k + '" value="' + e(c[k]) + '"></label>').join('')
    + '<div class="g2"><label class="f">Chiết khấu<select id="mk-ck">' + [['', 'Chưa chọn'], ['CK 4', 'CK 4, lũy tiến'], ['CK 5', 'CK 5, lũy tiến'], ['DB', 'CK đặc biệt x%'], ['SGS', 'SGS, cuốc từ 700k'], ['KH', 'Rule khác']].map(([v, l]) => '<option value="' + v + '"' + (v === kd ? ' selected' : '') + '>' + l + '</option>').join('') + '</select></label><label class="f">% (CK đặc biệt) hoặc mô tả (rule khác)<input type="text" id="mk-x" value="' + e(kd === 'DB' ? String(r.pct).replace('.', ',') : kd === 'KH' ? r.label : '') + '"></label></div><div class="row">' + (id ? '<button class="btn dan" data-m="del">Xoá khách</button>' : '') + '<button class="btn sp" data-m="close">Huỷ</button><button class="btn pri" data-m="ok">Lưu</button></div>',
    async (a, m, close) => {
      if (a === 'del') { const b = m.querySelector('[data-m="del"]'); if (b.dataset.sure) { await delKh(id); W.items.forEach((x) => { if (x.customerId === id) x.customerId = ''; }); W.v++; close(); X.toast('Đã xoá khách'); X.render(); } else { b.dataset.sure = 1; b.textContent = 'Bấm lần nữa để xoá'; } return; }
      const g = (k) => m.querySelector('#mk-' + k).value.trim(); const o = { id: id || undefined }; ['ten_cong_ty', 'ma_hop_dong', 'ma_khach_hang', 'ten_viet_tat', 'mst', 'dia_chi'].forEach((k) => { o[k] = g(k); });
      if (!o.ten_cong_ty) return X.toast('Cần nhập tên công ty'); if (khs().some((x) => x.id !== id && x.ten_cong_ty.trim().toLowerCase() === o.ten_cong_ty.toLowerCase())) return X.toast('Đã có khách trùng tên trong master data');
      const v = g('ck'), x = g('x').replace('%', '').trim(); if (v === 'DB') { const n = Number(x.replace(',', '.')); if (!(n > 0 && n <= 100)) return X.toast('CK đặc biệt cần % từ 0 đến 100'); }
      o.loai_ck = v === 'DB' ? 'CK đặc biệt ' + x.replace('.', ',') + '%' : v === 'KH' ? 'Khác: ' + g('x') : v;
      try { await putKh([o]); } catch (err) { return; } close(); X.toast('Đã lưu khách'); if (it) await pickCus(it.uid, o.id); else X.render();
    });
}

/* ---------- nạp / xuất danh sách khách: cùng cột với file "Tải template" của tab MLX ---------- */
const fold = (x) => String(x).normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/gi, 'd').toLowerCase().replace(/[^a-z0-9%]+/g, ' ').trim();
const cell = (v) => { if (v == null) return ''; if (typeof v === 'object') { if (Array.isArray(v.richText)) return v.richText.map((r) => r.text).join('').trim(); if ('text' in v) return cell(v.text); if ('result' in v) return cell(v.result); } return String(v).trim(); };
const ckText = (c) => { if (/^\d+([.,]\d+)?\s*%?$/.test(c)) return Number(c.replace('%', '').replace(',', '.')) > 0 ? 'CK đặc biệt ' + c.replace('%', '').trim() + '%' : ''; const r = K.parseRule(c); return !r ? '' : r.kind === 'CK4' ? 'CK 4' : r.kind === 'CK5' ? 'CK 5' : r.kind === 'FLAT' ? 'CK đặc biệt ' + String(r.pct).replace('.', ',') + '%' : r.kind === 'SGS' ? 'SGS' : 'Khác: ' + r.raw.replace(/^khác\s*:?\s*/i, ''); };
async function impKh(file) {
  const EJ = await X.loadExcelJS(); const wb = new EJ.Workbook(); await wb.xlsx.load(await file.arrayBuffer()); const ws = wb.worksheets.find((w) => /master/i.test(w.name)) || wb.worksheets[0];
  let hr = 0, col = {}; for (let r = 1; r <= Math.min(10, ws.rowCount) && !hr; r++) { const m = {}; ws.getRow(r).eachCell((c, i) => { const h = fold(cell(c.value)); const f = FIELDS.find(([k, l]) => fold(l) === h || (k === 'loai_ck' && /chiet khau/.test(h))); if (f && !m[f[0]]) m[f[0]] = i; }); if (m.ten_cong_ty) { hr = r; col = m; } }
  if (!hr) throw new Error('Không thấy cột "Tên công ty". Hãy dùng file từ nút "Tải template" của tab MLX.');
  const cur = khs().map((c) => Object.assign({}, c)); const byHd = new Map(cur.filter((c) => c.ma_hop_dong).map((c) => [c.ma_hop_dong, c])), byTen = new Map(cur.map((c) => [c.ten_cong_ty.toLowerCase(), c])); const ch = new Map(); let them = 0, sua = 0, bo = 0, doc = 0; const gop = [];
  for (let r = hr + 1; r <= ws.rowCount; r++) {
    const v = {}; Object.keys(col).forEach((k) => { v[k] = cell(ws.getRow(r).getCell(col[k]).value); }); if (!Object.values(v).some(Boolean)) continue; doc++;
    if (v.loai_ck) v.loai_ck = ckText(v.loai_ck); const ten = (v.ten_cong_ty || '').toLowerCase();
    /* cùng tên hoặc cùng mã HĐ với khách ĐÃ CÓ trước khi nạp thì cập nhật; hai dòng trong cùng file chỉ gộp khi trùng tên, để không mất dòng của danh sách gốc */
    const h = v.ma_hop_dong && byHd.get(v.ma_hop_dong), o = (ten && byTen.get(ten)) || (h && !h._new ? h : null);
    if (o) { let d = 0; Object.keys(v).forEach((k) => { if (v[k] && v[k] !== o[k]) { o[k] = v[k]; d = 1; } }); if (o._new) gop.push(v.ten_cong_ty); else if (d && !ch.has(o)) sua++; if (d) ch.set(o, 1); }
    else if (v.ten_cong_ty) { const n = Object.assign({ ma_khach_hang: '', ma_hop_dong: '', ten_viet_tat: '', dia_chi: '', mst: '', loai_ck: '' }, v, { _new: 1 }); byTen.set(ten, n); if (n.ma_hop_dong && !byHd.has(n.ma_hop_dong)) byHd.set(n.ma_hop_dong, n); ch.set(n, 1); them++; } else bo++;
  }
  if (ch.size) await putKh([...ch.keys()]);
  W.items.forEach((i) => { if (i.status === 'ready' && !i.customerId) i.customerId = autoMatch(i.parsed); }); W.v++;
  W.khMsg = ['ok', 'Đã đọc ' + N(doc) + ' dòng từ "' + file.name + '": thêm ' + N(them) + ' khách, cập nhật ' + N(sua) + (gop.length ? ', gộp ' + gop.length + ' dòng trùng tên' : '') + (bo ? ', bỏ ' + bo + ' dòng thiếu tên công ty' : '') + '. Tổng ' + N(khs().length) + ' khách.'];
  if (!D) X.logEv('mlx', 'nạp master data MLX', N(them) + ' thêm, ' + N(sua) + ' cập nhật'); location.hash = '#mlx-khach'; X.render();
}
async function expKh() {
  const EJ = await X.loadExcelJS(); const wb = new EJ.Workbook(), ws = wb.addWorksheet('Master data'); ws.addRow(FIELDS.map((f) => f[1])); ws.getRow(1).font = { bold: true }; [16, 16, 18, 48, 56, 16, 22].forEach((w, i) => { ws.getColumn(i + 1).width = w; }); [1, 2, 6].forEach((i) => { ws.getColumn(i).numFmt = '@'; });
  khs().forEach((c) => ws.addRow(FIELDS.map(([k]) => c[k]))); await saveFile('Master_data_MLX_' + X.nowISO().slice(0, 10) + '.xlsx', new Blob([await wb.xlsx.writeBuffer()], { type: XLSX_MIME }));
}
async function impCk(file) { const rows = await K.parseLoaiCkFile(await X.loadExcelJS(), await file.arrayBuffer()); if (!rows.length) throw new Error('File không có hợp đồng nào'); await putCk(rows); W.khMsg = ['ok', 'Đã nạp ' + N(rows.length) + ' hợp đồng từ "' + file.name + '".']; X.render(); }
const onFiles = (k, fs) => { if (!fs || !fs.length) return; const f = [...fs]; Promise.resolve(k === 'raw' ? addFiles(f) : k === 'kh' ? impKh(f[0]) : impCk(f[0])).catch((err) => { console.error(err); X.toast(err.message || 'Không đọc được file'); }); };

/* ---------- dữ liệu mẫu: tạo file Excel thật rồi đưa qua đúng bộ đọc file ---------- */
async function demoOn() {
  if (W.items.length) return X.toast('Đang có đợt dựng dở. Nộp hoặc xoá hết trước khi thử dữ liệu mẫu');
  const EJ = await X.loadExcelJS(); D = blank(); D.approver = 'cao'; W.items = []; W.rev = null; W.msg = null; W.khMsg = null;
  const kh = [['K001', '20990001', 'MAU AN BINH', 'CÔNG TY TNHH MẪU AN BÌNH', '1 Đường Mẫu, TP.HCM', '0999000001', 'CK 4'], ['K002', '20990002', 'MAU BACH DANG', 'CÔNG TY CỔ PHẦN MẪU BẠCH ĐẰNG', '2 Đường Mẫu, Hà Nội', '0999000002', 'CK 5'], ['K003', '20990003', 'MAU CUU LONG', 'CÔNG TY TNHH MẪU CỬU LONG', '', '', 'CK đặc biệt 7%'], ['K004', '20990004', 'MAU DONG A', 'CÔNG TY CỔ PHẦN MẪU ĐÔNG Á', '4 Đường Mẫu, TP.HCM', '0999000004', 'SGS'], ['K005', '20990005', 'MAU GIA LONG', 'CÔNG TY TNHH MẪU GIA LONG', '5 Đường Mẫu, Đà Nẵng', '0999000005', ''], ['', '20990005', '', 'MẪU GIA LONG CO., LTD', '', '', '']];
  await putKh(kh.map((r) => Object.fromEntries(FIELDS.map(([k], i) => [k, r[i]]))));
  const per = prevMonth(), rg = K.periodRange(per); const day = (i) => new Date(rg.start.getTime() + (i % 28) * 864e5 + 8 * 36e5 + i * 6e5); const amt = (i, a) => a + ((i * 37) % 23) * 9000;
  const col = K.COLUMNS.map((c) => c.header); const tr = (i, a, dv) => [i + 1, '9704 0000 ' + String(1000 + i), 'Taxi 4 chỗ', day(i), day(i), day(i), 'NHAN VIEN ' + ((i % 9) + 1), '51A-' + (10000 + i * 13), '00' + (i + 1), a, 'GD' + (700000 + i), 'Văn phòng', 'Sân bay', dv || 'Mai Linh', 12 + (i % 9)];
  const mk = async (name, fn) => { const wb = new EJ.Workbook(); fn(wb.addWorksheet('Sheet1')); return new File([await wb.xlsx.writeBuffer()], name, { type: XLSX_MIME }); };
  const f1 = await mk('Master_XPAY_mau_' + K.periodLabel(per) + '.xlsx', (ws) => { ws.addRow(col.concat(['Công ty'])); let i = 0; [['CÔNG TY TNHH MẪU AN BÌNH', 64, 420000], ['CÔNG TY CỔ PHẦN MẪU BẠCH ĐẰNG', 120, 510000], ['CÔNG TY CỔ PHẦN MẪU ĐÔNG Á', 40, 610000], ['CÔNG TY TNHH MẪU GIA LONG', 18, 230000], ['MẪU HOÀNG GIA', 9, 180000]].forEach(([t, n, a]) => { for (let k = 0; k < n; k++, i++) ws.addRow(tr(i, k === 3 ? 0 : amt(k, a)).concat([t])); }); ws.addRow(tr(i, 10000, 'Cygnus').concat(['CÔNG TY TNHH MẪU AN BÌNH'])); });
  const f2 = await mk('20990003_MẪU CỬU LONG.xlsx', (ws) => { ws.addRow(['CÔNG TY TNHH VẬN TẢI CÔNG NGHỆ MAI LINH XPERISE']); ws.addRow([K.STATEMENT_TITLE]); ws.addRow([K.periodRangeText(per)]); ws.addRow(['K003 - CÔNG TY TNHH MẪU CỬU LONG']); ws.addRow(['Địa chỉ: 3 Đường Mẫu, Cần Thơ - MST: 0999000003']); ws.addRow(col); for (let i = 0; i < 25; i++) ws.addRow(tr(i, amt(i, 300000))); });
  const f3 = await mk('Be statement MẪU AN BÌNH.xlsx', (ws) => { ws.addRow(['Ngày giao dịch / Date', 'Giờ giao dịch / Time', 'Họ tên khách / Name', 'Mã NV / Staff ID', 'Điểm đi / From', 'Điểm đến / To', 'Biển số / Plate', 'Trip ID', 'Session ID', 'Mã booking / Booking', 'Total amount']); for (let i = 0; i < 12; i++) { const d = day(i), r = [String(d.getUTCDate()).padStart(2, '0') + '/' + String(d.getUTCMonth() + 1).padStart(2, '0') + '/' + d.getUTCFullYear(), '09:15:00', 'Nhân viên ' + (i + 1), 'NV' + i, 'Quận 1', 'Quận 7', '51H-' + (20000 + i), 'T' + i, 'S' + i, 'B' + (9000 + i)]; ws.addRow(r.concat([amt(i, 95000)])); if (i % 4 === 0) ws.addRow(r.concat([15000])); } });
  location.hash = '#mlx-moi'; await addFiles([f1, f2, f3]);
}

/* ---------- thao tác ---------- */
function acts(A) {
  const busy = async (t, f) => { if (W.busy) return; W.busy = t; X.render(); try { await f(); } finally { W.busy = ''; X.render(); } };
  const one = async (d) => { const r = runOf(d.id); const b = await loadBlob(r); const it = itemsOf(d.id).find((i) => i.c === d.c && i.ky === d.ky); return groupInput(b, it); };
  A['mlx-f'] = (d) => { X.S.draft['mlxf-' + d.k] = d.v; X.S.draft['lp-mlx' + d.k] = 0; X.render(); };
  A['mlx-on'] = async () => { if (!canCreate()) return X.toast('Chỉ người thiết lập tạo được workflow'); const base = X.S.wfs.find((w) => w.status === 'active'); const ro = (r) => ({ people: ((((base || {}).roles || {})[r] || {}).people || []).slice() }); await X.save('mlxwf/main', { name: WF_DEF.name, status: 'active', approver: 'cao', roles: { ketoan: ro('ketoan'), cao: ro('cao') }, admins: [], createdBy: X.S.me.id, createdAt: X.nowISO() }); X.logEv('mlx', 'kích hoạt workflow', WF_DEF.name); location.hash = '#mlx-tongquan'; };
  A['mlx-demo'] = () => demoOn(); A['mlx-demo-x'] = () => { D = null; W.items = []; W.rev = null; W.msg = null; W.khMsg = null; W.v++; location.hash = wfReal ? '#mlx-tongquan' : '#workflows'; X.render(); };
  A['mlx-pick'] = (d) => pickModal(d.id); A['mlx-newkh'] = (d) => khModal(null, W.items.find((x) => x.uid === d.id)); A['mlx-khed'] = (d) => khModal(d.id || null, null);
  A['mlx-rm'] = (d) => { W.items = W.items.filter((x) => x.uid !== d.id); W.v++; X.render(); }; A['mlx-clear'] = () => { W.items = []; W.rev = null; W.msg = null; W.v++; X.render(); };
  A['mlx-submit'] = () => submit();
  A['mlx-pv'] = (d) => { const g = calc().groups.find((x) => x.key === d.k); if (!g) return; const inp = { customer: khMap().get(g.customerId), period: g.period, rows: g.rows, sources: g.sources, discount: g.disc }; preview(inp, () => dlOne(inp)); };
  A['mlx-pvr'] = async (d) => { const inp = await one(d); preview(inp, () => dlOne(inp)); }; A['mlx-dl1'] = async (d) => dlOne(await one(d));
  A['mlx-ok'] = async (d) => { if (!isAppr() || runOf(d.id).status !== 'cho_duyet') return; await setRun(d.id, { status: 'da_duyet' }, 'duyệt cả đợt'); if (!D) X.notify(X.roleUids(wf(), 'ketoan').concat([runOf(d.id).by]), { kind: 'da_duyet', href: '#mlx-dot-' + d.id, t: 'Đợt bảng kê taxi MLX đã duyệt, sẵn sàng phát hành' }); X.toast('Đã duyệt'); };
  A['mlx-ret'] = async (d) => { const t = await X.ask('Trả về đợt bảng kê', 'Lý do, để Kế toán biết sửa gì', { btn: 'Trả về' }); if (!t || !isAppr() || runOf(d.id).status !== 'cho_duyet') return; await setRun(d.id, { status: 'tra_ve' }, 'trả về', t); if (!D) X.notify(X.roleUids(wf(), 'ketoan').concat([runOf(d.id).by]), { kind: 'tra_ve', href: '#mlx-dot-' + d.id, t: 'Đợt bảng kê taxi MLX bị trả về: ' + t }); };
  A['mlx-huy'] = async (d) => { const t = await X.ask('Huỷ đợt bảng kê', 'Lý do huỷ', { btn: 'Huỷ đợt' }); if (t) await setRun(d.id, { status: 'huy' }, 'huỷ đợt', t); };
  A['mlx-fix'] = (d) => busy('Đang mở…', async () => { if (W.items.length && W.rev !== d.id) throw new Error('Đang có đợt dựng dở, nộp hoặc xoá hết trước'); const b = await loadBlob(runOf(d.id)); W.items = b.files.map((f) => ({ uid: X.rid(), fileName: f.fileName, status: 'ready', parsed: f.parsed, hash: f.hash, customerId: khMap().has(f.customerId) ? f.customerId : '', period: f.period })); W.rev = d.id; W.msg = null; W.v++; location.hash = '#mlx-moi'; });
  A['mlx-pub'] = (d) => busy('Đang dựng Excel…', async () => { const r = runOf(d.id); if (!(await dlAll(r))) return X.toast('Bạn chưa nhận file, đợt giữ nguyên trạng thái'); if (r.status === 'da_duyet') await setRun(d.id, { status: 'phat_hanh' }, 'tải và phát hành'); });
  A['mlx-khdl'] = () => expKh();
  A['mlx-wfsave'] = async () => { const v = X.$('#mlx-appr').value; if (D) { D.approver = v; touch(); X.toast('Đã lưu'); return X.render(); }
    if (!v && st().runs.some((r) => r.status === 'cho_duyet')) return X.toast('Còn đợt chờ duyệt, xử lý xong rồi mới bỏ bước duyệt');
    const w = wf(); const old = Object.values(w.roles || {}).flatMap((r) => r.people || []); const ps = (s) => { const L = s.split(/[,;\n]/).map((x) => x.trim()).filter(Boolean); return L.map((t) => old.find((p) => (p.email || X.pname(p.uid)) === t) || (/^[^\s@]+@[^\s@]+$/.test(t) ? { email: t } : null)); };
    const kt = ps(X.$('#mlx-pkt').value), ap = v ? ps(X.$('#mlx-pap').value) : []; if (kt.concat(ap).includes(null)) return X.toast('Có email chưa hợp lệ'); const roles = Object.assign({}, w.roles, { ketoan: { people: kt } }); if (v) roles[v] = { people: ap };
    await X.save('mlxwf/main', { approver: v, roles }, true); delete X.S.draft['mlx-pkt']; delete X.S.draft['mlx-pap']; X.toast('Đã lưu'); X.render(); };
}

/* ---------- nối với app.js ---------- */
function subHeavy() { // khách, bảng kê: chỉ tải khi mở workflow
  const db = caps().db; if (heavy || !db) return; heavy = 1; const er = (k) => () => { loaded[k] = 'err'; X.schedule(); };
  const on = (c, f) => db.collection(c).onSnapshot((s) => { f(s.docs.map((d) => [d.id, d.data()])); loaded[c] = 1; R.v++; X.schedule(); }, er(c));
  on('mlxkh', (L) => { R.khDocs = Object.fromEntries(L); }); on('mlxparts', (L) => { R.parts = Object.fromEntries(L); }); on('mlxck', (L) => { L.sort((a, b) => (a[0] < b[0] ? -1 : 1)); R.nCk = L.length; R.ck = L.flatMap((x) => x[1].rows || []); });
  db.doc('mlxalias/main').onSnapshot((s) => { R.alias = s.exists ? Object.assign({}, s.data()) : {}; R.aliasDoc = s.exists; R.v++; X.schedule(); }, er('alias'));
}
window.MLX = {
  init(x) { X = x; acts(x.A);
    document.addEventListener('change', (ev) => { const t = ev.target; if (t.dataset.mlxf) { const fs = [...t.files]; t.value = ''; onFiles(t.dataset.mlxf, fs); } if (t.dataset.mlxper) { const p = K.inputToPeriod(t.value); if (t.dataset.mlxper === '*') { if (p) W.per = p; } else { const it = W.items.find((i) => i.uid === t.dataset.mlxper); if (it) it.period = p; } W.v++; X.render(); } });
    document.addEventListener('dragover', (ev) => { if (ev.target.closest && ev.target.closest('[data-mlxdrop]')) ev.preventDefault(); });
    document.addEventListener('drop', (ev) => { const b = ev.target.closest && ev.target.closest('[data-mlxdrop]'); if (!b) return; ev.preventDefault(); onFiles(b.dataset.mlxdrop, ev.dataTransfer.files); }); },
  start() { const db = caps().db; if (!db) return;
    db.doc('mlxwf/main').onSnapshot((s) => { wfReal = s.exists ? Object.assign({}, WF_DEF, s.data(), { id: 'mlx' }) : null; X.schedule(); }, () => {});
    db.collection('mlxruns').onSnapshot((s) => { R.runs = s.docs.map((d) => Object.assign({ id: d.id }, d.data())); loaded.runs = 1; R.v++; X.needProfiles(R.runs.flatMap((r) => (r.hist || []).map((h) => h.uid))); X.schedule(); }, () => { loaded.runs = 'err'; }); },
  wf: () => wfReal,
  tasks(r) { const w = wfReal, out = []; if (!w || !X.canAct(w, r)) return out; R.runs.forEach((x) => { const t = N(x.nBk) + ' bảng kê taxi MLX ' + x.kys.map(K.kyShort).join(', '), href = '#mlx-dot-' + x.id; if (r === w.approver && x.status === 'cho_duyet') out.push({ wf: w, t: 'Duyệt đợt ' + t, d: 'Thanh toán ' + N(x.pay) + ' đ', href, tone: 'warn' }); if (r === 'ketoan' && x.status === 'tra_ve') out.push({ wf: w, t: 'Sửa đợt bị trả về: ' + t, d: w.name, href, tone: 'err' }); if (r === 'ketoan' && x.status === 'da_duyet') out.push({ wf: w, t: 'Phát hành ' + t, d: 'Đã duyệt', href, tone: 'info' }); }); return out; },
  card() {
    const w = wfReal; if (!w && !canCreate()) return ''; if (w && !sees()) return '';
    const n = (s) => R.runs.filter((r) => r.status === s).length;
    return '<article class="card big" style="' + (w ? 'border:2px solid var(--color-border-primary,var(--color-action-theme-primary))' : 'border-style:dashed') + '"><div class="row"><div class="col" style="gap:4px;flex:1;min-width:240px"><div class="row" style="gap:8px"><span style="font-size:17px;line-height:24px;font-weight:700">' + WF_DEF.name + '</span>' + X.tag(w ? 'Đang chạy' : 'Mẫu mới', w ? 'ok' : 'info') + '</div><span class="small muted">' + (w ? n('cho_duyet') + ' đợt chờ duyệt · ' + n('da_duyet') + ' chờ phát hành · ' + n('phat_hanh') + ' đã phát hành' : 'Chuyển từ tab MLX của Reconciliation: XPAY, CMS, Be vào, bảng kê từng khách ra. Thêm bước duyệt cả đợt.') + '</span></div>' + '<button class="btn" data-a="mlx-demo">Thử với dữ liệu mẫu</button>' + (w ? '<a class="btn pri" href="#mlx-tongquan">Mở workflow</a>' : '<button class="btn pri" data-a="mlx-on">Kích hoạt</button>') + '</div></article>';
  },
  view(rest) {
    if (!D) { if (!wfReal) return alertBox('', 'Workflow Bảng kê taxi MLX chưa kích hoạt. <a href="#workflows">Về danh sách workflow</a>'); if (!sees()) return alertBox('warn', 'Bạn chưa được thêm vào workflow này.'); subHeavy(); if (loaded.mlxkh === 'err' || loaded.mlxparts === 'err') return alertBox('err', 'Không đọc được dữ liệu của workflow. Tải lại trang để thử lại.'); if (!loaded.mlxkh || !loaded.mlxparts) return '<p class="sub">Đang tải danh sách khách…</p>'; }
    const t = rest[0] || 'tongquan'; const f = { moi: vNew, khach: vKh, lichsu: vHist, quytrinh: vFlow }[t];
    return head(t === 'dot' ? 'tongquan' : t) + (t === 'dot' ? vRun(rest[1]) : f ? f() : vHome());
  }
};
})();
