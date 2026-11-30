// Giai đoạn 16b: biết phiên AI chạy ở app nào (VS Code, Cursor, terminal…) và đưa cửa sổ đó lên trước.
// Chỉ có MỘT thao tác hệ thống: focus cửa sổ (Windows). Không đóng / dừng tiến trình, không gõ phím, không ghi dữ liệu.
// Server chỉ nhận id phiên do chính nó quét; hwnd truyền cho PowerShell là số nguyên lấy từ danh sách cửa sổ của máy, không phải chuỗi từ client.
const path = require('path')
const { execFile } = require('child_process')

const WIN = process.platform === 'win32'
const MAC = process.platform === 'darwin'
const SCRIPT = path.join(__dirname, 'windows.ps1').replace('app.asar' + path.sep, 'app.asar.unpacked' + path.sep)

/** Loại app chủ → nhãn hiển thị. `bg` = chạy ngầm (không có cửa sổ). `unknown` = phiên chỉ thấy qua log. */
const LABEL = { vscode: 'VS Code', cursor: 'Cursor', windsurf: 'Windsurf', jetbrains: 'JetBrains', wt: 'Windows Terminal', gitbash: 'Git Bash', console: 'Cửa sổ dòng lệnh', terminal: 'Terminal', bg: 'Chạy ngầm', unknown: 'Không rõ' }
/** Đuôi tiêu đề cửa sổ của editor ("… - Visual Studio Code"): để khớp cửa sổ khi chưa biết tiến trình chủ. */
/** macOS: tên tiến trình của editor (tiêu đề cửa sổ mac không có đuôi tên app). */
const APP_RE = /^(code( - insiders)?|cursor|windsurf)$/i
const TITLE_RE = { vscode: /visual studio code/i, cursor: /\bcursor\b/i, windsurf: /\bwindsurf\b/i }

const baseName = (name) => String(name || '').toLowerCase().replace(/\.(exe|cmd|bat)$/, '')
const SHELL = /^(cmd|powershell|pwsh|bash|sh|zsh|fish|nu|wsl)$/
const DETACHED = /^(sshd|svchost|services|taskeng|taskhostw|cron|crond|launchd|systemd|init|wslhost|winlogon)$/

/** macOS: tên bundle `.app` ngoài cùng trong đường dẫn tiến trình → loại app (Code Helper nằm trong cùng .app nên cùng loại). */
const MAC_APP = [
  [/^visual studio code( - insiders)?$/, 'vscode'], [/^cursor$/, 'cursor'], [/^windsurf$/, 'windsurf'],
  [/^(intellij idea.*|webstorm|pycharm.*|phpstorm|rider|goland|clion|datagrip|rubymine|android studio.*)$/, 'jetbrains'],
  [/^(terminal|iterm2?|warp|ghostty|alacritty|kitty|wezterm|hyper|tabby|rio)$/, 'terminal'],
]
function macAppKind(p) {
  const m = /\/([^/]+)\.app\//.exec(String(p || ''))
  if (!m) return null
  const n = m[1].toLowerCase()
  for (const [re, kind] of MAC_APP) if (re.test(n)) return kind
  return null
}

/** Loại app của một tiến trình theo tên (và đường dẫn trên macOS), hoặc null. */
function appKind(name, exePath) {
  const mac = macAppKind(exePath)
  if (mac) return mac
  const n = baseName(name)
  if (/^code(\s-\sinsiders)?$/.test(n)) return 'vscode'
  if (n === 'cursor') return 'cursor'
  if (n === 'windsurf') return 'windsurf'
  if (n === 'windowsterminal' || n === 'wt') return 'wt'
  if (n === 'mintty') return 'gitbash'
  if (/^(idea|webstorm|pycharm|phpstorm|rider|goland|clion|datagrip|rubymine|studio)(64)?$/.test(n)) return 'jetbrains'
  if (/^(gnome-terminal|konsole|xterm|alacritty|kitty|wezterm-gui|tilix|iterm2|terminal)/.test(n)) return 'terminal'
  return null
}

/**
 * App chủ của một tiến trình: đi ngược cây tiến trình cha tới app đầu tiên nhận ra, rồi lên tiếp tới tiến trình
 * gốc cùng app (VS Code có nhiều tiến trình Code.exe lồng nhau, cửa sổ thuộc tiến trình gốc).
 * all: [{pid, ppid, name}] mọi tiến trình. Trả {kind, label, pid}; pid = tiến trình sở hữu cửa sổ (0 nếu không có).
 */
function hostOf(proc, all) {
  const byPid = new Map(all.map((p) => [p.pid, p]))
  const seen = new Set([proc.pid])
  let cur = byPid.get(proc.ppid)
  let shell = null, sawExplorer = false
  for (let i = 0; cur && i < 40 && !seen.has(cur.pid); i++) {
    seen.add(cur.pid)
    const n = baseName(cur.name)
    const kind = appKind(cur.name, cur.path)
    if (kind) {
      let root = cur
      for (let up = byPid.get(root.ppid); up && appKind(up.name, up.path) === kind && !seen.has(up.pid); up = byPid.get(root.ppid)) { seen.add(up.pid); root = up }
      return { kind, label: LABEL[kind], pid: root.pid }
    }
    if (DETACHED.test(n)) return { kind: 'bg', label: LABEL.bg, pid: 0 }
    if (SHELL.test(n) && !shell) shell = cur
    if (n === 'explorer') sawExplorer = true
    cur = byPid.get(cur.ppid)
  }
  // Shell mở từ Explorer / Start = cửa sổ console cổ điển; cửa sổ thuộc conhost con của shell (nếu thấy), không thì thuộc shell
  if (shell && sawExplorer) {
    const con = all.find((p) => /^(conhost|openconsole)$/.test(baseName(p.name)) && p.ppid === shell.pid)
    return { kind: 'console', label: LABEL.console, pid: (con || shell).pid }
  }
  return { kind: 'bg', label: LABEL.bg, pid: 0 }
}

/** Host cho phiên chỉ thấy qua log (không có tiến trình): thường là extension trong editor, chưa biết editor nào. */
const logHost = () => ({ kind: 'unknown', label: LABEL.unknown, pid: 0 })

const escRe = (s) => String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
/** Tên thư mục xuất hiện trong tiêu đề cửa sổ như một từ riêng ("file.ts - goerp-web - Visual Studio Code"). */
const titleHas = (title, name) => !!name && new RegExp('(^|[\\s\\[(•·|\\\\/])' + escRe(name) + '($|[\\s\\])•·|\\\\/])', 'i').test(title)

/** Tên thư mục để khớp tiêu đề: từ cwd đi lên tới thư mục repo (VS Code thường mở thư mục gốc repo). */
function folderNames(item) {
  const out = []
  const stop = String(item.repoPath || '').replace(/[\\/]+$/, '').replace(/\//g, '\\').toLowerCase()
  let dir = String(item.cwd || '').replace(/[\\/]+$/, '').replace(/\//g, '\\')
  for (let i = 0; dir && i < 6; i++) {
    out.push(path.win32.basename(dir))
    if (!stop || dir.toLowerCase() === stop) break
    const up = path.win32.dirname(dir)
    if (up === dir) break
    dir = up
  }
  if (!out.length && item.repo) out.push(item.repo)
  return [...new Set(out.filter(Boolean))]
}

/**
 * Chọn cửa sổ để focus. windows: [{hwnd, pid, title, cls}] theo thứ tự z (cửa sổ trên cùng trước).
 * Trả {window, guess} hoặc {reason}: 'background' (chạy ngầm), 'no-window' (không thấy cửa sổ).
 * guess = true khi nhiều cửa sổ cùng khớp / không khớp tên thư mục nên chọn cửa sổ dùng gần nhất.
 */
function pickWindow(item, windows) {
  const host = item.host || logHost()
  if (host.kind === 'bg') return { reason: 'background' }
  const names = folderNames(item)
  const matches = (w) => names.some((n) => titleHas(w.title, n))
  const title = TITLE_RE[host.kind]
  let cands
  if (host.kind === 'unknown') cands = windows.filter((w) => (Object.values(TITLE_RE).some((re) => re.test(w.title)) || (w.mac && APP_RE.test(w.app || ''))) && matches(w))
  else if (host.pid) cands = windows.filter((w) => w.pid === host.pid && (!title || w.coarse || w.mac || title.test(w.title)))
  else cands = []
  if (host.kind === 'console' && !cands.length) cands = windows.filter((w) => w.cls === 'ConsoleWindowClass' && matches(w))
  if (!cands.length) return { reason: 'no-window' }
  if (host.kind === 'unknown') return { window: cands[0], guess: true } // chưa biết editor nào, chỉ biết tên thư mục
  if (cands.length === 1) return { window: cands[0], guess: false }
  // Nhiều cửa sổ: ưu tiên cửa sổ có tên thư mục; trùng nhiều hoặc không khớp cái nào → đoán cửa sổ trên cùng
  const hit = cands.filter(matches)
  return { window: (hit[0] || cands[0]), guess: hit.length !== 1 }
}

const run = (args) => new Promise((resolve, reject) => {
  execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', SCRIPT, ...args], { timeout: 25000, windowsHide: true, maxBuffer: 4 * 1024 * 1024 }, (err, stdout) => {
    if (err) return reject(err)
    try { resolve(JSON.parse(String(stdout).trim() || 'null')) } catch (e) { reject(e) }
  })
})

/** Danh sách cửa sổ thấy được (Windows). */
async function listWindowsWin() {
  const r = await run(['-Mode', 'list'])
  return (Array.isArray(r) ? r : []).filter((w) => Number.isInteger(w.hwnd) && Number.isInteger(w.pid))
    .map((w) => ({ hwnd: w.hwnd, pid: w.pid, title: String(w.title || ''), cls: String(w.cls || '') }))
}

// macOS: dùng System Events (JXA). Đọc tiêu đề cửa sổ cần quyền Accessibility cho app đang chạy server; chưa cấp thì
// vẫn liệt kê được ứng dụng (coarse) và chỉ đưa cả ứng dụng lên trước, không chọn được cửa sổ.
// "hwnd" trên macOS = pid * 10000 + số thứ tự cửa sổ (1-based; 0 = cả ứng dụng): số nguyên do server tự tính từ danh sách của máy.
const MAC_LIST = `const se = Application('System Events'), wins = [], apps = []; let denied = false
for (const p of se.processes.whose({ backgroundOnly: false })()) {
  const pid = p.unixId(), app = p.name(); apps.push({ pid })
  try { p.windows.name().forEach((t, i) => wins.push({ pid, idx: i + 1, app, title: String(t || '') })) } catch (e) { denied = true }
}
JSON.stringify({ denied, apps, wins })`
const MAC_SPAN = 10000
const osa = (args) => new Promise((resolve, reject) => {
  execFile('osascript', args, { timeout: 15000, maxBuffer: 4 * 1024 * 1024 }, (err, stdout) => err ? reject(err) : resolve(String(stdout).trim()))
})

/** Gộp kết quả JXA thành danh sách cửa sổ cùng dạng với Windows. */
function parseMacWindows(out) {
  let r
  try { r = JSON.parse(out) } catch { return [] }
  const wins = (r.wins || []).filter((w) => Number.isInteger(w.pid) && Number.isInteger(w.idx) && w.idx > 0 && w.idx < MAC_SPAN)
    .map((w) => ({ hwnd: w.pid * MAC_SPAN + w.idx, pid: w.pid, title: String(w.title || ''), cls: '', app: String(w.app || ''), mac: true }))
  // Không đọc được cửa sổ (thiếu quyền) hoặc ứng dụng không có cửa sổ nào: dùng mục cả ứng dụng
  const has = new Set(wins.map((w) => w.pid))
  const coarse = (r.apps || []).filter((a) => Number.isInteger(a.pid) && (r.denied || !has.has(a.pid))).map((a) => ({ hwnd: a.pid * MAC_SPAN, pid: a.pid, title: '', cls: '', coarse: true }))
  return [...wins, ...coarse]
}
const listWindowsMac = async () => parseMacWindows(await osa(['-l', 'JavaScript', '-e', MAC_LIST]))

/** Đưa cửa sổ lên trước trên macOS. h = pid * 10000 + idx; chỉ số nguyên được ghép vào script. */
async function focusWindowMac(h) {
  if (!Number.isInteger(h) || h < MAC_SPAN) return { ok: false }
  const pid = Math.floor(h / MAC_SPAN), idx = h % MAC_SPAN
  const raise = idx ? `; try { p.windows[${idx - 1}].actions.byName('AXRaise').perform() } catch (e) {}` : ''
  const out = await osa(['-l', 'JavaScript', '-e', `const p = Application('System Events').processes.whose({ unixId: ${pid} })[0]; p.frontmost = true${raise}; 'ok'`])
  return { ok: out === 'ok' }
}

/**
 * Đưa cửa sổ của phiên lên trước. item: phần tử của /api/ai/running (do server tự quét).
 * Trả {ok, reason?, guess?, kind, title?}. reason: unsupported | background | no-window | blocked | error.
 */
async function focus(item, deps) {
  const kind = (item.host || logHost()).kind
  if (!deps) {
    if (WIN) deps = { listWindows: listWindowsWin, focusWindow: (hwnd) => run(['-Mode', 'focus', '-Hwnd', String(hwnd)]) }
    else if (MAC) deps = { listWindows: listWindowsMac, focusWindow: focusWindowMac }
    else return { ok: false, reason: 'unsupported', kind }
  }
  if (kind === 'bg') return { ok: false, reason: 'background', kind }
  let picked
  try { picked = pickWindow(item, await deps.listWindows()) } catch (e) { return { ok: false, reason: 'error', kind, error: e.message } }
  if (!picked.window) return { ok: false, reason: picked.reason, kind }
  try {
    const r = await deps.focusWindow(picked.window.hwnd)
    return { ok: !!(r && r.ok), reason: r && r.ok ? undefined : 'blocked', guess: picked.guess || !!picked.window.coarse, kind, title: picked.window.title }
  } catch (e) { return { ok: false, reason: 'error', kind, error: e.message } }
}

module.exports = { hostOf, logHost, focus, _test: { parseMacWindows, appKind, pickWindow, folderNames, titleHas } }
