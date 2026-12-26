/**
 * Ghi chú phát hành, bản mới nhất ở đầu. Khi release: thêm một mục có `version` đúng số sắp phát hành
 * (scripts/release.sh sẽ từ chối nếu thiếu). Người dùng mở app lên bản mới sẽ thấy modal "Có gì mới".
 */
export type NoteTag = 'new' | 'improve' | 'fix'
export interface ReleaseNote { version: string; date: string; title: string; items: { tag: NoteTag; text: string }[] }

export const RELEASE_NOTES: ReleaseNote[] = [
  {
    version: '2.20.0',
    date: '2026-12-26',
    title: 'macOS tự cập nhật',
    items: [
      { tag: 'new', text: 'macOS: app tự tải bản mới, bấm "Cập nhật ngay" là cài xong và mở lại, không cần mã nguồn hay gõ lệnh.' },
      { tag: 'new', text: 'macOS: mỗi bản phát hành có sẵn file tải về cho máy Apple Silicon và Intel.' },
    ],
  },
  {
    version: '2.19.1',
    date: '2026-12-26',
    title: 'Logo mới',
    items: [
      { tag: 'improve', text: 'Logo mới hình tròn: cột biểu đồ to và rõ hơn, dễ nhận ra trên thanh taskbar và ở cỡ nhỏ.' },
    ],
  },
  {
    version: '2.19.0',
    date: '2026-12-09',
    title: 'Ticket liên quan gọn hơn: mã, trạng thái, người nhận',
    items: [
      { tag: 'improve', text: 'Mục "Liên quan" ở tab Đã ghim hiện mã ticket kèm badge trạng thái và avatar người nhận, không còn tiêu đề bị cắt dở.' },
      { tag: 'new', text: 'Rê chuột vào ticket liên quan để xem tên đầy đủ, trạng thái và người nhận trong một khung màu theo trạng thái.' },
    ],
  },
  {
    version: '2.18.2',
    date: '2026-12-08',
    title: 'Hạn mức Codex theo tài khoản ChatGPT',
    items: [
      { tag: 'fix', text: 'Thẻ Codex hiện đúng tài khoản đang đăng nhập trong Codex CLI, kèm phần trăm đã dùng, phần trăm còn lại và giờ reset do OpenAI trả về.' },
    ],
  },
  {
    version: '2.18.1',
    date: '2026-12-08',
    title: 'Sửa cửa sổ lệch khi dùng nhiều màn hình, tên thông báo Windows',
    items: [
      { tag: 'fix', text: 'Cửa sổ app không còn mở lệch, tràn ra ngoài mép màn hình khi bạn dùng nhiều màn hình hoặc màn hình phóng to cao.' },
      { tag: 'fix', text: 'Thông báo Windows hiện đúng tên "DevDeck" thay vì "electron.app.DevDeck".' },
    ],
  },
  {
    version: '2.18.0',
    date: '2026-12-08',
    title: 'So sánh token giữa nhiều ngày, tuần, tháng',
    items: [
      { tag: 'new', text: 'AI › So sánh: đặt cạnh nhau token của nhiều ngày, tuần hoặc tháng trên cùng một biểu đồ (mỗi kỳ một đường màu), kèm bảng tổng và % chênh so với kỳ đầu. Mặc định là hôm nay so với hôm qua; thêm tối đa 6 kỳ bằng nút "Kỳ trước nữa" hoặc chọn một ngày bất kỳ.' },
      { tag: 'new', text: 'AI › So sánh: chuyển giữa "Theo giờ / ngày" và "Tích lũy" để so cùng thời điểm khi kỳ hiện tại chưa kết thúc. Theo bộ lọc nhà cung cấp, dự án, nhánh đang chọn.' },
    ],
  },
  {
    version: '2.17.0',
    date: '2026-12-08',
    title: 'Ghim Jira kèm ticket liên quan, lọc thay đổi do bạn làm',
    items: [
      { tag: 'new', text: 'Jira › Đã ghim: khi ghim ticket, chọn thêm các ticket liên quan (lấy từ liên kết, epic / parent, sub-task trên Jira, hoặc nhập mã / dán link) để biết ghim này dùng để check cho ticket nào. Hiện thành chip dưới ghim, bấm để mở, sửa lại được bất cứ lúc nào.' },
      { tag: 'new', text: 'Jira › Chọn loại thông báo: thêm ô "Bỏ thay đổi do tôi làm" cho Việc của tôi và Đã ghim, để không bị báo những thay đổi chính bạn vừa thực hiện.' },
      { tag: 'new', text: 'Jira: avatar của ticket giao cho bạn có viền sáng nổi bật trong danh sách.' },
      { tag: 'improve', text: 'Hộp thông báo to hơn; mỗi nguồn (AI, Jira, Remotes, Job, Git) có icon và màu riêng, nút tab hiện số chưa đọc (đỏ khi có lỗi).' },
      { tag: 'improve', text: 'macOS: app tự kiểm tra bản mới trên GitHub và báo "Có bản X" ở thanh trạng thái, kèm lệnh cập nhật để chép (`git pull && npm run install:mac` trong thư mục mã nguồn). Lệnh này build lại và thay app trong Applications.' },
      { tag: 'improve', text: 'Modal ticket Jira (mở từ chip ticket trong MR / PR) làm lại: tiêu đề tối đa 2 dòng, chia tab Chi tiết / Làm tiếp / Cập nhật, cột thông tin bên phải.' },
      { tag: 'fix', text: 'Hộp thoại có tiêu đề dài (vd modal ticket Jira) không còn bị tràn ngang, mất một phần nội dung.' },
      { tag: 'fix', text: 'Cửa sổ app không còn mở lớn hơn màn hình làm mất một phần giao diện (khi đổi màn hình hoặc tỉ lệ hiển thị).' },
    ],
  },
  {
    version: '2.16.0',
    date: '2026-12-06',
    title: 'Thông báo theo từng sự kiện, bỏ hunk, token trên MR',
    items: [
      { tag: 'new', text: 'Cài đặt thông báo: ô Tất cả và ô của từng tab để bật / tắt nhanh, cùng danh sách sự kiện riêng của mỗi tab (vd Remotes: cần review, pipeline lỗi, comment mới, conflict…). Sự kiện bỏ tick thì không báo và không vào hộp thông báo.' },
      { tag: 'new', text: 'Cài đặt thông báo: chọn số giây tối thiểu để báo script chạy xong; script lỗi giờ luôn được báo, kể cả khi lỗi ngay.' },
      { tag: 'new', text: 'Git › Thay đổi: nút bỏ thay đổi của từng hunk chưa stage (có hỏi xác nhận, phần đã stage giữ nguyên).' },
      { tag: 'new', text: 'Dọn nhánh đã merge: liệt kê thêm nhánh trên remote đã merge và chép sẵn lệnh xóa để bạn tự chạy (DevDeck không tự xóa nhánh remote).' },
      { tag: 'new', text: 'Remotes: danh sách MR / PR hiện số token AI đã dùng trên nhánh nguồn khi có bản clone trên máy.' },
      { tag: 'improve', text: 'Hộp thông báo có chiều cao cố định: thanh tab và nút Đọc hết / Xóa hết / Cài đặt thông báo luôn nằm yên, chỉ danh sách cuộn.' },
      { tag: 'fix', text: 'Nút Bỏ qua trên toast hiện thành nút đúng kiểu, thẳng hàng với nút Mở.' },
      { tag: 'fix', text: 'AI › Đang chạy: phiên đang chờ lệnh chạy lâu (vd chạy test) không còn bị coi là rảnh; phiên được tính đang chạy tới khi lượt hỏi xong (tối đa 30 phút log không đổi).' },
    ],
  },
  {
    version: '2.15.1',
    date: '2026-12-03',
    title: 'Logo mới',
    items: [
      { tag: 'improve', text: 'DevDeck có logo riêng: icon app trên taskbar, desktop và bộ cài, cùng biểu tượng trên tab trình duyệt.' },
    ],
  },
  {
    version: '2.15.0',
    date: '2026-11-30',
    title: 'Trang AI đang chạy hỗ trợ macOS',
    items: [
      { tag: 'new', text: 'macOS: trang AI › Đang chạy nhận ra phiên đang mở ở VS Code, Cursor, Windsurf, JetBrains, Terminal, iTerm… và nút Mở cửa sổ đưa đúng cửa sổ đó lên trước. Cấp quyền Trợ năng (Accessibility) cho DevDeck để chọn đúng cửa sổ khi mở nhiều cửa sổ; chưa cấp thì chỉ đưa cả ứng dụng lên trước.' },
      { tag: 'improve', text: 'Phiên chỉ thấy qua log (extension trong editor) giờ cũng mở được cửa sổ editor tương ứng trên macOS, theo tên thư mục.' },
    ],
  },
  {
    version: '2.14.0',
    date: '2026-11-30',
    title: 'Hộp thông báo thống nhất và trang AI đang chạy mới',
    items: [
      { tag: 'new', text: 'Chuông ở thanh tiêu đề (Ctrl+Shift+N): xem lại mọi thông báo của AI, Jira, Remotes, Job và Git trong 7 ngày, lọc theo tab, bấm để mở đúng nơi.' },
      { tag: 'improve', text: 'Thông báo hiện có nhãn tab và màu theo mức (thông tin, thành công, cảnh báo, lỗi), nút Mở / Bỏ qua. Lỗi giữ tới khi bạn đóng, tối đa 3 thông báo cùng lúc, phần còn lại gộp lại.' },
      { tag: 'new', text: 'Cài đặt thông báo gom một chỗ: bật / tắt toast, thông báo hệ điều hành và badge cho từng tab, giờ không làm phiền, âm báo cho cảnh báo và lỗi.' },
      { tag: 'new', text: 'Thanh bên: AI và Job có badge số lượt vừa xong chưa xem (đỏ nếu có lỗi), chấm nhấp nháy khi đang chạy.' },
      { tag: 'new', text: 'Trang AI › Đang chạy: xem dạng lưới hoặc danh sách, tìm / lọc / nhóm / sắp xếp; mỗi thư mục là một khung gọn (mặc định 2 phiên, bấm +N để xem thêm), job của repo hiện ngay ở đầu khung. Bấm một phiên để mở chi tiết ở khung bên phải hoặc cửa sổ nổi: app chủ, token, tiến trình con.' },
      { tag: 'new', text: 'Trang AI › Đang chạy: ghim phiên quan trọng lên đầu (nút ghim ở khung chi tiết), phiên chạy ngầm hiện lệnh rút gọn (không lộ nội dung hay khoá API), và có khối "Đã kết thúc gần đây" liệt kê phiên của 24 giờ qua để xem lại.' },
      { tag: 'new', text: 'Trang AI: mỗi phiên đang chạy cho biết nó nằm ở app nào (VS Code, Cursor, Windows Terminal, Git Bash, JetBrains hay chạy ngầm) và có nút Mở cửa sổ để đưa đúng cửa sổ đó lên trước (Windows). Phiên chạy ngầm hiện nhãn riêng, không có cửa sổ để mở.' },
    ],
  },
  {
    version: '2.13.0',
    date: '2026-11-30',
    title: 'Git dạng lưới, gom phiên AI theo thư mục, chọn loại thông báo Jira',
    items: [
      { tag: 'new', text: 'Git: chuyển giữa dạng Danh sách và Lưới. Thẻ lưới có trạng thái, nhánh, ticket Jira, commit cuối và nút Fetch / Pull / Push / VS Code hiện khi rê chuột. Repo đã ghim nổi màu vàng ở cả hai dạng.' },
      { tag: 'new', text: 'Trang AI: nút "Đang chạy" ở thanh bên để chỉ xem các dự án đang có AI chạy, có chấm báo đang trả lời hay đang rảnh.' },
      { tag: 'improve', text: 'Tổng quan: danh sách Project Remotes ở thanh bên đưa project có CI lỗi của bạn hoặc MR chờ bạn review lên đầu.' },
      { tag: 'new', text: 'AI đang chạy: các phiên cùng thư mục gộp thành một thẻ (repo, nhánh, số phiên, trạng thái chung), kèm dải số tổng quan và thanh lọc theo nguồn. Màu thẻ, thanh lọc và dải số tách nhau rõ hơn.' },
      { tag: 'improve', text: 'AI đang chạy: mỗi phiên Claude hiện tên hội thoại (tên bạn đặt bằng `/rename` hoặc tên Claude tự đặt) thay vì chỉ ghi "Claude".' },
      { tag: 'new', text: 'Jira: chọn loại thay đổi được báo riêng cho Việc của tôi và Đã ghim (trạng thái, comment, người nhận, ưu tiên, sprint), chỉ báo comment khi có người nhắc tôi, chỉ báo khi ticket sang trạng thái chọn trước. Mở từ chuông ở trang Jira hoặc bảng lệnh.' },
    ],
  },
  {
    version: '2.12.0',
    date: '2026-11-30',
    title: 'Xem AI và job đang chạy, token chi tiết dạng biểu đồ',
    items: [
      { tag: 'new', text: 'Trang AI có tab "Đang chạy": thấy Claude, Codex, Gemini nào đang mở, ở repo và nhánh nào, đang trả lời hay đang rảnh. Chỉ theo dõi, không dừng được tiến trình.' },
      { tag: 'new', text: 'Tổng quan: panel gọn "AI đang chạy" kèm nút mở trang AI.' },
      { tag: 'new', text: 'Tab "Đang chạy": dưới mỗi phiên AI hiện các job (test, dev server, build) đang chạy trong repo đó; bấm để mở tab Job.' },
      { tag: 'new', text: 'Thanh bên trái: mục AI có số phiên đang trả lời.' },
      { tag: 'new', text: 'Tab Chi tiết của trang AI hiện dạng biểu đồ cột ngang cho dễ nhìn, có nút chuyển về dạng bảng.' },
      { tag: 'new', text: 'Remotes: chi tiết MR / PR có dòng thời gian (comment chung, push, đổi reviewer / nhãn, merge), người được giao, nhãn, milestone; ô comment gợi ý @mention.' },
      { tag: 'improve', text: 'Remotes: tab Repositories có kiểu Lưới; menu chuột phải không còn bị cắt mất ở mép khung.' },
    ],
  },
  {
    version: '2.11.0',
    date: '2026-11-29',
    title: 'Remotes có tab Repositories, tab Test của job hiện lỗi ngay dưới file lỗi',
    items: [
      { tag: 'new', text: 'Remotes: tab Repositories liệt kê project theo chủ sở hữu (của tôi / tổ chức / người khác).' },
      { tag: 'new', text: 'Job test (vitest ≥ 3 có cài reporter): file lỗi hiện luôn dòng lỗi đầu tiên ngay bên dưới, khỏi phải mở log.' },
      { tag: 'improve', text: 'macOS: bật tiến độ test cho vitest tự động qua một khối trong `~/.zshrc`.' },
      { tag: 'improve', text: 'macOS: ẩn nút "Kiểm tra cập nhật" vì bản này chưa có cập nhật tự động.' },
    ],
  },
  {
    version: '2.10.0',
    date: '2026-11-29',
    title: 'Giao diện sát thiết kế hơn, Tổng quan nhiều việc hơn, Làm tiếp ticket luôn tạo được nhánh',
    items: [
      { tag: 'new', text: 'Tổng quan: "Cần xử lý" có thêm MR / PR bị CI lỗi, hạn mức AI từ 75% và job test có file lỗi; có chip lọc theo nguồn và nút "Xong hết". Thêm các thẻ Repo ghim, MR / PR của tôi, AI hôm nay, Job và Ticket.' },
      { tag: 'new', text: 'Chi tiết MR / PR có 4 ô trạng thái (CI, Approve, Thread, Conflict) ở đầu khung; tab Test của job có bộ lọc "Lỗi", tự mở sẵn khi có file lỗi.' },
      { tag: 'new', text: 'macOS: icon khay đơn sắc theo menu bar sáng / tối, hiện số việc cần chú ý cạnh icon.' },
      { tag: 'improve', text: 'Ticket Jira, tab "Làm tiếp": luôn chọn được repo để tạo nhánh và tự sửa tên nhánh, kể cả khi chưa repo nào có nhánh cùng project (trước đây chỉ hiện dòng hướng dẫn).' },
      { tag: 'improve', text: 'Nút "Dừng" job hiện vòng xoay "Đang dừng…" trong lúc xử lý.' },
      { tag: 'improve', text: 'Khung chung, thanh bên, nút, chip và ô chỉ số chỉnh lại gọn hơn; ô chỉ số tách thẻ riêng. Trang AI: hạn mức thành hàng thẻ gọn, chọn khoảng thời gian và kiểu biểu đồ ngay trên đầu, cột biểu đồ không phình khi ít mốc.' },
    ],
  },
  {
    version: '2.9.0',
    date: '2026-11-28',
    title: 'Giao diện mới: màu chính chàm, Tổng quan gom việc, chi tiết panel hoặc cửa sổ nổi',
    items: [
      { tag: 'new', text: 'Tổng quan là bảng tổng hợp: hàng chỉ số Git / Remotes / Jira / AI / Job và mục "Cần xử lý" gom việc từ mọi trang (review trễ, ticket có thay đổi, repo chưa push / pull / commit); bấm "Xong" để ẩn trên máy, mục tự hiện lại khi có thay đổi.' },
      { tag: 'new', text: 'Chi tiết repo, job, MR / PR và ticket Jira mở được ở khung bên phải hoặc cửa sổ nổi; bấm nút để chuyển, kéo mép để đổi độ rộng, app nhớ lựa chọn theo từng trang.' },
      { tag: 'new', text: 'Trang AI có biểu đồ đường theo repo để so xu hướng token giữa các repo; khoảng thời gian chọn bằng một hàng nút.' },
      { tag: 'new', text: 'Trang Git: nút "Commit & Push", gợi ý mã ticket từ tên nhánh, nội dung commit đang gõ không bị mất khi đổi khung chi tiết.' },
      { tag: 'new', text: 'Trang Jira: ô tìm (phím /), lọc "Có gì mới / Việc của tôi / Đã ghim", chuông thay đổi chưa xem, phím J / K / P / E; trang Job có hàng chỉ số, nhóm theo repo và lọc theo loại; trang Remotes bấm ô chỉ số để lọc nhanh.' },
      { tag: 'improve', text: 'Màu chính đổi sang chàm cho nút chính, mục đang chọn, tab và link; xanh lá giờ chỉ dùng cho trạng thái "sạch / qua / đang chạy" nên nhìn là phân biệt được ngay.' },
      { tag: 'improve', text: 'Panel trái nhớ độ rộng riêng cho từng trang (kéo mép, phím ←/→, bấm đúp để về mặc định).' },
    ],
  },
  {
    version: '2.8.0',
    date: '2026-11-28',
    title: 'Jira, thông báo khi AI xong, token AI theo nhánh, Git hàng loạt, chạy script npm',
    items: [
      { tag: 'new', text: 'Trang Jira riêng (Cmd/Ctrl+6): kết nối Jira Cloud hoặc Server / Data Center bằng token, xem ticket giao cho bạn và ticket đã ghim (dán link hoặc mã là ghim được), theo dõi việc của người khác theo người hoặc JQL, và nhận thông báo khi ticket đổi trạng thái, có comment mới, đổi người nhận / ưu tiên / sprint. Mọi thứ lưu trên máy, mặc định chỉ đọc.' },
      { tag: 'new', text: 'Chip ticket Jira ở tên nhánh và MR / PR; bấm để xem chi tiết, mở nhánh hoặc MR đã nối, hoặc tạo nhánh từ ticket (mẫu tên sửa được). Tạo MR / PR tự điền tiêu đề và link ticket.' },
      { tag: 'new', text: 'Bật ghi cho account Jira (xác nhận hai bước) để đổi trạng thái ngay trên dòng ticket, gửi comment và ghi giờ; có gợi ý chuyển "In Review" / "Done" theo MR và gợi ý thời gian từ commit của bạn.' },
      { tag: 'new', text: 'Thông báo khi AI chạy xong một câu hỏi (Claude Code qua hook Stop, Codex / Gemini / Antigravity qua log), bật tắt theo nguồn và theo thư mục; mở bằng nút chuông ở trang AI hoặc lệnh "Thông báo AI" trong Cmd/Ctrl+K.' },
      { tag: 'new', text: 'Tab Script ở chi tiết repo: chạy script của package.json (cả package con), thêm tham số, xem log màu có tìm và sao chép, ghim script hay dùng, mở nhanh cổng dev server và dừng được. Báo khi script chạy lâu kết thúc; thoát app thì các script đang chạy tự dừng.' },
      { tag: 'new', text: 'Tab Chi tiết của trang AI có bảng "Theo nhánh" và "Phiên ngốn nhiều nhất", thanh bên lọc theo nhánh khi đã chọn dự án. Số liệu theo nhánh có với Claude Code và Codex.' },
      { tag: 'new', text: 'Chi tiết repo hiện token AI của nhánh đang mở (hôm nay / tổng) và token của từng nhánh ở tab Nhánh; chi tiết MR / PR hiện token của nhánh nguồn nếu máy có bản clone.' },
      { tag: 'new', text: 'Menu "⋯" ở trang Git: Pull tất cả (chỉ repo sạch, chỉ fast-forward) và Dọn nhánh đã merge, luôn xem trước theo từng repo / nhánh, bỏ tick được, xóa nhánh cần gõ lại số lượng. Có thể chọn nhiều repo bằng ô tick làm phạm vi.' },
    ],
  },
  {
    version: '2.7.0',
    date: '2026-11-28',
    title: 'Theo dõi job trên macOS, Remotes liệt kê đủ project',
    items: [
      { tag: 'new', text: 'Tab Jobs chạy được trên macOS (và Linux): thấy test, dev server, build đang chạy trong repo, kèm RAM, CPU, cổng đang mở, và dừng cả cây tiến trình. Bước tự bật tiến độ vitest bằng NODE_OPTIONS vẫn chỉ có trên Windows; trên Mac hãy thêm cờ --reporter=devdeck-reporter vào lệnh.' },
      { tag: 'fix', text: 'Panel Project của Remotes giờ liệt kê mọi repo của account (tối đa 300), kể cả repo chưa có MR / PR, thay vì chỉ các repo đang có MR / PR.' },
      { tag: 'improve', text: 'Project trùng tên ở các chủ khác nhau hiện kèm owner (vd owner/tipme-web) để phân biệt.' },
    ],
  },
  {
    version: '2.6.0',
    date: '2026-11-27',
    title: 'Git: stash, worktree, diff theo hunk',
    items: [
      { tag: 'new', text: 'Tab Stash trong chi tiết repo: cất thay đổi đang làm dở (kèm ghi chú, tùy chọn gồm tệp mới), xem tệp và diff của từng stash, áp dụng, lấy lại hoặc xóa. Chuyển nhánh khi còn thay đổi giờ có nút "Stash rồi chuyển".' },
      { tag: 'new', text: 'Tab Worktree: làm song song nhiều nhánh trên cùng một repo, mỗi nhánh một thư mục. Thêm, mở bằng VS Code / Terminal / Explorer, xóa (cảnh báo khi còn thay đổi chưa commit) và dọn worktree hỏng. Worktree được gom vào repo chính thay vì hiện thành repo riêng, và job chạy trong worktree hiện đúng nhánh.' },
      { tag: 'new', text: 'Xem diff từng tệp ngay trong tab Thay đổi (số dòng, màu +/−, gập hunk) và stage / bỏ stage từng hunk. Phím tắt: ↑↓ chọn tệp, `]` `[` hunk kế / trước, `s` stage hunk, `u` bỏ stage hunk.' },
      { tag: 'new', text: 'Hàng đợi review có thêm chế độ "MR của tôi đang chờ": mỗi MR / PR của bạn hiện từng reviewer chưa phản hồi và đã chờ bao lâu, màu theo mức chờ.' },
      { tag: 'fix', text: 'MR đã conflict từ lâu không còn bị báo "MR bị conflict" lặp lại khi GitLab / GitHub tạm trả trạng thái "chưa rõ".' },
      { tag: 'fix', text: 'Thông báo (toast) luôn hiện phía trên hộp thoại đang mở thay vì bị che.' },
    ],
  },
  {
    version: '2.5.0',
    date: '2026-11-27',
    title: 'Hàng đợi review, so sánh dự án, xuất CSV, chạy nền',
    items: [
      { tag: 'new', text: 'Remotes có tab hàng đợi review: MR / PR chờ bạn xem, thời gian chờ, độ lớn và trạng thái riêng (chưa xem / đang xem / chờ tác giả sửa / cần xem lại). Quá hạn thì nhắc một lần; số MR chờ hiện ở Tổng quan, thanh bên và khay hệ thống.' },
      { tag: 'new', text: 'Thanh bên Remotes có badge số thread review mới chưa xem.' },
      { tag: 'new', text: 'Biểu đồ token có chế độ "So sánh dự án" (6 dự án lớn nhất + Khác); xuất CSV kèm cột theo dự án, hoặc cả bảng nhà cung cấp / model / dự án ở tab Chi tiết.' },
      { tag: 'new', text: 'Chạy DevDeck nền không cần Electron: `npm run service:install` (Task Scheduler).' },
      { tag: 'fix', text: 'Bấm vào thông báo MR / PR (hệ thống hoặc toast) giờ mở đúng MR / PR đó, kể cả khi bộ lọc Remotes đang che nó.' },
      { tag: 'improve', text: 'Banner lỗi ở mọi trang có nút "Thử lại"; danh sách hơn 200 repo chỉ dựng các hàng đang xem nên cuộn mượt.' },
      { tag: 'improve', text: 'Chữ phụ và màu lỗi sáng hơn để đạt tương phản 4.5:1 trên mọi nền khối; nút xóa dùng chữ tối cho dễ đọc.' },
    ],
  },
  {
    version: '2.4.0',
    date: '2026-11-27',
    title: 'Git: quản lý nhánh và repo ngay trong app',
    items: [
      { tag: 'new', text: 'Xóa nhánh local (gõ lại tên để xác nhận, nhánh chưa merge phải tick "vẫn xóa"), xóa nhánh trên remote, đổi tên nhánh.' },
      { tag: 'new', text: 'Tạo nhánh từ HEAD hoặc từ một nhánh khác.' },
      { tag: 'new', text: 'Tạo repo mới (README, .gitignore tùy chọn) và clone từ URL có thanh tiến độ, hủy được.' },
      { tag: 'new', text: 'Xóa repo khỏi máy: xem trước thay đổi và nhánh chưa push sẽ mất, gõ tên repo để xác nhận, repo được chuyển vào Thùng rác.' },
      { tag: 'improve', text: 'Chuyển nhánh bị từ chối kèm lý do khi còn thay đổi chưa commit; danh sách repo dài cuộn mượt hơn.' },
    ],
  },
  {
    version: '2.3.1',
    date: '2026-11-27',
    title: 'Sửa giao diện modal "Có gì mới"',
    items: [
      { tag: 'fix', text: 'Nút "Đã hiểu" dính đáy modal, không còn khoảng trống bên dưới khi nội dung ngắn.' },
      { tag: 'improve', text: 'Chữ mô tả từng mục dịu hơn, dễ phân biệt với tiêu đề phiên bản.' },
    ],
  },
  {
    version: '2.3.0',
    date: '2026-11-27',
    title: 'Chuyển trang nhanh hơn, nhớ bộ lọc, chu kỳ làm mới',
    items: [
      { tag: 'new', text: 'Dữ liệu được cache: quay lại trang là hiện ngay, rồi làm mới ngầm nếu đã cũ (Git, Token AI, Jobs, Remotes…).' },
      { tag: 'new', text: 'Thanh trạng thái hiện lúc tải gần nhất, thời gian tải và dropdown chọn chu kỳ tự làm mới (tắt, 10 giây đến 10 phút) cho từng trang.' },
      { tag: 'improve', text: 'Bộ lọc nhiều lựa chọn (phạm vi, nhóm theo ở Remotes; nhà cung cấp, khoảng thời gian ở Token AI) chuyển sang dropdown.' },
      { tag: 'improve', text: 'Nhớ thêm lựa chọn qua trang và lần mở app: khoảng thời gian / dự án Token AI, root và tab ở Git, thư mục lọc ở Jobs, ô tìm Remotes.' },
      { tag: 'fix', text: 'Bản đóng gói dùng cổng cố định nên ghim và bộ lọc không còn mất sau khi đóng app.' },
      { tag: 'fix', text: 'Chạy từ mã nguồn không còn đụng bản đã cài đang mở (userData, dữ liệu và cổng riêng).' },
    ],
  },
  {
    version: '2.2.0',
    date: '2026-11-27',
    title: 'Remotes: pipeline, thông báo và thao tác ghi',
    items: [
      { tag: 'new', text: 'Tab Pipelines: pipeline GitLab / workflow run GitHub Actions gần nhất, xem job theo stage, job lỗi kèm đoạn cuối log (GitLab).' },
      { tag: 'new', text: 'Thông báo khi MR / PR của bạn có comment mới, pipeline lỗi, conflict, hoặc có MR mới cần bạn review.' },
      { tag: 'new', text: 'Thao tác ghi (tắt mặc định, bật bằng nút ✎ ở account): resolve và trả lời thread, approve, merge, tạo MR / PR từ nhánh, chạy lại job lỗi. Mọi thao tác ghi vào data/audit.log.' },
      { tag: 'new', text: 'Chi tiết MR / PR có thêm card "Chạy ở máy này": đối chiếu job test đang chạy ở local với trạng thái CI cùng nhánh.' },
      { tag: 'new', text: 'Phạm vi "Tất cả" xem cả MR / PR của người khác trong các project bạn tham gia, và là phạm vi mặc định.' },
      { tag: 'improve', text: 'Danh sách project cố định, sắp xếp theo tên; ghim và ẩn ngay trong danh sách, project đã ẩn nằm ở nút dính cuối panel trái.' },
      { tag: 'improve', text: 'Đổi bộ lọc không còn làm mất project đang chọn; lựa chọn project được nhớ lại sau khi mở app.' },
    ],
  },
]

const parts = (v: string) => v.split('.').map((n) => parseInt(n, 10) || 0)
/** So sánh số phiên bản dạng X.Y.Z: âm nếu a < b. */
export function cmpVersion(a: string, b: string): number {
  const x = parts(a), y = parts(b)
  for (let i = 0; i < 3; i++) if ((x[i] ?? 0) !== (y[i] ?? 0)) return (x[i] ?? 0) - (y[i] ?? 0)
  return 0
}

/**
 * Các mục cần hiện khi mở phiên bản `current`: mọi bản trong khoảng (seen, current].
 * Chưa có `seen` (lần đầu / bản cũ chưa có tính năng này) thì chỉ hiện đúng bản hiện tại.
 */
export function notesToShow(current: string, seen: string | null, notes: ReleaseNote[] = RELEASE_NOTES): ReleaseNote[] {
  return notes.filter((n) => cmpVersion(n.version, current) <= 0 && (seen ? cmpVersion(n.version, seen) > 0 : n.version === current))
}
