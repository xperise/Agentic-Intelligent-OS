/* Lớp thay thế runtime của Claude artifact cho bản web chạy thật.
   Cung cấp window.claude.use('db' | 'user' | 'sample' | 'assets' | 'downloads')
   với cùng giao diện mà app.js đang dùng, nhưng chạy trên Supabase (dữ liệu, đăng nhập, file)
   và /api/sample (gọi Claude qua Anthropic API, khoá API nằm ở máy chủ Vercel).
   File app.js, core.js của artifact giữ nguyên, không sửa. */
(function () {
  'use strict';
  const CFG = window.HDBK_CONFIG || {};
  if (!window.supabase || !CFG.supabaseUrl || !CFG.supabaseAnonKey) {
    console.error('Thiếu cấu hình Supabase (SUPABASE_URL, SUPABASE_ANON_KEY).');
    return;
  }
  const sb = window.supabase.createClient(CFG.supabaseUrl, CFG.supabaseAnonKey, {
    // implicit: link đăng nhập mở được trên thiết bị khác với nơi bấm gửi (cần cho lời mời)
    auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, flowType: 'implicit' }
  });
  window.__sb = sb;
  const BUCKET = 'assets';
  const uuid = () => (crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2));
  const err = (code, message) => Object.assign(new Error(message || code), { code });

  /* ================= đăng nhập ================= */
  let session = null;
  let profile = null;
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  // Link quên mật khẩu đưa về với #...type=recovery: nhớ lại trước khi thư viện xoá hash
  const AUTH_HASH = new URLSearchParams(String(location.hash || '').replace(/^#/, ''));
  const IS_RECOVERY = AUTH_HASH.get('type') === 'recovery';

  const UI = {
    input: 'min-height:40px;padding:8px 12px;border:1px solid #cfd3d9;border-radius:10px;font:inherit;font-weight:400',
    label: 'display:flex;flex-direction:column;gap:6px;font-weight:600;font-size:14px',
    btn: 'min-height:42px;border:0;border-radius:10px;background:#0f766e;color:#fff;font:600 14px Inter,system-ui,sans-serif;cursor:pointer',
    link: 'border:0;background:none;padding:0;color:#0f766e;font:500 13px Inter,system-ui,sans-serif;cursor:pointer;text-align:left',
    card: 'width:min(420px,100%);background:#fff;border:1px solid #e3e5e8;border-radius:20px;padding:28px;display:flex;flex-direction:column;gap:14px'
  };
  const viErr = (e) => {
    const m = String((e && e.message) || e || '');
    if (/invalid login credentials/i.test(m)) return 'Email hoặc mật khẩu chưa đúng. Nếu chưa đặt mật khẩu, chọn "Nhận link đăng nhập qua email".';
    if (/rate limit|Đợi 1 phút|tối đa .* email|nhiều email/i.test(m)) return m.indexOf('rate limit') < 0 ? m :  'Hệ thống đang tạm giới hạn số email gửi đi. Thử lại sau ít phút, hoặc đăng nhập bằng mật khẩu nếu đã đặt.';
    if (/password should be at least|weak/i.test(m)) return 'Mật khẩu quá yếu: cần ít nhất 8 ký tự.';
    if (/same.*password|different from the old/i.test(m)) return 'Mật khẩu mới phải khác mật khẩu cũ.';
    if (/email not confirmed/i.test(m)) return 'Email chưa được xác nhận. Chọn "Nhận link đăng nhập qua email".';
    return m;
  };
  const red = (t) => '<span style="color:#b42318">' + esc(t) + '</span>';


  // gọi /api/mail (gửi qua địa chỉ email của công ty). Trả { fallback: true } khi chưa cấu hình.
  async function mailApi(action, body, auth) {
    const headers = { 'content-type': 'application/json' };
    if (auth) { const { data } = await sb.auth.getSession(); if (data.session) headers.authorization = 'Bearer ' + data.session.access_token; }
    let r;
    try { r = await window.fetch('/api/mail?action=' + action, { method: 'POST', headers, body: JSON.stringify(body || {}) }); }
    catch (e) { throw err('network', 'Không kết nối được máy chủ gửi email.'); }
    if (r.status === 413) throw err('too_large', 'File bảng kê quá lớn để gửi qua hệ thống (giới hạn khoảng 4 MB).');
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw err(j.code || 'mail_error', j.error || ('Lỗi gửi email (' + r.status + ')'));
    return j;
  }
  // lỗi do người dùng (gửi dồn, email sai) thì báo; lỗi máy chủ / cấu hình thì quay về email mặc định của Supabase
  const USER_ERR = ['rate_limited', 'too_soon', 'too_many', 'bad_email'];
  async function sendAuthLink(email, kind, name) {
    try {
      const j = await mailApi('auth-link', { email, kind, name });
      if (!j.fallback) return null;
    } catch (e) { if (USER_ERR.includes(e.code)) return e; console.warn('mail api, dùng email Supabase', e.message); }
    const { error } = kind === 'recovery'
      ? await sb.auth.resetPasswordForEmail(email, { redirectTo: location.origin + '/' })
      : await sb.auth.signInWithOtp({ email, options: { emailRedirectTo: location.origin + '/', data: name ? { name } : undefined } });
    return error;
  }

  function loginScreen() {
    return new Promise((resolve) => {
      const el = document.createElement('div');
      el.id = 'hdbk-login';
      el.style.cssText = 'position:fixed;inset:0;z-index:100;display:grid;place-items:center;padding:16px;background:var(--color-canvas-secondary,#f4f5f7);font-family:Inter,system-ui,sans-serif';
      document.body.appendChild(el);
      let mode = 'password'; // password | link | forgot
      let note = '';
      if (AUTH_HASH.get('error_description') || AUTH_HASH.get('error_code')) {
        note = red(AUTH_HASH.get('error_code') === 'otp_expired' ? 'Link đã hết hạn hoặc đã dùng rồi. Đăng nhập bằng mật khẩu, hoặc nhận link mới.' : 'Đăng nhập chưa được: ' + (AUTH_HASH.get('error_description') || AUTH_HASH.get('error_code')));
        try { history.replaceState(null, '', location.pathname); } catch (e) { /* bỏ qua */ }
      }
      const paint = () => {
        const email = (el.querySelector('[name=email]') || {}).value || '';
        const intro = mode === 'password' ? 'Đăng nhập bằng email và mật khẩu.'
          : mode === 'link' ? 'Lần đầu vào trang hoặc chưa đặt mật khẩu: nhập email để nhận link đăng nhập. Vào xong bạn đặt mật khẩu cho lần sau.'
          : 'Nhập email, chúng tôi gửi link để bạn đặt mật khẩu mới.';
        el.innerHTML = '<form style="' + UI.card + '">'
          + '<div style="font:700 24px/32px Merriweather,serif;letter-spacing:-.02em">Hợp đồng &amp; Bảng kê</div>'
          + '<p style="margin:0;color:#5d6470;font-size:14px;line-height:22px">' + intro + '</p>'
          + '<label style="' + UI.label + '">Email<input name="email" type="email" required autocomplete="email" value="' + esc(email) + '" style="' + UI.input + '"></label>'
          + (mode === 'password' ? '<label style="' + UI.label + '">Mật khẩu<input name="password" type="password" required autocomplete="current-password" style="' + UI.input + '"></label>' : '')
          + (mode === 'link' ? '<label style="' + UI.label + '">Họ tên <span style="font-weight:400;color:#5d6470;font-size:12px">(chỉ cần lần đầu)</span><input name="name" type="text" autocomplete="name" style="' + UI.input + '"></label>' : '')
          + '<button type="submit" style="' + UI.btn + '">' + (mode === 'password' ? 'Đăng nhập' : mode === 'link' ? 'Gửi link đăng nhập' : 'Gửi link đặt lại mật khẩu') + '</button>'
          + '<div data-msg style="font-size:13px;line-height:20px;color:#5d6470">' + note + '</div>'
          + '<div style="display:flex;flex-direction:column;gap:8px;border-top:1px solid #eceef1;padding-top:12px">'
          + (mode !== 'password' ? '<button type="button" data-mode="password" style="' + UI.link + '">Đăng nhập bằng mật khẩu</button>' : '')
          + (mode !== 'link' ? '<button type="button" data-mode="link" style="' + UI.link + '">Lần đầu vào / chưa có mật khẩu? Nhận link đăng nhập qua email</button>' : '')
          + (mode !== 'forgot' ? '<button type="button" data-mode="forgot" style="' + UI.link + '">Quên mật khẩu?</button>' : '')
          + '</div></form>';
        const form = el.querySelector('form');
        const msg = el.querySelector('[data-msg]');
        el.querySelectorAll('[data-mode]').forEach((b) => { b.onclick = () => { mode = b.dataset.mode; note = ''; paint(); }; });
        (form.querySelector(mode === 'password' && email ? '[name=password]' : '[name=email]') || {}).focus && form.querySelector(mode === 'password' && email ? '[name=password]' : '[name=email]').focus();
        form.onsubmit = async (e) => {
          e.preventDefault();
          const em = form.email.value.trim();
          const btn = form.querySelector('[type=submit]');
          btn.disabled = true; msg.textContent = mode === 'password' ? 'Đang đăng nhập…' : 'Đang gửi…';
          let error = null;
          if (mode === 'password') {
            ({ error } = await sb.auth.signInWithPassword({ email: em, password: form.password.value }));
            if (!error) return; // onAuthStateChange xử lý tiếp
          } else if (mode === 'link') {
            error = await sendAuthLink(em, 'login', form.name.value.trim());
          } else {
            error = await sendAuthLink(em, 'recovery');
          }
          btn.disabled = false;
          note = error ? red(viErr(error)) : 'Đã gửi link tới <b>' + esc(em) + '</b>. Mở email và bấm link (có thể nằm trong thư rác).';
          msg.innerHTML = note;
        };
      };
      paint();
      const { data: sub } = sb.auth.onAuthStateChange((_ev, s) => {
        if (s) { sub.subscription.unsubscribe(); el.remove(); resolve(s); }
      });
    });
  }

  // Hộp đặt / đổi mật khẩu. required: không có nút "Để sau" (dùng sau khi bấm link quên mật khẩu)
  function passwordDialog(opts) {
    opts = opts || {};
    return new Promise((resolve) => {
      const el = document.createElement('div');
      el.id = 'hdbk-pw';
      el.style.cssText = 'position:fixed;inset:0;z-index:110;display:grid;place-items:center;padding:16px;background:#0000005c;font-family:Inter,system-ui,sans-serif';
      el.innerHTML = '<form style="' + UI.card + '">'
        + '<div style="font:700 20px/28px Merriweather,serif;letter-spacing:-.02em">' + esc(opts.title || 'Đặt mật khẩu') + '</div>'
        + '<p style="margin:0;color:#5d6470;font-size:14px;line-height:22px">' + (opts.intro || 'Đặt mật khẩu để lần sau đăng nhập bằng email và mật khẩu, không cần chờ email.') + '</p>'
        + '<label style="' + UI.label + '">Mật khẩu mới<input name="p1" type="password" required minlength="8" autocomplete="new-password" style="' + UI.input + '"></label>'
        + '<label style="' + UI.label + '">Nhập lại mật khẩu<input name="p2" type="password" required minlength="8" autocomplete="new-password" style="' + UI.input + '"></label>'
        + '<p style="margin:0;color:#5d6470;font-size:12px">Ít nhất 8 ký tự.</p>'
        + '<button type="submit" style="' + UI.btn + '">Lưu mật khẩu</button>'
        + (opts.required ? '' : '<button type="button" data-skip style="' + UI.link + ';text-align:center">Để sau</button>')
        + '<div data-msg style="font-size:13px;line-height:20px;color:#5d6470"></div></form>';
      document.body.appendChild(el);
      const form = el.querySelector('form'), msg = el.querySelector('[data-msg]');
      const done = (v) => { el.remove(); resolve(v); };
      const skip = el.querySelector('[data-skip]'); if (skip) skip.onclick = () => done(false);
      form.p1.focus();
      form.onsubmit = async (e) => {
        e.preventDefault();
        if (form.p1.value.length < 8) { msg.innerHTML = red('Mật khẩu cần ít nhất 8 ký tự.'); return; }
        if (form.p1.value !== form.p2.value) { msg.innerHTML = red('Hai lần nhập chưa khớp.'); return; }
        const btn = form.querySelector('[type=submit]'); btn.disabled = true; msg.textContent = 'Đang lưu…';
        const { error } = await sb.auth.updateUser({ password: form.p1.value, data: { password_set: true } });
        btn.disabled = false;
        if (error) { msg.innerHTML = red(viErr(error)); return; }
        msg.innerHTML = '<span style="color:#0f766e">Đã lưu. Lần sau đăng nhập bằng email và mật khẩu này.</span>';
        setTimeout(() => done(true), 900);
      };
    });
  }

  // nút tài khoản: nằm ở chân thanh bên (dưới tên người dùng); màn không có thanh bên thì nổi ở góc dưới phải
  let ACCT = null;
  function accountButtons() {
    const wrap = document.createElement('div'); wrap.id = 'hdbk-acct';
    const st = 'padding:6px 12px;border:1px solid #e3e5e8;border-radius:999px;background:#fff;font:500 12px Inter,system-ui,sans-serif;color:#5d6470;cursor:pointer';
    const pw = document.createElement('button'); pw.textContent = 'Đổi mật khẩu'; pw.style.cssText = st; pw.className = 'hdbk-pw'; pw.title = 'Đổi mật khẩu'; pw.setAttribute('aria-label', 'Đổi mật khẩu');
    pw.onclick = () => passwordDialog({ title: 'Đổi mật khẩu', intro: 'Nhập mật khẩu mới cho ' + esc(session && session.user ? session.user.email : '') + '.' });
    const out = document.createElement('button'); out.textContent = 'Đăng xuất'; out.style.cssText = st; out.className = 'hdbk-out'; out.setAttribute('aria-label', 'Đăng xuất');
    out.title = session && session.user ? session.user.email : '';
    out.onclick = async () => { await sb.auth.signOut(); location.hash = ''; location.reload(); };
    wrap.append(pw, out);
    /* thanh bên gập (#app.mini): hai nút thành biểu tượng xếp dọc, rê chuột thấy tên */
    if (!document.getElementById('hdbk-acct-css')) { const css = document.createElement('style'); css.id = 'hdbk-acct-css';
      const ico = (d) => "url(\"data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='%235d6470' stroke-width='1.8' stroke-linecap='round' stroke-linejoin='round'>" + d + "</svg>\")";
      css.textContent = '#app.mini #hdbk-acct{flex-direction:column!important;align-items:center!important;padding:0!important;gap:8px!important}'
        + '#app.mini #hdbk-acct button{width:36px!important;height:36px!important;padding:0!important;font-size:0!important;color:transparent!important;border-radius:10px!important;background-repeat:no-repeat!important;background-position:center!important;background-size:18px 18px!important}'
        + '#app.mini #hdbk-acct .hdbk-pw{background-image:' + ico("<circle cx='8' cy='15' r='4'/><path d='M10.8 12.2 20 3M17 6l3 3M15 8l2 2'/>") + '!important}'
        + '#app.mini #hdbk-acct .hdbk-out{background-image:' + ico("<path d='M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9'/>") + '!important}';
      document.head.appendChild(css); }
    ACCT = wrap; placeAccount();
  }
  function placeAccount() {
    if (!ACCT) return;
    const app = document.getElementById('app');
    const foot = app && !app.classList.contains('bare') ? document.querySelector('#side .sidefoot') : null;
    if (foot) {
      if (ACCT.parentNode !== foot) { ACCT.style.cssText = 'display:flex;gap:6px;padding:0 12px;flex-wrap:wrap'; foot.appendChild(ACCT); }
    } else if (ACCT.parentNode !== document.body) {
      ACCT.style.cssText = 'position:fixed;right:12px;bottom:12px;z-index:30;display:flex;gap:6px'; document.body.appendChild(ACCT);
    }
  }
  // ô mật khẩu theo kiểu ô nhập của trang (ds.css chưa có input[type=password])
  (function () {
    const css = document.createElement('style');
    css.textContent = 'input[type=password]{width:100%;min-height:40px;padding:8px 12px;border:1px solid var(--color-border-default,#cfd3d9);border-radius:10px;background-color:var(--color-surface-default,#fff);font-size:14px;line-height:20px;color:var(--color-content-default,inherit)}input[type=password]:focus{outline:0;border-color:var(--color-border-focus,#0f766e);box-shadow:inset 0 0 0 1px var(--color-border-focus,#0f766e)}';
    document.head.appendChild(css);
  })();

  const ready = (async () => {
    const { data } = await sb.auth.getSession();
    session = data.session || (await loginScreen());
    // Hồ sơ: id có thể là id cũ từ bản artifact (đã chuyển dữ liệu) nếu trùng email.
    const { data: p, error } = await sb.rpc('my_profile');
    if (error) console.warn('my_profile', error);
    profile = p || { id: session.user.id, email: session.user.email, name: (session.user.user_metadata || {}).name || session.user.email.split('@')[0], is_admin: false };
    sb.auth.onAuthStateChange((ev, s) => {
      session = s;
      if (ev === 'SIGNED_OUT') location.reload();
      if (ev === 'PASSWORD_RECOVERY') passwordDialog({ title: 'Đặt mật khẩu mới', required: true });
    });
    accountButtons();
    // quyền quản trị đổi trong lúc đang mở trang (ví dụ vừa được "Cấp quản trị"): tự tải lại để có đủ vai trò
    const recheckAdmin = async () => {
      try {
        const { data: p2 } = await sb.rpc('my_profile');
        if (p2 && !!p2.is_admin !== !!(profile && profile.is_admin)) location.reload();
      } catch (e) { /* bỏ qua */ }
    };
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') recheckAdmin(); });
    setInterval(() => { if (document.visibilityState === 'visible') recheckAdmin(); }, 60000);
    // Vào bằng link quên mật khẩu: bắt đặt mật khẩu mới. Vào bằng link lần đầu: mời đặt mật khẩu.
    const meta = (session.user && session.user.user_metadata) || {};
    if (IS_RECOVERY) passwordDialog({ title: 'Đặt mật khẩu mới', required: true });
    else if (!meta.password_set) passwordDialog({ title: 'Đặt mật khẩu cho lần sau', intro: 'Bạn vừa vào bằng link email. Đặt mật khẩu để lần sau chỉ cần nhập email và mật khẩu, không phải chờ email.' });
    return session;
  })();

  /* ================= kho dữ liệu kiểu Firestore trên bảng docs ================= */
  const split = (path) => { const i = path.indexOf('/'); return { col: path.slice(0, i), id: path.slice(i + 1) }; };
  const docSnap = (id, data) => ({ id, exists: data != null, data: () => (data == null ? undefined : JSON.parse(JSON.stringify(data))), metadata: { fromCache: false } });
  /* mất kết nối (Chrome "Failed to fetch", Safari "Load failed"): báo rõ là chưa lưu, không hiện chữ kỹ thuật */
  const isNet = (e) => /failed to fetch|load failed|networkerror|network request failed/i.test(String((e && e.message) || ''));
  const NET_MSG = 'Mất kết nối, thao tác chưa được lưu. Kiểm tra mạng rồi tải lại trang (F5) và làm lại.';
  // lệnh ghi đặt nguyên giá trị nên gửi lại một lần khi rớt mạng không ghi trùng
  const wr = async (f) => { let r = await f(); if (r.error && isNet(r.error)) { await new Promise((k) => setTimeout(k, 1500)); r = await f(); } return r; };
  const mapErr = (e) => isNet(e) ? err('network', NET_MSG) : err(e && /quota|size|too large/i.test(e.message || '') ? 'quota_exceeded' : (e && e.code) || 'db_error', e && e.message);

  // một kênh realtime chung, báo cho các listener theo collection
  const listeners = new Set();
  let channel = null;
  // sau mỗi lần ghi, tải lại ngay các listener của collection đó (không chờ realtime) và chỉ báo ghi xong
  // khi listener đã nhận dữ liệu mới, như runtime claude.ai: code ngay sau `await save()` đọc lại S.sts thấy bản mới
  // (vd. runGateSt đọc kết quả A.review). Các lần ghi liên tiếp dùng chung một lần tải lại.
  const REFRESH_CAP_MS = 8000;
  const refresh = (l) => {
    const want = (l.wseq = (l.wseq || 0) + 1);
    l.chain = (l.chain || Promise.resolve()).then(() => {
      if (!l.alive() || (l.done || 0) >= want) return;
      const upTo = l.wseq; clearTimeout(l.t());
      return Promise.resolve(l.run()).then(() => { l.done = upTo; });
    }).catch(() => {});
    return l.chain;
  };
  const pokeCol = (col) => {
    const ps = []; listeners.forEach((l) => { if (l.col === col && l.run) ps.push(refresh(l)); });
    return ps.length ? Promise.race([Promise.all(ps), new Promise((r) => setTimeout(r, REFRESH_CAP_MS))]) : Promise.resolve();
  };
  function ensureChannel() {
    if (channel) return;
    channel = sb.channel('docs-all')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'docs' }, (pl) => {
        const col = (pl.new && pl.new.collection) || (pl.old && pl.old.collection) || (pl.old && pl.old.path && split(pl.old.path).col);
        listeners.forEach((l) => { if (!col || l.col === col) l.poke(); });
      })
      .subscribe();
  }

  class DocRef {
    constructor(path) { this.path = path; const s = split(path); this.id = s.id; this.col = s.col; }
    async get() {
      await ready;
      const { data, error } = await sb.from('docs').select('data').eq('path', this.path).maybeSingle();
      if (error) throw mapErr(error);
      return docSnap(this.id, data ? data.data : null);
    }
    async set(value) {
      await ready;
      const { error } = await wr(() => sb.from('docs').upsert({ path: this.path, collection: this.col, id: this.id, data: value || {} }));
      if (error) throw mapErr(error);
      await pokeCol(this.col);
    }
    async update(patch) {
      await ready;
      const { error } = await wr(() => sb.rpc('doc_merge', { p_path: this.path, p_patch: patch || {} }));
      if (error) throw mapErr(error);
      await pokeCol(this.col);
    }
    async delete() {
      await ready;
      const { error } = await sb.from('docs').delete().eq('path', this.path);
      if (error) throw mapErr(error);
      await pokeCol(this.col);
    }
    onSnapshot(next, onError) {
      const l = { col: this.col, run: () => this.get().then(next, (e) => onError && onError(e)) };
      return listen(l);
    }
  }

  class Query {
    constructor(col, filters, order, lim) { this.col = col; this.filters = filters || []; this.order = order || null; this.lim = lim || 0; }
    where(field, op, value) {
      if (op !== '==') throw err('unsupported', 'where chỉ hỗ trợ ==');
      return new Query(this.col, this.filters.concat([[field, value]]), this.order, this.lim);
    }
    orderBy(field, dir) { return new Query(this.col, this.filters, [field, dir === 'desc'], this.lim); }
    limit(n) { return new Query(this.col, this.filters, this.order, n); }
    doc(id) { return new DocRef(this.col + '/' + (id || uuid().replace(/-/g, '').slice(0, 20))); }
    async add(value) { const r = this.doc(); await r.set(value); return r; }
    async get() {
      await ready;
      const page = 1000; let from = 0; const rows = [];
      for (;;) {
        let q = sb.from('docs').select('id,data').eq('collection', this.col);
        this.filters.forEach(([f, v]) => { q = v == null ? q.is('data->>' + f, null) : q.eq('data->>' + f, String(v)); });
        q = this.order ? q.order('data->>' + this.order[0], { ascending: !this.order[1] }) : q.order('path');
        const end = this.lim ? Math.min(from + page, this.lim) - 1 : from + page - 1;
        const { data, error } = await q.range(from, end);
        if (error) throw mapErr(error);
        rows.push(...data);
        if (data.length < end - from + 1 || (this.lim && rows.length >= this.lim)) break;
        from += page;
      }
      const docs = rows.map((r) => docSnap(r.id, r.data));
      return { docs, size: docs.length, empty: !docs.length, metadata: { fromCache: false } };
    }
    onSnapshot(next, onError) {
      const l = { col: this.col, run: () => this.get().then(next, (e) => onError && onError(e)) };
      return listen(l);
    }
  }

  function listen(l) {
    let t = 0, alive = true;
    l.poke = (ms) => { clearTimeout(t); t = setTimeout(() => alive && l.run(), ms == null ? 250 : ms); };
    l.alive = () => alive; l.t = () => t;
    listeners.add(l);
    ready.then(() => { ensureChannel(); if (alive) l.run(); });
    return () => { alive = false; clearTimeout(t); listeners.delete(l); };
  }

  const db = { doc: (p) => new DocRef(p), collection: (c) => new Query(c) };

  /* ================= người dùng ================= */
  const user = {
    me: async () => { await ready; return { id: profile.id, name: profile.name, email: profile.email }; },
    isOwner: async () => { await ready; return !!profile.is_admin; },
    profiles: async (ids) => {
      await ready;
      const { data, error } = await sb.from('profiles').select('id,name,email').in('id', ids);
      if (error) throw mapErr(error);
      const out = {}; (data || []).forEach((p) => { out[p.id] = { name: p.name || p.email }; });
      return out;
    },
    search: async (text) => {
      await ready;
      const t = String(text || '').trim().replace(/[%,()]/g, ' ');
      if (!t) return [];
      const { data, error } = await sb.from('profiles').select('id,name,email').or('name.ilike.%' + t + '%,email.ilike.%' + t + '%').limit(10);
      if (error) throw mapErr(error);
      return (data || []).map((p) => ({ id: p.id, uid: p.id, name: p.name || p.email, email: p.email }));
    }
  };

  /* ================= file (Supabase Storage) ================= */
  const assets = {
    upload: async (blob) => {
      await ready;
      const id = uuid();
      const { error } = await sb.storage.from(BUCKET).upload('files/' + id, blob, { contentType: blob.type || 'application/octet-stream' });
      if (error) throw mapErr(error);
      return { id };
    }
  };
  async function blobUrl(id) {
    const { data, error } = await sb.storage.from(BUCKET).createSignedUrl('files/' + id, 600);
    if (error) throw mapErr(error);
    return data.signedUrl;
  }
  // app.js gọi fetch('/_blob/<id>') và đặt link href="/_blob/<id>": chuyển sang link có chữ ký của Storage.
  const _fetch = window.fetch.bind(window);
  window.fetch = async (input, init) => {
    const u = typeof input === 'string' ? input : (input && input.url) || '';
    const m = /^(?:https?:\/\/[^/]+)?\/_blob\/([^?#]+)/.exec(u);
    if (m && (u.startsWith('/') || u.startsWith(location.origin))) { await ready; return _fetch(await blobUrl(decodeURIComponent(m[1])), init); }
    return _fetch(input, init);
  };
  document.addEventListener('click', (e) => {
    const a = e.target && e.target.closest && e.target.closest('a[href^="/_blob/"]');
    if (!a) return;
    e.preventDefault();
    const w = window.open('', '_blank');
    blobUrl(decodeURIComponent(a.getAttribute('href').slice(7))).then((url) => { if (w) w.location = url; else location.href = url; }, () => { if (w) w.close(); alert('Không mở được file'); });
  }, true);

  /* ================= tải file về máy ================= */
  const downloads = {
    save: async ({ filename, data, type }) => {
      const blob = data instanceof Blob ? data : new Blob([data], { type: type || 'application/octet-stream' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob); a.download = filename || 'download';
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(a.href), 30000);
      return { ok: true };
    }
  };

  /* ================= gọi Claude qua /api/sample ================= */
  const MAX_IMAGES = 20;
  async function imageBlock(img) {
    const blob = img instanceof Blob ? img : (img && img.blob) || img;
    if (!(blob instanceof Blob)) throw err('bad_image', 'Ảnh không hợp lệ');
    // Ảnh đưa lên Storage rồi gửi link có chữ ký: tránh giới hạn 4.5MB mỗi request của Vercel.
    const path = 'tmp/' + uuid();
    const up = await sb.storage.from(BUCKET).upload(path, blob, { contentType: blob.type || 'image/png' });
    if (up.error) throw mapErr(up.error);
    const { data, error } = await sb.storage.from(BUCKET).createSignedUrl(path, 3600);
    if (error) throw mapErr(error);
    return { type: 'image', source: { type: 'url', url: data.signedUrl } };
  }
  async function callApi(body) {
    const { data } = await sb.auth.getSession();
    const r = await _fetch('/api/sample', {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: 'Bearer ' + (data.session && data.session.access_token) },
      body: JSON.stringify(body)
    });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw err(j.code || 'ai_error', j.error || ('Lỗi gọi Claude (' + r.status + ')'));
    return j;
  }
  async function sample(prompt, opts) {
    await ready;
    opts = opts || {};
    const imgs = (opts.images || []).slice(0, 100);
    if (imgs.length > MAX_IMAGES) throw err('too_many_images', 'at most ' + MAX_IMAGES + ' images per call');
    const content = [];
    for (const im of imgs) content.push(await imageBlock(im));
    content.push({ type: 'text', text: typeof prompt === 'string' ? prompt : JSON.stringify(prompt) });
    const messages = [{ role: 'user', content }];
    const tools = (opts.tools || []).map((t) => ({ name: t.name, description: t.description || '', input_schema: t.inputSchema || t.input_schema || { type: 'object', properties: {} } }));
    const byName = Object.fromEntries((opts.tools || []).map((t) => [t.name, t]));
    for (let turn = 0; turn < 40; turn++) {
      const res = await callApi({ tier: opts.modelTier || 'default', system: opts.system, messages, tools: tools.length ? tools : undefined });
      messages.push({ role: 'assistant', content: res.content });
      const uses = (res.content || []).filter((b) => b.type === 'tool_use');
      if (res.stop_reason === 'tool_use' && uses.length) {
        const results = [];
        for (const u of uses) {
          let out, isErr = false;
          try { const t = byName[u.name]; if (!t || !t.execute) throw new Error('Không có công cụ ' + u.name); out = await t.execute(u.input || {}); }
          catch (e) { out = String((e && e.message) || e); isErr = true; }
          results.push({ type: 'tool_result', tool_use_id: u.id, content: typeof out === 'string' ? out : JSON.stringify(out == null ? null : out), is_error: isErr || undefined });
        }
        messages.push({ role: 'user', content: results });
        continue;
      }
      const text = (res.content || []).filter((b) => b.type === 'text').map((b) => b.text).join('');
      if (opts.onText) { try { opts.onText(text); } catch (e) { /* bỏ qua */ } }
      return { text, usage: res.usage, stopReason: res.stop_reason };
    }
    throw err('too_many_turns', 'Agent dùng công cụ quá nhiều lượt');
  }
  sample.limits = async () => ({ images: true, maxImages: MAX_IMAGES, maxImagesPerCall: MAX_IMAGES });


  /* ================= trang Thành viên: mời người tham gia (chỉ có ở bản web) ================= */
  const INV = { email: '', name: '', admin: false, list: null, busy: false, msg: '', tone: '', edit: null, del: null, eName: '', eEmail: '' };
  const BOT_MAIL = 'gate-bot@agentic-intelligent-os.vercel.app';
  async function membersApi(action, body) {
    const { data } = await sb.auth.getSession();
    const r = await window.fetch('/api/members?action=' + action, { method: 'POST', headers: { 'content-type': 'application/json', authorization: 'Bearer ' + (data.session && data.session.access_token) }, body: JSON.stringify(body || {}) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw err(j.code || 'members_error', j.error || ('Lỗi máy chủ (' + r.status + ')'));
    return j;
  }
  const fmtD = (t) => { if (!t) return ''; const d = new Date(t); return String(d.getDate()).padStart(2, '0') + '/' + String(d.getMonth() + 1).padStart(2, '0') + '/' + d.getFullYear(); };
  async function invLoad() {
    const { data, error } = await sb.from('profiles').select('id,name,email,is_admin,auth_id,invited_at,created_at').order('created_at', { ascending: true });
    INV.list = error ? [] : (data || []);
    invPaint();
  }
  async function sendLink(email, name) {
    try { const j = await mailApi('invite', { email, name }, true); if (!j.fallback) return null; } catch (e) { if (USER_ERR.includes(e.code)) return e; console.warn('mail api, dùng email Supabase', e.message); }
    const { error } = await sb.auth.signInWithOtp({ email, options: { emailRedirectTo: location.origin + '/', shouldCreateUser: true, data: name ? { name } : undefined } });
    return error;
  }
  function invHtml() {
    const admin = !!(profile && profile.is_admin);
    const L = INV.list;
    const rows = (L || []).map((p) => {
      const me = profile && p.id === profile.id;
      const joined = !!p.auth_id;
      const st = joined ? '<span class="chip-p">Đã tham gia</span>' : '<span class="chip-n">Chờ đăng nhập' + (p.invited_at ? ' · mời ' + fmtD(p.invited_at) : '') + '</span>';
      const role = p.is_admin ? '<span class="chip-a">Quản trị</span>' : '<span class="small muted">Thành viên</span>';
      const acts = [];
      if (!joined && p.email) acts.push('<button class="btn sm" data-inv="resend" data-email="' + esc(p.email) + '" data-name="' + esc(p.name || '') + '">Gửi lại link</button>');
      const bot = String(p.email || '').toLowerCase() === BOT_MAIL;
      if (admin && !me && !bot) acts.push('<button class="btn sm ghost" data-inv="admin" data-id="' + esc(p.id) + '" data-on="' + (p.is_admin ? '0' : '1') + '">' + (p.is_admin ? 'Gỡ quản trị' : 'Cấp quản trị') + '</button>');
      if (admin && !bot) acts.push('<button class="btn sm ghost" data-inv="edit" data-id="' + esc(p.id) + '">Sửa</button>');
      if (admin && !me && !bot) acts.push('<button class="btn sm ghost" data-inv="del" data-id="' + esc(p.id) + '" style="color:var(--color-content-negative)">Xoá</button>');
      if (admin && INV.edit === p.id) return '<tr><td><input type="text" id="inv-e-name" value="' + esc(INV.eName) + '" placeholder="Họ tên" style="width:100%"></td><td><input type="email" id="inv-e-email" value="' + esc(INV.eEmail) + '" placeholder="ten@congty.vn" style="width:100%"></td><td colspan="2" class="small muted">' + (joined ? 'Đổi email thì lần sau họ đăng nhập bằng email mới.' : 'Người này chưa đăng nhập.') + '</td><td><div class="row" style="gap:6px;justify-content:flex-end"><button class="btn sm" data-inv="edit-cancel">Huỷ</button><button class="btn sm pri" data-inv="edit-save" data-id="' + esc(p.id) + '"' + (INV.busy ? ' disabled' : '') + '>Lưu</button></div></td></tr>';
      if (admin && INV.del === p.id) return '<tr><td colspan="4"><b>Xoá tài khoản ' + esc(p.name || p.email || '') + '?</b> <span class="small muted">Gỡ khỏi mọi vai trò và quyền người thiết lập ở các workflow; agent họ phụ trách chuyển sang bạn. Lịch sử duyệt cũ vẫn giữ. Không hoàn tác được.</span></td><td><div class="row" style="gap:6px;justify-content:flex-end"><button class="btn sm" data-inv="del-cancel">Huỷ</button><button class="btn sm dan" data-inv="del-ok" data-id="' + esc(p.id) + '"' + (INV.busy ? ' disabled' : '') + '>Xoá hẳn</button></div></td></tr>';
      return '<tr><td><b>' + esc(p.name || (p.email ? p.email.split('@')[0] : 'Thành viên')) + '</b>' + (me ? ' <span class="small muted">(bạn)</span>' : '') + '</td><td class="small">' + esc(p.email || '—') + '</td><td>' + st + '</td><td>' + role + '</td><td><div class="row" style="gap:6px;justify-content:flex-end">' + acts.join('') + '</div></td></tr>';
    }).join('');
    // danh sách tài khoản nay gộp vào bảng Thành viên của app (qua window.hdbkOrg); ở đây chỉ còn ô mời người
    return '<details' + (INV.open || INV.msg ? ' open' : '') + ' id="inv-det"><summary class="row" style="cursor:pointer;gap:8px;list-style:none"><b style="flex:1">+ Mời người tham gia trang</b><span class="small muted">Người được mời nhận email có link đăng nhập</span></summary><div class="col" style="gap:12px;margin-top:12px">'
      + '<div class="row" style="align-items:flex-end;gap:12px">'
      + '<label class="f" style="flex:2 1 240px">Email<input type="email" id="inv-email" placeholder="ten@congty.vn" value="' + esc(INV.email) + '"></label>'
      + '<label class="f" style="flex:2 1 200px">Họ tên (không bắt buộc)<input type="text" id="inv-name" placeholder="Nguyễn Văn A" value="' + esc(INV.name) + '"></label>'
      + (admin ? '<label class="chk" style="flex:1 1 160px;padding-bottom:10px"><input type="checkbox" id="inv-admin"' + (INV.admin ? ' checked' : '') + '><span>Quản trị toàn trang</span></label>' : '')
      + '<button class="btn pri" data-inv="send"' + (INV.busy ? ' disabled' : '') + '>' + (INV.busy ? 'Đang gửi…' : 'Gửi lời mời') + '</button><button class="btn" data-inv="copy">Sao chép link trang</button></div>'
      + (INV.msg ? '<div class="alert ' + (INV.tone || 'info') + '">' + INV.msg + '</div>' : '')
      + '<p class="small muted">Quản trị toàn trang có quyền như người thiết lập ở mọi workflow. Cấp/gỡ quản trị, sửa, xoá tài khoản: bấm vào người trong bảng bên dưới.</p></div></details>';
  }
  function invPaint() { const el = document.getElementById('hdbk-invite'); if (el) { el.innerHTML = invHtml(); invBind(el); } window.dispatchEvent(new Event('hdbk-org')); }
  // cho app vẽ trạng thái tài khoản và thao tác quản trị ngay trong bảng Thành viên
  window.hdbkOrg = {
    get list() { return INV.list; },
    isAdmin: () => !!(profile && profile.is_admin), meId: () => profile && profile.id, bot: BOT_MAIL,
    load: () => invLoad(),
    resend: async (email, name) => { const e = await sendLink(email, name); return e ? 'Chưa gửi lại được (' + (e.message || e) + '). Thử lại sau ít phút.' : 'Đã gửi lại link tới ' + email; },
    setAdmin: async (id, on) => { const { error } = await sb.rpc('set_site_admin', { p_id: id, p_admin: !!on }); if (error) throw error; await invLoad(); },
    update: async (id, name, email) => { const j = await membersApi('update', { id, name, email }); await invLoad(); return j; },
    del: async (id) => { const j = await membersApi('delete', { id }); await invLoad(); return j; },
  };
  function invBind(el) {
    const det = el.querySelector('#inv-det'); if (det) det.ontoggle = () => { INV.open = det.open; };
    const e = el.querySelector('#inv-email'), n = el.querySelector('#inv-name'), a = el.querySelector('#inv-admin');
    if (e) e.oninput = () => { INV.email = e.value; };
    if (n) n.oninput = () => { INV.name = n.value; };
    if (a) a.onchange = () => { INV.admin = a.checked; };
    if (e) e.onkeydown = (ev) => { if (ev.key === 'Enter') { ev.preventDefault(); invAct('send', {}); } };
    const en = el.querySelector('#inv-e-name'), ee = el.querySelector('#inv-e-email');
    if (en) en.oninput = () => { INV.eName = en.value; };
    if (ee) ee.oninput = () => { INV.eEmail = ee.value; };
    el.querySelectorAll('[data-inv]').forEach((b) => { b.onclick = (ev) => { ev.preventDefault(); invAct(b.dataset.inv, b.dataset); }; });
  }
  async function invAct(act, d) {
    const say = (tone, html) => { INV.msg = html; INV.tone = tone; invPaint(); };
    if (act === 'copy') {
      try { await navigator.clipboard.writeText(location.origin + '/'); say('ok', 'Đã sao chép link trang: <b>' + esc(location.origin + '/') + '</b>'); }
      catch (err) { say('info', 'Link trang: <b>' + esc(location.origin + '/') + '</b>'); }
      return;
    }
    if (act === 'send') {
      const email = INV.email.trim().toLowerCase(), name = INV.name.trim();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return say('err', 'Email chưa hợp lệ.');
      INV.busy = true; invPaint();
      const { data, error } = await sb.rpc('invite_member', { p_email: email, p_name: name || null, p_admin: !!INV.admin });
      if (error) { INV.busy = false; return say('err', 'Chưa mời được: ' + esc(error.message)); }
      const mailErr = data && data.joined ? null : await sendLink(email, name);
      INV.busy = false; INV.email = ''; INV.name = ''; INV.admin = false;
      await invLoad();
      if (data && data.joined) return say('ok', esc(email) + ' đã có tài khoản' + (data.is_admin ? ' và là quản trị' : '') + '. Gửi họ link trang để vào.');
      return mailErr
        ? say('warn', 'Đã thêm <b>' + esc(email) + '</b> nhưng chưa gửi được email (' + esc(viErr(mailErr)) + '). Gửi tạm link trang cho họ: họ chọn "Nhận link đăng nhập qua email" và nhập email này.')
        : say('ok', 'Đã gửi link đăng nhập tới <b>' + esc(email) + '</b>' + (data && data.is_admin ? ', kèm quyền quản trị' : '') + '.');
    }
    if (act === 'resend') {
      const err2 = await sendLink(d.email, d.name);
      return err2 ? say('warn', 'Chưa gửi lại được (' + esc(err2.message) + '). Thử lại sau ít phút.') : say('ok', 'Đã gửi lại link tới <b>' + esc(d.email) + '</b>.');
    }
    if (act === 'edit') { const p = (INV.list || []).find((x) => x.id === d.id) || {}; INV.edit = d.id; INV.del = null; INV.eName = p.name || ''; INV.eEmail = p.email || ''; INV.msg = ''; return invPaint(); }
    if (act === 'edit-cancel') { INV.edit = null; return invPaint(); }
    if (act === 'del') { INV.del = d.id; INV.edit = null; INV.msg = ''; return invPaint(); }
    if (act === 'del-cancel') { INV.del = null; return invPaint(); }
    if (act === 'edit-save') {
      const email = INV.eEmail.trim().toLowerCase();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return say('err', 'Email chưa hợp lệ.');
      INV.busy = true; invPaint();
      try { const j = await membersApi('update', { id: d.id, name: INV.eName.trim(), email }); INV.busy = false; INV.edit = null; await invLoad(); return say('ok', 'Đã lưu.' + (j.emailChanged ? ' Email đăng nhập mới: <b>' + esc(email) + '</b>' + (j.workflows ? '; đã đổi theo ở ' + j.workflows + ' workflow.' : '.') : '')); }
      catch (e2) { INV.busy = false; return say('err', 'Chưa lưu được: ' + esc(e2.message)); }
    }
    if (act === 'del-ok') {
      INV.busy = true; invPaint();
      try { const j = await membersApi('delete', { id: d.id }); INV.busy = false; INV.del = null; await invLoad(); return say('ok', 'Đã xoá tài khoản' + (j.workflows ? ', gỡ khỏi ' + j.workflows + ' workflow' : '') + (j.agents ? ', chuyển ' + j.agents + ' agent sang bạn' : '') + '.'); }
      catch (e2) { INV.busy = false; return say('err', 'Chưa xoá được: ' + esc(e2.message)); }
    }
    if (act === 'admin') {
      const { error } = await sb.rpc('set_site_admin', { p_id: d.id, p_admin: d.on === '1' });
      if (error) return say('err', 'Chưa đổi được quyền: ' + esc(error.message));
      await invLoad();
      return say('ok', d.on === '1' ? 'Đã cấp quyền quản trị.' : 'Đã gỡ quyền quản trị.');
    }
  }
  function invMount() {
    if (!/^#members(\b|$)/.test(location.hash || '')) return;
    const view = document.getElementById('view'); if (!view || document.getElementById('hdbk-invite')) return;
    const head = view.querySelector(':scope > div'); if (!head || !view.querySelector('h1')) return;
    const sec = document.createElement('section'); sec.className = 'card'; sec.id = 'hdbk-invite';
    sec.innerHTML = invHtml(); head.after(sec); invBind(sec);
    if (INV.list == null) invLoad();
  }
  ready.then(() => {
    const view = document.getElementById('view');
    if (view) new MutationObserver(invMount).observe(view, { childList: true });
    window.addEventListener('hashchange', () => { INV.msg = ''; setTimeout(invMount, 0); });
    invMount();
    if (profile && profile.is_admin && INV.list == null) invLoad(); // ô "Xem như" và bảng Thành viên cần danh sách tài khoản để ghép email với tên
  });



  /* ================= nhãn mô hình AI: hiện đúng model máy chủ đang chạy ================= */
  // artifact ghi cứng Claude Opus / Sonnet / Haiku (3 mức complex / default / quick). Máy chủ báo model thật qua GET /api/sample.
  const prettyModel = (id) => {
    const m = String(id || '');
    if (/^claude-/i.test(m)) { const n = m.split('-')[1] || ''; return 'Claude ' + n.charAt(0).toUpperCase() + n.slice(1); }
    const g = /^gpt-([\d.]+)(?:-(.+))?$/i.exec(m);
    if (g) return 'GPT-' + g[1] + (g[2] ? ' ' + g[2].split('-').map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join(' ') : '');
    return m;
  };
  const LABEL_FIX = [];
  const modelInfo = _fetch('/api/sample', { method: 'GET' }).then((r) => (r.ok ? r.json() : null)).catch(() => null);
  // nhãn cố định trong artifact theo 3 mức: complex / default / quick
  const ART_LABELS = { complex: 'Claude Opus', default: 'Claude Sonnet', quick: 'Claude Haiku' };
  let HIDE_NA = false;
  function applyModelLabels(info) {
    if (!info || !info.models || !info.provider || info.provider === 'anthropic') return false;
    const nm = { complex: prettyModel(info.models.complex), default: prettyModel(info.models.default), quick: prettyModel(info.models.quick) };
    const short = (n) => String(n || '').replace(/^(Claude|GPT-[\d.]+) /, '');
    const vendor = info.provider === 'openai' ? 'OpenAI' : info.provider;
    LABEL_FIX.length = 0;
    Object.keys(ART_LABELS).forEach((t) => LABEL_FIX.push([ART_LABELS[t], nm[t]]));
    LABEL_FIX.push(['Haiku 0,3 · Sonnet 1 · Opus 3', short(nm.quick) + ' 0,3 · ' + short(nm.default) + ' 1 · ' + short(nm.complex) + ' 3']);
    LABEL_FIX.push(['hoá đơn Claude của tổ chức', 'hoá đơn ' + vendor + ' của tổ chức']);
    LABEL_FIX.push(['cho Claude, hãy', 'cho AI, hãy']);
    LABEL_FIX.push(['được phép gọi Claude', 'được phép gọi AI']);
    // trang agent: ô Nhà cung cấp và thẻ nhà cung cấp; các model của lựa chọn này thực ra chạy bằng nhà cung cấp của bản web
    LABEL_FIX.push(['Anthropic (Claude)', vendor]);
    LABEL_FIX.push(['Anthropic', vendor]);
    // thẻ nhỏ dạng mã ở đầu trang agent: "anthropic" · "claude-sonnet"
    Object.keys(ART_LABELS).forEach((t) => LABEL_FIX.push([ART_LABELS[t].toLowerCase().replace(/ /g, '-'), String(info.models[t] || '')]));
    LABEL_FIX.push(['anthropic', String(info.provider)]);
    HIDE_NA = true; // ẩn lựa chọn "GPT-4o · Chưa hỗ trợ" của artifact
    return true;
  }

  /* ================= trang Cấu hình email gửi đi (#mailcfg, chỉ quản trị) ================= */
  const PRESETS = {
    google: { label: 'Google Workspace / Gmail', provider: 'smtp', smtp_host: 'smtp.gmail.com', smtp_port: 465, smtp_secure: true },
    m365: { label: 'Microsoft 365 / Outlook', provider: 'smtp', smtp_host: 'smtp.office365.com', smtp_port: 587, smtp_secure: false },
    resend: { label: 'Resend', provider: 'resend' },
    other: { label: 'SMTP khác', provider: 'smtp' }
  };
  const MC = { cfg: null, status: null, log: null, form: null, preset: '', busy: '', msg: '', tone: '' };
  const presetOf = (f) => f.provider === 'resend' ? 'resend' : /gmail/i.test(f.smtp_host || '') ? 'google' : /office365|outlook/i.test(f.smtp_host || '') ? 'm365' : (f.smtp_host ? 'other' : '');
  async function mcLoad() {
    const [a, b, c] = await Promise.all([sb.rpc('get_mail_settings'), mailApi('status', {}, true).catch((e) => ({ error: e.message })), sb.rpc('recent_mail_log', { p_limit: 20 })]);
    MC.cfg = a.data || { configured: false };
    MC.status = b; MC.log = c.data || [];
    if (!MC.form) {
      const g = MC.cfg;
      MC.form = { provider: g.provider || 'smtp', from_email: g.from_email || '', from_name: g.from_name || 'Xperise', reply_to: g.reply_to || '', smtp_host: g.smtp_host || '', smtp_port: g.smtp_port || '', smtp_secure: g.smtp_secure !== false, smtp_user: g.smtp_user || '', smtp_pass: '', resend_key: '', hourly_limit: g.hourly_limit || 120, auth_emails: g.auth_emails !== false };
      MC.preset = presetOf(MC.form);
    }
    mcPaint();
  }
  const fld = (k, label, type, ph, help) => '<label class="f">' + label + (help ? ' <small>' + help + '</small>' : '') + '<input type="' + (type || 'text') + '" data-mc="' + k + '" placeholder="' + esc(ph || '') + '" value="' + esc(MC.form[k] == null ? '' : MC.form[k]) + '"' + (type === 'password' ? ' autocomplete="new-password"' : '') + '></label>';
  function mcHtml() {
    const admin = !!(profile && profile.is_admin);
    if (!admin) return '<div><span class="crumb">Cấu hình</span><h1>Cấu hình email gửi đi</h1></div><div class="alert warn">Chỉ quản trị toàn trang mới xem và đổi được cấu hình email.</div>';
    if (!MC.form) return '<div><span class="crumb">Cấu hình</span><h1>Cấu hình email gửi đi</h1></div><p class="sub">Đang tải…</p>';
    const f = MC.form, g = MC.cfg || {}, st = MC.status || {};
    const smtp = f.provider === 'smtp';
    const badge = g.configured ? '<span class="chip-p">Đang hoạt động · ' + esc(g.from_email || '') + '</span>' : '<span class="chip-n">Chưa cấu hình</span>';
    const svcWarn = st.service === false ? '<div class="alert err"><b>Máy chủ chưa có khoá SUPABASE_SERVICE_ROLE_KEY.</b> Lưu cấu hình vẫn được, nhưng chưa gửi được email cho tới khi quản trị Vercel thêm khoá này (Supabase → Project Settings → API Keys → secret / service_role) vào Environment Variables của project rồi deploy lại.</div>' : '';
    const presetBtns = Object.keys(PRESETS).map((k) => '<button type="button" class="' + (MC.preset === k ? 'on' : '') + '" data-mcpreset="' + k + '">' + esc(PRESETS[k].label) + '</button>').join('');
    const guide = MC.preset === 'google' ? '<div class="alert info small"><b>Google Workspace / Gmail:</b> bật Xác minh 2 bước cho hộp mail gửi đi, rồi tạo <b>Mật khẩu ứng dụng</b> (Tài khoản Google → Bảo mật → Mật khẩu ứng dụng) và dán vào ô Mật khẩu SMTP. Không dùng mật khẩu đăng nhập Gmail thường. Tài khoản SMTP thường là chính địa chỉ email gửi đi.<br><b>Gửi bằng địa chỉ phụ (alias)</b>, ví dụ gửi là cs@ nhưng hộp mail thật là info@: Email gửi đi = cs@…, Tài khoản SMTP = info@…, Mật khẩu = mật khẩu ứng dụng của info@. Trong Gmail của info@ phải có cs@ ở Cài đặt → Tài khoản → <i>Gửi thư bằng địa chỉ</i>; nếu chưa có, Gmail sẽ tự đổi người gửi về info@.</div>'
      : MC.preset === 'm365' ? '<div class="alert info small"><b>Microsoft 365:</b> quản trị Microsoft 365 cần bật <b>Authenticated SMTP</b> cho hộp mail gửi đi (Microsoft 365 admin center → Users → Mail → Manage email apps). Tài khoản SMTP là địa chỉ email, mật khẩu là mật khẩu hộp mail (hoặc mật khẩu ứng dụng nếu bật MFA).</div>'
      : MC.preset === 'resend' ? '<div class="alert info small"><b>Resend:</b> xác minh tên miền công ty trong Resend (thêm bản ghi DNS), tạo API key và dán vào ô bên dưới. Email gửi đi phải thuộc tên miền đã xác minh.</div>' : '';
    const logRows = (MC.log || []).map((l) => '<tr><td class="small">' + esc(new Date(l.at).toLocaleString('vi-VN')) + '</td><td class="small">' + esc({ customer: 'Gửi khách', login: 'Đăng nhập', recovery: 'Quên mật khẩu', invite: 'Mời', test: 'Thử', notif: 'Thông báo' }[l.kind] || l.kind) + '</td><td class="small">' + esc(l.to_email || '') + '</td><td class="small">' + esc(l.subject || '') + '</td><td class="small">' + (l.status === 'sent' ? '<span class="chip-p">Đã gửi</span>' : '<span class="chip-n" title="' + esc(l.error || '') + '">Lỗi</span> <span class="muted">' + esc(String(l.error || '').slice(0, 120)) + '</span>') + '</td></tr>').join('');
    return '<div><span class="crumb">Cấu hình</span><h1>Cấu hình email gửi đi</h1><p class="sub">Địa chỉ này dùng để gửi bảng kê cho khách (nút "Gửi email ngay"), và email đăng nhập, mời thành viên, quên mật khẩu.</p></div>'
      + svcWarn
      + '<section class="card"><div class="row"><h2>Địa chỉ gửi đi</h2><span class="sp"></span>' + badge + '</div>'
      + '<div class="pill-btns">' + presetBtns + '</div>' + guide
      + '<div class="g2">' + fld('from_email', 'Email gửi đi', 'email', 'ketoan@congty.vn') + fld('from_name', 'Tên người gửi', 'text', 'Xperise Kế toán') + '</div>'
      + '<div class="g2">' + fld('reply_to', 'Email nhận phản hồi', 'email', 'để trống: về email người bấm gửi', 'không bắt buộc') + fld('hourly_limit', 'Tối đa email mỗi giờ', 'number', '120') + '</div>'
      + (smtp
        ? '<div class="g3">' + fld('smtp_host', 'Máy chủ SMTP', 'text', 'smtp.gmail.com') + fld('smtp_port', 'Cổng', 'number', '465') + '<label class="f">Bảo mật<select data-mc="smtp_secure"><option value="true"' + (f.smtp_secure ? ' selected' : '') + '>SSL/TLS (cổng 465)</option><option value="false"' + (!f.smtp_secure ? ' selected' : '') + '>STARTTLS (cổng 587)</option></select></label></div>'
          + '<div class="g2">' + fld('smtp_user', 'Tài khoản SMTP', 'text', 'thường là email gửi đi') + fld('smtp_pass', 'Mật khẩu SMTP', 'password', g.has_smtp_pass ? 'đã lưu · để trống nếu giữ nguyên' : 'mật khẩu ứng dụng') + '</div>'
        : '<div class="g2">' + fld('resend_key', 'Resend API key', 'password', g.has_resend_key ? 'đã lưu · để trống nếu giữ nguyên' : 're_...') + '</div>')
      + '<label class="chk"><input type="checkbox" data-mc="auth_emails"' + (f.auth_emails ? ' checked' : '') + '><span>Dùng địa chỉ này cho email đăng nhập, mời thành viên, quên mật khẩu (thay email mặc định của Supabase vốn bị giới hạn vài thư mỗi giờ)</span></label>'
      + (MC.msg ? '<div class="alert ' + (MC.tone || 'info') + '">' + MC.msg + '</div>' : '')
      + '<div class="row"><button class="btn pri" data-mcact="save"' + (MC.busy ? ' disabled' : '') + '>' + (MC.busy === 'save' ? 'Đang lưu…' : 'Lưu cấu hình') + '</button>'
      + '<button class="btn" data-mcact="test"' + (MC.busy || !g.configured ? ' disabled' : '') + '>' + (MC.busy === 'test' ? 'Đang gửi…' : 'Gửi thử tới ' + esc(profile.email || 'tôi')) + '</button>'
      + (g.updated_at ? '<span class="small muted sp">Cập nhật ' + esc(new Date(g.updated_at).toLocaleString('vi-VN')) + (g.updated_by ? ' bởi ' + esc(g.updated_by) : '') + '</span>' : '') + '</div>'
      + '<p class="small muted">Mật khẩu và API key chỉ lưu ở máy chủ, không hiện lại trên trang. Khách trả lời thư bảng kê sẽ về "Email nhận phản hồi", để trống thì về email của người bấm gửi.</p></section>'
      + '<section class="card"><div class="row"><h2>Nhật ký gửi gần đây</h2><span class="sp"></span><button class="btn sm ghost" data-mcact="reload">Tải lại</button></div>'
      + (logRows ? '<div class="tw"><table><thead><tr><th>Lúc</th><th>Loại</th><th>Tới</th><th>Tiêu đề</th><th>Kết quả</th></tr></thead><tbody>' + logRows + '</tbody></table></div>' : '<div class="empty">Chưa gửi email nào.</div>') + '</section>';
  }
  function mcBind(root) {
    root.querySelectorAll('[data-mc]').forEach((el) => {
      const k = el.dataset.mc;
      const upd = () => { MC.form[k] = el.type === 'checkbox' ? el.checked : k === 'smtp_secure' ? el.value === 'true' : el.value; };
      el.oninput = upd; el.onchange = () => { upd(); if (k === 'smtp_secure') { MC.form.smtp_port = MC.form.smtp_secure ? 465 : 587; mcPaint(); } };
    });
    root.querySelectorAll('[data-mcpreset]').forEach((b) => { b.onclick = () => {
      const p = PRESETS[b.dataset.mcpreset]; MC.preset = b.dataset.mcpreset;
      Object.keys(p).forEach((k) => { if (k !== 'label') MC.form[k] = p[k]; });
      if (p.provider === 'smtp' && !MC.form.smtp_user) MC.form.smtp_user = MC.form.from_email;
      if (MC.preset === 'other') { MC.form.smtp_host = ''; }
      MC.msg = ''; mcPaint();
    }; });
    root.querySelectorAll('[data-mcact]').forEach((b) => { b.onclick = () => mcAct(b.dataset.mcact); });
  }
  async function mcAct(a) {
    const say = (tone, html) => { MC.msg = html; MC.tone = tone; MC.busy = ''; mcPaint(); };
    if (a === 'reload') { MC.msg = ''; return mcLoad(); }
    if (a === 'save') {
      const f = MC.form;
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(f.from_email || '')) return say('err', 'Nhập email gửi đi hợp lệ.');
      if (f.provider === 'smtp' && !f.smtp_host) return say('err', 'Nhập máy chủ SMTP (hoặc chọn một mẫu ở trên).');
      if (f.provider === 'smtp' && !f.smtp_pass && !(MC.cfg || {}).has_smtp_pass) return say('err', 'Nhập mật khẩu SMTP.');
      if (f.provider === 'resend' && !f.resend_key && !(MC.cfg || {}).has_resend_key) return say('err', 'Nhập Resend API key.');
      MC.busy = 'save'; mcPaint();
      const payload = Object.assign({}, f, { smtp_user: f.smtp_user || f.from_email, smtp_port: f.smtp_port ? String(f.smtp_port) : '', hourly_limit: String(f.hourly_limit || 120) });
      const { error } = await sb.rpc('save_mail_settings', { p: payload });
      if (error) return say('err', 'Chưa lưu được: ' + esc(error.message));
      MC.form.smtp_pass = ''; MC.form.resend_key = ''; MC.busy = '';
      await mcLoad();
      return say('ok', 'Đã lưu. Bấm "Gửi thử" để kiểm tra hộp mail ' + esc(profile.email || '') + '.');
    }
    if (a === 'test') {
      MC.busy = 'test'; mcPaint();
      try { await mailApi('test', {}, true); await mcLoad(); say('ok', 'Đã gửi thư thử tới <b>' + esc(profile.email || '') + '</b>. Mở hộp thư để kiểm tra (có thể nằm trong thư rác).'); }
      catch (e) { await mcLoad(); say('err', esc(e.message)); }
    }
  }
  function mcPaint() { const r = document.getElementById('hdbk-mailcfg'); if (r) { r.innerHTML = mcHtml(); mcBind(r); } }
  function mcMount() {
    const isRoute = (location.hash || '') === '#mailcfg';
    // mục "Cấu hình email" trên thanh bên (chỉ quản trị)
    const navl = document.querySelector('#side .navl');
    const asRole = document.body.classList.contains('asrole'); // đang đóng vai trò khác: giao diện như người giữ vai trò đó, không có mục quản trị
    if (navl && asRole) { const m0 = navl.querySelector('[data-hdbk-nav]'); if (m0) m0.remove(); }
    if (navl && !asRole && profile && profile.is_admin && !navl.querySelector('[data-hdbk-nav]')) {
      const a = document.createElement('a'); a.href = '#mailcfg'; a.className = 'nav'; a.dataset.hdbkNav = '1'; a.title = 'Cấu hình email';
      a.innerHTML = '<svg class="i" viewBox="0 0 24 24"><rect x="3" y="5" width="18" height="14" rx="2"/><path d="m3 7 9 6 9-6"/></svg>Cấu hình email';
      navl.appendChild(a);
    }
    if (navl) {
      const mine = navl.querySelector('[data-hdbk-nav]');
      if (mine) mine.classList.toggle('on', isRoute);
      if (isRoute) navl.querySelectorAll('.nav.on:not([data-hdbk-nav])').forEach((x) => x.classList.remove('on'));
    }
    if (!isRoute) return;
    const view = document.getElementById('view'); if (!view || document.getElementById('hdbk-mailcfg')) return;
    const top = document.getElementById('top'); if (top && top.innerHTML) top.innerHTML = '';
    view.innerHTML = '<div id="hdbk-mailcfg" class="col" style="gap:20px">' + mcHtml() + '</div>';
    mcBind(document.getElementById('hdbk-mailcfg'));
    if (!MC.cfg) mcLoad();
  }

  /* chữ trong trang của artifact nói về Gmail của claude.ai: đổi cho đúng bản web */
  const TEXT_FIX = [
    ['Gửi từ hộp Gmail của bạn (Gmail đã kết nối với Claude), kèm file bảng kê. Lần đầu Claude sẽ hỏi cho phép.', 'Gửi từ địa chỉ email của công ty (mục Cấu hình email), kèm file bảng kê. Khách trả lời sẽ về email nhận phản hồi đã cấu hình, hoặc email của bạn.'],
    ['Gửi từ hộp Gmail của bạn, mỗi khách một email', 'Gửi từ địa chỉ email của công ty (mục Cấu hình email), mỗi khách một email'],
    [' qua Gmail', ' qua email hệ thống']
  ];
  function fixTexts(root) {
    if (!root) return;
    const rules = TEXT_FIX.concat(LABEL_FIX);
    const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    let n; while ((n = w.nextNode())) { const t = n.nodeValue; if (t && (t.indexOf('Gmail') >= 0 || t.indexOf('Claude') >= 0 || t.indexOf('Haiku') >= 0 || t.indexOf('Anthropic') >= 0 || t.indexOf('anthropic') >= 0 || t.indexOf('claude-') >= 0)) { let v = t; rules.forEach(([a, b]) => { v = v.split(a).join(b); }); if (v !== t) n.nodeValue = v; } }
    if (HIDE_NA && root.querySelectorAll) root.querySelectorAll('option[value="gpt4o"], option[value="openai"]').forEach((o) => o.remove());
  }

  ready.then(() => {
    const side = document.getElementById('side'), view = document.getElementById('view'), topBar = document.getElementById('top'), layer = document.getElementById('layer');
    const tick = () => { placeAccount(); mcMount(); fixTexts(view); fixTexts(topBar); fixTexts(layer); };
    // app đôi khi chỉ vẽ lại một phần trong trang: theo dõi cả cây con, gom lại mỗi khung hình
    let raf = 0; const soon = () => { if (!raf) raf = requestAnimationFrame(() => { raf = 0; fixTexts(view); fixTexts(topBar); fixTexts(layer); }); };
    if (view) new MutationObserver(soon).observe(view, { childList: true, subtree: true });
    if (topBar) new MutationObserver(tick).observe(topBar, { childList: true });
    if (layer) new MutationObserver(tick).observe(layer, { childList: true, subtree: true });
    modelInfo.then((info) => { if (applyModelLabels(info)) tick(); });
    if (side) new MutationObserver(tick).observe(side, { childList: true, subtree: true });
    if (view) new MutationObserver(tick).observe(view, { childList: true });
    const appEl = document.getElementById('app'); if (appEl) new MutationObserver(tick).observe(appEl, { attributes: true, attributeFilter: ['class'] });
    window.addEventListener('hashchange', () => { MC.msg = ''; setTimeout(tick, 0); });
    tick();
  });


  /* ================= gửi email bảng kê: thay connector Gmail của claude.ai ================= */
  const mcp = {
    callTool: async (server, tool, input) => {
      await ready;
      /* Cấu hình lên Admin / Beautiful (/api/uts-sys): tool = action, input = tham số. Máy chủ giữ tài khoản dịch vụ */
      if (String(server) === 'xperise-sys') {
        const headers = { 'content-type': 'application/json' }; const { data } = await sb.auth.getSession(); if (data.session) headers.authorization = 'Bearer ' + data.session.access_token;
        let r; try { r = await window.fetch('/api/uts-sys', { method: 'POST', headers, body: JSON.stringify(Object.assign({}, input || {}, { action: tool })) }); } catch (e) { throw err('network', 'Không kết nối được máy chủ.'); }
        const j = await r.json().catch(() => ({})); if (!r.ok) throw err(j.code || 'uts_sys_error', j.error || ('Lỗi (' + r.status + ')'));
        return { payload: j };
      }
      /* Bảng kê MLX: gửi qua API email của admin (/api/mlx-send): tool = status | send */
      if (String(server) === 'xperise-bangke') {
        const headers = { 'content-type': 'application/json' }; const { data } = await sb.auth.getSession(); if (data.session) headers.authorization = 'Bearer ' + data.session.access_token;
        let r; try { r = await window.fetch('/api/mlx-send', { method: 'POST', headers, body: JSON.stringify(Object.assign({}, input || {}, { action: tool })) }); } catch (e) { throw err('network', 'Mất kết nối, chưa rõ đã gửi hay chưa. Kiểm tra trên admin trước khi gửi lại.'); }
        const j = await r.json().catch(() => ({})); if (!r.ok) throw err(j.code || 'mlx_send_error', j.error || ('Lỗi (' + r.status + ')'));
        return { payload: j };
      }
      /* Uts MCP: gọi qua máy chủ (/api/uts), máy chủ giữ địa chỉ và khoá */
      if (/uts|beautiful/i.test(String(server))) {
        const headers = { 'content-type': 'application/json' }; const { data } = await sb.auth.getSession(); if (data.session) headers.authorization = 'Bearer ' + data.session.access_token;
        let r; try { r = await window.fetch('/api/uts', { method: 'POST', headers, body: JSON.stringify({ tool, input: input || {} }) }); } catch (e) { throw err('network', 'Không kết nối được máy chủ để gọi Uts.'); }
        const j = await r.json().catch(() => ({})); if (!r.ok) throw err(j.code || 'uts_error', j.error || ('Lỗi gọi Uts (' + r.status + ')'));
        return { payload: j.payload };
      }
      if (String(server).toLowerCase() !== 'gmail' || tool !== 'send_message') throw err('unsupported_tool', 'Bản web chưa hỗ trợ ' + server + '.' + tool);
      const j = await mailApi('send', input || {}, true);
      return { payload: { id: j.id || '', threadId: j.threadId || '', from: j.from || '' } };
    }
  };

  /* ================= cổng chung ================= */
  const caps = { db, user, sample, assets, downloads, mcp };
  window.claude = Object.assign(window.claude || {}, {
    use: async (name) => { await ready; if (!caps[name]) throw err('unknown_capability', name); return caps[name]; }
  });
})();
