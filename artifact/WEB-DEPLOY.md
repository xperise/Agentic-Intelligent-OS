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
- **Email**: trang "Cấu hình email" (chỉ quản trị) — đang gửi từ `cs@xperise.com` (alias của hộp `info@xperise.com`) qua Google Workspace SMTP, tên "CS Xperise", phản hồi về `cs@xperise.com`. `Gmail.send_message` của artifact được chuyển sang máy chủ này; email đăng nhập/mời cũng gửi từ đây.
- **Quyền quản trị**: tự kiểm tra lại mỗi 60 giây, đổi quyền thì trang tự tải lại; quản trị dùng được "Đang làm với vai trò" với mọi vai trò.
- **Agent sàng lọc chạy cả khi không ai mở trang**: mỗi phút máy chủ kiểm tra hồ sơ đang chờ sàng lọc (cùng điều kiện với `gateTick`); có việc thì mở chính trang web trong trình duyệt chạy ngầm bằng tài khoản máy **"Agent sàng lọc (máy chủ)"** (`gate-bot@agentic-intelligent-os.vercel.app`, quản trị toàn trang) để `gateTick` của artifact tự chạy. Logic sàng lọc vẫn chỉ nằm trong `app.js`: sửa `gateTick` / `runGateSt` / `runGateCt` hoặc điều kiện chọn hồ sơ thì báo lại để bản web sửa phần tìm việc (`lib/gate.js`) cho khớp. Trong nhật ký, việc do worker làm ghi tên tài khoản máy này.
- **Agent duyệt trước ở bước "Hai bước" chạy cả khi người vừa duyệt đã đóng trang**: `autoAgentApprove` vẫn chạy ở trình duyệt như cũ. Nếu 3 phút sau lần duyệt/nộp gần nhất agent của bước đó vẫn chưa duyệt (`rvFresh` sai), worker máy chủ mở `#st-<id>` bằng tài khoản máy rồi gọi thao tác `review` qua bộ xử lý `data-a` chung (như bấm "Cho agent duyệt"). Đổi `splitStep` / `rvFresh` / `A.review`, tên thao tác `review` hay route `#st-<id>` thì báo lại để bản web sửa `lib/gate.js` / `api/gate-worker.js`.
- **Trò chuyện nhóm chỉ thành viên xem được**: cơ sở dữ liệu chặn collection `threads` theo `members` (và `createdBy`), kể cả với quản trị. Thêm người vào nhóm thì phải ghi vào `members` như hiện tại.

## Nhật ký thay đổi

- 2026-12-15 — **Quản trị sửa được tham số hợp đồng** (sửa `app.js`): khi đang làm với vai trò Người thiết lập và hợp đồng đã có tệp (mọi trạng thái trừ lúc Kế toán/người duyệt đang làm), bảng tham số và phần "Cách dựng bảng kê" mở ô sửa; thẻ "Quản trị sửa tham số" bắt ghi lý do, thao tác mới `ct-adsave` lưu `params`/`cfg`, giữ nguyên trạng thái hợp đồng và ghi lịch sử từng trường cũ → mới. Cần chép vào artifact.
- 2026-12-15 — **Sửa lỗi dựng bảng kê "Cannot convert undefined or null to object"** (sửa `tmpl.js` và `app.js`): với mẫu có sheet tách theo phòng ban (`perGroup`, ví dụ Toshiba), `Tmpl.fill` ghi thống kê sheet không có `sums`, nên `planRun` gọi `Object.entries(undefined)` và cả lần dựng dừng. Giờ sheet `perGroup` cộng `sums` của từng phòng ban, và `planRun` chịu được `sums` trống. Cần chép 2 chỗ này vào artifact.
- 2026-12-14 — **Sửa agent sàng lọc chạy lặp** (sửa `app.js`, 2 chỗ): bước bật cả Agent sàng lọc và "Hai bước" thì `gateTick` gọi agent lặp lại không dừng, vì `A.review` ở chế độ hai bước thêm dòng `approvals` "agent duyệt" làm `stRound` đổi (thử cục bộ: 228 lần gọi AI trong 45 giây). Giờ `stRound` và vòng ghi cho bước trước trong `runGateSt` không tính các dòng `act === 'agent duyệt'`; `lib/gate.js` của bản web sửa khớp. Thử lại: 1 lần gọi AI; lỗi nặng vẫn trả về đúng.
- 2026-12-14 — Bản web: **worker máy chủ lo luôn bước "Hai bước: agent duyệt → người duyệt"** khi người vừa duyệt đã đóng trang (xem mục trên). Lớp `db` của bản web giờ chỉ báo ghi xong khi các listener `onSnapshot` đã nhận dữ liệu mới (như runtime claude.ai): trước đó trên web agent sàng lọc luôn báo "chưa rà được" và không trả về được.
- 2026-12-11 — **Gõ @ trong Trò chuyện nhóm, thêm agent của thành viên** (sửa `app.js`, `index.html`): gõ `@` trong ô nhắn nhóm hiện danh sách để chọn (mũi tên lên/xuống, Enter hoặc Tab để chọn, Esc để đóng): `@tat-ca`, agent đang trong nhóm, người trong nhóm, và agent chưa trong nhóm (chọn thì tự thêm vào nhóm). Mọi thành viên thêm được agent của người khác trong nhóm: agent người đó phụ trách hoặc agent của vai trò người đó giữ (`agentsOfUser`). Mọi thành viên bỏ được agent khỏi nhóm. Tên được gắn @ hiện đậm trong tin nhắn. Dữ liệu mới, không bắt buộc: `threads.agentOf` `{<agentId>: uid}` (agent được thêm vào nhóm với tư cách agent của ai). Gắn @ một người chỉ hiện trong tin nhắn, chưa gửi thông báo.
- 2026-12-11 — **Gộp "Trợ lý của tôi" vào tab "Trò chuyện"** (chỉ sửa `app.js`): menu trái chỉ còn mục **Trò chuyện**. Cột trái có nhóm "Trợ lý" (chat riêng với từng agent của mình và agent chung) và nhóm "Cuộc trò chuyện" (chat nhóm). Đường dẫn chat riêng đổi thành `#chat-dm-<agentId>`; `#mychat` và `#mychat-<agentId>` tự chuyển sang đó. `#chat` không có id thì mở trợ lý đầu tiên. Không đổi dữ liệu, collection hay capability.
- 2026-12-11 — Bản web: **agent sàng lọc chạy ở máy chủ** (worker mỗi phút, tài khoản máy "Agent sàng lọc (máy chủ)") và **quyền xem Trò chuyện theo `members`**. Không sửa `app.js`. Trang agent trên web hiện nhà cung cấp/mô hình theo máy chủ (OpenAI · GPT-6.x).
- 2026-12-11 — **Agent sàng lọc ở bước duyệt, Trò chuyện nhóm, Agent chung, Agent tự trao đổi** (chỉ sửa `app.js`):
  - Agent sàng lọc: workflow › Cài đặt có thẻ bật/tắt theo từng bước duyệt bảng kê (chặng 3) và bước duyệt tham số hợp đồng. Khi bảng kê/hợp đồng tới bước đã bật, agent của vai trò đó chạy rà soát sẵn có (`A.review` / `A['ct-review']`). Có phát hiện mức `high` (hợp đồng: cờ `block`) thì trả về bước duyệt trước (`status 'review'`, `at` = vai trò trước) hoặc về Kế toán nếu là bước đầu; không có thì đánh dấu chuyển tới người. Tối đa 2 lần agent trả về mỗi bước, sau đó người quyết. Bước nhận lại từ agent bước sau không bị sàng lọc lại. Chủ agent hoặc người giữ vai trò bấm "Kéo lại". Bộ theo dõi `gateTick()` chạy ở trình duyệt của người có quyền ở bước đó (mỗi 20 giây và khi dữ liệu đổi), khoá bằng `gateLock` 3 phút. **Bản web nên chuyển phần này sang worker phía máy chủ** để chạy cả khi không ai mở trang.
  - Trò chuyện nhóm (`#chat`, `#chat-<id>`, mục mới ở menu trái): người + agent của từng người + agent chung, có thể gắn với một bảng kê hoặc hợp đồng. Gọi `@tên-agent` (hoặc `@tat-ca`) để agent trả lời; agent trong nhóm chỉ có công cụ đọc. Nút "Cho agent trao đổi": các agent trả lời lần lượt, tối đa 6 lượt, dừng sớm khi có `[THỐNG NHẤT]`, sau đó viết tóm tắt; có nút Dừng. Kết quả chỉ là đề xuất.
  - Agent chung: ô "Agent chung" ở phần Quyền của trang agent. Agent chung hiện trong Trợ lý của tôi của mọi người và thêm được vào nhóm; khi người không phụ trách hỏi, agent chỉ đọc (không duyệt hộ, không sửa skill, không nhờ agent khác).
  - Dữ liệu mới, không bắt buộc: collection mới **`threads`** `{title, members:[uid], agents:[agentId], target:{kind:'st'|'ct', id, wf}|null, createdBy, createdAt, updatedAt, msgs:[{r:'u'|'a'|'s', uid?, agentId?, agentName?, t, at, auto?}]}` (giữ 120 tin cuối; artifact đọc cả collection rồi lọc theo `members`, bản web nên chặn bằng quyền RLS theo `members`); `workflows.gate` `{st:{<roleId>:bool}, ct:bool}`; `statements.gate` `{<roleId>:{v:'fwd'|'ret'|'skip'|'undone', round, at, agentId, agentName, note, to?, from}}`, `statements.gateLock`, `statements.gateN`; `contracts.gate`, `contracts.gateLock`, `contracts.gateN`; `agents.shared`; `statements.approvals[]` có thêm `act: 'agent trả về'` (`uid: null`, `agentId`) và `'kéo lại quyết định agent'`; `contracts.history[]` có `'agent trả về'`, `'kéo lại quyết định agent'`.
  - Không thêm capability hay connector.

- 2026-12-11 — **Trợ lý của tôi** (`#mychat`, `#mychat-<agentId>`, mục mới ở menu trái; nút "Nhắn tin" ở trang agent): mỗi người chat riêng với agent mình phụ trách hoặc agent của vai trò mình giữ. Agent gọi công cụ (`dmTools` trong `app.js`, đều dùng `window.claude.use('sample')` với `tools` như chat bảng kê sẵn có): xem việc của tôi, tìm và xem bảng kê/hợp đồng/skill, **đề xuất duyệt hoặc trả về** (tạo thẻ, người bấm xác nhận mới ghi), **đề xuất sửa skill** (bản nháp chờ người phụ trách skill duyệt), **hỏi agent khác** (thêm một lượt gọi AI bằng persona + skill của agent đó), **nhờ agent khác** (vào hộp việc của người phụ trách agent đó).
  - Dữ liệu mới, không bắt buộc: `chats` có `kind: 'dm'`, khoá `dm-<uid>-<agentId>` (cùng collection, `msgs[].acts` là thẻ đề xuất); `skills.proposals` (`[{id, at, by, agentId, agentName, base, instructions, note, status: pending|applied|rejected}]`); `agents.inbox` (`[{id, at, fromUid, fromAgent, fromName, text, status: open|taken|declined, note}]`); `statements.approvals[].viaAgent` (id agent đã soạn quyết định người xác nhận).
  - Không thêm capability hay connector, không đổi `MODELS`.

- 2026-12-11 — **Trang Agent và trang Skill theo design G2, S2, S3** (chỉ sửa `app.js`, `index.html`):
  - Trang agent: phần đầu kèm Tạm dừng/Chạy lại và menu (chuyển người phụ trách, nhân bản, lưu trữ), Kênh ngoài (chưa hỗ trợ, nút tắt), Chi tiết, Skills dạng mở rộng (cài thêm, gỡ), Quyền, Mô hình (nhà cung cấp + mô hình), Tiêu đề và thẻ, Mức dùng 24h/7/30 ngày, Persona · SOUL.md có phiên bản và persona nhanh, Độ chính xác và huấn luyện.
  - Trang skill: tab Tổng quan (SKILL.md, các bản cài, dùng ở đâu, tệp, phiên bản), Soạn và chạy thử (trình soạn cũ), Hồ sơ/Mẫu (skill bảng kê). Luồng **Cài lên agent** 3 bước ở `#skill-<id>-cai[-<agentId>]`.
  - **Trường mới, không bắt buộc, trên `agents`**: `title`, `tags` (mảng chữ, tối đa 8), `personaV`, `personaAt`, `personaBy`, `createdBy`, `skillNotes` (`{<skillId>: "hướng dẫn riêng của bản cài"}`, được nối sau hướng dẫn skill khi agent chạy). **Giá trị mới** `agents.status = 'paused'`: agent tạm dừng không được gọi ở bước (bước dùng agent mặc định của mẫu, như lưu trữ).
  - **Giá trị mới** `skills.status = 'off'` (Ngừng dùng trong công ty): bản cài cũ vẫn chạy, không cài mới được.
  - Không đổi tên collection/trường cũ, không thêm capability, không đổi `MODELS`.

- 2026-12-11 — **Cập nhật giao diện theo design "Workflow Hợp đồng & Bảng kê — Hành trình A"**, giữ nguyên flow vận hành (chỉ sửa `app.js`, `index.html`):
  - Workflow: Tổng quan (W1: việc của tôi, agent báo cần chú ý, sức khoẻ kỳ), Bảng kê (C4: KPI, bộ lọc, khung chi tiết bên phải), Hộp việc (W3), Người & vai trò (W4), Cài đặt (W5: 4 nhóm + tạm dừng/xoá).
  - Thành viên (M1): KPI, tìm kiếm, lọc theo workflow, khung chi tiết từng người.
  - Dataroom (C0): thư mục Hợp đồng/Bảng kê, bản ghi có cấu trúc; hợp đồng có "Quan hệ với hợp đồng cũ" (mới / thay thế / bổ sung).
  - Duyệt hợp đồng (C1): cột Agent và Quyết định theo từng tham số (đồng ý / sửa / trả về, có lý do); chưa quyết định hết mục agent chặn thì chưa duyệt được.
  - Skill "Lập bảng kê theo khách" (K1–K3): tab "Hồ sơ quy tắc theo khách" và "Mẫu bảng kê" (route `#skill-<id>-hoso`, `#skill-<id>-mau`), đọc thẳng từ tài liệu tham chiếu của skill.
  - **Trường mới trên `contracts`, đều không bắt buộc**: `pdec` (`{<id tham số>: {v: ok|edit|ret, note, by, at}}`), `review.flags` (`[{id, level: block|warn|ok, note}]`) và `review.agent`, `rel` (`moi`|`thay_the`|`bo_sung`), `relTo` (id hợp đồng cũ), `replacedBy` (ghi lên hợp đồng cũ khi bị thay thế). Không đổi tên collection/trường cũ, không thêm capability/connector, không đổi `MODELS`; truy vấn db giữ dạng cũ.
- 2026-12-11 — Email gửi khách có **chân thư xperise** (`MAIL_FT`, `mailFooter()`, `mailFooterText()` trong `app.js`): logo, Điều khoản | Chính sách | Liên hệ, nút App Store / Google Play, địa chỉ, hotline, email, bản quyền. Có ở bản HTML lẫn bản chữ thường. Sửa link/địa chỉ thì chỉ cần sửa `MAIL_FT`.
- 2026-12-11 — Nút App Store / Google Play trong chân thư dùng ảnh `https://files.uts.network/email_assets/appstore_badge.png` và `google_store_badge.png` (`MAIL_FT.iosImg`, `MAIL_FT.androidImg`).
- 2026-12-11 — Thêm **Xoá bảng kê** vào artifact (`A['st-del']`, nút ở đầu trang bảng kê, chỉ người thiết lập/quản trị): xoá cả chuỗi bản điều chỉnh (parent/child), `stlines` theo `sid`, `chats` và `events` theo `target`, ghi nhật ký "xoá bảng kê". Bản web bỏ phiên bản riêng của mình và dùng bản này.
- 2026-12-11 — Đồng bộ: Xoá workflow ở mọi trạng thái (khi chưa có hợp đồng/bảng kê).
- 2026-12-10 — Bản web: gửi email qua SMTP, trang cấu hình email, đăng nhập bằng mật khẩu, mời thành viên, chuyển AI sang OpenAI (Responses API).
