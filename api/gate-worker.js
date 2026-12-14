// Worker máy chủ cho "Agent sàng lọc ở bước duyệt" và bước "Hai bước: agent duyệt → người duyệt".
// Supabase (pg_cron) gọi mỗi phút. Không có việc thì trả về ngay; có việc thì mở chính trang web
// trong Chromium chạy ngầm bằng tài khoản máy, để gateTick() của artifact tự rà soát như khi có người mở trang.
// Nhờ vậy logic sàng lọc vẫn chỉ nằm ở một chỗ (artifact/app.js), không phải viết lại ở máy chủ.
import { sb, findPending, botSession, storageKey, BOT_EMAIL } from '../lib/gate.js';

const NAME = 'gate';
const BUDGET_MS = 250000; // thời gian tối đa giữ trình duyệt trong một lần chạy
const sigOf = (list) => list.map((x) => x.kind + ':' + x.id + ':' + x.role + ':' + x.round).sort().join('|');

function authorized(req) {
  const want = process.env.GATE_WORKER_SECRET;
  if (!want) return false;
  const h = req.headers || {};
  return h['x-worker-secret'] === want || h.authorization === 'Bearer ' + want;
}

async function saveState(patch) {
  await sb('/rest/v1/worker_state?name=eq.' + NAME, { method: 'PATCH', body: JSON.stringify(patch) });
}

export default async function handler(req, res) {
  if (!authorized(req)) return res.status(401).json({ error: 'unauthorized' });
  if (!process.env.SUPABASE_SERVICE_ROLE_KEY && !process.env.SUPABASE_SECRET_KEY) return res.status(503).json({ error: 'missing service key' });
  const t0 = Date.now();
  let leased = false; let sig = null;
  try {
    leased = await sb('/rest/v1/rpc/worker_lease', { method: 'POST', body: JSON.stringify({ p_name: NAME, p_secs: 290 }) });
    if (!leased) return res.status(200).json({ skipped: 'busy' });

    const probe = /[?&]probe=1\b/.test(req.url || '');
    const before = probe ? [] : await findPending();
    // trang có gateTick sẽ gọi AI lặp lại cho các bảng kê này (xem lib/gate.js): không mở trình duyệt, ghi lại để biết
    if (!probe && before.conflicts && before.conflicts.length) {
      const result = { pending: before.length, done: 0, conflict: before.conflicts, note: 'Bước bật cả Agent sàng lọc và Hai bước: tạm không chạy' };
      await saveState({ lease_until: null, last_run: new Date().toISOString(), last_result: result });
      return res.status(200).json(result);
    }
    if (!before.length && !probe) { await saveState({ lease_until: null }); return res.status(200).json({ pending: 0 }); }
    sig = sigOf(before);
    const st = (await sb('/rest/v1/worker_state?select=*&name=eq.' + NAME))[0] || {};
    // cùng một danh sách việc mà lần trước không tiến triển: chờ 10 phút rồi thử lại, khỏi mở trình duyệt mỗi phút
    if (!probe && st.last_sig === sig && st.last_result && st.last_result.done === 0 && st.last_run && Date.now() - Date.parse(st.last_run) < 600000) {
      await saveState({ lease_until: null });
      return res.status(200).json({ pending: before.length, skipped: 'no progress last run, backing off' });
    }

    const { session } = await botSession();
    const site = (process.env.SITE_URL || 'https://agentic-intelligent-os.vercel.app').replace(/\/$/, '');
    const chromium = (await import('@sparticuz/chromium')).default;
    const puppeteer = (await import('puppeteer-core')).default;
    const browser = await puppeteer.launch({ args: chromium.args, executablePath: await chromium.executablePath(), headless: true, protocolTimeout: 240000, defaultViewport: { width: 1360, height: 900 } });
    const errors = [];
    let after = before;
    try {
      const page = await browser.newPage();
      page.on('pageerror', (e) => errors.push(String(e && e.message || e).slice(0, 300)));
      await page.evaluateOnNewDocument((origin, key, val) => {
        if (location.origin === origin) { try { localStorage.setItem(key, val); } catch (e) {} }
        window.__HDBK_WORKER = true;
      }, site, storageKey(), JSON.stringify(session));
      await page.goto(site + '/#home', { waitUntil: 'domcontentloaded', timeout: 60000 });
      if (probe) {
        await page.waitForFunction(() => { const h = document.querySelector('#view h1'); return h && !/Đang tải/.test(h.textContent); }, { timeout: 60000 }).catch(() => {});
        const info = await page.evaluate(async () => { const s = window.__sb ? (await window.__sb.auth.getSession()).data.session : null; return { h1: (document.querySelector('#view h1') || {}).textContent || '', user: s && s.user && s.user.email, nav: [...document.querySelectorAll('#side .nav')].length }; });
        await saveState({ lease_until: null });
        return res.status(200).json({ probe: true, ...info, errors: errors.slice(0, 5), ms: Date.now() - t0 });
      }
      await page.waitForFunction(() => { const h = document.querySelector('#view h1'); return h && !/Đang tải/.test(h.textContent); }, { timeout: 60000 }).catch(() => {});
      // "Hai bước: agent duyệt → người duyệt": làm như trình duyệt của người vừa duyệt (autoAgentApprove → A.review).
      // Mở bảng kê (#st-<id>) để app tải dòng, rồi bấm nút thao tác "review" ẩn qua bộ xử lý data-a chung của app.
      for (const x of before.filter((y) => y.kind === 'rv')) {
        if (Date.now() - t0 > BUDGET_MS - 30000) break;
        const lines = page.waitForResponse((r) => r.url().includes('collection=eq.stlines'), { timeout: 30000 }).catch(() => null);
        await page.evaluate((id) => { location.hash = '#st-' + id; }, x.id);
        await lines; await new Promise((r) => setTimeout(r, 1500));
        const ai = page.waitForRequest((r) => r.url().includes('/api/sample') && r.method() === 'POST', { timeout: 15000 }).then(() => true).catch(() => false);
        await page.evaluate((id, role) => {
          const b = document.createElement('button'); b.hidden = true; b.dataset.a = 'review'; b.dataset.id = id; b.dataset.r = role;
          document.body.appendChild(b); b.click(); b.remove();
        }, x.id, x.role);
        if (!(await ai)) { errors.push('rv ' + x.id + ': agent không bắt đầu duyệt'); continue; }
        while (Date.now() - t0 < BUDGET_MS) { // chờ kết luận của agent được lưu
          await new Promise((r) => setTimeout(r, 5000));
          if (!(await findPending()).some((y) => y.kind === 'rv' && y.id === x.id && y.round === x.round)) break;
        }
      }
      // gateTick chạy khi dữ liệu đổi và mỗi 20 giây; chờ tới khi danh sách ban đầu xử lý xong hoặc hết giờ
      const ids = new Set(before.filter((x) => x.kind !== 'rv').map((x) => x.kind + ':' + x.id + ':' + x.round));
      if (!ids.size) after = await findPending();
      while (ids.size && Date.now() - t0 < BUDGET_MS) {
        await new Promise((r) => setTimeout(r, 10000));
        after = await findPending();
        if (!after.some((x) => ids.has(x.kind + ':' + x.id + ':' + x.round))) break;
      }
    } finally { await browser.close().catch(() => {}); }

    const left = new Set(after.map((x) => x.kind + ':' + x.id + ':' + x.round));
    const done = before.filter((x) => !left.has(x.kind + ':' + x.id + ':' + x.round)).length;
    const result = { pending: before.length, done, left: after.length, errors: errors.slice(0, 5), ms: Date.now() - t0, bot: BOT_EMAIL };
    await saveState({ lease_until: null, last_sig: sig, last_run: new Date().toISOString(), last_result: result });
    return res.status(200).json(result);
  } catch (e) {
    if (leased) await saveState({ lease_until: null, last_run: new Date().toISOString(), last_result: { error: String(e.message || e), done: 0 }, ...(sig ? { last_sig: sig } : {}) }).catch(() => {});
    return res.status(500).json({ error: String(e.message || e) });
  }
}
