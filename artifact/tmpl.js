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
  const gval = (o, col) => { const v = o && col ? o[col] : null; return String(v == null || v === '' ? (col === 'Phân bổ' ? '(Chưa phân bổ)' : '(Chưa có phòng ban)') : v).trim(); };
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
    const dropped = []; /* merged: dòng chỉ gộp vào dòng khác (tiền vẫn còn trong bảng kê), không phải bị loại */ const track = (k, before, after, why, merged) => { const keep = new Set(after); before.forEach((o) => { if (!keep.has(o)) dropped.push({ kind: k, o, why: typeof why === 'function' ? why(o) : why, merged: !!merged }); }); };
    const od = spec.order || {};
    /* mergePersonal {hotel:{}, flight:{}}: dòng khách tự trả (Người thanh toán = Cá nhân, doanh nghiệp 0 đ) cộng "Cá nhân thanh toán" vào dòng doanh nghiệp cùng mã
       (cột Split payment / cá nhân trả của mẫu), rồi bỏ dòng tự trả khỏi bảng kê */
    ['flight', 'hotel'].forEach((k) => { const mp = (spec.mergePersonal || {})[k]; if (!mp) return; const kc = mp.key || (k === 'hotel' ? 'Mã giao dịch' : 'Mã giao dịch (Chiều đi)'); const pc = mp.payerColumn || 'Người thanh toán'; const vc = mp.column || 'Cá nhân thanh toán';
      const list = (out[k] || []).map((o) => Object.assign({}, o, { __src: o.__src || o })); const isP = (o) => /cá nhân|traveller/i.test(String(o[pc] || '')); const gone = new Set();
      list.forEach((o) => { if (!isP(o)) return; const key = String(o[kc] || '').trim(); const t = key && list.find((x) => x !== o && !isP(x) && !gone.has(x) && String(x[kc] || '').trim() === key && toNum(x[vc]) !== undefined && x[vc] !== null);
        const t2 = t || (key && list.find((x) => x !== o && !isP(x) && String(x[kc] || '').trim() === key)); if (t2) t2[vc] = (toNum(t2[vc]) || 0) + (toNum(o[vc]) || 0); gone.add(o); });
      if (gone.size) track(k, list, list.filter((o) => !gone.has(o)), 'Phần khách tự trả: ghi vào cột cá nhân trả của dòng booking', true); out[k] = list.filter((o) => !gone.has(o)); });
    /* joinGuests {hotel: {key, column, sep}}: booking nhiều khách ghi một dòng, tên khách nối bằng sep (" & "); dòng khách không có tiền cùng mã bỏ đi (như Ý Tưởng Việt) */
    ['flight', 'hotel'].forEach((k) => { const jg = (spec.joinGuests || {})[k]; if (!jg) return; const kc = jg.key || 'Mã giao dịch'; const gc = jg.column || 'Họ và tên Khách'; const sep = jg.sep || ' & ';
      const amtC = jg.amountColumn || (k === 'hotel' ? 'Thành tiền (đã VAT)' : 'Thành tiền'); const list = (out[k] || []).map((o) => Object.assign({}, o, { __src: o.__src || o })); const keep = []; let last = null;
      list.forEach((o) => { const empty = o[amtC] == null || o[amtC] === ''; if (empty && last && String(last[kc] || '').trim() && String(last[kc]).trim() === String(o[kc] || '').trim()) { const nm = String(o[gc] || '').trim(); if (nm && !String(last[gc] || '').split(sep).includes(nm)) last[gc] = String(last[gc] || '') + sep + nm; return; } keep.push(o); if (!empty) last = o; });
      track(k, list, keep, 'Khách cùng booking ghi chung một dòng', true); out[k] = keep; });
    /* netAdjust {hotel: {key, noteColumn, dateColumn, match}}: dòng điều chỉnh (Ghi chú khớp match: thay đổi đêm, đổi phòng, surcharge…) cộng vào dòng gốc
       gần nhất trước nó cùng mã (dòng không ghi chú, có tiền), rồi bỏ dòng điều chỉnh và dòng khách đi kèm: bảng kê chỉ còn số ròng của booking (như Masterise). */
    ['flight', 'hotel'].forEach((k) => { const na = (spec.netAdjust || {})[k]; if (!na) return; const list = (out[k] || []).map((o) => Object.assign({}, o, { __src: o.__src || o })); if (!list.length) return;
      const kc = na.key || (k === 'hotel' ? 'Mã giao dịch' : 'Mã giao dịch (Chiều đi)'); const nc = na.noteColumn || 'Ghi chú'; const dc = na.dateColumn || 'Ngày giao dịch';
      const re = new RegExp(na.match || 'thay đổi|đổi phòng|đổi loại|surcharge|gia hạn|phụ thu|hoàn|refund|hủy|huỷ', 'i');
      const money = na.sum || ['Thành tiền chưa VAT', 'VAT', 'Thành tiền', 'Thành tiền (đã VAT)', 'Phí dịch vụ chưa VAT', 'VAT phí dịch vụ', 'Tổng phí dịch vụ', 'Chiết khấu trước VAT', 'VAT chiết khấu', 'Tổng tiền chiết khấu', 'Tổng thành tiền', 'Cá nhân thanh toán'];
      const dkey = (v) => (C ? C.dkey(C.parseDate(v)) : 0); const has = (o) => o[money.find((c) => o[c] != null && o[c] !== '')] != null && money.some((c) => o[c] != null && o[c] !== '');
      const gone = new Set(); const merged = new Set();
      list.forEach((o, i) => { if (!re.test(String(o[nc] || '')) || !has(o)) return; const key = String(o[kc] || '').trim(); if (!key) return;
        const cand = list.filter((x) => x !== o && !gone.has(x) && String(x[kc] || '').trim() === key && !re.test(String(x[nc] || '')) && has(x) && dkey(x[dc]) <= dkey(o[dc]));
        if (!cand.length) return; const t = cand.sort((a, b) => dkey(b[dc]) - dkey(a[dc]))[0];
        money.forEach((c) => { if (o[c] != null && o[c] !== '') t[c] = Math.round(((+toNum(t[c]) || 0) + (+toNum(o[c]) || 0)) * 100) / 100; });
        /* thay đổi đêm lưu trú: số đêm của dòng gốc cộng/trừ số đêm của dòng điều chỉnh theo dấu tiền */
        const nn = na.nights === false ? null : (na.nights || { column: 'Số lượng đêm', match: 'đêm' }); if (nn && new RegExp(nn.match, 'i').test(String(o[nc] || '')) && toNum(o[nn.column])) { const amt = toNum(o[money.find((c) => toNum(o[c]))]); t[nn.column] = (toNum(t[nn.column]) || 0) + (amt < 0 ? -1 : 1) * toNum(o[nn.column]); }
        gone.add(o); merged.add(t); for (let j = i + 1; j < list.length && !has(list[j]) && String(list[j][kc] || '').trim() === key && String(list[j][nc] || '') === String(o[nc] || ''); j++) gone.add(list[j]); });
      if (gone.size) track(k, list, list.filter((o) => !gone.has(o)), 'Dòng điều chỉnh đã cộng vào dòng booking gốc', true); out[k] = list.filter((o) => !gone.has(o));
      /* booking huỷ bù trừ hết (gộp xong bằng 0, không phát sinh phí huỷ): bỏ hẳn dòng và các khách đi kèm; còn phí huỷ (số ròng khác 0) thì giữ. na.keepZero: true để giữ */
      if (!na.keepZero && !spec.keepZero && merged.size) { const tot = (o) => { const c = ['Tổng thành tiền', 'Thành tiền (đã VAT)', 'Thành tiền'].find((x) => o[x] != null && o[x] !== ''); return c ? toNum(o[c]) : null; };
        const cur = out[k]; const z = new Set(); cur.forEach((o, i) => { if (!merged.has(o)) return; const v = tot(o); if (v == null || Math.abs(v) >= 1) return; z.add(o); const key = String(o[kc] || '').trim(); for (let j = i + 1; j < cur.length && !has(cur[j]) && String(cur[j][kc] || '').trim() === key; j++) z.add(cur[j]); });
        if (z.size) { track(k, cur, cur.filter((o) => !z.has(o)), 'Booking huỷ bù trừ bằng 0 (không phát sinh phí huỷ)'); out[k] = cur.filter((o) => !z.has(o)); } } });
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
      const nx = [].concat(...keep.map((rm) => rm.rows)); track(k, list, nx, (o) => (toNum(o[d.amountColumn]) ? 'Cặp đặt và huỷ có tổng bằng 0' : 'Cá nhân trả, doanh nghiệp 0đ')); out[k] = nx; });
    /* dropNetZero — hoàn/huỷ miễn phí: vé gốc và vé hoàn (hoặc booking và huỷ) cấn trừ bằng 0 thì bỏ cả hai.
       Ghép theo số vé (ticketColumn, bỏ số vé temp_) nếu có, không thì theo mã (keyColumn): mỗi dòng âm ghép với một dòng dương cùng khoá có cùng số tiền.
       Ngoài ra cả khoá có tổng bằng 0 và có dòng âm thì bỏ hết. Có phí huỷ (tiền hoàn nhỏ hơn tiền vé) thì tổng khác 0: giữ cả hai. */
    const dn = spec.dropNetZero || {};
    ['flight', 'hotel'].forEach((k) => { const d = dn[k]; if (!d || !d.amountColumn || !(d.keyColumn || d.ticketColumn)) return;
      const keyOf = (o) => { const t = d.ticketColumn ? String(o[d.ticketColumn] == null ? '' : o[d.ticketColumn]).trim() : ''; if (t && !/^temp_/i.test(t)) return 'T:' + t; const c = d.keyColumn ? String(o[d.keyColumn] == null ? '' : o[d.keyColumn]).trim() : ''; return c ? 'K:' + c : ''; };
      const g = {}; const b0 = out[k] || []; b0.forEach((o) => { const key = keyOf(o); if (key) (g[key] = g[key] || []).push(o); });
      const drop = new Set();
      Object.values(g).forEach((rows) => { const amt = (o) => toNum(o[d.amountColumn]); const neg = rows.filter((o) => amt(o) < 0);
        if (!neg.length) return; if (Math.abs(rows.reduce((a, o) => a + amt(o), 0)) < 1) { rows.forEach((o) => drop.add(o)); return; }
        neg.forEach((n) => { const p = rows.find((o) => !drop.has(o) && amt(o) > 0 && Math.abs(amt(o) + amt(n)) < 1); if (p) { drop.add(p); drop.add(n); } }); });
      out[k] = b0.filter((o) => !drop.has(o)); track(k, b0, out[k], k === 'flight' ? 'Hoàn/huỷ miễn phí: vé gốc và vé hoàn cấn trừ bằng 0' : 'Huỷ miễn phí: booking và dòng huỷ cấn trừ bằng 0'); });
    /* dropZero — thay đổi không có phí đổi: bỏ dòng tiền vé/tiền phòng bằng 0 (đổi ngày bay 0đ dù có phí dịch vụ, phần cá nhân trả 0đ…), trừ dòng khách phụ của booking ngay trên có tiền. Đổi vé có phí đổi (tiền vé khác 0) thì giữ. */
    const dz = spec.dropZero || {};
    ['flight', 'hotel'].forEach((k) => { const d = dz[k]; if (!d || !d.amountColumn) return; let lastKey = null; let lastHad = false; let lastO = null;
      /* khách phụ không có mã: cùng Trip ID và cùng tên khách sạn/dịch vụ với dòng có tiền ngay trên */
      const same = (o) => lastO && ['Trip ID', 'Tên khách sạn', 'Tên dịch vụ (Hành trình)'].some((c) => o[c] != null && o[c] !== '') && ['Trip ID', 'Tên khách sạn', 'Tên dịch vụ (Hành trình)'].every((c) => String(o[c] == null ? '' : o[c]).trim() === String(lastO[c] == null ? '' : lastO[c]).trim());
      const b0 = out[k] || []; out[k] = b0.filter((o) => { const key = d.keyColumn ? String(o[d.keyColumn] || '').trim() : ''; const v = toNum(o[d.amountColumn]);
        if (v) { lastKey = key; lastHad = true; lastO = o; return true; }
        const blank = o[d.amountColumn] == null || o[d.amountColumn] === '';
        const secondary = lastHad && blank && ((d.keyColumn && key && key === lastKey) || (!key && same(o)));
        if (secondary) return true; lastKey = key; lastHad = false; lastO = null; return false; }); track(k, b0, out[k], (o) => (k === 'flight' ? 'Đổi vé không có phí đổi (tiền vé 0đ' + (toNum(o['Tổng phí dịch vụ']) ? ', chỉ có phí dịch vụ' : '') + ')' : 'Dòng 0đ')); });
    if (spec.squash) ['flight', 'hotel'].forEach((k) => { out[k] = (out[k] || []).map((o) => { const c = {}; Object.keys(o).forEach((x) => { const v = o[x]; c[x] = typeof v === 'string' ? v.replace(/\s+/g, ' ').trim() : v; }); Object.defineProperty(c, '__src', { value: o.__src || o, enumerable: false }); return c; }); });
    /* legalFromCostCenter: khách ghi cost center dạng "<mã pháp nhân> - <phòng ban>" (NAB): dòng thiếu Pháp nhân / Phòng ban thì lấy từ cost center;
       Pháp nhân người đặt trống mà người đặt cũng là người đi thì lấy như Pháp nhân. Không có mã nhân viên thì vẫn để trống */
    if (spec.legalFromCostCenter) { const nz = (t) => String(t == null ? '' : t).normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/gi, 'd').toLowerCase().replace(/\s+/g, ' ').trim();
      ['flight', 'hotel'].forEach((k) => { out[k] = (out[k] || []).map((o) => { const m = /^\s*([A-Za-z0-9.]+)\s*-\s*(.+?)\s*$/.exec(String(o['Cost center'] || '')); if (!m) return o; const c = Object.assign({}, o); Object.defineProperty(c, '__src', { value: o.__src || o, enumerable: false });
        if (c['Pháp nhân'] == null || String(c['Pháp nhân']).trim() === '') c['Pháp nhân'] = m[1]; if (c['Phòng ban'] == null || String(c['Phòng ban']).trim() === '') c['Phòng ban'] = m[2];
        if ((c['Pháp nhân người đặt'] == null || String(c['Pháp nhân người đặt']).trim() === '') && nz(c['Người đặt dịch vụ']) && nz(c['Người đặt dịch vụ']) === nz(c['Họ và tên Khách'])) c['Pháp nhân người đặt'] = c['Pháp nhân'];
        return c; }); }); }
    Object.defineProperty(out, '__dropped', { value: dropped, enumerable: false });
    return out;
  };

  /* dò trước khi đổ file: dòng nào mẫu bỏ hoặc gộp (dropped, kèm lý do) và dòng nào không khớp điều kiện của sheet nào (out).
     Dòng rơi ở bước này không có trong file gửi khách, nên app phải cảnh báo và ghi vào thẻ đối chiếu */
  T.trace = (spec, data) => {
    const p = T.prepare(spec, { flight: data.flight || [], hotel: data.hotel || [] }); const out = []; const skip = new Set([].concat(spec.removeSheets || [], spec.internalSheets || ['CẢNH BÁO', 'CẢNH BÁO MÁY KIỂM']));
    ['flight', 'hotel'].forEach((k) => { const bl = []; (spec.sheets || []).forEach((sh) => { if (skip.has(sh.sheet)) return; (sh.blocks && sh.blocks.length ? sh.blocks : [sh]).forEach((b) => { if (b.source === k || b.source === 'both') bl.push(b); }); });
      const cols = [...new Set([].concat(...bl.map((b) => (b.where || []).map((c) => c.column))))];
      (p[k] || []).forEach((o) => { if (bl.some((b) => !b.where || !C || b.where.every((c) => C.cond(o, c)))) return;
        out.push({ kind: k, o, why: bl.length ? 'Không khớp sheet nào của mẫu: ' + cols.map((c) => c + ' ' + (o[c] == null || String(o[c]).trim() === '' ? 'đang trống' : 'là "' + o[c] + '"')).join(', ') : 'Mẫu không có sheet cho dịch vụ này' }); }); });
    return { dropped: p.__dropped || [], out };
  };

  /* Nguồn cho sheet cảnh báo (dùng như mọi nguồn khác: source:'warnMissing' | 'warnUnused' | 'warnNoInvoice' | 'warnNoDept').
     warnMissing: số HĐ trên dòng bảng kê mà file hoá đơn chưa có (thường xuất sang kỳ sau), mỗi số một dòng.
     warnUnused: hoá đơn trong file không có dòng nào (data.invUnused do matchInvoices trả). Chỉ tính khi đã tải file hoá đơn (data.invoices là mảng).
     warnNoInvoice: dòng raw trong kỳ không có số hoá đơn (đã loại hoặc còn trong bảng kê). warnNoDept: dòng thiếu phòng ban, gợi ý theo Cost center. */
  T.warnings = (spec, pre, data) => {
    const w = Object.assign({ invoiceColumn: 'Số hóa đơn', deptColumn: 'Phòng ban', exVat: 'Thành tiền chưa VAT', vat: 'VAT', total: { flight: 'Thành tiền', hotel: 'Thành tiền (đã VAT)' }, code: { flight: 'Mã giao dịch (Chiều đi)', hotel: 'Mã giao dịch' } }, spec.warn || {});
    const lab = { flight: 'Vé máy bay', hotel: 'Khách sạn' }; const ds = (v) => (C ? C.dstr(C.parseDate(v)) || String(v || '') : String(v || '')); const dk = (v) => (C ? C.dkey(C.parseDate(v)) : 0);
    const inv = (v) => (C && C.invNo ? C.invNo(v) : String(v == null ? '' : v).trim());
    const out = { warnMissing: [], warnUnused: [], warnNoInvoice: [], warnNoDept: [] };
    if (Array.isArray(data.invoices)) {
      const have = new Set(data.invoices.map((x) => inv(x['Số hóa đơn']))); const g = {};
      ['flight', 'hotel'].forEach((k) => (data[k] || []).forEach((o) => { const no = inv(o[w.invoiceColumn]); if (!no || have.has(no)) return; const tot = toNum(o[w.total[k]]); if (!tot && (o[w.total[k]] == null || o[w.total[k]] === '')) return;
        const x = g[no] || (g[no] = { 'Số hóa đơn': no, lo: 0, hi: 0, 'Ngày GD sớm nhất': '', 'Ngày GD muộn nhất': '', 'Số dòng': 0, 'Dịch vụ': [], 'Tiền trước VAT': 0, 'VAT': 0, 'Tổng': 0 });
        const d = dk(o['Ngày giao dịch']); if (d && (!x.lo || d < x.lo)) { x.lo = d; x['Ngày GD sớm nhất'] = ds(o['Ngày giao dịch']); } if (d && d > x.hi) { x.hi = d; x['Ngày GD muộn nhất'] = ds(o['Ngày giao dịch']); }
        x['Số dòng']++; if (!x['Dịch vụ'].includes(lab[k])) x['Dịch vụ'].push(lab[k]); x['Tiền trước VAT'] += toNum(o[w.exVat]); x.VAT += toNum(o[w.vat]); x['Tổng'] += tot; }));
      out.warnMissing = Object.values(g).sort((a, b) => a['Số hóa đơn'].localeCompare(b['Số hóa đơn'])).map((x) => Object.assign(x, { 'Dịch vụ': x['Dịch vụ'].join(', '), 'Tiền trước VAT': Math.round(x['Tiền trước VAT']), VAT: Math.round(x.VAT), 'Tổng': Math.round(x['Tổng']), 'Ghi chú': 'Hoá đơn dự kiến xuất kỳ sau: đối chiếu bù ở kỳ sau' }));
      out.warnUnused = (data.invUnused || []).map((x) => ({ 'Số hóa đơn': x.no, 'Ngày hóa đơn': ds(x.date), 'Tổng': x.total, 'Loại': ({ chiet_khau: 'Chiết khấu thương mại', bu_ky_truoc: 'Bù kỳ trước', truoc_ky: 'Trước kỳ', bi_loai: 'Dòng bị loại', khach_khac: 'Khách khác', khong_ro: 'Chưa rõ' })[x.kind] || x.kind || '', 'Ghi chú': x.why || '' }));
    }
    const kept = new Set([].concat(data.flight || [], data.hotel || []).map((o) => o.__src || o)); const whyOf = new Map(((data.__dropped) || []).map((x) => [x.o.__src || x.o, x.why]));
    ['flight', 'hotel'].forEach((k) => (pre[k] || []).forEach((o) => {
      const row = (extra) => Object.assign({ 'Dịch vụ': lab[k], 'Mã code': String(o[w.code[k]] || ''), 'Số vé': String(k === 'flight' ? (o['Số vé'] || '') : (o['Tên khách sạn'] || '')).replace(/^temp_.*/, ''), 'Họ tên khách': o['Họ và tên Khách'] || '', 'Ngày giao dịch': ds(o['Ngày giao dịch']), 'Thành tiền': toNum(o[w.total[k]]), 'Phí dịch vụ': toNum(o['Tổng phí dịch vụ']), 'Trạng thái': o['Trạng thái'] || '' }, extra);
      if (!inv(o[w.invoiceColumn]) && (o[w.total[k]] != null && o[w.total[k]] !== '' || !kept.has(o))) out.warnNoInvoice.push(row({ 'Xử lý': kept.has(o) ? 'Còn trong bảng kê' : 'Đã loại khỏi bảng kê', 'Lý do': kept.has(o) ? 'Chưa có số hoá đơn' : (whyOf.get(o) || 'Đã loại') }));
      if (kept.has(o) && !String(o[w.deptColumn] == null ? '' : o[w.deptColumn]).trim()) out.warnNoDept.push(row({ 'Cost center': o['Cost center'] || '', 'Gợi ý phòng ban': String(o['Cost center'] || '').trim() ? String(o['Cost center']).trim() + ' (theo Cost center, cần xác nhận)' : 'Hỏi khách' }));
    }));
    return out;
  };

  T.fill = async (ExcelJS, buf, spec, data, info) => {
    const wb = new ExcelJS.Workbook(); await wb.xlsx.load(buf);
    // công thức dùng chung (shared formula) đổi thành công thức thường, để chèn/xoá dòng không làm hỏng
    wb.eachSheet(ws => ws.eachRow({ includeEmpty: false }, row => row.eachCell({ includeEmpty: false }, cell => { const v = cell.value; if (v && typeof v === 'object' && (v.sharedFormula || v.shareType)) { let f = null; try { f = cell.formula; } catch (e) {} cell.value = f ? { formula: f, result: v.result } : (v.result ?? null); } })));
    const pre = data; data = T.prepare(spec, data); Object.assign(data, T.warnings(spec, pre, data));
    const errors = [];
    const rowOf = {}; // sheet → Map(dòng dữ liệu → số dòng Excel), để sheet sau trỏ thẳng vào đúng dòng (column.ref)
    const keepRed = new Set(); const stats = []; const groupSheets = {}; const lastCOf = new Map();
    // dời số dòng trong mọi công thức trỏ vào sheet vừa đổi
    const remap = (name, rowMap, skip) => wb.worksheets.forEach((ws) => ws.eachRow({ includeEmpty: false }, (row) => row.eachCell({ includeEmpty: false }, (cell) => {
      /* ô phụ của vùng gộp trả công thức của ô chính: bỏ qua, kẻo dời hai lần */
      if (cell.isMerged && cell.master && cell.master.address !== cell.address) return;
      const v = cell.value; if (!v || typeof v !== 'object' || !v.formula) return;
      const inSkip = skip && ws.name === name && row.number >= skip.s && row.number <= skip.e;
      const nf = mapRefs(v.formula, (sn, n, abs, isEnd) => { if ((sn || ws.name) !== name) return n; if (inSkip && !sn && n >= skip.s && n <= skip.e) return n; return rowMap(n, isEnd); });
      if (nf !== v.formula) cell.value = /\[\d+\]/.test(nf) ? null : { formula: nf };
    })));
    const getRows = (blk, kindData, filterG) => {
      const src = blk.source; let rows = (kindData[src] || []).slice();
      /* source 'both': khách sạn và vé chung một bảng (mẫu NAB). Mỗi dòng có __k (hotel|flight), __trip (Trip ID), __kr (0 khách sạn trước, 1 vé sau),
         __sk (khách sạn: mã booking giữ thứ tự khách cùng phòng; vé: tên khách bỏ dấu + ngày đi), __amt (tiền gồm VAT của dòng, trống ở khách thứ 2 cùng phòng) */
      if (src === 'both') { const nz = (t) => String(t == null ? '' : t).normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D').toLowerCase().replace(/\s+/g, ' ').trim(); const dk = (t) => { const m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(String(t || '').trim()); return m ? m[3] + m[2].padStart(2, '0') + m[1].padStart(2, '0') : String(t || ''); };
        rows = (kindData.hotel || []).map((o, i) => Object.assign({}, o, { __k: 'hotel', __trip: String(o['Trip ID'] == null ? '' : o['Trip ID']), __kr: 0, __sk: nz(o['Mã giao dịch']) + '|' + String(i).padStart(6, '0'), __amt: o['Thành tiền (đã VAT)'] }))
          .concat((kindData.flight || []).map((o, i) => Object.assign({}, o, { __k: 'flight', __trip: String(o['Trip ID'] == null ? '' : o['Trip ID']), __kr: 1, __sk: nz(o['Họ và tên Khách']) + '|' + (o.__depTs ? String(o.__depTs).padStart(12, '0') : dk(o['Ngày checkin/Ngày đi'] || o['Ngày checkout/Ngày về'])) + '|' + String(i).padStart(6, '0'), __amt: o['Thành tiền'] }))); }
      if (filterG) rows = rows.filter((o) => gval(o, filterG.col[src]) === filterG.g);
      if (blk.where && C) rows = rows.filter((o) => blk.where.every((c) => C.cond(o, c)));
      /* sortBy [{column, desc}]: xếp dòng của khối (ví dụ INVOICE VMB theo số hoá đơn) */
      if (Array.isArray(blk.sortBy) && blk.sortBy.length) { const key = (o, c) => { const v = o[c]; if (v instanceof Date) return v.getTime(); const dm = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(String(v == null ? '' : v).trim()); if (dm) return +dm[3] * 10000 + +dm[2] * 100 + +dm[1]; const n = typeof v === 'number' ? v : (/^-?\d+(\.\d+)?$/.test(String(v == null ? '' : v).trim()) ? +v : null); return n != null ? n : String(v == null ? '' : v); };
        rows = rows.map((o, i) => [o, i]).sort((a, b) => { for (const sb of blk.sortBy) { const x = key(a[0], sb.column), y = key(b[0], sb.column); if (x === y) continue; const d = (typeof x === 'number' && typeof y === 'number') ? x - y : String(x).localeCompare(String(y), 'vi', { numeric: true }); if (d) return sb.desc ? -d : d; } return a[1] - b[1]; }).map((x) => x[0]); }
      /* distinct ['cột',...]: mỗi tổ hợp giá trị một dòng (giữ dòng đầu), ví dụ bảng gộp (hoá đơn, phòng ban) */
      if (Array.isArray(blk.distinct) && blk.distinct.length) { const seen = new Set(); rows = rows.filter((o) => { const k = blk.distinct.map((c) => gval2(o, c, blk)).join('\u0001'); if (seen.has(k)) return false; seen.add(k); return true; }); }
      return rows;
    };
    const gval2 = (o, c, blk) => { const sp = Object.values(blk.columns || {}).find((x) => x && x.column === c); let v = o[c]; if ((v == null || v === '') && sp && sp.default != null) v = sp.default; return String(v == null ? '' : v).trim(); };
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
      /* list {key, at, columns, type}: các cột bên cạnh (ví dụ O–X) là danh sách giá trị duy nhất của cột key, mỗi giá trị một dòng từ đầu khối, công thức chép theo dòng mẫu */
      const lst = blk.list && blk.list.key ? blk.list : null; const lstCols = new Set(lst ? (lst.columns || []).concat([lst.at]) : []);
      const lstVals = []; if (lst) items.forEach((x) => { if (!x.o) return; const sp = cols[lst.at] || {}; let v = x.o[lst.key]; if ((v == null || v === '') && sp.default != null) v = sp.default; v = v == null ? '' : String(v); if (v !== '' && !lstVals.includes(v)) lstVals.push(v); });
      if (!rowOf[ws.name]) rowOf[ws.name] = new Map(); const myRows = rowOf[ws.name];
      let seqN = 0; let seqPrev = null;
      const sumRows = (x, col) => getRows({ source: x.k, where: blk.where }, kindData, ctx && ctx.filterG).filter((o) => gval(o, (blk.groupBy || {})[x.k]) === x.g && (!x.scope || !blk.scopes || String(o[(blk.scopes.column || {})[x.k] || blk.scopes.column || 'Nội địa/Quốc tế'] || '').trim() === x.scope)).reduce((a, o) => a + toNum(o[col]), 0);
      items.forEach((x, i) => {
        const r = start + i; const row = ws.getRow(r); const sm = blk.source === 'summary' ? samples[x.k] : samples.one; const smp = sm.s;
        if (smp.h) row.height = smp.h;
        for (let c = 1; c <= maxCol; c++) {
          const L = colL(c); const sp0 = cols[L]; const sp = sp0 && sp0.byKind && x.o ? (sp0.byKind[x.o.__k] || null) : sp0; const cell = row.getCell(c); cell.style = cloneStyle(smp.c[c] && smp.c[c].style);
          let v = null;
          if (lst && lstCols.has(L)) { if (i < lstVals.length) { if (L === lst.at) v = lstVals[i]; else if (smp.c[c] && smp.c[c].f) v = { formula: mapRefs(smp.c[c].f, (sn, n, abs) => ((!sn && !abs && n === sm.r) ? r : n)) }; } cell.value = v == null ? null : v; continue; }
          if (sp && sp.seq && sp.by) { const kv = x.o ? gval2(x.o, sp.by, blk) : ''; if (kv !== seqPrev) { seqN++; seqPrev = kv; v = seqN; } }
          else if (sp && sp.seq) v = i + 1;
          else if (sp && sp.ref && x.o) { const m = rowOf[sp.ref.sheet]; const rr = m && m.get(x.o); v = rr ? { formula: quoteName(sp.ref.sheet) + '!' + sp.ref.column + rr } : 0; }
          else if (sp && sp.key === 'group') v = x.g;
          else if (sp && sp.key === 'sheet') v = x.sheet;
          else if (sp && sp.key === 'scope') v = x.scope;
          else if (sp && sp.key === 'service') v = (blk.services || {})[x.k] || (x.k === 'flight' ? 'Vé máy bay' : x.k === 'hotel' ? 'Khách sạn' : 'Hoá đơn');
          else if (sp && sp.sumOf && x.k) { const col = sp.sumOf[x.k]; v = col ? sumRows(x, col) : 0; }
          /* join [cột raw…] + sep: ghép nhiều trường raw thành một ô, ví dụ "Tên khách sạn_Mã giao dịch"; trường trống bỏ qua */
          else if (sp && Array.isArray(sp.join) && x.o) { const ps = sp.join.map((k) => x.o[k]).filter((y) => y != null && String(y).trim() !== '').map((y) => String(y).trim()); v = ps.length ? ps.join(sp.sep == null ? ' ' : sp.sep) : null; }
          /* prefix: chữ cố định ghép trước giá trị raw, ví dụ "Phòng khách sạn " + Tên khách sạn (mẫu Bảo Việt) */
          else if (sp && Array.isArray(sp.column) && x.o) { const k = sp.column.find((cc) => x.o[cc] != null && x.o[cc] !== ''); const sp2 = Object.assign({}, sp, { column: k || sp.column[0] }); const t = x.o[sp2.column]; v = t == null || t === '' ? null : (sp2.type === 'number' ? toNum(t) : t); }
          else if (sp && sp.column && sp.prefix != null && x.o) { const t = x.o[sp.column]; v = t == null || String(t).trim() === '' ? null : sp.prefix + String(t).trim(); }
          /* re + to: thay chữ trong giá trị raw, ví dụ bỏ "Vé máy bay " khỏi hành trình */
          else if (sp && sp.column && sp.re != null && x.o) { const t = x.o[sp.column]; v = t == null ? null : (String(t).replace(new RegExp(sp.re, 'i'), sp.to || '').trim() || null); }
          else if (sp && sp.column) { let raw = x.o ? x.o[sp.column] : null;
            /* orDiv [a, b]: raw không có cột (file xuất cũ) thì lấy a / b, không làm tròn; chỉ trên dòng có số a */
            if ((raw == null || raw === '') && Array.isArray(sp.orDiv) && x.o && toNum(x.o[sp.orDiv[0]]) && toNum(x.o[sp.orDiv[1]])) raw = toNum(x.o[sp.orDiv[0]]) / toNum(x.o[sp.orDiv[1]]); if (sp.map && raw != null && Object.prototype.hasOwnProperty.call(sp.map, String(raw).trim())) raw = sp.map[String(raw).trim()]; if (sp.blankIf && raw != null && new RegExp(sp.blankIf, 'i').test(String(raw))) raw = null; if ((raw == null || raw === '' || (sp.type === 'number' && sp.default != null && !toNum(raw))) && sp.default != null) v = sp.default; else if (raw == null || raw === '') v = null; else if (sp.type === 'number') v = toNum(raw); else if (sp.type === 'date' || /^Ngày/i.test(sp.column)) v = C ? C.dstr(C.parseDate(raw)) || String(raw) : String(raw); else if (sp.type === 'text') v = String(raw); else v = typeof raw === 'number' ? raw : String(raw); }
          else if (sp && sp.value != null) v = fill(sp.value, Object.assign({}, info, { group: x.g || (ctx && ctx.filterG && ctx.filterG.g) || '' }));
          else if (sp && sp.blank) v = null;
          else if (sp && sp.fromTemplate) { const keyV = x.g != null && blk.source !== 'flight' && blk.source !== 'hotel' ? x.g : (x.o ? x.o[sp.fromTemplate.rawKey || ''] : null); v = keyV != null ? ((look[L] || {})[String(keyV).trim()] ?? null) : null; }
          /* formulas [{column, match, formula}]: công thức theo điều kiện từng dòng ({r} = số dòng, {f:Tên trường} = giá trị số của trường trên dòng, ví dụ tỷ lệ chiết khấu theo bậc), ví dụ quốc tế không chia 1,08; không khớp thì chép công thức dòng mẫu */
          else if (sp && Array.isArray(sp.formulas) && x.o && sp.formulas.some((q) => new RegExp(q.match, 'i').test(String(x.o[q.column] == null ? '' : x.o[q.column])))) { const q = sp.formulas.find((q2) => new RegExp(q2.match, 'i').test(String(x.o[q2.column] == null ? '' : x.o[q2.column]))); v = { formula: String(q.formula).replace(/^=/, '').replace(/\{r\}/g, r).replace(/\{f:([^}]+)\}/g, (m0, k) => String(+x.o[k] || 0)) }; }
          else if ((!sp || sp.copy || Array.isArray(sp.formulas)) && smp.c[c] && smp.c[c].f) {
            let f = smp.c[c].f;
            if (x.gs) { const pq = blk.prototype; f = f.split("'" + pq.replace(/'/g, "''") + "'!").join(quoteName(x.sheet) + '!'); if (/^[A-Za-z0-9_.]+$/.test(pq)) f = f.replace(new RegExp('(^|[^A-Za-z0-9_.\'])' + pq.replace(/[.]/g, '\\.') + '!', 'g'), '$1' + quoteName(x.sheet) + '!'); }
            v = { formula: mapRefs(f, (sn, n, abs, isEnd) => { if (x.gs && sn === x.sheet) return x.gs.maps.reduce((y, m) => (y == null ? null : m(y, isEnd)), n); return (!sn && !abs && n === sm.r) ? r : n; }) };
          }
          cell.value = (v != null && v !== '') ? v : null;
          if (x.o && c === 1) myRows.set(x.o, r);
          if (typeof v === 'number' && sp && (sp.type === 'number' || sp.sum || sp.sumOf)) sums[L] = (sums[L] || 0) + v;
        }
        // công thức có phép chia: bọc IFERROR(…,0) để dòng thiếu số chia (khách thứ hai cùng phòng, số đêm trống) ra 0, không ra #DIV/0!
        for (let c = 1; c <= maxCol; c++) { const cell = row.getCell(c); const v = cell.value; if (!v || typeof v !== 'object' || !v.formula) continue;
          const f = String(v.formula); if (/^\s*IFERROR\(/i.test(f) || !/\//.test(f.replace(/"[^"]*"/g, ''))) continue; cell.value = { formula: 'IFERROR(' + f + ',0)' }; }
        /* bản nội bộ: dòng máy kiểm báo lỗi / cảnh báo tô màu cả dòng, cột cuối ghi chú cụ thể (bỏ khi gửi khách) */
        if (x.o && x.o.__ck) { if (!lastCOf.has(blk)) { let lc = 0; const hr0 = +(blk.headerRow || blk.byHeader || start - 1); [hr0, r].forEach((rr) => { if (rr >= 1) ws.getRow(rr).eachCell({ includeEmpty: false }, (c) => { if (c.value != null && c.value !== '' && c.col > lc) lc = c.col; }); }); Object.keys(cols).forEach((L) => { const n = colNum(L); if (n > lc) lc = n; }); lastCOf.set(blk, Math.min(maxCol, lc || maxCol)); }
          T.markRow(ws, r, lastCOf.get(blk), x.o.__ck, +(blk.headerRow || blk.byHeader || start - 1)); }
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
          /* cellsByGroup {nhóm: {ô: chữ}}: phần đầu riêng của từng nhóm, ví dụ sheet Bắc Ninh ghi tên chi nhánh */
          { const cg = sh.cellsByGroup || {}; const key = Object.keys(cg).find((k) => k.trim().toLowerCase() === String(g).trim().toLowerCase()); if (key) Object.entries(cg[key] || {}).forEach(([a, t]) => { ws2.getCell(a).value = fill(t, Object.assign({}, info, { group: g })); }); }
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
    /* keepRed: ['Sheet' | 'Sheet!A3']: giữ chữ đỏ (cảnh báo) thay vì đổi về đen */
    const keepRedSheets = new Set(); (spec.keepRed || []).forEach((x) => { const i = String(x).lastIndexOf('!'); if (i < 0) keepRedSheets.add(String(x)); else keepRed.add(String(x).slice(0, i).replace(/^'|'$/g, '') + '!' + String(x).slice(i + 1)); });
    const gone = [];
    (spec.removeSheets || []).forEach((n) => { const w = wb.getWorksheet(n); if (w) { gone.push(w.name); wb.removeWorksheet(w.id); } });
    const goneRe = gone.length ? new RegExp('(^|[^A-Za-z0-9_.])(' + gone.map((n) => "'" + n.replace(/'/g, "''").replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + "'" + (/^[A-Za-z0-9_.]+$/.test(n) ? '|' + n.replace(/[.]/g, '\\.') : '')).join('|') + ')!', 'i') : null;
    // xoá kết quả cũ để Excel tính lại; chữ đỏ về chữ đen
    wb.worksheets.forEach((ws) => ws.eachRow({ includeEmpty: true }, (row) => row.eachCell({ includeEmpty: true }, (cell) => {
      const v = cell.value; if (v && typeof v === 'object' && v.formula) { let fx = v.formula;
        /* công thức trỏ sang file Excel khác ('[1]Sheet'!A1, sót từ file gốc của khách): sheet cùng tên có trong file thì trỏ vào đó, không thì bỏ công thức (tránh #NAME?) */
        if (/\[\d+\]/.test(fx)) { let bad = false; fx = fx.replace(/'\[\d+\]((?:[^']|'')+)'!|\[\d+\]([A-Za-z0-9_.]+)!/g, (m, q, u) => { const sn = (q || u).replace(/''/g, "'"); if (sn === ws.name) return ''; if (wb.getWorksheet(sn)) return quoteName(sn) + '!'; bad = true; return m; }); if (bad || /\[\d+\]/.test(fx)) fx = null; }
        cell.value = (!fx || /#REF!/.test(fx) || (goneRe && goneRe.test(fx))) ? null : { formula: fx }; }
      const f = cell.font; if (f && f.color && isRed(f.color.argb) && !(keepRedSheets.has(ws.name) || keepRed.has(ws.name + '!' + cell.address))) cell.font = Object.assign({}, f, { color: { argb: 'FF000000' } });
    })));
    /* ExcelJS ghi <pageSetUpPr> trước <outlinePr> trong <sheetPr> (sai thứ tự chuẩn): Excel báo "sửa file" và bỏ trắng cả sheet. Sheet vừa "vừa trang khi in" vừa có thiết lập nhóm dòng thì bỏ thiết lập nhóm dòng (không ảnh hưởng số liệu) */
    try { wb.worksheets.forEach((w) => { const pr = w.properties || {}; if (pr.outlineProperties && w.pageSetup && w.pageSetup.fitToPage) delete pr.outlineProperties; }); } catch (e) { /* bỏ qua */ }
    /* tên vùng (definedName, ví dụ _FilterDatabase) trỏ tới sheet không còn trong file: bỏ, tránh Excel báo lỗi và sửa file mất dữ liệu */
    try { const have = new Set(wb.worksheets.map((w) => w.name)); const dn = (wb.definedNames && wb.definedNames.model) || []; const keep = dn.map((d) => Object.assign({}, d, { ranges: (d.ranges || []).filter((r) => { const m = /^'?((?:[^']|'')+?)'?!/.exec(String(r)); return !m || have.has(m[1].replace(/''/g, "'")); }) })).filter((d) => d.ranges.length); if (keep.length !== dn.length || keep.some((d, i) => d.ranges.length !== (dn[i] || {}).ranges.length)) wb.definedNames.model = keep; } catch (e) { /* bỏ qua */ }
    try { wb.calcProperties = Object.assign({}, wb.calcProperties || {}, { fullCalcOnLoad: true }); } catch (e) { /* bỏ qua */ }
    const out = await wb.xlsx.writeBuffer();
    return { buf: out, stats, errors };
  };
  /* đánh dấu dòng máy kiểm trên bản nội bộ: mk = { sev: 'error' | 'warn', txt } */
  T.MARK = { error: 'FFFCE1E1', warn: 'FFFFF2C2', head: 'Kiểm tra (nội bộ)' };
  T.markRow = (ws, r, maxCol, mk, hr) => {
    const argb = mk.sev === 'error' ? T.MARK.error : T.MARK.warn; const row = ws.getRow(r);
    for (let c = 1; c <= maxCol; c++) { const cell = row.getCell(c); if (cell.isMerged && cell.master && cell.master.address !== cell.address) continue; cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb } }; }
    const nc = maxCol + 1; const cell = row.getCell(nc); cell.value = mk.txt; cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb } };
    cell.font = { size: 9, color: { argb: mk.sev === 'error' ? 'FFB42318' : 'FF8A5A00' } }; cell.alignment = { wrapText: true, vertical: 'top' };
    if (hr >= 1) { const h = ws.getRow(hr).getCell(nc); if (!h.value) { h.value = T.MARK.head + ' · tự bỏ khi gửi khách'; h.font = { bold: true, size: 9, color: { argb: 'FFB42318' } }; h.alignment = { wrapText: true, vertical: 'middle' }; } }
    const col = ws.getColumn(nc); if (!col.width || col.width < 48) col.width = 48;
  };
  /* sheet nội bộ liệt kê mọi dòng máy kiểm báo (mẫu nào cũng có, kể cả mẫu không có sẵn sheet CẢNH BÁO); rows: [{sev, label, line, guest, code, svc, amount, why}] */
  T.addWarnSheet = (wb, name, rows, head) => {
    const ws = wb.addWorksheet(name, { properties: { tabColor: { argb: 'FFB42318' } }, views: [{ state: 'frozen', ySplit: 3 }] });
    ws.getCell('A1').value = head || 'CẢNH BÁO NỘI BỘ: các dòng máy kiểm báo lỗi hoặc cảnh báo. Dòng tương ứng ở các sheet bảng kê được tô màu, cột cuối ghi chú. Sheet này và cột ghi chú tự bỏ khi gửi khách.';
    ws.getCell('A1').font = { bold: true, color: { argb: 'FFB42318' } }; ws.mergeCells('A1:I1'); ws.getRow(1).height = 30; ws.getCell('A1').alignment = { wrapText: true, vertical: 'middle' };
    const H = ['Mức', 'Mục máy kiểm', 'Dòng', 'Khách', 'Số vé / Mã giao dịch', 'Dịch vụ', 'Số tiền', 'Chi tiết', 'Ghi chú kế toán (cách xử lý)'];
    const W = [9, 40, 7, 26, 20, 34, 14, 40, 36];
    H.forEach((h, i) => { const c = ws.getRow(3).getCell(i + 1); c.value = h; c.font = { bold: true, color: { argb: 'FFFFFFFF' } }; c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF142814' } }; c.alignment = { wrapText: true, vertical: 'middle' }; ws.getColumn(i + 1).width = W[i]; });
    if (!rows.length) { ws.getCell('A4').value = 'Máy kiểm không thấy lỗi hay cảnh báo nào.'; return ws; }
    rows.forEach((x, k) => { const r = ws.getRow(4 + k); [x.sev === 'error' ? 'Lỗi' : 'Cảnh báo', x.label, x.line, x.guest, x.code, x.svc, x.amount, x.why, ''].forEach((v, i) => { const c = r.getCell(i + 1); c.value = v == null || v === '' ? null : v; c.alignment = { wrapText: true, vertical: 'top' }; c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: x.sev === 'error' ? T.MARK.error : T.MARK.warn } }; if (i === 6) c.numFmt = '#,##0'; }); });
    ws.autoFilter = { from: 'A3', to: 'I' + (3 + rows.length) };
    return ws;
  };
  /* bản gửi khách từ file kế toán tải lên: bỏ cột ghi chú kiểm tra và màu đánh dấu */
  T.unmark = (wb, keep) => { const set = new Set([T.MARK.error, T.MARK.warn]); const skip = new Set(keep || []); let n = 0;
    wb.eachSheet((ws) => { if (skip.has(ws.name)) return; const cols = new Set(); ws.eachRow({ includeEmpty: false }, (row) => row.eachCell({ includeEmpty: false }, (c) => { if (typeof c.value === 'string' && c.value.indexOf(T.MARK.head) === 0) cols.add(c.col); }));
      ws.eachRow({ includeEmpty: true }, (row) => { row.eachCell({ includeEmpty: true }, (c) => { if (cols.has(c.col)) { if (c.value != null) n++; c.value = null; c.style = {}; return; } const f = c.fill; if (f && f.fgColor && set.has(f.fgColor.argb)) { c.fill = { type: 'pattern', pattern: 'none' }; n++; } }); });
      cols.forEach((ci) => { try { ws.getColumn(ci).width = undefined; } catch (e) { /* bỏ qua */ } }); });
    return n; };
  if (typeof module !== 'undefined') module.exports = T; else root.Tmpl = T;
})(typeof self !== 'undefined' ? self : this);
