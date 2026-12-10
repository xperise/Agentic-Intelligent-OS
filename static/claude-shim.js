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
    if (/rate limit/i.test(m)) return 'Hệ thống đang tạm giới hạn số email gửi đi. Thử lại sau ít phút, hoặc đăng nhập bằng mật khẩu nếu đã đặt.';
    if (/password should be at least|weak/i.test(m)) return 'Mật khẩu quá yếu: cần ít nhất 8 ký tự.';
    if (/same.*password|different from the old/i.test(m)) return 'Mật khẩu mới phải khác mật khẩu cũ.';
    if (/email not confirmed/i.test(m)) return 'Email chưa được xác nhận. Chọn "Nhận link đăng nhập qua email".';
    return m;
  };
  const red = (t) => '<span style="color:#b42318">' + esc(t) + '</span>';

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
            const name = form.name.value.trim();
            ({ error } = await sb.auth.signInWithOtp({ email: em, options: { emailRedirectTo: location.origin + '/', data: name ? { name } : undefined } }));
          } else {
            ({ error } = await sb.auth.resetPasswordForEmail(em, { redirectTo: location.origin + '/' }));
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

  function accountButtons() {
    const wrap = document.createElement('div');
    wrap.style.cssText = 'position:fixed;right:12px;bottom:12px;z-index:30;display:flex;gap:6px';
    const st = 'padding:6px 12px;border:1px solid #e3e5e8;border-radius:999px;background:#fff;font:500 12px Inter,system-ui,sans-serif;color:#5d6470;cursor:pointer';
    const pw = document.createElement('button'); pw.textContent = 'Đổi mật khẩu'; pw.style.cssText = st;
    pw.onclick = () => passwordDialog({ title: 'Đổi mật khẩu', intro: 'Nhập mật khẩu mới cho ' + esc(session && session.user ? session.user.email : '') + '.' });
    const out = document.createElement('button'); out.textContent = 'Đăng xuất'; out.style.cssText = st;
    out.title = session && session.user ? session.user.email : '';
    out.onclick = async () => { await sb.auth.signOut(); location.hash = ''; location.reload(); };
    wrap.append(pw, out);
    document.body.appendChild(wrap);
  }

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
    // Vào bằng link quên mật khẩu: bắt đặt mật khẩu mới. Vào bằng link lần đầu: mời đặt mật khẩu.
    const meta = (session.user && session.user.user_metadata) || {};
    if (IS_RECOVERY) passwordDialog({ title: 'Đặt mật khẩu mới', required: true });
    else if (!meta.password_set) passwordDialog({ title: 'Đặt mật khẩu cho lần sau', intro: 'Bạn vừa vào bằng link email. Đặt mật khẩu để lần sau chỉ cần nhập email và mật khẩu, không phải chờ email.' });
    return session;
  })();

  /* ================= kho dữ liệu kiểu Firestore trên bảng docs ================= */
  const split = (path) => { const i = path.indexOf('/'); return { col: path.slice(0, i), id: path.slice(i + 1) }; };
  const docSnap = (id, data) => ({ id, exists: data != null, data: () => (data == null ? undefined : JSON.parse(JSON.stringify(data))), metadata: { fromCache: false } });
  const mapErr = (e) => err(e && /quota|size|too large/i.test(e.message || '') ? 'quota_exceeded' : (e && e.code) || 'db_error', e && e.message);

  // một kênh realtime chung, báo cho các listener theo collection
  const listeners = new Set();
  let channel = null;
  // sau mỗi lần ghi, tải lại ngay các listener của collection đó (không chờ realtime)
  const pokeCol = (col) => listeners.forEach((l) => { if (l.col === col && l.poke) l.poke(0); });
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
      const { error } = await sb.from('docs').upsert({ path: this.path, collection: this.col, id: this.id, data: value || {} });
      if (error) throw mapErr(error);
      pokeCol(this.col);
    }
    async update(patch) {
      await ready;
      const { error } = await sb.rpc('doc_merge', { p_path: this.path, p_patch: patch || {} });
      if (error) throw mapErr(error);
      pokeCol(this.col);
    }
    async delete() {
      await ready;
      const { error } = await sb.from('docs').delete().eq('path', this.path);
      if (error) throw mapErr(error);
      pokeCol(this.col);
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
  const INV = { email: '', name: '', admin: false, list: null, busy: false, msg: '', tone: '' };
  const fmtD = (t) => { if (!t) return ''; const d = new Date(t); return String(d.getDate()).padStart(2, '0') + '/' + String(d.getMonth() + 1).padStart(2, '0') + '/' + d.getFullYear(); };
  async function invLoad() {
    const { data, error } = await sb.from('profiles').select('id,name,email,is_admin,auth_id,invited_at,created_at').order('created_at', { ascending: true });
    INV.list = error ? [] : (data || []);
    invPaint();
  }
  async function sendLink(email, name) {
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
      if (admin && !me) acts.push('<button class="btn sm ghost" data-inv="admin" data-id="' + esc(p.id) + '" data-on="' + (p.is_admin ? '0' : '1') + '">' + (p.is_admin ? 'Gỡ quản trị' : 'Cấp quản trị') + '</button>');
      return '<tr><td><b>' + esc(p.name || (p.email ? p.email.split('@')[0] : 'Thành viên')) + '</b>' + (me ? ' <span class="small muted">(bạn)</span>' : '') + '</td><td class="small">' + esc(p.email || '—') + '</td><td>' + st + '</td><td>' + role + '</td><td><div class="row" style="gap:6px;justify-content:flex-end">' + acts.join('') + '</div></td></tr>';
    }).join('');
    return '<div class="row" style="align-items:flex-start"><div class="col" style="gap:4px"><h2>Mời người tham gia trang</h2><p class="sub">Người được mời nhận email có link đăng nhập. Bấm vào là vào trang và đặt mật khẩu, lần sau chỉ cần email và mật khẩu. Ai có email cũng tự đăng ký được ở màn hình đăng nhập.</p></div>'
      + '<button class="btn sm sp" data-inv="copy">Sao chép link trang</button></div>'
      + '<div class="row" style="align-items:flex-end;gap:12px">'
      + '<label class="f" style="flex:2 1 240px">Email<input type="email" id="inv-email" placeholder="ten@congty.vn" value="' + esc(INV.email) + '"></label>'
      + '<label class="f" style="flex:2 1 200px">Họ tên (không bắt buộc)<input type="text" id="inv-name" placeholder="Nguyễn Văn A" value="' + esc(INV.name) + '"></label>'
      + (admin ? '<label class="chk" style="flex:1 1 160px;padding-bottom:10px"><input type="checkbox" id="inv-admin"' + (INV.admin ? ' checked' : '') + '><span>Quản trị toàn trang</span></label>' : '')
      + '<button class="btn pri" data-inv="send"' + (INV.busy ? ' disabled' : '') + '>' + (INV.busy ? 'Đang gửi…' : 'Gửi lời mời') + '</button></div>'
      + (INV.msg ? '<div class="alert ' + (INV.tone || 'info') + '">' + INV.msg + '</div>' : '')
      + (L == null ? '<p class="small muted">Đang tải danh sách…</p>'
        : '<div class="tw"><table><thead><tr><th>Người dùng</th><th>Email</th><th>Trạng thái</th><th>Quyền</th><th></th></tr></thead><tbody>' + (rows || '<tr><td colspan="5" class="muted">Chưa có ai.</td></tr>') + '</tbody></table></div>')
      + '<p class="small muted">Quản trị toàn trang có quyền như người thiết lập ở mọi workflow. Để giao việc, thêm người vào vai trò ở bước Vai trò của workflow (người đã mời ở đây tìm được theo tên hoặc email).</p>';
  }
  function invPaint() { const el = document.getElementById('hdbk-invite'); if (el) { el.innerHTML = invHtml(); invBind(el); } }
  function invBind(el) {
    const e = el.querySelector('#inv-email'), n = el.querySelector('#inv-name'), a = el.querySelector('#inv-admin');
    if (e) e.oninput = () => { INV.email = e.value; };
    if (n) n.oninput = () => { INV.name = n.value; };
    if (a) a.onchange = () => { INV.admin = a.checked; };
    if (e) e.onkeydown = (ev) => { if (ev.key === 'Enter') { ev.preventDefault(); invAct('send', {}); } };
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
        ? say('warn', 'Đã thêm <b>' + esc(email) + '</b> nhưng chưa gửi được email (' + esc(mailErr.message) + '). Gửi tạm link trang cho họ: họ nhập email này ở màn hình đăng nhập là vào được.')
        : say('ok', 'Đã gửi link đăng nhập tới <b>' + esc(email) + '</b>' + (data && data.is_admin ? ', kèm quyền quản trị' : '') + '.');
    }
    if (act === 'resend') {
      const err2 = await sendLink(d.email, d.name);
      return err2 ? say('warn', 'Chưa gửi lại được (' + esc(err2.message) + '). Thử lại sau ít phút.') : say('ok', 'Đã gửi lại link tới <b>' + esc(d.email) + '</b>.');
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
  });

  /* ================= cổng chung ================= */
  const caps = { db, user, sample, assets, downloads };
  window.claude = Object.assign(window.claude || {}, {
    use: async (name) => { await ready; if (!caps[name]) throw err('unknown_capability', name); return caps[name]; }
  });
})();
