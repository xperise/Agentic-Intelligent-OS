/* TỰ SINH bằng scripts/port-mlx.mjs từ xperise/Reconciliation src/lib/mlx. KHÔNG SỬA TAY: rule bảng kê MLX phải giống bản gốc. Phần MCC sửa ở scripts/mlx-mcc.js.
   Phần đọc/ghi Supabase của bản gốc bị chặn ở đây; dữ liệu do mlx.js cấp. */
(function () {
'use strict';
const M = {}, D = {};
const def = (n, f) => { D[n] = f; };
const req = (n) => { n = n.replace('./', ''); if (!M[n]) { M[n] = {}; D[n](M[n], req); } return M[n]; };
def('supabase', (exports) => { exports.getSupabase = () => { throw new Error('mlx-core không kết nối kho dữ liệu'); }; });

/* ---------- config.ts ---------- */
def('config', (exports, require) => {
// Cấu hình cố định của bảng kê MLX. Sửa tại đây nếu thông tin pháp nhân thay đổi.
exports.COLUMNS = exports.VAT_RATE = exports.STATEMENT_TITLE = exports.ISSUER = void 0;
exports.ISSUER = {
    name: 'CÔNG TY TNHH VẬN TẢI CÔNG NGHỆ MAI LINH XPERISE',
    address: '48/2/4 Quang Trung, Phường Gò Vấp, Thành phố Hồ Chí Minh, Việt Nam',
    mst: '0316953111',
};
exports.STATEMENT_TITLE = 'BẢNG KÊ SỬ DỤNG DỊCH VỤ';
/** Giá cước đã bao gồm VAT 8% */
exports.VAT_RATE = 0.08;
/**
 * Cột của bảng chi tiết (A → O). `aliases` dùng để nhận diện header trong file raw,
 * so khớp sau khi chuẩn hoá (bỏ dấu, không phân biệt hoa thường).
 */
exports.COLUMNS = [
    { key: 'stt', header: 'STT', aliases: ['stt'], width: 6 },
    { key: 'soThe', header: 'Số thẻ', aliases: ['so the'], width: 22 },
    { key: 'sanPham', header: 'Sản phẩm', aliases: ['san pham'], width: 15 },
    { key: 'ngayGiaoDich', header: 'Ngày giao dịch', aliases: ['ngay giao dich'], width: 20 },
    { key: 'ngayDiThucTe', header: 'Ngày đi thực tế', aliases: ['ngay di thuc te'], width: 20 },
    { key: 'ngayHieuLuc', header: 'Ngày hiệu lực', aliases: ['ngay hieu luc'], width: 20 },
    { key: 'tenTrenThe', header: 'Tên in trên thẻ', aliases: ['ten in tren the'], width: 22 },
    { key: 'bienSoXe', header: 'Biển số xe', aliases: ['bien so xe', 'bs xe'], width: 13 },
    { key: 'maNV', header: 'Mã NV', aliases: ['ma nv'], width: 10 },
    { key: 'soTien', header: 'Số tiền', aliases: ['so tien'], width: 14 },
    { key: 'soGiaoDich', header: 'Số giao dịch', aliases: ['so giao dich'], width: 32 },
    { key: 'diemDon', header: 'Điểm đón/Ghi chú', aliases: ['diem don/ghi chu', 'diem don'], width: 24 },
    { key: 'diemTra', header: 'Điểm trả', aliases: ['diem tra'], width: 24 },
    { key: 'donViPhatSinh', header: 'Đơn vị phát sinh', aliases: ['don vi phat sinh'], width: 34 },
    { key: 'khoangCach', header: 'Khoảng cách (km)', aliases: ['khoang cach (km)', 'khoang cach'], width: 12 },
];
});

/* ---------- normalize.ts ---------- */
def('normalize', (exports, require) => {
exports.periodToKy = void 0;
exports.normalizeText = normalizeText;
exports.companyKey = companyKey;
exports.lastDayOfMonth = lastDayOfMonth;
exports.periodRange = periodRange;
exports.periodRangeText = periodRangeText;
exports.periodLabel = periodLabel;
exports.periodToInput = periodToInput;
exports.inputToPeriod = inputToPeriod;
exports.parsePeriodToken = parsePeriodToken;
exports.parseFileName = parseFileName;
exports.safeSheetName = safeSheetName;
exports.safeFileName = safeFileName;
exports.kyLabel = kyLabel;
exports.kyShort = kyShort;
/** Chuẩn hoá chuỗi để so khớp: NFC, bỏ dấu, đ→d, chữ thường, gom khoảng trắng */
function normalizeText(s) {
    return (s ?? '')
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/đ/g, 'd')
        .replace(/Đ/g, 'D')
        .toLowerCase()
        .replace(/_/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
}
/** Khoá so khớp tên công ty: chỉ giữ chữ và số */
function companyKey(s) {
    return normalizeText(s).replace(/[^a-z0-9]/g, '');
}
const pad2 = (n) => String(n).padStart(2, '0');
function lastDayOfMonth(p) {
    return new Date(Date.UTC(p.year, p.month, 0)).getUTCDate();
}
/**
 * Chu kỳ bảng kê chạy từ ngày 26 tháng trước đến ngày 25 của tháng kỳ,
 * khớp với cách hệ thống CMS xuất bảng kê.
 * Kỳ tháng 09/2026 → "Từ ngày 26/08/2026 Đến ngày 25/09/2026".
 */
function periodRange(p) {
    return {
        start: new Date(Date.UTC(p.year, p.month - 2, 26)),
        end: new Date(Date.UTC(p.year, p.month - 1, 25)),
    };
}
const ngayVN = (d) => `${pad2(d.getUTCDate())}/${pad2(d.getUTCMonth() + 1)}/${d.getUTCFullYear()}`;
/** "Từ ngày 26/08/2026 Đến ngày 25/09/2026" */
function periodRangeText(p) {
    const { start, end } = periodRange(p);
    return `Từ ngày ${ngayVN(start)} Đến ngày ${ngayVN(end)}`;
}
/** Nhãn kỳ dùng trong tên file: T08.2026 */
function periodLabel(p) {
    return `T${pad2(p.month)}.${p.year}`;
}
/** Giá trị cho <input type="month">: 2026-08 */
function periodToInput(p) {
    return p ? `${p.year}-${pad2(p.month)}` : '';
}
function inputToPeriod(v) {
    const m = /^(\d{4})-(\d{2})$/.exec(v);
    if (!m)
        return null;
    const month = Number(m[2]);
    return month >= 1 && month <= 12 ? { year: Number(m[1]), month } : null;
}
function mkPeriod(year, month) {
    return year >= 2000 && year <= 2100 && month >= 1 && month <= 12 ? { year, month } : null;
}
/**
 * Đọc kỳ từ đoạn cuối tên file. Hỗ trợ:
 * T08.2026 · T08-2026 · T8_2026 · 08.2026 · 08/2026 · 082026 · 202608 · 20260917 (yyyymmdd → tháng 09/2026)
 */
function parsePeriodToken(token) {
    const t = token.trim().toUpperCase();
    let m;
    if ((m = /^T?(\d{1,2})[.\-/](\d{4})$/.exec(t)))
        return mkPeriod(+m[2], +m[1]);
    if ((m = /^(\d{4})[.\-/](\d{1,2})$/.exec(t)))
        return mkPeriod(+m[1], +m[2]);
    if ((m = /^T(\d{1,2})(\d{4})$/.exec(t)))
        return mkPeriod(+m[2], +m[1]);
    if ((m = /^(\d{4})(\d{2})(\d{2})$/.exec(t)))
        return mkPeriod(+m[1], +m[2]); // yyyymmdd
    if ((m = /^(\d{6})$/.exec(t))) {
        const d = m[1];
        return mkPeriod(+d.slice(2), +d.slice(0, 2)) ?? mkPeriod(+d.slice(0, 4), +d.slice(4)); // mmyyyy | yyyymm
    }
    return null;
}
/** Tách "Tên công ty_Kỳ.xlsx" → { company, period } */
function parseFileName(fileName) {
    const base = fileName.normalize('NFC').replace(/\.(xlsx|xlsm|xls)$/i, '').trim();
    const idx = base.lastIndexOf('_');
    if (idx > 0) {
        const period = parsePeriodToken(base.slice(idx + 1));
        if (period) {
            return { company: base.slice(0, idx).replace(/_/g, ' ').replace(/\s+/g, ' ').trim(), period };
        }
    }
    return { company: base.replace(/_/g, ' ').replace(/\s+/g, ' ').trim(), period: null };
}
/** Tên sheet Excel hợp lệ: bỏ ký tự cấm, tối đa 31 ký tự */
function safeSheetName(s) {
    const cleaned = s.replace(/[\\/?*[\]:]/g, ' ').replace(/\s+/g, ' ').trim();
    return (cleaned || 'Bang ke').slice(0, 31).trim();
}
/** Tên file hợp lệ trên Windows/macOS */
function safeFileName(s) {
    return s.replace(/[\\/:*?"<>|]/g, ' ').replace(/\s+/g, ' ').trim() || 'Bang_ke';
}
/** Kỳ dạng lưu DB: 2026-09 */
const periodToKy = (p) => periodToInput(p);
exports.periodToKy = periodToKy;
/** "2026-09" → "Tháng 09/2026" */
function kyLabel(ky) {
    const m = /^(\d{4})-(\d{2})$/.exec(ky);
    return m ? `Tháng ${m[2]}/${m[1]}` : ky;
}
/** "2026-09" → "T09.2026" */
function kyShort(ky) {
    const m = /^(\d{4})-(\d{2})$/.exec(ky);
    return m ? `T${m[2]}.${m[1]}` : ky;
}
});

/* ---------- matching.ts ---------- */
def('matching', (exports, require) => {
exports.matchCustomer = matchCustomer;
exports.hintsFromFile = hintsFromFile;
const normalize_1 = require("./normalize");
/** Bỏ mã đứng đầu tên: "C493 - CÔNG TY A" hoặc "20000012 CÔNG TY A" → "CÔNG TY A" */
function boMaDauTen(s) {
    return s.replace(/^\s*[A-Za-z0-9]{2,12}\s*[-–_]\s*/, '').trim();
}
const chiSo = (s) => String(s ?? '').replace(/[^0-9]/g, '');
/**
 * Tìm khách hàng trong master data.
 *
 * Chỉ cần MỘT manh mối khớp là đủ, theo thứ tự chắc chắn giảm dần:
 * MST → mã khách hàng / mã hợp đồng → tên đầy đủ → tên khớp một phần.
 * Mọi phép so đều bỏ dấu, bỏ hoa/thường và bỏ ký tự đặc biệt.
 */
function matchCustomer(hints, customers) {
    const h = typeof hints === 'string' ? { names: [hints] } : hints;
    // ---- 1) MST: chắc chắn nhất, so theo phần chữ số -------------------
    const mst = chiSo(h.mst);
    if (mst.length >= 10) {
        const theoMst = customers.find((c) => chiSo(c.mst) === mst);
        if (theoMst)
            return theoMst;
    }
    // ---- 2) Mã khách hàng / mã hợp đồng --------------------------------
    const codes = (h.codes ?? []).map((v) => (0, normalize_1.companyKey)(v)).filter((v) => v.length >= 2);
    for (const code of codes) {
        const theoMa = customers.find((c) => (0, normalize_1.companyKey)(c.ma_hop_dong) === code ||
            (0, normalize_1.companyKey)(c.ma_khach_hang) === code ||
            (0, normalize_1.companyKey)(c.ten_viet_tat) === code);
        if (theoMa)
            return theoMa;
    }
    // ---- 3) Tên công ty ------------------------------------------------
    // Mỗi tên thử cả bản gốc và bản đã bỏ mã đứng đầu
    const names = [];
    for (const raw of h.names ?? []) {
        const t = String(raw ?? '').trim();
        if (!t)
            continue;
        for (const v of [t, boMaDauTen(t)]) {
            const k = (0, normalize_1.companyKey)(v);
            if (k && !names.includes(k))
                names.push(k);
        }
    }
    for (const key of names) {
        const dungY = customers.find((c) => (0, normalize_1.companyKey)(c.ten_cong_ty) === key);
        if (dungY)
            return dungY;
    }
    for (const key of names) {
        const theoVietTat = customers.find((c) => c.ten_viet_tat && (0, normalize_1.companyKey)(c.ten_viet_tat) === key);
        if (theoVietTat)
            return theoVietTat;
    }
    // ---- 4) Khớp một phần: tên này chứa tên kia, chọn tên dài nhất ------
    // Ngưỡng 6 ký tự để "CÔNG TY" hay "TNHH" không kéo nhầm khách khác.
    let tot = null;
    for (const key of names) {
        for (const c of customers) {
            const k = (0, normalize_1.companyKey)(c.ten_cong_ty);
            if (k.length < 6)
                continue;
            if (key.includes(k) || k.includes(key)) {
                if (!tot || k.length > tot.do)
                    tot = { c, do: k.length };
            }
        }
    }
    return tot?.c ?? null;
}
/** Manh mối lấy từ một file đã đọc */
function hintsFromFile(p) {
    return {
        names: [p.companyFromFile],
        codes: [p.codeFromFile],
        mst: p.mstFromFile,
    };
}
});

/* ---------- dupes.ts ---------- */
def('dupes', (exports, require) => {
exports.nameKey = nameKey;
exports.findDupes = findDupes;
exports.bestOf = bestOf;
const fold = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[đĐ]/g, 'd').toLowerCase();
const RULES = [
    [/\b(thanh pho ho chi minh|tp ho chi minh|tp hcm|tphcm|ho chi minh city|hcmc|ho chi minh)\b/g, 'hcm'],
    [/\bthanh pho\b/g, 'tp'], [/\bvan phong dai dien\b/g, 'vpdd'], [/\bchi nhanh\b/g, 'cn'], [/\bviet nam\b/g, 'vn'],
];
const LEGAL = /\b(cong ty|cty|tnhh|trach nhiem huu han|co phan|cp|mtv|mot thanh vien|jsc|joint stock company|company limited|co ltd|company ltd|limited|ltd|co|inc|corp|corporation)\b/g;
/** Khoá tên dùng để so trùng: giữ chi nhánh / địa danh, bỏ loại hình doanh nghiệp */
function nameKey(name) {
    let x = fold(name).replace(/^\s*[a-z0-9]{2,12}\s*[-–_]\s*/, '').replace(/[^a-z0-9]+/g, ' ');
    for (const [re, to] of RULES)
        x = x.replace(re, to);
    return x.replace(LEGAL, ' ').replace(/\s+/g, ' ').trim();
}
/** Gom các dòng trùng (union-find). key(): định danh dòng (id hoặc khoá tạm trên lưới) */
function findDupes(list, key = (x) => x.id ?? '') {
    const par = new Map(), rs = new Map();
    const f = (a) => { const p = par.get(a); if (p === a)
        return a; const r = f(p); par.set(a, r); return r; };
    const u = (a, b, why) => { const ra = f(a), rb = f(b); if (ra !== rb) {
        par.set(rb, ra);
        const s = rs.get(ra) ?? new Set();
        (rs.get(rb) ?? new Set()).forEach((x) => s.add(x));
        rs.set(ra, s);
    } rs.get(f(a)).add(why); };
    list.forEach((x) => { const k = key(x); if (k) {
        par.set(k, k);
        rs.set(k, new Set());
    } });
    const by = (get, why) => {
        const m = new Map();
        for (const x of list) {
            const k = key(x), v = get(x);
            if (!k || !v)
                continue;
            const o = m.get(v);
            if (o)
                u(o, k, why);
            else
                m.set(v, k);
        }
    };
    by((x) => String(x.ma_hop_dong ?? '').replace(/\s+/g, ''), 'ma_hop_dong');
    by((x) => String(x.ma_khach_hang ?? '').trim().toUpperCase(), 'ma_khach_hang');
    by((x) => nameKey(x.ten_cong_ty), 'ten');
    const grp = new Map();
    list.forEach((x) => { const k = key(x); if (!k)
        return; const r = f(k); (grp.get(r) ?? grp.set(r, []).get(r)).push(k); });
    const byKey = new Map(list.map((x) => [key(x), x]));
    return [...grp.entries()].filter(([, ids]) => ids.length > 1).map(([r, ids]) => {
        const reasons = [...(rs.get(r) ?? [])];
        // chỉ trùng tên nhưng mỗi dòng có mã hợp đồng riêng → có thể là 2 hợp đồng khác nhau: cảnh báo, không tự gộp
        const hds = new Set(ids.map((i) => String(byKey.get(i)?.ma_hop_dong ?? '').trim()).filter(Boolean));
        const strong = reasons.includes('ma_hop_dong') || reasons.includes('ma_khach_hang') || hds.size <= 1;
        return { ids, reasons, strong, label: reasons.map((x) => (x === 'ma_hop_dong' ? 'cùng mã hợp đồng' : x === 'ma_khach_hang' ? 'cùng mã khách hàng' : 'cùng tên')).join(' · ') };
    });
}
/** Dòng nên giữ trong một nhóm trùng: nhiều thông tin nhất (mã HĐ, MST, địa chỉ, loại CK…) */
function bestOf(rows) {
    const score = (c) => ['ma_hop_dong', 'ma_khach_hang', 'ten_viet_tat', 'dia_chi', 'mst', 'loai_ck', 'chiet_khau'].reduce((n, k) => n + (String(c[k] ?? '').trim() ? 1 : 0), 0);
    return [...rows].sort((a, b) => score(b) - score(a))[0];
}
});

/* ---------- discount.ts ---------- */
def('discount', (exports, require) => {
// Chiết khấu bảng kê taxi theo rule CMS, tính trên TỔNG giao dịch của cả 3 nguồn (CMS + XPAY + Be).
// Loại CK lấy từ bảng phân loại (file THOP_AR02 "C NGUYET"): CK 4, CK 5 (lũy tiến từng phần),
// CK đặc biệt x% (phẳng), SGS (cuốc ≥ 700k CK 2%, phần còn lại 8,5%).
exports.parseRule = parseRule;
exports.tiered = tiered;
exports.computeDiscount = computeDiscount;
const W4 = [[10e6, 0], [10e6, .02], [10e6, .03], [20e6, .04], [50e6, .05], [100e6, .06]];
const W5 = [[5e6, 0], [15e6, .02], [10e6, .03], [20e6, .04], [50e6, .05], [100e6, .06]];
const LAST = .08;
const fold = (s) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/gi, 'd').toLowerCase().replace(/\s+/g, ' ').trim();
/** Đọc chữ trong cột "loại CK": "CK 4", "Ck Đặc biệt 7%", "cuốc đi từ 700k trở lên ck 2% (...8,5%)" … */
function parseRule(text) {
    const raw = String(text ?? '').trim();
    if (!raw)
        return null;
    const f = fold(raw);
    if (f === 'sgs' || (/700\s*k|700\.?000/.test(f) && /2\s*%/.test(f) && /8[,.]5\s*%/.test(f)))
        return { kind: 'SGS', label: 'SGS: cuốc ≥ 700k CK 2%, phần còn lại 8,5%', raw };
    if (/^khac\b/.test(f))
        return { kind: 'UNKNOWN', label: raw.replace(/^khác\s*:?\s*/i, '') || 'Rule khác', raw };
    if (/^ck\s*4$/.test(f))
        return { kind: 'CK4', label: 'CK 4 (lũy tiến)', raw };
    if (/^ck\s*5$/.test(f))
        return { kind: 'CK5', label: 'CK 5 (lũy tiến)', raw };
    const m = f.match(/dac biet\s*([\d.,]+)\s*%/);
    if (m) {
        const pct = Number(m[1].replace(',', '.'));
        if (isFinite(pct))
            return { kind: 'FLAT', pct, label: `CK đặc biệt ${String(pct).replace('.', ',')}%`, raw };
    }
    return { kind: 'UNKNOWN', label: raw, raw };
}
/** Lũy tiến từng phần: trừ dần độ rộng từng bậc; bậc cuối 8% áp cho toàn bộ phần còn lại */
function tiered(total, widths) {
    let rest = total;
    const tiers = [];
    let sum = 0;
    for (const [w, p] of widths) {
        const a = Math.max(0, Math.min(rest, w)) * p;
        tiers.push({ rest, width: w, pct: p, amount: a });
        sum += a;
        rest -= w;
    }
    const a = Math.max(0, rest) * LAST;
    tiers.push({ rest, width: null, pct: LAST, amount: a });
    sum += a;
    return { tiers, discount: Math.round(sum) };
}
/**
 * amounts: số tiền từng cuốc (đã gộp phụ phí Be theo Session ID).
 * fallbackPct: % chiết khấu khi khách chưa có loại CK; mặc định 0 (không tính chiết khấu).
 */
function computeDiscount(amounts, rule, fallbackPct = 0) {
    const total = amounts.reduce((s, x) => s + (x || 0), 0);
    if (!rule) {
        const r = { kind: 'FLAT', pct: fallbackPct, label: fallbackPct ? `${String(+fallbackPct.toFixed(3)).replace('.', ',')}% (chưa có loại CK)` : '0% (chưa có loại CK)', raw: '' };
        return { rule: r, total, discount: Math.round(total * fallbackPct / 100) };
    }
    if (rule.kind === 'CK4' || rule.kind === 'CK5') {
        const t = tiered(total, rule.kind === 'CK4' ? W4 : W5);
        return { rule, total, ...t };
    }
    if (rule.kind === 'FLAT')
        return { rule, total, discount: Math.round(total * (rule.pct || 0) / 100) };
    if (rule.kind === 'SGS') {
        const trips700 = amounts.map((x, i) => (x >= 700000 ? i : -1)).filter((i) => i >= 0);
        const t700 = trips700.reduce((s, i) => s + amounts[i], 0);
        const ck1 = Math.round(t700 * 0.02);
        const ck2 = (total - ck1) * 0.085;
        return { rule, total, discount: Math.round(ck1 + ck2), t700, ck1, ck2, trips700 };
    }
    return { rule, total, discount: 0 };
}
});

/* ---------- aliases.ts ---------- */
def('aliases', (exports, require) => {
exports.aliasKey = exports.ALIAS_MIGRATE = void 0;
exports.loadAliases = loadAliases;
exports.saveAlias = saveAlias;
// Ghi nhớ "tên trên file → khách master data" (bảng mlx_alias)
const supabase_1 = require("./supabase");
const normalize_1 = require("./normalize");
const missing = (m) => /mlx_alias|does not exist|schema cache|PGRST205|42P01/i.test(m);
exports.ALIAS_MIGRATE = 'Chưa có bảng ghi nhớ tên khách — chạy supabase/migrations/28_mlx_alias.sql trong SQL Editor của Supabase.';
/** Khoá ghi nhớ: tên đã chuẩn hoá, bỏ mã đứng đầu kiểu "C493 - " */
const aliasKey = (name) => (0, normalize_1.companyKey)(String(name ?? '').replace(/^\s*[A-Za-z0-9]{2,12}\s*[-–_]\s*/, '').trim() || String(name ?? ''));
exports.aliasKey = aliasKey;
async function loadAliases() {
    const out = [];
    for (let from = 0; from < 50000; from += 1000) {
        const { data, error } = await (0, supabase_1.getSupabase)().from('mlx_alias').select('alias_key,alias_text,customer_id').range(from, from + 999);
        if (error)
            throw new Error(missing(error.message) ? exports.ALIAS_MIGRATE : error.message);
        out.push(...(data ?? []));
        if (!data || data.length < 1000)
            break;
    }
    return out;
}
async function saveAlias(name, customerId) {
    const k = (0, exports.aliasKey)(name);
    if (!k || !customerId)
        return null;
    const row = { alias_key: k, alias_text: name.trim(), customer_id: customerId };
    const { error } = await (0, supabase_1.getSupabase)().from('mlx_alias').upsert(row, { onConflict: 'alias_key' });
    if (error)
        throw new Error(missing(error.message) ? exports.ALIAS_MIGRATE : error.message);
    return row;
}
});

/* ---------- loaiCk.ts ---------- */
def('loaiCk', (exports, require) => {
exports.LOAI_CK_MIGRATE = void 0;
exports.loadLoaiCk = loadLoaiCk;
exports.parseLoaiCkFile = parseLoaiCkFile;
exports.saveLoaiCk = saveLoaiCk;
exports.makeLookup = makeLookup;
const supabase_1 = require("./supabase");
const discount_1 = require("./discount");
const TABLE = 'mlx_loai_ck';
const t = (v) => String(v ?? '').replace(/\s+/g, ' ').trim();
const digits = (v) => t(v).replace(/[^\d-]/g, '');
const missing = (m) => /mlx_loai_ck|does not exist|schema cache|PGRST205|42P01/i.test(m);
exports.LOAI_CK_MIGRATE = 'Chưa có bảng phân loại chiết khấu — chạy supabase/migrations/26_mlx_loai_ck.sql trong SQL Editor của Supabase.';
async function loadLoaiCk() {
    const out = [];
    for (let from = 0; from < 50000; from += 1000) {
        const { data, error } = await (0, supabase_1.getSupabase)().from(TABLE).select('so_hd_cms,so_hd_cu,ten_kh,mst,loai_ck').order('so_hd_cms').range(from, from + 999);
        if (error)
            throw new Error(missing(error.message) ? exports.LOAI_CK_MIGRATE : error.message);
        out.push(...(data ?? []));
        if (!data || data.length < 1000)
            break;
    }
    return out;
}
/** Đọc file phân loại: tìm dòng tiêu đề có SO_HD CMS; cột loại CK = cột ngay sau MA_SO_THUE (cột E) */
async function parseLoaiCkFile(ExcelJSLib, buf) {
    const wb = new ExcelJSLib.Workbook();
    await wb.xlsx.load(buf);
    const ws = wb.worksheets.find((w) => /nguyet/i.test(w.name)) ?? wb.worksheets[0];
    const f = (s) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
    let head = 0, cCu = 0, cCms = 0, cTen = 0, cMst = 0, cCk = 0;
    for (let r = 1; r <= Math.min(10, ws.rowCount) && !head; r++)
        ws.getRow(r).eachCell((cell, c) => {
            const h = f(t(cell.value));
            if (h === 'so hd cms') {
                head = r;
                cCms = c;
            }
            else if (h === 'so hd cu')
                cCu = c;
            else if (h === 'ten kh')
                cTen = c;
            else if (h === 'ma so thue')
                cMst = c;
            else if (/loai ck|chiet khau/.test(h))
                cCk = c;
        });
    if (!head)
        throw new Error('Không thấy cột "SO_HD CMS" trong file phân loại.');
    if (!cCk)
        cCk = (cMst || cCms) + 1;
    const by = new Map();
    for (let r = head + 1; r <= ws.rowCount; r++) {
        const row = ws.getRow(r), v = (c) => (c ? row.getCell(c).value : null);
        const cms = digits(v(cCms));
        if (!cms)
            continue;
        by.set(cms, { so_hd_cms: cms, so_hd_cu: t(v(cCu)), ten_kh: t(v(cTen)), mst: digits(v(cMst)), loai_ck: t(v(cCk)) });
    }
    return [...by.values()];
}
async function saveLoaiCk(rows) {
    const sb = (0, supabase_1.getSupabase)(), now = new Date().toISOString();
    for (let i = 0; i < rows.length; i += 500) {
        const { error } = await sb.from(TABLE).upsert(rows.slice(i, i + 500).map((r) => ({ ...r, updated_at: now })), { onConflict: 'so_hd_cms' });
        if (error)
            throw new Error(missing(error.message) ? exports.LOAI_CK_MIGRATE : error.message);
    }
    return rows.length;
}
/** Tra loại CK cho 1 khách: mã hợp đồng → mã khách hàng (SO_HD_CU) → MST có đúng 1 hợp đồng */
function makeLookup(table) {
    const byCms = new Map(table.map((r) => [r.so_hd_cms, r]));
    const byCu = new Map(), byMst = new Map();
    table.forEach((r) => { if (r.so_hd_cu)
        byCu.set(r.so_hd_cu.toUpperCase(), r); if (r.mst)
        (byMst.get(r.mst) ?? byMst.set(r.mst, []).get(r.mst)).push(r); });
    return (c) => {
        const hd = digits(c.ma_hop_dong), kh = t(c.ma_khach_hang).toUpperCase(), mst = digits(c.mst);
        let row = (hd && byCms.get(hd)) || null, via = row ? 'hop_dong' : null;
        if (!row && kh) {
            row = byCu.get(kh) || null;
            if (row)
                via = 'ma_kh';
        }
        let note;
        if (!row && mst) {
            const L = byMst.get(mst) || [];
            if (L.length === 1) {
                row = L[0];
                via = 'mst';
            }
            else if (L.length > 1)
                note = `MST ${mst} có ${L.length} hợp đồng trong bảng phân loại — cần nhập đúng mã hợp đồng ở master data`;
        }
        return { rule: row ? (0, discount_1.parseRule)(row.loai_ck) : null, row, via, note };
    };
}
});

/* ---------- parseBe.ts ---------- */
def('parseBe', (exports, require) => {
exports.kyCuaNgay = kyCuaNgay;
exports.laSheetBe = laSheetBe;
exports.docSheetBe = docSheetBe;
exports.boTienToBe = boTienToBe;
const normalize_1 = require("./normalize");
/**
 * Đọc bảng kê raw của Be.
 *
 * Khác hẳn XPAY và CMS: Be xuất một bảng rộng 34 cột với tên cột song ngữ.
 * Một chuyến có phụ phí được tách thành nhiều dòng DÙNG CHUNG Session ID —
 * dòng đầu là cước (fare), các dòng sau là phụ phí (sub fee). Bảng kê MLX chỉ
 * hiện một dòng cho mỗi chuyến, Số tiền = cước + phụ phí.
 *
 * Dòng REFUND có Total amount = 0 nên tự rụng theo luật bỏ dòng 0đ sẵn có.
 */
/** Các cột cần dùng; nhận diện theo phần đầu tên cột đã bỏ dấu */
const COT = {
    ngay: 'ngay giao dich',
    gio: 'gio giao dich',
    khach: 'ho ten khach',
    maNV: 'ma nv',
    diemDi: 'diem di',
    diemDen: 'diem den',
    bienSo: 'bien so',
    tripId: 'trip id',
    sessionId: 'session id',
    maBooking: 'ma booking',
    tongTien: 'total amount',
};
function unwrap(v) {
    if (v === null || v === undefined)
        return null;
    if (v instanceof Date)
        return v;
    if (typeof v === 'object') {
        const o = v;
        if (Array.isArray(o.richText))
            return o.richText.map((r) => r.text).join('');
        if ('result' in o)
            return unwrap(o.result);
        if ('text' in o)
            return unwrap(o.text);
        if ('error' in o)
            return null;
    }
    return v;
}
function asText(v) {
    const u = unwrap(v);
    if (u === null)
        return '';
    if (u instanceof Date)
        return u.toISOString();
    return String(u).trim();
}
function asMoney(v) {
    const u = unwrap(v);
    if (u === null || u === '')
        return 0;
    if (typeof u === 'number')
        return u;
    const d = String(u).replace(/[^\d-]/g, '');
    return d ? Number(d) : 0;
}
const THANG = {
    jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6,
    jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12,
};
/** "Sep 30, 2026" · "30/09/2026" · ô kiểu ngày → {y,m,d} */
function docNgay(v) {
    const u = unwrap(v);
    if (u instanceof Date) {
        return { y: u.getUTCFullYear(), m: u.getUTCMonth() + 1, d: u.getUTCDate() };
    }
    const s = String(u ?? '').trim();
    if (!s)
        return null;
    let m = /^([A-Za-z]{3})[a-z]*\s+(\d{1,2}),?\s*(\d{4})$/.exec(s);
    if (m) {
        const thang = THANG[m[1].toLowerCase()];
        if (thang)
            return { y: +m[3], m: thang, d: +m[2] };
    }
    m = /^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/.exec(s);
    if (m)
        return { y: +m[3], m: +m[2], d: +m[1] };
    m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s);
    if (m)
        return { y: +m[1], m: +m[2], d: +m[3] };
    return null;
}
/** "17:36:00" · ô kiểu giờ · phân số ngày của Excel → số giây trong ngày */
function docGio(v) {
    const u = unwrap(v);
    if (u instanceof Date)
        return { h: u.getUTCHours(), p: u.getUTCMinutes(), g: u.getUTCSeconds() };
    if (typeof u === 'number') {
        const giay = Math.round((u % 1) * 86400);
        return { h: Math.floor(giay / 3600), p: Math.floor((giay % 3600) / 60), g: giay % 60 };
    }
    const m = /^(\d{1,2}):(\d{2})(?::(\d{2}))?/.exec(String(u ?? '').trim());
    return m ? { h: +m[1], p: +m[2], g: +(m[3] ?? 0) } : { h: 0, p: 0, g: 0 };
}
/** Kỳ của một ngày theo chu kỳ 26–25: từ ngày 26 trở đi thuộc kỳ tháng sau */
function kyCuaNgay(d) {
    if (d.d >= 26) {
        return d.m === 12 ? { year: d.y + 1, month: 1 } : { year: d.y, month: d.m + 1 };
    }
    return { year: d.y, month: d.m };
}
/** Dò vị trí các cột của Be trên dòng tiêu đề */
function doCot(ws, headerRow) {
    const viTri = {};
    ws.getRow(headerRow).eachCell({ includeEmpty: false }, (cell, col) => {
        const h = (0, normalize_1.normalizeText)(asText(cell.value));
        for (const [key, dau] of Object.entries(COT)) {
            if (viTri[key] === undefined && h.startsWith(dau))
                viTri[key] = col;
        }
    });
    return viTri;
}
/** File có phải bảng kê Be không: nhận theo bộ cột đặc trưng */
function laSheetBe(ws) {
    const limit = Math.min(ws.rowCount, 5);
    for (let r = 1; r <= limit; r++) {
        const c = doCot(ws, r);
        if (c.sessionId !== undefined && c.tongTien !== undefined && c.maBooking !== undefined)
            return true;
    }
    return false;
}
/**
 * Đọc sheet Be → các dòng đã gộp theo Session ID.
 * Giữ nguyên thứ tự xuất hiện của Session ID đầu tiên.
 */
function docSheetBe(ws) {
    let headerRow = 0;
    let cot = {};
    const limit = Math.min(ws.rowCount, 5);
    for (let r = 1; r <= limit; r++) {
        const c = doCot(ws, r);
        if (c.sessionId !== undefined && c.tongTien !== undefined) {
            headerRow = r;
            cot = c;
            break;
        }
    }
    if (!headerRow)
        throw new Error('Không nhận ra bảng kê Be (thiếu cột Session ID / Total amount).');
    const nhom = new Map();
    let soDongRaw = 0;
    for (let r = headerRow + 1; r <= ws.rowCount; r++) {
        const row = ws.getRow(r);
        const get = (k) => {
            const c = cot[k];
            return c ? row.getCell(c).value : null;
        };
        const sessionId = asText(get('sessionId'));
        const maBooking = asText(get('maBooking'));
        const tien = asMoney(get('tongTien'));
        // Dòng trống hoàn toàn thì bỏ qua
        if (!sessionId && !maBooking && !tien)
            continue;
        soDongRaw++;
        // Chung Session ID = cùng một chuyến. Thiếu Session ID thì mỗi dòng đứng riêng.
        const khoa = sessionId || `__dong_${r}`;
        const daCo = nhom.get(khoa);
        if (daCo) {
            // Dòng thứ 2 trở đi của chuyến là phụ phí — chỉ cộng dồn tiền
            daCo.tien += tien;
            continue;
        }
        const ngay = docNgay(get('ngay'));
        const gio = docGio(get('gio'));
        const ngayGiaoDich = ngay
            ? new Date(Date.UTC(ngay.y, ngay.m - 1, ngay.d, gio.h, gio.p, gio.g))
            : null;
        nhom.set(khoa, {
            tien,
            ngay,
            rows: {
                stt: null,
                soThe: '',
                sanPham: 'Be',
                ngayGiaoDich,
                ngayDiThucTe: null,
                ngayHieuLuc: null,
                tenTrenThe: asText(get('khach')),
                bienSoXe: asText(get('bienSo')),
                maNV: asText(get('maNV')),
                soTien: 0, // điền sau khi cộng xong cả nhóm
                soGiaoDich: maBooking,
                diemDon: asText(get('diemDi')),
                diemTra: asText(get('diemDen')),
                donViPhatSinh: 'Be',
                khoangCach: null,
            },
        });
    }
    const ds = [...nhom.values()];
    for (const n of ds)
        n.rows.soTien = n.tien;
    // Kỳ: lấy kỳ xuất hiện nhiều nhất trong dữ liệu, tránh lệch vì vài dòng lẻ
    const dem = new Map();
    for (const n of ds) {
        if (!n.ngay)
            continue;
        const p = kyCuaNgay(n.ngay);
        const k = `${p.year}-${p.month}`;
        const cu = dem.get(k);
        if (cu)
            cu.n++;
        else
            dem.set(k, { p, n: 1 });
    }
    const period = [...dem.values()].sort((a, b) => b.n - a.n)[0]?.p ?? null;
    return { rows: ds.map((n) => n.rows), gopPhuPhi: soDongRaw - ds.length, period };
}
/** Bỏ tiền tố "Be statement" khỏi tên lấy từ tên file */
function boTienToBe(ten) {
    return ten.replace(/^\s*be[\s_-]*statement[\s_-]*/i, '').trim();
}
});

/* ---------- parseRaw.ts ---------- */
def('parseRaw', (exports, require) => {
exports.parseRawFile = parseRawFile;
const config_1 = require("./config");
const parseBe_1 = require("./parseBe");
const normalize_1 = require("./normalize");
/** Lấy giá trị "thô" của ô: xử lý rich text, công thức, hyperlink */
function unwrap(v) {
    if (v === null || v === undefined)
        return null;
    if (v instanceof Date)
        return v;
    if (typeof v === 'object') {
        const o = v;
        if (Array.isArray(o.richText)) {
            return o.richText.map((r) => r.text).join('');
        }
        if ('result' in o)
            return unwrap(o.result);
        if ('text' in o)
            return unwrap(o.text);
        if ('error' in o)
            return null;
    }
    return v;
}
function asText(v) {
    const u = unwrap(v);
    if (u === null)
        return '';
    if (u instanceof Date)
        return u.toISOString();
    return String(u).trim();
}
/**
 * Ngày: nếu ô là Date thì giữ; nếu là text "dd/mm/yyyy hh:mm[:ss]" thì parse.
 * Mọi Date dùng giờ UTC để Excel hiển thị đúng giờ gốc, không lệch múi giờ.
 * Text không parse được → giữ nguyên text (không làm mất dữ liệu).
 */
function asDate(v) {
    const u = unwrap(v);
    if (u === null || u === '')
        return null;
    if (u instanceof Date)
        return u;
    if (typeof u === 'number') {
        // Serial Excel (hiếm khi gặp khi đọc bằng ExcelJS, phòng hờ)
        return new Date(Math.round((u - 25569) * 86400000));
    }
    const s = String(u).trim();
    const m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})(?:[ T](\d{1,2}):(\d{2})(?::(\d{2}))?)?$/.exec(s);
    if (m) {
        return new Date(Date.UTC(+m[3], +m[2] - 1, +m[1], +(m[4] ?? 0), +(m[5] ?? 0), +(m[6] ?? 0)));
    }
    return s;
}
/** Số tiền: chấp nhận số hoặc text "550,000" / "550.000" */
function asMoney(v) {
    const u = unwrap(v);
    if (u === null || u === '')
        return null;
    if (typeof u === 'number')
        return u;
    const digits = String(u).replace(/[^\d-]/g, '');
    return digits ? Number(digits) : null;
}
function asNumberOrText(v) {
    const u = unwrap(v);
    if (u === null || u === '')
        return null;
    if (typeof u === 'number')
        return u;
    const s = String(u).trim();
    const n = Number(s.replace(',', '.'));
    return Number.isFinite(n) && /^[\d.,]+$/.test(s) ? n : s;
}
const DATE_KEYS = ['ngayGiaoDich', 'ngayDiThucTe', 'ngayHieuLuc'];
/**
 * Gộp chữ trên một dòng thành một chuỗi, để dò thông tin ở phần đầu bảng kê.
 * Phần đầu bảng kê CMS dùng ô gộp (merge) trải dài nhiều cột; mọi ô con trong
 * vùng gộp đều trả về giá trị của ô gốc, nên phải bỏ ô con để tên không bị lặp.
 */
function textOfRow(ws, r) {
    const parts = [];
    ws.getRow(r).eachCell({ includeEmpty: false }, (cell) => {
        const master = cell.master;
        if (master?.address && master.address !== cell.address)
            return; // ô con của vùng gộp
        const t = asText(cell.value);
        if (t && parts[parts.length - 1] !== t)
            parts.push(t);
    });
    return parts.join(' ').replace(/\s+/g, ' ').trim();
}
/** "Từ ngày 26/08/2026 Đến ngày 25/09/2026" → kỳ tháng 09/2026 (lấy theo ngày kết thúc) */
function periodFromRangeText(text) {
    const m = /đến\s*ngày\s*:?\s*(\d{1,2})\/(\d{1,2})\/(\d{4})/i.exec(text.normalize('NFC'));
    if (!m)
        return null;
    const month = +m[2];
    const year = +m[3];
    return month >= 1 && month <= 12 && year >= 2000 && year <= 2100 ? { month, year } : null;
}
/** Tách "C493 - CÔNG TY TNHH CONTROL UNION VIỆT NAM" → mã C493 + tên công ty */
function splitCodeAndName(text) {
    const t = text.replace(/\s+/g, ' ').trim();
    const m = /^([A-Za-z0-9]{2,10})\s*[-–]\s*(.+)$/.exec(t);
    return m ? { code: m[1].toUpperCase(), name: m[2].trim() } : { code: '', name: t };
}
/**
 * Đọc phần đầu của bảng kê CMS: kỳ, mã khách, tên công ty, MST.
 * Bố cục CMS: … · tiêu đề "BẢNG KÊ…" · kỳ · tên khách · địa chỉ kèm MST · tiêu đề cột.
 * Dò theo nội dung chứ không theo số dòng cứng, phòng khi CMS đổi bố cục.
 */
function readCmsHeader(ws, headerRow) {
    let period = null;
    let code = '';
    let name = '';
    let mst = '';
    let addr = '';
    let dongKy = 0;
    for (let r = 1; r < headerRow; r++) {
        const t = textOfRow(ws, r);
        if (!t)
            continue;
        if (!period) {
            const p = periodFromRangeText(t);
            if (p) {
                period = p;
                dongKy = r;
            }
        }
    }
    if (dongKy) {
        // Dòng ngay dưới dòng kỳ là tên khách hàng, dòng kế tiếp là địa chỉ kèm MST
        for (let r = dongKy + 1; r < headerRow; r++) {
            const t = textOfRow(ws, r);
            if (!t)
                continue;
            if (!name) {
                const parts = splitCodeAndName(t);
                code = parts.code;
                name = parts.name;
                continue;
            }
            const m = /MST\s*:?\s*([0-9][0-9-]*)/i.exec(t);
            if (m) {
                mst = m[1];
                // phần trước "MST" là địa chỉ: bỏ nhãn "Địa chỉ:" và dấu nối cuối
                addr = t.slice(0, m.index).replace(/^\s*(địa chỉ|dia chi|address)\s*:?\s*/i, '').replace(/[\s,;\-–|]+$/, '').trim();
                break;
            }
        }
    }
    return { period, code, name, mst, addr };
}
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
/**
 * Đọc 1 file Excel tải lên → dữ liệu chuẩn.
 *
 * Nhận cả hai loại file:
 * - XPAY: file raw, tiêu đề cột nằm ngay dòng đầu, danh tính khách lấy từ tên file.
 * - CMS : bảng kê đã format sẵn, danh tính khách và kỳ đọc thẳng trong file.
 */
async function parseRawFile(ExcelJSLib, fileName, data) {
    const wb = new ExcelJSLib.Workbook();
    await wb.xlsx.load(data);
    // ---- Bảng kê raw của Be: bảng rộng, tên cột song ngữ, không có cột Số thẻ
    for (const ws of wb.worksheets) {
        if (!(0, parseBe_1.laSheetBe)(ws))
            continue;
        const be = (0, parseBe_1.docSheetBe)(ws);
        const giuLai = be.rows.filter((r) => (r.soTien ?? 0) !== 0);
        const { company, period: kyTenFile } = (0, normalize_1.parseFileName)(fileName);
        return {
            fileName,
            source: 'BE',
            companyFromFile: (0, parseBe_1.boTienToBe)(company),
            codeFromFile: '',
            mstFromFile: '',
            // Kỳ tính từ ngày giao dịch đáng tin hơn ngày xuất file trong tên file
            periodFromFile: be.period ?? kyTenFile,
            rows: giuLai,
            zeroRows: be.rows.length - giuLai.length,
            total: giuLai.reduce((s, r) => s + (r.soTien ?? 0), 0),
        };
    }
    const mcc = timMcc(wb);
    if (mcc) return docMcc(fileName, mcc);
    // Tìm sheet + dòng header có "STT" và "Số thẻ"
    let found = null;
    for (const ws of wb.worksheets) {
        const limit = Math.min(ws.rowCount, 30);
        for (let r = 1; r <= limit; r++) {
            const texts = ws.getRow(r).values.map((v) => (0, normalize_1.normalizeText)(asText(v)));
            if (texts.includes('stt') && texts.includes('so the')) {
                found = { ws, headerRow: r };
                break;
            }
        }
        if (found)
            break;
    }
    if (!found)
        throw new Error('Không tìm thấy dòng tiêu đề (cần có cột "STT" và "Số thẻ").');
    const { ws, headerRow } = found;
    // Map key → số cột theo tên header
    const colIndex = new Map();
    ws.getRow(headerRow).eachCell({ includeEmpty: false }, (cell, col) => {
        const h = (0, normalize_1.normalizeText)(asText(cell.value));
        const def = config_1.COLUMNS.find((c) => c.aliases.includes(h));
        if (def && !colIndex.has(def.key))
            colIndex.set(def.key, col);
    });
    // Cột "Công ty" chỉ có ở file master (1 file gồm giao dịch của nhiều khách)
    let congTyCol = 0;
    ws.getRow(headerRow).eachCell({ includeEmpty: false }, (cell, col) => {
        if (!congTyCol && (0, normalize_1.normalizeText)(asText(cell.value)) === 'cong ty')
            congTyCol = col;
    });
    const congTyOf = new Map();
    const missing = config_1.COLUMNS.filter((c) => c.key !== 'khoangCach' && !colIndex.has(c.key));
    if (missing.length) {
        throw new Error(`Thiếu cột: ${missing.map((c) => c.header).join(', ')}`);
    }
    const rows = [];
    for (let r = headerRow + 1; r <= ws.rowCount; r++) {
        const row = ws.getRow(r);
        const get = (k) => {
            const c = colIndex.get(k);
            return c ? row.getCell(c).value : null;
        };
        // Bỏ dòng hoàn toàn trống (không phải dòng dữ liệu)
        const isEmpty = config_1.COLUMNS.every((c) => asText(get(c.key)) === '');
        if (isEmpty)
            continue;
        // Dừng nếu gặp dòng "Tổng" (trường hợp file raw đã có dòng tổng)
        if ((0, normalize_1.normalizeText)(asText(get('stt'))) === 'tong')
            break;
        const sttRaw = unwrap(get('stt'));
        const rawRow = {
            stt: typeof sttRaw === 'number' ? sttRaw : sttRaw === null ? null : String(sttRaw),
            soThe: asText(get('soThe')),
            sanPham: asText(get('sanPham')),
            ngayGiaoDich: null,
            ngayDiThucTe: null,
            ngayHieuLuc: null,
            tenTrenThe: asText(get('tenTrenThe')),
            bienSoXe: asText(get('bienSoXe')),
            maNV: asText(get('maNV')), // giữ text để không mất số 0 đầu
            soTien: asMoney(get('soTien')),
            soGiaoDich: asText(get('soGiaoDich')),
            diemDon: asText(get('diemDon')),
            diemTra: asText(get('diemTra')),
            donViPhatSinh: asText(get('donViPhatSinh')),
            khoangCach: asNumberOrText(get('khoangCach')),
        };
        for (const k of DATE_KEYS)
            rawRow[k] = asDate(get(k));
        if (congTyCol)
            congTyOf.set(rawRow, asText(row.getCell(congTyCol).value).replace(/\s+/g, ' ').trim());
        rows.push(rawRow);
    }
    // Dòng 0đ (khởi tạo hệ thống, giao dịch huỷ…) không đưa vào bảng kê
    const giuLai = rows.filter((r) => (r.soTien ?? 0) !== 0);
    const zeroRows = rows.length - giuLai.length;
    const total = giuLai.reduce((s, r) => s + (r.soTien ?? 0), 0);
    // Danh tính khách lấy từ tên file: "Tên công ty_Kỳ" (XPAY) hoặc
    // "Mã hợp đồng_Tên công ty" (CMS). Mã là cụm số/chữ ở ngay đầu tên file.
    const { company: tenTuFile, period: kyTuFile } = (0, normalize_1.parseFileName)(fileName);
    const dauTenFile = /^([A-Za-z0-9]{3,12})[\s_-]+(.+)$/.exec(tenTuFile);
    // CMS luôn có khối tiêu đề phía trên bảng; file raw XPAY thì không
    const coTieuDeBangKe = Array.from({ length: headerRow - 1 }, (_, i) => (0, normalize_1.normalizeText)(textOfRow(ws, i + 1))).some((t) => t.includes('bang ke'));
    const cms = readCmsHeader(ws, headerRow);
    const laCms = headerRow > 1 && (coTieuDeBangKe || cms.period !== null);
    if (laCms) {
        return {
            fileName,
            source: 'CMS',
            // Ưu tiên dữ liệu đọc trong file, thiếu thì lùi về tên file
            companyFromFile: cms.name || dauTenFile?.[2] || tenTuFile,
            codeFromFile: cms.code || dauTenFile?.[1] || '',
            mstFromFile: cms.mst,
            addrFromFile: cms.addr,
            periodFromFile: cms.period ?? kyTuFile,
            rows: giuLai,
            zeroRows,
            total,
        };
    }
    // ---- File master: tách theo cột "Công ty", mỗi công ty thành 1 phần như 1 file raw riêng
    if (congTyCol) {
        const nhom = new Map();
        let noiBo = 0;
        for (const r of rows) {
            const ten = congTyOf.get(r) || '';
            // Chỉ bỏ giao dịch có đơn vị phát sinh là Cygnus (giao dịch khởi tạo / test); mọi công ty khác đều lập bảng kê
            if (/cygnus/i.test(r.donViPhatSinh)) {
                noiBo++;
                continue;
            }
            const { code, name } = splitCodeAndName(ten || '(Không ghi công ty)');
            const k = (0, normalize_1.normalizeText)(name);
            const g = nhom.get(k) ?? { name, code, rows: [], zero: 0 };
            if (!nhom.has(k))
                nhom.set(k, g);
            if (!g.code && code)
                g.code = code;
            if ((r.soTien ?? 0) === 0)
                g.zero++;
            else
                g.rows.push(r);
        }
        const kyOf = (rs) => {
            // Kỳ 26 → 25: lấy kỳ xuất hiện nhiều nhất theo ngày đi thực tế (thiếu thì ngày giao dịch)
            const dem = new Map();
            for (const r of rs) {
                const d = r.ngayDiThucTe instanceof Date ? r.ngayDiThucTe : r.ngayGiaoDich instanceof Date ? r.ngayGiaoDich : null;
                if (!d)
                    continue;
                const p = (0, parseBe_1.kyCuaNgay)({ y: d.getUTCFullYear(), m: d.getUTCMonth() + 1, d: d.getUTCDate() });
                const key = `${p.year}-${p.month}`;
                const cu = dem.get(key);
                if (cu)
                    cu.n++;
                else
                    dem.set(key, { p, n: 1 });
            }
            return [...dem.values()].sort((a, b) => b.n - a.n)[0]?.p ?? null;
        };
        const parts = [...nhom.values()]
            .filter((g) => g.rows.length)
            .sort((a, b) => a.name.localeCompare(b.name, 'vi'))
            .map((g) => ({
            fileName: `${fileName} › ${g.name}`,
            source: 'XPAY',
            companyFromFile: g.name,
            codeFromFile: g.code,
            mstFromFile: '',
            periodFromFile: kyOf(g.rows) ?? kyTuFile,
            rows: g.rows,
            zeroRows: g.zero,
            total: g.rows.reduce((s, r) => s + (r.soTien ?? 0), 0),
        }));
        return {
            fileName, source: 'XPAY', companyFromFile: '', codeFromFile: '', mstFromFile: '', periodFromFile: kyTuFile,
            rows: giuLai, zeroRows, total, parts, internalRows: noiBo,
        };
    }
    return {
        fileName,
        source: 'XPAY',
        companyFromFile: tenTuFile,
        codeFromFile: '',
        mstFromFile: '',
        periodFromFile: kyTuFile,
        rows: giuLai,
        zeroRows,
        total,
    };
}
});

/* ---------- buildStatement.ts ---------- */
def('buildStatement', (exports, require) => {
exports.outputNames = outputNames;
exports.buildStatement = buildStatement;
exports.buildChuaThe = buildChuaThe;
const config_1 = require("./config");
const normalize_1 = require("./normalize");
const discount_1 = require("./discount");
const FONT_TEXT = 'Arial';
const FONT_HEAD = 'Times New Roman';
const FONT_TITLE = 'Calibri';
const MONEY = '#,##0';
const DATE_FMT = 'dd/mm/yyyy hh:mm:ss';
const thin = { style: 'thin', color: { argb: 'FF000000' } };
const BORDER = { top: thin, left: thin, bottom: thin, right: thin };
const p2 = (n) => String(n).padStart(2, '0');
/** Ngày lưu dạng UTC → "dd/mm/yyyy" (thêm " hh:mm:ss" khi có giờ) */
const dateText = (d) => { const s = `${p2(d.getUTCDate())}/${p2(d.getUTCMonth() + 1)}/${d.getUTCFullYear()}`; const h = d.getUTCHours(), m = d.getUTCMinutes(), x = d.getUTCSeconds(); return h || m || x ? `${s} ${p2(h)}:${p2(m)}:${p2(x)}` : s; };
/**
 * Bố cục (khớp template "Trang tính1", đã bỏ dòng mô tả và Số SK).
 * Dòng 1–3 pháp nhân · 4 tiêu đề · 5 kỳ · 6 tên khách · 7 địa chỉ · 8 trống
 * · 9 tiêu đề cột · 10 trở đi là dữ liệu.
 * Mọi phần bên dưới (dòng Tổng, bảng tổng hợp, chữ ký) tự dịch theo 2 hằng số này.
 */
const HEADER_ROW = 9;
const FIRST_DATA_ROW = 10;
const LAST_COL = config_1.COLUMNS.length; // 15 = cột O
/** Các dòng trên bảng chi tiết (1–7) chỉ gộp B → M, không kéo sang cột Đơn vị phát sinh / Khoảng cách */
const HEAD_LAST_COL = 13; // cột M
function outputNames(customer, period) {
    const ten = customer.ten_cong_ty.trim();
    // Cú pháp tên file: mã hợp đồng_tên khách hàng. Chưa có mã hợp đồng thì lùi
    // về mã khách hàng, rồi tên viết tắt, rồi chỉ còn tên khách hàng.
    const ma = customer.ma_hop_dong?.trim() || customer.ma_khach_hang?.trim() || customer.ten_viet_tat?.trim() || '';
    return {
        fileName: `${(0, normalize_1.safeFileName)(ma ? `${ma}_${ten}` : ten)}.xlsx`,
        sheetName: (0, normalize_1.safeSheetName)(ma ? `${ma} - ${ten}` : ten),
        period: (0, normalize_1.periodLabel)(period),
    };
}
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
/** Dựng workbook bảng kê cho 1 khách hàng, trả về buffer .xlsx */
async function buildStatement(ExcelJSLib, { customer, period, rows, sources, discount: dsc }) {
    const { fileName, sheetName } = outputNames(customer, period);
    const wb = new ExcelJSLib.Workbook();
    wb.creator = 'Xperise – MLX';
    wb.created = new Date();
    const ws = wb.addWorksheet(sheetName, {
        pageSetup: {
            paperSize: 9, // A4
            orientation: 'landscape',
            fitToPage: true,
            fitToWidth: 1,
            fitToHeight: 0,
            margins: { left: 0.3, right: 0.3, top: 0.5, bottom: 0.5, header: 0.3, footer: 0.3 },
        },
        views: [{ showGridLines: false }],
    });
    ws.pageSetup.printTitlesRow = `${HEADER_ROW}:${HEADER_ROW}`;
    config_1.COLUMNS.forEach((c, i) => (ws.getColumn(i + 1).width = c.width));
    // ---- Khối pháp nhân phát hành (B1:M3) ----
    const headFont = { name: FONT_HEAD, size: 11 };
    [
        [1, config_1.ISSUER.name, true],
        [2, config_1.ISSUER.address, false],
        [3, `MST: ${config_1.ISSUER.mst}`, false],
    ].forEach(([r, text, bold]) => {
        ws.mergeCells(r, 2, r, HEAD_LAST_COL);
        const cell = ws.getCell(r, 2);
        cell.value = text;
        cell.font = { ...headFont, bold: bold };
    });
    // ---- Tiêu đề + kỳ + khách hàng (B4:M7) ----
    const centered = (r, text, font) => {
        ws.mergeCells(r, 2, r, HEAD_LAST_COL);
        const cell = ws.getCell(r, 2);
        cell.value = text;
        cell.font = font;
        cell.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true };
    };
    centered(4, config_1.STATEMENT_TITLE, { name: FONT_TITLE, size: 13, bold: true });
    ws.getRow(4).height = 22;
    centered(5, (0, normalize_1.periodRangeText)(period), { name: FONT_TITLE, size: 11 });
    centered(6, customer.ten_cong_ty.trim(), { name: FONT_TITLE, size: 11, bold: true });
    const addr = [customer.dia_chi?.trim(), customer.mst?.trim() ? `MST: ${customer.mst.trim()}` : '']
        .filter(Boolean)
        .join(' - ');
    centered(7, addr, { name: FONT_TITLE, size: 11 });
    // ---- Header bảng chi tiết ----
    const header = ws.getRow(HEADER_ROW);
    config_1.COLUMNS.forEach((c, i) => {
        const cell = header.getCell(i + 1);
        cell.value = c.header;
        cell.font = { name: FONT_TEXT, size: 11, bold: true };
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFC0C0C0' } };
        cell.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true };
        cell.border = BORDER;
    });
    header.height = 30;
    // ---- Dữ liệu: giữ nguyên thứ tự & toàn bộ dòng của file raw ----
    rows.forEach((r, idx) => {
        const row = ws.getRow(FIRST_DATA_ROW + idx);
        const values = {
            ...r,
            stt: idx + 1, // đánh số lại liên tục vì đã bỏ các dòng 0đ
        };
        config_1.COLUMNS.forEach((c, i) => {
            const cell = row.getCell(i + 1);
            const v = values[c.key];
            cell.value = (v === '' ? null : v);
            cell.font = { name: FONT_TEXT, size: 11 };
            cell.border = BORDER;
            cell.alignment = { vertical: 'middle' };
            if ((c.key === 'ngayDiThucTe' || c.key === 'ngayHieuLuc') && v != null && v !== '') {
                // Ngày đi thực tế, Ngày hiệu lực: ghi dạng Text như bảng kê CMS (dd/mm/yyyy, có giờ nếu file gốc có giờ)
                cell.value = v instanceof Date ? dateText(v) : String(v);
                cell.numFmt = '@';
                cell.alignment = { vertical: 'middle', horizontal: 'left' };
            }
            else if (v instanceof Date) {
                cell.numFmt = DATE_FMT;
                cell.alignment = { vertical: 'middle', horizontal: 'left' };
            }
            else if (c.key === 'soTien') {
                cell.numFmt = MONEY;
                cell.alignment = { vertical: 'middle', horizontal: 'right' };
            }
            else if (c.key === 'stt' || c.key === 'khoangCach') {
                cell.alignment = { vertical: 'middle', horizontal: 'right' };
            }
            else if (c.key === 'maNV' || c.key === 'soThe' || c.key === 'soGiaoDich') {
                cell.numFmt = '@'; // text: giữ số 0 đầu, tránh Excel đổi sang số khoa học
            }
        });
    });
    const lastDataRow = FIRST_DATA_ROW + Math.max(rows.length, 1) - 1;
    if (rows.length === 0) {
        config_1.COLUMNS.forEach((_, i) => (ws.getCell(FIRST_DATA_ROW, i + 1).border = BORDER));
    }
    const total = rows.reduce((s, r) => s + (r.soTien ?? 0), 0);
    // ---- Dòng Tổng ----
    const totalRow = lastDataRow + 1;
    const jCol = config_1.COLUMNS.findIndex((c) => c.key === 'soTien') + 1; // J
    const J = ws.getColumn(jCol).letter;
    ws.mergeCells(totalRow, 1, totalRow, jCol - 1);
    const tLabel = ws.getCell(totalRow, 1);
    tLabel.value = 'Tổng';
    tLabel.font = { name: FONT_TEXT, size: 11, bold: true };
    tLabel.alignment = { horizontal: 'center', vertical: 'middle' };
    const tCell = ws.getCell(totalRow, jCol);
    tCell.value = { formula: `SUM(${J}${FIRST_DATA_ROW}:${J}${lastDataRow})`, result: total };
    tCell.numFmt = MONEY;
    tCell.font = { name: FONT_TEXT, size: 11, bold: true };
    for (let c = 1; c <= LAST_COL; c++)
        ws.getCell(totalRow, c).border = BORDER;
    // ---- Bảng tổng hợp (nhãn G:H, giá trị I:J) ----
    const D = dsc ?? (0, discount_1.computeDiscount)(rows.map((r) => r.soTien ?? 0), null, 0); // khách chưa có loại CK: chiết khấu 0%
    const discount = D.discount;
    const beforeVat = Math.round((total - discount) / (1 + config_1.VAT_RATE));
    const vat = total - discount - beforeVat;
    const payable = beforeVat + vat;
    const s0 = totalRow + 2;
    const I = (n) => `I${s0 + n}`;
    const flat = D.rule.kind === 'FLAT' ? (D.rule.pct || 0) / 100 : null;
    const ckLabel = D.rule.kind === 'FLAT' ? `${String(+(D.rule.pct || 0).toFixed(3)).replace('.', ',')}%` : D.rule.kind === 'SGS' ? 'SGS – xem sheet Chiết khấu' : `${D.rule.kind === 'CK4' ? 'CK 4' : 'CK 5'} lũy tiến – xem sheet Chiết khấu`;
    const lines = [
        ['1. Cước phí taxi', { formula: `${J}${totalRow}`, result: total }, false],
        [`2. Số tiền chiết khấu (${ckLabel})`, flat != null ? { formula: `ROUND(${I(0)}*${flat},0)`, result: discount } : discount, false],
        ['3. Số tiền chưa bao gồm VAT', { formula: `ROUND((${I(0)}-${I(1)})/${1 + config_1.VAT_RATE},0)`, result: beforeVat }, false],
        [`4. Số tiền VAT (${config_1.VAT_RATE * 100}%)`, { formula: `${I(0)}-${I(1)}-${I(2)}`, result: vat }, false],
        ['5. Phí khác (Nếu có)', 0, false],
        ['6. Phí phát hành thẻ', 0, false],
        ['7. TỔNG SỐ TIỀN THANH TOÁN', { formula: `${I(2)}+${I(3)}+${I(4)}+${I(5)}`, result: payable }, true],
    ];
    lines.forEach(([label, value, bold], n) => {
        const r = s0 + n;
        ws.mergeCells(r, 7, r, 8);
        ws.mergeCells(r, 9, r, 10);
        const l = ws.getCell(r, 7);
        l.value = label;
        l.font = { name: FONT_TITLE, size: 11, bold };
        l.alignment = { horizontal: 'left', vertical: 'middle' };
        const v = ws.getCell(r, 9);
        v.value = value;
        v.numFmt = MONEY;
        v.font = { name: FONT_TITLE, size: 11, bold };
        v.alignment = { horizontal: 'right', vertical: 'middle' };
        [7, 8, 9, 10].forEach((c) => (ws.getCell(r, c).border = BORDER));
    });
    // ---- Chữ ký ----
    const sig = s0 + lines.length + 2;
    [
        [2, 3, 'Xác nhận của khách hàng'],
        [7, 8, 'Nhân viên quản lý'],
        [12, 13, 'Thủ trưởng đơn vị'],
    ].forEach(([c1, c2, text]) => {
        ws.mergeCells(sig, c1, sig, c2);
        const cell = ws.getCell(sig, c1);
        cell.value = text;
        cell.font = { name: FONT_TITLE, size: 11, bold: true };
        cell.alignment = { horizontal: 'center' };
        ws.mergeCells(sig + 1, c1, sig + 1, c2);
        const note = ws.getCell(sig + 1, c1);
        note.value = '(Ký, ghi rõ họ tên)';
        note.font = { name: FONT_TITLE, size: 10, italic: true };
        note.alignment = { horizontal: 'center' };
    });
    if (D.rule.kind !== 'FLAT' || sources?.length)
        addDiscountSheet(wb, customer, period, rows, sources, D);
    const buffer = (await wb.xlsx.writeBuffer());
    return { fileName, buffer, total, payable, discount };
}
/** Sheet "Chiết khấu": doanh số theo nguồn, bảng bậc CK 4 / CK 5 hoặc T700 · CK1 · CK2 của SGS */
function addDiscountSheet(wb, customer, period, rows, sources, D) {
    const ws = wb.addWorksheet('Chiết khấu', { views: [{ showGridLines: false }] });
    [26, 18, 16, 18, 20, 16, 18].forEach((w, i) => (ws.getColumn(i + 1).width = w));
    const F = (bold = false, size = 11) => ({ name: FONT_TITLE, size, bold });
    const put = (r, c, v, o = {}) => {
        const cell = ws.getCell(r, c);
        cell.value = v;
        cell.font = F(!!o.bold);
        if (o.money) {
            cell.numFmt = MONEY;
            cell.alignment = { horizontal: 'right' };
        }
        if (o.pct) {
            cell.numFmt = '0.0%';
            cell.alignment = { horizontal: 'right' };
        }
        if (o.border)
            cell.border = BORDER;
    };
    put(1, 1, 'DIỄN GIẢI CHIẾT KHẤU', { bold: true });
    ws.getCell(1, 1).font = F(true, 13);
    put(2, 1, customer.ten_cong_ty.trim());
    put(3, 1, (0, normalize_1.periodRangeText)(period));
    put(4, 1, `Loại CK: ${D.rule.label}${D.rule.kind === 'SGS' && D.rule.raw ? ` (bảng phân loại: ${D.rule.raw})` : ''}`, { bold: true });
    // doanh số theo nguồn — chiết khấu tính trên TỔNG, không tính riêng từng nguồn
    let r = 6;
    put(r, 1, 'Nguồn', { bold: true, border: true });
    put(r, 2, 'Số cuốc', { bold: true, border: true });
    put(r, 3, 'Số tiền', { bold: true, border: true });
    r++;
    const by = {};
    rows.forEach((x, i) => { const k = sources?.[i] === 'BE' ? 'Be' : sources?.[i] ?? 'Bảng kê'; const a = (by[k] = by[k] ?? [0, 0]); a[0]++; a[1] += x.soTien ?? 0; });
    for (const k of ['CMS', 'XPAY', 'Be', 'MCC', 'Bảng kê'])
        if (by[k]) {
            put(r, 1, k, { border: true });
            put(r, 2, by[k][0], { border: true });
            put(r, 3, by[k][1], { money: true, border: true });
            r++;
        }
    put(r, 1, 'Tổng doanh số (T)', { bold: true, border: true });
    put(r, 2, rows.length, { bold: true, border: true });
    put(r, 3, D.total, { bold: true, money: true, border: true });
    r += 2;
    if (D.tiers) {
        ['Phần còn lại', 'Độ rộng bậc', '% CK', 'Tiền CK'].forEach((h, i) => put(r, i + 1, h, { bold: true, border: true }));
        r++;
        for (const t of D.tiers) {
            put(r, 1, t.rest, { money: true, border: true });
            put(r, 2, t.width == null ? 'phần còn lại' : t.width, { money: t.width != null, border: true });
            put(r, 3, t.pct, { pct: true, border: true });
            put(r, 4, Math.round(t.amount), { money: true, border: true });
            r++;
        }
        put(r, 1, 'Tiền chiết khấu', { bold: true, border: true });
        put(r, 4, D.discount, { bold: true, money: true, border: true });
    }
    else if (D.rule.kind === 'SGS') {
        const L = [['T700 = tổng cuốc ≥ 700.000', D.t700 ?? 0], ['CK1 = T700 × 2%', D.ck1 ?? 0], ['T − CK1', D.total - (D.ck1 ?? 0)], ['CK2 = (T − CK1) × 8,5%', D.ck2 ?? 0], ['Tiền chiết khấu = CK1 + CK2', D.discount]];
        L.forEach(([k, v], i) => { put(r, 1, k, { bold: i === L.length - 1, border: true }); put(r, 3, i === 3 ? Math.round(v * 100) / 100 : v, { money: true, bold: i === L.length - 1, border: true }); r++; });
        r++;
        put(r, 1, `Các cuốc ≥ 700.000 (${n(D.trips700?.length)} cuốc)`, { bold: true });
        r++;
        ['Nguồn', 'Ngày đi', 'Số thẻ / người đi', 'Biển số', 'Số giao dịch', 'Số tiền'].forEach((h, i) => put(r, i + 1, h, { bold: true, border: true }));
        r++;
        for (const i of D.trips700 ?? []) {
            const x = rows[i];
            put(r, 1, sources?.[i] === 'BE' ? 'Be' : sources?.[i] ?? '', { border: true });
            put(r, 2, x.ngayDiThucTe ?? x.ngayGiaoDich ?? '', { border: true });
            if (x.ngayDiThucTe instanceof Date || x.ngayGiaoDich instanceof Date)
                ws.getCell(r, 2).numFmt = 'dd/mm/yyyy';
            put(r, 3, x.soThe || x.tenTrenThe, { border: true });
            put(r, 4, x.bienSoXe, { border: true });
            put(r, 5, x.soGiaoDich, { border: true });
            put(r, 6, x.soTien ?? 0, { money: true, border: true });
            r++;
        }
    }
    else {
        put(r, 1, `Tiền chiết khấu = T × ${String(+(D.rule.pct || 0).toFixed(3)).replace('.', ',')}%`, { bold: true, border: true });
        put(r, 3, D.discount, { bold: true, money: true, border: true });
    }
}
const n = (x) => new Intl.NumberFormat('vi-VN').format(x ?? 0);
});

/* ghi nhớ kết quả chuẩn hoá tên (hàm thuần): so khớp hàng trăm công ty với hàng nghìn khách không bị chậm */
{ const N = req('normalize'), f = N.companyKey, memo = new Map(); N.companyKey = (s) => { const k = s == null ? '' : String(s); let v = memo.get(k); if (v === undefined) { v = f(k); if (memo.size > 60000) memo.clear(); memo.set(k, v); } return v; }; }
const all = {}; ["config","normalize","matching","dupes","discount","aliases","loaiCk","parseBe","parseRaw","buildStatement"].forEach((m) => Object.assign(all, req(m)));
if (typeof window !== 'undefined') window.MlxCore = all; else module.exports = all;
})();
