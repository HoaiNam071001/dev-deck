# 16. Theo dõi AI đang chạy trên máy

*(người dùng yêu cầu 2026-11-30)*

## Mục tiêu
Biết ngay AI nào (Claude, Codex, Gemini…) đang mở trên máy, ở repo / thư mục nào, đang trả lời hay đang rảnh. Hiện ở Tổng quan (thẻ KPI + panel gọn) và đầu trang AI (panel "Đang chạy"). Thiết kế: `design/desktop/v2/AIRunning.html`.

## Quyết định đã chốt
- **Phát hiện = tiến trình + log**: quét tiến trình (tái dùng `server/jobs/procs.ps1` / `procs-unix.js`, đọc cwd) cho biết CLI nào đang mở và ở thư mục nào; log (`server/usage/done.js`) cho biết bận / rảnh, nhánh.
- **Chỉ theo dõi**, không có nút dừng (không thêm thao tác ghi / lệnh hệ thống).
  - **Đổi 2026-11-30 (người dùng đồng ý)**: cho phép MỘT thao tác hệ thống nhẹ là **focus cửa sổ** chứa phiên AI (đưa lên trước). Vẫn cấm dừng / đóng tiến trình, gõ phím, ghi dữ liệu. Hệ quả: ghi mục này vào `README.md` › An toàn; lệnh focus chỉ nhận PID / id phiên do server tự quét (không nhận chuỗi lệnh từ client), kiểm PID có trong danh sách `ai-running` trước khi focus.
- Chỉ đọc danh sách tiến trình, không đọc nội dung phiên.
- Hai phiên cùng thư mục: hiện hai dòng, bận / rảnh gắn thẻ "đoán". Phiên chỉ thấy qua log (extension VS Code / Cursor): thẻ "qua log".

## Việc cần làm

### Server
- [x] `server/ai-running.js`: quét tiến trình lấy tên `claude`, `codex`, `gemini` (và Antigravity nếu nhận ra), cwd, PID, thời điểm bắt đầu
- [x] Suy repo từ cwd (đi lên thư mục cha có `.git`, khớp danh sách repo đã quét)
- [x] Ghép với phiên log gần nhất cùng `projectPath` → nhánh, bận / rảnh; đánh dấu "đoán" khi nhiều phiên cùng repo
- [x] Phiên log mới đổi nhưng không có tiến trình → "qua log"
- [x] `GET /api/ai/running` (chỉ đọc), test với fixture tiến trình giả

### Giao diện
- [x] Panel "Đang chạy" đầu trang AI (`TokenPage.tsx`), poll 5 giây khi trang mở
- [x] Panel gọn "AI đang chạy" ở Tổng quan (chưa làm thẻ KPI riêng: hàng chỉ số của Tổng quan là thẻ theo trang; badge ở rail cũng chưa)
- [x] Bấm tên repo → mở repo ở trang Git

- [x] Gom nhóm theo thư mục *(người dùng yêu cầu 2026-11-30)*: các phiên AI cùng thư mục / repo gộp thành một khối ở panel Tổng quan và panel trang AI. Đầu khối: tên repo + nhánh + số phiên (vd "2 phiên"), trạng thái tổng hợp (có phiên nào đang trả lời thì hiện "Đang trả lời"). Bên trong: mỗi phiên một dòng gọn (nguồn, trạng thái, "rảnh · N phút trước"). Thẻ "đoán trạng thái" ghi một lần ở đầu khối thay vì lặp từng dòng. Khối chỉ một phiên giữ dạng một dòng như hiện nay. Nhóm khóa theo thư mục (không gộp thư mục anh em như `goerp-web` và `goerp-web-2`). Panel ở Tổng quan không cuộn mà chỉ hiện tối đa 3 phiên, ưu tiên phiên đang trả lời, dòng cuối "Còn N phiên nữa (… đang trả lời) · xem tất cả →" mở trang AI (đã làm); trang AI hiện hết. Khi gom nhóm xong thì đếm theo nhóm thay vì theo phiên. Thuần giao diện (`AiRunning.tsx`, `styles.css`), cập nhật `design/desktop/v2/AIRunning.html` **Đã làm** (`lib/aiGroups.ts` + test, `GroupBlock` trong `AiRunning.tsx`); Tổng quan đếm theo nhóm ("Còn N thư mục nữa"); chưa kiểm bằng mắt, chưa cập nhật `design/desktop/v2/AIRunning.html`.
- [x] Sidebar trang AI lọc theo phiên đang chạy: nút "Đang chạy" đầu nhóm Dự án (nhớ ở `ai.onlyRunning`), chấm nhấp nháy / rảnh cạnh dự án có phiên; hàm thuần `runningProjects` trong `lib/aiGroups.ts` + test
- [ ] Kiểm bằng mắt trong app (cả nhãn app chủ + nút Mở cửa sổ của 16b); thử Codex / Gemini / Antigravity thật; thử Windows Terminal / Git Bash / JetBrains / cmd thật (mới có test fixture)
- [x] Ghi chú phát hành khi phát hành bản kế (2.15.0, 2.16.0)

## Mở rộng 16b–16d *(người dùng yêu cầu 2026-11-30, chia 3 đợt)*

### 16b. Biết AI chạy ở app nào + nút focus
- [x] Server: đi ngược cây tiến trình cha (`ppid`) của mỗi phiên tới app chủ: VS Code, Cursor, Windsurf, Windows Terminal, cmd / PowerShell, Git Bash, JetBrains, hoặc không có cửa sổ → "chạy ngầm" (`host: {kind, label, pid, windowTitle}`)
- [x] Phiên chỉ thấy qua log (extension): `host.kind = 'unknown'` (nhãn "Không rõ"); khi bấm mở, server tìm cửa sổ VS Code / Cursor / Windsurf có tên thư mục trong tiêu đề và luôn báo "đoán" (không suy editor lúc quét để khỏi tốn thêm một lần liệt kê cửa sổ mỗi 5 giây)
- [x] Server: liệt kê cửa sổ (Windows: EnumWindows qua PowerShell, lấy HWND + tiêu đề + PID); VS Code nhiều cửa sổ chung một tiến trình → khớp theo tiêu đề "… tên-thư-mục … - Visual Studio Code"
- [x] `POST /api/ai/focus {id}`: chỉ nhận id phiên đã quét, tự tìm cửa sổ, SetForegroundWindow (xử lý cửa sổ thu nhỏ: ShowWindow restore); trả `{ok, reason}` khi không tìm thấy cửa sổ (đã đóng, quyền cao, đang ngầm)
- [x] macOS / Linux: ghi rõ chưa hỗ trợ focus (chỉ hiện nơi chạy), hoặc `open -a` / `osascript` ở đợt sau
- [x] UI: nhãn app chủ trên mỗi phiên (biểu tượng + "VS Code · tên-thư-mục"), nút "Mở cửa sổ" dạng icon ở dòng phiên của thẻ hiện có (`AiRunning.tsx`); nút xám + tooltip khi chạy ngầm; mọi lý do thất bại có toast riêng (`lib/aiHost.ts`). Bố cục lưới / danh sách theo v4 để 16c. Đã thử trên máy này: 6 phiên Claude đều ra VS Code, focus đúng cửa sổ goerp-web
- [x] Test với fixture cây tiến trình + danh sách cửa sổ giả; cập nhật `README.md` › An toàn

### 16c. Lưới / danh sách + chi tiết
- [x] Công tắc Lưới ↔ Danh sách (`ai.runView`; nhóm, sắp xếp, lọc cũng nhớ: `ai.runGroup`, `ai.runSort`, `ai.runFilter`) cho khối "Đang chạy" (nhớ ở `ai.runningView`), tái dùng kiểu công tắc của Git (15e)
- [x] Lọc theo nguồn (ô tìm + lọc trạng thái / nguồn / app chủ; lọc app chủ và nguồn chỉ hiện khi có từ 2 loại trở lên) (Claude / Codex / …), app chủ, trạng thái; sắp theo hoạt động gần nhất / thời gian chạy
- [x] Bấm thẻ / dòng → **panel bên phải** — dùng `DetailDock` như trang Job: đổi được panel ↔ cửa sổ nổi, nhớ ở `ai.detailMode` (như Jira / Remotes); có thể thêm chế độ modal nếu panel chật *(chốt sau khi xem thiết kế)*
- [x] Panel chi tiết: Làm: 3 tab Tổng quan / Token / Tiến trình (`AiSessionDetail.tsx`). Token lấy từ log (không có chi phí vì log không ghi giá); tiến trình con chỉ hiện tên + PID, không lấy dòng lệnh (có thể chứa khoá API) tiêu đề phiên, repo + nhánh, app chủ + nút Mở cửa sổ, PID, thời gian chạy, trạng thái bận / rảnh, token + chi phí phiên (từ log, giai đoạn 11), cây tiến trình con (MCP, node)
- [x] Thiết kế mới `design/desktop/v2/AIRunning-v4.html` (đã duyệt 2026-11-30: nhãn app chủ, nút mở cửa sổ dạng icon, lưới / danh sách gọn, nhóm theo thư mục dạng một khung, mặc định 2 phiên + nút "+N phiên", chi tiết bằng DD.dock)

**Quyết định giao diện 16c (người dùng 2026-11-30):** mỗi nhóm là một khung liền; mặc định 2 phiên + nút "+N phiên"; thư mục chỉ hiện ở tooltip (không chiếm chỗ); app chủ chỉ là icon (tooltip có tên + thư mục); nhánh không hiện ở danh sách (chỉ tooltip + panel chi tiết); job ở đầu nhóm, tối đa 2 chip một dòng (co lại + cắt "…", không chồng nhau) + "+N" (tooltip liệt kê đủ). Job từng bị bỏ khỏi thiết kế v4 do sơ suất, đã thêm lại.

### 16d. Phần chạy ngầm + tính năng AI thêm
- [x] Khối "Chạy ngầm" riêng — đã có ở 16c (khối riêng cuối trang, không có nút mở, chỉ icon xám); dòng phiên ngầm hiện lệnh rút gọn `cmdShort` = tên chương trình + TÊN cờ, bỏ mọi giá trị (prompt, khoá API, đường dẫn): `claude -p --output-format`
- [x] Ghim phiên (nút ghim ở đầu khung chi tiết, nhớ ở `ai.pinned` theo nguồn + id phiên; phiên ghim / nhóm có phiên ghim lên đầu, có dấu ghim vàng) · lịch sử phiên đã kết thúc: khối "Đã kết thúc gần đây" thu gọn mặc định, tối đa 20 phiên trong 24 giờ từ log (`history` của `GET /api/ai/running`) · nhóm theo app chủ (đã có từ 16c). Chưa vẽ vào thiết kế `AIRunning-v4.html`
- [x] Badge số phiên đang trả lời ở rail: đã có từ giai đoạn 17 (`Shell.tsx`, đếm phiên `busy`)

- [x] Sửa: phiên đang chạy lệnh lâu (vd test) bị coi là rảnh – chỉ xét log đổi trong 20 giây; giờ đọc đuôi log (`inTurn` claude, `!isDone` nguồn khác), lượt chưa xong vẫn bận tới 30 phút. Chờ duyệt quyền cũng hiện bận (log không phân biệt được).
## Tiêu chí xong
- Mở `claude` và `codex` ở hai repo khác nhau → thấy đúng 2 dòng, đúng repo, bận / rảnh đổi theo khi đang trả lời
- Đóng terminal → dòng biến mất trong ≤ 10 giây
- Không có thao tác ghi, không đọc nội dung phiên

## Rủi ro
- Windows đọc cwd từ bộ nhớ tiến trình: có thể thất bại với tiến trình quyền cao → hiện repo suy từ log
- Tên tiến trình khác nhau giữa cài qua npm (`node` chạy `claude`) và bản nhị phân → khớp cả theo dòng lệnh
- Gemini / Antigravity chưa thử trên log thật
- Focus: Windows chặn `SetForegroundWindow` khi tiến trình gọi không phải foreground → cần mẹo (Alt giả / `AttachThreadInput`) và vẫn có thể chỉ nhấp nháy thanh tác vụ; DevDeck đang chạy trong Electron là foreground lúc bấm nên thường qua được
- Nhiều cửa sổ VS Code chung một tiến trình, tiêu đề chứa tên thư mục trùng nhau → khớp sai cửa sổ; khi mơ hồ thì hỏi hoặc focus cửa sổ gần nhất và báo "đoán"
- Windows Terminal nhiều tab chung một cửa sổ: chỉ focus được cửa sổ, không chọn tab
- Tiến trình quyền cao: không đọc / focus được → hiện lý do
