// Worker thông báo: pg_cron gọi mỗi phút (cùng khoá bí mật với gate-worker).
// Sắp quá hạn → notifs; mời người mới được thêm vào vai trò bằng email; gửi email theo notifs + prefs. Xem lib/notif.js.
import { sb } from '../lib/gate.js';
import { runNotifs, testStepMails } from '../lib/notif.js';

export const config = { maxDuration: 60 };
const NAME = 'notif';

function authorized(req) {
  const want = process.env.GATE_WORKER_SECRET;
  if (!want) return false;
  const h = req.headers || {};
  return h['x-worker-secret'] === want || h.authorization === 'Bearer ' + want;
}

export default async function handler(req, res) {
  if (!authorized(req)) return res.status(401).json({ error: 'unauthorized' });
  if (!process.env.SUPABASE_SERVICE_ROLE_KEY && !process.env.SUPABASE_SECRET_KEY) return res.status(503).json({ error: 'missing service key' });
  let leased = false;
  const body = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : (req.body || {});
  if (body.test) {
    // thư thử email theo bước duyệt: {test:{to, wf, sid?, ctid?}} — chỉ gọi được bằng khoá worker
    try { const site = (process.env.SITE_URL || 'https://agentic-intelligent-os.vercel.app').replace(/\/$/, ''); return res.status(200).json({ test: await testStepMails(Object.assign({ origin: site }, body.test)) }); }
    catch (e) { return res.status(400).json({ error: String(e.message || e) }); }
  }
  try {
    leased = await sb('/rest/v1/rpc/worker_lease', { method: 'POST', body: JSON.stringify({ p_name: NAME, p_secs: 55 }) });
    if (!leased) return res.status(200).json({ skipped: 'busy' });
    const site = (process.env.SITE_URL || 'https://agentic-intelligent-os.vercel.app').replace(/\/$/, '');
    const t0 = Date.now();
    const out = await runNotifs({ origin: site });
    const result = Object.assign(out, { ms: Date.now() - t0 });
    await sb('/rest/v1/worker_state?name=eq.' + NAME, { method: 'PATCH', body: JSON.stringify({ lease_until: null, last_run: new Date().toISOString(), last_result: result }) });
    return res.status(200).json(result);
  } catch (e) {
    if (leased) await sb('/rest/v1/worker_state?name=eq.' + NAME, { method: 'PATCH', body: JSON.stringify({ lease_until: null, last_run: new Date().toISOString(), last_result: { error: String(e.message || e) } }) }).catch(() => {});
    return res.status(500).json({ error: String(e.message || e) });
  }
}
