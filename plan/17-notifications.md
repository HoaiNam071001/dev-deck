# 17. Thông báo thống nhất (toast, hộp thông báo, cài đặt, hệ điều hành, badge)

*(người dùng yêu cầu 2026-11-30, đã chốt thiết kế)*

## Mục tiêu
Thông báo của mọi tab (AI, Jira, Remotes, Job, Git) trông và hành xử giống nhau: nhìn là biết đến từ tab nào, mức nặng nhẹ ra sao, bấm vào mở đúng chỗ; lỡ mất toast vẫn xem lại được; mỗi tab bật / tắt được từng kênh ở một nơi. Thiết kế: `design/desktop/v2/Notifications.html`.

Hiện trạng (đã đọc code):
- Toast chỉ có `ok` / `err` (`Toasts.tsx`, `store.ts`), không có nhãn tab; Jira và AI luôn xanh; Job / Git không bấm vào được; toast biến mất là mất.
- Bộ theo dõi nền: `aiWatch` (4 giây), `jiraWatch` (2 phút), `remoteWatch` (2 phút), `scriptWatch` (3 giây), mỗi nơi tự gọi `toast()` + `systemNotify()`.
- Cấu hình: một công tắc `notify` chung (Tổng quan), cấu hình chi tiết chỉ AI (`AiNotifyPanel`) và Jira (`JiraNotifyModal`), mỗi nơi một kiểu.
- Badge `rail-badge` chỉ có ở Remotes và Jira.

## Quyết định đã chốt
- Làm cả **hộp thông báo** (chuông + lịch sử) và **gom cài đặt về một chỗ**.
- **4 mức**: thông tin / thành công / cảnh báo / lỗi. Tự tắt: 5 / 4 / 10 giây, lỗi giữ tới khi đóng. Tối đa 3 toast cùng lúc, thứ 4 trở đi gộp "+N thông báo nữa". Con số này là đề xuất trong design, chỉnh được.
- Tiêu đề thông báo hệ điều hành thống nhất `Tab · Việc`; mức lỗi thêm tiền tố ⚠.
- Badge 3 kiểu: chấm xanh nhấp nháy (đang chạy), số cam (chưa xem), số đỏ (trong đó có lỗi). Thêm badge cho AI và Job.
- **Lưu lịch sử ở trình duyệt (localStorage)**, không thêm API / không ghi file ở server: thông báo vốn sinh ra ở giao diện (poll), 7 ngày, tối đa 200 mục.
- Chỉ đọc / hiển thị; không thêm thao tác ghi hay lệnh hệ thống.

## Việc cần làm

### 17a. Lõi: kiểu thông báo + toast mới
- [x] `lib/notices.ts`: kiểu `Notice { id, tab, level, title, detail, at, key?, onOpen target }`, hàm `notify(...)` duy nhất: ghi vào lịch sử, quyết định toast / hệ điều hành / badge theo cài đặt (17c). Hàm thuần có test (gộp cùng nguồn trong vài phút, cắt 200 mục / 7 ngày, tính số chưa đọc và "có lỗi").
- [x] `toast()` hiện tại giữ chữ ký cũ (`kind: 'ok' | 'err'`) để ~60 chỗ gọi không phải sửa; thêm `level`, `tab`, `action` tùy chọn. Việc thông báo từ bộ theo dõi nền chuyển sang `notify()`.
- [x] `Toasts.tsx` + `styles.css`: thanh màu bên trái theo mức, nhãn tab + giờ, nút "Mở" / "Bỏ qua", thanh đếm ngược (tạm dừng khi rê chuột), lỗi không tự tắt, tối đa 3 + dòng "+N nữa" mở hộp thông báo. Nội dung từ Jira / MR / log luôn render dạng chữ (không HTML).
- [x] Gán mức đúng cho từng nguồn: AI xong = thành công; Jira đổi = thông tin; Remotes: pipeline lỗi / conflict = lỗi, review trễ hạn = cảnh báo, còn lại thông tin; Job xong = thành công / lỗi; Git: chỉ việc chạy lâu.
- [x] Job / Script và Git toast có `onOpen` (mở tab Job / repo liên quan).

### 17b. Hộp thông báo
- [x] Chuông ở thanh tiêu đề (`Shell.tsx`) với số chưa đọc; cam, đỏ nếu có lỗi chưa đọc. Phím `Ctrl+Shift+N` mở / đóng, `Esc` đóng; thêm vào bảng lệnh.
- [x] Hộp: lọc Tất cả / AI / Jira / Remotes / Job / Git (kèm số chưa đọc), nhóm Hôm nay / Hôm qua / Trước đó, bấm dòng = mở nơi liên quan + đánh dấu đã đọc, "Đọc hết", "Xóa hết", trạng thái trống.
- [x] Lưu lịch sử ở localStorage, bọc try / catch (chế độ riêng tư / bị chặn thì chỉ giữ trong bộ nhớ).

### 17c. Cài đặt thông báo (gom một chỗ)
- [x] Ma trận tab × (toast, hệ điều hành, badge) + "Không làm phiền" theo khung giờ + "chỉ báo hệ điều hành khi cửa sổ không được xem" + âm báo (chỉ cảnh báo / lỗi). Chỗ đặt: nút "Cài đặt thông báo" ở chân hộp thông báo và ở Tổng quan (thay công tắc `notify` chung; giá trị cũ `notify = 0` đọc thành "tắt hệ điều hành cho mọi tab" để không bật lại ngoài ý muốn).
- [x] "Loại sự kiện…" mở lại hộp cấu hình AI (`AiNotifyPanel`) và Jira (`JiraNotifyModal`) hiện có, không viết lại phần đó. Remotes và Job chưa có loại sự kiện riêng: nút ẩn, để mục "Sau" bên dưới.
- [x] Không làm phiền chặn toast + hệ điều hành + âm; badge và lịch sử vẫn cập nhật.

### 17d. Hệ điều hành + badge
- [x] `systemNotify` nhận tiêu đề dạng `Tab · Việc`, nội dung tối đa 3 dòng, tiền tố ⚠ cho lỗi; giữ giới hạn cắt 120 / 300 ký tự và chỉ hiện khi cửa sổ không focus (`electron/main.cjs`). Nút hành động (Mở / Bỏ qua) chỉ khi Electron hỗ trợ; macOS dùng bấm vào thân như hiện nay.
- [x] Badge: dùng chung một hàm tính (chấm xanh / số cam / số đỏ) cho `Shell.tsx`; thêm cho AI (chấm khi có phiên đang trả lời, số khi có lượt vừa xong chưa xem) và Job (chấm khi có job chạy, số đỏ khi job lỗi chưa xem). Con số tổng cho khay hệ thống (`setAttention`) dùng cùng nguồn.
- [x] Ô "Cần xử lý" ở Tổng quan (`lib/inbox.ts`) không đổi hành vi; chỉ kiểm không trùng số với badge.


> Ghi chú làm: Job / Git toast mở được trang liên quan (Git chỉ cho push/pull lỗi). Badge AI / Job tính từ lịch sử (số cam/đỏ, chấm xanh khi đang chạy); badge Jira / Remotes giữ nguồn cũ. Ô "Loại sự kiện…" chỉ có ở AI và Jira. Nút hành động hệ điều hành chưa làm (mục Sau).

### 17e. Hoàn tất
- [x] Cập nhật `design/README.md` (thêm dòng `Notifications.html`).
- [x] Ghi chú phát hành (mục 2.14.0 trong `src/releaseNotes.ts`, chưa phát hành).
- [ ] Kiểm bằng mắt từng tab (AI xong, Jira đổi, pipeline lỗi, script lỗi, fetch nhiều repo) cả khi cửa sổ không focus.

### Sau (chưa làm)
- [x] Loại sự kiện riêng theo tab trong Cài đặt thông báo (`EVENTS` + `settings.off`): Remotes (cần review, pipeline lỗi, thread mới, comment mới, conflict, chờ review lâu / trễ hạn), Job (xong / lỗi), Git, AI, Jira; ô Tất cả / từng tab / từng cột (bật một phần = gạch ngang). Sự kiện tắt không vào hộp thông báo.
- [x] Job: ngưỡng thời gian (chỉ báo script chạy lâu hơn N giây) – `jobMinSeconds` (mặc định 20, 0–3600) trong Cài đặt; script lỗi luôn báo (trước đây lỗi nhanh dưới 20 giây bị bỏ).
- [x] Sửa: nút Bỏ qua trên toast lệch / không giống nút – thiếu class `btn sm`.
- [x] Hộp thông báo cao cố định: thanh tab + chân (Đọc hết / Xóa hết / Cài đặt) đứng yên, chỉ danh sách cuộn; hàng tiêu đề cột của Cài đặt dính khi cuộn.
- [x] Thông báo hệ điều hành có nút hành động thật (Windows) nếu Electron API đủ ổn định – **quyết định không làm**: `Notification.actions` chỉ có trên macOS; Windows cần `toastXml` + đăng ký protocol kích hoạt, không thử được trên máy dev (macOS). Bấm vào thân thông báo vẫn mở đúng nơi. Xem lại khi Electron hỗ trợ actions trên Windows.

## Tiêu chí xong
- Mọi toast từ bộ theo dõi nền có nhãn tab, đúng mức màu, bấm "Mở" tới đúng nơi; Job / Git cũng bấm được.
- Lỗi không tự tắt; nhiều thông báo cùng lúc không che kín màn hình (tối đa 3 + dòng gộp).
- Đóng toast xong vẫn tìm lại được trong hộp thông báo; tải lại app, lịch sử còn (trong 7 ngày / 200 mục).
- Tắt hệ điều hành của một tab: không còn thông báo hệ điều hành của tab đó, toast và badge vẫn theo cài đặt riêng.
- Không có thao tác ghi, không thêm API, không lưu token hay nội dung ngoài tiêu đề / dòng mô tả đã hiện sẵn.

## Rủi ro
- Hai nguồn sự thật cho "chưa xem" (badge Jira / Remotes đang tính riêng ở `jiraWatch`, `remoteWatch`) với lịch sử mới: giữ badge hiện có làm nguồn cho Jira / Remotes, chỉ AI / Job tính từ lịch sử, tránh số lệch nhau.
- Lần chạy đầu sau nâng cấp: các bộ theo dõi đã có cơ chế "lần đầu chỉ ghi nhớ, không báo dồn"; giữ nguyên để lịch sử không bị đổ đầy.
- localStorage đầy / bị chặn: không được làm hỏng toast; chỉ mất lịch sử.
- Thông báo từ nhiều tab cùng lúc (poll 4 giây và 3 giây): cần gộp theo `tab + key` trong vài phút để không tràn hộp.
