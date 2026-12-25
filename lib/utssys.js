// Cấu hình tham số hợp đồng lên hệ thống của UTS: trang Admin (hạn mức tháng) và trang Beautiful (Điều khoản DN:
// kỳ & hoá đơn, phí dịch vụ, chiết khấu). Chỉ chạy ở máy chủ; trình duyệt không thấy tài khoản hay token.
//
// Nguồn: "Báo cáo luồng đăng nhập Admin" (POST /api/v1/user/session/new, mật khẩu băm MD5, token gửi thẳng không có Bearer),
// "API trang Corporate Sum & Corporate Detail" (GraphQL Corporate API), "Điều khoản doanh nghiệp API" và
// "Cập nhật API: chu kỳ bảng kê nửa tháng" (chat-bot /ledger/*). Tên trường Admin đối chiếu với xperise/Reconciliation
// (src/lib/uts/corporate-api.ts, đã gọi thật production 01/12/2026).
//
// Biến môi trường (Vercel):
//   UTS_SERVICE_EMAIL, UTS_SERVICE_PASSWORD  tài khoản dịch vụ có quyền admin (bắt buộc)
//   UTS_ACCOUNT_API_URL    mặc định https://api-prod.uts.network
//   UTS_CORPORATE_API_URL  mặc định https://api-corporate.uts.network/graphql/v1
//   UTS_LEDGER_API_URL     mặc định https://gw.uts.network/chat-bot (production, như trang beautiful.uts.network; gw-staging từ 25/12 là môi trường thử riêng)
import { createHash } from 'crypto';
import { MailError } from './mail.js';
import { sb } from './gate.js';

const ACC = () => (process.env.UTS_ACCOUNT_API_URL || 'https://api-prod.uts.network').replace(/\/$/, '');
const CORP = () => process.env.UTS_CORPORATE_API_URL || 'https://api-corporate.uts.network/graphql/v1';
const LEDGER = () => (process.env.UTS_LEDGER_API_URL || 'https://gw.uts.network/chat-bot').replace(/\/$/, '');
export const configured = () => !!(process.env.UTS_SERVICE_EMAIL && process.env.UTS_SERVICE_PASSWORD);
const host = (u) => { try { return new URL(u).host; } catch (e) { return u; } };

/* ---------------- phiên đăng nhập dịch vụ ----------------
   Một token dùng chung cho mọi máy chủ (Vercel chạy nhiều instance): lưu ở bảng svc_tokens (RLS, chỉ service role).
   Thứ tự: token trong bộ nhớ → token chung còn hạn → đăng nhập rồi ghi lại. Máy đăng nhập trả 429 thì chờ, đọc lại token chung
   (instance khác có thể vừa đăng nhập xong). Token bị từ chối (401/403) thì bỏ, nhưng nếu token chung đã là token khác thì dùng luôn. */
const TOKEN_KEY = 'uts_service';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let sess = null; // { token, exp }
async function sharedGet() {
  try { const rows = await sb('/rest/v1/svc_tokens?select=token,exp&name=eq.' + TOKEN_KEY); const r = rows && rows[0]; const exp = r && r.exp ? Date.parse(r.exp) : 0; return r && r.token && exp > Date.now() + 60000 ? { token: r.token, exp } : null; }
  catch (e) { return null; }
}
async function sharedPut(t) {
  try { await sb('/rest/v1/svc_tokens?on_conflict=name', { method: 'POST', headers: { prefer: 'resolution=merge-duplicates,return=minimal' }, body: JSON.stringify({ name: TOKEN_KEY, token: t.token, exp: new Date(t.exp).toISOString(), updated_at: new Date().toISOString() }) }); }
  catch (e) { /* không lưu được thì vẫn dùng token trong bộ nhớ */ }
}
async function login() {
  const email = process.env.UTS_SERVICE_EMAIL; const pass = process.env.UTS_SERVICE_PASSWORD;
  if (!email || !pass) throw new MailError('uts_sys_not_configured', 'Bản web chưa có tài khoản dịch vụ UTS (thiếu UTS_SERVICE_EMAIL, UTS_SERVICE_PASSWORD trên Vercel).', 503);
  const md5 = createHash('md5').update(pass).digest('hex');
  let r;
  try { r = await fetch(ACC() + '/api/v1/user/session/new', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email, password: md5 }), signal: AbortSignal.timeout(20000) }); }
  catch (e) { throw new MailError('uts_login_network', 'Không kết nối được máy chủ đăng nhập UTS (' + host(ACC()) + ').', 502); }
  const j = await r.json().catch(() => null);
  const token = j && (j.access_token || (j.data && j.data.access_token) || j.token || (j.data && j.data.token));
  if (r.status === 429) throw new MailError('uts_login_busy', 'Máy đăng nhập UTS đang giới hạn số lần đăng nhập. Thử lại sau ít phút.', 503);
  if (!r.ok || !token) {
    const code = j && ((j.error && (j.error.code || j.error)) || j.code || j.message);
    throw new MailError('uts_login_failed', 'Đăng nhập tài khoản dịch vụ UTS thất bại (HTTP ' + r.status + (code ? ', ' + String(typeof code === 'string' ? code : JSON.stringify(code)).slice(0, 80) : '') + '). Kiểm tra UTS_SERVICE_EMAIL, UTS_SERVICE_PASSWORD.', 502);
  }
  return { token, exp: Date.now() + 25 * 60000 }; // tài liệu: làm mới mỗi 25 phút
}
let pending = null; // một lần lấy token tại một thời điểm trong cùng instance
async function token(fresh) {
  const bad = fresh && sess ? sess.token : null;
  if (!fresh && sess && sess.exp > Date.now()) return sess.token;
  if (pending) return pending;
  pending = fetchToken(bad).finally(() => { pending = null; });
  return pending;
}
async function fetchToken(bad) {
  const shared = await sharedGet();
  if (shared && shared.token !== bad) { sess = shared; return sess.token; }
  for (let i = 0; i < 3; i++) {
    try { sess = await login(); await sharedPut(sess); return sess.token; }
    catch (e) {
      if (e.code !== 'uts_login_busy') throw e;
      await sleep(1500 * (i + 1));
      const again = await sharedGet(); if (again && again.token !== bad) { sess = again; return sess.token; }
      if (i === 2) throw e;
    }
  }
  throw new MailError('uts_login_busy', 'Máy đăng nhập UTS đang giới hạn số lần đăng nhập. Thử lại sau ít phút.', 503);
}

/* ---------------- Admin: Corporate API (GraphQL) ---------------- */
async function gql(query, variables) {
  for (let i = 0; i < 2; i++) {
    const t = await token(i > 0);
    let r;
    try { r = await fetch(CORP(), { method: 'POST', headers: { 'content-type': 'application/json', authorization: t }, body: JSON.stringify({ query, variables: variables || {} }), signal: AbortSignal.timeout(30000) }); }
    catch (e) { throw new MailError('uts_admin_network', 'Không kết nối được Corporate API của Admin (' + host(CORP()) + ').', 502); }
    const j = await r.json().catch(() => null);
    const denied = r.status === 401 || r.status === 403 || (j && j.reason === 'unauthorized');
    if (denied && i === 0) continue; // token(true) bỏ token vừa bị từ chối
    if (denied) throw new MailError('uts_admin_denied', 'Admin từ chối tài khoản dịch vụ (cần quyền admin).', 502);
    if (!r.ok) throw new MailError('uts_admin_http', 'Corporate API trả lỗi HTTP ' + r.status, 502);
    if (j && j.errors && j.errors.length) throw new MailError('uts_admin_error', 'Admin: ' + j.errors.map((e) => e.message).join('; ').slice(0, 400), 502);
    return (j && j.data) || {};
  }
  throw new MailError('uts_admin_denied', 'Admin: không xác thực được.', 502);
}

/* GraphQL literal (chưa biết tên kiểu input nên ghi thẳng giá trị vào câu lệnh) */
export function literal(x) {
  if (x === null || x === undefined) return 'null';
  if (Array.isArray(x)) return '[' + x.map(literal).join(', ') + ']';
  if (typeof x === 'object') return '{ ' + Object.entries(x).filter(([, v]) => v !== undefined).map(([k, v]) => { if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(k)) throw new Error('khoá không hợp lệ'); return k + ': ' + literal(v); }).join(', ') + ' }';
  if (typeof x === 'number') { if (!Number.isFinite(x)) throw new Error('Số không hợp lệ'); return String(x); }
  if (typeof x === 'boolean') return String(x);
  return JSON.stringify(String(x));
}
/* mutation trả kiểu chưa biết: thử chọn trường → __typename → không chọn (lỗi chọn trường xảy ra trước khi thực thi, không ghi gì) */
async function mutate(name, input, pick) {
  const tries = [...new Set([pick || '__typename', '__typename', ''])];
  for (let i = 0; i < tries.length; i++) {
    try { const d = await gql('mutation { r: ' + name + '(input: ' + literal(input) + ')' + (tries[i] ? ' { ' + tries[i] + ' }' : '') + ' }'); return d.r === undefined ? null : d.r; }
    catch (e) { const m = String(e.message || ''); if (!/must not have a selection|has no subfields|must have a selection|cannot query field/i.test(m) || i === tries.length - 1) throw e; }
  }
  return null;
}

const CORP_FIELDS = 'id display_name company_name company_tax_code status corporate_contract { id effective_date monthly_limit files { url name } }';
const num = (x) => { const n = Number(x); return x !== null && x !== undefined && x !== '' && Number.isFinite(n) ? n : null; };

export async function adminRead(cid) {
  const d = await gql('query($c: String!) { corporate(corporate_id: $c) { ' + CORP_FIELDS + ' corporate_credit { max_debt monthly_limit } corporate_reconcilliation { corporate_policy { name type } } } }', { c: cid });
  const c = d.corporate; if (!c) throw new MailError('uts_not_found', 'Không thấy doanh nghiệp ' + cid + ' trên Admin.', 404);
  const hd = c.corporate_contract || null; const cr = c.corporate_credit || null; const pol = (c.corporate_reconcilliation || {}).corporate_policy || null;
  return {
    id: String(c.id), name: c.company_name || c.display_name || '', display: c.display_name || '', taxCode: c.company_tax_code || '', status: c.status || '',
    contract: hd ? { id: hd.id != null ? String(hd.id) : null, effective_date: hd.effective_date, monthly_limit: num(hd.monthly_limit), files: (hd.files || []).map((f) => ({ url: f.url, name: f.name })) } : null,
    credit: cr ? { monthly_limit: num(cr.monthly_limit), max_debt: num(cr.max_debt) } : null,
    policy: pol ? { name: pol.name || '', type: pol.type || '' } : null
  };
}
export async function adminFind(q) {
  const d = await gql('query($q: String, $l: Int!) { corporates(limit: $l, search_value: $q) { id display_name company_name company_tax_code status } }', { q: q || null, l: 15 });
  return (d.corporates || []).map((c) => ({ id: String(c.id), name: c.company_name || '', display: c.display_name || '', taxCode: c.company_tax_code || '', status: c.status || '' }));
}
/* Hạn mức tháng = Contract Information › Monthly limit. Gửi lại số hợp đồng, ngày hiệu lực, file đang có để không mất. */
export async function adminSetLimit(cid, limit) {
  const a = await adminRead(cid);
  if (!a.contract || !a.contract.id) throw new MailError('uts_admin_no_contract', 'Doanh nghiệp chưa có hợp đồng trên Admin (Contract Information). Tạo hợp đồng trên Admin trước rồi đẩy hạn mức.', 409);
  const base = { id: a.contract.id, corporate_id: cid, monthly_limit: limit, files: a.contract.files };
  const ed = a.contract.effective_date; const ms = num(ed);
  const variants = [ed, ms != null ? new Date(ms < 1e12 ? ms * 1000 : ms).toISOString() : null, ms != null ? String(ed) : null].filter((v, i, arr) => v != null && arr.indexOf(v) === i);
  let last = null;
  for (const v of variants) {
    try { const r = await mutate('update_corporate_contract', Object.assign({}, base, { effective_date: v }), 'id monthly_limit'); return { before: a.contract.monthly_limit, result: r }; }
    catch (e) { last = e; if (!/effective_date|Expected type|Float|Int|String|Date/i.test(String(e.message))) throw e; }
  }
  throw last;
}

/* ---------------- Beautiful: chat-bot /ledger ---------------- */
async function ledger(path, opt) {
  for (let i = 0; i < 2; i++) {
    const t = await token(i > 0);
    let r;
    try { r = await fetch(LEDGER() + path, { method: (opt && opt.method) || 'GET', headers: { 'content-type': 'application/json', authorization: t }, body: opt && opt.body ? JSON.stringify(opt.body) : undefined, signal: AbortSignal.timeout(30000) }); }
    catch (e) { throw new MailError('uts_ledger_network', 'Không kết nối được API Điều khoản DN (' + host(LEDGER()) + ').', 502); }
    const j = await r.json().catch(() => null);
    if ((r.status === 401 || r.status === 403) && i === 0) continue;
    if (r.status === 401 || r.status === 403) throw new MailError('uts_ledger_denied', 'Beautiful từ chối tài khoản dịch vụ (cần is_admin).', 502);
    if (r.status === 404 && (!opt || !opt.method || opt.method === 'GET')) return null;
    if (!r.ok) { const m = j && j.message; throw new MailError('uts_ledger_error', 'Beautiful: ' + (Array.isArray(m) ? m.join('; ') : String(m || ('HTTP ' + r.status))).slice(0, 500), r.status === 400 ? 400 : 502); }
    return j;
  }
  throw new MailError('uts_ledger_denied', 'Beautiful: không xác thực được.', 502);
}
const enc = encodeURIComponent;
const pickVer = (rows) => { const a = (rows || []).slice().sort((x, y) => String(x.effectiveFrom).localeCompare(String(y.effectiveFrom))); return { current: a.find((x) => x.isCurrent) || null, latest: a[a.length - 1] || null, count: a.length }; };
export async function beautifulRead(cid) {
  const [terms, pricing] = await Promise.all([ledger('/ledger/corporate-terms?corporate_id=' + enc(cid)), ledger('/ledger/corporate-pricing?corporate_id=' + enc(cid))]);
  const t = pickVer(Array.isArray(terms) ? terms : []);
  const p = pricing || {}; const own = (rows) => (rows || []).filter((x) => !x.corporateId || x.corporateId === cid);
  return { terms: t, fees: pickVer(own(p.fees)), rebates: pickVer(own(p.rebates)), documents: own(p.documents) };
}
export async function beautifulPeriods(cid, from, to) { return ledger('/ledger/corporate-terms/' + enc(cid) + '/periods?from=' + enc(from) + '&to=' + enc(to)); }

const DAY = /^\d{4}-\d{2}-\d{2}$/;
export function checkTerms(t) {
  const e = [];
  if (!DAY.test(String(t.effective_from || ''))) e.push('Ngày hiệu lực kỳ & hoá đơn chưa đúng dạng');
  if (!(Number.isInteger(t.statement_day) && t.statement_day >= 1 && t.statement_day <= 31)) e.push('Ngày chốt kỳ phải từ 1 đến 31');
  if (!(Number.isInteger(t.invoice_days) && t.invoice_days >= 0)) e.push('Số ngày xuất hoá đơn phải ≥ 0');
  if (!(Number.isInteger(t.due_days) && t.due_days >= 0)) e.push('Số ngày hạn trả phải ≥ 0');
  if (!['monthly', 'half_month'].includes(t.statement_cycle)) e.push('Chu kỳ bảng kê không hợp lệ');
  return e;
}
export async function beautifulPush(cid, plan, by) {
  const steps = [];
  try { await pushSteps(cid, plan, by, steps); } catch (e) { steps.push({ step: steps.length ? 'pricing' : (plan.terms ? 'terms' : 'pricing'), ok: false, error: e.message, code: e.code }); }
  return steps;
}
async function pushSteps(cid, plan, by, steps) {
  if (plan.terms) {
    const t = plan.terms; const err = checkTerms(t); if (err.length) throw new MailError('bad_terms', err.join('; '), 400);
    const body = { corporate_id: cid, effective_from: t.effective_from, statement_day: t.statement_day, statement_cycle: t.statement_cycle, invoice_days: t.invoice_days, due_days: t.due_days, notes: t.notes || undefined, created_by: by };
    ['corporate_name', 'hotel_date_basis', 'flight_date_basis'].forEach((k) => { if (t[k]) body[k] = t[k]; });
    const r = await ledger('/ledger/corporate-terms', { method: 'POST', body });
    const warn = r && r.statementCycle && r.statementCycle !== t.statement_cycle ? 'Beautiful lưu chu kỳ ' + r.statementCycle + ' thay vì ' + t.statement_cycle + ' (máy chủ chưa cập nhật chu kỳ nửa tháng)' : null;
    steps.push({ step: 'terms', ok: true, id: r && r.id, warn });
  }
  if (plan.pricing && (plan.pricing.fees || plan.pricing.rebate_groups || (plan.pricing.documents || []).length)) {
    const p = plan.pricing;
    if ((p.fees || p.rebate_groups) && !DAY.test(String(p.effective_from || ''))) throw new MailError('bad_pricing', 'Thiếu ngày áp dụng phí / chiết khấu', 400);
    const body = { corporate_id: cid, effective_from: p.effective_from || undefined, fees: p.fees || undefined, rebate_groups: p.rebate_groups || undefined, documents: (p.documents || []).length ? p.documents : undefined, document_ids: (p.document_ids || []).length ? p.document_ids : undefined, notes: p.notes || undefined, created_by: by };
    const r = await ledger('/ledger/corporate-pricing', { method: 'POST', body });
    steps.push({ step: 'pricing', ok: true, fees: r && r.fees ? r.fees.id : null, rebates: r && r.rebates ? r.rebates.id : null, documents: ((r && r.documents) || []).map((x) => x.id) });
  }
}


/* ---------------- Gửi bảng kê qua email cho doanh nghiệp (notification-center) ----------------
   Tài liệu "Gửi bảng kê qua email cho doanh nghiệp": POST /corporate-emails/send, Bearer token tài khoản system admin,
   người nhận lấy theo corporate_id từ chat-bot (GET /ledger/corporate-emails). Biến tuỳ chọn UTS_NOTIF_API_URL. */
const NOTIF = () => (process.env.UTS_NOTIF_API_URL || 'https://notification-center.uts.network').replace(/\/$/, '');
export async function corporateEmails(cid) { return ledger('/ledger/corporate-emails?corporate_id=' + enc(cid)); }
const NOTIF_MSG = {
  corporate_emails_unavailable: 'Chưa đọc được email của doanh nghiệp từ hệ thống, chưa gửi gì. Thử lại sau.',
  file_store_failed: 'Hệ thống chưa lưu được file, chưa gửi gì. Thử lại sau.',
  statement_page_not_configured: 'API gửi email chưa cấu hình xong (trang xem bảng kê). Báo back-end.',
  chat_bot_not_configured: 'API gửi email chưa cấu hình xong (kết nối chat-bot). Báo back-end.',
  file_storage_not_configured: 'API gửi email chưa cấu hình xong (nơi lưu file). Báo back-end.',
  email_queue_failed: 'Hàng đợi email không xác nhận kịp, email vẫn có thể đã được gửi. Kiểm tra hộp thư trước khi gửi lại.'
};
/* body: { corporate_id, file_base64, date_from, date_to } → data { status, to, cc, bcc, url, link_expires_at } */
export async function sendStatementEmail(body) {
  // cập nhật 25/12 theo back-end: thêm corporate_name (≤1024), file_name (≤150), include_marketing
  const payload = { action: 'corporate_statement', template_name: 'corporate-statement', corporate_id: body.corporate_id, corporate_name: String(body.corporate_name || '').slice(0, 1024), file_name: String(body.file_name || '').slice(0, 150), date_from: body.date_from, date_to: body.date_to, include_marketing: body.include_marketing !== false, file_base64: body.file_base64 };
  for (let i = 0; i < 2; i++) {
    const t = await token(false); let r;
    /* token trần (đã thử 25/12: Bearer bị 403, token trần qua); bị 401/403 thì thử Bearer theo tài liệu */
    try { r = await fetch(NOTIF() + '/corporate-emails/send', { method: 'POST', headers: { 'content-type': 'application/json', authorization: i === 0 ? t : 'Bearer ' + t }, body: JSON.stringify(payload), signal: AbortSignal.timeout(55000) }); }
    catch (e) { throw new MailError('mail_api_unknown', 'API gửi email không trả lời, chưa rõ đã gửi hay chưa. Kiểm tra hộp thư trước khi gửi lại.', 504); }
    const j = await r.json().catch(() => null);
    if ((r.status === 401 || r.status === 403) && i === 0) continue;
    if (r.status === 202 || r.status === 200) return Object.assign({ http: r.status }, (j && j.data) || {});
    const code = j && typeof j.error === 'string' ? j.error : '';
    const detail = j && j.message ? (Array.isArray(j.message) ? j.message.join('; ') : String(j.message)) : '';
    if (r.status === 400 && /no main email/i.test(detail)) throw Object.assign(new MailError('no_main_email', 'Doanh nghiệp này chưa có email chính trên hệ thống nên chưa gửi gì. Cập nhật email của doanh nghiệp rồi gửi lại.', 400), { http: 400 });
    const msg = NOTIF_MSG[code] ? NOTIF_MSG[code] + (detail ? ' (' + detail + ')' : '') : (r.status === 403 ? 'Tài khoản dịch vụ không có quyền system admin để gửi email.' : r.status === 413 ? 'File quá lớn.' : 'API gửi email báo lỗi ' + r.status + (j && j.message ? ': ' + (Array.isArray(j.message) ? j.message.join('; ') : j.message) : ''));
    throw Object.assign(new MailError(code || 'mail_api_error', String(msg).slice(0, 400), r.status === 504 ? 504 : r.status >= 500 ? 502 : 400), { http: r.status });
  }
  throw new MailError('mail_api_denied', 'Tài khoản dịch vụ không có quyền system admin để gửi email.', 502);
}
