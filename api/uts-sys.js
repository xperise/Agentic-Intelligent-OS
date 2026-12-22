// /api/uts-sys — cấu hình tham số hợp đồng lên Admin (hạn mức tháng) và Beautiful (Điều khoản DN). Xem lib/utssys.js.
// action: status | find | read | periods | log (mọi người đã đăng nhập) · push (người thiết lập workflow của hợp đồng, hoặc quản trị trang).
// Mỗi lần đẩy ghi bảng uts_push_log (chỉ service role đọc/ghi).
import { MailError, authUser } from '../lib/mail.js';
import { sb } from '../lib/gate.js';
import { configured, adminRead, adminFind, adminSetLimit, beautifulRead, beautifulPeriods, beautifulPush, taxiTransactions } from '../lib/utssys.js';

export const config = { maxDuration: 60 };
const enc = encodeURIComponent;
const CID = /^[A-Za-z0-9_-]{6,64}$/;
const low = (e) => String(e || '').trim().toLowerCase();

function workerOk(req) {
  const want = process.env.GATE_WORKER_SECRET; const h = req.headers || {};
  return !!want && h['x-worker-secret'] === want;
}
async function docOf(path) { const rows = await sb('/rest/v1/docs?select=data&path=eq.' + enc(path)); return rows && rows[0] ? rows[0].data || {} : null; }
async function canPush(u, ctId) {
  const ct = await docOf('contracts/' + ctId); if (!ct) throw new MailError('not_found', 'Không thấy hợp đồng.', 404);
  if (u.isAdmin) return ct;
  const wf = ct.wf ? await docOf('workflows/' + ct.wf) : null;
  const ok = wf && (wf.createdBy === u.profileId || (wf.admins || []).includes(u.profileId) || (wf.adminEmails || []).some((e) => low(e) === low(u.email)));
  if (!ok) throw new MailError('forbidden', 'Chỉ người thiết lập workflow của hợp đồng mới được đẩy cấu hình lên hệ thống.', 403);
  return ct;
}
const settle = async (f) => { try { return { ok: true, data: await f() }; } catch (e) { return { ok: false, error: e.message, code: e.code || 'error' }; } };

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Chỉ nhận POST' });
  const b = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : (req.body || {});
  const action = String(b.action || '');
  try {
    const worker = workerOk(req) && ['status', 'find', 'read', 'periods', 'taxi'].includes(action);
    const u = worker ? null : await authUser(req);
    if (!worker && !u) throw new MailError('unauthenticated', 'Cần đăng nhập.', 401);
    if (action === 'status') return res.status(200).json({ configured: configured() });
    const cid = String(b.corporate_id || '').trim();
    if (['read', 'periods', 'push'].includes(action) && !CID.test(cid)) throw new MailError('bad_corporate', 'Mã doanh nghiệp (corporate_id) không hợp lệ.', 400);

    if (action === 'find') {
      const q = String(b.q || '').trim().slice(0, 80); if (!q) throw new MailError('bad_query', 'Nhập tên hoặc mã số thuế để tìm.', 400);
      return res.status(200).json({ rows: await adminFind(q) });
    }
    if (action === 'read') {
      const [admin, beautiful] = await Promise.all([settle(() => adminRead(cid)), settle(() => beautifulRead(cid))]);
      return res.status(200).json({ at: new Date().toISOString(), corporate_id: cid, admin, beautiful });
    }
    if (action === 'periods') {
      const ok = (s) => /^\d{4}-\d{2}-\d{2}$/.test(String(s || ''));
      if (!ok(b.from) || !ok(b.to)) throw new MailError('bad_range', 'Cần from, to dạng YYYY-MM-DD.', 400);
      return res.status(200).json({ rows: (await beautifulPeriods(cid, b.from, b.to)) || [] });
    }
    if (action === 'taxi') {
      /* Bảng kê taxi XPay như trang Beautiful (chỉ đọc). Trả tổng theo doanh nghiệp; kèm dòng chi tiết khi lọc một doanh nghiệp */
      const ok = (s) => /^\d{4}-\d{2}-\d{2}$/.test(String(s || ''));
      if (!ok(b.from) || !ok(b.to)) throw new MailError('bad_range', 'Cần from, to dạng YYYY-MM-DD.', 400);
      const days = (Date.parse(b.to) - Date.parse(b.from)) / 864e5; if (days < 0 || days > 62) throw new MailError('bad_range', 'Tối đa 62 ngày mỗi lần.', 400);
      const { rows, pages, more } = await taxiTransactions(b.from, b.to);
      const want = String(b.corporate_id || ''); const n = (x) => Number(x) || 0; const by = {}; const tot = { rows: 0, fare: 0, sub_fee: 0, amount: 0, refunded: 0, net: 0 };
      rows.forEach((r) => { const k = r.corporate_id || ''; const g = by[k] || (by[k] = { corporate_id: k, rows: 0, fare: 0, sub_fee: 0, amount: 0, refunded: 0, net: 0, merchants: {}, data_status: {} });
        [g, tot].forEach((x) => { x.rows++; x.fare += n(r.fare); x.sub_fee += n(r.sub_fee); x.amount += n(r.amount); x.refunded += n(r.refunded_amount); x.net += n(r.net_amount); });
        g.merchants[r.merchant_name || ''] = (g.merchants[r.merchant_name || ''] || 0) + 1; g.data_status[r.data_status || ''] = (g.data_status[r.data_status || ''] || 0) + 1; });
      const pick = want ? rows.filter((r) => r.corporate_id === want).slice(0, 500) : [];
      return res.status(200).json({ from: b.from, to: b.to, pages, more, totals: tot, by_corporate: Object.values(by).sort((x, y) => y.amount - x.amount), fields: rows[0] ? Object.keys(rows[0]) : [], rows: pick });
    }
    if (action === 'log') {
      const ct = String(b.ct || ''); if (!/^[A-Za-z0-9_-]{4,40}$/.test(ct)) throw new MailError('bad_ct', 'Thiếu hợp đồng.', 400);
      const rows = await sb('/rest/v1/uts_push_log?select=at,by_email,target,ok,steps,error,corporate_id&ct=eq.' + enc(ct) + '&order=at.desc&limit=10');
      return res.status(200).json({ rows: rows || [] });
    }
    if (action === 'push') {
      const target = String(b.target || '');
      if (!['admin', 'beautiful'].includes(target)) throw new MailError('bad_target', 'Chọn Admin hoặc Beautiful.', 400);
      const ctId = String(b.ct || ''); const ct = await canPush(u, ctId);
      let steps = []; let error = null;
      if (target === 'admin') {
        const lim = Number(b.admin && b.admin.monthly_limit);
        if (!(Number.isFinite(lim) && lim > 0 && Math.round(lim) === lim)) throw new MailError('bad_limit', 'Hạn mức tháng phải là số nguyên dương (VND).', 400);
        try { const r = await adminSetLimit(cid, lim); steps.push({ step: 'admin_limit', ok: true, before: r.before, after: lim }); }
        catch (e) { error = e.message; steps.push({ step: 'admin_limit', ok: false, error: e.message, code: e.code }); }
      } else {
        steps = await beautifulPush(cid, { terms: b.terms || null, pricing: b.pricing || null }, u.email || 'agentic-intelligent-os');
        const bad = steps.find((s) => !s.ok); if (bad) error = bad.error;
        if (!steps.length) throw new MailError('nothing', 'Không có gì để đẩy.', 400);
      }
      await sb('/rest/v1/uts_push_log', { method: 'POST', headers: { prefer: 'return=minimal' }, body: JSON.stringify({ by_profile: u.profileId || null, by_email: u.email || null, wf: ct.wf || null, ct: ctId, corporate_id: cid, target, ok: !error, steps, error }) }).catch(() => {});
      return res.status(200).json({ ok: !error, steps, error });
    }
    throw new MailError('bad_action', 'Thao tác không hỗ trợ: ' + action, 400);
  } catch (e) {
    return res.status(e.status || 500).json({ code: e.code || 'uts_sys_error', error: e.message || 'Lỗi' });
  }
}
