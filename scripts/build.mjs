// Dựng thư mục dist/ từ file artifact (giữ nguyên) + lớp thay thế runtime + cấu hình Supabase.
import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';

const url = process.env.SUPABASE_URL || '';
const anon = process.env.SUPABASE_ANON_KEY || '';
if (!url || !anon) console.warn('Cảnh báo: thiếu SUPABASE_URL hoặc SUPABASE_ANON_KEY, trang sẽ không đăng nhập được.');

rmSync('dist', { recursive: true, force: true });
mkdirSync('dist', { recursive: true });
cpSync('artifact', 'dist', { recursive: true });
cpSync('static', 'dist', { recursive: true });

writeFileSync('dist/config.js', 'window.HDBK_CONFIG=' + JSON.stringify({ supabaseUrl: url, supabaseAnonKey: anon }) + ';\n');

const marker = '<script src="https://cdnjs.cloudflare.com/ajax/libs/xlsx/';
let html = readFileSync('dist/index.html', 'utf8');
const inject = '<script src="/config.js"></script>\n<script src="/vendor/supabase.js"></script>\n<script src="/claude-shim.js"></script>\n';
if (html.includes(marker)) html = html.replace(marker, inject + marker);
else if (html.includes('<script src="core.js">')) html = html.replace('<script src="core.js">', inject + '<script src="core.js">');
else html = html.replace('</head>', inject + '</head>');
writeFileSync('dist/index.html', html);
console.log('Đã dựng dist/');
