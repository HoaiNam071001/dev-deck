# 16. Theo dõi AI đang chạy trên máy

*(người dùng yêu cầu 2026-11-30)*

## Mục tiêu
Biết ngay AI nào (Claude, Codex, Gemini…) đang mở trên máy, ở repo / thư mục nào, đang trả lời hay đang rảnh. Hiện ở Tổng quan (thẻ KPI + panel gọn) và đầu trang AI (panel "Đang chạy"). Thiết kế: `design/desktop/v2/AIRunning.html`.

## Quyết định đã chốt
- **Phát hiện = tiến trình + log**: quét tiến trình (tái dùng `server/jobs/procs.ps1` / `procs-unix.js`, đọc cwd) cho biết CLI nào đang mở và ở thư mục nào; log (`server/usage/done.js`) cho biết bận / rảnh, nhánh.
- **Chỉ theo dõi**, không có nút dừng (không thêm thao tác ghi / lệnh hệ thống).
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

- [ ] Kiểm bằng mắt trong app; thử Codex / Gemini / Antigravity thật; sidebar trang AI lọc theo phiên đang chạy (chưa làm)
- [ ] Ghi chú phát hành khi phát hành bản kế

## Tiêu chí xong
- Mở `claude` và `codex` ở hai repo khác nhau → thấy đúng 2 dòng, đúng repo, bận / rảnh đổi theo khi đang trả lời
- Đóng terminal → dòng biến mất trong ≤ 10 giây
- Không có thao tác ghi, không đọc nội dung phiên

## Rủi ro
- Windows đọc cwd từ bộ nhớ tiến trình: có thể thất bại với tiến trình quyền cao → hiện repo suy từ log
- Tên tiến trình khác nhau giữa cài qua npm (`node` chạy `claude`) và bản nhị phân → khớp cả theo dòng lệnh
- Gemini / Antigravity chưa thử trên log thật
