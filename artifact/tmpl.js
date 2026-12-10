/* Đổ dữ liệu vào file mẫu Excel của khách, giữ nguyên định dạng (ExcelJS).
   spec: { sheets: [{ sheet, source: 'flight'|'hotel'|'summary', dataStartRow, sampleRows?: {flight, hotel},
           columns: { A: {seq:true} | {column:'cột raw', type:'text|number|date'} | {value:'...'} | {copy:true} | {key:'group'|'service'} | {blank:true} },
           mergeBy?: { key:'cột raw', columns:['U','V',...] }, groupBy?: {flight, hotel}, services?: {flight, hotel}, cells?: { A9: 'Từ ngày {from} Đến ngày {to}' } }] }
   data: { flight: [obj], hotel: [obj] } (obj = dòng raw); info: chữ thay cho {from} {to} {buyer}… */
(function (root) {
  const T = {};
  const C = root.Core || (typeof require !== 'undefined' ? require('./core.js') : null);
  const colNum = (l) => { let n = 0; for (const ch of String(l).toUpperCase()) n = n * 26 + ch.charCodeAt(0) - 64; return n; };
  const colL = (n) => { let s = ''; while (n > 0) { const m = (n - 1) % 26; s = String.fromCharCode(65 + m) + s; n = Math.floor((n - 1) / 26); } return s; };
  T.colNum = colNum; T.colL = colL;
  const fill = (t, info) => String(t == null ? '' : t).replace(/\{(\w+)\}/g, (m, k) => (info && info[k] != null ? info[k] : m));
  const REF = /((?:'[^']+'|[A-Za-z0-9_.]+)!)?(\$?)([A-Z]{1,3})(\$?)(\d+)(?![\d(])/g;
  const sheetOf = (pfx) => pfx ? pfx.slice(0, -1).replace(/^'|'$/g, '') : null;
  // đổi số dòng trong công thức: fn(sheetName|null, row, isAbsRow) -> row mới
  const mapRefs = (f, fn) => String(f).replace(/"[^"]*"|((?:'[^']+'|[A-Za-z0-9_.]+)!)?(\$?)([A-Z]{1,3})(\$?)(\d+)(?::(\$?)([A-Z]{1,3})(\$?)(\d+))?(?![\d(])/g, (m, pfx, d1, col, d2, row, e1, col2, e2, row2) => {
    if (m[0] === '"' || !col) return m; const sn = sheetOf(pfx);
    let out = (pfx || '') + d1 + col + d2 + fn(sn, +row, d2 === '$', false);
    if (col2) out += ':' + e1 + col2 + e2 + fn(sn, +row2, e2 === '$', true);
    return out;
  });
  T.mapRefs = mapRefs;
  const formulaOf = (cell) => { const v = cell.value; if (v && typeof v === 'object' && (v.formula || v.sharedFormula)) { try { return cell.formula || v.formula || null; } catch (e) { return v.formula || null; } } return null; };
  const cloneStyle = (s) => JSON.parse(JSON.stringify(s || {}));
  const toNum = (v) => C ? C.num(v) : +v || 0;
  const isNumA = (ws, r) => { const v = ws.getRow(r).getCell(1).value; return typeof v === 'number' || (typeof v === 'string' && /^\d+$/.test(v.trim())); };

  // đọc cấu trúc mẫu cho agent xem
  T.describe = async (ExcelJS, buf) => {
    const wb = new ExcelJS.Workbook(); await wb.xlsx.load(buf);
    return wb.worksheets.map((ws) => {
      let start = 0; for (let r = 1; r <= Math.min(ws.rowCount, 60); r++) if (isNumA(ws, r)) { start = r; break; }
      let end = start; if (start) while (isNumA(ws, end + 1)) end++;
      const rowTxt = (r) => { const out = {}; ws.getRow(r).eachCell({ includeEmpty: false }, (c) => { if (c.isMerged && c.master && c.master.address !== c.address) return; const f = formulaOf(c); const v = f ? '=' + f : (c.value && c.value.richText ? c.value.richText.map((x) => x.text).join('') : c.value); if (v !== null && v !== '') out[colL(c.col)] = typeof v === 'string' ? v.slice(0, 140) : v; }); return out; };
      const head = []; for (let r = 1; r < (start || 20); r++) { const t = rowTxt(r); if (Object.keys(t).length) head.push([r, t]); }
      const foot = []; for (let r = end + 1; r <= ws.rowCount; r++) { const t = rowTxt(r); if (Object.keys(t).length) foot.push([r, t]); }
      return { sheet: ws.name, dataStartRow: start || null, dataEndRow: end || null, dataRows: start ? end - start + 1 : 0, headerRows: head, firstDataRows: start ? [[start, rowTxt(start)], [start + 1, rowTxt(start + 1)]] : [], footerRows: foot.slice(0, 20), merges: (ws.model.merges || []).length };
    });
  };

  /* spec.order = {hotel:'STT', flight:'STT'}: xếp lại theo thứ tự raw. Lọc trước khi đổ: bỏ cặp huỷ/đặt lại có tổng 0 và dòng cá nhân trả 0đ (không đổi tổng tiền).
     spec.drop = { hotel|flight: { amountColumn, statusColumn, cancelValues:[], keyColumn, personalColumn, personalValue } }
     Dòng khách phụ (cột tiền trống) đi theo dòng có tiền ngay trên nó. */
  T.prepare = (spec, data) => {
    const out = Object.assign({}, data); const dr = spec.drop || {};
    const od = spec.order || {};
    ['flight', 'hotel'].forEach((k) => { const col = od[k]; if (!col) return; const n = (o) => { const v = toNum(o[col]); return v || 1e12; }; out[k] = (out[k] || []).map((o, i) => [o, i]).sort((a, b) => n(a[0]) - n(b[0]) || a[1] - b[1]).map((x) => x[0]); });
    ['flight', 'hotel'].forEach((k) => { const d = dr[k]; const list = out[k] || []; if (!d || !d.amountColumn) return;
      const empty = (o) => o[d.amountColumn] == null || o[d.amountColumn] === '';
      const rooms = []; list.forEach((o) => { if (empty(o) && rooms.length) rooms[rooms.length - 1].rows.push(o); else rooms.push({ head: o, rows: [o] }); });
      const cv = (d.cancelValues || []).map((x) => String(x).toLowerCase());
      const isCan = (rm) => d.statusColumn && cv.includes(String(rm.head[d.statusColumn] || '').trim().toLowerCase());
      const net = {}; rooms.forEach((rm) => { if (!isCan(rm)) return; const key = String(rm.head[d.keyColumn] || '').trim(); if (!key) return; net[key] = (net[key] || 0) + toNum(rm.head[d.amountColumn]); });
      const keep = rooms.filter((rm) => {
        if (isCan(rm)) { const key = String(rm.head[d.keyColumn] || '').trim(); if (key && Math.abs(net[key]) < 1) return false; }
        if (d.personalColumn && String(rm.head[d.personalColumn] || '').trim() === d.personalValue && !toNum(rm.head[d.amountColumn])) return false;
        return true; });
      out[k] = [].concat(...keep.map((rm) => rm.rows)); });
    return out;
  };

  T.fill = async (ExcelJS, buf, spec, data, info) => {
    const wb = new ExcelJS.Workbook(); await wb.xlsx.load(buf);
    const errors = []; const stats = []; const maps = {};
    data = T.prepare(spec, data);
    const plan = (spec.sheets || []).slice().sort((a, b) => (a.source === 'summary') - (b.source === 'summary'));
    for (const sh of plan) {
      const ws = wb.getWorksheet(sh.sheet); if (!ws) { errors.push('Mẫu không có sheet "' + sh.sheet + '"'); continue; }
      const start = +sh.dataStartRow || (() => { for (let r = 1; r < 60; r++) if (isNumA(ws, r)) return r; return 0; })();
      if (!start) { errors.push(sh.sheet + ': không thấy dòng dữ liệu đầu tiên'); continue; }
      let end = start; while (isNumA(ws, end + 1)) end++;
      const maxCol = Math.max(ws.columnCount, ...Object.keys(sh.columns || {}).map(colNum));
      // mẫu dòng: kiểu và công thức theo cột
      const grab = (r) => { const row = ws.getRow(r); const o = { h: row.height, c: {} }; for (let c = 1; c <= maxCol; c++) { const cell = row.getCell(c); o.c[c] = { style: cloneStyle(cell.style), f: formulaOf(cell) }; } return o; };
      const samples = {}; const sr = sh.sampleRows || {};
      if (sh.source === 'summary') { samples.flight = grab(+sr.flight || start); samples.hotel = grab(+sr.hotel || start + 1); samples.flightRow = +sr.flight || start; samples.hotelRow = +sr.hotel || start + 1; }
      else { samples.one = grab(start); samples.oneRow = start; }
      // phần chân (sau dữ liệu)
      const foot = []; for (let r = end + 1; r <= ws.rowCount; r++) { const row = ws.getRow(r); const cells = {}; row.eachCell({ includeEmpty: true }, (c) => { const slave = c.isMerged && c.master && c.master.address !== c.address; cells[c.col] = { v: slave ? null : c.value, f: slave ? null : formulaOf(c), style: cloneStyle(c.style) }; }); foot.push({ h: row.height, cells }); }
      const allMerges = (ws.model.merges || []).slice();
      const footMerges = []; allMerges.forEach((m) => { const [a, b] = m.split(':'); const ra = +a.replace(/\D/g, ''); const rb = +(b || a).replace(/\D/g, ''); if (rb >= start) { try { ws.unMergeCells(m); } catch (e) { /* bỏ qua */ } if (ra > end) footMerges.push({ ca: a.replace(/\d/g, ''), cb: (b || a).replace(/\d/g, ''), ra: ra - end - 1, rb: rb - end - 1 }); } });
      // tra cứu từ dữ liệu cũ của mẫu (ví dụ mã cost center theo phòng ban)
      const tOrder = []; if (sh.source === 'summary') { const gL = Object.keys(sh.columns || {}).find((k) => (sh.columns[k] || {}).key === 'group'); if (gL) { let prev = null; for (let r = start; r <= end; r++) { const c = ws.getRow(r).getCell(colNum(gL)); const f = formulaOf(c); let v = f ? prev : c.value; if (v && typeof v === 'object' && v.richText) v = v.richText.map((x) => x.text).join(''); if (v != null && v !== '') { v = String(v); prev = v; if (!tOrder.some((t) => t.trim() === v.trim())) tOrder.push(v); } } } }
      const look = {}; Object.entries(sh.columns || {}).forEach(([L, sp]) => { if (sp && sp.fromTemplate && sp.fromTemplate.key) { const m = {}; let prevK = null; for (let r = start; r <= end; r++) { const kc = ws.getRow(r).getCell(colNum(sp.fromTemplate.key)); let k = formulaOf(kc) ? prevK : kc.value; if (k != null && k !== '') prevK = k; const v = ws.getRow(r).getCell(colNum(L)).value; if (k != null && v != null && v !== '' && m[String(k).trim()] == null) m[String(k).trim()] = v; } look[L] = m; } });
      if (ws.rowCount >= start) ws.spliceRows(start, ws.rowCount - start + 1);
      for (let r = start; r <= Math.max(ws.rowCount, end + foot.length + 2); r++) { const row = ws.getRow(r); for (let c = 1; c <= maxCol; c++) { const cell = row.getCell(c); if (cell.value != null) cell.value = null; } }
      // dòng dữ liệu
      let rows = [];
      if (sh.source === 'summary') {
        const gb = sh.groupBy || {}; const groups = [];
        ['flight', 'hotel'].forEach((k) => { if (!gb[k]) return; (data[k] || []).forEach((o) => { const g = String(o[gb[k]] == null || o[gb[k]] === '' ? '(Chưa có phòng ban)' : o[gb[k]]); if (!groups.includes(g)) groups.push(g); }); });
        if (sh.includeTemplateGroups) tOrder.forEach((g) => { if (!groups.some((x) => x.trim() === g.trim())) groups.push(g); });
        if (sh.groupOrder === 'template') { const ix = (g) => { const i = tOrder.findIndex((t) => t.trim() === g.trim()); return i < 0 ? 1e6 : i; }; groups.sort((a, b) => ix(a) - ix(b) || (ix(a) === 1e6 ? a.localeCompare(b, 'vi') : 0)); }
        else groups.sort((a, b) => a.localeCompare(b, 'vi'));
        groups.forEach((g) => ['flight', 'hotel'].forEach((k) => { if (gb[k]) rows.push({ g, k }); }));
      } else rows = (data[sh.source] || []).map((o) => ({ o }));
      const newEnd = start + Math.max(rows.length, 1) - 1;
      const sums = {};
      rows.forEach((x, i) => {
        const r = start + i; const row = ws.getRow(r); const smp = sh.source === 'summary' ? samples[x.k] : samples.one; const smpRow = sh.source === 'summary' ? samples[x.k + 'Row'] : samples.oneRow;
        if (smp.h) row.height = smp.h;
        for (let c = 1; c <= maxCol; c++) {
          const L = colL(c); const spec = (sh.columns || {})[L]; const cell = row.getCell(c); cell.style = cloneStyle(smp.c[c] && smp.c[c].style);
          let v = null;
          if (spec && spec.seq) v = i + 1;
          else if (spec && spec.key === 'group') v = x.g;
          else if (spec && spec.key === 'service') v = (sh.services || {})[x.k] || (x.k === 'flight' ? 'Vé máy bay' : 'Khách sạn');
          else if (spec && spec.column) { const raw = x.o ? x.o[spec.column] : null; if ((raw == null || raw === '' || (spec.type === 'number' && spec.default != null && !toNum(raw))) && spec.default != null) v = spec.default; else if (raw == null || raw === '') v = null; else if (spec.type === 'number') v = toNum(raw); else if (spec.type === 'date' || /^Ngày/i.test(spec.column)) v = C ? C.dstr(C.parseDate(raw)) || String(raw) : String(raw); else if (spec.type === 'text') v = String(raw); else v = typeof raw === 'number' ? raw : String(raw); }
          else if (spec && spec.value != null) v = fill(spec.value, info);
          else if (spec && spec.blank) v = null;
          else if (spec && spec.fromTemplate) { const keyV = sh.source === 'summary' && spec.fromTemplate.key === Object.keys(sh.columns).find((k) => (sh.columns[k] || {}).key === 'group') ? x.g : (x.o ? x.o[spec.fromTemplate.rawKey || ''] : null); v = keyV != null ? (look[L] || {})[String(keyV).trim()] ?? null : null; }
          else if ((!spec || spec.copy) && smp.c[c] && smp.c[c].f) v = { formula: mapRefs(smp.c[c].f, (sn, n, abs) => (!sn && !abs && n === smpRow ? r : n)) };
          cell.value = (v != null && v !== '') ? v : null;
          if (typeof v === 'number' && spec && (spec.type === 'number' || spec.sum)) sums[L] = (sums[L] || 0) + v;
          if (spec && spec.sumOf && x.k) { const col = spec.sumOf[x.k]; const n = (data[x.k] || []).filter((o) => String(o[(sh.groupBy || {})[x.k]] == null || o[(sh.groupBy || {})[x.k]] === '' ? '(Chưa có phòng ban)' : o[(sh.groupBy || {})[x.k]]) === x.g).reduce((a, o) => a + toNum(o[col]), 0); cell.value = n; sums[L] = (sums[L] || 0) + n; }
        }
        // công thức có phép chia: số chia trống hoặc 0 thì để trống ô (tránh #DIV/0!)
        for (let c = 1; c <= maxCol; c++) { const cell = row.getCell(c); const v = cell.value; if (!v || typeof v !== 'object' || !v.formula) continue;
          const divs = []; String(v.formula).replace(/\/\s*\$?([A-Z]{1,3})\$?(\d+)/g, (m, L2, n2) => { divs.push([L2, +n2]); return m; });
          if (divs.some(([L2, n2]) => n2 === r && !toNum(row.getCell(colNum(L2)).value))) cell.value = null; }
        row.commit && row.commit();
      });
      // gộp ô cho booking nhiều khách: giá trị ở dòng đầu, các dòng sau trong nhóm gộp vào
      if (sh.mergeBy && sh.mergeBy.mode === 'room' && sh.source !== 'summary') {
        const amt = sh.mergeBy.amountColumn; const empty = (o) => o[amt] == null || o[amt] === '';
        let i = 0; while (i < rows.length) { let j = i; while (j + 1 < rows.length && empty(rows[j + 1].o)) j++;
          if (j > i) { (sh.mergeBy.columns || []).forEach((L) => { for (let k = i + 1; k <= j; k++) ws.getRow(start + k).getCell(colNum(L)).value = null; try { ws.mergeCells(L + (start + i) + ':' + L + (start + j)); } catch (e) { /* bỏ qua */ } });
            (sh.mergeBy.clear || []).forEach((L) => { for (let k = i + 1; k <= j; k++) ws.getRow(start + k).getCell(colNum(L)).value = null; });
            (sh.mergeBy.fillDown || []).forEach((L) => { const v0 = ws.getRow(start + i).getCell(colNum(L)).value; for (let k = i + 1; k <= j; k++) { const c2 = ws.getRow(start + k).getCell(colNum(L)); if (c2.value == null || c2.value === '') c2.value = v0; } }); }
          i = j + 1; }
      } else if (sh.mergeBy && sh.mergeBy.key && sh.source !== 'summary') {
        let i = 0; while (i < rows.length) { const key = String(rows[i].o[sh.mergeBy.key] || ''); let j = i; while (key && j + 1 < rows.length && String(rows[j + 1].o[sh.mergeBy.key] || '') === key) j++;
          if (j > i) (sh.mergeBy.columns || []).forEach((L) => { const sp = (sh.columns || {})[L]; if (sp && sp.column && (sp.type === 'number' || sp.sum)) { let tot = 0; for (let k = i; k <= j; k++) tot += toNum(rows[k].o[sp.column]); ws.getRow(start + i).getCell(colNum(L)).value = tot; } for (let k = i + 1; k <= j; k++) ws.getRow(start + k).getCell(colNum(L)).value = null; try { ws.mergeCells(L + (start + i) + ':' + L + (start + j)); } catch (e) { /* bỏ qua */ } });
          i = j + 1; }
      }
      // chân trang trả về sau dữ liệu
      const delta = newEnd - end;
      const rowMap = (n, isEnd) => (n > end ? n + delta : n === end && isEnd ? newEnd : n);
      maps[ws.name] = rowMap;
      foot.forEach((fr, k) => { const r = newEnd + 1 + k; const row = ws.getRow(r); if (fr.h) row.height = fr.h; Object.entries(fr.cells).forEach(([c, x]) => { const cell = row.getCell(+c); cell.style = x.style; let v = x.v; if (v && typeof v === 'object' && (v.formula || v.sharedFormula)) v = x.f ? { formula: x.f } : null; cell.value = v; }); });
      footMerges.forEach((m) => { try { ws.mergeCells(m.ca + (newEnd + 1 + m.ra) + ':' + m.cb + (newEnd + 1 + m.rb)); } catch (e) { /* bỏ qua */ } });
      Object.entries(sh.cells || {}).forEach(([a, t]) => { ws.getCell(a).value = fill(t, info); });
      stats.push({ sheet: ws.name, rows: rows.length, dataStartRow: start, dataEndRow: newEnd, origEnd: end, sums });
    }
    // sửa vùng trong công thức theo số dòng mới (trong sheet và giữa các sheet)
    wb.worksheets.forEach((ws) => ws.eachRow({ includeEmpty: false }, (row) => row.eachCell({ includeEmpty: false }, (cell) => {
      const v = cell.value; if (!v || typeof v !== 'object' || !v.formula) return;
      const st = stats.find((x) => x.sheet === ws.name); const inData = st && row.number >= st.dataStartRow && row.number <= st.dataEndRow;
      const nf = mapRefs(v.formula, (sn, n, abs, isEnd) => { const m = maps[sn || ws.name]; if (!m) return n; if (!sn && inData && n >= st.dataStartRow && n <= st.dataEndRow) return n; return m(n, isEnd); });
      cell.value = /\[\d+\]/.test(nf) ? null : { formula: nf };
    })));
    // chữ đỏ (dòng mẫu cũ đánh dấu tay) về chữ đen
    const isRed = (argb) => { const h = String(argb || '').replace(/^#/, ''); if (!/^[0-9a-f]{6,8}$/i.test(h)) return false; const x = h.slice(-6); const r = parseInt(x.slice(0, 2), 16), g = parseInt(x.slice(2, 4), 16), b = parseInt(x.slice(4, 6), 16); return r >= 150 && g < 110 && b < 110; };
    wb.worksheets.forEach((ws) => ws.eachRow({ includeEmpty: true }, (row) => row.eachCell({ includeEmpty: true }, (cell) => { const f = cell.font; if (f && f.color && isRed(f.color.argb)) cell.font = Object.assign({}, f, { color: { argb: 'FF000000' } }); })));
    try { wb.calcProperties = Object.assign({}, wb.calcProperties || {}, { fullCalcOnLoad: true }); } catch (e) { /* bỏ qua */ }
    const out = await wb.xlsx.writeBuffer();
    return { buf: out, stats, errors };
  };
  if (typeof module !== 'undefined') module.exports = T; else root.Tmpl = T;
})(typeof self !== 'undefined' ? self : this);
