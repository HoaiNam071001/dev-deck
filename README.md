# DevDeck

DevDeck là dashboard cục bộ cho dev, gồm hai trang:

- **AI**: lượng token đã dùng của Claude Code, Codex, Gemini CLI và Antigravity (theo phút / giờ / ngày, theo nhà cung cấp, model, dự án). Thống kê token đọc từ log cục bộ. Thẻ hạn mức Codex lấy dữ liệu qua Codex CLI của tài khoản ChatGPT đang đăng nhập; phần trăm và thời điểm reset do OpenAI trả về.
- **Git**: mọi repo trên máy, nhánh của từng repo, nhánh đang mở, trạng thái thay đổi, ahead/behind.

Kế hoạch từng giai đoạn nằm ở [plan/README.md](plan/README.md) (sắp tới: tạo/xóa nhánh, tạo/xóa repo).

## Chạy

```bash
npm install
npm run build   # build giao diện vào dist/
npm start       # http://localhost:4317
```

### App desktop (Electron)

```bash
npm run desktop   # build giao diện + mở cửa sổ app
npm run dist      # đóng gói release/DevDeck-<ver>-setup.exe và -portable.exe
npm run release   # tăng số phiên bản (x|y|z|X.Y.Z), đẩy main + tag vX.Y.Z
npm run install:mac  # macOS: build từ mã nguồn rồi thay /Applications/DevDeck.app (thoát app cũ, mở lại)
```

Tag `v*.*.*` kích hoạt workflow *Release* (`.github/workflows/release.yml`): build Windows rồi macOS trên GitHub, đính vào Release.
App hỏi Release mới nhất sau 5 giây khi mở, tải xong thì hỏi khởi động lại để cài. Chỉ `git push` thì app không biết, phải có tag mới.
Dữ liệu (`config.json`, `audit.log`) nằm ở `%APPDATA%/devdeck/data`. Bản build chưa ký số nên Windows SmartScreen sẽ cảnh báo.

macOS: cùng tag đó build thêm `DevDeck-<ver>-mac-arm64.zip` (Apple Silicon) và `-mac-x64.zip` (Intel). App không ký Developer ID nên không dùng được bộ cập nhật chuẩn (Squirrel); `electron/mac-update.cjs` tự làm: hỏi Release (5 giây sau khi mở, rồi mỗi 6 giờ), tải zip, so sha256 do GitHub công bố, hỏi khởi động lại, rồi thay `.app` tại chỗ và mở lại. Không cần mã nguồn. Nhật ký thay app: `~/Library/Application Support/devdeck/update.log`.

Cài lần đầu trên Mac: tải zip từ Release, giải nén, kéo DevDeck vào Applications. File tải bằng trình duyệt bị macOS chặn vì app chưa ký ("bị hỏng" / "không thể mở"), chạy một lần: `xattr -dr com.apple.quarantine /Applications/DevDeck.app`. Các lần cập nhật sau app tự tải nên không gặp lại.

### Chạy nền không cần Electron

Muốn server luôn sẵn ở `http://localhost:4317` mà không mở cửa sổ app (cần `npm run build` trước):

```bash
npm run service:install     # Task Scheduler: tự chạy node server/index.js mỗi lần đăng nhập, ẩn cửa sổ
npm run service:status
npm run service:uninstall
```

Dùng `pm2` cũng được: `npx pm2 start server/index.js --name devdeck && npx pm2 save` (tự chạy lúc khởi động cần `pm2-windows-startup` hoặc dùng Task Scheduler ở trên).
Task chạy dưới tài khoản hiện tại, không cần quyền admin; dữ liệu ở `data/` trong thư mục dự án.

Phát triển (hot reload, giao diện ở http://localhost:5183):

```bash
npm run dev
```

Kiểm thử:

```bash
npm test              # vitest: hàm thuần ở src/ (relTime, rootOf, nameFromUrl, CSV, gom biểu đồ…)
npm run test:server   # node: parseStatus, kiểm tra tên, thao tác nhánh / repo trên repo tạm, parser log AI, tự cập nhật macOS
npm run typecheck
```

Đổi cổng API bằng biến `PORT`. Đổi thư mục quét repo trong giao diện (nút "Thư mục quét", lưu ở `data/config.json`)
hoặc đặt biến `GIT_ROOTS` (nhiều thư mục ngăn cách bằng `;` trên Windows). Mặc định quét `~/Desktop`, sâu 4 cấp.

## Công nghệ

Vite + React 18 + TypeScript (strict), CSS thuần có sẵn chế độ sáng/tối, biểu đồ SVG tự vẽ. Server Node không phụ thuộc.

## Cấu trúc

```
server/   index.js (HTTP + static) · usage/ (adapter đọc log token: claude, codex, gemini) · git.js (lệnh git đọc) · git-actions.js (lệnh git ghi theo từng repo) · git-repos.js (tạo / clone / xóa repo)
src/      App.tsx · api.ts · pages/ · components/ · lib/
plan/     kế hoạch theo giai đoạn
```

## API

| Đường dẫn | Mô tả |
|---|---|
| `GET /api/account/codex` | Tài khoản ChatGPT trong Codex CLI và các cửa sổ hạn mức hiện tại |
| `GET /api/usage` | Mỗi phản hồi của model: nhà cung cấp, thời điểm, dự án, model, 4 loại token |
| `GET /api/ai/running` | AI đang chạy: tiến trình CLI (claude, codex, gemini) ghép với log → repo, nhánh, đang trả lời / rảnh, app chủ (`host`: VS Code, Cursor, terminal, chạy ngầm…); không dừng được tiến trình |
| `POST /api/ai/focus` | `{ id }`: đưa cửa sổ chứa phiên AI lên trước (Windows, macOS; macOS cần quyền Trợ năng để chọn đúng cửa sổ); `id` phải có trong lần quét của server |
| `GET /api/ai/done?since=<id>` | Các lượt AI vừa chạy xong (đã lọc theo cấu hình thông báo) + mã mới nhất `last` |
| `GET /api/ai/notify` · `PUT /api/ai/notify` | Cấu hình thông báo "AI xong" (công tắc, ngưỡng giây, nguồn, quy tắc bật / tắt theo thư mục) + thư mục đã thấy trong log + trạng thái hook Claude |
| `POST /api/ai/hook/install` | `{action: 'install' \| 'uninstall', dir?}`: ghi / gỡ hook Stop của DevDeck trong `settings.json` của tài khoản Claude (sao lưu `.devdeck-bak`) |
| `POST /api/ai/hook/stop` | Đích của hook Stop; cần header `x-devdeck-token` (token ngẫu nhiên ở `data/ai-hook-token`) |
| `GET /api/usage/sources` | Nguồn log đã dò: có thấy không, số file, số tin |
| `GET /api/git/repos[?rescan=1]` | Danh sách repo + nhánh hiện tại, trạng thái, ahead/behind |
| `GET /api/git/repo?path=` | Chi tiết một repo: nhánh local/remote, file thay đổi, 20 commit, remote, stash |
| `GET/PUT /api/git/config` | Thư mục gốc quét và độ sâu |
| `GET /api/git/diff?path=&file=&kind=&ref=` | Diff một tệp đã tách hunk (`kind`: staged / unstaged / untracked / stash). Tệp nhị phân hoặc > 500 KB chỉ trả cờ |
| `GET /api/git/stash?path=&ref=` | Các tệp (và số dòng +/−) của một stash |
| `POST /api/git/action` | Thao tác ghi trên một repo đã quét: stage, commit, fetch, pull, push, checkout (tùy chọn `stash` để tự cất thay đổi), tạo / đổi tên / xóa nhánh (local và remote), stash / stashApply / stashPop / stashDrop, worktreeAdd / worktreeRemove (có dry-run) / worktreePrune, stageHunk / unstageHunk (chỉ nhận `file` + `hash` hunk, server tự dựng patch). `dryRun: true` chỉ cho xóa nhánh, trả về điều sẽ xảy ra |
| `POST /api/git/repo-action` | `create` (git init + README / .gitignore tùy chọn), `delete` (dry-run rồi chuyển vào Thùng rác) |
| `POST /api/git/bulk` | Thao tác hàng loạt: `pullPlan` / `pullRun` (chỉ repo sạch, có upstream, chỉ behind, `--ff-only`), `cleanupPlan` / `cleanupRun` (xóa nhánh local đã merge bằng `-d`, chạy cần `confirmCount` đúng tổng nhánh). Mỗi repo một dòng audit |
| `POST /api/git/clone`, `GET /api/git/clone?id=` | Bắt đầu clone (trả `id`), hỏi tiến độ; `{action:'cancel', id}` để hủy và dọn bản dở |

## Nguồn log AI

| Nguồn | Thư mục mặc định | Đổi bằng biến môi trường |
|---|---|---|
| Claude Code | `~/.claude/projects` | `CLAUDE_CONFIG_DIR` |
| Codex | `~/.codex/sessions` | `CODEX_HOME` |
| Gemini CLI | `~/.gemini/tmp/*/chats` | `GEMINI_DIR` |
| Antigravity | `~/.gemini/antigravity/brain/*/.system_generated/logs/transcript.jsonl` | `ANTIGRAVITY_DIR` |

Parser Antigravity đã đối chiếu với log thật. Parser Codex đã chạy thử trên log thật (có số dòng, model, token, nhánh, project hợp lý). Parser Gemini CLI dựa trên định dạng log đã biết, chỉ kiểm thử bằng fixture (`node server/usage/test.js`), chưa kiểm chứng trên log thật. Antigravity không ghi project trong log nên tên project suy ra từ `~/.gemini/projects.json`, không khớp thì hiện `agy-<mã hội thoại>`. Nguồn không có thư mục thì hiện "chưa có".

## An toàn

Chỉ nghe `127.0.0.1`, từ chối Host khác localhost (chống DNS rebinding). Mọi lệnh git chạy bằng `execFile`, không qua shell,
và chỉ nhận đường dẫn nằm trong danh sách repo đã quét.

Thao tác ghi:
- Mỗi hành động là một hàm riêng trong `server/git-actions.js` (không nhận chuỗi lệnh tự do); tên nhánh qua `git check-ref-format`, chặn tên bắt đầu bằng `-`; API chỉ nhận `application/json`.
- Thao tác phá hủy cần xác nhận hai bước: giao diện bắt gõ lại tên, server kiểm lại `confirmName`. Xóa nhánh local dùng `-d`, chỉ dùng `-D` khi người dùng tick "vẫn xóa" cho nhánh chưa merge. Không xóa nhánh đang mở và nhánh mặc định. Chuyển nhánh bị từ chối khi còn thay đổi chưa commit.
- Tạo repo, clone, xóa repo chỉ làm trong các thư mục quét đã cấu hình (không phải chính thư mục gốc khi xóa). Clone chỉ nhận URL `https://`, `ssh://`, `git@`; tắt giao thức `ext`/`file`, không hỏi mật khẩu (dùng credential manager / ssh-agent có sẵn). Xóa repo chuyển vào Thùng rác chứ không xóa vĩnh viễn; không có Thùng rác thì từ chối.
- Hook Stop của Claude: chỉ ghi vào `settings.json` khi người dùng bấm cài (hai bước), giữ nguyên hook khác, sao lưu bản gốc một lần, từ chối nếu file không phải JSON. Endpoint nhận hook cần token ngẫu nhiên (so sánh hằng thời gian) và chỉ đọc `transcript_path` nằm trong thư mục log của tài khoản Claude đã thêm.
- Mở cửa sổ của phiên AI (`POST /api/ai/focus`, `server/ai-focus.js` + `server/windows.ps1`): thao tác hệ thống duy nhất của trang AI. Chỉ đưa cửa sổ lên trước (khôi phục nếu đang thu nhỏ); không đóng / dừng tiến trình, không gõ phím, không ghi dữ liệu. Client chỉ gửi `id` phiên; server tự tìm phiên trong lần quét của mình, tự liệt kê cửa sổ và chỉ truyền cho PowerShell một số nguyên `hwnd` lấy từ danh sách cửa sổ của máy (không có chuỗi nào từ client đi vào lệnh). Phiên chạy ngầm bị từ chối. Có ghi `audit.log`.
- Mọi thao tác ghi (kể cả lỗi) vào `data/audit.log`; không ghi `confirmName`, dry-run không được ghi.
