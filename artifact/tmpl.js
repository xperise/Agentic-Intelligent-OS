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
    const a = fn(sn, +row, d2 === '$', false); const b = col2 ? fn(sn, +row2, e2 === '$', true) : 0;
    if (a == null || b == null) return '0'; // ô được trỏ tới đã bị xoá (khối rỗng bỏ đi) → 0
    let out = (pfx || '') + d1 + col + d2 + a;
    if (col2) out += ':' + e1 + col2 + e2 + b;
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

  const safeSheet = (n, used) => { let b = String(n || 'Sheet').replace(/[\\/?*[\]:]/g, ' ').trim().slice(0, 31) || 'Sheet'; let x = b, i = 2; while (used.has(x.toLowerCase())) { const suf = ' (' + i++ + ')'; x = b.slice(0, 31 - suf.length) + suf; } used.add(x.toLowerCase()); return x; };
  const gval = (o, col) => { const v = o && col ? o[col] : null; return String(v == null || v === '' ? '(Chưa có phòng ban)' : v).trim(); };
  const quoteName = (n) => (/^[A-Za-z0-9_.]+$/.test(n) ? n : "'" + String(n).replace(/'/g, "''") + "'");
  const isRed = (argb) => { const h = String(argb || '').replace(/^#/, ''); if (!/^[0-9a-f]{6,8}$/i.test(h)) return false; const x = h.slice(-6); const r = parseInt(x.slice(0, 2), 16), g = parseInt(x.slice(2, 4), 16), b = parseInt(x.slice(4, 6), 16); return r >= 150 && g < 110 && b < 110; };

  /* spec.sheets: mỗi sheet có một khối dữ liệu (dataStartRow, source, columns…) hoặc nhiều khối (blocks: [...]).
     perGroup: {flight:'Phòng ban', hotel:'Phòng ban'} → nhân sheet mẫu thành một sheet cho mỗi nhóm (ví dụ mỗi phòng ban).
     source 'summary': dòng tổng hợp theo nhóm × dịch vụ (× phạm vi nếu có scopes); source 'groups': mỗi nhóm một dòng, công thức trỏ sang sheet của nhóm. */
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
    /* dropNetZero: bỏ mọi dòng của một mã (vé/booking) có tổng bằng 0 và có dòng âm (cặp đặt và huỷ/hoàn) */
    const dn = spec.dropNetZero || {};
    ['flight', 'hotel'].forEach((k) => { const d = dn[k]; if (!d || !d.amountColumn || !d.keyColumn) return; const sum = {}; const neg = {};
      (out[k] || []).forEach((o) => { const key = String(o[d.keyColumn] || '').trim(); if (!key) return; const v = toNum(o[d.amountColumn]); sum[key] = (sum[key] || 0) + v; if (v < 0) neg[key] = 1; });
      out[k] = (out[k] || []).filter((o) => { const key = String(o[d.keyColumn] || '').trim(); return !(key && neg[key] && Math.abs(sum[key]) < 1); }); });
    /* dropZero: bỏ dòng không có tiền (đổi ngày bay 0đ, phần cá nhân trả 0đ…), trừ dòng khách phụ của booking ngay trên có tiền */
    const dz = spec.dropZero || {};
    ['flight', 'hotel'].forEach((k) => { const d = dz[k]; if (!d || !d.amountColumn) return; let lastKey = null; let lastHad = false;
      out[k] = (out[k] || []).filter((o) => { const key = d.keyColumn ? String(o[d.keyColumn] || '').trim() : ''; const v = toNum(o[d.amountColumn]);
        if (v) { lastKey = key; lastHad = true; return true; }
        const secondary = d.keyColumn && key && key === lastKey && lastHad && (o[d.amountColumn] == null || o[d.amountColumn] === '');
        if (secondary) return true; lastKey = key; lastHad = false; return false; }); });
    if (spec.squash) ['flight', 'hotel'].forEach((k) => { out[k] = (out[k] || []).map((o) => { const c = {}; Object.keys(o).forEach((x) => { const v = o[x]; c[x] = typeof v === 'string' ? v.replace(/\s+/g, ' ').trim() : v; }); return c; }); });
    return out;
  };

  T.fill = async (ExcelJS, buf, spec, data, info) => {
    const wb = new ExcelJS.Workbook(); await wb.xlsx.load(buf);
    // công thức dùng chung (shared formula) đổi thành công thức thường, để chèn/xoá dòng không làm hỏng
    wb.eachSheet(ws => ws.eachRow({ includeEmpty: false }, row => row.eachCell({ includeEmpty: false }, cell => { const v = cell.value; if (v && typeof v === 'object' && (v.sharedFormula || v.shareType)) { let f = null; try { f = cell.formula; } catch (e) {} cell.value = f ? { formula: f, result: v.result } : (v.result ?? null); } })));
    data = T.prepare(spec, data);
    const errors = []; const stats = []; const groupSheets = {};
    // dời số dòng trong mọi công thức trỏ vào sheet vừa đổi
    const remap = (name, rowMap, skip) => wb.worksheets.forEach((ws) => ws.eachRow({ includeEmpty: false }, (row) => row.eachCell({ includeEmpty: false }, (cell) => {
      const v = cell.value; if (!v || typeof v !== 'object' || !v.formula) return;
      const inSkip = skip && ws.name === name && row.number >= skip.s && row.number <= skip.e;
      const nf = mapRefs(v.formula, (sn, n, abs, isEnd) => { if ((sn || ws.name) !== name) return n; if (inSkip && !sn && n >= skip.s && n <= skip.e) return n; return rowMap(n, isEnd); });
      if (nf !== v.formula) cell.value = /\[\d+\]/.test(nf) ? null : { formula: nf };
    })));
    const getRows = (blk, kindData, filterG) => {
      const src = blk.source; let rows = (kindData[src] || []).slice();
      if (filterG) rows = rows.filter((o) => gval(o, filterG.col[src]) === filterG.g);
      if (blk.where && C) rows = rows.filter((o) => blk.where.every((c) => C.cond(o, c)));
      /* sortBy [{column, desc}]: xếp dòng của khối (ví dụ INVOICE VMB theo số hoá đơn) */
      if (Array.isArray(blk.sortBy) && blk.sortBy.length) { const key = (o, c) => { const v = o[c]; if (v instanceof Date) return v.getTime(); const n = typeof v === 'number' ? v : (/^-?\d+(\.\d+)?$/.test(String(v == null ? '' : v).trim()) ? +v : null); return n != null ? n : String(v == null ? '' : v); };
        rows = rows.map((o, i) => [o, i]).sort((a, b) => { for (const sb of blk.sortBy) { const x = key(a[0], sb.column), y = key(b[0], sb.column); if (x === y) continue; const d = (typeof x === 'number' && typeof y === 'number') ? x - y : String(x).localeCompare(String(y), 'vi', { numeric: true }); if (d) return sb.desc ? -d : d; } return a[1] - b[1]; }).map((x) => x[0]); }
      return rows;
    };
    // một khối dữ liệu
    const fillBlock = (ws, blk, kindData, ctx) => {
      const start = +blk.dataStartRow || (() => { for (let r = 1; r < 80; r++) if (isNumA(ws, r)) return r; return 0; })();
      if (!start) { errors.push(ws.name + ': không thấy dòng dữ liệu đầu tiên'); return null; }
      let end = start;
      if (+blk.dataEndRow) end = +blk.dataEndRow;
      else if (isNumA(ws, start)) { while (isNumA(ws, end + 1)) end++; }
      else { const has = (r) => { const v = ws.getRow(r).getCell(1).value; return v != null && v !== '' && !/^(tổng|total)/i.test(String(v.richText ? v.richText.map((t) => t.text).join('') : v)); }; while (has(end + 1)) end++; }
      /* byHeader: số dòng tiêu đề của mẫu; cột nào có tiêu đề trùng tên cột dữ liệu thì tự lấy cột đó (columns ghi rõ thì ưu tiên) */
      const hcols = {}; if (+blk.byHeader) { const nz = (t) => String(t == null ? '' : (t.richText ? t.richText.map((x) => x.text).join('') : t)).replace(/\s+/g, ' ').trim().toLowerCase(); const keys = {}; (kindData[blk.source] || []).slice(0, 50).forEach((o) => Object.keys(o).forEach((k) => { keys[nz(k)] = k; }));
        ws.getRow(+blk.byHeader).eachCell({ includeEmpty: false }, (c) => { const k = keys[nz(c.value)]; if (k) hcols[colL(c.col)] = { column: k }; }); }
      const cols = Object.assign(hcols, blk.columns || {});
      const maxCol = Math.max(ws.columnCount, ...Object.keys(cols).map(colNum));
      const grab = (r) => { const row = ws.getRow(r); const o = { h: row.height, c: {} }; for (let c = 1; c <= maxCol; c++) { const cell = row.getCell(c); o.c[c] = { style: cloneStyle(cell.style), f: formulaOf(cell) }; } return o; };
      const sr = blk.sampleRows || {}; const samples = {};
      if (blk.source === 'summary') {
        const svcL = Object.keys(cols).find((L) => cols[L] && cols[L].key === 'service');
        const lab = (k) => (blk.services || {})[k] || (k === 'flight' ? 'Vé máy bay' : k === 'hotel' ? 'Khách sạn' : 'Hoá đơn');
        const find = (k) => { if (!svcL) return 0; for (let r = start; r <= end; r++) { const v = ws.getRow(r).getCell(colNum(svcL)).value; if (v != null && String(v).trim().toLowerCase() === lab(k).toLowerCase()) return r; } return 0; };
        ['flight', 'hotel', 'invoice'].forEach((k, i) => { let r = +sr[k]; if (!(r >= start && r <= end)) r = find(k) || start + Math.min(i, end - start); samples[k] = { s: grab(r), r }; });
      }
      else samples.one = { s: grab(+sr.one || start), r: +sr.one || start };
      const tOrder = []; if (blk.source === 'summary') { const gL = Object.keys(cols).find((k) => (cols[k] || {}).key === 'group'); if (gL) { let prev = null; for (let r = start; r <= end; r++) { const c = ws.getRow(r).getCell(colNum(gL)); const f = formulaOf(c); let v = f ? prev : c.value; if (v && typeof v === 'object' && v.richText) v = v.richText.map((x) => x.text).join(''); if (v != null && v !== '') { v = String(v); prev = v; if (!tOrder.some((t) => t.trim() === v.trim())) tOrder.push(v); } } } }
      const tRowsSrc = []; if (blk.source === 'summary' && blk.keepTemplateRows) { const gL = Object.keys(cols).find((L) => (cols[L] || {}).key === 'group'); const sL = Object.keys(cols).find((L) => (cols[L] || {}).key === 'scope'); const vL = Object.keys(cols).find((L) => (cols[L] || {}).key === 'service'); const tx = (c) => { let v = c.value; if (v && typeof v === 'object' && v.richText) v = v.richText.map((y) => y.text).join(''); if (v && typeof v === 'object' && v.formula) v = v.result; return v == null ? '' : String(v).trim(); }; for (let r = start; r <= end; r++) { const row = ws.getRow(r); tRowsSrc.push({ g: gL ? tx(row.getCell(colNum(gL))) : '', s: sL ? tx(row.getCell(colNum(sL))) : '', v: vL ? tx(row.getCell(colNum(vL))) : '' }); } }
      const look = {}; Object.entries(cols).forEach(([L, sp]) => { if (sp && sp.fromTemplate && sp.fromTemplate.key) { const m = {}; let prevK = null; for (let r = start; r <= end; r++) { const kc = ws.getRow(r).getCell(colNum(sp.fromTemplate.key)); let k = formulaOf(kc) ? prevK : kc.value; if (k != null && k !== '') prevK = k; const v = ws.getRow(r).getCell(colNum(L)).value; if (k != null && v != null && v !== '' && m[String(k).trim()] == null) m[String(k).trim()] = v; } look[L] = m; } });
      const sortG = (arr) => { if (blk.includeTemplateGroups) tOrder.forEach((g) => { if (!arr.some((x) => x.trim() === g.trim())) arr.push(g); });
        if (blk.groupOrder === 'template') { const ix = (g) => { const i = tOrder.findIndex((t) => t.trim() === g.trim()); return i < 0 ? 1e6 : i; }; return arr.sort((a, b) => ix(a) - ix(b) || (ix(a) === 1e6 ? a.localeCompare(b, 'vi') : 0)); }
        return arr.sort((a, b) => a.localeCompare(b, 'vi')); };
      const foot = []; for (let r = end + 1; r <= ws.rowCount; r++) { const row = ws.getRow(r); const cells = {}; row.eachCell({ includeEmpty: true }, (c) => { const slave = c.isMerged && c.master && c.master.address !== c.address; cells[c.col] = { v: slave ? null : c.value, f: slave ? null : formulaOf(c), style: cloneStyle(c.style) }; }); foot.push({ h: row.height, cells }); }
      const footMerges = []; (ws.model.merges || []).slice().forEach((m) => { const [a, b] = m.split(':'); const ra = +a.replace(/\D/g, ''); const rb = +(b || a).replace(/\D/g, ''); if (rb >= start) { try { ws.unMergeCells(m); } catch (e) { /* bỏ qua */ } if (ra > end) footMerges.push({ ca: a.replace(/\d/g, ''), cb: (b || a).replace(/\d/g, ''), ra: ra - end - 1, rb: rb - end - 1 }); } });
      const oldCount = ws.rowCount; if (oldCount >= start) ws.spliceRows(start, oldCount - start + 1);
      for (let r = start; r <= Math.max(ws.rowCount, oldCount + 2); r++) { const row = ws.getRow(r); for (let c = 1; c <= maxCol; c++) { const cell = row.getCell(c); if (cell.value != null) cell.value = null; } }
      // các dòng sẽ ghi
      let items = [];
      if (blk.source === 'summary') {
        const gb = blk.groupBy || {}; const sc = blk.scopes; const order = blk.order || 'group'; const svc = (blk.serviceOrder || ['flight', 'hotel']).filter((k) => gb[k]);
        const groupsOf = (k) => { const g = []; getRows({ source: k, where: blk.where }, kindData, ctx && ctx.filterG).forEach((o) => { const x = gval(o, gb[k]); if (!g.includes(x)) g.push(x); }); return sortG(g); };
        const scopes = sc ? (sc.values || ['Nội địa', 'Quốc tế']) : [null];
        if (blk.keepTemplateRows) {
          /* giữ nguyên thứ tự và danh sách dòng của mẫu; tổ hợp mới có dữ liệu thì thêm cuối khối dịch vụ đó */
          const gL = Object.keys(cols).find((L) => (cols[L] || {}).key === 'group'); const sL = Object.keys(cols).find((L) => (cols[L] || {}).key === 'scope'); const vL = Object.keys(cols).find((L) => (cols[L] || {}).key === 'service');
          const lab = (k) => String((blk.services || {})[k] || (k === 'flight' ? 'Vé máy bay' : 'Khách sạn')).toLowerCase();
          const txt = (c) => { let v = c.value; if (v && typeof v === 'object' && v.richText) v = v.richText.map((y) => y.text).join(''); return v == null ? '' : String(v).trim(); };
          const tr = []; tRowsSrc.forEach((t) => { const k = svc.find((kk) => lab(kk) === String(t.v || '').toLowerCase()); if (k && t.g) tr.push({ g: t.g, k, scope: sL ? (t.s || scopes[0]) : null }); });
          const has = (x) => tr.some((y) => y.k === x.k && y.g.trim() === x.g.trim() && (y.scope || '') === (x.scope || ''));
          svc.forEach((k) => { const blockT = tr.filter((y) => y.k === k); const extra = []; const scCol = sc ? ((sc.column && typeof sc.column === 'object' ? sc.column[k] : sc.column) || 'Nội địa/Quốc tế') : null; getRows({ source: k, where: blk.where }, kindData, ctx && ctx.filterG).forEach((o) => { const g = gval(o, gb[k]); const scope = scCol ? (String(o[scCol] || '').trim() || scopes[0]) : null; const it = { g, k, scope }; if (!has(it) && !extra.some((e) => e.g === g && e.scope === scope)) extra.push(it); }); items.push(...blockT, ...extra); });
          void txt; void gL; void vL;
        } else if (order === 'service') svc.forEach((k) => groupsOf(k).forEach((g) => scopes.forEach((scope) => items.push({ g, k, scope }))));
        else { const all = []; svc.forEach((k) => groupsOf(k).forEach((g) => { if (!all.includes(g)) all.push(g); })); sortG(all); all.forEach((g) => svc.forEach((k) => scopes.forEach((scope) => items.push({ g, k, scope })))); }
      } else if (blk.source === 'groups') items = ((groupSheets[blk.prototype] || [])).map((x) => ({ g: x.g, sheet: x.name, gs: x }));
      else items = getRows(blk, kindData, ctx && ctx.filterG).map((o) => ({ o }));
      const newEnd = start + Math.max(items.length, 1) - 1; const sums = {};
      const sumRows = (x, col) => getRows({ source: x.k, where: blk.where }, kindData, ctx && ctx.filterG).filter((o) => gval(o, (blk.groupBy || {})[x.k]) === x.g && (!x.scope || !blk.scopes || String(o[(blk.scopes.column || {})[x.k] || blk.scopes.column || 'Nội địa/Quốc tế'] || '').trim() === x.scope)).reduce((a, o) => a + toNum(o[col]), 0);
      items.forEach((x, i) => {
        const r = start + i; const row = ws.getRow(r); const sm = blk.source === 'summary' ? samples[x.k] : samples.one; const smp = sm.s;
        if (smp.h) row.height = smp.h;
        for (let c = 1; c <= maxCol; c++) {
          const L = colL(c); const sp = cols[L]; const cell = row.getCell(c); cell.style = cloneStyle(smp.c[c] && smp.c[c].style);
          let v = null;
          if (sp && sp.seq) v = i + 1;
          else if (sp && sp.key === 'group') v = x.g;
          else if (sp && sp.key === 'sheet') v = x.sheet;
          else if (sp && sp.key === 'scope') v = x.scope;
          else if (sp && sp.key === 'service') v = (blk.services || {})[x.k] || (x.k === 'flight' ? 'Vé máy bay' : x.k === 'hotel' ? 'Khách sạn' : 'Hoá đơn');
          else if (sp && sp.sumOf && x.k) { const col = sp.sumOf[x.k]; v = col ? sumRows(x, col) : 0; }
          else if (sp && sp.column) { let raw = x.o ? x.o[sp.column] : null; if (sp.blankIf && raw != null && new RegExp(sp.blankIf, 'i').test(String(raw))) raw = null; if ((raw == null || raw === '' || (sp.type === 'number' && sp.default != null && !toNum(raw))) && sp.default != null) v = sp.default; else if (raw == null || raw === '') v = null; else if (sp.type === 'number') v = toNum(raw); else if (sp.type === 'date' || /^Ngày/i.test(sp.column)) v = C ? C.dstr(C.parseDate(raw)) || String(raw) : String(raw); else if (sp.type === 'text') v = String(raw); else v = typeof raw === 'number' ? raw : String(raw); }
          else if (sp && sp.value != null) v = fill(sp.value, Object.assign({}, info, { group: x.g || (ctx && ctx.filterG && ctx.filterG.g) || '' }));
          else if (sp && sp.blank) v = null;
          else if (sp && sp.fromTemplate) { const keyV = x.g != null && blk.source !== 'flight' && blk.source !== 'hotel' ? x.g : (x.o ? x.o[sp.fromTemplate.rawKey || ''] : null); v = keyV != null ? ((look[L] || {})[String(keyV).trim()] ?? null) : null; }
          else if ((!sp || sp.copy) && smp.c[c] && smp.c[c].f) {
            let f = smp.c[c].f;
            if (x.gs) { const pq = blk.prototype; f = f.split("'" + pq.replace(/'/g, "''") + "'!").join(quoteName(x.sheet) + '!'); if (/^[A-Za-z0-9_.]+$/.test(pq)) f = f.replace(new RegExp('(^|[^A-Za-z0-9_.\'])' + pq.replace(/[.]/g, '\\.') + '!', 'g'), '$1' + quoteName(x.sheet) + '!'); }
            v = { formula: mapRefs(f, (sn, n, abs, isEnd) => { if (x.gs && sn === x.sheet) return x.gs.maps.reduce((y, m) => (y == null ? null : m(y, isEnd)), n); return (!sn && !abs && n === sm.r) ? r : n; }) };
          }
          cell.value = (v != null && v !== '') ? v : null;
          if (typeof v === 'number' && sp && (sp.type === 'number' || sp.sum || sp.sumOf)) sums[L] = (sums[L] || 0) + v;
        }
        // công thức có phép chia: số chia trống hoặc 0 thì để trống ô (tránh #DIV/0!)
        for (let c = 1; c <= maxCol; c++) { const cell = row.getCell(c); const v = cell.value; if (!v || typeof v !== 'object' || !v.formula) continue;
          const divs = []; String(v.formula).replace(/\/\s*\$?([A-Z]{1,3})\$?(\d+)/g, (m, L2, n2) => { divs.push([L2, +n2]); return m; });
          if (divs.some(([L2, n2]) => n2 === r && !toNum(row.getCell(colNum(L2)).value))) cell.value = null; }
      });
      const rws = items.map((x) => ({ o: x.o }));
      if (blk.mergeBy && blk.mergeBy.mode === 'room' && items.length && items[0].o) {
        const amt = blk.mergeBy.amountColumn; const empty = (o) => o[amt] == null || o[amt] === '';
        let i = 0; while (i < rws.length) { let j = i; while (j + 1 < rws.length && empty(rws[j + 1].o)) j++;
          if (j > i) { (blk.mergeBy.columns || []).forEach((L) => { for (let k = i + 1; k <= j; k++) ws.getRow(start + k).getCell(colNum(L)).value = null; try { ws.mergeCells(L + (start + i) + ':' + L + (start + j)); } catch (e) { /* bỏ qua */ } });
            (blk.mergeBy.clear || []).forEach((L) => { for (let k = i + 1; k <= j; k++) ws.getRow(start + k).getCell(colNum(L)).value = null; });
            (blk.mergeBy.fillDown || []).forEach((L) => { const v0 = ws.getRow(start + i).getCell(colNum(L)).value; for (let k = i + 1; k <= j; k++) { const c2 = ws.getRow(start + k).getCell(colNum(L)); if (c2.value == null || c2.value === '') c2.value = v0; } }); }
          i = j + 1; }
      } else if (blk.mergeBy && blk.mergeBy.key && items.length && items[0].o) {
        let i = 0; while (i < items.length) { const key = String(items[i].o[blk.mergeBy.key] || ''); let j = i; while (key && j + 1 < items.length && String(items[j + 1].o[blk.mergeBy.key] || '') === key) j++;
          if (j > i && blk.mergeBy.clearFormulas) for (let k = i + 1; k <= j; k++) { const row = ws.getRow(start + k); for (let c = 1; c <= maxCol; c++) { const cell = row.getCell(c); const v = cell.value; if (v && typeof v === 'object' && v.formula) cell.value = null; } }
          if (j > i) (blk.mergeBy.columns || []).forEach((L) => { const sp = cols[L]; if (sp && sp.column && (sp.type === 'number' || sp.sum)) { let tot = 0; for (let k = i; k <= j; k++) tot += toNum(items[k].o[sp.column]); ws.getRow(start + i).getCell(colNum(L)).value = tot; } for (let k = i + 1; k <= j; k++) ws.getRow(start + k).getCell(colNum(L)).value = null; if (!blk.mergeBy.noMerge) try { ws.mergeCells(L + (start + i) + ':' + L + (start + j)); } catch (e) { /* bỏ qua */ } });
          i = j + 1; }
      }
      const delta = newEnd - end; const rowMap = (n, isEnd) => (n > end ? n + delta : n === end && isEnd ? newEnd : (n > newEnd && n > start) ? newEnd : n);
      foot.forEach((fr, k) => { const r = newEnd + 1 + k; const row = ws.getRow(r); if (fr.h) row.height = fr.h; Object.entries(fr.cells).forEach(([c, x]) => { const cell = row.getCell(+c); cell.style = x.style; let v = x.v; if (v && typeof v === 'object' && (v.formula || v.sharedFormula)) v = x.f ? { formula: x.f } : null; cell.value = v; }); });
      footMerges.forEach((m) => { try { ws.mergeCells(m.ca + (newEnd + 1 + m.ra) + ':' + m.cb + (newEnd + 1 + m.rb)); } catch (e) { /* bỏ qua */ } });
      remap(ws.name, rowMap, { s: start, e: newEnd });
      /* dropIfEmpty {above, below}: khối không có dòng nào thì xoá luôn cả khối (tiêu đề phía trên, dòng tổng và dòng trống phía dưới);
         công thức trỏ vào khối đó thành 0, như mẫu Toshiba làm với phòng ban không có khách sạn hoặc không có vé */
      if (blk.dropIfEmpty && !items.filter((x) => x.o).length) {
        const de = blk.dropIfEmpty === true ? {} : blk.dropIfEmpty; const a = Math.max(1, start - (+de.above || 0)); const b = newEnd + (+de.below || 0); const cnt = b - a + 1;
        const mg = ((ws.model && ws.model.merges) || []).slice(); mg.forEach((m) => { try { ws.unMergeCells(m); } catch (e) { /* bỏ qua */ } });
        ws.spliceRows(a, cnt);
        mg.forEach((m) => { const mm = /^([A-Z]+)(\d+):([A-Z]+)(\d+)$/.exec(m); if (!mm) return; let r1 = +mm[2]; let r2 = +mm[4]; if (r2 < a) { /* giữ */ } else if (r1 > b) { r1 -= cnt; r2 -= cnt; } else return; try { ws.mergeCells(mm[1] + r1 + ':' + mm[3] + r2); } catch (e) { /* bỏ qua */ } });
        const dropMap = (n) => (n < a ? n : n > b ? n - cnt : null);
        remap(ws.name, dropMap, null);
        const both = (n, isEnd) => dropMap(rowMap(n, isEnd));
        return { start, end, newEnd, rowMap: both, rows: 0, sums, dropped: true };
      }
      return { start, end, newEnd, rowMap, rows: items.length, sums };
    };
    const blocksOf = (sh) => (sh.blocks && sh.blocks.length ? sh.blocks : [sh]).slice().sort((a, b) => (+b.dataStartRow || 0) - (+a.dataStartRow || 0));
    const rank = (sh) => (sh.perGroup ? 1 : 0) + (blocksOf(sh).some((b) => b.source === 'summary') ? 2 : 0) + (blocksOf(sh).some((b) => b.source === 'groups') ? 4 : 0);
    const plan = (spec.sheets || []).slice().sort((a, b) => rank(a) - rank(b));
    const used = new Set(wb.worksheets.map((w) => w.name.toLowerCase()));
    for (const sh of plan) {
      const proto = wb.getWorksheet(sh.sheet); if (!proto) { errors.push('Mẫu không có sheet "' + sh.sheet + '"'); continue; }
      if (sh.perGroup) {
        const col = sh.perGroup; const groups = [];
        Object.keys(col).forEach((k) => (data[k] || []).forEach((o) => { const g = gval(o, col[k]); if (!groups.includes(g)) groups.push(g); }));
        if (Array.isArray(sh.order) && sh.order.length) { const ix = (g) => { const i = sh.order.findIndex((t) => String(t).trim().toLowerCase() === g.trim().toLowerCase()); return i < 0 ? 1e6 : i; }; groups.sort((a, b) => ix(a) - ix(b) || a.localeCompare(b, 'vi')); } else groups.sort((a, b) => a.localeCompare(b, 'vi'));
        const base = proto.orderNo; const made = []; used.delete(proto.name.toLowerCase());
        groups.forEach((g, gi) => {
          const name = safeSheet(fill(sh.sheetName || '{group}', { group: g }), used);
          const ws2 = wb.addWorksheet('tmp' + gi + '_' + (Date.now() % 100000)); const model = JSON.parse(JSON.stringify(proto.model)); model.name = ws2.name; model.id = ws2.id; ws2.model = model; (proto.model.merges || []).forEach((m) => { try { ws2.mergeCells(m); } catch (e) { /* bỏ qua */ } }); /* model không chép ô gộp, gộp lại theo mẫu */ ws2.orderNo = base + (gi + 1) / (groups.length + 1);
          const maps = []; let rowsN = 0; const sums = {};
          blocksOf(sh).forEach((blk) => { const r = fillBlock(ws2, blk, data, { filterG: { g, col } }); if (r) { maps.push(r.rowMap); rowsN += r.rows; Object.entries(r.sums || {}).forEach(([k, v]) => { sums[k] = (sums[k] || 0) + v; }); } });
          Object.entries(sh.cells || {}).forEach(([a, t]) => { ws2.getCell(a).value = fill(t, Object.assign({}, info, { group: g })); });
          made.push({ g, name, maps, ws: ws2 }); stats.push({ sheet: name, rows: rowsN, group: g, sums });
        });
        wb.removeWorksheet(proto.id); made.forEach((m) => { m.ws.name = m.name; delete m.ws; }); groupSheets[sh.sheet] = made;
        continue;
      }
      let rowsN = 0; const sums = {}; let last = null;
      blocksOf(sh).forEach((blk) => { const r = fillBlock(proto, blk, data, null); if (r) { rowsN += r.rows; Object.entries(r.sums).forEach(([k, v]) => { sums[k] = (sums[k] || 0) + v; }); last = r; } });
      Object.entries(sh.cells || {}).forEach(([a, t]) => { proto.getCell(a).value = fill(t, info); });
      stats.push({ sheet: proto.name, rows: rowsN, dataStartRow: last && last.start, dataEndRow: last && last.newEnd, origEnd: last && last.end, sums });
    }
    const gone = [];
    (spec.removeSheets || []).forEach((n) => { const w = wb.getWorksheet(n); if (w) { gone.push(w.name); wb.removeWorksheet(w.id); } });
    const goneRe = gone.length ? new RegExp('(^|[^A-Za-z0-9_.])(' + gone.map((n) => "'" + n.replace(/'/g, "''").replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + "'" + (/^[A-Za-z0-9_.]+$/.test(n) ? '|' + n.replace(/[.]/g, '\\.') : '')).join('|') + ')!', 'i') : null;
    // xoá kết quả cũ để Excel tính lại; chữ đỏ về chữ đen
    wb.worksheets.forEach((ws) => ws.eachRow({ includeEmpty: true }, (row) => row.eachCell({ includeEmpty: true }, (cell) => {
      const v = cell.value; if (v && typeof v === 'object' && v.formula) cell.value = (/#REF!/.test(v.formula) || (goneRe && goneRe.test(v.formula))) ? null : { formula: v.formula };
      const f = cell.font; if (f && f.color && isRed(f.color.argb)) cell.font = Object.assign({}, f, { color: { argb: 'FF000000' } });
    })));
    try { wb.calcProperties = Object.assign({}, wb.calcProperties || {}, { fullCalcOnLoad: true }); } catch (e) { /* bỏ qua */ }
    const out = await wb.xlsx.writeBuffer();
    return { buf: out, stats, errors };
  };
  if (typeof module !== 'undefined') module.exports = T; else root.Tmpl = T;
})(typeof self !== 'undefined' ? self : this);
