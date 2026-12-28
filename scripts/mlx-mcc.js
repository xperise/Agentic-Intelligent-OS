/* Phần MCC (file nhập tay của kế toán) có riêng ở đây, bản gốc bên Reconciliation không có.
   port-mlx.mjs chèn hai khối dưới vào artifact/mlx-core.js; sửa ở đây rồi chạy lại script. */
/*@parseRaw*/
/* ---- File nhập tay MCC của kế toán (sheet NHAP): nhiều công ty trong một bảng, có Mã KH và Tên công ty theo danh mục thẻ ---- */
const COT_MCC = { stt: ['stt'], soThe: ['so the (nhap)', 'so the'], ten: ['ten cong ty'], ngayGiaoDich: ['ngay giao dich'], ngayDiThucTe: ['ngay di thuc te'], tenTrenThe: ['ten in tren the'], bienSoXe: ['bs xe', 'bien so xe'], maNV: ['ma nv'], soTien: ['so tien (co vat)', 'so tien'], soGiaoDich: ['so giao dich'], diemDon: ['diem don / ghi chu', 'diem don/ghi chu', 'diem don'], diemTra: ['diem tra'], donViPhatSinh: ['don vi phat sinh'], sanPham: ['san pham'] };
function timMcc(wb) {
    const ds = [];
    for (const ws of wb.worksheets) {
        for (let r = 1; r <= Math.min(ws.rowCount, 30); r++) {
            const cot = {}, ma = [];
            ws.getRow(r).eachCell({ includeEmpty: false }, (cell, col) => {
                const h = (0, normalize_1.normalizeText)(asText(cell.value));
                if (h === 'ma kh') ma.push(col);
                for (const k of Object.keys(COT_MCC)) if (!cot[k] && COT_MCC[k].includes(h)) cot[k] = col;
            });
            if (ma.length && cot.stt && cot.soThe && cot.ten && cot.soTien) { cot.ma = ma[0]; cot.maTay = ma[1]; ds.push({ ws, dong: r, cot }); break; }
        }
    }
    // file có nhiều sheet cùng mẫu (bản cũ, bản nháp): chỉ lấy sheet NHAP
    return ds.find((x) => (0, normalize_1.normalizeText)(x.ws.name) === 'nhap') || ds[0] || null;
}
/** Ngày gõ tay: nhận dd/mm/yyyy, dd-mm-yyyy, yyyy-mm-dd và ô kiểu ngày. Sai thì giữ nguyên chữ để báo kế toán, không đoán. */
function ngayTay(v) {
    const u = unwrap(v);
    if (u === null || u === '') return null;
    if (u instanceof Date || typeof u === 'number') return asDate(u);
    const s = String(u).trim(), gio = '(?:[ T]+(\\d{1,2}):(\\d{2})(?::(\\d{2}))?)?$';
    let m = new RegExp('^(\\d{1,2})[/.-](\\d{1,2})[/.-](\\d{4})' + gio).exec(s), a = m && [+m[3], +m[2], +m[1]];
    if (!m) { m = new RegExp('^(\\d{4})-(\\d{1,2})-(\\d{1,2})' + gio).exec(s); a = m && [+m[1], +m[2], +m[3]]; }
    if (!m) return s;
    const d = new Date(Date.UTC(a[0], a[1] - 1, a[2], +(m[4] ?? 0), +(m[5] ?? 0), +(m[6] ?? 0)));
    return d.getUTCMonth() === a[1] - 1 && d.getUTCDate() === a[2] && a[0] >= 2000 && a[0] <= 2100 ? d : s;
}
/** Danh mục thẻ (sheet DM_THE: khóa 6 số đầu + 6 số cuối, mã KH, tên công ty), kèm số thẻ đủ 16 số thấy trong các giao dịch. */
function docDmThe(wb, giaoDich) {
    const chu = (v) => asText(v).replace(/\s+/g, ' ').trim(), chuan = (v) => (0, normalize_1.normalizeText)(chu(v)), the = [], du = new Set();
    const ws = wb && wb.worksheets.find((w) => chuan(w.getRow(1).getCell(1).value).startsWith('khoa the') && chuan(w.getRow(1).getCell(2).value) === 'ma kh');
    if (ws) for (let r = 2; r <= ws.rowCount; r++) { const o = ws.getRow(r), k = chu(o.getCell(1).value).replace(/\D/g, ''), ma = chu(o.getCell(2).value); if (k.length === 12 && ma) the.push({ k, ma, ten: chu(o.getCell(3).value) }); }
    giaoDich.forEach((x) => { const s = String(x.soThe).replace(/\s/g, ''); if (/^\d{16}$/.test(s)) du.add(s); });
    return { the, du: [...du] };
}
function docMcc(fileName, { ws, dong, cot }) {
    const nhom = new Map(), chua = [], dem = new Map(); let zero = 0, tatCa = [];
    for (let r = dong + 1; r <= ws.rowCount; r++) {
        const row = ws.getRow(r), o = (k) => (cot[k] ? row.getCell(cot[k]).value : null), t = (k) => asText(o(k)).replace(/\s+/g, ' ').trim();
        const tien = asMoney(o('soTien'));
        if (!t('soThe') && !tien) continue; // dòng chờ nhập: chỉ có STT
        for (const k of ['ma', 'ten']) { const v = o(k); if (v && typeof v === 'object' && ('formula' in v || 'sharedFormula' in v) && v.result === undefined) throw new Error('Cột Mã KH / Tên công ty chưa có kết quả công thức. Mở file bằng Excel, bấm Lưu rồi tải lại.'); }
        const gd = ngayTay(o('ngayGiaoDich')), di = ngayTay(o('ngayDiThucTe'));
        const x = { stt: null, soThe: t('soThe'), sanPham: t('sanPham'), ngayGiaoDich: gd, ngayDiThucTe: di, ngayHieuLuc: gd, tenTrenThe: t('tenTrenThe'), bienSoXe: t('bienSoXe'), maNV: t('maNV'), soTien: tien, soGiaoDich: t('soGiaoDich'), diemDon: t('diemDon'), diemTra: t('diemTra'), donViPhatSinh: t('donViPhatSinh'), khoangCach: null };
        if (!tien) { zero++; continue; }
        const stt = t('stt') || String(r), loi = [];
        [['ngày giao dịch', gd], ['ngày đi thực tế', di]].forEach(([l, d]) => { if (!(d instanceof Date)) loi.push(d ? l + ' "' + d + '"' : 'thiếu ' + l); });
        if (!loi.length && Math.abs(gd - di) > 20 * 86400000) loi.push('ngày giao dịch ' + ngayChu(gd) + ', ngày đi ' + ngayChu(di));
        const ng = di instanceof Date ? di : gd instanceof Date ? gd : null, ky = ng && (0, parseBe_1.kyCuaNgay)({ y: ng.getUTCFullYear(), m: ng.getUTCMonth() + 1, d: ng.getUTCDate() });
        if (ky) { const k = ky.year + '-' + ky.month, c = dem.get(k); if (c) c.n++; else dem.set(k, { p: ky, n: 1 }); }
        const d = { x, stt, canh: loi.length ? 'STT ' + stt + ': ' + loi.join(', ') : '', ky }; tatCa.push(x);
        const ten = t('ten'), nt = (0, normalize_1.normalizeText)(ten);
        if (!ten || nt.includes('chua co trong danh muc')) { chua.push(Object.assign(d, { maTay: cot.maTay ? t('maTay') : '' })); continue; }
        const { name } = splitCodeAndName(ten), ma = /\d/.test(t('ma')) ? t('ma') : '', key = ma + '|' + (0, normalize_1.normalizeText)(name);
        const g = nhom.get(key) ?? { name, ma, L: [] }; nhom.set(key, g); g.L.push(d);
    }
    // cả file là một kỳ nhập của kế toán: phiếu về muộn vẫn vào bảng kê kỳ này
    const ky = [...dem.values()].sort((a, b) => b.n - a.n)[0]?.p ?? null, tong = (L) => L.reduce((s, r) => s + r.soTien, 0);
    const chung = (L) => ({ rows: L.map((d) => d.x), total: tong(L.map((d) => d.x)), canhBao: L.map((d) => d.canh).filter(Boolean), ngoaiKy: ky ? L.filter((d) => !d.canh && d.ky && (d.ky.year !== ky.year || d.ky.month !== ky.month)).length : 0 });
    return {
        fileName, source: 'MCC', companyFromFile: '', codeFromFile: '', mstFromFile: '', periodFromFile: ky, rows: tatCa, zeroRows: zero, total: tong(tatCa), sheet: ws.name,
        parts: [...nhom.values()].sort((a, b) => a.name.localeCompare(b.name, 'vi')).map((g) => Object.assign({ fileName: fileName + ' › ' + g.name, source: 'MCC', companyFromFile: g.name, codeFromFile: g.ma, mstFromFile: '', periodFromFile: ky, zeroRows: 0 }, chung(g.L))),
        the: docDmThe(ws.workbook, tatCa),
        chuaThe: chua.length ? Object.assign(chung(chua), { phu: chua.map((d) => ({ stt: d.stt, maTay: d.maTay })) }) : null,
    };
}
const ngayChu = (d) => [d.getUTCDate(), d.getUTCMonth() + 1].map((n) => String(n).padStart(2, '0')).join('/') + '/' + d.getUTCFullYear();
/*@buildStatement*/
/** Một file riêng gom mọi giao dịch của thẻ chưa có trong danh mục, để kế toán tra chủ thẻ. Không phải bảng kê gửi khách. */
async function buildChuaThe(ExcelJSLib, ds, period) {
    const wb = new ExcelJSLib.Workbook(), ws = wb.addWorksheet('Thẻ chưa có danh mục', { views: [{ state: 'frozen', ySplit: 3 }] });
    const cot = config_1.COLUMNS.filter((c) => !['sanPham', 'khoangCach'].includes(c.key)).map((c) => [c.header, c.width, (r) => r[c.key], c.key]);
    cot.push(['Mã KH ghi tay', 16, (r, p) => p.maTay, ''], ['STT trong file nhập', 12, (r, p) => p.stt, ''], ['File nhập', 34, (r, p, f) => f, '']);
    const F = (bold, size) => ({ name: FONT_TEXT, size: size || 11, bold });
    ws.getCell('A1').value = 'GIAO DỊCH THẺ CHƯA CÓ TRONG DANH MỤC'; ws.getCell('A1').font = F(true, 13); ws.getCell('A2').value = (0, normalize_1.periodRangeText)(period); ws.getCell('A2').font = F(false);
    cot.forEach(([h, w], i) => { ws.getColumn(i + 1).width = w; const c = ws.getCell(3, i + 1); c.value = h; c.font = F(true); c.border = BORDER; c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFC0C0C0' } }; c.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true }; });
    let n = 0;
    for (const d of ds) d.rows.forEach((r, i) => { n++; cot.forEach(([, , get, k], j) => { const c = ws.getCell(3 + n, j + 1), v = k === 'stt' ? n : get(r, d.phu[i], d.fileName); c.value = v instanceof Date ? dateText(v) : v === '' || v === undefined ? null : v; c.font = F(false); c.border = BORDER; c.numFmt = k === 'soTien' ? MONEY : k === 'stt' ? '0' : '@'; }); });
    const j = cot.findIndex((c) => c[3] === 'soTien') + 1, L = ws.getColumn(j).letter, t = 4 + n; ws.getCell(t, 1).value = 'Tổng'; ws.getCell(t, 1).font = F(true);
    const c = ws.getCell(t, j); c.value = { formula: `SUM(${L}4:${L}${3 + n})`, result: ds.reduce((s, d) => s + d.total, 0) }; c.numFmt = MONEY; c.font = F(true); ws.autoFilter = { from: { row: 3, column: 1 }, to: { row: 3 + n, column: cot.length } };
    return { fileName: `The chua co trong danh muc_${(0, normalize_1.periodLabel)(period)}.xlsx`, buffer: await wb.xlsx.writeBuffer() };
}
