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
    auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, flowType: 'pkce' }
  });
  window.__sb = sb;
  const BUCKET = 'assets';
  const uuid = () => (crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2));
  const err = (code, message) => Object.assign(new Error(message || code), { code });

  /* ================= đăng nhập ================= */
  let session = null;
  let profile = null;
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  function loginScreen() {
    return new Promise((resolve) => {
      const el = document.createElement('div');
      el.id = 'hdbk-login';
      el.style.cssText = 'position:fixed;inset:0;z-index:100;display:grid;place-items:center;padding:16px;background:var(--color-canvas-secondary,#f4f5f7);font-family:Inter,system-ui,sans-serif';
      el.innerHTML = '<form style="width:min(420px,100%);background:#fff;border:1px solid #e3e5e8;border-radius:20px;padding:28px;display:flex;flex-direction:column;gap:14px">'
        + '<div style="font:700 24px/32px Merriweather,serif;letter-spacing:-.02em">Hợp đồng &amp; Bảng kê</div>'
        + '<p style="margin:0;color:#5d6470;font-size:14px;line-height:22px">Nhập email để nhận đường link đăng nhập. Lần đầu dùng, điền thêm họ tên để đồng nghiệp nhận ra bạn.</p>'
        + '<label style="display:flex;flex-direction:column;gap:6px;font-weight:600;font-size:14px">Email<input name="email" type="email" required autocomplete="email" style="min-height:40px;padding:8px 12px;border:1px solid #cfd3d9;border-radius:10px;font:inherit;font-weight:400"></label>'
        + '<label style="display:flex;flex-direction:column;gap:6px;font-weight:600;font-size:14px">Họ tên <span style="font-weight:400;color:#5d6470;font-size:12px">(chỉ cần lần đầu)</span><input name="name" type="text" autocomplete="name" style="min-height:40px;padding:8px 12px;border:1px solid #cfd3d9;border-radius:10px;font:inherit;font-weight:400"></label>'
        + '<button type="submit" style="min-height:42px;border:0;border-radius:10px;background:#0f766e;color:#fff;font:600 14px Inter,system-ui,sans-serif;cursor:pointer">Gửi link đăng nhập</button>'
        + '<div data-msg style="font-size:13px;line-height:20px;color:#5d6470"></div></form>';
      document.body.appendChild(el);
      const form = el.querySelector('form');
      const msg = el.querySelector('[data-msg]');
      form.onsubmit = async (e) => {
        e.preventDefault();
        const email = form.email.value.trim();
        const name = form.name.value.trim();
        form.querySelector('button').disabled = true;
        msg.textContent = 'Đang gửi…';
        const { error } = await sb.auth.signInWithOtp({
          email,
          options: { emailRedirectTo: location.origin + location.pathname, data: name ? { name } : undefined }
        });
        form.querySelector('button').disabled = false;
        msg.innerHTML = error
          ? '<span style="color:#b42318">Chưa gửi được: ' + esc(error.message) + '</span>'
          : 'Đã gửi link tới <b>' + esc(email) + '</b>. Mở email và bấm link để vào trang (có thể nằm trong thư rác).';
      };
      const { data: sub } = sb.auth.onAuthStateChange((_ev, s) => {
        if (s) { sub.subscription.unsubscribe(); el.remove(); resolve(s); }
      });
    });
  }

  function logoutButton() {
    const b = document.createElement('button');
    b.textContent = 'Đăng xuất';
    b.title = session && session.user ? session.user.email : '';
    b.style.cssText = 'position:fixed;right:12px;bottom:12px;z-index:30;padding:6px 12px;border:1px solid #e3e5e8;border-radius:999px;background:#fff;font:500 12px Inter,system-ui,sans-serif;color:#5d6470;cursor:pointer';
    b.onclick = async () => { await sb.auth.signOut(); location.hash = ''; location.reload(); };
    document.body.appendChild(b);
  }

  const ready = (async () => {
    const { data } = await sb.auth.getSession();
    session = data.session || (await loginScreen());
    // Hồ sơ: id có thể là id cũ từ bản artifact (đã chuyển dữ liệu) nếu trùng email.
    const { data: p, error } = await sb.rpc('my_profile');
    if (error) console.warn('my_profile', error);
    profile = p || { id: session.user.id, email: session.user.email, name: (session.user.user_metadata || {}).name || session.user.email.split('@')[0], is_admin: false };
    sb.auth.onAuthStateChange((ev, s) => { session = s; if (ev === 'SIGNED_OUT') location.reload(); });
    logoutButton();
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

  /* ================= cổng chung ================= */
  const caps = { db, user, sample, assets, downloads };
  window.claude = Object.assign(window.claude || {}, {
    use: async (name) => { await ready; if (!caps[name]) throw err('unknown_capability', name); return caps[name]; }
  });
})();
