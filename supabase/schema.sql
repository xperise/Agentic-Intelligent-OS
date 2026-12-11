-- Hợp đồng & Bảng kê: lược đồ Supabase cho bản web chạy thật.
-- Kho dữ liệu kiểu tài liệu (giống kho của artifact): mỗi bản ghi là một "doc" trong một "collection".

-- ========== tài liệu ==========
create table if not exists public.docs (
  path        text primary key,              -- 'workflows/abc123'
  collection  text not null,                 -- 'workflows'
  id          text not null,                 -- 'abc123'
  data        jsonb not null default '{}'::jsonb,
  updated_at  timestamptz not null default now(),
  updated_by  uuid default auth.uid()
);
create index if not exists docs_collection_idx on public.docs (collection);
create index if not exists docs_sid_idx on public.docs (collection, (data->>'sid'));
create index if not exists docs_at_idx on public.docs (collection, (data->>'at'));

create or replace function public.docs_touch() returns trigger language plpgsql set search_path = public as $$
begin
  new.updated_at := now();
  new.updated_by := auth.uid();
  return new;
end $$;
drop trigger if exists docs_touch on public.docs;
create trigger docs_touch before insert or update on public.docs
  for each row execute function public.docs_touch();

-- cập nhật một phần (giống update() của Firestore: gộp các trường cấp 1)
create or replace function public.doc_merge(p_path text, p_patch jsonb)
returns void language plpgsql security invoker set search_path = public as $$
begin
  -- cập nhật trước, chỉ chèn khi chưa có: để bản vá một phần (không kèm members) của threads qua được quyền RLS
  update public.docs set data = data || p_patch where path = p_path;
  if not found then
    insert into public.docs (path, collection, id, data)
    values (p_path, split_part(p_path, '/', 1), substr(p_path, length(split_part(p_path, '/', 1)) + 2), p_patch)
    on conflict (path) do update set data = public.docs.data || excluded.data;
  end if;
end $$;

alter table public.docs enable row level security;
drop policy if exists docs_rw on public.docs;
-- quyền đọc/ghi: xem mục "Trò chuyện nhóm" ở cuối tệp (threads chỉ thành viên)

-- realtime cho bảng docs
alter table public.docs replica identity full;
do $$ begin
  alter publication supabase_realtime add table public.docs;
exception when duplicate_object then null; end $$;

-- ========== hồ sơ người dùng ==========
-- id là text để giữ được id người dùng cũ từ bản artifact (dữ liệu chuyển sang tham chiếu id cũ).
create table if not exists public.profiles (
  id         text primary key,
  auth_id    uuid unique references auth.users(id) on delete set null,
  email      text,
  name       text,
  is_admin   boolean not null default false,
  created_at timestamptz not null default now()
);
create unique index if not exists profiles_email_idx on public.profiles (lower(email));

alter table public.profiles enable row level security;
drop policy if exists profiles_read on public.profiles;
create policy profiles_read on public.profiles for select to authenticated using (true);
drop policy if exists profiles_update_own on public.profiles;
create policy profiles_update_own on public.profiles for update to authenticated
  using (auth_id = (select auth.uid())) with check (auth_id = (select auth.uid()));
revoke insert, update, delete on public.profiles from authenticated, anon;
grant update (name) on public.profiles to authenticated;

-- khi có người đăng ký: nối với hồ sơ cũ cùng email (nếu có), không thì tạo mới
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  v_name text := coalesce(nullif(new.raw_user_meta_data->>'name', ''), split_part(new.email, '@', 1));
begin
  update public.profiles
     set auth_id = new.id, name = coalesce(nullif(name, ''), v_name)
   where lower(email) = lower(new.email) and auth_id is null;
  if not found then
    insert into public.profiles (id, auth_id, email, name)
    values (new.id::text, new.id, new.email, v_name)
    on conflict (id) do nothing;
  end if;
  return new;
end $$;
drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();
revoke execute on function public.handle_new_user() from public, anon, authenticated;

create or replace function public.my_profile() returns json
language sql stable security invoker set search_path = public as $$
  select json_build_object('id', id, 'email', email, 'name', name, 'is_admin', is_admin)
    from public.profiles where auth_id = (select auth.uid()) limit 1;
$$;
revoke execute on function public.my_profile() from public, anon;
grant execute on function public.my_profile() to authenticated;
revoke execute on function public.doc_merge(text, jsonb) from public, anon;
grant execute on function public.doc_merge(text, jsonb) to authenticated;

-- ========== file (PDF hợp đồng, ảnh gửi Claude) ==========
insert into storage.buckets (id, name, public)
values ('assets', 'assets', false)
on conflict (id) do nothing;

drop policy if exists assets_read on storage.objects;
create policy assets_read on storage.objects for select to authenticated using (bucket_id = 'assets');
drop policy if exists assets_insert on storage.objects;
create policy assets_insert on storage.objects for insert to authenticated with check (bucket_id = 'assets');
drop policy if exists assets_update on storage.objects;
create policy assets_update on storage.objects for update to authenticated using (bucket_id = 'assets');
drop policy if exists assets_delete on storage.objects;
create policy assets_delete on storage.objects for delete to authenticated using (bucket_id = 'assets');

-- ========== mời thành viên và quyền quản trị ==========
alter table public.profiles add column if not exists invited_by text;
alter table public.profiles add column if not exists invited_at timestamptz;

create or replace function public.is_site_admin() returns boolean
language sql stable security invoker set search_path = public as $$
  select coalesce((select is_admin from public.profiles where auth_id = (select auth.uid()) limit 1), false);
$$;
revoke execute on function public.is_site_admin() from public, anon;
grant execute on function public.is_site_admin() to authenticated;

-- tạo sẵn hồ sơ theo email; khi người đó đăng ký bằng email này sẽ được nối vào hồ sơ
create or replace function public.invite_member(p_email text, p_name text default null, p_admin boolean default false)
returns json language plpgsql security definer set search_path = public as $$
declare
  v_email text := lower(trim(p_email));
  v_me text;
  v_row public.profiles;
begin
  if (select auth.uid()) is null then raise exception 'Cần đăng nhập' using errcode = '42501'; end if;
  if v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then raise exception 'Email chưa hợp lệ' using errcode = '22023'; end if;
  if p_admin and not public.is_site_admin() then raise exception 'Chỉ quản trị mới cấp quyền quản trị' using errcode = '42501'; end if;
  select id into v_me from public.profiles where auth_id = (select auth.uid()) limit 1;
  insert into public.profiles (id, email, name, is_admin, invited_by, invited_at)
  values ('inv_' || substr(md5(random()::text || clock_timestamp()::text), 1, 14), v_email, nullif(trim(p_name), ''), coalesce(p_admin, false), v_me, now())
  on conflict ((lower(email))) do update
    set name = coalesce(nullif(public.profiles.name, ''), excluded.name),
        is_admin = public.profiles.is_admin or excluded.is_admin,
        invited_by = coalesce(public.profiles.invited_by, excluded.invited_by),
        invited_at = coalesce(public.profiles.invited_at, excluded.invited_at)
  returning * into v_row;
  return json_build_object('id', v_row.id, 'email', v_row.email, 'name', v_row.name, 'is_admin', v_row.is_admin, 'joined', v_row.auth_id is not null);
end $$;
revoke execute on function public.invite_member(text, text, boolean) from public, anon;
grant execute on function public.invite_member(text, text, boolean) to authenticated;

create or replace function public.set_site_admin(p_id text, p_admin boolean)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.is_site_admin() then raise exception 'Chỉ quản trị mới đổi quyền' using errcode = '42501'; end if;
  if not p_admin and exists (select 1 from public.profiles where id = p_id and auth_id = (select auth.uid())) then
    raise exception 'Không tự gỡ quyền quản trị của chính mình' using errcode = '42501';
  end if;
  update public.profiles set is_admin = p_admin where id = p_id;
end $$;
revoke execute on function public.set_site_admin(text, boolean) from public, anon;
grant execute on function public.set_site_admin(text, boolean) to authenticated;

-- ========== email gửi đi (cấu hình + nhật ký) ==========
create table if not exists public.mail_settings (
  id int primary key default 1 check (id = 1),
  provider text not null default 'smtp' check (provider in ('smtp', 'resend')),
  from_email text, from_name text, reply_to text,
  smtp_host text, smtp_port int, smtp_secure boolean default true, smtp_user text, smtp_pass text,
  resend_key text, hourly_limit int not null default 120, auth_emails boolean not null default true,
  updated_at timestamptz default now(), updated_by text
);
alter table public.mail_settings enable row level security;
revoke all on public.mail_settings from anon, authenticated;

create table if not exists public.mail_log (
  id bigint generated always as identity primary key,
  at timestamptz not null default now(), kind text not null, to_email text, subject text,
  status text not null, error text, by_user text, message_id text
);
create index if not exists mail_log_at_idx on public.mail_log (at desc);
create index if not exists mail_log_to_idx on public.mail_log (lower(to_email), at desc);
alter table public.mail_log enable row level security;
revoke all on public.mail_log from anon, authenticated;
-- Hàm get_mail_settings(), save_mail_settings(jsonb), recent_mail_log(int): xem migration "mail_settings_and_log"
-- (chỉ quản trị gọi được; không bao giờ trả mật khẩu / API key về trình duyệt).

-- ========== xoá bảng kê (chỉ quản trị) ==========
-- public.delete_statement(p_id text, p_reason text): xoá bảng kê cùng mọi bản điều chỉnh (parent/child),
-- stlines, chats, events gắn với nó; ghi một dòng nhật ký "xoá bảng kê". Xem migration "delete_statement_rpc_fix_event_id".
-- (2026-12-11) Giao diện đã chuyển sang dùng A['st-del'] trong artifact/app.js; hàm này giữ lại để dự phòng.

-- ========== (2026-12-11) Trò chuyện nhóm: chỉ thành viên mới đọc/ghi được ==========
-- collection 'threads' có data.members = [id hồ sơ]; các collection khác giữ nguyên: ai đăng nhập cũng đọc/ghi.
create or replace function public.current_profile_id() returns text
language sql stable security definer set search_path = public as $$
  select id from public.profiles where auth_id = (select auth.uid()) limit 1;
$$;
create or replace function public.thread_visible(d jsonb) returns boolean
language sql stable set search_path = public as $$
  select coalesce(d->'members' ? public.current_profile_id(), false) or coalesce(d->>'createdBy' = public.current_profile_id(), false);
$$;
drop policy if exists docs_rw on public.docs;
drop policy if exists docs_sel on public.docs;
drop policy if exists docs_ins on public.docs;
drop policy if exists docs_upd on public.docs;
drop policy if exists docs_del on public.docs;
create policy docs_sel on public.docs for select to authenticated using (collection <> 'threads' or public.thread_visible(data));
create policy docs_ins on public.docs for insert to authenticated with check (collection <> 'threads' or public.thread_visible(data));
create policy docs_upd on public.docs for update to authenticated using (collection <> 'threads' or public.thread_visible(data)) with check (collection <> 'threads' or public.thread_visible(data));
create policy docs_del on public.docs for delete to authenticated using (collection <> 'threads' or public.thread_visible(data));

-- ========== (2026-12-11) worker máy chủ: agent sàng lọc ở bước duyệt ==========
-- chỉ máy chủ (service role) dùng; khoá chống chạy chồng và ghi kết quả lần chạy gần nhất.
create table if not exists public.worker_state (
  name text primary key,
  lease_until timestamptz,
  last_sig text,
  last_run timestamptz,
  last_result jsonb
);
alter table public.worker_state enable row level security;
create or replace function public.worker_lease(p_name text, p_secs int) returns boolean
language plpgsql security definer set search_path = public as $$
declare ok boolean;
begin
  insert into public.worker_state (name) values (p_name) on conflict (name) do nothing;
  update public.worker_state set lease_until = now() + make_interval(secs => p_secs)
   where name = p_name and (lease_until is null or lease_until < now());
  get diagnostics ok = row_count;
  return ok;
end $$;
revoke all on function public.worker_lease(text, int) from public, anon, authenticated;
grant execute on function public.worker_lease(text, int) to service_role;
