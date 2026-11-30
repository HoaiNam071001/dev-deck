// Giai đoạn 16b: biết phiên AI chạy ở app nào (VS Code, Cursor, terminal…) và đưa cửa sổ đó lên trước.
// Chỉ có MỘT thao tác hệ thống: focus cửa sổ (Windows). Không đóng / dừng tiến trình, không gõ phím, không ghi dữ liệu.
// Server chỉ nhận id phiên do chính nó quét; hwnd truyền cho PowerShell là số nguyên lấy từ danh sách cửa sổ của máy, không phải chuỗi từ client.
const path = require('path')
const { execFile } = require('child_process')

const WIN = process.platform === 'win32'
const SCRIPT = path.join(__dirname, 'windows.ps1').replace('app.asar' + path.sep, 'app.asar.unpacked' + path.sep)

/** Loại app chủ → nhãn hiển thị. `bg` = chạy ngầm (không có cửa sổ). `unknown` = phiên chỉ thấy qua log. */
const LABEL = { vscode: 'VS Code', cursor: 'Cursor', windsurf: 'Windsurf', jetbrains: 'JetBrains', wt: 'Windows Terminal', gitbash: 'Git Bash', console: 'Cửa sổ dòng lệnh', terminal: 'Terminal', bg: 'Chạy ngầm', unknown: 'Không rõ' }
/** Đuôi tiêu đề cửa sổ của editor ("… - Visual Studio Code"): để khớp cửa sổ khi chưa biết tiến trình chủ. */
const TITLE_RE = { vscode: /visual studio code/i, cursor: /\bcursor\b/i, windsurf: /\bwindsurf\b/i }

const baseName = (name) => String(name || '').toLowerCase().replace(/\.(exe|cmd|bat)$/, '')
const SHELL = /^(cmd|powershell|pwsh|bash|sh|zsh|fish|nu|wsl)$/
const DETACHED = /^(sshd|svchost|services|taskeng|taskhostw|cron|crond|launchd|systemd|init|wslhost|winlogon)$/

/** Loại app của một tiến trình theo tên, hoặc null. */
function appKind(name) {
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
    const kind = appKind(cur.name)
    if (kind) {
      let root = cur
      for (let up = byPid.get(root.ppid); up && appKind(up.name) === kind && !seen.has(up.pid); up = byPid.get(root.ppid)) { seen.add(up.pid); root = up }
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
  const stop = String(item.repoPath || '').replace(/[\\/]+$/, '').toLowerCase()
  let dir = String(item.cwd || '').replace(/[\\/]+$/, '')
  for (let i = 0; dir && i < 6; i++) {
    out.push(path.win32.basename(dir.replace(/\//g, '\\')))
    if (!stop || dir.toLowerCase() === stop) break
    const up = path.win32.dirname(dir.replace(/\//g, '\\'))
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
  if (host.kind === 'unknown') cands = windows.filter((w) => Object.values(TITLE_RE).some((re) => re.test(w.title)) && matches(w))
  else if (host.pid) cands = windows.filter((w) => w.pid === host.pid && (!title || title.test(w.title)))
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
async function listWindows() {
  const r = await run(['-Mode', 'list'])
  return (Array.isArray(r) ? r : []).filter((w) => Number.isInteger(w.hwnd) && Number.isInteger(w.pid))
    .map((w) => ({ hwnd: w.hwnd, pid: w.pid, title: String(w.title || ''), cls: String(w.cls || '') }))
}

/**
 * Đưa cửa sổ của phiên lên trước. item: phần tử của /api/ai/running (do server tự quét).
 * Trả {ok, reason?, guess?, kind, title?}. reason: unsupported | background | no-window | blocked | error.
 */
async function focus(item, deps = { listWindows, focusWindow: (hwnd) => run(['-Mode', 'focus', '-Hwnd', String(hwnd)]) }) {
  const kind = (item.host || logHost()).kind
  if (!WIN && deps.listWindows === listWindows) return { ok: false, reason: 'unsupported', kind }
  if (kind === 'bg') return { ok: false, reason: 'background', kind }
  let picked
  try { picked = pickWindow(item, await deps.listWindows()) } catch (e) { return { ok: false, reason: 'error', kind, error: e.message } }
  if (!picked.window) return { ok: false, reason: picked.reason, kind }
  try {
    const r = await deps.focusWindow(picked.window.hwnd)
    return { ok: !!(r && r.ok), reason: r && r.ok ? undefined : 'blocked', guess: picked.guess, kind, title: picked.window.title }
  } catch (e) { return { ok: false, reason: 'error', kind, error: e.message } }
}

module.exports = { hostOf, logHost, focus, _test: { appKind, pickWindow, folderNames, titleHas } }
