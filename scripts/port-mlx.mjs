// Sinh artifact/mlx-core.js từ mã nguồn gốc của tab MLX (repo xperise/Reconciliation, src/lib/mlx).
// Chỉ bỏ kiểu TypeScript, không đổi rule. Dùng: node scripts/port-mlx.mjs <đường dẫn repo Reconciliation> (cần gói typescript).
import { readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
const src = process.argv[2]; if (!src) { console.error('Thiếu đường dẫn repo Reconciliation'); process.exit(1); }
const ts = createRequire(process.cwd() + '/')('typescript');
const MODS = ['config', 'normalize', 'matching', 'dupes', 'discount', 'aliases', 'loaiCk', 'parseBe', 'parseRaw', 'buildStatement'];
let out = '/* TỰ SINH bằng scripts/port-mlx.mjs từ xperise/Reconciliation src/lib/mlx. KHÔNG SỬA TAY: rule bảng kê MLX phải giống bản gốc. Phần MCC sửa ở scripts/mlx-mcc.js.\n   Phần đọc/ghi Supabase của bản gốc bị chặn ở đây; dữ liệu do mlx.js cấp. */\n(function () {\n\'use strict\';\nconst M = {}, D = {};\nconst def = (n, f) => { D[n] = f; };\nconst req = (n) => { n = n.replace(\'./\', \'\'); if (!M[n]) { M[n] = {}; D[n](M[n], req); } return M[n]; };\n'
  + "def('supabase', (exports) => { exports.getSupabase = () => { throw new Error('mlx-core không kết nối kho dữ liệu'); }; });\n";
for (const m of MODS) {
  const js = ts.transpileModule(readFileSync(`${src}/src/lib/mlx/${m}.ts`, 'utf8'), { compilerOptions: { target: 'ES2020', module: 'CommonJS', removeComments: false } }).outputText
    .replace(/^"use strict";\n/, '').replace(/^Object\.defineProperty\(exports, "__esModule".*\n/m, '');
  out += `\n/* ---------- ${m}.ts ---------- */\ndef('${m}', (exports, require) => {\n${js}});\n`;
}
out += `
/* ghi nhớ kết quả chuẩn hoá tên (hàm thuần): so khớp hàng trăm công ty với hàng nghìn khách không bị chậm */
{ const N = req('normalize'), f = N.companyKey, memo = new Map(); N.companyKey = (s) => { const k = s == null ? '' : String(s); let v = memo.get(k); if (v === undefined) { v = f(k); if (memo.size > 60000) memo.clear(); memo.set(k, v); } return v; }; }
const all = {}; ${JSON.stringify(MODS)}.forEach((m) => Object.assign(all, req(m)));
if (typeof window !== 'undefined') window.MlxCore = all; else module.exports = all;
})();
`;
// phần MCC: chèn thêm, không đụng rule bản gốc
const [, mccDoc, mccXuat] = readFileSync('scripts/mlx-mcc.js', 'utf8').split(/\/\*@(?:parseRaw|buildStatement)\*\/\n/);
const chen = (moc, moi) => { if (out.split(moc).length !== 2) { console.error('Bản gốc đã đổi, không tìm thấy chỗ chèn MCC:', moc); process.exit(1); } out = out.replace(moc, () => moi); };
const M1 = '/**\n * Đọc 1 file Excel tải lên', M2 = '    // Tìm sheet + dòng header có "STT"', M3 = 'exports.buildStatement = buildStatement;\n', M4 = '/** Dựng workbook bảng kê cho 1 khách hàng', M5 = "['CMS', 'XPAY', 'Be', 'Bảng kê']";
chen(M1, mccDoc + M1); chen(M2, '    const mcc = timMcc(wb);\n    if (mcc) return docMcc(fileName, mcc);\n' + M2); chen(M3, M3 + 'exports.buildChuaThe = buildChuaThe;\n'); chen(M4, mccXuat + M4); chen(M5, "['CMS', 'XPAY', 'Be', 'MCC', 'Bảng kê']");
writeFileSync('artifact/mlx-core.js', out); console.log('Đã ghi artifact/mlx-core.js', out.length);
