# Bản web của artifact này — đọc trước khi sửa

Artifact "Hợp đồng & Bảng kê · POC" đang chạy song song ở 2 nơi:

| | claude.ai (artifact) | Bản web |
|---|---|---|
| Địa chỉ | https://claude.ai/artifact/Rop3pgXZuum2fXKkshyoXX | https://agentic-intelligent-os.vercel.app |
| Mã nguồn | Chính artifact này | GitHub `xperise/Agentic-Intelligent-OS` (thư mục `artifact/` = bản sao y nguyên các file ở đây) |
| Dữ liệu | Database của artifact | Supabase (dự án `Agentic-Intelligent-OS`) — **tách riêng, không tự đồng bộ dữ liệu** |
| AI | Claude | OpenAI: GPT-6 Luna / GPT-6.1 Terra / GPT-6.2 Astra (nhãn trên giao diện tự đổi) |

## Đồng bộ chạy thế nào

- **Artifact → web**: khi được yêu cầu, Claude (chat triển khai web) đọc phiên bản mới nhất, chép các file vào `artifact/`, chạy thử, đẩy lên GitHub; Vercel tự deploy. Không sửa gì trong `app.js`/`core.js` khi chép.
- **Web → artifact**: tính năng nghiệp vụ làm trên web sẽ được viết lại thẳng vào artifact (như "Xoá bảng kê"), để cả hai bên dùng chung một mã.
- Bản web chạy artifact qua một lớp `claude-shim.js` giả lập `window.claude.use('db' | 'user' | 'sample' | 'assets' | 'downloads' | 'mcp')` trên Supabase/Vercel.

## Quy ước khi sửa artifact

1. **Tính năng nghiệp vụ** (màn hình, quy trình, quyền theo vai trò, nút bấm…) → sửa ở artifact. Chỉ dùng API `window.claude.use(...)` như hiện tại thì bản web tự chạy được.
2. **Hạ tầng** (đăng nhập, mời thành viên, gửi email thật, khoá AI) → chỉ có ở bản web, không cần làm ở artifact.
3. Báo lại khi:
   - dùng thêm capability mới của `window.claude.use` hoặc connector mới ngoài `Gmail.send_message` (bản web cần viết thêm phần giả lập);
   - đổi tên collection/trường dữ liệu đang có (dữ liệu trên Supabase có thể cần chuyển);
   - đổi mã model trong `MODELS` (bản web ánh xạ quick/default/complex sang model OpenAI).
4. Các truy vấn db nên giữ dạng `collection().where(field, '==', value)` / `orderBy` / `limit` / `doc().set|update|delete` / `onSnapshot` — lớp shim hỗ trợ các dạng này.

## Những gì chỉ có ở bản web

- **Đăng nhập**: email + mật khẩu, hoặc link qua email; lần đầu vào bằng link sẽ được yêu cầu đặt mật khẩu; có "Quên mật khẩu". Ai có email cũng đăng ký được.
- **Thành viên**: trang Thành viên có ô mời người khác qua email. Quản trị toàn trang: cột `is_admin` trong bảng `profiles` (quản trị = `S.owner` trong artifact).
- **Email**: trang "Cấu hình email" (chỉ quản trị) — đang gửi từ `cs@uts.network` qua Google Workspace SMTP, tên "CS Xperise". `Gmail.send_message` của artifact được chuyển sang máy chủ này; email đăng nhập/mời cũng gửi từ đây.
- **Quyền quản trị**: tự kiểm tra lại mỗi 60 giây, đổi quyền thì trang tự tải lại; quản trị dùng được "Đang làm với vai trò" với mọi vai trò.

## Nhật ký thay đổi

- 2026-12-11 — Email gửi khách có **chân thư xperise** (`MAIL_FT`, `mailFooter()`, `mailFooterText()` trong `app.js`): logo, Điều khoản | Chính sách | Liên hệ, nút App Store / Google Play, địa chỉ, hotline, email, bản quyền. Có ở bản HTML lẫn bản chữ thường. Sửa link/địa chỉ thì chỉ cần sửa `MAIL_FT`.
- 2026-12-11 — Nút App Store / Google Play trong chân thư dùng ảnh `https://files.uts.network/email_assets/appstore_badge.png` và `google_store_badge.png` (`MAIL_FT.iosImg`, `MAIL_FT.androidImg`).
- 2026-12-11 — Thêm **Xoá bảng kê** vào artifact (`A['st-del']`, nút ở đầu trang bảng kê, chỉ người thiết lập/quản trị): xoá cả chuỗi bản điều chỉnh (parent/child), `stlines` theo `sid`, `chats` và `events` theo `target`, ghi nhật ký "xoá bảng kê". Bản web bỏ phiên bản riêng của mình và dùng bản này.
- 2026-12-11 — Đồng bộ: Xoá workflow ở mọi trạng thái (khi chưa có hợp đồng/bảng kê).
- 2026-12-10 — Bản web: gửi email qua SMTP, trang cấu hình email, đăng nhập bằng mật khẩu, mời thành viên, chuyển AI sang OpenAI (Responses API).
