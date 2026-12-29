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
- **Cấu hình lên hệ thống UTS (Admin, Beautiful)**: `mcp.callTool('xperise-sys', <action>, input)` chỉ có ở bản web (shim chuyển sang `/api/uts-sys`; trên claude.ai báo "chỉ chạy trên bản web"). Máy chủ đăng nhập bằng tài khoản dịch vụ (biến `UTS_SERVICE_EMAIL`, `UTS_SERVICE_PASSWORD` trên Vercel, mật khẩu băm MD5 như trang đăng nhập Admin), gọi Corporate API GraphQL của Admin (`api-corporate.uts.network`) và API Điều khoản DN của Beautiful (`gw-staging.uts.network/chat-bot` — đúng địa chỉ trang beautiful.uts.network đang gọi). action: `find` (tìm doanh nghiệp trên Admin), `read` (Admin: hợp đồng, công nợ; Beautiful: kỳ & hoá đơn, phí, chiết khấu, văn bản), `periods`, `push` (chỉ người thiết lập workflow của hợp đồng hoặc quản trị trang; ghi bảng `uts_push_log`).
- **Trò chuyện nhóm chỉ thành viên xem được**: cơ sở dữ liệu chặn collection `threads` theo `members` (và `createdBy`), kể cả với quản trị. Thêm người vào nhóm thì phải ghi vào `members` như hiện tại.

## Nhật ký thay đổi

- 2026-12-29 — **SCG: dòng trống Pháp nhân tính là SCG VN** (bộ skill 2027-03-14): `template.legalDefault` + `fillLegal` trong `planRun` điền Pháp nhân trước khi lọc, nên dòng không bị loại và vào TH + sheet SCG VN cùng dịch vụ, kể cả khi agent dùng lại kế hoạch kỳ trước; `summary.legalFilled` liệt kê các dòng đã điền. T12 trước đó thiếu 3 vé (FDNM8Q, FF76TN, FFLOUI: 21.044.362 đ) và 1 khách chung phòng 2612011316. Bảng kê đã dựng phải bấm dựng lại.
- 2026-12-29 — **Chat bảng kê hiện rõ agent có bản kế toán đã sửa hay không**: dưới mỗi câu hỏi trong chat bảng kê có dòng "Agent đã có bản kế toán đã sửa: <file> (N dòng)", hoặc "Không mở được bản kế toán đã sửa …: <lỗi>", hoặc "Bảng kê này chưa có bản Excel kế toán tải lên (mục Tải lên bảng kê đã sửa)" (`u.pre`, `attLine`). Để biết vì sao agent "chỉ check được dữ liệu đã dựng".
- 2026-12-29 — **Chat bảng kê: đưa thẳng bản kế toán đã sửa vào câu hỏi**: khi đã nạp bản Excel kế toán tải lên, `chatSend` thêm vào tin người dùng một khối "MÁY ĐÃ NẠP SẴN …" (tên file, người tải, giờ, sheet + số dòng, số ô khác bản hệ thống và tối đa 60 ô khác) để agent luôn thấy file, không phụ thuộc việc tự gọi công cụ. Agent trước đó trả lời "chưa có công cụ đọc file đã push" (tab còn bản cũ hoặc agent không gọi công cụ).
- 2026-12-29 — **Bỏ nút "Nhờ agent kiểm"; chat bảng kê tự nạp bản kế toán đã tải lên** (bộ skill 2027-03-13): theo yêu cầu chỉ cần gõ lệnh; `chatSend` (chat bảng kê) mỗi lượt nạp sẵn bản Excel kế toán đã tải lên vào `S.attCur` (đổi bản thì nạp lại) để agent dùng `doc_tep` / `tinh_tren_tep` / `so_sanh_tep` ngay; bản hệ thống mở bằng `mo_bang_ke_excel` khi cần so.
- 2026-12-29 — **Nút "Nhờ agent kiểm bản đã sửa"** (bộ skill 2027-03-12): `mf-check` mở khung chat và gửi sẵn câu nhờ agent mở bản kế toán đã sửa + bản hệ thống, so từng ô và tổng tiền, trả lời lỗi / chênh lệch đã hết chưa; nút ở mục Tải lên bảng kê đã sửa (Kế toán) và ở dòng xanh "Bảng kê dùng bản Excel kế toán đã sửa" (mọi vai).
- 2026-12-29 — **Agent chat bảng kê đọc được bản Excel kế toán đã tải lên** (bộ skill 2027-03-11): công cụ `mo_bang_ke_excel` mở bản kế toán đã sửa (`/_blob/<assetId>`) và bản hệ thống (`buildFile` system), nạp vào `S.attCur` để dùng `doc_tep` / `tinh_tren_tep` / `so_sanh_tep`; `stChatContext` báo có bản kế toán tải lên (tên, người, giờ, số ô khác) và dặn không nói cần cấp quyền. Trước đây agent trả lời "nhờ người phụ trách cấp quyền".
- 2026-12-29 — **Chat với agent như Claude, 5 mục** (bộ skill 2027-03-10): (1) `doc_tep` đọc trọn file Excel / CSV đính kèm theo sheet / dòng / cột / tìm chữ (`wbSheets` giữ toàn bộ dữ liệu); (2) `tinh_tren_tep` (lọc, nhóm, tổng / đếm / tb / min / max / đếm khác) và `so_sanh_tep` (so hai bảng theo cột khoá); (3) nút Dừng, Chép, Tạo lại, Sửa câu hỏi (`msgTools`, `reAsk`, `runStop`), `fmtMd` hiện bảng Markdown, tiêu đề, gạch đầu dòng; (4) Ghi nhớ (`mem/<uid>`, công cụ `ghi_nho` + thẻ xác nhận, nút Ghi nhớ ở đầu khung chat) và `convOf` (16 tin gần nhất + tóm tắt phần cũ); (5) gợi ý câu hỏi tiếp (dòng "GỢI Ý:" tách thành nút). Thêm: **Skill quá lớn** — `skTrim` bỏ ví dụ phiên bản cũ, bỏ nội dung đề xuất đã xử lý, giữ 8 đề xuất chờ duyệt, tách tài liệu kèm > 300 ký tự; vẫn quá lớn thì báo cụ thể phần nào nặng. Thử skill 577 KB (9 đề xuất chờ) → 237 KB, lưu được.
- 2026-12-29 — **Agent trong chat trả kết quả bằng file** (bộ skill 2027-03-09): công cụ `sua_file_excel` (sửa ô trên file Excel người dùng đính kèm, giữ định dạng / công thức, tô vàng ô đổi, trả file `<tên>_da_sua.xlsx`) và `tao_file_excel` (tạo file mới, tiêu đề xanh đen); thẻ chat `file` có nút Tải về và danh sách ô đã sửa (cũ → mới). `attRead` giữ bản gốc file Excel và ghi nội dung theo "Cột: A|B|…" và "Dòng N: …" để agent chỉ đúng ô. Thử: sửa AJ16, Y16 trên bảng kê NAB T12, ô sai sheet được báo lại.
- 2026-12-29 — **Số tiền ở các ô chỉ số không còn bị cắt khi mở khung chat**: `index.html` `.kpi{min-width:0}`, `.kpi b` cỡ chữ co theo màn hình (17–26px), số dài (≥ 11 ký tự) dùng `.long` (15–22px), xuống dòng khi vẫn thiếu chỗ.
- 2026-12-29 — **Sửa ô chat bị ép nhỏ khi đính kèm ảnh / tệp**: dòng tên tệp đính kèm (`attBar`) thành dòng riêng phía trên (`flex-basis:100%; order:-1`), `.chatfoot` cho xuống dòng (`flex-wrap:wrap`); ô gõ chữ giữ đủ rộng.
- 2026-12-29 — **Chat gửi được file không cần gõ chữ; sửa hẳn "Skill quá lớn"** (bộ skill 2027-03-08): `chatSend` / `dmSend` cho gửi khi chỉ có tệp đính kèm (câu mặc định "Đọc và phân tích tệp đính kèm…"); `attTake` thêm dòng dặn agent tệp đã đọc sẵn ngay trong tin nhắn; `attRead` Excel đọc tới 8 sheet đang hiện, bỏ dòng trống, chia đều khoảng 28.000 ký tự, ghi rõ phần bị cắt. `skTrim` dùng chung cho `skBig` (kiểm trước) và `skOffload` (lưu): tách tài liệu dài, lược phiên bản cũ nhất, giữ 10 đề xuất đã xử lý; thử skill 12 phiên bản + 12 đề xuất 488 KB → 237 KB, lưu được.
- 2026-12-28 — **Tổng quan CEO: bấm Doanh thu / Lãi / Biên dẫn tới P&L chi tiết; dòng khách chung phòng không còn "chưa có giá vốn"** (bộ skill 2027-03-07): `ceo-pl` mở chi tiết nghiệp vụ và cuộn tới `#pl-st-<id>`; `plFromSt.costOf`: dòng khách sạn không có tiền và không có giá vốn (khách thứ hai trong phòng) tính giá vốn 0. NAB T12: 15 dòng như vậy, trước bị đếm "chưa có giá vốn".
- 2026-12-28 — **Sửa nút Đổi mật khẩu / Đăng xuất khi gập thanh bên** (chỉ bản web): `static/claude-shim.js` thêm CSS cho `#app.mini #hdbk-acct`: hai nút thành biểu tượng (chìa khoá, đăng xuất) 36×36 xếp dọc, rê chuột thấy tên; thanh bên mở thì như cũ.
- 2026-12-28 — **Trang bảng kê cho CEO + ẩn cách tự đối chiếu hoá đơn** (bộ skill 2027-03-06): `isCeoView` / `ceoCard`: CEO thấy khung Tổng quan đầu trang (Tổng tiền, Doanh thu, Lãi, Biên; P&L tự chạy một lần mỗi phiên; lãi từng dịch vụ; tóm tắt agent CEO, số booking lỗ; nút hỏi agent), rồi khung Duyệt; tab đầu đổi tên "Tổng quan", chi tiết nghiệp vụ gập sau nút "Xem chi tiết nghiệp vụ". `plPanel` tự tính khi CEO mở (trang chủ). `MISA_AUTO = false`: ẩn cách A (misa_daily_check chưa mở trên web), khung Hoá đơn khớp booking chỉ còn tải file MISA, không bắt buộc.
- 2026-12-28 — **Sửa giá vốn vé trong P&L bảng kê bị cộng trùng** (bộ skill 2027-03-05): `plFromSt` ghép giá vốn từ Beautiful theo từng dòng (số vé + cùng số tiền, mỗi dòng raw dùng một lần) thay vì cộng dồn cả số vé rồi gán cho mọi dòng cùng số vé (dòng mua + hoàn / đổi). Kiểm VCB 01–19/12: giá vốn vé 806.753.172 đ = Beautiful (trước 898.620.172 đ).
- 2026-12-28 — **So bản Excel kế toán sửa với bản hệ thống: bỏ khác biệt giả** (bộ skill 2027-03-04): `mfNz` chuẩn hoá ô (NFC, gộp khoảng trắng / xuống dòng, số viết có dấu phẩy) khi so lúc tải lên; bản đã lưu thì `mfDiff` / `mfCount` ẩn các ô giống nhau khi hiển thị (ghi "Đã ẩn N ô…").
- 2026-12-28 — **Tự chỉnh số tiền theo hoá đơn MISA (lệch làm tròn 1–10 đ)** (bộ skill 2027-03-03): `applyMisaAdj` đổi thành tiền dòng mang tiền của booking cho bằng hoá đơn, tính lại chưa VAT / VAT / tổng, ghi Ghi chú; thẻ Đối chiếu file bảng kê raw thêm dòng "± Chỉnh theo hoá đơn MISA" (từng booking raw → hoá đơn) và vẫn Khớp; nút Không chỉnh / Bật lại (`misaAdjOff`). Thử NAB 26/12 thật: 7 booking chỉnh 2–3 đ, sau chỉnh không còn cảnh báo.
- 2026-12-28 — **Sửa lỗi gọi Beautiful MCP trên web** (bộ skill 2027-03-02): lần trước đưa tên "Beautiful MCP" lên đầu `UTS_NAMES`, mà shim web chỉ nhận tên có "uts" nên mọi lệnh gọi trên web báo "Bản web chưa hỗ trợ Beautiful MCP.…". Đưa "Uts MCP" về đầu; `utsCall` bỏ qua lỗi "chưa hỗ trợ" để thử tên kế; `static/claude-shim.js` nhận cả tên chứa "beautiful". **Cần người phụ trách `api/uts.js` thêm `misa_daily_check` vào ALLOW** (công cụ chỉ đọc) để mục Hoá đơn khớp booking tự chạy trên web; chưa có thì khung báo rõ, kế toán dùng file MISA.
- 2026-12-28 — **Hoá đơn khớp booking tự chạy, không cần bấm** (bộ skill 2027-03-01): `misaAuto` chạy `misaScan` khi mở bảng kê đã dựng đang ở Kế toán (draft / returned) mà chưa có kết quả hoặc kết quả cũ hơn 6 giờ, mỗi phiên một lần (ngoài lần chạy sau agent dựng). Có điểm lệch thì toast một dòng và các nhóm inv_mis_* hiện trong máy kiểm. Nút A đổi thành "Chạy lại" (phụ).
- 2026-12-28 — **Khung "Hoá đơn khớp booking" gộp 2 cách** (bộ skill 2027-02-28): `misaBox` có A. Tự đối chiếu với MISA qua Beautiful, B. Tải file "Bảng kê hoá đơn đã sử dụng" từ MISA (Chọn file / Tải lại / Bỏ), dòng tổng hợp số điểm cần xem (gồm cả nhóm inv_missing / inv_unused / inv_amount của file MISA). `onRaw`: bảng kê đã dựng mà chỉ tải hoá đơn MISA hoặc file phân bổ thì lưu, không dựng lại.
- 2026-12-28 — **Hoá đơn khớp booking: không so phí dịch vụ, chiết khấu** (bộ skill 2027-02-27): hai khoản này xuất hoá đơn riêng; `misaChecks` chỉ so hoá đơn booking với thành tiền gồm VAT (`Thành tiền (đã VAT)` khách sạn, `Thành tiền` vé), bỏ cách so theo tổng sau chiết khấu.
- 2026-12-28 — **Mục kiểm mới "Hoá đơn khớp booking (đối chiếu MISA)"** (bộ skill 2027-02-26): `misaScan` (Beautiful MCP `misa_daily_check` theo từng ngày xuất hoá đơn, đầu kỳ → cuối kỳ + 15 ngày) lưu `misaChk`; tự chạy sau agent dựng, nút Đối chiếu lại trong khung Nộp. `misaChecks` thêm nhóm inv_mis_amt (lỗi, lệch > 10 đ hoặc MISA báo lệch), inv_mis_rnd (lệch làm tròn 1–10 đ), inv_mis_no, inv_mis_state, inv_mis_extra; so cả thành tiền chưa gồm phí dịch vụ và tổng sau chiết khấu. Thử ngày 26/12 thật: VCB 6 booking khớp, NAB 7 booking lệch làm tròn 2–3 đ (phí dịch vụ 0,5% xuất riêng). `UTS_NAMES` thêm tên server Beautiful MCP.
- 2026-12-28 — **Sửa "Skill quá lớn để thêm phiên bản"** (bộ skill 2027-02-25): `save()` cho `skills/*` gọi `skOffload`: nội dung tài liệu kèm > 800 ký tự lưu riêng ở collection `skillrefs` (khoá = skill~hash nội dung), skill giữ chỉ mục `{path, ext, len}`; `refsOf` tự điền lại nội dung từ `S.skrefs` (subscribe `skillrefs`). Kiểm kích thước bằng `skBig` (tính sau khi tách). Thử: skill lập bảng kê 2 phiên bản 243 KB → 36 KB, 66 tài liệu đọc lại đủ. Nếu vẫn quá lớn thì lược nội dung phiên bản cũ nhất. Web: bảng `docs` nhận collection mới, không cần migration.
- 2026-12-28 — **Bản Excel kế toán sửa không tới cấp duyệt (VCB)** (bộ skill 2027-02-24): (1) `onRaw`: một file là bảng kê máy xuất (có sheet CẢNH BÁO, cột "Kiểm tra (nội bộ)" hoặc đủ sheet của mẫu) chọn nhầm vào ô raw / file kèm thì chuyển sang `onManualFile`, không dựng lại; (2) `saveEdits` hỏi trước khi bỏ bản Excel đã sửa (trước đây bỏ âm thầm chỉ kèm toast); (3) dựng lại bảng kê thì bỏ bản Excel cũ (không còn khớp); (4) `stActions`: dòng xanh cho mọi vai "Bảng kê dùng bản Excel kế toán đã sửa" + nút Tải bản đã sửa.
- 2026-12-28 — **VCB: Link Tờ Trình và Bypass lấy từ trip_passed_files** (bộ skill 2027-02-23): AK "Link Tờ Trình" (KS và VMB) = `Tờ trình chuyến đi`; AL "Bypass" = `bypassOf(r)`: trường bypass riêng của Beautiful nếu có, không thì Có khi trip_passed_files có dữ liệu, Không khi trống. Thử T12/2026 thật: 181 dòng KS, 179 Có (có link), 2 Không.
- 2026-12-28 — **Cảnh báo "Dòng thiếu thông tin nhân viên"** (bộ skill 2027-02-22): core.js `no_cc` đổi nhãn, ghi rõ thiếu mã NV, cấp bậc, phòng ban, cost center; mã NV và cấp bậc chỉ kiểm khi ≥ 50% dòng trong kỳ có (khách không dùng thì không báo). Ví dụ NAB T12: Nguyễn Việt Tùng, Hồ Đình Đức báo "thiếu mã NV, cấp bậc, phòng ban · cost center: 25 - Phòng Thẩm định Tài sản".
- 2026-12-28 — **Sửa bảng kê NAB mở bằng Excel trắng trơn ("Repaired")**: ExcelJS ghi `<pageSetUpPr>` trước `<outlinePr>` trong `<sheetPr>` (sai thứ tự chuẩn); mẫu NAB có cả "vừa trang khi in" và thiết lập nhóm dòng nên Excel sửa file và bỏ trắng sheet. Bỏ thiết lập nhóm dòng trong `nab-mau.json`; tmpl.js và `xlsxOut` tự bỏ `outlineProperties` khi sheet có `fitToPage`. Kiểm bằng lược đồ chuẩn SpreadsheetML (sml.xsd): NAB, VCB, TPB hợp lệ.
- 2026-12-28 — **Email khách nhận bảng kê tự lưu khi gửi** (bộ skill 2027-02-21): gửi qua Gmail, "Soạn email" hoặc tự gửi rồi đánh dấu thì danh sách To/CC vừa gửi thành email mặc định của hợp đồng (lưu cả thêm và bớt; `mailDiff`, `saveMailContacts` thay danh sách); bỏ ô tích "Lưu email mới", thay bằng dòng giải thích và nút Lưu ngay khi có thay đổi. Lịch sử hợp đồng ghi thêm / bỏ email nào.
- 2026-12-28 — **VCB vé máy bay: thêm cột AL "Bypass"** (Có / Không), như sheet khách sạn.
- 2026-12-28 — **Sửa NAB báo "Không tìm thấy doanh nghiệp trên back-office"** (bộ skill 2027-02-20): `utsCorp` dùng `utsCorpFind` thử nhiều tên (cfg.code, tên hợp đồng, params.ten; TMCP ↔ THƯƠNG MẠI CỔ PHẦN; bỏ NGÂN HÀNG / CÔNG TY / BANK…), nhiều kết quả thì chọn tên khớp nhất. NAB: "NAM Á BANK" / "NGÂN HÀNG TMCP NAM Á" → "NGÂN HÀNG THƯƠNG MẠI CỔ PHẦN NAM Á".
- 2026-12-28 — **VCB: sửa Link Tờ Trình và Bypass** (bộ skill 2027-02-19): KS AK "Link Tờ Trình" = tờ trình đổi/hoàn phòng (approval_file_urls, trường mới `Tờ trình đổi/hoàn phòng` trên dòng khách sạn), không phải tờ trình chuyến đi; VMB thêm AK "Link Tờ Trình" = `Tờ trình đổi/hoàn vé`. KS AL "Bypass" = Có/Không qua `bypassOf(r)` (đọc trường bypass của Beautiful khi có, chưa có thì trống; không ra file raw tải về). Quy tắc chung: hai loại tờ trình; thêm cột mới thì giữ nguyên cột cũ.
- 2026-12-28 — **VCB sheet khách sạn: thêm 3 cột cuối** (bộ skill 2027-02-18): `vcb-mau.json` sheet VCB-KS-TRIP ID thêm AJ "Định Mức khách sạn theo địa bàn" (policy_amount), AK "Link Tờ Trình" (trip_passed_files), AL "Bypass" (passed_approver_fullnames); tiêu đề nền vàng chữ đỏ (keepRed cho 3 ô tiêu đề).
- 2026-12-28 — **Bảng kê theo khách: cột PIC** (bộ skill 2027-02-17): `stPic` = người nộp gần nhất (approvals role ketoan, act "nộp…"), chưa nộp thì `createdBy`; nạp hồ sơ người tạo để hiện tên.
- 2026-12-28 — **Sửa file NAB tải về không thấy dữ liệu**: mẫu `nab-mau.json` còn tên vùng `_FilterDatabase` trỏ sheet ẩn đã xoá và autofilter 2 dòng (Excel báo lỗi, sửa file mất nội dung): bỏ cả hai. tmpl.js tự bỏ mọi definedName trỏ sheet không còn trong file trước khi ghi.
- 2026-12-28 — **NAB: bù Pháp nhân / Phòng ban từ Cost center** (bộ skill 2027-02-16): tmpl.js thêm `legalFromCostCenter` (cost center dạng "<mã> - <phòng ban>": dòng thiếu Pháp nhân / Phòng ban lấy từ đó; Pháp nhân người đặt lấy như Pháp nhân khi người đặt là người đi). Bật trong mẫu NAB. Nguyên nhân: tài khoản đặt bằng số điện thoại (email trống) chưa liên kết hồ sơ nhân sự nên Beautiful trả trống mã NV, hạng, phòng ban, pháp nhân (Hồ Đình Đức, Nguyễn Việt Tùng T12).
- 2026-12-28 — Mẫu NAB: dòng tiêu đề A–AJ một màu xanh đen (FF1F3864), chữ trắng; bỏ màu xanh lá / vàng / xanh nhạt; dòng dữ liệu không tô màu (bộ skill 2027-02-15).
- 2026-12-28 — **Mẫu NAB mới (36 cột A:AJ) và cột pháp nhân từ Beautiful** (bộ skill 2027-02-14): `templates/nab-mau.json` dựng từ sheet "Mẫu Xperise" của khách, bỏ khối quy tắc, màu minh hoạ, sheet ẩn và dữ liệu mẫu; `mau-bang-ke/nab.md` ghi quy tắc của mẫu (chỉ để đọc) và phần đổ dữ liệu. Dòng từ Beautiful thêm `Pháp nhân người đặt` (booker_legal_entity), trường phụ `Tổng sau chiết khấu`, `Mã giao dịch chiều về (khứ hồi)`, `__depTs` (không ra file raw tải về). tmpl.js: `source: 'both'` (khách sạn và vé chung một bảng, xếp theo Trip, khách sạn trước, vé sau, vé theo người rồi giờ bay; gộp ô phòng nhiều khách qua `__amt`), `byKind`, `column` mảng, `re`/`to`. Thử T12/2026 thật: 58 dòng, tổng 107.635.200,71 khớp raw.
- 2026-12-25 — **Bảng kê taxi MLX: gắn API gửi email thật (notification-center)** (sửa `mlx.js`; máy chủ `api/mlx-send.js`, `lib/utssys.js`; bảng `mlx_send_log`):
  - Cập nhật 25/12 chiều (API đổi): body thêm `corporate_name` (= tên trên bảng kê `ten`), `file_name` (= tên file `file`, ≤150 ký tự), `include_marketing: true`; kỳ gửi theo chu kỳ MLX 26 → 25 (kỳ 12/2026 = 26/11 → 25/12/2026), trước đó gửi nhầm cả tháng dương lịch.
  - Máy chủ gọi `POST https://notification-center.uts.network/corporate-emails/send` (`UTS_NOTIF_API_URL` đổi được) bằng tài khoản dịch vụ UTS (`UTS_SERVICE_EMAIL` / `UTS_SERVICE_PASSWORD`, token dùng chung ở `svc_tokens`). Body đúng tài liệu: `corporate_statement`, `corporate_id` = `ad` của bảng kê, `corporate-statement`, file Excel do trang dựng (`buildRec`), kỳ = cả tháng `ky` (hoặc `tu`/`den`). Token gửi trần, không "Bearer" (thử 25/12: Bearer bị 403). Không còn dùng `MLX_MAIL_API_URL`/`MLX_MAIL_API_KEY`; `MLX_MAIL_DISABLED=1` thì khoá gửi.
  - Action mới `recipients { doc, id }` đọc người nhận đã lưu (`GET /ledger/corporate-emails`). Hộp xác nhận gửi hiện email chính / CC / BCC từng công ty; công ty chưa có email chính bị bỏ ra và báo "cập nhật email rồi gửi lại".
  - Gửi xong máy chủ tự kiểm: tải file qua `file_url` trong link email, so SHA-256 với file đã gửi (`check_link`), và xem file có tên công ty (`check_company`). Ghi `mlx_send_log` (ai gửi, công ty, kỳ, mã băm file, người nhận, kết quả kiểm); **không ghi link** (ai có link cũng tải được trong 7 ngày).
  - `probe` (chỉ máy chủ, header worker): gọi API với doanh nghiệp không tồn tại để xem API đã bật chưa; không có người nhận nên không gửi gì.
- 2026-12-25 — **Phiên đăng nhập UTS dùng chung (chỉ bản web, máy chủ)**: `lib/utssys.js` lưu token tài khoản dịch vụ ở bảng `svc_tokens` (RLS, chỉ service role) để mọi instance Vercel dùng chung, mỗi instance chỉ lấy token một lần tại một thời điểm; máy đăng nhập trả 429 thì chờ rồi đọc lại token chung, báo "đang giới hạn số lần đăng nhập" thay vì "kiểm tra mật khẩu". Trước đó đọc nhiều khách cùng lúc bị TOO_MANY_REQUEST.
- 2026-12-25 — **Uts chuyển sang production `gw.uts.network` (chỉ bản web, cấu hình)**: back-end tách môi trường, `https://gw.uts.network/chat-bot` là production (dữ liệu cũ trên `gw-staging` chính là dữ liệu production, đã chuyển sang); `gw-staging` từ nay là môi trường thử riêng. Bản web: `UTS_MCP_URL` trên Vercel trỏ `gw.uts.network`; API Điều khoản DN của "Cấu hình lên hệ thống" (`lib/utssys.js`, `UTS_LEDGER_API_URL`) mặc định `https://gw.uts.network/chat-bot`. Connector Uts MCP trên claude.ai do quản trị tổ chức đổi địa chỉ; mỗi người kết nối lại.
- 2026-12-24 — **Khách không có hợp đồng; mẫu Chứng khoán Bảo Việt; Crystabaya theo mẫu kế toán** (bộ skill 2027-02-13): nút "Khách không có hợp đồng" (`ct-nohd`) ở trang Hợp đồng của workflow tạo contracts {noContract, fileName 'Không có hợp đồng', status draft}; trang hợp đồng không đòi tệp, `ct-review` không gửi ảnh và không trả về vì thiếu hợp đồng, `prc-ai` báo điền tay; đi cùng luồng duyệt, cấu hình, kích hoạt. Mẫu mới `templates/bao-viet-mau.json` + `mau-bang-ke/bao-viet.md` + hồ sơ `khach-hang/bao-viet.md` (khuôn mẫu chuẩn khách nhỏ, tên khách sạn "Phòng khách sạn " + tên). tmpl.js: cột có `prefix`. Crystabaya: nhãn "Dịch vụ Vé máy bay" như bản kế toán. SOP.
- 2026-12-24 — **Mẫu bảng kê lấy từ bộ skill đi kèm app** (`ensurePack`, `freshTmpl` ưu tiên `skills-pack.json`, khớp file mẫu theo tên file): skill trên hệ thống đã có người sửa thì lần nhập tự động bỏ qua, nên mẫu cũ thiếu `feeRates` (vé TPB vẫn 6.640.000). `planRun` và `buildFile` chờ nạp bộ skill trước khi dựng / tải.
- 2026-12-24 — **Sửa vé TPB lấy Tổng thành tiền gồm cả phí raw ghi riêng (6.640.000 thay vì 6.600.000)**: mức phí `feeRates` nằm trong phần mẫu (`plan.template`) nhưng code đọc `plan.feeRates` nên không thấy; thêm `feeRatesOf(plan)` (ưu tiên mẫu mới nhất trong skill) cho `buildFile`, `planRun`, `rawDiffs`, thẻ Đối chiếu, máy kiểm, P&L.
- 2026-12-24 — **Sửa file bảng kê tải về trống / không ra số** (bộ skill 2027-02-12): `buildFile` dùng `freshTmpl` (mẫu mới nhất trong skill cùng `file` với bản lưu trên bảng kê; công thức sửa trong skill áp ngay cho bảng kê đã dựng); mẫu không có `sheets` hoặc không đổ được dòng nào thì báo lỗi thay vì trả mẫu trống. `xlsxOut` thay mọi `xlsx.writeBuffer()` trong app.js để giữ `fullCalcOnLoad` (thêm sheet CẢNH BÁO làm mất cờ, trình xem hiện ô công thức trống).
- 2026-12-24 — **TPB kiểm lại mẫu trên T11 thật** (bộ skill 2027-02-11): `addFeeZone` với mẫu có feeRates lấy Thành tiền làm tổng (raw kỳ cũ còn ghi riêng phí 40.000 thì không cộng, tránh tính phí hai lần; raw từ 12/2026 phí 0 nên như nhau); thẻ Đối chiếu thêm dòng "− Bỏ phí dịch vụ ghi riêng trên raw", `rawDiffs` ghi lý do. Kiểm 4 sheet, số cột, công thức, cân từng dòng và dòng Tổng: đạt.
- 2026-12-24 — **TPB: sửa chữ giải thích ô "phí đã gồm trong thành tiền" theo cách tính hiện tại; skill kiểm cấu hình không báo sai biểu phí TPB khai như Beautiful** (bộ skill 2027-02-10): biểu phí TPB khuyến nghị: khách sạn 0% / 0%, vé nội địa 0, châu Á 0, Âu Úc Mỹ Canada 150.000.
- 2026-12-24 — Bảng kê taxi MLX: **tách "Chờ gửi" và "Lịch sử"**. Bước 3 là danh sách mọi bảng kê chưa gửi (kể cả kỳ trước), gửi xong thì rời danh sách. Lịch sử chỉ để tra cứu: lọc Đã gửi / Chưa gửi, tải lại, xoá, "Gửi lại" ở dòng đã gửi. Khách chưa có trên admin: CS tự gửi rồi bấm "Đã gửi riêng" (`m.rieng = 1` trong `mlxls`), bỏ đánh dấu được ở Lịch sử.
- 2026-12-24 — Bảng kê taxi MLX: **gửi bảng kê qua API email của admin** thay cho Gmail / hộp thư công ty.
  - Trang không còn ô người nhận, CC, xem trước email. Người nhận và mẫu thư do admin giữ theo `corporate_id`. Gửi từng công ty hoặc chọn nhiều rồi gửi; nút gửi cố định góc phải. Email và PIC trong Master data chỉ để đối chiếu.
  - Khách chưa có trên admin: không gửi qua API được, chỉ có nút Tải file.
  - Trang gọi `mcp.callTool('xperise-bangke', 'status' | 'send', { doc, id, file, resend })`; shim chuyển sang `/api/mlx-send`. Máy chủ kiểm vai trò trong workflow, lấy `corporate_id` từ lịch sử `mlxls`, chặn gửi trùng.
  - **Gắn API**: đã gắn ngày 25/12 (xem ghi chú "gắn API gửi email thật" ở trên).
  - Trạng thái công ty kỳ này: "Chưa gửi được" = chưa có trong master data, chưa chốt tên, hoặc chưa có trên admin. Thiếu email trong master data chỉ là "Cần bổ sung".
- 2026-12-24 — Bảng kê taxi MLX: Master data có nút tải Excel đúng danh sách đang lọc, đủ cột như trên bảng, kèm trạng thái khi lọc Công ty kỳ này.
- 2026-12-24 — Bảng kê taxi MLX: lọc "Công ty kỳ này" ở Master data. Nạp danh sách công ty có giao dịch (file master hoặc file có cột tên công ty), lưu ở `mlxwf/main.ky`, chỉ đánh dấu, không sửa khách. Mỗi công ty có trạng thái Sẵn sàng / Cần bổ sung / Chưa gửi được, tính lại khi sửa dữ liệu.
- 2026-12-24 — Bảng kê taxi MLX: trang Master data làm gọn (chỉ giao diện): một khung bảng, hàng nút lọc việc cần xử lý, danh sách trùng chỉ mở khi lọc Nghi trùng, phần nạp file / admin / email / chiết khấu gom vào nút Nguồn dữ liệu.
- 2026-12-24 — Bảng kê taxi MLX: khách có tên chỉ gần giống công ty trên admin được **tạm bỏ ra** (tính lúc chạy, không xoá, không ghi dữ liệu): ẩn khỏi Master data trừ khi tìm hoặc lọc, không xuất bảng kê, không chặn các khách khác. Chốt Đúng / Không phải thì vào lại.
- 2026-12-24 — **Bảng kê taxi MLX: thiết lập ban đầu và nhận vai trò** (sửa `mlx.js`, `mlx.css`, `app.js`, `lib/notif.js`, `api/members.js`):
  - `mlxwf/main` thêm `status: 'draft' | 'active'`, `step` (1–5), `activatedAt`, `adminEmails`, `accepted['cs:<uid>']`; dòng người trong `roles.cs.people` thêm `by`, `invitedAt`, và `uid` khi người mời bằng email nhận vai trò. Bản đã kích hoạt từ trước giữ nguyên.
  - `#mlx-setup-<1..5>`: Khách hàng, Danh sách admin, Email PIC, Người dùng, Kích hoạt. Nháp thì chỉ người thiết lập vào được. Kích hoạt mới gửi lời mời.
  - `#mlx-nhan`: trang nhận vai trò CS. CS chưa nhận thì mọi trang của workflow mở ra trang này (trừ chạy thử dữ liệu mẫu). Việc "Nhận vai trò CS" và "Tiếp tục thiết lập" có trong Việc của tôi và Tổng quan.
  - Máy chủ: worker email mời đọc thêm `mlxwf/main` (mã workflow `mlx` trong `wf_invites`, link `#mlx-nhan`); đổi email hoặc xoá tài khoản cũng áp dụng cho `mlxwf`.
  - Trang Thành viên hiện, sửa và gỡ được vai trò của workflow này. Nút "Nạp email từ file CS" tự nhận ra file master và nạp vào Master data.
- 2026-12-24 — **Bảng kê taxi MLX: PIC và mục chờ quyết định** (sửa `mlx.js`, `static/claude-shim.js`):
  - Khách trong `mlxkh` có thêm `pic` (Hiền / Nguyệt) và `cho` (mảng email / tên admin chờ quyết định: `i` mã, `t` email | admin, `n` tên trong nguồn, `to`, `cc`, `a` ID admin, `w` lý do, `g` gợi ý, `p` PIC, `x` 1 = không, 2 = đồng ý). Email PIC lưu ở `mlxwf/main.pics`, tự vào CC khi gửi và không ghi ngược vào cột CC của khách.
  - Master data: lọc theo PIC, lọc "Chờ quyết định", dòng chờ tô vàng đậm, nút Đồng ý / Không ngay dưới tên công ty.
  - Nút Upload file đọc thêm cột PIC, ID admin, sheet "Cần quyết định" và sheet "PIC" của file master. Bản web nạp dữ liệu bằng cách này: kích hoạt workflow rồi upload file master một lần.
- 2026-12-24 — Bảng kê taxi MLX: một công ty có nhiều mã hợp đồng thì mỗi mã giữ một dòng master data. File ghi mã (trong file hoặc đầu tên file) tự vào đúng dòng; file XPAY / Be không ghi mã thì CS chọn mã trước khi xuất.
- 2026-12-24 — Bảng kê taxi MLX: đối chiếu khách với công ty trên admin (Uts MCP `list_corporates`, lưu ở collection `mlxad`; mỗi khách trong `mlxkh` thêm trường `ad`). Tên file = mã hợp đồng_tên trên admin; khách chưa có trên admin xếp nhóm gửi riêng (thư mục riêng trong ZIP, lượt gửi email riêng). Tên chỉ gần giống thì chờ người xác nhận, không tự nhận. Nạp email nhận bảng kê từ file của CS.
- 2026-12-24 — Workflow **Bảng kê taxi MLX** (chuyển từ tab MLX của Reconciliation, giao diện và rule giữ như bản gốc, không có bước duyệt): CS tải file → khớp khách, kiểm tra → xác nhận thì tải về và lưu lịch sử → kiểm email người nhận → xác nhận gửi qua Gmail (`mcp.callTool('Gmail','send_message')`, mẫu thư chung `mailHtml`). File: `mlx.js` (màn hình, route `#mlx-moi|lichsu|khach`), `mlx.css`, `mlx-core.js` (rule; sinh bằng `scripts/port-mlx.mjs`, không sửa tay). `app.js` chỉ thêm các điểm nối `window.MLX`. Collection: `mlxwf`, `mlxkh`, `mlxalias`, `mlxck`, `mlxls`; dòng giao dịch của mỗi lần xuất là một tệp JSON trong `assets`. Không mang phần đồng bộ master data và phân loại Mobility/Travel. Bản web cần tải được JSZip 3.10.1 từ cdnjs và quyền đọc/ghi các collection trên.

- 2026-12-23 — **P&L từ giá vốn Beautiful** (bộ skill 2027-02-09): dòng từ Beautiful giữ trường `Giá vốn` (cost_amount; không ra file Excel, bỏ khỏi file raw tải về). `plFetch`/`plRow`/`plSum`/`plTot`: doanh thu = total_price_rebate_included + cá nhân trả, lãi = doanh thu − giá vốn. `plFromSt`: P&L theo bảng kê final. Thẻ "P&L theo tháng" ở Tổng quan, "P&L kỳ này" ở tab Kiểm tra bảng kê (theo Khách / Dịch vụ / Từng booking). Công cụ agent `xem_pnl` trong mọi chat. Chỉ người thiết lập, CEO, CAO, Kế toán (`plCan`). Dùng flight_statement, hotel_statement đã có trong ALLOW của /api/uts, không sửa api. Skill hướng dẫn, logic; SOP.
- 2026-12-23 — **Nộp lại: gộp còn một khung giải trình** (bộ skill 2027-02-08): hợp đồng bị trả về không hỏi "Lý do sửa" nữa, chỉ `retExplainAsk`; chọn "lý do trả về chưa đúng" thì chuyển qua agent sàng lọc (gate fwd) kể cả khi có sửa; nút "Nộp lại, giữ nguyên" (hợp đồng `data-v=wrong`, bảng kê `st-keep`) dùng cùng khung, chọn sẵn "chưa đúng", tạo đề xuất quy tắc; `st-submit` chọn "chưa đúng" khi agent đã trả về thì đi đường `st-keep`.
- 2026-12-23 — **Giải trình khi nộp lại + quy tắc không trả về cùng lý do; bậc chiết khấu từ mốc 0; skill TPB khai biểu phí như Beautiful** (bộ skill 2027-02-07): `ct-submit`/`st-submit` khi bị trả về mở `retExplainAsk` (đã sửa / lý do trả về chưa đúng + giải trình), lưu `retExplain`, ghi chú lần nộp; prompt agent duyệt hợp đồng có giải trình; `rxBanner` cho người duyệt. Chọn "chưa đúng" tạo `ruleProp` → `rp-draft` (agent soạn) → `rpCard` → `rp-apply` thêm mục "Không trả về với lý do này" vào skill agent bước đã trả về (`retSkill`) hoặc báo người phụ trách. `tiersZero`/`grpZero` thêm bậc 0 đ: 0% khi bậc đầu > 0 (prcNorm, prcClean, sysGroups), PRC_RULE dặn agent. Skill TPB: biểu phí web như Beautiful (vé nội địa/châu Á 0, Âu Úc Mỹ Canada 150.000) nhưng bảng kê vẫn có phí 20.000/70.000/150.000 (mức 0 thì lấy feeRates mẫu). SOP.
- 2026-12-23 — **Tổng cuối bảng kê khớp raw từng đồng; giải thích số khác raw; duyệt hợp đồng không trả về vì ngày ký / hiệu lực** (bộ skill 2027-02-05): mẫu TPB tính chiết khấu từ tổng (KS S / VMB R = ROUND((thành tiền + phí) × Tỷ lệ CK), CK trước VAT = tổng ÷ 1,08 nội địa, VAT CK = phần còn lại); Ks-tách phí N = KS!K ÷ 1,02 × 2% (quốc tế 1,03 × 3%), M = KS!M − P. `rawDiffs`/`rawDiffHtml`: thẻ Phí dịch vụ & chiết khấu có mục "Số trên bảng kê khác raw"; thẻ Đối chiếu raw → bảng kê thêm dòng "+ Cộng phí vé chặng Âu, Úc, Mỹ, Canada" (Hỏi agent). `addFeeZone` chỉ cộng phí chênh khi euroKeep hoặc mẫu có feeRates. Skill đọc hợp đồng + kiểm cấu hình: ngày ký trang 1 + "hiệu lực từ ngày ký" + "mặc nhiên thanh lý khi hoàn thành nghĩa vụ" là hợp lệ, không phải lý do trả về. SOP.
- 2026-12-23 — **Chiết khấu theo bậc chi tiêu kỳ thay cho tỷ lệ cố định trong mẫu** (bộ skill 2027-02-03): `rebRates`/`addRebRate` tính tỷ lệ theo nhóm (biểu chiết khấu hợp đồng, chi tiêu = tổng Tổng thành tiền raw của nhóm; chưa đặt biểu thì suy từ raw) và ghi trường `Tỷ lệ CK`; tmpl.js hỗ trợ `{f:Trường}` trong công thức; mẫu TPB Q (KS, Ks-tách phí) và P (VMB, VMB- tách phí) = ROUND((chưa VAT + phí chưa VAT) × {f:Tỷ lệ CK}). Skill TPB, logic, hướng dẫn; SOP.
- 2026-12-23 — **TPB chặng Âu, Úc, Mỹ, Canada: cộng thêm phí thiếu vào Tổng thành tiền** (bộ skill 2027-02-02): `addFeeZone` thêm `Phí chênh cộng thêm` = (mức euro − mức quốc tế chung) × chiều × khách và `Tổng thành tiền bảng kê` = raw + chênh; mẫu TPB sheet VMB cột L lấy trường này. Máy kiểm `fee_euro_add` (cảnh báo) liệt kê từng vé, số cộng thêm, tổng trước/sau. Skill TPB, đọc hợp đồng, logic, hướng dẫn; SOP.
- 2026-12-23 — **TPB: phí tính theo rule từ Tổng thành tiền (raw ghi phí 0), VAT phí vé quốc tế 0%** (bộ skill 2027-02-01): `addFeeZone(rows, pricing, plan.feeRates)` tính `Phí dịch vụ bảng kê` = mức theo vùng (hợp đồng, thiếu thì feeRates nd 20.000 / qt 70.000 / euro 150.000) × chiều × số khách, dòng âm 0. Mẫu TPB: VMB cột L lấy Tổng thành tiền; VMB- tách phí M = IF(nội địa, ROUND(O/1,08), O). L + O = Tổng thành tiền raw. Skill TPB, đọc hợp đồng, logic, hướng dẫn; SOP.
- 2026-12-23 — **TPB: giữ đúng công thức file mẫu, cột phí là số nhập** (bộ skill 2027-01-31): bỏ công thức tự đặt ở cột O sheet VMB- tách phí; O = trường phụ `Phí dịch vụ bảng kê` (`addFeeZone(rows, pricing)`: Tổng phí dịch vụ raw; vé vùng Âu, Úc, Mỹ, Canada khi `euroKeep` = vmb_euro × chiều × số khách). Còn lại công thức gốc của mẫu. Trường phụ không ghi thành cột. Skill TPB, logic, hướng dẫn; SOP.
- 2026-12-23 — **TPB: tách ngược phí từ thành tiền, chặng Âu, Úc, Mỹ, Canada tách 150.000** (bộ skill 2027-01-30): dòng vé thêm cột phụ `Vùng phí` (nd/qt/euro, `feeZone` theo mã sân bay) trong `planRun` và dựng lại file; mẫu TPB sheet VMB- tách phí cột O: Vùng phí = euro → `150000*IF(F="",1,2)*I`, còn lại 20.000/70.000; tổng L+O = VMB!L giữ như raw. `euroKeep` đổi nghĩa: phí đã gồm trong thành tiền (riêng Âu, Úc, Mỹ, Canada Beautiful chưa cộng), không cảnh báo; `pricingCalc` vẫn tính đủ phí theo hợp đồng. Skill TPB, đọc hợp đồng, hướng dẫn, logic; SOP.
- 2026-12-23 — **TPB: phí chặng Âu, Úc, Mỹ, Canada giữ nguyên (sửa lại rule)** (bộ skill 2027-01-29): biểu phí thêm `euroKeep` (ô tick "Phí dòng Âu, Úc, Mỹ, Canada chưa cộng vào giá trên hệ thống, giữ nguyên"): bỏ máy kiểm `fee_euro`, `pricingCalc` không tính phí vé các vùng đó; xem có ghi chú. `fee_euro` (khách không tick) đổi câu: nêu số chênh, cộng tay nếu khách phải trả hoặc tick giữ nguyên. Skill: hồ sơ TPB, đọc hợp đồng (biểu phí TPB), hướng dẫn, logic; SOP.
- 2026-12-23 — **Agent chat đọc skill mọi agent, hỏi agent khác, soạn cập nhật hồ sơ khách; TPB kiểm phí chặng Âu, Úc, Mỹ, Canada** (bộ skill 2027-01-28): `genTools` thêm `doc_skill` (hướng dẫn + tệp kèm hoặc toàn văn một tệp của bất kỳ skill), `de_xuat_sua_tai_lieu_skill` (thẻ `skref`, `ga-do` áp thành phiên bản mới qua `refsPatch` hoặc báo người phụ trách); chat hợp đồng / bảng kê thêm `askAgentTool` (`hoi_agent`); `CHAT_COACH` dặn không bắt người dùng gửi skill. Máy kiểm `fee_euro`: biểu phí mức chung, vé vùng Châu Âu, Úc NZ, Mỹ, Canada có Tổng phí dịch vụ ≠ dòng vmb_euro × chiều × số lượng → cảnh báo kèm lý do và số cần cộng tay (không tự sửa); `pricingCalc` dùng vmb_euro cho các vé đó. Skill: hồ sơ TPB, skill đọc hợp đồng (biểu phí TPB), hướng dẫn, logic; SOP thêm câu hỏi.
- 2026-12-23 — **Tự mở hợp đồng đã lưu** (bộ skill 2027-01-27): `vContract` tự gọi `A.reopen({auto})` một lần khi mọi tệp có `assetId` mà chưa mở trong phiên (`S.pdfAuto`); thông báo "Đang mở hợp đồng đã lưu…", lỗi thì hiện lý do + Thử mở lại / chọn lại tệp; tệp không có trong kho thì báo "chưa lưu vào kho".
- 2026-12-23 — **Agent duyệt tham số đọc hợp đồng thật** (bộ skill 2027-01-26): `ct-review` tự mở bản đã lưu (`loadCtBufs` + `renderPdfs`) nếu chưa mở trong phiên, gửi kèm ảnh các trang được trích dẫn (params[].page, pricing fees/groups .page; tối đa 10; không có trích dẫn thì 8 trang đầu) và câu trích (`trich`) của từng tham số; mô hình giới hạn ảnh thì gửi lại ít trang hơn hoặc chỉ câu trích. Hết báo "chưa có file hợp đồng".
- 2026-12-23 — **Tự điền tên công ty như trên Beautiful** (bộ skill 2027-01-25): `utsFindCorp` lấy danh sách doanh nghiệp (`corporate_terms`, lưu tạm 30 phút), chọn tên mà mọi từ (sau `corpCore` bỏ loại hình) nằm trong tên hợp đồng, ưu tiên tên dài; `CORP_ALIAS` cho tên viết tắt (VIETCOMBANK, TPBANK, MSB, SCG, Vietin, OCB). Đọc hợp đồng xong điền `cfg.code`, `utsCorpId`, `utsCorpName`, `utsTerms`; không tra được thì `guessCode` (lõi tên viết hoa thay vì từ cuối). Nút `corp-find` "Tra trên Beautiful" cạnh ô; `ct-cfgsave` bỏ `utsCorpId` khi tên đổi khác tên đã khớp.
- 2026-12-23 — **Phí vé quốc tế: mức chung HOẶC tách riêng từng vùng (loại trừ nhau)** (bộ skill 2027-01-24): `pricing.split`; tách vùng thì `regions` đủ 9 vùng, ẩn 2 dòng chung quốc tế, `prcClean` đặt `vmb_sea = regions.sea`, `vmb_euro = regions.eu` cho Beautiful; lưu bắt buộc đủ vùng. `regFill` chuyển bản cũ có vài vùng sang tách vùng (vùng thiếu lấy dòng chung). Nút `prc-reg` (điền sẵn từ dòng chung) / `prc-reg-off` (Dùng mức chung, dòng chung lấy Đông Nam Á, Châu Âu). `prcMerge`: agent trả `regions` → chuyển tách vùng, điền đủ vùng. `feeFix`, `regFee` chỉ dùng vùng khi `split`.
- 2026-12-23 — **Agent tự tách vùng khi đọc hợp đồng** (bộ skill 2027-01-23): `prcMerge`: agent trả `regions` mà cấu hình chưa tách vùng thì ghi đè `vmb_sea`, `vmb_euro` theo agent và điền các vùng, mở sẵn phần Tách riêng từng vùng; `prc-ai` xoá nháp `prr-` cũ. Lần đọc hợp đồng đầu tiên đã lưu `regions` qua `prcClean`.
- 2026-12-23 — **Làm lại: phí vé quốc tế tách riêng từng vùng chỉ cho khách cần** (bộ skill 2027-01-22; hoàn lại bản trước đổi 3 dòng cho mọi khách): biểu phí mặc định giữ 3 dòng vé như Beautiful; thêm `pricing.regions` (9 vùng `PRC_REGIONS`, chỉ vùng có mức riêng). Thẻ phí: xem `prcRegView`, sửa `prcRegEdit` (nút Tách riêng từng vùng / Bỏ tách vùng, `prc-reg`, `prc-reg-off`). `flightRegion` (mã sân bay → vùng), `feeFix` trong `planRun` chỉ chạy khi có `regions`; `pricingCalc` dùng `regFee` từng vé; máy kiểm `fee_region` / `fee_region_unk`; `rowDiff` hiện Beautiful → mức vùng. Agent đọc hợp đồng điền `regions` khi hợp đồng tách vùng (`prcMerge`). Bản tạm có `fees.vmb_nea` tự chuyển sang `regions.nea`.
- 2026-12-23 — **Agent sửa thẳng tham số hợp đồng qua chat** (bộ skill 2027-01-21): `ctChatTools` công cụ `sua_tham_so` cho chat trên hợp đồng (chỉ khi `ctCanEdit`: vai bước 1.1 lúc nháp/bị trả về, người duyệt lúc chờ duyệt, người thiết lập); ghi `params` (giữ `editedFrom`, `viaChat`), thêm trường chính sách nếu `tao_moi`, lịch sử + nhật ký; thẻ `ctedit` (cũ → mới, Hoàn tác qua `ga-do`). Ngữ cảnh chat hợp đồng dặn agent gọi công cụ khi người dùng chốt, không bảo tự sửa.
- 2026-12-22 — **Tải file bảng kê raw về** (bộ skill 2027-01-20): nút `raw-dl` ở hàng nút tab Kiểm tra & agent (mọi vai). `rawSource === 'uts'`: gọi lại flight_statement / hotel_statement đúng kỳ `s.from–s.to` theo mốc ngày của khách (không ±31 ngày); tải tay: `S.raw` trong phiên, không thì các dòng kỳ đã lưu (fullF/H + exF/H). File `Raw_Beautiful_<mã>_<từ>_<đến>.xlsx`, 2 sheet Vé máy bay, Khách sạn; ghi nhật ký.
- 2026-12-22 — **Huỷ booking bù trừ 0 / dòng 0 đ tự loại; ô chọn khách dạng xổ xuống** (bộ skill 2027-01-19): `planDefaults` (gọi trong `planRun` và `buildFile`) tự thêm `dropNetZero` vé + khách sạn và `dropZero` khách sạn vào kế hoạch nếu thiếu, trừ khách hồ sơ ghi "không loại dòng nào" (`keepAllOf` → `template.keepZero`, VCB); huỷ có phí giữ đủ 2 dòng. `tmpl.js` netAdjust: dòng gốc sau khi gộp điều chỉnh bằng 0 thì bỏ (trừ `keepZero`). Mẫu SCG: netAdjust không gộp dòng huỷ / hoàn. Trang Tạo bảng kê: ô Khách là nút, bấm mới xổ danh sách có ô tìm (`sn-open`, `sn-pick`), bấm ra ngoài hoặc Esc thì đóng.
- 2026-12-22 — **Tạo bảng kê: chỉ khách có hợp đồng đang hiệu lực, có ô tìm** (bộ skill 2027-01-18): `vStNew` lọc `status === 'active'`, xếp theo tên, ô `#sn-q` tìm theo tên khách / tên Beautiful / số HĐ / MST, danh sách dạng hộp chọn hiện số HĐ, ghi số hợp đồng chưa kích hoạt bị ẩn; `st-create` chịu được khi không có khách nào.
- 2026-12-22 — **Kế toán xoá được bảng kê** (bộ skill 2027-01-17): `canDelSt` = người thiết lập hoặc vai Kế toán (`acts(wf,'ketoan')`); kế toán bắt buộc ghi lý do, `notify` người thiết lập (kind `xoa_bang_ke`). Skill hướng dẫn, logic và SOP Kế toán cập nhật.
- 2026-12-22 — **Sửa lỗi "Kế hoạch không giữ dòng nào… không có dòng nào khớp tên công ty"; thống nhất thuật ngữ "file bảng kê raw từ Beautiful"** (bộ skill 2027-01-16): `utsFetchRaw` đánh dấu `raw.uts`; `planRun` bỏ lọc `companies` khi raw lấy thẳng từ Beautiful theo doanh nghiệp (tên agent ghi theo pháp lý khác tên trên Beautiful, ví dụ Unicharm). Chữ trên giao diện, skill và SOP: "file gốc", "file raw", "dữ liệu / hệ thống Uts" → "file bảng kê raw (từ Beautiful)"; nút "Lấy file bảng kê raw từ Beautiful và dựng", "hoặc tải tay file bảng kê raw từ Beautiful".
- 2026-12-22 — **Tạo bảng kê bỏ ô tick "Lấy dữ liệu từ Uts"** (bộ skill 2027-01-15): `st-create` tự lấy Uts và dựng khi khách không cần file kèm (`attNeeds`); khách cần file kèm thì dừng ở khung 2 bước. Trang tạo hiện ghi chú khách cần file gì.
- 2026-12-22 — **Bảng kê mới: tải file kèm (hoá đơn MISA, file phân bổ) trước, rồi lấy Uts và dựng** (bộ skill 2027-01-14): khung trống đổi thành "Dựng bảng kê kỳ này" 2 bước (`attPanel`: trạng thái từng loại file kèm, nút Bỏ `att-rm`; bước 2 nút Uts + tải file gốc). `onRaw`: chưa có raw thì chỉ lưu file kèm (`attachOnly`), không báo lỗi; `uts-raw` hỏi lại nếu thiếu file khách cần (`attNeeds` đọc dòng "Cần file kèm:" trong hồ sơ khách của skill: Toshiba MISA, Unicharm và Ý Tưởng Việt phân bổ). Agent dựng đã dùng `s.misa`, `s.alloc` sẵn. Skill hướng dẫn và SOP Kế toán thêm bước.
- 2026-12-22 — **Tải lên bảng kê đã sửa tự dọn định dạng kiểm tra; hợp đồng bị trả về chỉ rõ chỗ sửa** (bộ skill 2027-01-13): `onManualFile` chạy `Tmpl.unmark(wb, sheet nội bộ)` trước khi lưu (bỏ màu đánh dấu và cột "Kiểm tra (nội bộ)" trên sheet bảng kê, giữ sheet CẢNH BÁO), so khác biệt với bản hệ thống cũng đã dọn; `manualFile.cleaned`. `T.unmark` nhận danh sách sheet giữ nguyên, trả số ô đã dọn. Hợp đồng `returned`: khung trả về (agent hoặc người) có nút `ct-goto` (về tab Tham số & phí, cuộn tới `#ctp-<id>` hoặc `#prc-<id>`, đặt con trỏ ở ô đầu cần sửa); `retHit` tô vàng, gắn nhãn "Lý do trả về nêu" cho tham số được lý do nhắc tới. Skill hướng dẫn và SOP Kế toán cập nhật.
- 2026-12-22 — **Uts MCP: bảng kê xe `mobility_statement` (thay `ride_report`, `list_ride_partners`)**: back-end thêm `mobility_statement` — mỗi chuyến một dòng, gồm chuyến đặt qua XPay và chuyến vẫy xe quẹt thẻ (`channel: street_hail`), dòng `REFUND` có `charged_amount − refunded_amount = amount` (thực thu); tiền hoàn rơi vào kỳ sau thì là dòng âm riêng ở kỳ đó; `totals` chia `street_hail` / `booked`; tiền là số nguyên, `booking_date` là Unix giây; lọc `corporate_id`, `ride_ref`, `booking_date_from/to`, `partner_name`, `channel`, tối đa 500 dòng/trang (`offset`). Đã đối chiếu tháng 11 với trang beautiful.uts.network/statement/taxi: 2.203 dòng, cước 918.226.364 đ, khớp từng doanh nghiệp (EB 177 dòng 62.908.000 / hoàn 550.000); chỉ lệch tiền hoàn do ghi theo kỳ hoàn. Bản web `/api/uts` mở `mobility_statement`, `list_corporates`, `corporate_pricing`; artifact khai báo thêm 3 công cụ này cho Uts MCP. `/api/uts` nhận `tool: '__list'` (danh sách công cụ máy chủ MCP đang có) và cho worker có `x-worker-secret` gọi để kiểm tra. Bỏ action `taxi` tạm của `/api/uts-sys` (thay bằng `mobility_statement`).
- 2026-12-22 — **Máy kiểm bớt báo sai** (bộ skill 2027-01-12, theo file VCB T12 đợt 1 kế toán gửi): `core.js` `C.check`: dòng trùng chỉ khi giống hệt (vé: thêm mã giao dịch hai chiều, ngày giao dịch, hành trình, ngày bay; khách sạn: thêm hạng phòng, ngày nhận/trả, ngày giao dịch, số phòng, số đêm, ghi chú) và không phải dòng điều chỉnh (`isAdj`: đổi, thay đổi, hoàn, huỷ); mục `vat` chỉ còn báo dòng 0 đ (bỏ dòng âm = hoàn/huỷ), khách sạn bỏ dòng 0 đ khi có dòng cùng mã giao dịch mang tiền (khách chung phòng, ô tiền merge). Trên dữ liệu Uts đã rút (TPB, SCG, Masterise, ROX, Unicharm…) số dòng báo trùng/0 đ từ 1–36 xuống 0; dòng trùng hệt và 0 đ lẻ vẫn bắt. Skill: quy-tac-chung.md thêm mục "Máy kiểm: các trường hợp KHÔNG phải lỗi", hồ sơ VCB, he-thong-logic, he-thong-huong-dan; SOP Kế toán thêm câu hỏi.
- 2026-12-21 — **File Excel nội bộ đánh dấu dòng máy kiểm; quy tắc máy kiểm theo khách** (bộ skill 2027-01-11): `tmpl.js` thêm `T.markRow` (tô đỏ/vàng cả dòng có `o.__ck`, cột "Kiểm tra (nội bộ)" sau cột cuối của mẫu), `T.addWarnSheet` (sheet CẢNH BÁO, hoặc CẢNH BÁO MÁY KIỂM nếu mẫu đã có), `T.unmark` (bản gửi khách từ file kế toán tải lên bỏ cột và màu). `app.js`: `ckMarks`, `withWarnSheet` (mọi bản tải nội bộ đều có sheet CẢNH BÁO — trước đây chỉ mẫu Toshiba có); quy tắc máy kiểm theo khách `contracts.cfg.ckRules` {check, kw, desc}: `stState` bỏ dòng khớp (`X.ckSkip`), `ckSkipLine` ở khung Nộp và tab Kiểm tra cấp duyệt, `ckSkipTxt` gửi agent rà; sau Đã xử lý/Đã xem hiện `ckRuleBox`: kế toán mô tả → `ckr-ask` agent soạn {desc, kw, skill} → `ckr-apply` lưu vào hợp đồng và ghi mục "Quy tắc máy kiểm" vào hồ sơ khách trong skill lập bảng kê (không có quyền sửa skill thì báo người phụ trách); `ckr-del` bỏ quy tắc. Skill hướng dẫn, logic và SOP Kế toán cập nhật.
- 2026-12-21 — **Kế toán sửa bảng kê ở một chỗ: file Excel** (bộ skill 2027-01-10): khung Nộp còn 3 bước theo thứ tự: (1) máy kiểm — một danh sách nhóm lỗi + cảnh báo, `ckGroup` mỗi nhóm một nút: lỗi `Đã xử lý` (`A.ack` với `data-e`, hỏi cách xử lý, lưu `acks[c].note`, ghi nhật ký), cảnh báo `Đã xem`; `ack-all` gồm cả nhóm lỗi; `openErr` bỏ nhóm lỗi đã xử lý; (2) `ktExcelBox`: Tải bảng kê về (có sheet CẢNH BÁO) → sửa → Tải lên bảng kê đã sửa, link Tải lên lại file gốc; (3) agent kế toán rà. Bỏ nút Loại/Giữ hàng loạt, mục "Xem và sửa từng dòng"; tab Chi tiết bảng kê chỉ xem (`stLines` kt = false). `stState`: dòng Người thanh toán cá nhân/traveller số tiền 0 không còn báo lỗi "Số tiền âm hoặc bằng 0". Cập nhật skill he-thong-huong-dan, he-thong-logic và SOP Kế toán (HTML + PDF).
- 2026-12-21 — **Ghi bù bản artifact 1797844788-6b52 (người khác sửa)**: trang Tạo bảng kê bỏ nút "Lấy kỳ của khách từ hệ thống" (`A['uts-periods']`, `S.utsPeriods`); chỉ còn chọn nhanh theo tháng và sửa Từ ngày – Đến ngày. SOP Kế toán bỏ hướng dẫn nút này.
- 2026-12-21 — **SOP Kế toán bản PDF (chỉ bản web, ghi bù)**: thêm `sop/SOP-Ke-toan.pdf` và link tải trên trang `sop/ke-toan.html`. Chỉ là tài liệu; khi đổi SOP Kế toán thì xuất lại bản PDF cho khớp.
- 2026-12-21 — **Tab Kiểm tra & agent gọn lại** (bộ skill 2027-01-09): bỏ thẻ "Agent rà soát" riêng (`stChecks` chỉ còn kết quả rà của các vai); nút cho agent rà nằm ở khung Nộp / khung duyệt. Nút "Tải file nội bộ (để kiểm)" chuyển từ tab Gửi khách sang hàng nút đầu tab Kiểm tra & agent (`buildCard`), hiện cho cả cấp duyệt.
- 2026-12-20 — **SOP tách theo vai trò (chỉ bản web, ghi bù)**: `sop/` thành 4 trang: `index.html` (tổng quan, chọn vai), `ke-toan.html` (Kế toán), `nguoi-duyet.html` (CAO, Head of Demand, CEO, người duyệt hợp đồng; chia tab hợp đồng / cấu hình / bảng kê), `thiet-lap.html` (Người thiết lập, quản trị workflow), theo hệ thiết kế dense dashboard, thêm ảnh `sop/img/16`–`22` (tải nhiều hợp đồng, cách dựng bảng kê, tham số phí, gửi team hotel, nhận vai trò, email cho tôi). Nội dung: nhận việc khi được mời, bảng email (ai nhận, khi nào, bấm gì), làm việc với agent ở từng điểm chạm theo vai, sửa bảng kê thì agent kế toán rà lại, đổi người phụ trách agent / skill. Chỉ là tài liệu, không đổi logic; app chưa liên kết tới các trang này (mở trực tiếp `/sop/`). Cập nhật SOP khi đổi luồng ở artifact.
- 2026-12-20 — **Người phụ trách và quyền agent, skill** (bộ skill 2027-01-08): `agPairs`, `skPairs` (skill liên quan qua agent đang cài hoặc skill của bước), `relOk`, `skSeen`, `canAgent`; `canSkill` theo người liên quan. Agent, skill có vai trò liên quan: chỉ người giữ vai đó, người phụ trách, người thiết lập workflow, chủ tổ chức thấy và sửa; không liên quan: mọi người thấy, người phụ trách và người thiết lập sửa. Trang skill có nút "Đổi" cạnh người phụ trách; trang agent "Đổi người phụ trách"; đổi xong báo người nhận; kiểm quyền trong `ag-own`, `sk-own`. Danh sách Skills, số đếm tab, trang chi tiết skill lọc theo quyền.
- 2026-12-20 — **Cài skill cho agent dễ tìm**: khung Skills có ở cả tab Tổng quan và Cấu hình của agent, nút "+ Cài thêm skill từ thư viện"; không có quyền thì ghi rõ vì sao (đang xem như người khác, hoặc chỉ người phụ trách / người thiết lập cài). Skill hướng dẫn hệ thống thêm mục này (bộ skill 2027-01-07).
- 2026-12-20 — **Skill hệ thống cập nhật theo thay đổi hôm nay** (bộ skill 2027-01-06): "Hướng dẫn dùng hệ thống" (System Assistant) thêm nhận việc khi được mời, email ai nhận khi nào, tên khách bỏ chú thích, tìm hợp đồng, lưu cách dựng, khách không có hợp đồng, sửa bảng kê và agent rà lại, file phân bổ, bộ phận khác điền, cảnh báo về kỳ, quyền xem agent, SOP theo vai; "Logic kiểm và chạy" thêm dữ liệu Uts theo kỳ, gom tiền khách sạn theo cost center, số tiền theo raw, làm tròn, agent rà lại, kiểm bộ phận khác điền, quyền xem agent. Từ nay mỗi lần đổi tính năng cập nhật kèm hai skill này.
- 2026-12-20 — **Quyền xem agent theo vai trò; kế hoạch đổ mẫu dễ đọc**:
  - `agSeen(a)`: agent đã gắn vai trò ở workflow nào thì chỉ người giữ vai trò đó, người thiết lập workflow, chủ tổ chức, người phụ trách agent thấy; agent chưa gắn hoặc "chung" thì mọi người thấy. Đóng vai: chỉ agent của vai đang đóng; xem như người: theo vai của người đó. Áp ở trang Agents (danh sách, số đếm tab), trang chi tiết agent (báo không có quyền), danh sách agent khác trong Trò chuyện, công cụ tìm của agent.
  - Mẫu bảng kê trong skill: khối ```json kế hoạch đổ hiện thành chữ (`planHtml`): sheet, khối, dòng bắt đầu, lọc, xếp, gộp ô, bảng Cột → Lấy gì; biến {from} {to}… đọc thành ‹từ ngày›…; bản JSON gốc trong mục thu gọn.
- 2026-12-20 — **Quyết định kế toán: Unicharm, ROX, MSB, Prime** (bộ skill 2027-01-05): MST người mua Unicharm 0100507058 cho mọi sheet; ROX, MSB khách sạn lọc theo ngày checkout; số tiền lấy đúng raw (hoàn, huỷ, phí huỷ) trừ khi kế toán sửa. SOP thêm phần làm việc với agent ở từng điểm chạm theo vai.
- 2026-12-20 — **Mẫu Prime, Unicharm, MSB, ROX; lưu ý TPB; tìm hợp đồng theo từ khoá** (bộ skill 2027-01-04):
  - Skill: `prime` (2 sheet PRIME GROUP / PRIME TRADE tách theo Cost center bằng `where`), `unicharm.xlsx` (sheet TH + sheet mỗi vùng theo cột Phân bổ của file phân bổ, `cellsByGroup` cho Bắc Ninh, cột Ký hiệu hoá đơn `1C{yy}TUT` và MST người mua), `msb`, `rox` (chỉ khách sạn; ROX chiết khấu 4%, cột Phân bổ). Hồ sơ ROX/MSB: chỉ làm bảng kê khách sạn. TPB: thêm lưu ý tách phí và tách dòng theo cost center.
  - Bộ đổ mẫu: `cellsByGroup` (phần đầu riêng từng nhóm của perGroup); nhóm trống của cột Phân bổ ghi "(Chưa phân bổ)". Thông tin kỳ thêm `{yy}`.
  - File phân bổ (`C.readAlloc`, `C.matchAlloc`): nhận thêm cột Cost center (→ "Cost center (phân bổ)") và Level.
  - Uts khách sạn (`utsHotels`): khách cùng phòng khác cost center không gộp tiền (khoá gom thêm cost center). Kiểm lại Masterise, YTV, TPB T11: không đổi.
  - Tab Hợp đồng của workflow: ô tìm theo từ khoá (tên khách, số HĐ, MST, tên công ty trong raw, tên tệp, trạng thái; không dấu), đếm "x / y hợp đồng".
- 2026-12-20 — **Sửa bảng kê xong thì agent kế toán rà lại**: `ktChangedAt` ghi khi kế toán sửa dòng (`saveEdits`) hoặc tải Excel tự sửa (`onManualFile`); `rvKFresh` so lần rà của agent kế toán với mốc thay đổi gần nhất (dựng lại, sửa, tải Excel). Khung Nộp: rà trước thay đổi thì mục agent về chưa xong ("Bảng kê đã thay đổi sau lần agent rà… cho agent rà lại") và chặn nộp khi quy tắc "agent rà trước" bật. Tải Excel tự sửa thì tự chạy `A.review` của agent kế toán; agent nhận tới 60 ô khác bản hệ thống kèm yêu cầu đối chiếu raw và hợp đồng.
- 2026-12-20 — **Quyết định của kế toán cho Bản Việt, Crystabaya; địa chỉ UTS mới trên mọi mẫu** (bộ skill 2027-01-03):
  - Bản Việt lọc khách sạn theo ngày checkout. Crystabaya không thu phí dịch vụ (phí 20.000 đ/vé Uts ghi không đưa vào bảng kê).
  - Quy tắc không làm tròn chỉ áp cho Bản Việt và khách có ghi; khách khác theo công thức mẫu. `utsHotels` trở lại làm tròn đồng tiền gom theo phòng; DCorp, Đồng Tâm – Miền Trung đơn giá `=ROUND(G/F,0)` như bản kế toán.
  - Địa chỉ người bán (A3) trong mọi file mẫu `templates/*-mau.json` đổi từ Harbour View Tower sang "Tầng 8, Tòa nhà SaTra Đồng Khởi, số 58 Đồng Khởi, Phường Sài Gòn, TP Hồ Chí Minh" (sửa thẳng XML, giữ định dạng).
- 2026-12-20 — **Tên khách: bỏ ghi chú sau dấu chấm phẩy** (`cleanName`): từ ";" trở đi luôn bỏ ("…Ý TƯỞNG VIỆT; hợp đồng gọi khách hàng là Bên B"); chú thích sau "—", ",", ":", " - " nhận thêm "hợp đồng", "gọi khách", "khách hàng là", xét tới 8 chữ sau dấu. Email gửi khách (`mailNhom`) cũng dùng tên đã làm sạch.
- 2026-12-20 — **Mẫu Bản Việt (gửi team hotel điền giá), DCorp, Crystabaya, Đồng Tâm – Miền Trung; tên công ty bỏ chú thích sau dấu gạch; số không làm tròn** (bộ skill 2027-01-02):
  - Skill: hồ sơ + mẫu `ban-viet`, `dcorp`, `crystabaya`, `dong-tam-mien-trung` (`templates/*-mau.json`); DTMT, DCorp, Crystabaya rời nhóm khách nhỏ. Nguyên tắc chung: số trên bảng kê và hóa đơn không làm tròn, đơn giá để nguyên số lẻ (trừ công thức ROUND có sẵn trong mẫu khách).
  - Kế hoạch `handoff` (`handoffOf`, `handoffCheck`): bảng kê có cột bộ phận khác điền (Bản Việt: Team hotel điền Giá công bố cột G, giảm 4–10%). Trang bảng kê nhắc tải về gửi, "Cần quyết định" có mục `handoff`; tải lên bảng kê đã sửa thì máy kiểm dòng thiếu giá công bố, dòng giảm ngoài khoảng, lưu ở `manualFile.handoff`.
  - Bộ đổ mẫu (`tmpl.js`): cột `join` (ghép trường raw, ví dụ "Tên khách sạn_Mã giao dịch"), `orDiv` (đơn giá = chưa VAT / số đêm khi raw thiếu cột, không làm tròn).
  - Uts khách sạn (`utsHotels`): thêm cột "Đơn giá chưa VAT", "Thuế suất"; số đêm mỗi phòng = quantity / số phòng (Uts có booking nhiều phòng ghi tổng đêm là số đêm); tiền gom theo phòng giữ 2 chữ số lẻ thay vì làm tròn đồng (lệch dưới 0,02 đ thì về số tròn). Kiểm lại Masterise, YTV, TPB T11: không đổi.
  - Tên công ty (`cleanName`): bỏ chú thích sau "—", "–", ";", ",", ":" hoặc " - " khi phần sau là chú thích vai trò ("— bên sử dụng dịch vụ, được gọi là Bên B…; ô chữ ký…"); gạch nối trong tên (ĐỒNG TÂM - MIỀN TRUNG, SCG - JWD) giữ. Prompt đọc hợp đồng dặn agent chỉ ghi tên pháp lý.
- 2026-12-20 — **Skill: mẫu bảng kê Lavicom** (bộ skill 2027-01-01): `khach-hang/lavicom.md`, `mau-bang-ke/lavicom.md` + file mẫu `mau-bang-ke/lavicom.xlsx` (`templates/lavicom-mau.json`): 1 sheet, khối khách sạn tự bỏ khi trống, một dòng Tổng cộng = SUM từng khối; bản T9 làm tay đảo cột G/H, mẫu máy ghi đúng theo tiêu đề. Thử T9: 10 vé, tổng 33.614.258 đ khớp. Lavicom rời nhóm khách nhỏ `_mac-dinh.md`.
- 2026-12-20 — **Tải nhiều hợp đồng, lưu cách dựng bảng kê**:
  - Tab Hợp đồng của workflow có nút "Tải nhiều hợp đồng" (`onBulkPdf`): chọn nhiều PDF, mỗi tệp một hợp đồng mới, tải lên, agent đọc lần lượt (`A.extract`), giữ trạng thái đang kiểm (draft); thông báo số tệp đọc xong và tệp lỗi.
  - Thẻ "Cách dựng bảng kê cho khách này" có nút **Lưu cách dựng** (`A['ct-cfgsave']`, ghi lịch sử từng thay đổi); các ô giữ giá trị khi chuyển tab (`data-dk` + `collectParams` đọc bản nháp khi ô không có trên màn hình). Cảnh báo "Hợp đồng ghi 1 kỳ nhưng đang 2 đợt" chỉ hiện khi hợp đồng ghi 1 kỳ / hàng tháng và đang chọn 2 đợt.
  - `guessCode` dùng tên đã bỏ ngoặc chú thích (trước đây Masterise ra "B").
- 2026-12-20 — **Tên khách bỏ phần ngoặc chú thích**: `cleanName` bỏ ngoặc có "bên", "gọi là", "sau đây", "party"… (giữ ngoặc là một phần tên, ví dụ "(VIỆT NAM)"); dùng cho `ctName`, `custName` khi lưu, tham số `ten` sau khi agent đọc, và tên người mua trên file bảng kê (`infoOf.buyer`). Hợp đồng đã đọc trước đây hiện đúng ngay.
- 2026-12-20 — **Quyết định của kế toán sau đối chiếu Uts** (bộ skill 2026-12-31):
  - Uts: lấy thêm 31 ngày hai đầu kỳ (chỉ để tìm dòng liên quan); bảng kê vẫn chọn đúng kỳ. Tên nguồn ghi "Uts MCP · kỳ …".
  - `relatedRows` (trong `planRun`): `plan.related` đưa dòng cùng mã / cùng Trip ID ngoài kỳ vào, gắn `__ngoaiKy`; luôn gắn `__kyTruoc` cho dòng khách sạn đặt trước kỳ có gia hạn / thay đổi đêm trong kỳ.
  - Mục kiểm mới (cảnh báo theo từng dòng, kế toán loại hay giữ): "Dòng ngoài kỳ cùng mã hoặc cùng chuyến", "Dòng gốc có thể đã tính ở bảng kê kỳ trước", "Vé huỷ chưa có dòng hoàn / phí huỷ trên hệ thống".
  - File phân bổ nhận cột Pháp nhân / Legal Entity: đổi pháp nhân dòng khách sạn (`matchAlloc`) và dòng vé (`C.applyEntity`), ghi cảnh báo "Đổi pháp nhân theo file phân bổ".
  - Skill: Masterise lấy đúng kỳ chọn, khách sạn theo checkout; dòng hoàn / phí phát sinh trong kỳ ghi vào; LSP bật `related`; Ái Việt / EventX / mẫu khách nhỏ `netAdjust` vé (phí huỷ = vé + dòng hoàn); quy tắc chung mục 7 viết lại.
- 2026-12-20 — **Đối chiếu dữ liệu Uts T11 với bảng kê kế toán** (bộ skill 2026-12-30):
  - **Sửa `utsHotels`**: mỗi dòng Uts là phần tiền của một khách; trước đây app xoá tiền khách thứ hai trở đi (thiếu tiền mọi booking nhiều khách, và xoá nhầm tiền dòng gốc khi có dòng điều chỉnh). Nay gom tiền các khách cùng phòng của cùng một dòng giao dịch (booking, thời điểm, phòng, trạng thái) vào dòng đầu, làm tròn đồng; booking nhiều phòng mỗi phòng số phòng 1.
  - `tmpl.js`: `netAdjust` (dòng điều chỉnh cộng vào dòng gốc, số đêm theo dòng thay đổi đêm), `mergePersonal` (dòng khách tự trả vào cột Cá nhân thanh toán / Split payment), `joinGuests` (khách cùng booking một dòng, tên nối " & "), cột `map` (đổi giá trị hiển thị, ví dụ SCG VN → SCG). Đều làm trên bản sao, không sửa dữ liệu gốc.
  - Kết quả: Masterise, YTV, TPB (khách sạn) khớp từng đồng; TPB vé và SCG chỉ còn các dòng kế toán chủ động bỏ hoặc thêm (ghi trong `mau-bang-ke/*.md`, mục "Đối chiếu với dữ liệu Uts"); TPB bỏ nối cột phí ẩn (Thành tiền Uts đã gồm phí); SCG/LSP lọc theo giá trị Uts "SCG VN"/"SCG JWD"/"LSP"; quy tắc chung thêm mục 7 Dữ liệu Uts.
- 2026-12-20 — **Skill: nguyên tắc mẫu sửa lại** (bộ skill 2026-12-29): dữ liệu lấy từ các trường của raw, khớp vào mẫu theo đúng định dạng, công thức, thứ tự của mẫu; cột mẫu có trường tương ứng trong raw thì luôn điền (kể cả kỳ trước để trống), cột công thức giữ công thức, cột không có trong raw mới theo mẫu / hồ sơ. TPB: Split payment ← raw Cá nhân thanh toán (KS, Ks-tách phí), cột phí ẩn KS (N–P) và VMB (M–O) ← raw phí dịch vụ.
- 2026-12-20 — **Skill: LSP tách khỏi SCG** (bộ skill 2026-12-28): `khach-hang/lsp.md`, `mau-bang-ke/lsp.md` + file mẫu `mau-bang-ke/lsp.xlsx` (`templates/lsp-mau.json`). Kế toán tải raw đầy đủ cho cả hai: bảng kê SCG chỉ lấy Pháp nhân SCG / SCG JWD, bảng kê LSP chỉ lấy LSP (quy tắc `select.exclude` theo cột Pháp nhân để tổng và kiểm của app đúng, cộng `where` trong mẫu). Ref SCG thôi khớp chữ "LSP". Thử raw trộn: LSP T10 khớp từng đồng (37.883.587 đ), SCG vẫn 237.370.780 đ, không lẫn dòng.
- 2026-12-20 — **Skill: làm đúng theo mẫu bảng kê của khách** (bộ skill 2026-12-27): nguyên tắc "mẫu có gì lấy theo đó" ghi vào hướng dẫn skill; Ái Việt, EventX có file mẫu riêng (`mau-bang-ke/ai-viet.xlsx`, `eventx.xlsx`: giữ nguyên phần đầu, điện thoại, bố trí khối, dòng tổng như bản kế toán); các câu hỏi TPB, SCG, Ái Việt, EventX chốt theo mẫu. Sửa file mẫu Masterise, YTV, TPB, SCG, mẫu khách nhỏ: gỡ link hoá đơn (hyperlink) sót từ dữ liệu gốc (có thể hiện ở sai dòng, ví dụ ô link hoá đơn chiết khấu YTV). `infoOf` thêm `{fromS}`, `{toS}` (ngày không có số 0 đầu, như mẫu SCG, Ái Việt, EventX).
- 2026-12-20 — **Skill: mẫu chuẩn khách nhỏ + Ái Việt, EventX** (bộ skill 2026-12-26): `mau-bang-ke/mac-dinh.md` + file mẫu `mau-bang-ke/mac-dinh.xlsx` (`templates/mac-dinh-mau.json`, `fallback: true`: khách không có mẫu riêng tự dùng) — 1 sheet, khối khách sạn + khối vé (khối trống tự bỏ, `dropIfEmpty`), dòng 7–10 điền từ kỳ và tham số hợp đồng; hồ sơ mới `khach-hang/ai-viet.md`, `khach-hang/eventx.md`; `_mac-dinh.md` trỏ sang mẫu chuẩn. Thử lại: EventX T9 và Ái Việt T11 khớp từng đồng.
- 2026-12-20 — **Skill: mẫu bảng kê SCG** (bộ skill 2026-12-25): `khach-hang/scg.md` bản 2, `mau-bang-ke/scg.md` và file mẫu `mau-bang-ke/scg.xlsx` (`templates/scg-mau.json`): một bảng kê, sheet TH (2 khối vé + khách sạn, tổng phụ ở dòng nhãn) và 4 sheet theo pháp nhân × dịch vụ lọc bằng `where` cột "Pháp nhân" (SCG / SCG JWD); LSP làm riêng. Thử T11/2026: cả 5 sheet khớp từng đồng.
- 2026-12-20 — **Skill: mẫu bảng kê TPB** (bộ skill 2026-12-24): `khach-hang/tpb.md` bản 2, `mau-bang-ke/tpb.md` (bảng map 4 sheet + kế hoạch đổ) và file mẫu `mau-bang-ke/tpb.xlsx` (`templates/tpb-mau.json`): KS, Ks-tách phí (tách phí 2%/3% bằng công thức trỏ KS!M cùng dòng), VMB, VMB- tách phí (phí 20.000/70.000 đ mỗi chiều). Không có file phân bổ. Thử lại T11/2026: KS, VMB, VMB- tách phí khớp từng đồng; Ks-tách phí lệch 1–3 đ do bản tay chỉnh làm tròn.
- 2026-12-20 — **File phân bổ dùng chung cho Unicharm** (bộ skill 2026-12-23): `C.readAlloc` nhận thêm cột "Phân bổ" / Đơn vị (`phanbo`), ghi `has` = các cột file có; `C.matchAlloc` thêm cột "Phân bổ" vào dòng khách sạn và chỉ báo "Chưa phân bổ đủ" với cột file có (file Unicharm chỉ có Phân bổ thì không đòi Xuất hd / Charge to). Hồ sơ `khach-hang/unicharm.md` bản 2 và `mau-bang-ke/unicharm.md`: cách làm giống Ý Tưởng Việt, cột Z lấy từ file phân bổ, khoá tách 3 sheet đơn vị; còn thiếu file mẫu Excel.
- 2026-12-20 — **Ý Tưởng Việt: file mẫu + file phân bổ của khách** (bộ skill 2026-12-22)
  - Skill Lập bảng kê theo khách: `khach-hang/y-tuong-viet.md` bản 2, `mau-bang-ke/y-tuong-viet.md` (bảng map, quy tắc file phân bổ, kế hoạch đổ) và file mẫu `mau-bang-ke/y-tuong-viet.xlsx` (`templates/ytv-mau.json`: sheet KHÁCH SẠN + sheet nội bộ CẢNH BÁO).
  - **File phân bổ** (khách ghi Xuất hd / Charge to theo booking, định dạng đổi theo kỳ): `C.readAlloc` nhận cột theo tên gần đúng (mã giao dịch, xuất hd/chi nhánh, charge to/phòng ban, tên khách, khách sạn, checkin, checkout, thành tiền, số phòng, số đêm); `onRaw` nhận file này trước raw, bỏ sheet ẩn, lưu `statements.alloc {at, by, files, rows}`. Nút "Tải file phân bổ" ở thẻ dựng (chỉ tải file phân bổ thì không dựng lại).
  - `C.matchAlloc(alloc, hotels)`: ghép theo Mã giao dịch (không có mã thì tên khách + checkout), thêm cột "Xuất hd", "Charge to" vào dòng khách sạn; cảnh báo: thiếu trong file phân bổ, thừa, khác thành tiền (theo tổng từng mã), khác checkout / checkin / tên / khách sạn / số phòng / số đêm, chưa phân bổ đủ. Ngày bị đảo ngày/tháng coi là trùng. Số liệu luôn lấy từ raw.
  - Dùng ở: `planRun` (agent chạy thử, `summary.alloc`), `buildFile` (file Excel, nguồn `warnAlloc` cho sheet CẢNH BÁO, sheet này tự bỏ khi gửi khách), `stState` (5 nhóm cảnh báo `alloc_*` trong khung Nộp), prompt agent dựng.
  - `tmpl.js`: cột `formulas` (công thức theo điều kiện từng dòng, ví dụ đơn giá quốc tế không chia 1,08); sửa lỗi công thức trong ô gộp ở chân bảng bị dời hai lần (dòng Chiết khấu 1%).
  - Thử lại kỳ 15/10–14/11/2026: 26 dòng, 64.686.800 đ, chiết khấu 646.868 đ, thanh toán 64.039.932 đ khớp từng đồng; file phân bổ cài 4 chênh lệch thì bắt đủ 4; đọc chính file kế toán làm như file phân bổ thì khớp 26/26, không cảnh báo sai. Mẫu Masterise, Toshiba chạy lại không đổi.
- 2026-12-18 — **Cấu hình lên hệ thống không còn dựa vào Chặng 2**: giá trị "theo hợp đồng" lấy thẳng từ tham số đã duyệt (`params.hanmuc.num` hoặc `.v`, `params.kybangke.v`) và biểu phí `pricing`, không đọc `config.items` nữa (mục cũ có thể đã lệch). Bỏ `sysAutoTick` và việc đánh dấu `config.items` khi đẩy. Quyết định giữ hạn mức đang có trên Admin chuyển sang `sys.keepLimit` (thêm "Về theo hợp đồng"); `sysOk` của thẻ Kích hoạt tính theo giá trị này.
- 2026-12-18 — **Bỏ bảng thủ công "Chặng 2 · Đặt cấu hình hệ thống"**: cấu hình đã đẩy tự động ở "Cấu hình lên hệ thống" (`sysPanel`). Thay bằng thẻ "Kích hoạt hợp đồng" (`activatePanel`) đọc trạng thái lần kiểm gần nhất (`ct.sys.snap`: Admin và Beautiful đều `ok`). `cfg-done` không còn đòi tích từng mục; hệ thống chưa khớp thì phải ghi lý do (ghi vào lịch sử, `config.sysOk`). Bỏ việc agent tự đề xuất cấu hình sau khi duyệt tham số (`cfg-propose` không tự chạy). `configPanel` và các handler `cfg-*` còn trong code, không dùng.
- 2026-12-18 — **Skill Lập bảng kê theo khách: thêm mẫu Masterise** (bộ skill 2026-12-21)
  - `khach-hang/masterise.md` bản 2 (kỳ 21–20, chỉ khách sạn, lọc theo ngày đặt, gộp ô theo booking, các mục cần xác nhận); thêm `mau-bang-ke/masterise.md` (bảng map + kế hoạch đổ) và file mẫu `mau-bang-ke/masterise.xlsx` (`templates/masterise-mau.json`).
  - `tmpl.js`: `sortBy` so ngày dạng chữ dd/mm/yyyy theo đúng thứ tự ngày (trước đây so như chữ).
  - Thử đổ lại dữ liệu bảng kê T11 vào mẫu: 44 dòng, tổng 126.080.000 đ khớp; chưa VAT/VAT lệch 4 đ do làm tròn theo dòng.
- 2026-12-18 — **Cấu hình lên hệ thống: đẩy tham số hợp đồng lên Admin và Beautiful** (trang hợp đồng, trạng thái Đặt cấu hình hoặc Đang hiệu lực, thẻ "Cấu hình lên hệ thống" dưới Chặng 2)
  - Chọn doanh nghiệp trên Admin (tìm theo tên — Admin không tìm theo mã số thuế; ô tìm mặc định `cfg.code` hoặc tên khách; kết quả khớp MST của hợp đồng có nhãn "Khớp MST" và xếp đầu, rồi CONFIRMED, APPROVED), lưu ở `contracts.sys.cid`, `sys.cname`. Mở trang tự đọc hệ thống một lần (`A['sys-read']`), nút "Kiểm tra lại".
  - **Admin**: hạn mức tháng theo hợp đồng (mục `hanmuc` đã đặt, hoặc `params.hanmuc.num`) so với Contract Information › Monthly limit. "Đẩy hạn mức lên Admin" gọi `update_corporate_contract` (giữ số hợp đồng, ngày hiệu lực, file). Credit Information chỉ hiện để tham khảo, không đổi.
  - **Beautiful** (Điều khoản DN, chỉ thêm phiên bản): kỳ & hoá đơn (chu kỳ 1 tháng / nửa tháng từ mục `kybangke` hoặc `params.kybangke`; ngày chốt, xuất HĐ sau, hạn trả mặc định theo điều khoản đang có), phí dịch vụ (biểu phí `contracts.pricing` → `fees`, phần trăm thành phân số, đ/phòng → `per_room`, đ/vé → `per_ticket`, đ/booking → `per_booking`, xe → `per_trip`), chiết khấu (nhóm → `rebate_groups`). Gửi đủ bộ: dòng phí / nhóm chiết khấu hợp đồng không nêu giữ như phiên bản đang có. Ô "Hiệu lực từ" (mặc định đầu tháng sau, phải sau phiên bản mới nhất).
  - Hạn mức trên Admin khác hợp đồng nhưng đã điều chỉnh có căn cứ: nút "Giữ … đ trên Admin" (`A['sys-keep']`) hỏi căn cứ, lưu `contracts.sys.keepLimit` `{ val, why, by, at }`, ghi lịch sử; cột đổi thành "Giá trị đặt", nhãn "Giữ trên Admin", nút "Về theo hợp đồng" (`A['sys-unkeep']`).
  - Mỗi phần có nhãn Đã khớp / Khác / Sẽ thêm phiên bản; đầu thẻ có nhãn "Admin: đã cấu hình", "Beautiful: chưa khớp hợp đồng" (lưu `sys.snap` để người khác thấy). Đẩy có hộp xác nhận liệt kê thay đổi. Đẩy xong ghi `sys.pushes` (20 lần gần nhất) rồi đọc lại hệ thống; thẻ "Kích hoạt hợp đồng" (`activatePanel`) đọc `sys.snap`.
- 2026-12-18 — Lấy dữ liệu Uts (`utsFetchRaw`) theo **đúng khoảng Từ ngày – Đến ngày** đã chọn (bỏ nới ±7 ngày). Ngày lọc theo "Cách dựng bảng kê" của khách (`cfg.flightBy` / `cfg.hotelBy`), chưa đặt thì theo điều khoản back-office. Tên nguồn ghi rõ khoảng ngày và lọc theo ngày nào.
- 2026-12-18 — **Trang hợp đồng: bảng tham số rộng hết khung, duyệt hàng loạt**
  - Bảng tham số và thẻ phí rộng hết khung; "Bản gốc" nằm trên dạng gọn. Bấm một trang thì mới chia 2 cột để xem trang (cột phải dính khi cuộn), có nút "Đóng trang, mở rộng bảng" (`A.pg` với p=0).
  - Bước duyệt tham số: nút "Duyệt hàng loạt n mục khớp" (có giá trị, agent không gắn cờ hoặc báo khớp, chưa quyết, ô không bị sửa) và "Duyệt n mục lưu ý" (một lý do chung). Thêm nút "Duyệt n mục cần quyết định" (lý do chung bắt buộc, hộp hỏi liệt kê tên các mục). `pdBulk(ct)`, `A['pdec-bulk']`, ghi `pdec[id].bulk = true`.
- 2026-12-18 — **Biểu phí dịch vụ & chiết khấu đi cùng tham số ở bước 1.1 / 1.2**
  - Agent đọc hợp đồng (`A.extract`) điền luôn biểu phí trong cùng lượt đọc trang (mục C của prompt, khoá `pricing`, gộp bằng `prcMerge`: chỉ điền ô trống, phụ lục ghi đè). Lưu vào `contracts.pricing` với `ai: true`; nhãn "Agent điền".
  - Ở bước 1.1 và 1.2, tab đổi thành "Tham số & phí": thẻ phí dịch vụ & chiết khấu nằm ngay dưới bảng tham số, trên nút nộp/duyệt. Tab "Phí & chiết khấu" riêng chỉ còn từ bước cấu hình trở đi.
  - Nộp (`ct-submit`) và Lưu nháp tự lưu phần phí đang sửa (`prcPersist`); chưa có biểu phí thì không cho nộp.
  - Agent duyệt / sàng lọc bước 1.2 (`ct-review`) kiểm cả biểu phí: cờ riêng id `__prc` (block / warn / ok), hiện trong thẻ phí, người duyệt Duyệt / Trả về như một tham số (`pdec.__prc`); cờ block chưa quyết thì không duyệt được; agent sàng lọc trả về kèm "Phí dịch vụ & chiết khấu: …" (`pLabel`).
- 2026-12-18 — Bước 1.1 hợp đồng (tải và kiểm tham số) chạy theo **vai đặt trong workflow** (bước kind `extract`), không còn cố định Kế toán: `ctPrep(wf)` / `ctPrepCode(wf)` dùng cho chuỗi bước, nút tải/nộp/sửa, danh sách chờ, agent đọc hợp đồng và agent điền phí dịch vụ (`prc-ai`), nhãn trả về. Mặc định vẫn là Kế toán nếu workflow không có bước extract.
- 2026-12-18 — **Agent sàng lọc trả về: chỉ Kế toán quyết (Nộp lại, giữ nguyên)**
  - Bỏ nút "Kéo lại / Huỷ trả về của agent" của người duyệt (hợp đồng và bảng kê). Người duyệt chỉ xem trạng thái và đủ lý do (agent trả về vì sao, kế toán giữ nguyên vì sao).
  - Bảng kê: thẻ agent trả về có nút **Nộp lại, giữ nguyên** (`st-keep`, vai Kế toán).
    - Hỏi lý do, nộp lại vào chuỗi duyệt; `gate[vai].v='fwd'` kèm lý do.
    - `gateKeep[vai] = {nRet}`: `gateKept` bỏ qua sàng lọc vai đó cho tới lần trả về sau. Ghi "nộp lại, giữ nguyên" vào lịch sử.
  - Hợp đồng: như mục trước (`ct-submit` khi không sửa giá trị).

- 2026-12-18 — Đổi nút "Kéo lại: đưa về người duyệt / … quyết" thành **"Huỷ trả về của agent, để <vai> tự duyệt"** (có chú thích khi rê chuột); hộp hỏi lý do: "Vì sao bạn tự duyệt thay vì để kế toán sửa?". Áp dụng cho hợp đồng và bảng kê.

- 2026-12-18 — **Nộp lại hợp đồng, giữ nguyên thông tin**
  - Hợp đồng bị agent sàng lọc trả về: thẻ "Bị trả về" có nút **Nộp lại, giữ nguyên** (vai Kế toán) và hướng dẫn ngắn.
  - `ct-submit` khi không sửa giá trị nào: hỏi "Vì sao thông tin đã đúng?". Lưu `gate = {v:'fwd', round: <vòng mới>, note: 'Kế toán giữ nguyên… Lý do: …'}` nên agent không sàng lọc lại; hồ sơ tới thẳng người duyệt kèm lý do. Lịch sử ghi "nộp lại, giữ nguyên".
  - Có sửa tham số thì nộp như thường, agent rà lại.

- 2026-12-18 — **Lý do agent sàng lọc hợp đồng dễ đọc**
  - Prompt duyệt tham số: `note` mỗi cờ là một câu đầy đủ (dưới 35 chữ), nói rõ ở đâu, khác / thiếu thế nào, cần làm gì; có ví dụ đúng / sai.
  - Lý do trả về ghi mỗi tham số một dòng (`• Tham số: lý do`), thẻ hiện xuống dòng (`white-space:pre-line`).

- 2026-12-18 — **Bị trả về chỉ một thẻ**
  - Agent sàng lọc trả về (hợp đồng / bảng kê): chỉ hiện thẻ của agent, tiêu đề "Bị trả về ở bước 1.2 Head of Demand · agent sàng lọc X trả về Kế toán", kèm lý do và nút Kéo lại. Thẻ `retBanner` ẩn khi lần trả về mới nhất là của agent sàng lọc.
  - `stepCode(wf, role)` dùng chung. Hợp đồng do người trả về thì ghi bước của người duyệt tham số (`ctRole`), không còn ghi nhầm "Kế toán".

- 2026-12-18 — **Email khách: một quy tắc quyền cho mọi chỗ**
  - `canContacts(wf)` = người thiết lập / quản trị, người giữ vai trong workflow, hoặc đang đóng vai một vai trò mình làm được (`canAct`). Dùng chung cho: trang hợp đồng (tab Gửi bảng kê), Dataroom, bước Gửi khách của bảng kê (ô Gửi tới / CC / Tiêu đề, lưu email vào hợp đồng). Trước đây trang hợp đồng không cho Kế toán đang đóng vai sửa; bước Gửi khách không cho người thiết lập sửa.
  - Nút gửi email: Kế toán hoặc người thiết lập (khi bảng kê đã duyệt đủ).

- 2026-12-18 — **Bản web gọi Uts MCP qua máy chủ**
  - API mới `api/uts.js`: người đã đăng nhập gửi `{tool, input}`. Chỉ cho 4 công cụ chỉ đọc (`corporate_terms`, `corporate_statement_periods`, `flight_statement`, `hotel_statement`). Máy chủ gọi Uts MCP kiểu Streamable HTTP (initialize → tools/call, đọc được JSON hoặc SSE, giữ `mcp-session-id`) và trả `{payload}`.
  - Biến môi trường Vercel: **`UTS_MCP_URL`** (địa chỉ máy chủ Uts MCP) và **`UTS_MCP_TOKEN`** (khoá Bearer, bỏ trống nếu máy chủ không cần). Thiếu URL thì trang báo "Bản web chưa cấu hình Uts MCP" và hướng dẫn tải file gốc.
  - Shim: `mcp.callTool` với server chứa "uts" chuyển sang `/api/uts`. `vercel.json` thêm `api/uts.js` (60s).
  - Artifact claude.ai không đổi: vẫn dùng connector "Uts MCP" đã khai báo.

- 2026-12-18 — `retBanner` tìm mã bước theo vai trong các chặng (ưu tiên chặng 3 bước duyệt), ghi "Bị trả về ở bước 3.3 CEO". SOP vận hành (kèm ảnh) ở `sop/` trong repo và artifact riêng.

- 2026-12-18 — **Uts MCP khi tạo bảng kê; kỳ linh hoạt; System Assistant + skill hệ thống; agent riêng mỗi người; Trò chuyện (tiêu đề, Trợ lý, dán ảnh); Agents/Skills (lọc workflow, danh sách); skill cập nhật qua diễn giải; trả về ghi rõ bước; kết quả agent dễ đọc; thông tin booking**
  - Uts MCP (`utsCall`, `utsAll`, `utsCorp`, `utsFetchRaw`; connector claude.ai `window.claude.use('mcp')`, tên server thử `Uts MCP` / `Uts_MCP` / …):
    - Tạo bảng kê: chọn khách + **Từ ngày / Đến ngày**. Có nút "Lấy kỳ của khách từ hệ thống" (`corporate_statement_periods`), nhanh theo tháng (cả tháng / đợt 1 / đợt 2), sửa tay được (kỳ 21→20, đợt 1 là 1–14…). Không còn cứng 1–15 / 16–cuối.
    - Ô "Lấy dữ liệu vé máy bay và khách sạn từ hệ thống Uts ngay sau khi tạo".
    - Panel tải file gốc có nút "Lấy dữ liệu vé + khách sạn từ hệ thống Uts". File MISA vẫn tải tay; tải MISA sau khi lấy từ Uts thì lấy lại Uts rồi dựng.
    - `utsCorp`: tìm doanh nghiệp qua `corporate_terms` theo tên công ty của hợp đồng, lưu `ct.cfg.utsCorpId` + `utsTerms` (chu kỳ, ngày bắt đầu, vé theo ngày đặt/ngày bay, khách sạn theo ngày trả phòng/ngày đặt).
    - Lấy `flight_statement` / `hotel_statement` theo điều khoản (±7 ngày), `include_personal: true`. Đổi cột sang đúng tên cột file gốc (`utsFlight`, `utsHotels`): ngày Unix → dd/mm/yyyy giờ VN; "<Chưa cấp số>" → trống; payer → Doanh nghiệp/Cá nhân; khách sạn chỉ giữ tiền ở dòng khách đầu của booking. Đã so một dòng Toshiba T11 với file gốc: khớp.
    - Bản web (Vercel) chưa có cầu nối MCP: nút báo dùng bản claude.ai hoặc tải file gốc.
  - System Assistant:
    - `skills-pack.json` (2026-12-20) thêm 2 skill "Hướng dẫn dùng hệ thống" (theo vai) và "Logic kiểm và chạy của hệ thống" (file gốc → bảng kê, máy kiểm, quy tắc cứng, phí, thay đổi của kế toán, agent và người, quyền).
    - `sk-import` tạo agent chung `agents/xpsystemassistant` (shared, system) dùng 2 skill này. `PACK_VERSION` 2026-12-20 để tự nhập.
  - Agent riêng: `ensurePersonalAgent` tạo `agents/pa-<uid>` "Agent của <tên>" (personal) cho mỗi người khi vào lần đầu.
    - Trang Nhận vai trò chỉ cho chọn agent của mình (hoặc tạo mới), không chọn agent dùng chung của quy trình.
  - Trò chuyện:
    - Mục "Trợ lý" luôn ở đầu cột trái (`chatPins`): System Assistant, agent riêng, agent các vai.
    - Tiêu đề cuộc chat do AI đặt 3–7 từ nêu chủ đề (`chatTitle`, lưu `chats.title`, tạm thời "Hỏi về bảng kê …" / "Trò chuyện với …"). Trao đổi bảng kê ghi "Trao đổi · Bảng kê X" + số tin.
    - Dán ảnh (Ctrl+V) hoặc kéo thả file vào ô chat để đính kèm.
  - Agents & Skills: lọc theo workflow (`agInWf`, `skInWf`); xem dạng Danh sách (mặc định, `agTable`/`skTable`) hoặc Thẻ.
  - Cập nhật skill từ ý người dùng:
    - Đề xuất vào skill chung (`offerSkillNote`): bước 1 agent diễn giải thành quy tắc đúng nghiệp vụ, bước 2 người sửa/xác nhận rồi mới gửi.
    - Công cụ chat `de_xuat_sua_skill` bắt buộc `dien_giai`; thẻ hiện "Agent hiểu ý bạn và sẽ ghi vào skill" + nút "Đúng ý, áp dụng".
  - Bị trả về (bảng kê, hợp đồng): `retBanner` ghi rõ bước (mã + vai), ai trả về (người/agent), lúc nào, lý do.
  - Kết quả agent:
    - Kết luận hiện đủ câu, không cắt.
    - Phần agent tự hỏi agent khác tách khung riêng (`rv.ask`). Bỏ mã kỹ thuật trong dấu `. Agent trả lời bằng lời thường, không dùng tên quy tắc / biến.
  - Chi tiết bảng kê:
    - Thêm cột Mã giao dịch.
    - Mở dòng hiện "Thông tin booking (file gốc)" (`bookingInfo`): trạng thái, mã, đơn giá, thành tiền, VAT, phí, chiết khấu, người thanh toán, hoá đơn…
    - Mục máy kiểm trên dòng có nút ngay sau nội dung.

- 2026-12-18 — **Chi tiết bảng kê: nội dung máy kiểm trên từng dòng; nút Loại cạnh Sửa dòng**
  - Cột "Máy kiểm" ghi tên lỗi / cảnh báo (không chỉ nhãn), rộng tối thiểu 240px.
  - Mở dòng: từng mục máy kiểm kèm lý do cụ thể của dòng (`r.why`) và nút ngay sau nội dung: lỗi → "Giữ kèm lý do"; cảnh báo → "Xác nhận đã xem" (cả nhóm).
  - Nút "Loại dòng" / "Bỏ loại" chuyển xuống cạnh "Sửa dòng"; cột cuối chỉ còn nhãn trạng thái.

- 2026-12-18 — **Xử lý hàng loạt máy kiểm; bỏ thẻ Máy kiểm riêng**
  - Khung Nộp:
    - Mục cảnh báo có nút "Xác nhận đã xem tất cả (n nhóm)" (`ack-all`).
    - Mỗi nhóm lỗi khi mở có "Loại tất cả" / "Giữ tất cả" cho các dòng còn lại, ghi lý do một lần (`ck-bulk`, lưu một lần, tính lại tổng).
  - Bỏ thẻ "Máy kiểm" ở tab Kiểm tra: kế toán xử lý trong khung Nộp; người duyệt xem qua bộ lọc máy kiểm và cột Máy kiểm ở Chi tiết bảng kê. Thẻ Agent rà soát chiếm trọn chiều rộng.

- 2026-12-18 — Đổi tab trong cùng một bảng kê / workflow / hợp đồng / agent / skill / bước thiết lập (cùng `route()[0..1]`) không cuộn lên đầu trang nữa; sang trang khác mới cuộn lên đầu (`lastPage` trong `hashchange`).

- 2026-12-18 — Mục máy kiểm "không chặn nộp" trong khung Nộp có link "Bật bắt buộc" (người thiết lập) tới `#setup-<wf>-5`: Thiết lập › Quy tắc cứng.

- 2026-12-18 — **Máy kiểm luôn có trong khung Nộp; lọc theo mục máy kiểm ở Chi tiết bảng kê**
  - Khung Nộp: workflow tắt cả hai quy tắc cứng "xử lý lỗi" và "xác nhận cảnh báo" thì vẫn có mục "Máy kiểm: n nhóm lỗi, m nhóm cảnh báo · không chặn nộp", mở sẵn với từng nhóm (loại/giữ, xác nhận).
  - `ckGroup`: một hàng không xuống dòng (nhãn co giãn, số dòng và nút cố định), sửa lỗi nút "Xem dòng" rớt dòng.
  - Chi tiết bảng kê (Vé máy bay / Khách sạn):
    - Thanh "Lọc" dạng nút (`A.lf`, `S.draft['lf-'+kind]`): Tất cả · Khác file gốc · từng mục máy kiểm có dòng ở loại này ("Lỗi n · tên mục", "Cảnh báo n · tên mục").
    - Thêm cột "Máy kiểm" ghi các mục dòng đó dính; rê chuột xem tên mục.
    - Thay ô tick "Chỉ dòng khác file gốc".

- 2026-12-18 — **Mô tả ngắn từng thẻ ở tab Kiểm tra, theo vai**
  - `HINTS` + `hintOf(k, s)` cho các thẻ: Máy kiểm, Agent rà soát, Đối chiếu file gốc → bảng kê, Phí dịch vụ & chiết khấu, Kế toán đã thay đổi. Mỗi thẻ có hai dòng: thẻ để làm gì, và vai đang làm cần làm gì. Ba nhóm vai: Kế toán / người duyệt (CAO, CEO, vai tuỳ biến) / người chỉ xem. CSS `.hint`.
  - Khung Nộp: mục lỗi và mục cảnh báo có một dòng giải thích máy kiểm (quy tắc tự động, không dùng AI) và việc cần làm.

- 2026-12-18 — **Khung Nộp rõ ràng: máy kiểm vào từng bước; nút tải về / tải lên rõ; "raw" → "file gốc"**
  - Máy kiểm (`ckGroup`, `ckList`) nằm ngay trong khung Nộp của kế toán:
    - Mục "Xử lý n dòng lỗi" liệt kê từng nhóm lỗi, nút "Xử lý từng dòng" mở dòng với Loại / Giữ tại chỗ.
    - Mục "Xác nhận đã xem n nhóm cảnh báo" có nút "Xác nhận đã xem" từng nhóm.
    - Mục đã xong thu gọn. Thẻ Máy kiểm ở tab Kiểm tra chỉ để xem lại.
  - Mục "Agent thay đổi gì so với file gốc?" chia 3 dòng:
    - Sửa ngay trên trang: Xem và sửa từng dòng.
    - Hoặc sửa bằng Excel: ⬇ Tải bảng kê về → ⬆ Tải lên bảng kê đã sửa.
    - File gốc bị sai?: ⬆ Tải lên lại file gốc.
    - Bỏ nút "Tải lại raw" trùng ở chân khung.
  - Đổi chữ "raw" ở giao diện thành "file gốc" (file xuất từ hệ thống vé, khách sạn); prompt agent giữ nguyên.

- 2026-12-18 — **Dễ tìm chỗ kế toán sửa bảng kê**
  - Bảng kê ở bước Kế toán (nháp / bị trả về) mà người xem có quyền Kế toán nhưng đang ở vai khác: hiện dòng báo kèm nút "Làm với vai Kế toán" (`as-kt` → `pvSet('role','ketoan')`), mở đúng khung Nộp có các nút sửa.
  - Thẻ "Kế toán đã thay đổi so với raw" luôn hiện ở tab Kiểm tra cho các vai khác; chưa có thay đổi thì ghi "Chưa có".

- 2026-12-18 — **Khung chat: ô nhắn luôn ở đáy màn hình, chỉ phần tin nhắn cuộn**
  - Trò chuyện (chat với agent, nhóm, chat bảng kê/hợp đồng, Trao đổi bảng kê): cột chính `.chatmain` cao đúng màn hình (`100vh − 48px`). Khung chat `[data-cc]` co giãn, phần tin nhắn (`.chatbody` / `.talkbody`) cuộn bên trong, ô nhắn cố định ở đáy. `body.chatroute` bớt lề dưới.
  - `afterRender`: `#dm-body`, `#th-body` tự xuống cuối khi có tin mới hoặc đang ở cuối; đang kéo lên đọc thì giữ chỗ (`S.cbPos`).

- 2026-12-18 — **Kế toán sửa bảng kê trên giao diện / bằng Excel; so với raw ban đầu; gọn giao diện**
  - Kế toán sửa trên giao diện (`s.edits`, áp trong `stState` qua `applyEdits`; raw gốc giữ ở `S.lines`, `X.L0`):
    - "Đưa lại" dòng agent loại khi dựng (`row-restore`/`row-unrestore`, `edits.restore['xf3']`).
    - "Sửa dòng" (`row-edit`: tên, phòng ban, hành trình/khách sạn, số vé, hoá đơn, ghi chú, thành tiền; bắt buộc lý do; `edits.rows['f0'].f`).
    - "Về đúng như raw" (`row-raw`).
    - Tổng tính lại khi lưu. Dòng đưa lại cũng vào file bảng kê (template dùng `L.fullF` đã áp sửa).
  - Raw ban đầu: lần dựng đầu lưu `stlines` kind `BF`/`BH` (raw trong kỳ, gồm dòng bị loại). Không xoá khi tải raw đã sửa hay dựng lại. `rawChange()` so khoá (số vé/mã + tên + ngày) → thêm/bớt/đổi tiền.
  - Bản Excel kế toán tự sửa (`onManualFile`, input `data-mfile`):
    - Lưu asset ở `s.manualFile` {assetId, name, n, diff}. So từng ô với bản hệ thống (`buildFile(..., {system:true})`).
    - `buildFile` dùng file này để tải về và gửi khách (bỏ sheet nội bộ khi gửi). Sửa trên giao diện hoặc tải lại raw thì bỏ file này (`mf-drop` bỏ tay).
  - Một chỗ cho kế toán: khung Nộp có mục "Thay đổi so với raw" (`changesCard(s, X, true)`):
    - Số dòng agent loại / đã đưa lại / đã sửa, raw tải lại khác raw ban đầu, bản Excel tự sửa.
    - Nút "Rà và sửa từng dòng" (mở Chi tiết bảng kê, lọc dòng khác raw), "Tải raw đã sửa", "Tải bảng kê Excel đã sửa".
    - Bị trả về thì sửa tại chỗ rồi nộp lại như cũ.
  - Cấp duyệt: tab Kiểm tra có thẻ "Kế toán đã thay đổi so với raw". Agent rà soát nhận thêm `ktChangesTxt` (sửa, đưa lại, raw tải lại, bản Excel) để kiểm căn cứ.
  - Gọn giao diện:
    - Hợp đồng chia tab Tham số / Phí & chiết khấu / Gửi bảng kê / Lịch sử (`ctt`). Bảng tham số và trang PDF cuộn trong khung.
    - Agent chia tab Tổng quan / Cấu hình / Hiệu quả (`agt`).
    - Khung Nộp: mục đã xong thu thành một dòng (`gateItem` 4 tham số).
    - Khung xem email cao theo màn hình. Thanh các bước một hàng. Trao đổi trong Trò chuyện không lồng thẻ (`vStTalk(s, true)`).

- 2026-12-17 — **Thanh các bước của bảng kê gọn một hàng**
  - Mỗi ô 3 dòng một hàng chữ (tên bước · người + giờ · agent), cắt "…" khi dài, rê chuột xem đủ (`title`). Email chỉ giữ phần trước @, giờ bỏ năm. "Agent của CAO" → "Agent CAO".
  - CSS `.chain`: không xuống dòng, ô co đều (`flex:1 1 0; min-width:96px`), cuộn ngang nếu màn hình hẹp.

- 2026-12-17 — **Trao đổi & lịch sử gọn trong một màn hình**
  - Dòng thời gian của tab Trao đổi & lịch sử (cả khi mở trong Trò chuyện) nằm trong khung cuộn `.talkbody` (cao tối đa màn hình − 330px, tối thiểu 280px). Ô bình luận luôn ở đáy khung.
  - `afterRender`: mở lần đầu hoặc có tin mới thì cuộn xuống cuối; còn lại giữ chỗ đang đọc (`S.tbPos`).

- 2026-12-17 — **Lưu và xem từng dòng raw bị loại khi dựng (chỉ trên giao diện)**
  - `core.js` `C.select`: ghi `R.exRows` [{reason, o}] cho mỗi dòng bị loại (trạng thái, quy tắc loại, nhóm hoàn bù trừ 0).
  - `agentBuild` lưu thêm `exF`/`exH` (dòng raw + `__lyDo`) vào `stlines` kind `XF`/`XH`. `loadLines` đọc vào `L.exF`/`L.exH`, cờ `L.hasEx`.
  - Tab Chi tiết bảng kê (Vé máy bay / Khách sạn): khung "n dòng raw bị loại theo quy tắc khi dựng" có nút "Xem từng dòng", lọc theo lý do, bảng gồm lý do và các cột raw.
  - KHÔNG đưa vào file bảng kê tải về hay gửi khách: export và mẫu chỉ dùng `L.flights`/`L.hotels`.
  - Bảng kê dựng trước bản này chưa có danh sách: tải lại raw và dựng lại.

- 2026-12-17 — **"Xem như" hiện đủ người**
  - `pvPeople` trước đây bỏ người chỉ có email trong vai trò (mời bằng email). Nay ghép email với tài khoản (`hdbkOrg.list`, `S.prof`) để lấy id và tên; không có tài khoản thì vẫn hiện theo email (id `e:<email>`, `inRole` khớp theo email). Gộp trùng người giữ nhiều vai trò.
  - Shim: quản trị tải danh sách tài khoản ngay khi vào trang.

- 2026-12-17 — **Trò chuyện nhóm theo workflow; Trao đổi bảng kê mở ngay trong Trò chuyện**
  - Cột trái Trò chuyện nhóm theo workflow / dự án / Chung (thay cho nhóm theo thời gian), mục ghim lên đầu, mỗi nhóm có biểu tượng và số cuộc. Ô tìm tìm được cả theo tên workflow. Bỏ ô lọc dự án.
  - Trao đổi trên bảng kê: route mới `#chat-tr-<sid>` hiện `vStTalk` trong khung chat (kèm nút Mở bảng kê, menu ⋯), không còn nhảy sang trang bảng kê.
  - Nhãn tiếng Việt cho công cụ `de_xuat_quy_tac`, `nut_thao_tac`.
  - Đã chạy thử (dữ liệu giả): agent đề xuất sửa skill → Áp dụng ra phiên bản mới; đề xuất quy tắc → thêm vào nguyên tắc mềm; nút thao tác; đính kèm ảnh gửi kèm cho agent.

- 2026-12-17 — **Tab "Chi tiết bảng kê" gộp Vé máy bay / Khách sạn / Theo phòng ban; so sánh từng dòng với raw**
  - Thanh tab bảng kê: Kiểm tra & agent · Chi tiết bảng kê · Trao đổi & lịch sử · Gửi khách & phản hồi. `STABS` còn 4 mục; `DTABS` = 3 mục con. Route cũ `-ve`, `-phong`, `-phongban` giữ nguyên.
  - `rowDiff()` so từng dòng bảng kê với dòng raw gốc (`L.fullF`/`L.fullH`):
    - Dòng bị loại tay.
    - Cột hiển thị khác raw, ví dụ Tổng thành tiền lấy theo cột tiền của kế hoạch dựng.
    - Phí dịch vụ trên raw (`Tổng phí dịch vụ`) khác phí theo hợp đồng của dòng đó. `pricingCalc` trả thêm `rowFee` {id: {fee, rule}}.
  - Bảng chi tiết:
    - Cột "So với raw" đứng ngay sau số dòng. Dòng khác raw tô vàng (`tr.diffrow`), ô khác đậm hơn (`diffcell`).
    - Bấm dòng mở bảng Raw (trước) / Bảng kê (sau) / Vì sao. Ô "Chỉ dòng khác raw (n)" (`A.ld`) lọc nhanh.
    - Dòng raw bị loại theo quy tắc khi dựng (không có trong bảng kê) báo ở đầu, kèm link sang thẻ Đối chiếu raw → final.

- 2026-12-17 — **Xem như người cụ thể; Trò chuyện kiểu claude.ai; Agents & Skills một mục; Agent và người; giới thiệu workflow; xoá skill/agent; gộp Thành viên; Dataroom gộp hợp đồng chép; bấm dòng mở thẳng**
  - Ô "Đang xem như" (`pvSwitch`, `pvOpen`, `pvSet`), cho người thiết lập:
    - Có tìm kiếm, gồm Người thiết lập (bạn), Vai trò chung (trùng tên thì ghi kèm workflow) và Người cụ thể (`pvPeople`).
    - Chọn một người: `S.asUid`/`S.asEmail` (lưu `hdbk-as`). `viewMe()` thay `S.me` trong `inRole`, `myAgents`; `personAdmin()`, `wfVisible`, `myRoles` theo người đó; `visApply()` chạy lại.
    - Thao tác vẫn ghi tên người thật.
  - Trò chuyện:
    - Mỗi cuộc chat (kể cả cuộc cũ trong `past`) là một dòng, đặt tên theo câu hỏi đầu, nhóm theo Đã ghim / Hôm nay / 7 ngày / 30 ngày / Cũ hơn.
    - Lọc theo dự án bằng một ô chọn. Bỏ chip loại, bỏ nút đồng hồ, bỏ tiêu đề trang.
    - Ghim và xếp dự án vào menu ⋯ (`chatMenu`). Chat mới là một danh sách agent có tìm kiếm cộng "Nhóm mới" (`chatNewPick`). `ch-go` mở cuộc cũ.
  - Agents & Skills: gộp thành một mục menu, hai tab con (`asTabs`).
  - Agent và người (`agMark`, `ctAgMark`, `agDecisions`, `agreeCard`):
    - Khi người duyệt hoặc trả về bảng kê/hợp đồng, ghi kèm kết luận agent lúc đó (`agentVerdict`). Dữ liệu cũ suy ra từ `againstAgent`/`quick`.
    - Thẻ hiện tỷ lệ cùng ý, Agent Đạt → người trả về, Agent trả về → người duyệt, theo vai trò, và các lần khác ý kèm lý do. Đặt ở Tổng quan workflow và Tổng quan (quản trị).
  - Giới thiệu workflow (`introCard`, `introMake`):
    - AI viết mục đích, ai làm gì (tên, vai trò, agent), việc chạy thế nào. Lưu `wf.intro`; tự viết lại khi người hoặc vai trò đổi (`introSig`).
    - Hiện ở trang Nhận vai trò, đầu nhóm chat workflow và Tổng quan workflow. Nhận vai trò thì nhóm chat báo chào mừng.
  - Xoá skill (`sk-del`, gỡ khỏi agent) và xoá agent (`ag-del`, gỡ khỏi vai trò và nhóm). Chỉ người thiết lập hoặc người phụ trách.
  - Thành viên:
    - Bảng tài khoản của shim gộp vào bảng Thành viên. Shim lộ `window.hdbkOrg` (list, isAdmin, resend, setAdmin, update, del) và phát sự kiện `hdbk-org`.
    - Cột Trạng thái có Chờ đăng nhập / Quản trị. Khung chi tiết có thao tác tài khoản. Ô mời người thu gọn.
  - Dataroom: hợp đồng chép (`copiedFrom`) gộp một dòng, ghi các workflow đang dùng (`ctGroup`).
  - Bấm một dòng bảng kê (tab Bảng kê theo khách) hoặc hợp đồng (Dataroom) mở thẳng trang chi tiết, không còn khung xổ bên phải.

- 2026-12-17 — **Đóng vai = giao diện thật của vai trò; Bảng việc; Trò chuyện hợp nhất (lịch sử chat, nhóm workflow, chat mới, đính kèm)**
  - Đóng vai: người thiết lập chọn vai trò khác ở "Đang làm với vai trò" thì menu, nút, trang y như người giữ vai trò đó thấy.
    - `realAdmin()` = quyền thật; `isAdmin()` = quyền hiển thị, trả false khi `S.pv`. `applyPv()` đặt `S.pv` và `S.owner`, thêm class `asrole` vào body.
    - `canAct`, `wfVisible`, `myRoles` dùng `realAdmin`, nên vẫn đóng vai và thao tác được; thao tác ghi đúng tên người làm.
    - Trang chỉ của quản trị (`PV_BLOCK`: home, members, log, setup, mailcfg) tự chuyển về `#chat-viec`. Nút "Về giao diện Người thiết lập" (`pv-exit`).
    - Shim: ẩn mục "Cấu hình email" khi body có class `asrole`.
  - Bảng việc (`#chat-viec`, `vBoard` → `vMyWork` + `boardCard`):
    - Việc hệ thống giao (Cần bạn xử lý) cộng thẻ "Việc ghi lại" dạng 3 cột Cần làm / Đang làm / Xong.
    - Collection `todos` {uid, t, status, at, src:{k, key, at, label}}. Nút "+ Việc" dưới tin nhắn agent ghi lại một việc, liên kết về cuộc chat.
    - Quản trị có tab Của tôi / Cả nhóm.
  - Trò chuyện hợp nhất:
    - Mọi chat (bảng kê, hợp đồng, agent, nhóm) liệt kê ở cột trái, có lọc loại, thư mục dự án, ghim và tìm.
    - `#chat-c-<key>` mở chat bảng kê/hợp đồng ngay trong Trò chuyện.
    - Đồng hồ xem lại chat cũ (`past`, tối đa 20) và nút "Cuộc mới".
    - Nhóm `wfg-<wfId>` tự tạo cho mỗi workflow đang chạy. Route ghép lại id có dấu "-".
    - Chat mới chọn loại: agent của tôi, agent người khác, hỏi chung, nhóm.
    - Đính kèm ảnh, Excel, PDF, văn bản. Agent đề xuất sửa skill hoặc quy tắc kèm nút thao tác (`genTools`/`genCard`).

- 2026-12-17 — **Đối chiếu raw → bảng kê final; phân quyền xem workflow; Skills cho người dùng; agent nhiều workflow**
  - Thẻ "Đối chiếu raw → bảng kê final" (`reconCard`) ở đầu tab Kiểm tra & agent, theo từng dịch vụ:
    - Raw của khách trong kỳ (số dòng, tiền).
    - Trừ từng nhóm dòng agent loại theo quy tắc hợp đồng / hồ sơ khách (lý do, số dòng, tiền, mã ví dụ, nút Hỏi agent).
    - Trừ dòng người loại tay.
    - Ra bảng kê final, gắn nhãn Khớp hoặc Lệch.
    - Kèm phí dịch vụ và chiết khấu theo hợp đồng, và kết quả khớp hoá đơn MISA.
    - Số lấy từ `build.summary`.
  - Phân quyền xem:
    - `S._wfs`/`_cts`/`_sts` là bản đủ. `S.wfs`/`cts`/`sts` chỉ còn workflow mình thiết lập hoặc giữ vai trò (`wfVisible`), cùng hợp đồng và bảng kê của chúng.
    - Chủ tổ chức vẫn thấy hết.
    - Người chưa ở workflow nào thấy thông báo "Bạn chưa được thêm vào workflow nào".
  - Skills cho người dùng:
    - Menu người dùng có Skills, lọc mặc định "Agent của tôi dùng".
    - `canSkill(k)` cho sửa skill mà agent của mình đang dùng, lưu thẳng phiên bản mới, không cần duyệt.
  - Agent gắn ở nhiều workflow: `agentUses`/`agWf` xếp workflow đang chạy và kích hoạt gần nhất lên trước. Danh sách Trợ lý hiện đủ mọi workflow, không chỉ workflow đầu.

- 2026-12-17 — **Phí kỳ này khớp tuyệt đối số bảng kê (bỏ lệch 1 đ)**
  - `pricingCalc` tính từng dòng và làm tròn từng dòng đúng công thức mẫu bảng kê:
    - Phí %: phí chưa VAT = ROUND(Thành tiền chưa VAT × %), VAT phí = ROUND(phí × VAT%).
    - Phí số tiền: mức × số lượng × số chiều; phí chưa VAT = ROUND(mức × chiều / (1+VAT)) × số lượng.
  - Bỏ cột "Phí trên raw". Back-office không làm tròn từng dòng nên có thể lệch 1 đ.
  - Chỉ cảnh báo "Cấu hình phí khác back-office" khi lệch quá phần làm tròn (hơn 1 đ mỗi dòng).

- 2026-12-17 — **Thẻ "Phí dịch vụ & chiết khấu kỳ này" khớp bảng kê (Toshiba T11)**
  - Giá trị dịch vụ lấy trước phí, từ raw `Thành tiền` qua `L.fullF`/`L.fullH`. Nếu thiếu thì lấy `Tổng thành tiền − Tổng phí dịch vụ`. Trước đây lấy `Tổng thành tiền` (đã gồm phí) nên phí % bị tính trên cả phí.
  - Áp dụng cho cả chi tiêu ở nhóm chiết khấu.
  - Phí vé "theo từng vé" tính mỗi chiều bay: vé khứ hồi (tên có "khứ hồi" hoặc có Ngày về) tính 2 lần, giống back-office. Nhãn mức đổi thành "đ/vé/chiều".
  - Thêm cột "Phí trên raw" (tổng `Tổng phí dịch vụ` back-office đã tính, bảng kê gửi khách dùng số này) và nhãn "Lệch" khi biểu khác raw.
  - Kiểm bằng raw Toshiba T11, theo biểu ra đúng số raw:
    - KS nội địa: 1% × 129.489.345 = 1.294.893.
    - Vé nội địa: 69 khứ hồi × 40.000 + 38 một chiều × 20.000 = 3.520.000.

- 2026-12-17 — **Lấy hợp đồng đã kích hoạt từ workflow khác (ví dụ từ workflow test sang workflow chính thức)**
  - Nút "Lấy hợp đồng từ workflow khác":
    - Luôn có ở tab Hợp đồng.
    - Có ở đầu trang workflow khi workflow chưa có hợp đồng.
    - Chỉ người thiết lập hoặc chủ tổ chức dùng được, và workflow phải đang chạy.
  - Danh sách lấy từ hợp đồng `status: 'active'` ở các workflow khác.
  - Chép thành bản mới với `wf` của workflow đích, giữ `status: 'active'`, tham số, cfg, pricing, contacts và `files`/`assetId` (dùng chung tệp trong kho).
  - Bản chép ghi thêm `copiedFrom`, `copiedFromWf`, `copiedAt`, `copiedBy`, và lịch sử "lấy từ workflow khác". Bỏ `gate`, `gateLock`, `gateN`.
  - Hợp đồng đã lấy rồi thì không chọn lại được (đánh dấu "Đã lấy").
  - Bản gốc và các bảng kê ở workflow cũ giữ nguyên. Bảng kê ở workflow mới tính "kỳ trước" theo hợp đồng mới, nên không thấy bảng kê đã làm ở workflow test.

- 2026-12-16 — **Chọn "Cách duyệt" cho mọi bước duyệt, mọi vai trò**
  - Trang Tuỳ biến: ô Cách duyệt (Không dùng agent / Một bước / Hai bước) hiện ở mọi bước duyệt, kể cả bước gán Kế toán và bước 1.2 Duyệt tham số. Bước làm việc (1.1, 2.x, 3.1, gửi khách) hiện ghi chú: agent theo Chế độ, Cách duyệt chỉ có ở bước duyệt.
  - Chặng 3: bỏ loại trừ Kế toán trong `splitStep`, chuỗi bước bảng kê và hình bước (bước duyệt gán Kế toán tách được agent → người).
  - Bước 1.2 (`kind: 'ctreview'`), đọc qua `ctSplit(wf)`:
    - `khong`: ẩn nút agent, không bắt agent so trước (`ctAgent` trả null).
    - `gop`: như cũ.
    - `tach`: mở hợp đồng đang chờ duyệt thì agent tự so (một lần mỗi lượt nộp). `review.round = ctRound(ct)`. Chưa có kết luận của lượt này (`ctRvFresh`) thì chưa duyệt được.
  - Thẻ "Agent trong quy trình" (trang workflow): bước 1.2 và bước duyệt của Kế toán cũng chọn được cách tham gia.

- 2026-12-16 — **Phí dịch vụ & chiết khấu theo khách: làm lại theo cấu trúc Điều khoản DN của back-office**
  - `contracts/<id>.pricing` chuyển sang `v: 2`. Bản cũ (v1) tự đổi khi đọc (`prcNorm`): `vmb_qt` thành cả `vmb_sea` và `vmb_euro`; `rebate` thành `groups`.
    - `fees.{ks_nd, ks_qt, vmb_nd, vmb_sea, vmb_euro, xe}` = `{unit: 'pct'|'vnd', val, vat, basis?}`.
      - Phí **đã gồm VAT**; giao diện hiện thêm cột "Chưa VAT".
      - `basis` chỉ dùng cho vé máy bay tính theo đ: `ticket` (theo từng vé) hoặc `booking` (cho cả booking).
      - Khách sạn tính theo đ là đ/phòng; xe là đ/chuyến.
      - Dịch vụ không có trong `fees` nghĩa là chưa cấu hình, phí tính 0. Không thu phí thì lưu `val: 0`.
    - `groups[]` = `{svcs: ['ks'|'vmb'|'xe'], none, vatNd, vatQt, tiers: [{from, rate}]}`.
      - Mỗi dịch vụ chỉ ở một nhóm.
      - Mốc là tổng chi tiêu trong một kỳ bảng kê của các dịch vụ trong nhóm. Áp bậc cao nhất đạt được; chiết khấu = chi tiêu nhóm × rate%.
      - `none` nghĩa là ghi rõ 0%.
  - **Giao diện**:
    - Bảng phí có 3 cột chính: Dịch vụ, Áp dụng cho (KS nội địa/quốc tế; vé nội địa, Đông Nam Á – Đông Bắc Á, Âu – Úc – Mỹ – Canada; xe mọi chuyến), Phí (ô số + nút % / đ, kèm radio cách tính).
    - Ngoài ra có cột VAT phí và Chưa VAT.
    - Chiết khấu theo nhóm: chọn dịch vụ bằng chip (dịch vụ đã ở nhóm khác thì khoá), VAT chiết khấu nội địa/quốc tế, bảng bậc có cột "Đến (tự tính)". Có các nút Thêm bậc / Xoá / Không chiết khấu / Thêm nhóm / Xoá nhóm.
  - **Tính trong bảng kê** (thẻ ở tab Kiểm tra):
    - Vé quốc tế tính theo mức Đông Nam Á – Đông Bắc Á, giống back-office hiện tại (`corporate_pricing`: mọi vé quốc tế dùng `sea_nea`).
    - Bảng kê chưa có dòng xe nên xe chỉ lưu cấu hình.
  - Agent đọc lại hợp đồng trả JSON theo cấu trúc mới (`PRC_JSON`) và chỉ điền ô trống; riêng phụ lục thì ghi đè.

- 2026-12-16 — **Bản chạy thực tế: bỏ khối "Bản chạy thử (POC)", cho đổi tên workflow** (artifact 1797400703-2576 và bản sau)
  - Thanh bên bỏ khối tên công ty + "Bản chạy thử (POC)" (`.orgsw`). Các chữ "bản chạy thử" trên giao diện đổi thành câu trung tính:
    - "Chưa hỗ trợ"
    - "Chưa nối hệ thống tính giá"
    - bỏ câu "Bản chạy thử không tự gửi email" ở hộp gửi thủ công
    - bỏ "để chạy thử" ở ô chọn vai trò
  - **Đổi tên workflow**: nút "Đổi tên" cạnh tên ở đầu trang workflow và đầu trang thiết lập.
    - Chỉ người thiết lập workflow (hoặc chủ tổ chức) thấy nút.
    - Hộp đổi tên gộp khoảng trắng thừa và chặn trùng tên với workflow khác.
    - Lưu `workflows/<id>.name` và ghi nhật ký "đổi tên workflow" (cũ → mới).
    - Hợp đồng, bảng kê và người giữ nguyên vì chúng nối theo id; server không dựa vào tên.
  - Tiêu đề artifact và `<title>` vẫn là "Hợp đồng & Bảng kê · POC" (chưa đổi).

- 2026-12-16 — **Nút Mời ở tab Người & agent gửi lại được lời mời** (sửa `A['wf-invite']` trong `app.js`, làm theo đề xuất ngày 15/12 bên dưới):
  - Chọn người hoặc nhập email đã có ở vai trò (khớp theo `uid`, theo email, hoặc email của tài khoản) mà chưa nhận vai trò → ghi `invitedAt: nowISO()`, `by: S.me.id` vào dòng người đó thay vì báo "Email này đã ở vai trò"; nhật ký "gửi lại lời mời"; người có `uid` nhận thêm thông báo `moi_vai_tro`. Bản web thấy `invitedAt` đổi thì gửi lại email mời.
  - Người đã nhận vai trò: hiện mờ trong danh sách, báo "đã nhận vai trò này", không gửi.
  - Mời người mới cũng ghi `invitedAt` và `by`, nên email mời ghi đúng tên người mời. Danh sách "Thành viên đã có" nay hiện cả người đã ở vai trò (kèm nhãn "đã ở vai trò, gửi lại lời mời").

- 2026-12-16 — **Bản web: email theo bước duyệt** (không sửa artifact). `notify(roleUids(...))` của app chỉ tới người có `uid` trong vai trò, nên người được thêm bằng email (đa số người duyệt hiện nay) không nhận thông báo và không nhận email. Worker thông báo của bản web tự theo dõi hồ sơ, mỗi phút:
  - bảng kê `submitted` / `cao_ok` / `hod_ok` / `review` → mọi người của vai trò ở bước đó (dòng `uid` hoặc `email`); `returned` → Kế toán;
  - hợp đồng `submitted` → vai trò của bước `ctreview` (mặc định Head of Demand); `returned` → Kế toán.
  - Mỗi (loại, hồ sơ, vai trò, lượt tới bước, người nhận) một thư; gom nhiều hồ sơ của một người vào một thư. Thư nêu quy trình và ngày kích hoạt, bước, vai trò, hạn SLA, tổng tiền, người chuyển tới, kết luận agent duyệt trước (bước Hai bước chờ agent xong, tối đa 10 phút), lý do trả về, link `#st-…` / `#ct-…`.
  - Bỏ qua người vừa thao tác và người tắt loại email đó (`prefs/<uid>.email.cho_duyet`, `tra_ve`). `notifs` chờ duyệt / trả về có `sid` hoặc `ctid` không gửi email thêm (tránh trùng).
  - **Gợi ý cho app, chưa làm:** `roleUids` có thể trả thêm người được thêm bằng email đã có tài khoản (so `S.prof[*].email`), để họ cũng thấy thông báo trong Việc của tôi, không chỉ nhận email.

- 2026-12-16 — **Thanh bên thu gọn / mở rộng** (artifact 1797386901-ceeb)
  - Nút ở góc logo (`data-a="side-tg"`) bật lớp `.app.mini`: thanh bên còn 72px, chỉ hiện biểu tượng (rê chuột thấy tên mục), số việc thành chấm đỏ nhỏ, ẩn chọn vai trò và tên người.
  - Trạng thái nhớ trong `localStorage['hdbk-side-min']`. Trên màn hình ≤760px không có nút, thanh bên giữ như cũ.
  - Bản web: mục "Cấu hình email" do `static/claude-shim.js` thêm vào thanh bên vẫn ẩn chữ đúng khi thu gọn (chữ là text node, CSS `font-size:0`); shim có thêm `title` cho mục này.

- 2026-12-16 — **Biểu phí dịch vụ & bậc chiết khấu theo từng khách** (artifact 1797386635-cb66)
  - Trang hợp đồng có thẻ mới "Biểu phí dịch vụ & bậc chiết khấu của khách", lưu ở `contracts/<id>.pricing`. Mẫu dữ liệu giống Điều khoản DN trên back-office (`corporate_pricing`):
    - `fees.{ks_nd,ks_qt,vmb_nd,vmb_qt}` = `{unit: 'pct'|'unit'|'booking', val, vat, incl, off}`. `unit` là đ/phòng·đêm (khách sạn) hoặc đ/vé tức khách·chiều (vé máy bay). `incl` nghĩa là phí đã gồm trong giá. `off` nghĩa là khách không dùng dịch vụ đó.
    - `rebate` = `{pool: 'separate'|'combined', vat, ks: [{from, unit, val}], vmb: [...]}`. `from` là doanh số trong kỳ bảng kê mà bậc bắt đầu. Bậc chiết khấu tính theo % hoặc theo số tiền (`unit`, `booking`, `period` là đ/kỳ). Mỗi kỳ áp bậc cao nhất đạt được.
    - `note`, `at`, `by`.
  - **Ai sửa được**: kế toán, quản trị, người duyệt hợp đồng, ở mọi trạng thái kể cả **hợp đồng đã kích hoạt**. Mỗi lần lưu ghi lịch sử hợp đồng và nhật ký.
  - Nút **"Agent đọc lại hợp đồng, điền mục thiếu"**:
    - Mở lại bản gốc PDF đã lưu (`loadCtBufs` + `renderPdfs`), gửi ảnh từng 4 trang để agent tìm phí dịch vụ và chiết khấu, kèm trang và câu trích.
    - Chỉ điền mục còn trống. Riêng phụ lục thì ghi đè (phụ lục mới hơn thắng).
    - Không mở được PDF thì agent đọc từ tham số đã trích.
    - Kết quả vào bản nháp; người đọc lại rồi bấm Lưu.
  - Hợp đồng `approved`/`active` thiếu biểu, hoặc còn phí chưa đặt, sẽ hiện cảnh báo ở đầu trang kèm nút "Tới biểu phí".
  - Chặng 2: các ô "Giá trị đặt" của phí, chiết khấu và VAT phí lấy mặc định từ biểu (`cfgFromPricing`) nếu biểu đã có.
  - **Bảng kê**:
    - Tab Kiểm tra có thẻ "Phí dịch vụ & chiết khấu kỳ này" (`pricingCalc`). Thẻ tách nội địa/quốc tế theo cột "Nội địa/Quốc tế", tính phí theo dòng còn lại (đã trừ dòng loại), chọn bậc chiết khấu theo doanh số kỳ và báo còn bao nhiêu tới bậc kế.
    - `stState` thêm `p.bieuPhiChietKhau` và `p.phiChietKhauKyNay` vào tham số gửi cho mọi agent rà soát.
  - **Áp dụng cho lần gửi sau**:
    - Khi đánh dấu Đã gửi (`mark-sent`) hoặc gửi tự động, bảng kê lưu bản chụp `statements/<id>.pricingSnap`.
    - Bảng kê đã gửi giữ biểu lúc gửi. Bảng kê chưa gửi luôn dùng biểu hiện hành.
  - **Gợi ý cho bản web**:
    - Nếu worker gửi mail phía server tự đặt `status: 'sent'`, nên ghi thêm `pricingSnap` từ `contracts.pricing`.
    - Có thể đồng bộ biểu này với `corporate_pricing` của back-office (cùng cấu trúc fee/tier).

- 2026-12-16 — **Mẫu workflow tự thiết lập, tạo agent khi nhận vai trò, khung duyệt gộp, tab Gửi khách rõ hai cách gửi, Thành viên không tính vai trò không có bước** (chỉ sửa `app.js`):
  - **Mẫu "Hợp đồng & Bảng kê" thiết lập được**: ở Marketplace (bước 1 tạo workflow), người thiết lập một workflow đang chạy (hoặc quản trị) có nút "Thiết lập mẫu": sửa tên, mô tả, bộ phận, chi phí AI ước tính và **thiết lập ban đầu**. Ba lựa chọn: theo workflow đang chạy kích hoạt gần nhất (mặc định, luôn theo bản mới nhất), giống một workflow cụ thể (chụp lại lúc lưu), hoặc mặc định xperise. Chọn mẫu cho workflow mới (chưa có `stages`) thì chép sang: `stages` (bỏ `splitAt`), `options`, `rules`, `cap`, `gate`, `customRoles` (đổi mã mới), và `roles[*].mode/model/agentId`; **không chép người**. Ghi `workflows.tplFrom {name, at}`. Bước 2 vẽ các chặng theo chính `stages` của workflow. **Dữ liệu mới:** doc `org/tpl-hdbk` `{name, desc, dept, cost, mode: 'live'|'snap'|'base', base, fromWf, fromName, at, by}` (cùng collection `org` với `org/main`, mọi thành viên đọc; bản web cho người đăng nhập ghi như `org/main`).
  - **Nhận vai trò › Agent của bạn** (khi người nhận được chọn agent): ngoài chọn agent có sẵn, có "Tạo agent mới cho vai trò này": tên, mô hình, persona, chọn skill có sẵn (gợi ý theo bước của vai trò), **nhập skill mới** (dán hướng dẫn hoặc tải tệp .md/.txt, đọc `name:` trong frontmatter hoặc tiêu đề #; thêm được nhiều skill). Tạo `skills` (v1, chủ là người tạo) và `agents` rồi chọn sẵn agent mới; bấm Nhận vai trò để gắn. Không trùng tên skill có sẵn.
  - **Khung nộp/duyệt bảng kê gộp một chỗ**: thay thanh "Bạn duyệt với vai trò …" bằng khung danh sách việc: dấu xong/chưa từng điều kiện (hợp đồng kích hoạt, dòng lỗi, cảnh báo, agent rà soát/duyệt trước, đề xuất của agent), **quyết đề xuất của agent ngay trong khung** (Đồng ý / Không đồng ý kèm chi tiết, số dòng), nút cho agent chạy, ghi chú các cấp trước, câu nói rõ duyệt xong chuyển cho ai. Điều kiện chặn không đổi.
  - **Tab Gửi khách & phản hồi**: thanh 3 bước (duyệt đủ chuỗi → gửi khách → ghi phản hồi) và **chọn cách gửi**: "Gửi tự động" (khuyên dùng, thao tác `mail-send` như cũ) hoặc "Tự gửi bằng hộp thư của bạn" (4 bước: tải file gửi khách, soạn email, tự gửi, "Tôi đã gửi xong, đánh dấu Đã gửi" = `mark-sent`). Nút tải file trong cách tự gửi dùng bản cho khách (`buildFile(s, {forCustomer:true})`, bỏ sheet CẢNH BÁO); nút "Tải file nội bộ (để kiểm)" ở đầu tab giữ đủ sheet. Câu "Gửi từ hộp Gmail của bạn (Gmail đã kết nối với Claude)…" giữ nguyên để `claude-shim.js` đổi chữ như cũ.
  - **Thành viên**: người chỉ còn tên trong vai trò **không gắn bước nào** (ví dụ vai trò tự tạo "Account Manager" đã bỏ khỏi quy trình) không còn tính là đang tham gia: chip gạch ngang, trạng thái "Không trong workflow nào", khung chi tiết ghi "Còn tên trong vai trò không có bước" kèm cách xử lý; nút Gỡ khỏi workflow vẫn dùng được. Dòng các bước của vai trò lấy theo `stages` thật. **Đề xuất cho bản web:** worker mời vào vai trò nên bỏ qua vai trò không có bước nào trong `stages`.

- 2026-12-15 — **Quy tắc loại dòng theo bản kế toán (file mẫu D30)** · `PACK_VERSION` `2026-12-19`:
  - **Thay đổi không có phí đổi** (tiền vé bằng 0, kể cả khi dòng có phí dịch vụ): loại khỏi bảng kê, không tính phí dịch vụ (`dropZero`). Đổi vé có phí đổi (tiền vé khác 0) giữ.
  - **Hoàn/huỷ miễn phí** (không phí huỷ): vé gốc và vé hoàn cấn trừ bằng 0 thì loại cả hai, kể cả phí dịch vụ (`dropNetZero`). Nay ghép theo **số vé** (`ticketColumn`, bỏ số vé temp_), mỗi dòng âm ghép một dòng dương cùng số tiền; không có số vé thì theo mã code/booking; cả khoá tổng bằng 0 thì bỏ hết. Có phí huỷ (tổng khác 0) giữ cả hai. Một mã code nhiều khách mà chỉ một khách hoàn thì chỉ loại cặp của khách đó (trước đây xét cả mã nên không loại).
  - Lý do loại ghi ở bảng C sheet CẢNH BÁO ("Đổi vé không có phí đổi…", "Hoàn/huỷ miễn phí…"). Kế hoạch Toshiba thêm `"ticketColumn": "Số vé"`. Kiểm với raw T11: loại EA38PU, 5MQI6C, cặp 5L9GSL (tổng phí dịch vụ 200.000 đ), tổng 594.565.239 khớp file kế toán.

- 2026-12-15 — **Bản web: mời vào vai trò theo từng workflow** (không sửa artifact). Trước đây máy chủ chỉ mời một lần cho mỗi email, nên người đã có trong workflow cũ không nhận được email khi được thêm vào workflow mới. Nay:
  - Mỗi bộ (workflow `status: 'active'`, vai trò, người) một email mời, kể cả người đã có tài khoản (`roles[*].people` dòng `email` hoặc `uid`, `adminEmails`, `admins` trừ người tạo). Bỏ qua: workflow chưa kích hoạt, người đã nhận vai trò (`accepted['<vai trò>:<uid>']`), người tạo tự thêm mình. Ghi ở bảng `wf_invites` của bản web.
  - Email nêu rõ tên quy trình và ngày kích hoạt (hai workflow trùng tên vẫn phân biệt được), người mời, vai trò, các bước phụ trách (số bước theo `codeOf`), nút đăng nhập, và link `#role-<wf>-<vai trò>`.
  - **Đề xuất cho app (artifact), chưa làm:** (1) nút "Mời" ở tab Người & agent, khi người hoặc email đã có ở vai trò, thay vì báo "Email này đã ở vai trò" thì ghi `invitedAt: nowISO()` vào dòng người đó (để gửi lại email mời; máy chủ gửi lại khi `invitedAt` đổi). (2) Khi thêm người vào vai trò, ghi `by: S.me.id` vào dòng người đó, để email ghi đúng tên người mời (chưa có thì ghi tên người tạo workflow).

- 2026-12-15 — **Gửi khách tự bỏ sheet nội bộ; không tự gán phòng ban; sửa mẫu VCB** · `PACK_VERSION` `2026-12-18`:
  - `buildFile(s, { forCustomer: true })` (gửi Gmail, tải .eml, mở thư mailto) bỏ các sheet nội bộ: `template.internalSheets`, mặc định `INTERNAL_SHEETS = ['CẢNH BÁO']` (qua `removeSheets`; công thức trỏ vào sheet bị bỏ, như Đối chiếu A3, thành trống). Nút tải file về (`A.export`) vẫn giữ đủ sheet để kế toán kiểm.
  - Phòng ban trống trong raw: **không tự gán**, kể cả khi Cost center có giá trị; chỉ ghi gợi ý ở bảng D sheet CẢNH BÁO và agent hỏi kế toán (hồ sơ `mau-bang-ke/toshiba.md`).
  - Mẫu VCB (`templates/vcb-mau.json`): ô Z13 sheet VCB-VMB-TRIP ID trỏ sang file Excel ngoài (`'[1]VCB-VMB-TRIP ID'!$AD$14`, ra #NAME?) sửa thành `=Z14-$AD$14`; bỏ liên kết ngoài khỏi file mẫu. `tmpl.js` thêm chốt chung: công thức `'[n]Sheet'!` trỏ về sheet cùng tên trong file, không có thì bỏ công thức.

- 2026-12-15 — **Bảng kê Toshiba khớp file mẫu kế toán (tài liệu yêu cầu chỉnh sửa, quy tắc làm bảng kê hằng tháng)** · `PACK_VERSION` `2026-12-17`:
  - **Lõi điền mẫu (`tmpl.js`)**: công thức có phép chia ở dòng dữ liệu được bọc `IFERROR(…,0)` (trước đây bị xoá trắng, nên mất cột VAT%); cột `ref` (công thức trỏ thẳng vào đúng dòng của dòng raw đó ở sheet đã đổ trước); `default` cho cột trống (Phòng ban → "(Chưa có phòng ban)"); khối `list` (cột bên phải là danh sách giá trị duy nhất, mỗi giá trị một dòng); `distinct` (mỗi tổ hợp một dòng); `seq` + `by` (đánh số khi đổi số hoá đơn); `keepRed`. Nguồn cảnh báo máy tính: `warnMissing`, `warnUnused`, `warnNoInvoice`, `warnNoDept`. `prepare` ghi lại dòng bị loại kèm lý do; khách thứ hai cùng phòng không có mã code (cùng Trip ID, cùng khách sạn với dòng có tiền ngay trên) được giữ, các cột tính ra 0.
  - **File mẫu Toshiba (`templates/toshiba-mau.json`)**: KHÁCH SẠN thêm AC "VAT%" = AB/AA và bọc IFERROR khối Z–AO. INVOICE VMB/KS: D tra theo số hoá đơn bằng cả cột, không có thì "CHƯA CÓ HĐ"; S–U "CHƯA CÓ HĐ" khi file hoá đơn chưa có; V–X chênh ±1 đ coi là 0, hoá đơn chưa có ghi "Chưa có HĐ - kỳ sau"; bảng gộp dưới có dòng mẫu SUMIFS theo (phòng ban, số hoá đơn). Đối chiếu: dòng "(Chưa có phòng ban)" ghi "Cần gán phòng ban" thay vì LỆCH, dòng tổng "OK - cần gán phòng ban"; A3 báo đỏ khi có hoá đơn dự kiến xuất kỳ sau. Thêm sheet **CẢNH BÁO** (cuối file, nội bộ): A thiếu hoá đơn (tổng ở C3/E3), B hoá đơn không có dòng, C dòng không có số hoá đơn (kể cả dòng đã loại), D dòng thiếu phòng ban (gợi ý theo Cost center).
  - **Kế hoạch Toshiba (`skills-pack.json` › `mau-bang-ke/toshiba.md`)**: INVOICE khối trái một dòng mỗi dòng bảng kê, F/G/H `ref` sang VÉ MÁY BAY/KHÁCH SẠN (không SUMIFS theo mã: mã trùng từng bị cộng nhiều lần, tổng ra ~3,87 tỷ); khối phải O–X mỗi số hoá đơn một dòng; bảng gộp theo (hoá đơn, phòng ban). Phòng ban trống ghi "(Chưa có phòng ban)" ở mọi sheet. Văn bản hồ sơ ghi đủ quy tắc.
  - **`core.js` `matchInvoices`**: `opt.prevMissing` (số HĐ kỳ trước báo "chưa có HĐ") → loại `bu_ky_truoc` "Bù kỳ trước". **`app.js`**: `infoOf` có `prevMissing` (lấy từ bảng kê kỳ trước cùng hợp đồng), `planRun` và `buildFile` truyền `invUnused` cho sheet CẢNH BÁO; câu máy kiểm `inv_missing` nói rõ là hoá đơn dự kiến xuất kỳ sau.
  - Đã kiểm bằng 3 file raw T11/2026 (dựng, LibreOffice tính lại): không ô lỗi; vé 463.781.000, khách sạn 130.784.239, chi phí phòng ban 594.565.239; Đối chiếu chênh lệch 0; Check INVOICE chỉ khác 0 ở 4234/4238/4239 (tổng 43.028.000). Bảng bậc chiết khấu (Từ | Đến dưới | Tỷ lệ): không ô nào trỏ tới, giữ nguyên, không chép thêm. Địa chỉ Toshiba trong file mẫu đã là địa chỉ mới.
  - **Quy ước từ nay:** mỗi lần web hoặc artifact đổi gì, ghi một mục vào nhật ký này (sửa gì, luật mới).
- 2026-12-15 — **Bảng kê theo các bước hiện tại của workflow** (kể cả khách đã có hợp đồng kích hoạt): thanh bước đầu trang bảng kê vẽ từ chặng 3 của workflow (bước duyệt tách hiện thành "a Agent của …" rồi "b …"; bước có điều kiện chưa tới hiện mờ "bỏ qua"). `splitFor` bỏ ngoại lệ `splitAt`: đổi sang duyệt tách áp dụng ngay cho cả bảng kê đang chờ; mở bảng kê đang chờ ở bước đó thì agent của bước tự duyệt trước (một lần mỗi phiên). Thẻ Cài đặt › Quy trình ghi lại câu áp dụng.

- 2026-12-15 — **Ghi bù hai thay đổi đã sửa thẳng trên web rồi đưa vào artifact** (commit `9f9970e`, `551ad92`; code đã có trong `app.js`, mục này chỉ ghi lại luật):
  - **Quản trị (Người thiết lập) sửa tham số hợp đồng ở mọi trạng thái** (`vContract`, `A['ct-adsave']`): khi hợp đồng đã có tệp, khác `new`, và người xem không phải Kế toán hay HoD đang tới lượt, quyền `admin` sửa được bảng tham số và phần "Cách dựng bảng kê cho khách này" (`cfg.code`, `split`, `flightBy`, `hotelBy`). Bắt ghi lý do (`#ad-why`); không đổi trạng thái hợp đồng; ghi `contracts.history` ("quản trị sửa tham số", từng giá trị cũ → mới + lý do) và nhật ký. Hợp đồng đang hiệu lực thì chỉ áp dụng cho các lần dựng bảng kê sau; bảng kê đã dựng không tự dựng lại.
  - **Tên khách đổi** (tham số `ten`): bảng kê **chưa gửi khách** của hợp đồng đó cập nhật `customerName` theo tên mới; bảng kê đã gửi (`sent`, `confirmed`, `silent`, `disputed`, `superseded`) giữ nguyên. Email gửi khách (`mailNhom`) lấy tên theo tham số `ten` hiện tại của hợp đồng trước, rồi mới tới `customerName`.
  - **Menu trái (thay phần "Menu theo vai trò" ghi ngày 15/12 bên dưới):** không còn mục Bảng kê và Hợp đồng riêng. Người dùng: Trò chuyện, Quy trình, Dataroom, Agent & cài đặt. Người thiết lập/quản trị: Tổng quan, Trò chuyện, Quy trình, Agents, Skills, Dataroom, Thành viên, Nhật ký. Trang `#bangke` vẫn còn và vào qua workflow (đánh dấu mục Quy trình); `#hopdong` mở Dataroom › Hợp đồng.
  - **Quy ước từ nay:** lỗi nhỏ sửa thẳng trên web thì trong cùng ngày đưa vào artifact **và** ghi một mục ở nhật ký này (sửa gì, luật mới, commit). Nếu không, lần đồng bộ sau sẽ ghi đè bản web bằng bản artifact và mất sửa đổi.

- 2026-12-15 — **Hoá đơn MISA vào bảng kê Toshiba** (sửa `core.js`, `tmpl.js`, `app.js`, `skills-pack.json`; `PACK_VERSION` 2026-12-16):
  - Không đổi quy trình: ở ô **Tải file raw** (và "Tải lại raw"), kế toán chọn cùng lúc file raw vé, khách sạn và file "Bảng kê hoá đơn đã sử dụng" xuất từ MeInvoice; `onRaw` tự nhận file hoá đơn (`C.readInvoices`). Lưu vào trường mới `statements.misa {at, by, files, rows}` (tải thêm thì gộp theo số hoá đơn). Không thêm collection hay capability.
  - `C.matchInvoices` ghép hoá đơn với dòng bảng kê qua cột Số hóa đơn của raw. `planRun` thêm `data.invoices` và `summary.invoices` (dùng, thiếu, lệch tiền) để agent ghi vào note và câu hỏi; `buildFile` cũng thêm `data.invoices`.
  - `tmpl.js`: nguồn dữ liệu `invoices`, khối `byHeader` (ghép cột theo tiêu đề mẫu), `sortBy` cho mọi khối. Kế hoạch Toshiba: sheet Hóa đơn lấy `invoices`; INVOICE VMB/KS cột C lấy Số hóa đơn và xếp theo số.
  - **Đối chiếu hai chiều** (máy kiểm ở tab Kiểm tra & agent, `stState`): `inv_missing` (cảnh báo: số HĐ trên dòng mà file MISA chưa có), `inv_unused` (cảnh báo: hoá đơn trong file không có dòng nào, kèm lý do máy đoán: khách khác theo MST, chiết khấu thương mại, có dòng raw nhưng bị loại khi dựng, trước kỳ, không rõ), `inv_amount` (lỗi: tổng hoá đơn khác tổng các dòng). Cảnh báo phải xác nhận trước khi nộp như các nhóm khác. Agent nhận `unusedList` qua chay_thu và ghi câu hỏi.
  - Kiểm với file D30 T11/2026: 42/53 hoá đơn vào sheet Hóa đơn (11 bỏ đúng như kế toán), 3 số HĐ tháng 12 báo thiếu, không lệch tiền. Bảng kê đã dựng: "Tải lại raw", chọn kèm file hoá đơn.
- 2026-12-15 — **Bảng kê Toshiba dựng y như file mẫu** (sửa `tmpl.js`, `app.js`, `skills-pack.json`, `templates/toshiba-mau.json`; `PACK_VERSION` 2026-12-15, app tự nhập lại bộ skill):
  - `tmpl.js` thêm tuỳ chọn kế hoạch: `squash`, `dropZero`, `dropNetZero` (lọc dòng 0đ và cặp đặt/huỷ tổng 0), cột `blankIf`, summary `keepTemplateRows`, perGroup `order`, khối `dropIfEmpty`, mergeBy `noMerge`. Sửa hai lỗi chung: công thức dùng chung (shared formula) đổi thành công thức thường khi nạp mẫu; sheet nhân theo nhóm giữ lại ô gộp của mẫu (trước đây mất hết).
  - File mẫu Toshiba dựng lại từ file gốc: giữ đủ 84 dòng CHI PHI PHONG BAN, sheet Hóa đơn, INVOICE VMB, INVOICE KS (đổ sẵn dòng, cột C số HĐ MeInvoice kế toán điền).
  - Kiểm với dữ liệu T11/2026: 121 dòng vé, 85 dòng phòng, thứ tự sheet và dòng, ô gộp, Đối chiếu khớp mẫu; chỉ lệch 1 vé thiếu phòng ban (agent phải hỏi).
  - Bảng kê đã dựng bằng kế hoạch cũ: bấm "Cho agent dựng lại".
  - Bỏ mục menu **Hợp đồng** riêng: hợp đồng xem trong **Dataroom** (`#hopdong` mở Dataroom › Hợp đồng; menu người dùng thêm Dataroom). Web làm theo.
- 2026-12-15 — **Sửa lỗi dựng bảng kê "Cannot convert undefined or null to object"** (sửa `tmpl.js` và `app.js`): mẫu Excel có sheet tách theo nhóm (`perGroup`, như Toshiba mỗi phòng ban một sheet) trả thống kê sheet không có `sums`, rồi `planRun` gọi `Object.entries(x.sums)` ngoài try nên agent dựng hỏng trước khi lưu dòng. Nay `Tmpl.fill` cộng `sums` cho từng sheet nhóm, `planRun` dùng `x.sums || {}`.
- 2026-12-15 — Bản web đồng bộ phần "Làm theo bản bàn giao": **RLS** cho `notifs` (chỉ người nhận `to` đọc, sửa, xoá; ai đăng nhập cũng tạo được) và `prefs/<uid>` (chỉ chính người đó). `delete_statement` dọn thêm `stcomments` và `notifs` của bảng kê. **Worker máy chủ** đổi `splitStep` → `splitFor` (bỏ qua bảng kê tới bước trước `splitAt`), khớp `autoAgentApprove`.
- 2026-12-15 — Bản web, phần máy chủ còn lại (không sửa artifact). Job `notif-worker` mỗi phút:
  - **Sắp quá hạn:** bảng kê chờ duyệt ở bước có `sla` (giờ), còn ít hơn min(2 giờ, 25% SLA) tính từ lần nộp/duyệt gần nhất → ghi `notifs {kind:'qua_han', emailKind:'qua_han', sid, wf, due}` cho người của vai trò, mỗi lượt tới bước một lần. Artifact nên thêm `qua_han: 'Sắp quá hạn'` vào `NOTIF_KIND`.
  - **Email:** `notifs` có `emailKind`, chưa đọc sau 2 phút, `prefs/<to>.email[emailKind] !== false` → gửi email (gom tin của một người vào một thư), ghi `notifs.mailed {at, status}`. Tin đã đọc hoặc loại email bị tắt được ghi `mailed.status = 'skip'`.
  - **Mời vào vai trò:** email mới được thêm vào `roles[*].people` hoặc `adminEmails` mà chưa có tài khoản → tạo hồ sơ và gửi email mời vào quy trình, mỗi email một lần.
  - Agent duyệt trước chạy ở máy chủ thì `notifs.agent_duyet` do chính `A.review` của artifact ghi.
  - **Trang Thành viên › Mời người tham gia trang:** quản trị Sửa (họ tên, email đăng nhập; đổi theo email ở workflow) và Xoá tài khoản (gỡ khỏi `roles[*].people`, `admins`, `adminEmails`, `accepted`; agent họ phụ trách chuyển sang người xoá; xoá người dùng Supabase). Chặn tự xoá, xoá tài khoản máy, xoá quản trị cuối cùng.

- 2026-12-15 — **Mời người vào workflow đang chạy, trang Nhận vai trò đầy đủ** (chỉ sửa `app.js`): tab Người & agent có nút "Mời" ở từng vai trò (chọn thành viên hoặc nhập email); trang Thành viên › Sửa vai trò và bước Vai trò cũng mời được. Người được mời (có tài khoản) nhận thông báo `notifs.kind = 'moi_vai_tro'` (href `#role-<wf>-<vai trò>`); mời qua email thì bản web gửi email mời như hiện nay. Trang `#role-…` mới: phạm vi, việc đầu tiên, ai trước/sau, sơ đồ 3 chặng tô bước của mình, bảng "Việc của bạn" (agent làm gì, bạn làm gì), agent của vai trò, nút "Hỏi người thiết lập" (`notifs.kind = 'hoi_vai_tro'` gửi người thiết lập). Nhận vai trò xong chuyển sang chat với agent của vai trò.

- 2026-12-15 — **Sửa vai trò và gỡ thành viên ở trang Thành viên** (chỉ sửa `app.js`): bấm vào một người để mở chi tiết, có "Sửa vai trò" (bật/tắt vai trò và quyền người thiết lập ở các workflow bạn thiết lập) và "Gỡ khỏi workflow" (bỏ mọi vai trò và quyền người thiết lập ở các workflow đó; agent họ phụ trách chuyển sang người gỡ). Chỉ ghi vào `workflows.roles`, `admins`, `adminEmails`, `accepted` và `agents.owner`; không đổi dữ liệu hay capability. **Bản web cần làm thêm ở bảng "Mời người tham gia trang":** sửa họ tên, đổi email, xoá tài khoản (xoá người dùng Supabase và dòng `profiles`). Khi xoá tài khoản nên gỡ luôn người đó khỏi `workflows.roles[*].people`, `admins`, `adminEmails` như thao tác "Gỡ khỏi workflow" của artifact, và chặn tự xoá chính mình và tài khoản máy "Agent sàng lọc (máy chủ)".

- 2026-12-15 — **Làm theo bản bàn giao "Làm việc với agent qua chat"** (chọn theo các phương án đề xuất; chỉ sửa `app.js`). Cần bản web đồng bộ và làm phần máy chủ ghi dưới đây.
  - **Một nguồn việc chờ:** `tasks()` vẫn là nguồn duy nhất. Trò chuyện có mục mới **Việc của tôi** (`#chat-viec`, cũng là mặc định của `#chat`): dải "Cần bạn xử lý" thành thẻ làm được ngay (duyệt, trả về, gửi khách), danh sách thông báo (gom theo loại và ngày), tuỳ chọn email, quy trình của tôi. Trang chủ đổi tên **Tổng quan**. Mở trang không có hash: vai trò khác Người thiết lập vào `#chat-viec`.
  - **Một hàm duyệt, một hàm trả về:** `approveCheck` / `approveSt` / `returnSt`. Trang bảng kê, thẻ trong Việc của tôi, thẻ duyệt hộ của Trợ lý và duyệt nhanh đều gọi chúng. Thẻ cũ tự báo "không còn chờ bạn". Trả về ghi thêm `statements.returnRows` (mảng, có thể rỗng).
  - **Trao đổi & lịch sử:** tab mới `#st-<id>-traodoi`, ghép từ `approvals`, `reviews`, `events` (target = bảng kê) và bình luận. Bình luận ở collection mới **`stcomments`** `{sid, wf, r:'u'|'a'|'x', uid?, t, at, mUsers:[uid], mAgents:[agentId], agentId?, agentName?, replyTo?, fromId?, fromName?, toId?, toName?, q?, a?, auto?}`. `r:'a'` là agent trả lời khi được @; `r:'x'` là agent hỏi agent (tool `hoi_agent` có thêm `bang_ke_id`, và agent duyệt trước tự hỏi Agent kế toán khi bật `workflows.options.agentAsk`). Quyền xem nên như quyền xem bảng kê. Tạo nhóm mới bỏ ô "Gắn với"; nhóm cũ đã gắn vẫn hiện thành link.
  - **Thông báo:** collection mới **`notifs`** `{to, kind, sid?, ctid?, wf?, tab?, href?, t, at, read, by, emailKind}`; artifact đọc `where('to','==',uid)` và tự xoá tin cũ hơn 90 ngày của mình. `kind`: `cho_duyet`, `agent_duyet`, `da_duyet`, `tra_ve`, `cho_gui`, `gui_khach`, `khach_phan_hoi`, `nhac_ten`, `agent_hoi`, `de_xuat_skill`. **Bản web nên:** chặn đọc theo `to` (RLS); gửi email khi `emailKind` khác null và `prefs/<to>.email[emailKind] !== false`; worker ghi `notifs` khi agent duyệt trước chạy ở máy chủ và `qua_han` (sắp quá SLA) theo lịch.
  - **Tuỳ chọn email:** doc mới **`prefs/<uid>`** `{uid, email:{cho_duyet, tra_ve, qua_han}, at}`.
  - **Menu theo vai trò** (đã thay đổi: xem mục "Ghi bù hai thay đổi" ở đầu nhật ký; Bảng kê, Hợp đồng không còn trên menu)**:** người thiết lập/quản trị thấy đủ (thêm Bảng kê, Hợp đồng); người dùng khác chỉ Trò chuyện, Bảng kê, Hợp đồng, Agent & cài đặt. Trang mới `#bangke` (tab Chờ tôi/Đang duyệt/Đã gửi khách/Tất cả, tìm, lọc "Có lưu ý", "Có trao đổi chưa xong") và `#hopdong`.
  - **Cài đặt workflow › Agent trong quy trình:** bảng bước duyệt × cách tham gia (`stages[].steps[].split`: `'khong' | 'gop' | 'tach'`, kèm `splitAt` khi đổi) và **Duyệt nhanh** (`steps[].quick`). Đổi cách tham gia chỉ áp dụng cho bảng kê tới bước đó sau `splitAt` (`splitFor`). Tuỳ chọn `workflows.options.agentAsk`, `workflows.options.allowPersonal`. **Đổi `splitStep` → `splitFor(wf, r, s)` ở `autoAgentApprove`/`A.review`: worker máy chủ cần kiểm theo `splitFor`.**
  - **Duyệt nhanh:** chỉ bảng kê agent kết luận Đạt ở lượt hiện tại, dưới ngưỡng CEO, không bị agent sàng lọc trả về; hộp xác nhận có tick, không có hoàn tác. Dòng duyệt ghi `approvals[].quick: true`.
  - **Thẻ Ghi nhớ:** khi quyết khác agent (vẫn duyệt dù agent đề nghị trả về, trả về dù agent kết luận Đạt, không đồng ý một phát hiện) hiện "Đề xuất vào skill chung / Không"; dùng `skills.proposals` sẵn có (thêm `from:{sid, role}`). Không làm "Lưu cho tôi".
  - **Agent của vai trò:** "Để người nhận chọn" chỉ bật khi vai trò có một người; trang Nhận vai trò chỉ cho chọn agent trong trường hợp đó. Không dùng agent bị khoá khi bước của vai trò là Hai bước. Agent riêng: nút "Tạo agent riêng" ở trang Agents khi một workflow bật `allowPersonal`; tạo `agents.personal: true`, dùng trong Trò chuyện.
  - **Chặng 2 · cấu hình theo hợp đồng:** bỏ danh sách cố định theo VCB. Mục: hạn mức, kỳ (1 hay 2 đợt/tháng), và phí dịch vụ / chiết khấu / VAT phí dịch vụ cho khách sạn và vé máy bay, nội địa và quốc tế. Agent đọc tham số hợp đồng và đề xuất (`contracts.config.proposal {at, agent, model, summary, rows:{<mã>:{v, note, quote, page, conf}}}`); người đặt sửa `config.items[<mã>].val`, bỏ mục (`config.removed`), thêm mục (`config.extra [{key,label}]`).
  - Không thêm capability hay connector, không đổi `MODELS`.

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
