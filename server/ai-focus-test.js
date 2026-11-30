// Test nhận diện app chủ + chọn cửa sổ (fixture cây tiến trình / danh sách cửa sổ giả, không đụng máy thật).
const assert = require('assert')
const f = require('./ai-focus')
const t = f._test

const P = (pid, ppid, name) => ({ pid, ppid, name })
const ai = P(100, 90, 'claude.exe')

// VS Code: claude → pwsh → Code.exe (ptyHost) → Code.exe (gốc, sở hữu cửa sổ) → explorer
let tree = [P(1, 0, 'explorer.exe'), P(10, 1, 'Code.exe'), P(20, 10, 'Code.exe'), P(30, 20, 'pwsh.exe'), P(90, 30, 'node.exe'), ai]
assert.deepStrictEqual(f.hostOf(ai, tree), { kind: 'vscode', label: 'VS Code', pid: 10 }, 'lên tới Code.exe gốc')
// Extension: claude là con của extension host (Code.exe)
assert.strictEqual(f.hostOf(P(100, 20, 'claude.exe'), tree).pid, 10)
assert.strictEqual(f.hostOf(P(100, 20, 'claude.exe'), [P(10, 1, 'Cursor.exe'), P(20, 10, 'Cursor.exe')]).kind, 'cursor')
// Windows Terminal, Git Bash, JetBrains
assert.strictEqual(f.hostOf(ai, [P(5, 1, 'WindowsTerminal.exe'), P(6, 5, 'pwsh.exe'), P(90, 6, 'node.exe')]).kind, 'wt')
assert.strictEqual(f.hostOf(ai, [P(5, 1, 'mintty.exe'), P(6, 5, 'bash.exe'), P(90, 6, 'node.exe')]).kind, 'gitbash')
assert.strictEqual(f.hostOf(ai, [P(5, 1, 'idea64.exe'), P(90, 5, 'node.exe')]).kind, 'jetbrains')
// cmd mở từ Explorer: console, cửa sổ thuộc conhost con của shell
let h = f.hostOf(ai, [P(1, 0, 'explorer.exe'), P(6, 1, 'cmd.exe'), P(7, 6, 'conhost.exe'), P(90, 6, 'node.exe')])
assert.deepStrictEqual([h.kind, h.pid], ['console', 7])
// Chạy ngầm: cha là sshd / dịch vụ, hoặc không có shell từ Explorer
assert.strictEqual(f.hostOf(ai, [P(2, 0, 'sshd.exe'), P(6, 2, 'bash.exe'), P(90, 6, 'node.exe')]).kind, 'bg')
assert.strictEqual(f.hostOf(ai, [P(2, 0, 'node.exe'), P(90, 2, 'node.exe')]).kind, 'bg')
assert.strictEqual(f.hostOf(ai, [P(1, 0, 'explorer.exe'), P(6, 1, 'node.exe'), P(90, 6, 'node.exe')]).kind, 'bg', 'có Explorer nhưng không có shell = ngầm')
// Chu trình ppid (PID bị tái dùng) không làm treo
assert.strictEqual(f.hostOf(P(1, 2, 'x'), [P(1, 2, 'x'), P(2, 1, 'y')]).kind, 'bg')
assert.strictEqual(t.appKind('Code - Insiders.exe'), 'vscode')
assert.strictEqual(t.appKind('node.exe'), null)

// Tên thư mục để khớp tiêu đề: từ cwd lên tới repo
assert.deepStrictEqual(t.folderNames({ cwd: 'C:\\w\\shop-web\\src\\app', repoPath: 'C:\\w\\shop-web' }), ['app', 'src', 'shop-web'])
assert.deepStrictEqual(t.folderNames({ cwd: '', repo: 'x' }), ['x'])
assert.ok(t.titleHas('index.ts - shop-web - Visual Studio Code', 'shop-web'))
assert.ok(!t.titleHas('shop-web-2 - Visual Studio Code', 'shop-web'), 'không khớp nửa tên')
assert.ok(t.titleHas('shop-web [WSL: Ubuntu] - Visual Studio Code', 'shop-web'))

// Chọn cửa sổ
const W = (hwnd, pid, title, cls = 'Chrome_WidgetWin_1') => ({ hwnd, pid, title, cls })
const item = (o) => ({ id: 'claude:100', cwd: 'C:\\w\\shop-web', repoPath: 'C:\\w\\shop-web', repo: 'shop-web', host: { kind: 'vscode', label: 'VS Code', pid: 10 }, ...o })
let r = t.pickWindow(item(), [W(1, 10, 'api - Visual Studio Code'), W(2, 10, 'a.ts - shop-web - Visual Studio Code'), W(3, 99, 'shop-web - Chrome')])
assert.deepStrictEqual([r.window.hwnd, r.guess], [2, false], 'đúng một cửa sổ khớp tên thư mục')
r = t.pickWindow(item(), [W(1, 10, 'shop-web - Visual Studio Code'), W(2, 10, 'b.ts - shop-web - Visual Studio Code')])
assert.deepStrictEqual([r.window.hwnd, r.guess], [1, true], 'hai cửa sổ cùng tên: lấy cửa sổ trên cùng, đánh dấu đoán')
r = t.pickWindow(item(), [W(1, 10, 'api - Visual Studio Code'), W(2, 10, 'web - Visual Studio Code')])
assert.deepStrictEqual([r.window.hwnd, r.guess], [1, true], 'không cửa sổ nào khớp tên: đoán')
assert.strictEqual(t.pickWindow(item(), [W(1, 77, 'shop-web - Visual Studio Code')]).reason, 'no-window', 'cửa sổ của tiến trình khác không tính')
assert.strictEqual(t.pickWindow(item({ host: { kind: 'bg', pid: 0 } }), [W(1, 10, 'x')]).reason, 'background')
// Một cửa sổ terminal duy nhất: không đoán
r = t.pickWindow(item({ host: { kind: 'wt', pid: 5 } }), [W(1, 5, 'Windows PowerShell', 'CASCADIA_HOSTING_WINDOW_CLASS')])
assert.deepStrictEqual([r.window.hwnd, r.guess], [1, false])
// Console cổ điển: cửa sổ thuộc conhost; không thấy thì khớp theo lớp + tên thư mục
r = t.pickWindow(item({ host: { kind: 'console', pid: 7 } }), [W(1, 7, 'cmd', 'ConsoleWindowClass')])
assert.strictEqual(r.window.hwnd, 1)
r = t.pickWindow(item({ host: { kind: 'console', pid: 7 } }), [W(1, 8, 'C:\\w\\shop-web - claude', 'ConsoleWindowClass')])
assert.strictEqual(r.window.hwnd, 1)
// Phiên chỉ thấy qua log: tìm cửa sổ editor có tên thư mục; luôn là đoán
r = t.pickWindow(item({ host: { kind: 'unknown', pid: 0 } }), [W(1, 3, 'shop-web - Chrome'), W(2, 4, 'shop-web - Cursor')])
assert.deepStrictEqual([r.window.hwnd, r.guess], [2, true])
assert.strictEqual(t.pickWindow(item({ host: { kind: 'unknown', pid: 0 } }), [W(1, 3, 'abc')]).reason, 'no-window')

// focus(): gọi đúng hwnd, báo blocked khi Windows chặn, không gọi gì khi chạy ngầm
;(async () => {
  const calls = []
  const deps = (ok) => ({ listWindows: async () => [W(5, 10, 'shop-web - Visual Studio Code')], focusWindow: async (hwnd) => { calls.push(hwnd); return { ok } } })
  let x = await f.focus(item(), deps(true))
  assert.deepStrictEqual([x.ok, x.guess, calls], [true, false, [5]])
  x = await f.focus(item(), deps(false))
  assert.deepStrictEqual([x.ok, x.reason], [false, 'blocked'])
  calls.length = 0
  x = await f.focus(item({ host: { kind: 'bg', pid: 0 } }), deps(true))
  assert.deepStrictEqual([x.ok, x.reason, calls.length], [false, 'background', 0])
  x = await f.focus(item(), { listWindows: async () => { throw new Error('boom') }, focusWindow: async () => ({ ok: true }) })
  assert.deepStrictEqual([x.ok, x.reason], [false, 'error'])
  console.log('ok ai-focus')
})().catch((e) => { console.error(e); process.exit(1) })
