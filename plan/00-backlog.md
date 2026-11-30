# 0. Backlog (thêm việc bất cứ lúc nào)

Cách dùng: thêm một dòng `- [ ] ...` vào mục "Chưa phân loại". Khi bắt đầu một giai đoạn, chuyển các dòng liên quan vào file giai đoạn đó. Xong thì đổi thành `[x]`.

## Nợ từ giai đoạn trước
- [~] Test UI trên trình duyệt: trang Token — `/api/usage` trả đủ 5096 dòng Claude + 136 dòng Codex trên máy này; còn xem bằng mắt (không còn bản cũ để so)
- [~] Test UI trên trình duyệt: trang Git — số liệu API đã đối chiếu với `git status` / `git rev-list` trên 6 repo (nhánh, ahead / behind, số file đổi khớp); còn xem bằng mắt

## Chưa phân loại
- [ ] 

## Đã làm thêm
- [x] Trang Git: 3 chế độ xem repo (phẳng / cây thư mục / lưới), nhớ lựa chọn trong localStorage (chưa test trên trình duyệt)
- [x] Jobs trên macOS / Linux: đọc tiến trình bằng ps + lsof (`server/jobs/procs-unix.js`); đã thử quét thật, chưa thử nút dừng job
- [x] Jobs trên macOS: bước tự đặt NODE_OPTIONS cho reporter vitest → khối đánh dấu trong ~/.zshrc, bật / tắt bằng nút ở tab Job, có sao lưu `.zshrc.devdeck.bak` (chưa kiểm bằng mắt)
- [x] Sửa: panel Project của Remotes thiếu repo – danh sách chỉ dựng từ MR; nay lấy thêm danh sách repo của account (chưa kiểm bằng mắt với token thật)

## Chờ làm trên hệ điều hành khác *(ghi 2026-11-30, người dùng tự làm sau)*
Giai đoạn 16b (nhận diện app chủ + nút Mở cửa sổ của phiên AI) mới làm và thử trên **Windows**. Việc còn lại cho macOS / Linux:
- [x] macOS **đã làm 2026-11-30** (thử thật trên VS Code): `osascript` JXA qua System Events, hwnd = pid×10000 + số thứ tự cửa sổ; chưa cấp Accessibility thì chỉ đưa cả ứng dụng lên trước và báo "đoán". Phiên chỉ thấy qua log (host `unknown`) khớp theo tên tiến trình editor (Code / Cursor / Windsurf) + tên thư mục, luôn là "đoán". Linux chưa làm: [ ] `wmctrl -a` / `xdotool` (X11), Wayland phần lớn không cho
- [x] (macOS xong: khớp theo tên `.app` trong đường dẫn tiến trình, `procs-unix.js` có thêm `path`; Linux còn lại) Nhận diện app chủ: `appKind()` / `hostOf()` khớp theo tên tiến trình kiểu Windows (`Code.exe`, `WindowsTerminal.exe`…). macOS tên tiến trình là `Electron` / `Code Helper (…)`, `iTerm2`, `Terminal`; Linux là `code`, `gnome-terminal-server`… → cần bổ sung khớp theo đường dẫn `.app` / dòng lệnh và thử với `ps` thật (`procs-unix.js`)
- [x] (macOS xong, Linux dùng chung tên terminal sẵn có) Console cổ điển (`conhost` / `ConsoleWindowClass`) chỉ có ở Windows: macOS / Linux phải coi shell dưới terminal emulator là terminal
- [x] (macOS xong; Linux chưa) Liệt kê cửa sổ + tiêu đề trên macOS / Linux (tương đương `server/windows.ps1`), rồi dùng lại `pickWindow` (hàm thuần, đã có test)
- [x] (macOS xong; Linux chưa) Thêm fixture cây tiến trình macOS / Linux vào `server/ai-focus-test.js`
