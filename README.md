# Hợp đồng & Bảng kê (bản web)

Bản chạy thật của artifact **Hợp đồng & Bảng kê · POC** trên claude.ai, deploy lên Vercel, dữ liệu và đăng nhập ở Supabase.

## Cách hoạt động

Artifact dùng runtime của Claude (`window.claude.use(...)`) cho kho dữ liệu, người dùng, gọi Claude, lưu file và tải file. Bản web giữ nguyên `app.js`, `core.js` của artifact và thay runtime đó bằng `static/claude-shim.js`:

| Runtime artifact | Bản web |
|---|---|
| `db` (doc / collection / onSnapshot) | Bảng `public.docs` trên Supabase + Realtime |
| `user` (me, isOwner, profiles, search) | Supabase Auth (link đăng nhập qua email) + bảng `public.profiles` |
| `sample` (gọi Claude, ảnh, công cụ) | `api/sample.js` trên Vercel gọi Anthropic API hoặc OpenAI API, khoá API chỉ ở máy chủ |
| `assets` + `/_blob/<id>` | Supabase Storage, bucket `assets` (riêng tư, link có chữ ký) |
| `downloads` | Tải file thẳng trong trình duyệt |
| `mcp` → `Gmail.send_message` (gửi bảng kê cho khách) | `api/mail.js?action=send`: gửi bằng địa chỉ email của công ty (SMTP hoặc Resend) cấu hình ở trang **Cấu hình email** |

## Thư mục

- `artifact/` — file chép nguyên từ artifact. **Không sửa tay**; đồng bộ lại khi artifact có bản mới.
- `static/` — lớp thay thế runtime và thư viện supabase-js.
- `api/sample.js` — hàm máy chủ gọi Claude.
- `scripts/build.mjs` — dựng `dist/`: chép `artifact/` + `static/`, sinh `config.js`, chèn script vào `index.html`.
- `supabase/schema.sql` — bảng, quyền (RLS), Realtime, Storage.

## Biến môi trường (Vercel)

| Biến | Ý nghĩa |
|---|---|
| `SUPABASE_URL` | URL dự án Supabase |
| `SUPABASE_ANON_KEY` | Khoá anon (công khai, quyền bị giới hạn bởi RLS) |
| `ANTHROPIC_API_KEY` hoặc `OPENAI_API_KEY` | Khoá AI, **chỉ đặt ở Vercel**, không đưa vào mã. Có khoá nào dùng nhà cung cấp đó (ưu tiên Anthropic) |
| `AI_PROVIDER` | Tuỳ chọn: `anthropic` hoặc `openai`, để ép chọn khi có cả hai khoá |
| `SUPABASE_SERVICE_ROLE_KEY` | Khoá secret / service_role của Supabase, **chỉ đặt ở Vercel**. Máy chủ dùng để đọc cấu hình email (kể cả mật khẩu SMTP), tạo link đăng nhập và ghi nhật ký gửi |
| `MODEL_QUICK` / `MODEL_DEFAULT` / `MODEL_COMPLEX` | Tuỳ chọn. Mặc định Anthropic: Haiku / Sonnet / Opus 5.5; OpenAI: gpt-6-luna / gpt-6.1-terra / gpt-6.2-astra. Ba mức này ứng với lựa chọn Haiku / Sonnet / Opus trong giao diện |

## Đồng bộ khi artifact có bản mới

Thay các file trong `artifact/` bằng bản mới nhất (giữ nguyên tên và thư mục), commit lên `main`. Vercel tự deploy.
Nếu bản mới dùng thêm khả năng runtime khác (ví dụ một `window.claude.use('...')` mới) thì cần bổ sung vào `static/claude-shim.js`.

## Thành viên và đăng nhập

- Đăng nhập bằng **email + mật khẩu**. Lần đầu (hoặc chưa có mật khẩu) nhận link qua email, vào xong được mời đặt mật khẩu. Có *Quên mật khẩu* (gửi link đặt lại) và nút *Đổi mật khẩu* ở góc dưới.
- Link email mở được trên thiết bị khác với nơi bấm gửi.
- Trang **Thành viên** có thêm phần *Mời người tham gia trang* (chỉ có ở bản web, gắn từ `static/claude-shim.js`): nhập email (và họ tên), bấm *Gửi lời mời*. Hệ thống tạo sẵn hồ sơ và gửi link đăng nhập; khi người đó bấm link, tài khoản được nối vào hồ sơ đã mời. Quản trị có thể cấp hoặc gỡ quyền quản trị, gửi lại link.
- Ai có email cũng tự đăng ký được ở màn hình đăng nhập.
- Dịch vụ email mặc định của Supabase chỉ gửi được vài email mỗi giờ. Khi đông người dùng, cấu hình SMTP riêng trong Supabase (Authentication → Emails).

## Email gửi đi

- Trang **Cấu hình email** (`#mailcfg`, chỉ quản trị, có trên thanh bên): chọn mẫu Google Workspace / Microsoft 365 / Resend / SMTP khác, nhập email gửi đi, tên người gửi, mật khẩu ứng dụng (hoặc API key), giới hạn mỗi giờ; *Gửi thử*; xem nhật ký gửi.
- Địa chỉ này dùng cho: nút **Gửi email ngay** của bảng kê (thay connector Gmail của claude.ai), và email đăng nhập, mời thành viên, quên mật khẩu (tiếng Việt, thay email mặc định của Supabase vốn giới hạn vài thư mỗi giờ).
- Khách trả lời thư bảng kê sẽ về *Email nhận phản hồi*; để trống thì về email người bấm gửi.
- Chưa cấu hình hoặc máy chủ mail lỗi: email đăng nhập tự quay về email mặc định của Supabase.
- Mật khẩu SMTP / API key lưu ở bảng `mail_settings` (không client nào đọc được); chỉ máy chủ đọc bằng `SUPABASE_SERVICE_ROLE_KEY`.

## Quản trị

- **Xoá bảng kê** nay nằm sẵn trong artifact (`A['st-del']` trong `artifact/app.js`), chạy giống nhau trên claude.ai và bản web. Hàm SQL `public.delete_statement` vẫn còn trong database nhưng giao diện không dùng nữa.

## Hai chiều đồng bộ

`artifact/WEB-DEPLOY.md` là file ghi chú nằm trong cả artifact lẫn repo: địa chỉ web, cách đồng bộ, quy ước (tính năng nghiệp vụ sửa ở artifact, hạ tầng ở bản web) và nhật ký thay đổi. Khi thêm tính năng nghiệp vụ trên web, viết nó vào artifact rồi đồng bộ về, đồng thời ghi vào nhật ký trong file này.

Người có `profiles.is_admin = true` có quyền như chủ artifact (quản trị mọi workflow). Đặt trong Supabase:

```sql
update public.profiles set is_admin = true where lower(email) = 'ten@congty.vn';
```

## Agent sàng lọc chạy ở máy chủ (`api/gate-worker.js`)

Logic sàng lọc và agent duyệt vẫn nằm trong artifact (`gateTick`, `A.review` trong `artifact/app.js`). Bản web thêm một worker để chúng chạy cả khi không ai mở trang:

- Supabase `pg_cron` (job `gate-worker`) gọi `POST /api/gate-worker` mỗi phút, kèm header `x-worker-secret` (khoá nằm trong Supabase Vault `gate_worker_secret` và Vercel env `GATE_WORKER_SECRET`).
- Worker tìm hồ sơ đang chờ agent sàng lọc (`lib/gate.js`, cùng điều kiện với `gateTick`). Không có thì trả về ngay.
- Có việc thì mở chính trang web trong Chromium chạy ngầm (`@sparticuz/chromium` + `puppeteer-core`) bằng tài khoản máy `gate-bot@agentic-intelligent-os.vercel.app` ("Agent sàng lọc (máy chủ)", quản trị toàn trang), chờ `gateTick` xử lý xong hoặc tối đa ~250 giây.
- Bảng `worker_state` giữ khoá chống chạy chồng và kết quả lần chạy gần nhất; nếu cùng danh sách việc mà lần trước không tiến triển thì chờ 10 phút mới thử lại.
- Kiểm tra nhanh: `POST /api/gate-worker?probe=1` (kèm khoá) mở trang bằng tài khoản máy rồi báo lại, không chờ việc.
- **Bước "Hai bước: agent duyệt → người duyệt"** (`split: 'tach'`): artifact cho agent bước sau duyệt ngay trong trình duyệt của người vừa duyệt/nộp (`autoAgentApprove`). Nếu sau 3 phút kể từ lần duyệt/nộp gần nhất agent vẫn chưa duyệt (`rvFresh` sai, thường do người đó đóng trang), worker nhận việc (`kind: 'rv'`): mở `#st-<id>` để app tải dòng bảng kê rồi bấm thao tác `review` qua bộ xử lý `data-a` chung của app, chờ kết luận được lưu. Bước có bật Agent sàng lọc thì để `gateTick` lo.
- `stRound` (vòng duyệt, dùng để biết agent sàng lọc đã chạy chưa) không tính dòng `approvals` "agent duyệt", giống `app.js` từ bản 2026-12-14; trước đó bước bật cả Agent sàng lọc và "Hai bước" làm agent chạy lặp lại không dừng.
- Lớp giả lập `db` (`static/claude-shim.js`): `set` / `update` / `delete` chỉ xong khi các listener `onSnapshot` của collection đó đã nhận dữ liệu mới, như runtime claude.ai. Code ngay sau `await save()` (vd. `runGateSt` đọc kết quả `A.review`) thấy bản mới; trước đó agent sàng lọc luôn báo "chưa rà được" và không trả về.

## Trò chuyện nhóm chỉ thành viên xem được

Quyền RLS trên `docs`: collection `threads` chỉ đọc/ghi được khi hồ sơ của người dùng nằm trong `data.members` (hoặc là `data.createdBy`). Các collection khác giữ như cũ. `doc_merge` cập nhật trước rồi mới chèn, để bản vá một phần của threads qua được RLS.

## Thông báo, email và mời người (`api/notif-worker.js`, `lib/notif.js`)

- Supabase `pg_cron` (job `notif-worker`) gọi `POST /api/notif-worker` mỗi phút, cùng khoá `x-worker-secret` với gate-worker. Kết quả lần chạy gần nhất ở bảng `worker_state` (dòng `notif`).
- **Sắp quá hạn:** bảng kê đang chờ duyệt ở bước có SLA (giờ) mà còn ít hơn min(2 giờ, 25% SLA) → ghi `notifs` `kind: 'qua_han'` cho người của vai trò, mỗi lượt tới bước một lần (id `qh-…` cố định). Hạn đã qua quá 7 ngày thì không báo.
- **Email theo thông báo:** `notifs` có `emailKind`, người nhận chưa đọc sau 2 phút, `prefs/<to>.email[emailKind] !== false` → gom mọi tin chờ của một người thành một thư, ghi `notifs.mailed`. Chỉ gửi tin trong 2 ngày; chưa cấu hình email gửi đi thì chờ.
- **Mời vào vai trò:** mỗi bộ (workflow đang chạy, vai trò, email) một email mời, kể cả người đã có tài khoản (người chưa có thì tạo hồ sơ, link mời; đã có thì link đăng nhập). Email nêu tên quy trình, ngày kích hoạt, người mời, vai trò, các bước phụ trách và link `#role-<wf>-<vai trò>`. Ghi ở bảng `wf_invites`; bỏ qua người tạo workflow tự thêm mình, người đã nhận vai trò, workflow chưa kích hoạt. Dòng người trong vai trò có `invitedAt` khác lần gửi trước → gửi lại; `by` (mã người mời) nếu có thì ghi tên người đó, không thì người tạo workflow. Các bộ có sẵn trước 15/12 18:20 có trạng thái `baseline`.
- Agent duyệt trước chạy ở máy chủ thì thông báo `agent_duyet` do chính `A.review` của artifact ghi (worker chạy code artifact trong Chromium ngầm).

## Sửa / xoá tài khoản (`api/members.js`)

- Bảng "Mời người tham gia trang" (trang Thành viên) có nút **Sửa** (họ tên, email đăng nhập) và **Xoá** cho quản trị.
- Đổi email: đổi cả email đăng nhập Supabase và các chỗ workflow ghi email cũ (`roles[*].people[].email`, `adminEmails`).
- Xoá: gỡ khỏi `roles[*].people`, `admins`, `adminEmails`, `accepted` của mọi workflow (ghi bằng `doc_merge`, chỉ các khoá đó); agent họ phụ trách chuyển sang người xoá; xoá `notifs`, `prefs` của họ, người dùng Supabase và dòng `profiles`. Chặn tự xoá, xoá tài khoản máy, xoá quản trị cuối cùng.

## Email theo bước duyệt (`lib/notif.js`, mục 4)

- App chỉ ghi `notifs` cho người có `uid` trong vai trò, nên người được thêm bằng email không nhận gì. Worker thông báo tự theo dõi hồ sơ:
  - bảng kê chờ duyệt (`submitted`, `cao_ok`, `hod_ok`, `review`) → người của vai trò ở bước đó; bị trả về (`returned`) → Kế toán;
  - hợp đồng chờ duyệt tham số (`submitted`) → vai trò của bước `ctreview`; bị trả về → Kế toán.
- Mỗi (loại, hồ sơ, vai trò, lượt tới bước, người nhận) một lần, ghi ở bảng `step_mails`; gom mọi hồ sơ mới của một người vào một thư. Chỉ hồ sơ tới bước trong 3 ngày gần nhất.
- Thư nêu quy trình (tên, ngày kích hoạt), bước và vai trò, hạn SLA, tổng tiền, người chuyển tới, kết luận agent duyệt trước, lý do trả về, link mở hồ sơ.
- Bước "Hai bước": chờ agent duyệt trước xong (tối đa 10 phút) rồi mới gửi. Bỏ qua người vừa thao tác và người tắt loại email đó (`prefs/<uid>.email.cho_duyet | tra_ve = false`).
- `notifs` chờ duyệt / trả về của app có `sid` hoặc `ctid` không gửi email nữa (`mailed.why = 'step_mail'`), tránh trùng.

## Cấu hình lên hệ thống UTS (`api/uts-sys.js`, `lib/utssys.js`)

Trang hợp đồng (Đặt cấu hình / Đang hiệu lực) có thẻ "Cấu hình lên hệ thống": đối chiếu tham số hợp đồng với Admin (hạn mức tháng = Contract Information › Monthly limit, `update_corporate_contract`) và Beautiful (Điều khoản DN: `POST /ledger/corporate-terms`, `POST /ledger/corporate-pricing`, chỉ thêm phiên bản), rồi đẩy phần khác. Shim chuyển `mcp.callTool('xperise-sys', action, input)` sang `/api/uts-sys`.

- Biến: `UTS_SERVICE_EMAIL`, `UTS_SERVICE_PASSWORD` (bắt buộc, tài khoản admin; máy chủ băm MD5 rồi gọi `POST /api/v1/user/session/new`, token giữ 25 phút). Tuỳ chọn: `UTS_ACCOUNT_API_URL` (mặc định `https://api-prod.uts.network`), `UTS_CORPORATE_API_URL` (`https://api-corporate.uts.network/graphql/v1`), `UTS_LEDGER_API_URL` (`https://gw.uts.network/chat-bot`, production như trang beautiful.uts.network; `gw-staging` là môi trường thử).
- Token đăng nhập dùng chung giữa các instance ở bảng `svc_tokens` (RLS, chỉ service role); 429 thì chờ và đọc lại token chung.
- Quyền đẩy: người thiết lập workflow của hợp đồng hoặc quản trị trang. Nhật ký: bảng `uts_push_log` (RLS, chỉ service role).
- Kiểm tra đọc từ SQL (không ghi gì): `net.http_post` tới `/api/uts-sys` với header `x-worker-secret` (khoá trong vault `gate_worker_secret`), body `{"action":"read","corporate_id":"..."}`; khoá này chỉ mở `status`, `find`, `read`, `periods`.


## Gửi bảng kê taxi MLX cho khách (`api/mlx-send.js`)

- Gửi qua API email của hệ thống UTS: `POST <UTS_NOTIF_API_URL, mặc định https://notification-center.uts.network>/corporate-emails/send`, bằng tài khoản dịch vụ UTS (cần system admin). Người nhận do hệ thống giữ theo `corporate_id`; trang chỉ gửi mã bảng kê và file.
- Action: `status`, `recipients { doc, id }`, `send { doc, id, file, resend }`, `probe` (chỉ worker, không gửi gì). `MLX_MAIL_DISABLED=1` thì khoá gửi.
- Sau mỗi lần gửi: tải lại file qua link trong email để so mã băm, xem tên công ty có trong file; ghi bảng `mlx_send_log` (không ghi link).
