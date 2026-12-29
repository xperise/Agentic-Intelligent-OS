/* Lõi nghiệp vụ: đọc raw, dựng bảng kê, kiểm tra, xuất Excel. Không phụ thuộc giao diện. */
(function (root) {
  'use strict';
  const C = {};

  /* ---------- tiện ích ---------- */
  const norm = (s) => String(s == null ? '' : s).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/g, 'd').replace(/\s+/g, ' ').trim();
  C.norm = norm;
  C.parseDate = (v) => {
    if (v == null || v === '') return null;
    if (v instanceof Date) return new Date(v.getFullYear(), v.getMonth(), v.getDate());
    if (typeof v === 'number') { const d = new Date(Math.round((v - 25569) * 86400000)); return new Date(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()); }
    const t = String(v).trim();
    const m = t.match(/(?:^|\s)(\d{1,2})[\/.\-](\d{1,2})[\/.\-](\d{4})(?!\d)/);
    if (m) return new Date(+m[3], +m[2] - 1, +m[1]);
    const m2 = t.match(/^(\d{4})[\-\/.](\d{1,2})[\-\/.](\d{1,2})/);
    if (m2) return new Date(+m2[1], +m2[2] - 1, +m2[3]);
    if (/^\d{5}(\.\d+)?$/.test(t)) return C.parseDate(+t);
    return null;
  };
  C.dstr = (d) => d ? String(d.getDate()).padStart(2, '0') + '/' + String(d.getMonth() + 1).padStart(2, '0') + '/' + d.getFullYear() : '';
  C.dkey = (d) => d ? d.getFullYear() * 10000 + (d.getMonth() + 1) * 100 + d.getDate() : 0;
  C.num = (v) => {
    if (v == null || v === '') return 0;
    if (typeof v === 'number') return v;
    const s = String(v).replace(/[^\d,.\-]/g, '');
    if (!s) return 0;
    if (/^-?\d{1,3}(\.\d{3})+(,\d+)?$/.test(s)) return parseFloat(s.replace(/\./g, '').replace(',', '.'));
    return parseFloat(s.replace(/,/g, '')) || 0;
  };
  C.vnd = (n) => Math.round(n || 0).toLocaleString('vi-VN');
  C.addWorkdays = (d, n) => { const x = new Date(d); let k = 0; while (k < n) { x.setDate(x.getDate() + 1); const w = x.getDay(); if (w !== 0 && w !== 6) k++; } return x; };
  C.hash = (s) => { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return (h >>> 0).toString(36); };

  /* ---------- tham số hợp đồng ---------- */
  C.PARAMS = [
    ['Các bên và hợp đồng', [
      ['ten', 'Bên sử dụng dịch vụ (bên A)', 'text'], ['mst', 'Mã số thuế bên A', 'text'], ['diachi', 'Địa chỉ bên A', 'text'],
      ['so', 'Số hợp đồng', 'text'], ['ngayky', 'Ngày ký', 'date'], ['hieuluc', 'Thời hạn hiệu lực', 'text']
    ]],
    ['Hạn mức và thanh toán', [
      ['hanmuc', 'Hạn mức mua sắm / tháng (đ)', 'money'], ['phinentang', 'Phí nền tảng cả hợp đồng (đ, gồm VAT)', 'money'],
      ['kybangke', 'Kỳ gửi bảng kê theo hợp đồng', 'text'], ['phanhoi', 'Số ngày làm việc để khách phản hồi', 'int'],
      ['thanhtoan', 'Số ngày làm việc để thanh toán', 'int'], ['tamung', 'Tạm ứng', 'text'], ['laicham', 'Lãi / phạt chậm trả', 'text']
    ]],
    ['Giá và chính sách công tác', [
      ['vat', 'Thuế GTGT áp dụng (%)', 'pct'], ['phidv', 'Phí dịch vụ / chiết khấu', 'text'], ['trangia', 'Trần giá vé và phòng', 'text'],
      ['dm_lanhdao', 'Định mức phòng lãnh đạo cấp cao (đ/đêm)', 'money'], ['dm_gd', 'Định mức phòng GĐ, Phó GĐ (đ/đêm)', 'money'],
      ['dm_khac', 'Định mức phòng cán bộ khác, nhóm I–II (đ/đêm)', 'money'], ['dm_nhom3', 'Định mức phòng cán bộ khác, nhóm III (đ/đêm)', 'money'],
      ['hangve', 'Hạng vé được đặt', 'text'], ['ghepphong', 'Quy định ghép phòng', 'text']
    ]]
  ];
  C.PARAM_LIST = C.PARAMS.flatMap(([g, items]) => items.map(([id, k, t]) => ({ id, k, t, g })));

  /* ---------- đọc raw ---------- */
  const FL_KEYS = ['Số vé', 'Hạng vé'];
  const HO_KEYS = ['Tên khách sạn', 'Số lượng đêm'];
  // rows: mảng mảng (sheet_to_json header:1). Trả {kind, rows:[obj]}
  C.readRaw = (aoa) => {
    let hi = -1, kind = null;
    for (let i = 0; i < Math.min(aoa.length, 30); i++) {
      const r = (aoa[i] || []).map((x) => String(x == null ? '' : x).trim());
      if (FL_KEYS.every((k) => r.includes(k))) { hi = i; kind = 'flight'; break; }
      if (HO_KEYS.every((k) => r.includes(k))) { hi = i; kind = 'hotel'; break; }
    }
    if (hi < 0) return { kind: null, rows: [] };
    const h = aoa[hi].map((x) => String(x == null ? '' : x).trim());
    const rows = [];
    for (let i = hi + 1; i < aoa.length; i++) {
      const r = aoa[i]; if (!r || r.every((v) => v == null || v === '')) continue;
      const o = {}; h.forEach((k, j) => { if (k) o[k] = r[j]; });
      if (o['STT'] == null && o['Trip ID'] == null) continue;
      rows.push(o);
    }
    return { kind, rows };
  };

  /* ---------- dựng bảng kê ---------- */
  const isDone = (s) => /^complet/i.test(String(s || ''));
  const isChange = (note) => /đổi ngày|doi ngay|phí|phi /i.test(String(note || ''));
  /* dòng điều chỉnh (đổi, thay đổi, hoàn, huỷ): một booking / số vé có thể có nhiều dòng như vậy, số tiền 0 hoặc âm là đúng */
  const isAdj = (note) => isChange(note) || /(đổi|doi|thay đổi|thay doi|hoàn|hoan|huỷ|hủy|huy |huy$|refund|cancel|change)/i.test(String(note || ''));
  const isRefund = (note) => /vé hoàn|ve hoan/i.test(String(note || ''));

  C.FLIGHT_COLS = ['Tên dịch vụ (Hành trình)', 'Nội địa/Quốc tế', 'Ngày giao dịch', 'Người đặt dịch vụ', 'Người duyệt chuyến đi', 'Trip ID', 'Phòng ban', 'Họ và tên Khách', 'Chức danh hành khách', 'Mã cán bộ', 'Cost center', 'Số vé', 'Hạng vé', 'Hạng ghế chuyến đi', 'Hạng ghế chuyến về', 'Ngày checkin/Ngày đi', 'Ngày checkout/Ngày về', 'Tên chuyến đi', 'Số lượng', 'Tổng thành tiền', 'Mã giao dịch (Chiều đi)', 'Mã giao dịch (Chiều về)', 'Số hóa đơn', 'Ghi chú'];
  C.HOTEL_COLS = ['Tên khách sạn', 'Địa bàn', 'Hạng phòng', 'Nội địa/Quốc tế', 'Ngày giao dịch', 'Người đặt dịch vụ', 'Người duyệt chuyến đi', 'Trip ID', 'Phòng ban', 'Ngày checkin/Ngày đi', 'Họ và tên Khách', 'Chức danh hành khách', 'Mã cán bộ', 'Giới tính', 'Cost center', 'Ngày checkout/Ngày về', 'Tên chuyến đi', 'Số lượng phòng', 'Số lượng đêm', 'Tổng thành tiền', 'Mã giao dịch', 'Số hóa đơn', 'Ghi chú'];

  const pick = (o, cols) => cols.map((k) => { const v = o[k]; return v == null ? '' : (v instanceof Date ? C.dstr(v) : v); });

  // cfg: {customerCode, from:Date, to:Date, flightBy:'Ngày giao dịch', hotelBy:'Ngày checkout/Ngày về', vat:8}
  C.build = (rawFlight, rawHotel, cfg) => {
    const cc = norm(cfg.customerCode);
    const inCo = (o) => !cc || norm(o['Tên công ty']) === cc;
    const lo = C.dkey(cfg.from), hi = C.dkey(cfg.to);
    const inP = (v) => { const k = C.dkey(C.parseDate(v)); return k >= lo && k <= hi; };
    const notes = { flightRaw: 0, hotelRaw: 0, flightCancelled: 0, hotelCancelled: 0, refundGroups: [], otherCompany: 0 };
    // vé máy bay
    const fCand = [];
    (rawFlight || []).forEach((o) => {
      if (!inCo(o)) { notes.otherCompany++; return; }
      if (!inP(o[cfg.flightBy || 'Ngày giao dịch'])) return;
      notes.flightRaw++;
      if (!isDone(o['Trạng thái'])) { notes.flightCancelled++; return; }
      fCand.push(o);
    });
    const byTicket = {};
    fCand.forEach((o, i) => { const k = String(o['Số vé'] || 'x' + i); (byTicket[k] = byTicket[k] || []).push(o); });
    const drop = new Set();
    Object.entries(byTicket).forEach(([k, g]) => {
      const base = g.filter((o) => !isChange(o['Ghi chú']) || isRefund(o['Ghi chú']));
      if (base.length > 1 && base.some((o) => isRefund(o['Ghi chú']))) {
        const s = base.reduce((a, o) => a + C.num(o['Tổng thành tiền']), 0);
        if (Math.abs(s) < 1) { base.forEach((o) => drop.add(o)); notes.refundGroups.push({ ticket: k, rows: base.length, gross: base.filter((o) => C.num(o['Tổng thành tiền']) > 0).reduce((a, o) => a + C.num(o['Tổng thành tiền']), 0) }); }
      }
    });
    const flights = fCand.filter((o) => !drop.has(o)).map((o) => pick(o, C.FLIGHT_COLS));
    // khách sạn
    const hotels = [];
    (rawHotel || []).forEach((o) => {
      if (!inCo(o)) { notes.otherCompany++; return; }
      if (!inP(o[cfg.hotelBy || 'Ngày checkout/Ngày về'])) return;
      notes.hotelRaw++;
      if (!isDone(o['Trạng thái'])) { notes.hotelCancelled++; return; }
      hotels.push(pick(o, C.HOTEL_COLS));
    });
    const sortKey = (r, i) => -C.dkey(C.parseDate(r[i]));
    const fd = C.FLIGHT_COLS.indexOf('Ngày giao dịch'), hd = C.HOTEL_COLS.indexOf('Ngày giao dịch');
    flights.sort((a, b) => sortKey(a, fd) - sortKey(b, fd));
    hotels.sort((a, b) => sortKey(a, hd) - sortKey(b, hd));
    return { flights, hotels, notes };
  };

  /* ---------- agent dựng bảng kê: máy chạy kế hoạch do agent viết (lọc + mẫu) ----------
     Kế hoạch không chứa số liệu; mọi dòng và tổng lấy từ raw nên kiểm lại được. */
  /* số tiền một dòng: cột agent chọn; trống thì lấy cột tiền đã VAT khác (raw có bản để trống Tổng thành tiền) */
  C.amountOf = (o, col) => { if (col && o[col] != null && o[col] !== '') return C.num(o[col]); for (const c of ['Tổng thành tiền', 'Thành tiền (đã VAT)', 'Thành tiền']) { const v = o[c]; if (v != null && v !== '' && C.num(v) !== 0) return C.num(v); } return 0; };
  C.rawCols = (rows) => { const s = new Set(); (rows || []).slice(0, 80).forEach((o) => Object.keys(o).forEach((k) => s.add(k))); return [...s]; };
  const cell = (v) => v instanceof Date ? C.dstr(v) : v;
  C.cond = (o, c) => {
    const v = o[c.column]; const sv = norm(cell(v)); const x = c.value;
    switch (c.op) {
      case 'eq': return sv === norm(x);
      case 'ne': return sv !== norm(x);
      case 'in': return (Array.isArray(x) ? x : [x]).map(norm).includes(sv);
      case 'notIn': return !(Array.isArray(x) ? x : [x]).map(norm).includes(sv);
      case 'contains': return sv.includes(norm(x));
      case 'notContains': return !sv.includes(norm(x));
      case 'empty': return sv === '';
      case 'notEmpty': return sv !== '';
      case 'gt': return C.num(v) > +x;
      case 'lt': return C.num(v) < +x;
      case 'zero': return Math.abs(C.num(v)) < 1;
      default: return false;
    }
  };
  const allC = (o, w) => (w || []).every((c) => C.cond(o, c));
  // raw: {flight:[obj], hotel:[obj]}; sel: kế hoạch.select; from/to: Date
  C.select = (raw, sel, from, to) => {
    sel = sel || {}; const out = { errors: [] };
    const companyCol = sel.companyColumn || 'Tên công ty';
    const companies = (sel.companies || []).map(norm);
    const lo = C.dkey(from), hi = C.dkey(to);
    ['flight', 'hotel'].forEach((kind) => {
      const k = sel[kind]; const rows = (raw && raw[kind]) || []; const cols = C.rawCols(rows);
      const R = { rows: [], excluded: [], exRows: [], inPeriod: 0, byStatus: {}, amountInPeriod: 0, used: !!k, companyRows: 0, dateUnparsed: 0, dateMin: null, dateMax: null };
      out[kind] = R; if (!k && rows.length) R.unusedRows = rows.length; if (!k || !rows.length) return;
      const need = [k.dateColumn, k.statusColumn, k.amountColumn].concat((k.exclude || []).flatMap((e) => (e.when || []).map((c) => c.column))).concat((k.sortBy || []).map((x) => x.column)).concat(k.dropZeroGroups ? [k.dropZeroGroups.groupBy] : []).filter(Boolean);
      need.forEach((c) => { if (!cols.includes(c)) out.errors.push(kind + ': không có cột "' + c + '" trong raw'); });
      if (!cols.includes(companyCol) && companies.length) out.errors.push(kind + ': không có cột "' + companyCol + '"');
      const amt = (o) => C.amountOf(o, k.amountColumn);
      const ex = {}; const exAdd = (reason, o) => { R.exRows.push({ reason, o }); const e = ex[reason] = ex[reason] || { reason, n: 0, amount: 0, sample: [] }; e.n++; e.amount += amt(o); if (e.sample.length < 3) e.sample.push(String(o['Mã giao dịch'] || o['Mã giao dịch (Chiều đi)'] || o['Số vé'] || o['Trip ID'] || '')); };
      let cand = [];
      const coOk = (v) => { const n = norm(v); return !companies.length || companies.some((c) => c && (n === c || (c.length >= 3 && (n.includes(c) || (n.length >= 3 && c.includes(n)))))); };
      let dMin = 0, dMax = 0;
      rows.forEach((o) => {
        if (!coOk(o[companyCol])) { R.otherRows = (R.otherRows || 0) + 1; const nm = String(o[companyCol] == null ? '' : o[companyCol]).trim() || '(trống)'; R.otherNames = R.otherNames || []; if (R.otherNames.length < 5 && !R.otherNames.includes(nm)) R.otherNames.push(nm); return; }
        R.companyRows++;
        const d = C.parseDate(o[k.dateColumn]); const dk = C.dkey(d);
        if (!d) { R.dateUnparsed++; if (R.dateUnparsed <= 3) R.dateSample = (R.dateSample || []).concat([String(o[k.dateColumn])]); return; }
        if (!dMin || dk < dMin) { dMin = dk; R.dateMin = C.dstr(d); } if (!dMax || dk > dMax) { dMax = dk; R.dateMax = C.dstr(d); }
        if (dk < lo || dk > hi) return;
        R.inPeriod++; R.amountInPeriod += amt(o);
        const st = String(o[k.statusColumn || 'Trạng thái'] || '(trống)'); R.byStatus[st] = (R.byStatus[st] || 0) + 1;
        if ((k.statuses || []).length && !k.statuses.map(norm).includes(norm(st))) { exAdd('Trạng thái "' + st + '"', o); return; }
        const rule = (k.exclude || []).find((e) => allC(o, e.when)); if (rule) { exAdd(rule.reason || 'Loại theo quy tắc', o); return; }
        cand.push(o);
      });
      if (k.dropZeroGroups && k.dropZeroGroups.groupBy) {
        const g = {}; cand.forEach((o, i) => { const key = String(o[k.dropZeroGroups.groupBy] || '#' + i); (g[key] = g[key] || []).push(o); });
        const only = k.dropZeroGroups.onlyWhen || [];
        const drop = new Set(); Object.values(g).forEach((grp) => { const base = only.length ? grp.filter((o) => allC(o, only)) : grp; if (base.length > 1 && Math.abs(base.reduce((a, o) => a + amt(o), 0)) < 1) base.forEach((o) => drop.add(o)); });
        cand = cand.filter((o) => { if (drop.has(o)) { exAdd(k.dropZeroGroups.reason || 'Nhóm hoàn bù trừ bằng 0', o); return false; } return true; });
      }
      (k.sortBy || []).slice().reverse().forEach((sb) => { const isD = /ngày|ngay/i.test(sb.column); const val = (o) => isD ? C.dkey(C.parseDate(o[sb.column])) : (typeof o[sb.column] === 'number' ? o[sb.column] : norm(o[sb.column])); cand.sort((a, b) => { const x = val(a), y = val(b); const r = x < y ? -1 : x > y ? 1 : 0; return sb.desc ? -r : r; }); });
      R.rows = cand; R.excluded = Object.values(ex);
      R.amount = cand.reduce((a, o) => a + amt(o), 0);
    });
    return out;
  };
  const colL = (i) => { let s = ''; i++; while (i > 0) { const m = (i - 1) % 26; s = String.fromCharCode(65 + m) + s; i = Math.floor((i - 1) / 26); } return s; };
  C.colL = colL;
  const fill = (t, info) => String(t || '').replace(/\{(\w+)\}/g, (m, k) => (info[k] != null ? info[k] : m));
  // tmpl: {sheets:[...]}; data: {flight:[obj], hotel:[obj]} (đã trừ dòng người loại); info: {from,to,buyer*,seller*}
  C.renderBook = (XLSX, tmpl, data, info) => {
    const wb = XLSX.utils.book_new(); const stats = []; const errors = [];
    (tmpl.sheets || []).forEach((sh, si) => {
      const ws = {}; let r = 0; const set = (rr, c, v) => { if (v == null || v === '') return; const a = colL(c) + (rr + 1); ws[a] = (v && typeof v === 'object' && v.f) ? { t: 'n', f: v.f.replace(/^=/, '') } : typeof v === 'number' ? { t: 'n', v, z: '#,##0' } : { t: 's', v: String(v) }; };
      (sh.title || []).forEach((line) => { set(r, 0, fill(line, info)); r++; }); if ((sh.title || []).length) r++;
      const cols = sh.columns || []; const hdrRow = r; cols.forEach((c, i) => set(r, i, c.header)); r++;
      const letter = {}; cols.forEach((c, i) => { letter[c.header] = colL(i); });
      const fx = (f, row) => String(f).replace(/\[([^\]]+)\]/g, (m, h) => { if (!letter[h]) { errors.push(sh.name + ': công thức gọi cột "' + h + '" không có'); return m; } return letter[h]; }).replace(/\{r\}/g, String(row + 1));
      const top = sh.totalRow === 'top'; if (top) r++;
      const first = r; const sums = {};
      let rowsOut = [];
      if (sh.source === 'summary') {
        const gb = sh.groupBy || {}; const groups = [];
        ['flight', 'hotel'].forEach((kind) => { if (!gb[kind]) return; (data[kind] || []).forEach((o) => { const g = String(o[gb[kind]] || '(trống)'); if (!groups.includes(g)) groups.push(g); }); });
        groups.sort((a, b) => a.localeCompare(b, 'vi'));
        groups.forEach((g) => ['flight', 'hotel'].forEach((kind) => { if (!gb[kind]) return; rowsOut.push({ g, kind, rows: (data[kind] || []).filter((o) => String(o[gb[kind]] || '(trống)') === g) }); }));
        rowsOut.forEach((x, n) => { cols.forEach((c, i) => {
          let v = null;
          if (c.key === 'seq') v = n + 1; else if (c.key === 'group') v = x.g; else if (c.key === 'service') v = ((sh.services || {})[x.kind]) || (x.kind === 'flight' ? 'Vé máy bay' : 'Khách sạn');
          else if (c.sumOf) { const col = c.sumOf[x.kind]; v = col ? x.rows.reduce((a, o) => a + C.num(o[col]), 0) : 0; }
          else if (c.formula) v = { f: fx(c.formula, r) }; else if (c.value != null) v = fill(c.value, info);
          if (typeof v === 'number' && c.sum) sums[c.header] = (sums[c.header] || 0) + v;
          set(r, i, v); }); r++; });
      } else {
        const rows = data[sh.source] || []; if (!data[sh.source]) errors.push(sh.name + ': nguồn "' + sh.source + '" không có');
        rows.forEach((o, n) => { cols.forEach((c, i) => {
          let v = null;
          if (c.seq) v = n + 1;
          else if (c.column) { if (!(c.column in o) && n === 0 && !rows.some((x) => c.column in x)) errors.push(sh.name + ': cột raw "' + c.column + '" không có'); const raw = o[c.column]; v = raw == null ? '' : (c.type === 'number' || c.sum) ? C.num(raw) : (c.type === 'date' || raw instanceof Date) ? C.dstr(C.parseDate(raw)) : (c.type === 'text' ? String(raw) : raw); }
          else if (c.formula) v = { f: fx(c.formula, r) };
          else if (c.value != null) v = fill(c.value, info);
          if (typeof v === 'number' && c.sum) sums[c.header] = (sums[c.header] || 0) + v;
          set(r, i, v); }); r++; });
        rowsOut = rows;
      }
      const last = r - 1;
      if (sh.totalRow) {
        const tr = top ? hdrRow + 1 : r; const lab = cols.findIndex((c) => !c.sum && !c.formula);
        set(tr, Math.max(0, lab), sh.totalLabel || 'Tổng cộng');
        cols.forEach((c, i) => { if (c.sum || c.sumFormula) set(tr, i, last >= first ? { f: 'SUBTOTAL(9,' + colL(i) + (first + 1) + ':' + colL(i) + (last + 1) + ')' } : 0); });
        if (!top) r++;
      }
      ws['!ref'] = 'A1:' + colL(Math.max(0, cols.length - 1)) + Math.max(1, r);
      ws['!cols'] = cols.map((c) => ({ wch: Math.min(40, Math.max(8, String(c.header || '').length + 2)) }));
      const nm = String(sh.name || 'Sheet' + (si + 1)).replace(/[\\/?*[\]:]/g, ' ').slice(0, 31);
      XLSX.utils.book_append_sheet(wb, ws, nm);
      stats.push({ name: nm, rows: rowsOut.length, sums });
    });
    return { wb, stats, errors };
  };

  /* ---------- tách VAT, tổng ---------- */
  C.FI = Object.fromEntries(C.FLIGHT_COLS.map((k, i) => [k, i]));
  C.HI = Object.fromEntries(C.HOTEL_COLS.map((k, i) => [k, i]));
  C.split = (total, vat) => { const ex = Math.round(total / (1 + vat / 100)); return { ex, vat: total - ex, total }; };
  C.totals = (st, vat, excluded) => {
    const ex = excluded || {};
    let f = 0, h = 0, fn = 0, hn = 0;
    st.flights.forEach((r, i) => { if (!ex['f' + i]) { f += C.num(r[C.FI['Tổng thành tiền']]); fn++; } });
    st.hotels.forEach((r, i) => { if (!ex['h' + i]) { h += C.num(r[C.HI['Tổng thành tiền']]); hn++; } });
    const a = C.split(f, vat), b = C.split(h, vat);
    return { flight: f, hotel: h, total: f + h, flightN: fn, hotelN: hn, ex: a.ex + b.ex, vat: a.vat + b.vat };
  };
  C.byDept = (st, vat, excluded) => {
    const ex = excluded || {}, m = {};
    const add = (dept, cc, svc, amt) => { const k = dept + '|' + svc; const o = m[k] || (m[k] = { dept, cc, svc, total: 0 }); o.total += amt; };
    st.flights.forEach((r, i) => { if (!ex['f' + i]) add(String(r[C.FI['Phòng ban']] || '(chưa có phòng ban)'), r[C.FI['Cost center']], 'Vé máy bay', C.num(r[C.FI['Tổng thành tiền']])); });
    st.hotels.forEach((r, i) => { if (!ex['h' + i]) add(String(r[C.HI['Phòng ban']] || '(chưa có phòng ban)'), r[C.HI['Cost center']], 'Khách sạn', C.num(r[C.HI['Tổng thành tiền']])); });
    return Object.values(m).sort((a, b) => a.dept.localeCompare(b.dept, 'vi') || a.svc.localeCompare(b.svc, 'vi')).map((o) => Object.assign(o, C.split(o.total, vat)));
  };

  /* ---------- kiểm tra (máy kiểm) ---------- */
  C.CHECKS = [
    { id: 'dup', label: 'Dòng trùng (cùng số vé/mã giao dịch, cùng khách, cùng số tiền)', sev: 'error' },
    { id: 'vat', label: 'Số tiền bằng 0 trên dòng không phải đổi vé, không phải khách ở chung phòng', sev: 'error' },
    { id: 'no_invoice', label: 'Dòng chưa có số hoá đơn', sev: 'warn' },
    { id: 'no_cc', label: 'Dòng thiếu thông tin nhân viên (mã NV, cấp bậc, phòng ban, cost center)', sev: 'warn' },
    { id: 'hotel_over', label: 'Giá phòng (gồm VAT, mỗi phòng mỗi đêm) vượt định mức theo chức danh', sev: 'warn' },
    { id: 'share_room', label: 'Có thể phải ghép phòng (cùng chuyến, cùng khách sạn, cùng ngày, cùng giới tính)', sev: 'warn' },
    { id: 'class', label: 'Hạng ghế không phải phổ thông', sev: 'warn' },
    { id: 'personal', label: 'Ghi chú cho thấy khách tự trả (không tính cho công ty)', sev: 'warn' },
    { id: 'limit', label: 'Tổng tháng vượt hạn mức hợp đồng', sev: 'warn' }
  ];
  const leaderRate = (title, p) => {
    const ok = (x) => (x && x >= 100000 ? x : 0);
    p = { dm_lanhdao: ok(p.dm_lanhdao), dm_gd: ok(p.dm_gd), dm_khac: ok(p.dm_khac) };
    const t = norm(title);
    if (/tong giam doc|chu tich|thanh vien hdqt|pho tong giam doc|ke toan truong/.test(t)) return p.dm_lanhdao || p.dm_gd || 0;
    if (/giam doc/.test(t)) return p.dm_gd || 0;
    return p.dm_khac || 0;
  };
  const isLeader = (title) => /giam doc|truong ban|chu tich|hdqt/.test(norm(title));
  // p: tham số dạng số; monthOther: tổng các bảng kê khác cùng tháng
  C.check = (st, p, opts) => {
    const out = {}; C.CHECKS.forEach((c) => (out[c.id] = []));
    const F = C.FI, H = C.HI;
    const seen = {};
    /* thiếu thông tin nhân viên: phòng ban, cost center luôn kiểm; mã NV, cấp bậc chỉ kiểm khi khách có dùng (đa số dòng trong kỳ có) */
    const allR = st.flights.map((r) => [r, F]).concat(st.hotels.map((r) => [r, H])); const has = (r, M, k) => !!String(r[M[k]] == null ? '' : r[M[k]]).trim();
    const used = (k) => allR.length && allR.filter(([r, M]) => has(r, M, k)).length * 2 >= allR.length;
    const empF = [['Mã cán bộ', 'mã NV'], ['Chức danh hành khách', 'cấp bậc']].filter(([k]) => used(k)).concat([['Phòng ban', 'phòng ban'], ['Cost center', 'cost center']]);
    const missEmp = (r, M) => { const m = empF.filter(([k]) => !has(r, M, k)).map(([, l]) => l); return m.length ? 'thiếu ' + m.join(', ') + (has(r, M, 'Cost center') ? ' · cost center: ' + r[M['Cost center']] : '') : ''; };
    st.flights.forEach((r, i) => {
      const id = 'f' + i, amt = C.num(r[F['Tổng thành tiền']]), note = String(r[F['Ghi chú']] || '');
      /* trùng thật: cùng vé, khách, số tiền, ghi chú VÀ cùng mã giao dịch, ngày giao dịch, hành trình (hoàn / đổi từng chiều trên cùng số vé là dòng riêng, không trùng) */
      const k = [r[F['Số vé']], r[F['Họ và tên Khách']], amt, note, r[F['Mã giao dịch (Chiều đi)']], r[F['Mã giao dịch (Chiều về)']], r[F['Ngày giao dịch']], r[F['Tên dịch vụ (Hành trình)']], r[F['Ngày checkin/Ngày đi']]].join('|');
      if (seen[k] && !isAdj(note)) out.dup.push({ id, why: 'Trùng hệt dòng ' + (seen[k].slice(1) * 1 + 1) + ' (vé ' + r[F['Số vé']] + ', cùng mã giao dịch, ngày, hành trình, số tiền)' }); else seen[k] = id;
      /* số âm là dòng hoàn / huỷ: hợp lệ, không báo; chỉ báo dòng 0 đ không phải đổi vé */
      if (amt === 0 && !isAdj(note)) out.vat.push({ id, why: 'Số tiền 0 đ' });
      if (!String(r[F['Số hóa đơn']] || '').trim()) out.no_invoice.push({ id, why: 'Vé ' + r[F['Số vé']] });
      { const w = missEmp(r, F); if (w) out.no_cc.push({ id, why: w }); }
      const cls = norm(r[F['Hạng ghế chuyến đi']]) + ' ' + norm(r[F['Hạng ghế chuyến về']]);
      if (/business|first|premium/.test(cls) && !isLeader(r[F['Chức danh hành khách']])) out.class.push({ id, why: (r[F['Họ và tên Khách']] || '') + ' · ' + (r[F['Chức danh hành khách']] || '') + ' · ' + cls.trim() });
      if (/ca nhan thanh toan|tu thanh toan/.test(norm(note))) out.personal.push({ id, why: note.slice(0, 120) });
    });
    const hseen = {}, groups = {};
    st.hotels.forEach((r, i) => {
      const id = 'h' + i, amt = C.num(r[H['Tổng thành tiền']]);
      const rooms = C.num(r[H['Số lượng phòng']]) || 1, nights = C.num(r[H['Số lượng đêm']]) || 1;
      /* một mã giao dịch khách sạn có thể nhiều phòng, nhiều khách, nhiều lần đổi / hoàn: chỉ báo trùng khi mọi thông tin giống hệt và có tiền */
      const k = [r[H['Mã giao dịch']], r[H['Họ và tên Khách']], amt, r[H['Hạng phòng']], r[H['Ngày checkin/Ngày đi']], r[H['Ngày checkout/Ngày về']], r[H['Ngày giao dịch']], r[H['Số lượng phòng']], r[H['Số lượng đêm']], r[H['Ghi chú']]].join('|');
      if (amt !== 0 && hseen[k] && !isAdj(r[H['Ghi chú']])) out.dup.push({ id, why: 'Trùng hệt dòng ' + (hseen[k].slice(1) * 1 + 1) + ' (mã giao dịch ' + r[H['Mã giao dịch']] + ', cùng khách, phòng, ngày, số tiền)' }); else if (amt !== 0) hseen[k] = id;
      /* 0 đ: khách ở chung phòng (tiền gộp vào dòng khách đầu, ô tiền merge) là đúng; số âm là hoàn / huỷ */
      if (amt === 0 && !isAdj(r[H['Ghi chú']]) && !st.hotels.some((o, j) => j !== i && String(o[H['Mã giao dịch']] || '') === String(r[H['Mã giao dịch']] || '') && C.num(o[H['Tổng thành tiền']]) !== 0)) out.vat.push({ id, why: 'Số tiền 0 đ, không có dòng nào cùng mã giao dịch mang tiền' });
      if (!String(r[H['Số hóa đơn']] || '').trim()) out.no_invoice.push({ id, why: 'Mã giao dịch ' + r[H['Mã giao dịch']] });
      { const w = missEmp(r, H); if (w) out.no_cc.push({ id, why: w }); }
      const rate = amt / rooms / nights, cap = leaderRate(r[H['Chức danh hành khách']], p);
      if (cap && rate > cap + 1) out.hotel_over.push({ id, why: (r[H['Họ và tên Khách']] || '') + ' (' + (r[H['Chức danh hành khách']] || 'không rõ chức danh') + '): ' + C.vnd(rate) + ' đ/đêm, định mức ' + C.vnd(cap) + ' đ' });
      const gk = [r[H['Trip ID']], norm(r[H['Tên khách sạn']]), r[H['Ngày checkin/Ngày đi']], r[H['Ngày checkout/Ngày về']], norm(r[H['Giới tính']])].join('|');
      if (!isLeader(r[H['Chức danh hành khách']]) && rooms === 1 && amt > 0) (groups[gk] = groups[gk] || []).push(id);
      if (/ca nhan thanh toan|tu thanh toan/.test(norm(r[H['Ghi chú']]))) out.personal.push({ id, why: String(r[H['Ghi chú']]).slice(0, 120) });
    });
    Object.values(groups).forEach((g) => { if (g.length >= 2) g.forEach((id) => out.share_room.push({ id, why: g.length + ' người cùng chuyến, mỗi người 1 phòng' })); });
    const t = C.totals(st, p.vat || 8, {});
    const month = t.total + (opts && opts.monthOther || 0);
    if (p.hanmuc >= 1e6 && month > p.hanmuc) out.limit.push({ id: '', why: 'Tháng này ' + C.vnd(month) + ' đ, hạn mức ' + C.vnd(p.hanmuc) + ' đ' });
    return out;
  };

  /* ---------- xuất Excel giống mẫu bảng kê ---------- */
  C.exportBook = (XLSX, st, info) => {
    const vat = info.vat || 8, ex = info.excluded || {};
    const head = (title) => [
      ['Tên đơn vị bán hàng (Seller): ' + (info.seller.name || '')], ['Mã số thuế (Tax code): ' + (info.seller.mst || '')],
      ['Địa chỉ (Address): ' + (info.seller.addr || '')], ['Điện thoại (Tel.): ' + (info.seller.phone || '')],
      ['Số tài khoản (A/C No.): ' + (info.seller.bank || '')], [title], [String(info.buyer.name || '').toUpperCase()],
      ['Từ ngày ' + info.from + ' Đến ngày ' + info.to], ['Địa chỉ:', info.buyer.addr || ''], ['Mã số thuế (Tax code):', info.buyer.mst || ''], []
    ];
    const wb = XLSX.utils.book_new();
    const dept = C.byDept(st, vat, ex);
    const s1 = head('BẢNG KÊ DỊCH VỤ');
    s1.push(['STT', 'Phòng ban', 'Mã cost center', 'Nội địa/Quốc tế', 'Dịch vụ', 'Thành tiền (chưa VAT)', 'Thuế GTGT (VAT)', 'TỔNG CỘNG']);
    dept.forEach((d, i) => s1.push([i + 1, d.dept, d.cc || '', 'Nội địa', d.svc, d.ex, d.vat, d.total]));
    const T = C.totals(st, vat, ex);
    s1.push(['Tổng thanh toán', '', '', '', '', T.ex, T.vat, T.total], [], ['ĐẠI DIỆN ' + (info.seller.short || 'BÊN BÁN')], ['(Ký & đóng dấu)']);
    const ws1 = XLSX.utils.aoa_to_sheet(s1); ws1['!cols'] = [{ wch: 6 }, { wch: 40 }, { wch: 14 }, { wch: 12 }, { wch: 12 }, { wch: 18 }, { wch: 16 }, { wch: 18 }];
    XLSX.utils.book_append_sheet(wb, ws1, 'CHI PHÍ PHÒNG BAN');
    const lines = (rows, cols, tag, title, sheet) => {
      const s = head('BẢNG KÊ DỊCH VỤ');
      const idx = cols.indexOf('Tổng thành tiền');
      const hdr = ['STT'].concat(cols.slice(0, idx), ['Thành tiền chưa VAT', 'VAT', 'Tổng thành tiền'], cols.slice(idx + 1), ['Tình trạng sử dụng']);
      s.push(hdr, [title]);
      let n = 0, sx = 0, sv = 0, stt = 0;
      rows.forEach((r, i) => { if (ex[tag + i]) return; const tot = C.num(r[idx]); const v = C.split(tot, vat); n++; sx += v.ex; sv += v.vat; stt += tot; s.push([n].concat(r.slice(0, idx), [v.ex, v.vat, tot], r.slice(idx + 1), [''])); });
      s.push(['TỔNG CỘNG'].concat(new Array(idx).fill(''), [sx, sv, stt]));
      const ws = XLSX.utils.aoa_to_sheet(s); ws['!cols'] = hdr.map(() => ({ wch: 16 }));
      XLSX.utils.book_append_sheet(wb, ws, sheet);
    };
    lines(st.flights, C.FLIGHT_COLS, 'f', 'Dịch vụ vé máy bay', (info.code || 'KH') + '-VMB-TRIP ID');
    lines(st.hotels, C.HOTEL_COLS, 'h', 'Dịch vụ khách sạn', (info.code || 'KH') + '-KS-TRIP ID');
    return XLSX.write(wb, { bookType: 'xlsx', type: 'array' });
  };

  /* ---------- hoá đơn MISA (MeInvoice): file "Bảng kê hoá đơn đã sử dụng" ----------
     readInvoices: mảng 2 chiều của một sheet → dòng hoá đơn {tiêu đề: giá trị}; tìm dòng tiêu đề có "Số hóa đơn" và "Ngày hóa đơn". */
  const invNo = (v) => { const t = String(v == null ? '' : v).trim(); return /^\d+$/.test(t) ? t.padStart(8, '0') : t; };
  C.invNo = invNo;
  C.readInvoices = (aoa) => {
    const hi = (aoa || []).findIndex((r) => (r || []).some((x) => /^số hóa đơn$/i.test(String(x || '').trim())) && (r || []).some((x) => /^ngày hóa đơn$/i.test(String(x || '').trim())));
    if (hi < 0) return [];
    const H = aoa[hi].map((x) => String(x == null ? '' : x).replace(/\s+/g, ' ').trim()); const iNo = H.findIndex((x) => /^số hóa đơn$/i.test(x));
    const out = []; for (let r = hi + 1; r < aoa.length; r++) { const row = aoa[r] || []; const no = invNo(row[iNo]); if (!no || !/\d/.test(no)) continue;
      const o = {}; H.forEach((h, i) => { if (h) o[h] = row[i] == null ? '' : row[i]; }); o['Số hóa đơn'] = no; out.push(o); }
    return out;
  };
  /* matchInvoices: ghép hoá đơn với dòng bảng kê qua cột "Số hóa đơn" của raw.
     Trả: invoices (hoá đơn có dòng dùng tới, thêm "Dịch vụ", xếp theo số), missing (số HĐ dòng có mà file MISA không có),
     unused (hoá đơn trong file không có dòng nào, kèm kind/why), mismatch (tổng tiền hoá đơn khác tổng các dòng).
     opt: raw (toàn bộ raw để tìm dòng bị loại), from (Date đầu kỳ), mst (MST khách),
          prevMissing (số HĐ kỳ trước báo "chưa có HĐ - kỳ sau": nay có trong file thì là hoá đơn bù kỳ trước). */
  C.matchInvoices = (inv, data, opt) => {
    const o2 = Object.assign({ invoiceColumn: 'Số hóa đơn', amount: { flight: 'Thành tiền', hotel: 'Thành tiền (đã VAT)' }, totalColumn: 'Tổng tiền' }, opt || {});
    const use = {}; ['flight', 'hotel'].forEach((k) => (data[k] || []).forEach((o) => { const no = invNo(o[o2.invoiceColumn]); if (!no) return; const u = use[no] || (use[no] = { flight: 0, hotel: 0, n: 0, amount: 0 }); u[k]++; u.n++; u.amount += C.amountOf(o, o2.amount[k]); }));
    const by = {}; (inv || []).forEach((x) => { by[x['Số hóa đơn']] = x; });
    const invoices = Object.keys(by).filter((no) => use[no]).sort().map((no) => Object.assign({}, by[no], { 'Dịch vụ': use[no].hotel && !use[no].flight ? 'Khách sạn' : use[no].flight && !use[no].hotel ? 'Vé máy bay' : 'Vé máy bay, Khách sạn' }));
    const missing = Object.keys(use).filter((no) => !by[no]).sort().map((no) => ({ no, n: use[no].n, amount: Math.round(use[no].amount) }));
    /* chiều ngược lại: hoá đơn trong file không có dòng nào trong bảng kê; tìm trong toàn bộ raw (opt.raw) để nói vì sao */
    const inRaw = {}; if (o2.raw) ['flight', 'hotel'].forEach((k) => (o2.raw[k] || []).forEach((o) => { const no = invNo(o[o2.invoiceColumn]); if (!no || use[no] || !by[no]) return; const x = inRaw[no] || (inRaw[no] = { n: 0, cos: [], dates: [] }); x.n++; const co = String(o['Tên công ty'] || '').trim(); if (co && !x.cos.includes(co)) x.cos.push(co); const dd = o['Ngày giao dịch'] || o['Ngày checkout/Ngày về'] || o['Ngày checkin/Ngày đi']; const ds = dd instanceof Date ? C.dstr(dd) : String(dd || ''); if (ds && x.dates.length < 3 && !x.dates.includes(ds)) x.dates.push(ds); }));
    const dk = (v) => C.dkey(C.parseDate(v)); const lo = o2.from ? C.dkey(o2.from) : null;
    const unused = Object.keys(by).filter((no) => !use[no]).sort().map((no) => { const x = by[no]; const total = C.num(x[o2.totalColumn]); const st = String(x['Trạng thái hóa đơn'] || ''); const r = inRaw[no];
      const mstX = String(x['MST/CCCD chủ hộ'] || x['Mã số thuế'] || '').replace(/\D/g, ''); const mstC = String(o2.mst || '').replace(/\D/g, '');
      let kind, why; const pm = (o2.prevMissing || []).map((v) => invNo(v && v.no != null ? v.no : v));
      if (pm.includes(no)) { kind = 'bu_ky_truoc'; why = 'Hoá đơn của dòng bảng kê kỳ trước (kỳ trước ghi "Chưa có HĐ - kỳ sau"): đối chiếu bù'; }
      else if (mstC && mstX && mstX !== mstC) { kind = 'khach_khac'; why = 'Hoá đơn của MST ' + mstX + ', không phải khách này'; }
      else if (total < 0 || /chiết khấu|chiet khau/i.test(st)) { kind = 'chiet_khau'; why = 'Hoá đơn chiết khấu thương mại (không đi theo dòng dịch vụ)'; }
      else if (r) { kind = 'bi_loai'; why = r.n + ' dòng raw mang số hoá đơn này nhưng không vào bảng kê (bị loại khi dựng hoặc ngoài kỳ' + (r.dates.length ? ', ngày ' + r.dates.join(', ') : '') + (r.cos.length ? ', ' + r.cos.join(', ') : '') + ')'; }
      else if (lo != null && dk(x['Ngày hóa đơn']) && dk(x['Ngày hóa đơn']) < lo) { kind = 'truoc_ky'; why = 'Ngày hoá đơn trước kỳ, không có dòng trong raw: có thể của kỳ trước'; }
      else { kind = 'khong_ro'; why = 'Không có dòng nào trong raw mang số hoá đơn này: kiểm tra hoá đơn phí dịch vụ, xuất nhầm hoặc raw thiếu dòng'; }
      return { no, date: x['Ngày hóa đơn'] || '', total, status: st, kind, why }; });
    const mismatch = invoices.map((x) => ({ no: x['Số hóa đơn'], total: Math.round(C.num(x[o2.totalColumn])), rows: Math.round(use[x['Số hóa đơn']].amount), n: use[x['Số hóa đơn']].n })).filter((x) => Math.abs(x.total - x.rows) >= 2);
    return { invoices, missing, unused, mismatch };
  };


  /* ================= file phân bổ của khách (ví dụ Ý Tưởng Việt): mỗi booking khách ghi chi nhánh xuất hoá đơn (Xuất hd) và phòng ban (Charge to).
     Định dạng mỗi kỳ có thể khác: nhận cột theo tên gần đúng. Trả mảng {code, guest, hotel, checkin, checkout, amount, rooms, nights, xuat, charge, sheet, row}. */
  const AL_COLS = {
    code: [/^ma giao dich/, /^ma (dat phong|booking|dat cho)/, /^booking( code| id| no)?$/, /^code$/, /^ma code$/],
    xuat: [/^xuat (hd|hoa don)/, /chi nhanh/, /^branch/, /^invoice (to|branch)/],
    charge: [/^charge( to)?/, /^phong ban/, /^bo phan/, /^department/, /^dept/],
    phanbo: [/^phan bo/, /^don vi( phan bo)?$/, /^allocation/, /^unit$/],
    phapnhan: [/^phap nhan/, /^legal entity/, /^entity$/],
    cc: [/^cost ?center/, /^ma chi phi/], lvl: [/^level$/, /^cap bac$/],
    guest: [/^ho (va )?ten( khach)?/, /^ten khach/, /^khach( hang)?$/, /^guest/, /^customer name/],
    hotel: [/^ten (khach san|dich vu)/, /^khach san/, /^hotel/],
    checkin: [/^ngay ?check ?in/, /^check ?in/],
    checkout: [/^ngay ?check ?out/, /^check ?out/],
    amount: [/^thanh tien$/, /^thanh tien \(da vat\)/, /^thanh tien da vat/, /^tong (thanh )?tien/, /^total$/, /^amount/],
    rooms: [/^so (luong )?phong/], nights: [/^so (luong )?dem/],
  };
  const alHead = (x) => norm(String(x == null ? '' : x).replace(/[\n\-_/.:]+/g, ' '));
  C.isAllocHeader = (r) => { const h = (r || []).map(alHead); return h.some((x) => ['xuat', 'charge', 'phanbo', 'phapnhan'].some((k) => AL_COLS[k].some((re) => re.test(x)))) && h.some((x) => AL_COLS.code.some((re) => re.test(x)) || AL_COLS.guest.some((re) => re.test(x))); };
  C.readAlloc = (aoa, sheet) => {
    let hi = -1; for (let i = 0; i < Math.min(aoa.length, 40); i++) if (C.isAllocHeader(aoa[i])) { hi = i; break; }
    if (hi < 0) return [];
    const h = aoa[hi].map(alHead);
    const at = {}; Object.entries(AL_COLS).forEach(([k, res]) => { for (const re of res) { const j = h.findIndex((x, jj) => re.test(x) && !Object.values(at).includes(jj)); if (j >= 0) { at[k] = j; break; } } });
    const out = [];
    for (let i = hi + 1; i < aoa.length; i++) { const r = aoa[i] || []; const g = (k) => (at[k] != null ? r[at[k]] : null);
      const code = C.allocKey(g('code')); const guest = String(g('guest') == null ? '' : g('guest')).trim();
      if (!code && !guest) continue; if (/^(tong|total|chiet khau|bang chu)/.test(norm(r.find((v) => v != null && v !== '') || ''))) continue;
      out.push({ code, guest, hotel: String(g('hotel') == null ? '' : g('hotel')).trim(), checkin: g('checkin'), checkout: g('checkout'), amount: g('amount') == null || g('amount') === '' ? null : C.num(g('amount')), rooms: g('rooms'), nights: g('nights'), xuat: String(g('xuat') == null ? '' : g('xuat')).trim(), charge: String(g('charge') == null ? '' : g('charge')).trim(), phanbo: String(g('phanbo') == null ? '' : g('phanbo')).trim(), phapnhan: String(g('phapnhan') == null ? '' : g('phapnhan')).trim(), cc: String(g('cc') == null ? '' : g('cc')).trim(), lvl: String(g('lvl') == null ? '' : g('lvl')).trim(), has: ['xuat', 'charge', 'phanbo'].filter((k) => at[k] != null), sheet: sheet || '', row: i + 1 }); }
    return out;
  };
  /* mã giao dịch so khớp: bỏ khoảng trắng, dấu ', số dạng 2,61E+09 hay 2611109115.0 về chuỗi số */
  C.allocKey = (v) => { if (v == null || v === '') return ''; if (typeof v === 'number') return String(Math.round(v)); return String(v).replace(/^'/, '').replace(/\s+/g, '').replace(/\.0+$/, '').toUpperCase(); };
  /* ghép phân bổ vào dòng khách sạn (bản sao, thêm cột "Xuất hd", "Charge to") và lập cảnh báo chênh lệch raw ↔ phân bổ.
     Khớp theo Mã giao dịch; không có mã thì theo tên khách + ngày checkout. Tiền so theo tổng từng mã. */
  /* đổi pháp nhân theo file phân bổ cho dòng vé (khớp theo mã đặt chỗ chiều đi, rồi tên khách): trả bản sao dòng và danh sách thay đổi */
  C.applyEntity = (alloc, rows, opt) => {
    const o = Object.assign({ codeCol: 'Mã giao dịch (Chiều đi)', guestCol: 'Họ và tên Khách', col: 'Pháp nhân' }, opt || {}); const nn = (v) => norm(v).replace(/[^a-z0-9]/g, '');
    const src = (alloc || []).filter((a) => a.phapnhan); const changes = [];
    const out = (rows || []).map((h) => { const code = C.allocKey(h[o.codeCol]); if (!code || !src.length) return h; const c = src.filter((a) => a.code === code); const a = c.find((x) => nn(x.guest) === nn(h[o.guestCol])) || c[0];
      if (!a || a.phapnhan === String(h[o.col] || '').trim()) return h; changes.push({ 'Loại': 'Đổi pháp nhân theo file phân bổ', 'Mã giao dịch': code, 'Họ tên khách': h[o.guestCol] || '', 'Khách sạn': '', 'Raw (bảng kê)': h[o.col] || '(trống)', 'File phân bổ': a.phapnhan, 'Ghi chú': 'Vé máy bay' });
      return Object.assign({}, h, { [o.col]: a.phapnhan }); });
    return { rows: out, changes };
  };
  C.matchAlloc = (alloc, hotels, opt) => {
    const o = Object.assign({ codeCol: 'Mã giao dịch', guestCol: 'Họ và tên Khách', hotelCol: 'Tên khách sạn', inCol: 'Ngày checkin/Ngày đi', outCol: 'Ngày checkout/Ngày về', amountCol: 'Thành tiền (đã VAT)', roomsCol: 'Số lượng phòng', nightsCol: 'Số lượng đêm' }, opt || {});
    const dk = (v) => C.dkey(C.parseDate(v)); const ds = (v) => C.dstr(C.parseDate(v)) || String(v == null ? '' : v); const nn = (v) => norm(v).replace(/[^a-z0-9]/g, '');
    /* ngày Excel gõ tay hay bị đảo ngày/tháng (10/11 thành 11/10): coi là trùng */
    const sameD = (x, y) => { const p = dk(x), q = dk(y); if (!p || !q || p === q) return true; const sw = (k) => { const d = k % 100, m = Math.floor(k / 100) % 100; return d <= 12 ? Math.floor(k / 10000) * 10000 + d * 100 + m : 0; }; return sw(p) === q; };
    const used = new Set(); const warn = []; const W = (type, x, a, raw, al, note) => warn.push({ 'Loại': type, 'Mã giao dịch': x.code || '', 'Họ tên khách': x.guest || '', 'Khách sạn': x.hotel || '', 'Raw (bảng kê)': raw == null ? '' : raw, 'File phân bổ': al == null ? '' : al, 'Ghi chú': note || '', __sev: a });
    const byCode = {}; alloc.forEach((a, i) => { if (a.code) (byCode[a.code] = byCode[a.code] || []).push(i); });
    const rows = hotels.map((h) => Object.assign({}, h));
    const groups = {}; // mã → {rows:[idx], al:[idx]}
    rows.forEach((h, ri) => {
      const code = C.allocKey(h[o.codeCol]); let cand = code && byCode[code] ? byCode[code].slice() : [];
      if (!cand.length) { const g = nn(h[o.guestCol]); const co = dk(h[o.outCol]); cand = alloc.map((a, i) => i).filter((i) => !used.has(i) && g && nn(alloc[i].guest) === g && (!co || !alloc[i].checkout || sameD(alloc[i].checkout, h[o.outCol]))); }
      const key = code || ('#' + ri); const G = groups[key] || (groups[key] = { code, rows: [], al: new Set() }); G.rows.push(ri);
      /* khách cùng booking: ưu tiên dòng phân bổ cùng tên khách */
      let ai = cand.find((i) => !used.has(i) && nn(alloc[i].guest) === nn(h[o.guestCol])); if (ai == null) ai = cand.find((i) => !used.has(i)); if (ai == null) ai = cand[0];
      if (ai == null) { h['Xuất hd'] = ''; h['Charge to'] = ''; h['Phân bổ'] = ''; W('Thiếu trong file phân bổ', { code, guest: h[o.guestCol], hotel: h[o.hotelCol] }, 'error', ds(h[o.outCol]) + ' · ' + (C.num(h[o.amountCol]) || ''), '', 'Booking có trong raw (bảng kê) nhưng file phân bổ không có: hỏi khách phân bổ, Xuất hd và Charge to để trống'); return; }
      used.add(ai); cand.forEach((i) => G.al.add(i)); const a = alloc[ai];
      h['Xuất hd'] = a.xuat; h['Charge to'] = a.charge; h['Phân bổ'] = a.phanbo;
      /* cột thêm của file phân bổ (Unicharm): cost center và level khách ghi, đổ vào bảng kê khi mẫu có cột */
      if (a.cc) h['Cost center (phân bổ)'] = a.cc; if (a.lvl) h['Level'] = a.lvl;
      /* pháp nhân: kế toán phân bổ lại trong file (ví dụ khách Guest của SCG) thì dùng giá trị trong file */
      if (a.phapnhan && a.phapnhan !== String(h['Pháp nhân'] || '').trim()) { W('Đổi pháp nhân theo file phân bổ', { code, guest: h[o.guestCol], hotel: h[o.hotelCol] }, 'warn', h['Pháp nhân'] || '(trống)', a.phapnhan, 'Bảng kê dùng pháp nhân trong file phân bổ'); h['Pháp nhân'] = a.phapnhan; }
      const x = { code, guest: h[o.guestCol], hotel: h[o.hotelCol] };
      /* chỉ đòi các cột file phân bổ có (YTV: Xuất hd + Charge to; Unicharm: Phân bổ) */
      const LB = { xuat: ['Xuất hd', 'chi nhánh xuất hoá đơn'], charge: ['Charge to', 'phòng ban'], phanbo: ['Phân bổ', 'đơn vị phân bổ'] }; const has = a.has && a.has.length ? a.has : ['xuat', 'charge']; const miss = has.filter((k) => !a[k]);
      if (miss.length) W('Chưa phân bổ đủ', x, 'warn', '', has.map((k) => a[k] || '(trống ' + LB[k][0] + ')').join(' · '), 'Khách chưa ghi ' + miss.map((k) => LB[k][1]).join(' và '));
      if (a.guest && nn(a.guest) !== nn(h[o.guestCol]) && !(byCode[code] || []).some((i) => nn(alloc[i].guest) === nn(h[o.guestCol]))) W('Khác tên khách', x, 'warn', h[o.guestCol], a.guest, '');
      if (a.hotel && h[o.hotelCol] && !nn(h[o.hotelCol]).includes(nn(a.hotel)) && !nn(a.hotel).includes(nn(h[o.hotelCol]))) W('Khác khách sạn', x, 'warn', h[o.hotelCol], a.hotel, '');
      if (a.checkin && h[o.inCol] && !sameD(a.checkin, h[o.inCol])) W('Khác ngày checkin', x, 'warn', ds(h[o.inCol]), ds(a.checkin), '');
      if (a.checkout && h[o.outCol] && !sameD(a.checkout, h[o.outCol])) W('Khác ngày checkout', x, 'error', ds(h[o.outCol]), ds(a.checkout), 'Có thể khác kỳ bảng kê');
      [['rooms', o.roomsCol, 'Khác số phòng'], ['nights', o.nightsCol, 'Khác số đêm']].forEach(([k, col, t]) => { if (a[k] != null && a[k] !== '' && h[col] != null && h[col] !== '' && C.num(a[k]) !== C.num(h[col]) && C.num(h[o.amountCol])) W(t, x, 'warn', C.num(h[col]), C.num(a[k]), ''); });
    });
    /* tiền: tổng theo mã giao dịch */
    Object.values(groups).forEach((G) => { const ra = G.rows.reduce((t, i) => t + (C.num(rows[i][o.amountCol]) || 0), 0); const al = [...G.al]; if (!al.length || al.every((i) => alloc[i].amount == null)) return; const aa = al.reduce((t, i) => t + (alloc[i].amount || 0), 0);
      if (Math.abs(ra - aa) >= 1) { const h = rows[G.rows[0]]; W('Khác thành tiền', { code: G.code, guest: h[o.guestCol], hotel: h[o.hotelCol] }, 'error', ra, aa, 'Lệch ' + Math.round(ra - aa) + ' đ'); } });
    alloc.forEach((a, i) => { if (!used.has(i) && ![...Object.values(groups)].some((G) => G.al.has(i))) W('Thừa trong file phân bổ', a, 'warn', '', [ds(a.checkout), a.amount || ''].filter(Boolean).join(' · '), 'File phân bổ có nhưng raw kỳ này không có (khác kỳ, đã huỷ, hoặc sai mã): kiểm lại'); });
    const cnt = (t) => warn.filter((w) => w['Loại'] === t).length;
    return { rows, warn, n: { alloc: alloc.length, matched: used.size, missing: cnt('Thiếu trong file phân bổ'), extra: cnt('Thừa trong file phân bổ'), diff: warn.filter((w) => /^Khác/.test(w['Loại'])).length, unassigned: cnt('Chưa phân bổ đủ') } };
  };
  /* ---------- đọc lại tổng từ bản Excel kế toán đã sửa ----------
     readBook(XLSX, wb, tp): đọc từng sheet vé / khách sạn của mẫu (tp.sheets), cột nhận theo tiêu đề nên thêm, bớt, đổi thứ tự dòng hay chèn cột vẫn đọc được.
     Trả [{ name, kinds: { flight|hotel: { sum, n, ex } }, rows: [{ k, no, amt, who }], grand, noVal }]; grand = ô tổng cuối sheet, noVal = số ô tiền là công thức chưa có kết quả (đọc file với sheetStubs: true).
     bookTotals(file kế toán, bản hệ thống, tổng hệ thống T): { flight, hotel, total, flightN, hotelN, ex, vat, warns, rows } hoặc { err }. */
  const AMT_COLS = ['Tổng thành tiền bảng kê', 'Tổng thành tiền', 'Thành tiền (đã VAT)', 'Thành tiền'];
  const ID_COLS = /^(Họ và tên Khách|Mã giao dịch|Số vé|Tên khách sạn|Tên dịch vụ|Trip ID)/;
  const colsOf = (b) => { const o = {}; const c = b.columns; if (Array.isArray(c)) c.forEach((x, i) => { let n = i, L = ''; do { L = String.fromCharCode(65 + n % 26) + L; n = Math.floor(n / 26) - 1; } while (n >= 0); o[L] = x; }); else Object.assign(o, c || {}); return o; };
  const srcCol = (c, k) => { if (!c) return []; if (c.byKind) c = c.byKind[k] || {}; let v = c.column; if (v && typeof v === 'object' && !Array.isArray(v)) v = v[k] || Object.values(v)[0]; return [].concat(v || [], c.join || [], c[k] || []).filter((x) => typeof x === 'string'); };
  C.readBook = (XLSX, wb, tp) => {
    const out = []; const head = (v) => norm(String(v == null ? '' : v)).replace(/[^a-z0-9]+/g, ' ').trim(); const label = (v) => String(v == null ? '' : v).normalize('NFC').replace(/\s+/g, ' ').trim();
    ((tp || {}).sheets || []).forEach((sh) => {
      if (sh.perGroup) return; const name = sh.sheet || sh.name; const blocks = (sh.blocks || [sh]).filter((b) => ['flight', 'hotel', 'both'].includes(b.source) && b.columns); if (!blocks.length) return;
      const sn = wb.SheetNames.find((n) => n === name) || wb.SheetNames.find((n) => n.trim() === String(name || '').slice(0, 31).trim()); if (!sn) { out.push({ name, missing: 1, kinds: {}, rows: [] }); return; }
      const ws = wb.Sheets[sn]; if (!ws || !ws['!ref']) { out.push({ name, missing: 1, kinds: {}, rows: [] }); return; }
      const R = XLSX.utils.decode_range(ws['!ref']); const cell = (r, c) => ws[XLSX.utils.encode_cell({ r, c })]; const val = (r, c) => { const x = cell(r, c); return x ? x.v : null; };
      const start = Math.min(...blocks.map((b) => +b.dataStartRow || 2)); let hr = -1;
      for (let r = R.s.r; r <= Math.min(R.e.r, start + 20) && hr < 0; r++) for (let c = R.s.c; c <= Math.min(R.e.c, 3); c++) if (/^stt\b/.test(head(val(r, c)))) { hr = r; break; }
      const maps = blocks.map((b) => { const cols = colsOf(b); const L = Object.keys(cols); const k0 = b.source === 'both' ? 'hotel' : b.source;
        const byCol = (n) => L.find((x) => srcCol(cols[x], k0).includes(n) || (b.source === 'both' && srcCol(cols[x], 'flight').includes(n)));
        const am = AMT_COLS.map(byCol).find(Boolean) || null; const tot = AMT_COLS.slice(0, 2).map(byCol).find(Boolean); const fee = tot ? null : byCol('Tổng phí dịch vụ') || null;
        return { src: b.source, am, fee, spec: cols, no: byCol('Số hóa đơn') || null, who: byCol('Họ và tên Khách') || null, ids: L.filter((x) => srcCol(cols[x], k0).concat(b.source === 'both' ? srcCol(cols[x], 'flight') : []).some((y) => ID_COLS.test(y))),
          /* mẫu gộp vé và khách sạn một khối (NAB): cột chữ cố định theo dịch vụ cho biết loại dòng */
          kd: b.source === 'both' ? L.filter((x) => { const q = (cols[x] || {}).byKind; return q && (q.hotel || {}).value && (q.flight || {}).value; }).map((x) => ({ L: x, h: head(cols[x].byKind.hotel.value), f: head(cols[x].byKind.flight.value) }))[0] || null : null }; });
      out.push({ name: sn, ws, R, hr, start, maps, cell, val, head, label, rows: [], kinds: {}, noVal: 0 });
    });
    return out;
  };
  const scanSheet = (XLSX, S0, ref, codes) => {
    /* ref: cùng sheet ở bản hệ thống, để lấy tiêu đề cột gốc khi kế toán chèn / xoá cột */
    const dec = (L) => { let n = 0; for (const ch of L) n = n * 26 + ch.charCodeAt(0) - 64; return n - 1; };
    const at = (L) => { if (!L) return -1; const c = dec(L); if (!ref || ref.hr < 0 || S0.hr < 0) return c; const h = ref.head(ref.val(ref.hr, c)); if (!h || S0.head(S0.val(S0.hr, c)) === h) return c; let best = -1; for (let i = S0.R.s.c; i <= S0.R.e.c; i++) if (S0.head(S0.val(S0.hr, i)) === h && (best < 0 || Math.abs(i - c) < Math.abs(best - c))) best = i; return best < 0 ? c : best; };
    const M = S0.maps.map((m) => ({ src: m.src, am: at(m.am), fee: at(m.fee), no: at(m.no), who: at(m.who), ids: m.ids.map(at), cols: Object.keys(m.spec).map((x) => ({ c: at(x), s: m.spec[x] })), kd: m.kd ? Object.assign({}, m.kd, { c: at(m.kd.L) }) : null }));
    let exC = -1; if (S0.hr >= 0) for (let c = S0.R.s.c; c <= S0.R.e.c && exC < 0; c++) if (/^(thanh tien |tong )?chua (co |gom )?vat$/.test(S0.head(S0.val(S0.hr, c)))) exC = c;
    /* mẫu để cột tiền là công thức (Bản Việt): nhận theo tiêu đề "Thành tiền" */
    M.forEach((m) => { if (m.am < 0 && S0.hr >= 0) for (let c = S0.R.s.c; c <= S0.R.e.c; c++) if (S0.head(S0.val(S0.hr, c)) === 'thanh tien') { m.am = c; m.byHead = 1; break; } });
    /* giá trị từng cột của dòng theo tên cột raw (chỉ cột lấy thẳng một cột raw), để biết kế toán sửa ô nào */
    const fieldsAt = (r, m, k) => { const o = {}; m.cols.forEach(({ c, s }) => { let q = s; if (q && q.byKind) q = q.byKind[k]; if (!q || q.join || q.formula || c < 0) return; let f = q.column; if (f && typeof f === 'object' && !Array.isArray(f)) f = f[k]; if (typeof f !== 'string' || f in o) return; const x = S0.cell(r, c); if (x && x.f && x.v == null) return; let v = x && x.t !== 'z' && x.v != null ? x.v : ''; if (q.type === 'date' && typeof v === 'number') { const d = XLSX.SSF.parse_date_code(v); if (d) v = String(d.d).padStart(2, '0') + '/' + String(d.m).padStart(2, '0') + '/' + d.y; } if (v instanceof Date) v = C.dstr(v); if (typeof v === 'string') { v = S0.label(v); const mp = q.map && Object.keys(q.map).find((y) => q.map[y] === v); if (mp) v = mp; } o[f] = v; }); return o; };
    let cur = M[0]; const single = new Set(M.map((m) => m.src)).size === 1 && M[0].src !== 'both'; const K = { flight: { sum: 0, n: 0, ex: 0 }, hotel: { sum: 0, n: 0, ex: 0 } }; let exOk = exC >= 0 && !M.some((m) => m.fee >= 0); let sec = 0; let gr = null;
    const amtAt = (r, c) => { if (c < 0) return null; const x = S0.cell(r, c); if (!x) return null; if (x.f && (x.t === 'z' || x.v == null)) return NaN; return x.t === 'z' || x.v == null || !/\d/.test(String(x.v)) ? null : C.num(x.v); };
    for (let r = S0.hr >= 0 ? S0.hr + 1 : S0.start - 1; r <= S0.R.e.r; r++) {
      let first = ''; for (let c = S0.R.s.c; c <= Math.min(S0.R.e.c, S0.R.s.c + 7) && !first; c++) first = S0.label(S0.val(r, c)); const fn = S0.head(first);
      if (/^(tong|cong|total)\b/.test(fn)) { const g = amtAt(r, cur.am); if (g != null && !isNaN(g)) gr = { v: g, sec, all: K.flight.sum + K.hotel.sum }; continue; }
      if (/^dich vu\b/.test(fn) && cur.ids.concat(...M.map((m) => m.ids)).filter((c, i, a) => c >= 0 && a.indexOf(c) === i && S0.label(S0.val(r, c))).length < 2) { const k = /khach san/.test(fn) ? 'hotel' : 'flight'; cur = M.find((m) => m.src === k) || cur; sec = 0; continue; }
      const m = cur; if (/^(ky |xac nhan|dai dien)/.test(fn) || m.ids.some((c) => c >= 0 && /^(ky dong dau|ky ghi|xac nhan cua|dai dien)/.test(S0.head(S0.val(r, c))))) continue; if (!m.ids.some((c) => c >= 0 && S0.label(S0.val(r, c)))) continue;
      const txt = m.ids.map((c) => S0.label(S0.val(r, c))).join(' | '); let k = m.src;
      if (!single) { const cs = m.ids.map((c) => S0.label(S0.val(r, c)).toUpperCase()).filter(Boolean); const hit = codes && cs.map((x) => codes[x]).find(Boolean); const kd = m.kd ? S0.head(S0.val(r, m.kd.c)) : ''; k = (kd && kd === m.kd.h ? 'hotel' : kd && kd === m.kd.f ? 'flight' : '') || hit || (k === 'both' ? (/v[ée] m[áa]y bay|\b[A-Z]{3}\s*-\s*[A-Z]{3}\b/i.test(txt) ? 'flight' : 'hotel') : k); }
      const a = amtAt(r, m.am); const f = amtAt(r, m.fee); if ((a != null && isNaN(a)) || (f != null && isNaN(f))) { S0.noVal++; continue; }
      /* dòng chữ ký, ghi chú cuối sheet: không có tiền và không có số thứ tự hay ngày */
      if (a == null && m.ids.filter((c) => S0.label(S0.val(r, c))).length < 2) continue;
      const v = (a || 0) + (f || 0); K[k].sum += v; K[k].n++; sec += v; if (exOk) { const e = amtAt(r, exC); if (e != null && isNaN(e)) exOk = false; else K[k].ex += e || 0; }
      const no = m.no >= 0 ? S0.label(S0.val(r, m.no)) : ''; S0.rows.push({ k, v, o: fieldsAt(r, m, k), no, amt: a || 0, who: m.who >= 0 ? S0.label(S0.val(r, m.who)) : '' });
    }
    S0.am = M.some((m) => m.am >= 0); S0.kinds = K; S0.exOk = exOk; S0.hasNo = M.some((m) => m.no >= 0); S0.grand = gr; return S0;
  };
  C.bookTotals = (XLSX, wbK, wbS, tp, T, opt) => {
    const o = opt || {}; const A = C.readBook(XLSX, wbS, tp), B = C.readBook(XLSX, wbK, tp); if (!A.length) return { err: 'Mẫu này không có sheet vé / khách sạn đọc được' };
    A.forEach((x) => { if (!x.missing) scanSheet(XLSX, x, null, o.codes); }); B.forEach((x, i) => { if (!x.missing) scanSheet(XLSX, x, A[i].missing ? null : A[i], o.codes); });
    const warns = []; const res = {}; const rows = []; let ex = 0, exOk = true, rowsOk = true;
    for (const k of ['flight', 'hotel']) {
      const cand = A.map((x, i) => i).filter((i) => !A[i].missing && A[i].maps.some((m) => m.src === k || m.src === 'both')); const mapped = cand.filter((i) => A[i].maps.some((m) => m.am)); const has = mapped.length ? mapped : cand.filter((i) => A[i].am && (B[i].missing || B[i].am)); const sys = (T && T[k]) || 0; const sA = (i) => A[i].kinds[k].sum;
      if (!has.length && sys && A.some((x) => !x.missing && x.maps.some((m) => m.src === k || m.src === 'both'))) return { err: 'Không nhận được cột thành tiền của ' + (k === 'flight' ? 'vé máy bay' : 'khách sạn') + ' trong mẫu' };
      if (!has.length) { /* mẫu của khách không có sheet dịch vụ này: giữ số hệ thống */ res[k] = sys; res[k + 'N'] = (T && T[k + 'N']) || 0; if (sys) exOk = false; continue; }
      const all = has.reduce((a, i) => a + sA(i), 0); const one = has.find((i) => Math.abs(sA(i) - sys) < 1);
      const parts = o.parts || {}; let use; /* bản hệ thống có cột tiền là công thức chưa tính: lấy thẳng số trên file kế toán */ if (has.some((i) => A[i].noVal)) use = has; else if (one != null) use = [one]; else if (Math.abs(all - sys) < 1) use = has; else use = [has.slice().sort((a, b) => sA(b) - sA(a))[0]]; /* file hệ thống không đủ tổng: vẫn lấy đúng số trên file kế toán, không cộng bù */
      const bad = use.find((i) => B[i].missing); if (bad != null) return { err: 'File tải lên không có sheet "' + A[bad].name + '"' };
      const nv = use.find((i) => B[i].noVal); if (nv != null) return { err: 'Sheet "' + B[nv].name + '" có ' + B[nv].noVal + ' ô tiền là công thức chưa có kết quả: mở file bằng Excel, lưu lại rồi tải lên' };
      if (use.reduce((a, i) => a + A[i].kinds[k].n, 0) && !use.reduce((a, i) => a + B[i].kinds[k].n, 0) && sys) { const other = use.some((i) => B[i].rows.length); if (!other) return { err: 'Không đọc được dòng nào ở sheet "' + B[use[0]].name + '"' }; }
      res[k] = Math.round(use.reduce((a, i) => a + B[i].kinds[k].sum, 0)); parts[k] = { a: use.some((i) => A[i].noVal) ? null : use.flatMap((i) => A[i].rows.filter((x) => x.k === k)), b: use.flatMap((i) => B[i].rows.filter((x) => x.k === k)) }; res[k + 'N'] = use.reduce((a, i) => a + B[i].kinds[k].n, 0);
      use.forEach((i) => { ex += B[i].kinds[k].ex; if (!B[i].exOk) exOk = false; if (!B[i].hasNo) rowsOk = false; rows.push(...B[i].rows.filter((r) => r.k === k));
        const g = B[i].grand; if (g && !warns.some((w) => w.sheet === B[i].name) && Math.abs(g.v - g.all) >= 1 && Math.abs(g.v - g.sec) >= 1) warns.push({ sheet: B[i].name, why: 'Sheet "' + B[i].name + '": dòng Tổng ghi ' + Math.round(g.v).toLocaleString('vi-VN') + ' đ, cộng các dòng ra ' + Math.round(g.all).toLocaleString('vi-VN') + ' đ (công thức tổng có thể chưa phủ hết dòng thêm)' }); });
      /* sheet tách (theo pháp nhân, theo nhóm): cộng lại phải bằng sheet tổng */
      const rest = has.filter((i) => !use.includes(i)); if (one != null && !A[one].noVal && rest.length && Math.abs(rest.reduce((a, i) => a + sA(i), 0) - sys) < 1) { const sp = Math.round(rest.reduce((a, i) => a + (B[i].missing ? 0 : B[i].kinds[k].sum), 0)); if (Math.abs(sp - res[k]) >= 1) warns.push({ why: (k === 'flight' ? 'Vé máy bay' : 'Khách sạn') + ': sheet "' + B[one].name + '" ra ' + res[k].toLocaleString('vi-VN') + ' đ, các sheet ' + rest.map((i) => '"' + A[i].name.trim() + '"').join(', ') + ' cộng lại ra ' + sp.toLocaleString('vi-VN') + ' đ, lệch ' + (sp - res[k]).toLocaleString('vi-VN') + ' đ' }); }
    }
    const total = res.flight + res.hotel; ex = Math.round(ex); const okEx = exOk && total > 0 && ex <= total + 1 && ex >= total / 1.12; const sp = C.split(total, o.vat || 8);
    return { flight: res.flight, hotel: res.hotel, total, flightN: res.flightN, hotelN: res.hotelN, ex: okEx ? ex : sp.ex, vat: total - (okEx ? ex : sp.ex), warns: warns.map((w) => w.why), rows: rowsOk ? rows.map((r) => [r.k === 'flight' ? 'f' : 'h', r.no, r.amt, r.who]) : null };
  };
  /* so từng dòng: file hệ thống (a) với file kế toán (b), quy về dòng gốc của bảng kê (L.fullF / fullH) để P&L, phí, chiết khấu, chi tiết tính theo file kế toán.
     Trả { set: {id: {t, f}}, add: [{k, t, f, x}], del: {id: 's' dòng file hệ thống cũng không có | 'k' kế toán bỏ} }. Số tiền t là Tổng thành tiền mới của dòng (tuyệt đối). */
  const CODE_F = ['Số vé', 'Mã giao dịch (Chiều đi)', 'Mã giao dịch'];
  const pairUp = (X, Y, keys) => { const m = new Map(); const used = new Set(); keys.forEach((kf) => { const q = {}; Y.forEach((y, j) => { if (used.has(j)) return; const s = kf(y); if (s) (q[s] = q[s] || []).push(j); }); X.forEach((x, i) => { if (m.has(i)) return; const s = kf(x); if (s && q[s] && q[s].length) { const j = q[s].shift(); used.add(j); m.set(i, j); } }); }); return { m, used }; };
  C.bookOps = (parts, L) => {
    const set = {}, add = [], del = {}; const str = (v) => norm(String(v == null ? '' : v)); const TT = 'Tổng thành tiền';
    [['flight', 'f', 'fullF', 'flights', 'exF', C.FI], ['hotel', 'h', 'fullH', 'hotels', 'exH', C.HI]].forEach(([kind, pre, fk, ak, xk, I]) => {
      const P = parts[kind]; if (!P) return; const ex = L.ex || {}; const src = P.a && P.a.length ? P.a : P.b; const has = (f) => src.some((r) => f in r.o); const cf = CODE_F.filter(has); const cx = ['Họ và tên Khách', 'Ngày giao dịch', 'Ngày checkin/Ngày đi', 'Ngày checkout/Ngày về', 'Ghi chú', 'Số hóa đơn', 'Trip ID', 'Tên dịch vụ (Hành trình)', 'Tên khách sạn'].filter(has); const amf = AMT_COLS.find(has);
      const R = (L[fk] || []).map((o, i) => { const t = C.num(L[ak][i][I[TT]]); return { i, o, t, amt: amf && o[amf] != null && o[amf] !== '' ? C.num(o[amf]) : t }; }).filter((x) => !ex[pre + x.i]);
      const code = (r) => { const c = cf.map((f) => str(r.o[f])); return c.some(Boolean) ? c.join('|') : ''; }; const pnr = (r) => str(r.o['Mã giao dịch (Chiều đi)'] || r.o['Mã giao dịch'] || ''); const who = (r) => str(r.o['Họ và tên Khách']); const am = (r) => Math.round(r.amt);
      const K = [(r) => code(r) + '|' + am(r) + '|' + cx.map((f) => str(r.o[f])).join('|'), (r) => code(r) && code(r) + '|' + who(r) + '|' + am(r) + '|' + str(r.o['Ghi chú']), (r) => code(r) && code(r) + '|' + who(r) + '|' + am(r), (r) => code(r) && who(r) && code(r) + '|' + who(r) + '|' + str(r.o['Ghi chú']), (r) => code(r) && who(r) && code(r) + '|' + who(r), (r) => code(r) && code(r) + '|' + am(r), (r) => who(r) && am(r) && who(r) + '|' + am(r) + '|' + str(r.o['Ngày giao dịch'])]; const Kc = K.concat([(r) => code(r)]);
      const own = {}; const nC = {}; /* dòng của file (a) → các dòng gốc */
      const put = (ids, b, d) => { const x = R[ids[0]]; const f = {}; if (d) Object.keys(b.o).forEach((c) => { if (!(c in d.o) || AMT_COLS.includes(c) || c === TT || c === 'STT') return; const p = d.o[c], q = b.o[c]; if (String(p) !== String(q) && !(p !== '' && q !== '' && !isNaN(p) && !isNaN(q) && Math.abs(p - q) < 0.005)) f[c] = q; }); const t = d ? x.t + (b.v - d.v) : b.v - ids.slice(1).reduce((s, j) => s + R[j].t, 0); if (Math.abs(t - x.t) >= 0.5 || Object.keys(f).length) set[pre + x.i] = { t: Math.round(t * 100) / 100, f }; };
      let leftL, leftB;
      if (P.a) {
        const q = pairUp(P.a, R, Kc); q.m.forEach((j, i) => { own[i] = [j]; }); leftL = R.map((x, j) => j).filter((j) => !q.used.has(j));
        /* mẫu gộp nhiều dòng gốc thành một dòng: gắn vào dòng cùng mã khi cộng đủ tiền */
        const g = {}; leftL.forEach((j) => { const c = pnr(R[j]); (g[c] = g[c] || []).push(j); }); Object.keys(g).forEach((c) => { const s = g[c].reduce((a, j) => a + R[j].amt, 0); const i = P.a.findIndex((r, n) => own[n] && c && pnr(r) === c && (Math.abs(s) < 1 || Math.abs(r.amt - R[own[n][0]].amt - s) < 1)); if (i >= 0) { own[i] = own[i].concat(g[c]); leftL = leftL.filter((j) => !g[c].includes(j)); } else if (Math.abs(s) < 1) { nC[c] = 1; leftL = leftL.filter((j) => !g[c].includes(j)); } });
        const z = pairUp(P.b, P.a, Kc); const kept = new Set(); leftB = []; P.b.forEach((b, i) => { const j = z.m.get(i); if (j == null || !own[j]) { leftB.push(b); return; } kept.add(j); put(own[j], b, P.a[j]); });
        Object.keys(own).forEach((j) => { if (!kept.has(+j)) own[j].forEach((x) => { del[pre + R[x].i] = 'k'; }); });
      } else { leftL = R.map((x, j) => j); leftB = P.b.slice(); }
      /* dòng gốc không có trên file hệ thống nhưng kế toán đã tự thêm vào file */
      const L2 = leftL.map((j) => R[j]); const y = pairUp(leftB, L2, Kc); leftB.forEach((b, i) => { const j = y.m.get(i); if (j != null) { put([leftL[j]], b, null); return; }
        const X = (L[xk] || []).map((o, n) => ({ o, n, amt: C.num(o[amf] != null ? o[amf] : o[TT]) })); const e = code(b) ? X.find((x) => code(x) === code(b) && who(x) === who(b)) : null; const f = {}; Object.keys(b.o).forEach((c) => { if (c !== 'STT' && !AMT_COLS.includes(c) && b.o[c] !== '') f[c] = b.o[c]; }); add.push({ k: pre, t: b.v, f, x: e ? e.n : null }); });
      leftL.forEach((j, n) => { if (!y.used.has(n)) del[pre + R[j].i] = P.a ? 's' : 'k'; });
    });
    return { set, add, del };
  };
  /* áp thay đổi của kế toán lên dòng gốc: tiền dịch vụ, chưa VAT, VAT, sau chiết khấu đi theo tổng mới */
  C.applyOps = (L, ops, vat) => {
    const c1 = (a) => (a || []).map((x) => (Array.isArray(x) ? x.slice() : Object.assign({}, x))); const L2 = Object.assign({}, L, { flights: c1(L.flights), hotels: c1(L.hotels), fullF: c1(L.fullF), fullH: c1(L.fullH), mfAdd: {}, mfSet: ops.set || {} }); const TT = 'Tổng thành tiền';
    const upd = (o, arr, I, t, f, t0) => { const n = (x) => (o[x] == null || o[x] === '' ? null : C.num(o[x])); const w = (x, v) => { o[x] = v; if (I[x] != null) arr[I[x]] = v; }; const d = t - t0; const fee0 = n('Tổng phí dịch vụ') || 0; const fee1 = 'Tổng phí dịch vụ' in f ? C.num(f['Tổng phí dịch vụ']) : fee0;
      Object.keys(f).forEach((x) => w(x, f[x])); const db = d - (fee1 - fee0);
      if (db) { const z0 = n('Thành tiền (đã VAT)') != null ? n('Thành tiền (đã VAT)') : n('Thành tiền'); const x0 = n('Thành tiền chưa VAT'); ['Thành tiền', 'Thành tiền (đã VAT)'].forEach((x) => { if (n(x) != null) w(x, n(x) + db); }); if (z0 != null && !('Thành tiền chưa VAT' in f)) { const z1 = z0 + db; const x1 = Math.round(z1 / (x0 && z0 ? z0 / x0 : 1 + vat / 100)); w('Thành tiền chưa VAT', x1); if (!('VAT' in f)) w('VAT', z1 - x1); } }
      if (fee1 !== fee0 && !('Phí dịch vụ chưa VAT' in f)) { const e = Math.round(fee1 / (1 + vat / 100)); w('Phí dịch vụ chưa VAT', e); w('VAT phí dịch vụ', fee1 - e); }
      if (d) { ['Tổng sau chiết khấu', 'Tổng thành tiền bảng kê'].forEach((x) => { if (n(x) != null) w(x, n(x) + d); }); o[TT] = (n(TT) != null ? n(TT) : t0) + d; } arr[I[TT]] = t; };
    Object.keys(ops.set || {}).forEach((id) => { const f = id[0] === 'f'; const i = +id.slice(1); const o = (f ? L2.fullF : L2.fullH)[i], a = (f ? L2.flights : L2.hotels)[i]; if (!o || !a) return; const I = f ? C.FI : C.HI; upd(o, a, I, ops.set[id].t, ops.set[id].f || {}, C.num(a[I[TT]])); });
    (ops.add || []).forEach((x) => { const f = x.k === 'f'; const I = f ? C.FI : C.HI; const cols = f ? C.FLIGHT_COLS : C.HOTEL_COLS; const xr = x.x != null ? ((f ? L.exF : L.exH) || [])[x.x] : null; const o = xr ? Object.assign({}, xr) : { 'Thành tiền': 0, 'Tổng thành tiền': 0, 'Tổng phí dịch vụ': 0 }; if (!f && !xr) o['Thành tiền (đã VAT)'] = 0; delete o.__lyDo; if (!xr && x.f['Nội địa/Quốc tế'] == null) o['Nội địa/Quốc tế'] = 'Nội địa'; const a = cols.map((c) => (o[c] == null ? '' : o[c])); upd(o, a, I, x.t, x.f || {}, C.num(o[TT])); (f ? L2.fullF : L2.fullH).push(o); (f ? L2.flights : L2.hotels).push(a); L2.mfAdd[x.k + ((f ? L2.flights : L2.hotels).length - 1)] = 1; });
    return L2;
  };
  if (typeof module !== 'undefined') module.exports = C; else root.Core = C;
})(typeof self !== 'undefined' ? self : this);
