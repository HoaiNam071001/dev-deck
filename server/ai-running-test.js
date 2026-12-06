// Kiểm thử ghép tiến trình AI với log (giai đoạn 16): dữ liệu mẫu, không phụ thuộc máy chạy
const assert = require('assert')
const { _test: t } = require('./ai-running')

const win = process.platform === 'win32'
const P = (s) => (win ? s.replace(/\//g, '\\') : s)

assert.strictEqual(t.classify({ name: 'claude.exe', cmd: 'claude' }), 'claude')
assert.strictEqual(t.classify({ name: 'codex', cmd: 'codex' }), 'codex')
assert.strictEqual(t.classify({ name: 'node.exe', cmd: 'node C:\\Users\\a\\npm\\node_modules\\@openai\\codex\\bin\\codex.js' }), 'codex')
assert.strictEqual(t.classify({ name: 'node', cmd: 'node /usr/lib/node_modules/@anthropic-ai/claude-code/cli.js --resume' }), 'claude')
assert.strictEqual(t.classify({ name: 'node', cmd: 'node vite.js' }), null)
assert.strictEqual(t.classify({ name: 'claude.exe', cmd: 'C:\\Users\\a\\AppData\\Local\\AnthropicClaude\\app-1\\claude.exe --type=renderer' }), null, 'app desktop không phải CLI')

const repos = [P('/w/shop-web'), P('/w/shop-web/packages/ui'), P('/w/dev-deck')]
assert.strictEqual(t.repoOf(P('/w/shop-web/src/x'), repos), P('/w/shop-web'))
assert.strictEqual(t.repoOf(P('/w/shop-web/packages/ui/src'), repos), P('/w/shop-web/packages/ui'), 'đường dẫn dài nhất thắng')
assert.strictEqual(t.repoOf(P('/w/shop-web-old'), repos), null, 'không khớp nửa tên thư mục')

const now = 1_000_000_000
const S = (o) => ({ source: 'claude', projectPath: P('/w/shop-web'), project: 'shop-web', branch: 'main', session: 's', mtime: now - 60000, ...o })
// 1 tiến trình, log đổi 5 giây trước → bận, lấy nhánh từ log
let r = t.build([{ pid: 10, ppid: 1, source: 'claude', cwd: P('/w/shop-web/src'), start: '2026-11-30T01:00:00Z' }], [S({ mtime: now - 5000, branch: 'fix/x' })], repos, now)
assert.deepStrictEqual([r.length, r[0].state, r[0].branch, r[0].repo, r[0].via, r[0].guess], [1, 'busy', 'fix/x', 'shop-web', 'proc', false])
// tiến trình con cùng nguồn chỉ tính một lần
r = t.build([{ pid: 10, ppid: 1, source: 'codex', cwd: P('/w/dev-deck'), start: 'a' }, { pid: 11, ppid: 10, source: 'codex', cwd: P('/w/dev-deck'), start: 'b' }], [], repos, now)
assert.strictEqual(r.length, 1)
// hai tiến trình cùng thư mục, hai phiên log → mỗi tiến trình một phiên, đánh dấu đoán
r = t.build([{ pid: 1, ppid: 0, source: 'claude', cwd: P('/w/shop-web'), start: 'a' }, { pid: 2, ppid: 0, source: 'claude', cwd: P('/w/shop-web'), start: 'b' }], [S({ session: 'a', mtime: now - 1000 }), S({ session: 'b' })], repos, now)
assert.strictEqual(r.length, 2); assert.ok(r.every((x) => x.guess)); assert.deepStrictEqual(r.map((x) => x.session).sort(), ['a', 'b'])
// không có log khớp → rảnh, không đoán
r = t.build([{ pid: 3, ppid: 0, source: 'gemini', cwd: P('/w/dev-deck'), start: 'a' }], [], repos, now)
assert.deepStrictEqual([r[0].state, r[0].guess, r[0].branch], ['idle', false, ''])
// lượt hỏi chưa xong (đang chạy test: log im 3 phút) vẫn bận; quá 30 phút thì thôi; log-only cũng hiện
r = t.build([{ pid: 10, ppid: 1, source: 'claude', cwd: P('/w/shop-web'), start: 'a' }], [S({ mtime: now - 3 * 60000, turn: true })], repos, now)
assert.strictEqual(r[0].state, 'busy', 'tool đang chạy = bận')
r = t.build([{ pid: 10, ppid: 1, source: 'claude', cwd: P('/w/shop-web'), start: 'a' }], [S({ mtime: now - 3 * 60000, turn: false })], repos, now)
assert.strictEqual(r[0].state, 'idle')
r = t.build([], [S({ mtime: now - 10 * 60000, turn: true })], repos, now)
assert.deepStrictEqual([r.length, r[0].state], [1, 'busy'], 'log-only đang chạy tool lâu vẫn hiện')
r = t.build([], [S({ mtime: now - 40 * 60000, turn: true })], repos, now)
assert.strictEqual(r.length, 0)
// phiên chỉ có log: hiện nếu mới (≤ 5 phút), ẩn nếu cũ
r = t.build([], [S({ mtime: now - 30000 }), S({ session: 'old', mtime: now - 10 * 60000 })], repos, now)
assert.deepStrictEqual([r.length, r[0].via, r[0].pid], [1, 'log', 0])
// phiên rảnh lâu (> 30 phút): vẫn ghép log ghi sau lúc mở tiến trình để giữ tên / nhánh; log ghi trước lúc mở thì không
{
  const H = 3600000, start = new Date(now - 2 * H).toISOString()
  r = t.build([{ pid: 7, ppid: 0, source: 'claude', cwd: P('/w/shop-web'), start }], [S({ session: 'cu', mtime: now - 3 * H, title: 'Cũ' }), S({ session: 'moi', mtime: now - H, title: 'Sửa giỏ hàng', branch: 'fix/cart' })], repos, now)
  assert.deepStrictEqual([r.length, r[0].session, r[0].title, r[0].branch, r[0].state], [1, 'moi', 'Sửa giỏ hàng', 'fix/cart', 'idle'])
  r = t.build([{ pid: 7, ppid: 0, source: 'claude', cwd: P('/w/shop-web'), start }], [S({ session: 'cu', mtime: now - 3 * H, title: 'Cũ' })], repos, now)
  assert.deepStrictEqual([r[0].session, r[0].title], ['', ''], 'log trước lúc mở tiến trình không phải của phiên này')
}
// Tiến trình con của phiên (MCP, node…): chỉ tên, theo độ sâu, không lấy dòng lệnh; giới hạn số lượng, chống chu trình
const tree = [{ pid: 1, ppid: 0, name: 'claude.exe' }, { pid: 2, ppid: 1, name: 'node.exe', cmd: 'node server.js --api-key=SECRET' }, { pid: 3, ppid: 2, name: 'esbuild.exe' }, { pid: 4, ppid: 1, name: 'cmd.exe' }, { pid: 9, ppid: 8, name: 'khac.exe' }]
let d = t.descendants(1, tree)
assert.deepStrictEqual(d.map((x) => [x.pid, x.name, x.depth]), [[2, 'node', 1], [3, 'esbuild', 2], [4, 'cmd', 1]])
assert.ok(!JSON.stringify(d).includes('SECRET'), 'không lộ dòng lệnh')
assert.strictEqual(t.descendants(1, [{ pid: 1, ppid: 0, name: 'a' }, { pid: 2, ppid: 1, name: 'combat' }, { pid: 3, ppid: 1, name: 'x.EXE' }])[0].name, 'combat', 'chỉ bỏ đuôi .exe thật')
assert.strictEqual(t.descendants(1, tree, 2).length, 2)
assert.strictEqual(t.descendants(1, [{ pid: 1, ppid: 2, name: 'a' }, { pid: 2, ppid: 1, name: 'b' }]).length, 1, 'chu trình ppid không treo')
r = t.build([{ pid: 10, ppid: 1, source: 'claude', cwd: P('/w/shop-web'), start: 'a', kids: d }], [], repos, now)
assert.strictEqual(r[0].children.length, 3)
// Lệnh rút gọn: chỉ tên cờ, không lộ prompt / khoá / đường dẫn
let c = t.safeCmd('claude -p "tóm tắt log: mật khẩu là 123" --output-format json --api-key=SECRET123', 'claude')
assert.strictEqual(c, 'claude -p --output-format --api-key')
assert.ok(!/123|SECRET|tóm/.test(c))
assert.strictEqual(t.safeCmd('node C:\\x\\claude-code\\cli.js', 'claude'), 'claude')
assert.strictEqual(t.safeCmd('', 'codex'), 'codex')
// Lịch sử: phiên hết hạn log-only nhưng còn trong 24 giờ, không trùng phiên đang chạy
const H = (session, ago, o = {}) => S({ session, mtime: now - ago, title: 'T' + session, ...o })
const run = [{ source: 'claude', session: 'live' }]
const hist = t.history([H('live', 1000), H('old1', 2 * 3600e3), H('old2', 30 * 60e3), H('ancient', 30 * 3600e3), H('other', 3600e3, { source: 'codex', session: 'live' })], run, repos, now)
assert.deepStrictEqual(hist.map((x) => x.source + '|' + x.session), ['claude|old2', 'codex|live', 'claude|old1'], 'cùng id nhưng khác nguồn thì không phải phiên đang chạy; quá 24 giờ bị bỏ')
assert.strictEqual(hist[0].repo, 'shop-web')
console.log('ok ai-running')
