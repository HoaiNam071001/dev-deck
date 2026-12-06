// Theo dõi AI nào đang chạy trên máy (giai đoạn 16). Chỉ đọc: danh sách tiến trình (tên, dòng lệnh, cwd) + mtime / dòng cuối của log AI.
// Không đọc nội dung hội thoại, không có thao tác ghi hay dừng tiến trình.
const fs = require('fs')
const path = require('path')
const git = require('./git')
const jobs = require('./jobs')
const { parseCached } = require('./usage/util')
const { sessionTitle } = require('./usage/title')
const aiFocus = require('./ai-focus')
const { readText } = require('./usage/done')

const ADAPTERS = [require('./usage/claude'), require('./usage/codex'), require('./usage/gemini'), require('./usage/antigravity')]
const WIN = process.platform === 'win32'
const BUSY_MS = 20 * 1000 // log đổi trong 20 giây gần nhất = đang trả lời
const HOT_MS = 30 * 60 * 1000 // log đổi trong 30 phút: ghép được với mọi tiến trình cùng thư mục
// Log cũ hơn (tới 24 giờ) chỉ ghép khi được ghi sau lúc tiến trình mở: giữ được tên / nhánh của phiên rảnh lâu
const WIDE_MS = 24 * 60 * 60 * 1000
const LOG_ONLY_MS = 5 * 60 * 1000 // phiên không thấy tiến trình: chỉ hiện khi log đổi trong 5 phút
// Lượt hỏi chưa xong (vd đang chạy test: log im tới khi lệnh xong) vẫn tính là bận tới 30 phút sau lần ghi cuối
const TURN_MS = 30 * 60 * 1000
const RELIST_MS = 15 * 1000
const CACHE_MS = 4 * 1000

const norm = (p) => (WIN ? String(p || '').replace(/\//g, '\\') : String(p || '')).replace(/[\\/]+$/, '').toLowerCase()
const sepOf = () => (WIN ? '\\' : '/')
const within = (child, parent) => !!parent && (child === parent || child.startsWith(parent + sepOf()))

/** Tên nguồn AI nếu tiến trình là CLI AI, không thì null. Bỏ app desktop (Electron) và tiến trình con của trình duyệt. */
function classify(p) {
  const name = String(p.name || '').toLowerCase().replace(/\.(exe|cmd|bat)$/, '')
  const cmd = String(p.cmd || '')
  if (/--type=|AnthropicClaude|WindowsApps|\.app[\\/]Contents/i.test(cmd)) return null
  if (name === 'claude' || name === 'codex' || name === 'gemini') return name
  if (name === 'node' || name === 'bun') {
    if (/@anthropic-ai[\\/]claude-code|[\\/]claude(\.js|\.mjs|\.exe)?(\s|"|$)/i.test(cmd)) return 'claude'
    if (/@openai[\\/]codex|[\\/]codex(\.js|\.mjs)?(\s|"|$)/i.test(cmd)) return 'codex'
    if (/@google[\\/]gemini-cli|[\\/]gemini(\.js|\.mjs)?(\s|"|$)/i.test(cmd)) return 'gemini'
  }
  return null
}

/**
 * Lệnh chạy của một phiên, rút gọn để hiện ra: tên chương trình AI + tên các cờ, BỎ mọi giá trị và đối số
 * (prompt của người dùng, khoá API, đường dẫn). vd 'claude -p "tóm tắt" --output-format json' → 'claude -p --output-format'.
 */
function safeCmd(cmd, source) {
  const toks = String(cmd || '').match(/"[^"]*"|'[^']*'|\S+/g) || []
  const flags = toks.filter((t) => /^--?[A-Za-z][\w-]*/.test(t)).map((t) => t.replace(/=.*$/, '')).filter((t) => t.length <= 40)
  return [source, ...flags].join(' ').slice(0, 90)
}

/** Phiên đã hết (không còn tiến trình, log im quá 5 phút) nhưng có hoạt động trong 24 giờ qua: [{source, session, title, repo, ...}], mới nhất trước, tối đa `max`. */
function history(sessions, running, repoPaths, now = Date.now(), max = 20) {
  const live = new Set(running.map((r) => r.source + '|' + r.session))
  return sessions
    .filter((s) => !live.has(s.source + '|' + s.session) && now - s.mtime <= WIDE_MS)
    .sort((a, b) => b.mtime - a.mtime)
    .slice(0, max)
    .map((s) => {
      const repoPath = s.projectPath ? repoOf(s.projectPath, repoPaths) : null
      return { source: s.source, session: s.session, title: s.title || '', cwd: s.projectPath || '', repoPath: repoPath || '', repo: repoPath ? path.basename(repoPath) : s.project || '', branch: s.branch || '', lastActive: new Date(s.mtime).toISOString() }
    })
}

/** Tiến trình con cháu của `pid` (chỉ tên file chạy, không lấy dòng lệnh vì có thể chứa khoá API): [{pid, name, depth}], tối đa `max`. */
function descendants(pid, all, max = 12) {
  const kids = new Map()
  for (const p of all) { if (!kids.has(p.ppid)) kids.set(p.ppid, []); kids.get(p.ppid).push(p) }
  const out = [], seen = new Set([pid])
  const walk = (id, depth) => {
    for (const c of (kids.get(id) || []).sort((a, b) => a.pid - b.pid)) {
      if (out.length >= max) return
      if (seen.has(c.pid)) continue
      seen.add(c.pid)
      out.push({ pid: c.pid, name: String(c.name || '').replace(/\.(exe|cmd|bat)$/i, ''), depth })
      walk(c.pid, depth + 1)
    }
  }
  walk(pid, 1)
  return out
}

/** Repo đã quét chứa `cwd` (đường dẫn dài nhất thắng); null nếu cwd không nằm trong repo nào. */
function repoOf(cwd, repoPaths) {
  const c = norm(cwd)
  let best = null
  for (const r of repoPaths) { const n = norm(r); if (within(c, n) && (!best || n.length > norm(best).length)) best = r }
  return best
}

/**
 * Ghép tiến trình với phiên log. procs: [{pid, ppid, source, cwd, start}]; sessions: [{source, projectPath, project, branch, session, mtime}].
 * Trả về danh sách đang chạy, mới nhất trước.
 */
/** Mốc mở tiến trình (ms) hoặc null nếu không rõ. */
const started = (p) => { const t = p.start ? Date.parse(p.start) : NaN; return Number.isFinite(t) ? t : null }

/** Bận: log vừa đổi, hoặc lượt hỏi chưa xong (tool đang chạy, chờ model) và log chưa im quá TURN_MS. */
const busy = (s, now) => !!s && (now - s.mtime < BUSY_MS || (!!s.turn && now - s.mtime <= TURN_MS))

function build(procs, sessions, repoPaths, now = Date.now()) {
  const ids = new Set(procs.map((p) => p.pid))
  // Tiến trình con cùng nguồn (vd codex.cmd → node → codex.exe) chỉ tính một lần, ở gốc
  const roots = procs.filter((p) => !procs.some((q) => q.pid === p.ppid && q.source === p.source && ids.has(q.pid)))
  const used = new Set()
  const out = []
  const groups = new Map()
  for (const p of roots) { const k = p.source + '|' + norm(p.cwd); if (!groups.has(k)) groups.set(k, []); groups.get(k).push(p) }
  for (const p of [...roots].sort((a, b) => String(a.start).localeCompare(String(b.start)))) {
    const c = norm(p.cwd)
    const cands = sessions
      .filter((s) => s.source === p.source && !used.has(s) && c && (within(c, norm(s.projectPath)) || within(norm(s.projectPath), c)))
      .filter((s) => now - s.mtime <= HOT_MS || (started(p) !== null && s.mtime >= started(p)))
      .sort((a, b) => b.mtime - a.mtime)
    const s = cands[0]
    if (s) used.add(s)
    const repoPath = p.cwd ? repoOf(p.cwd, repoPaths) : s && s.projectPath ? repoOf(s.projectPath, repoPaths) : null
    const shared = groups.get(p.source + '|' + c).length > 1
    out.push({
      id: p.source + ':' + p.pid, source: p.source, pid: p.pid, via: 'proc',
      cwd: p.cwd || (s && s.projectPath) || '', repoPath: repoPath || '', repo: repoPath ? path.basename(repoPath) : (s && s.project) || '',
      branch: (s && s.branch) || '', session: s ? s.session : '', title: (s && s.title) || '',
      state: busy(s, now) ? 'busy' : 'idle', guess: !!s && shared,
      startedAt: p.start || null, lastActive: s ? new Date(s.mtime).toISOString() : null,
      host: p.host || { kind: 'bg', label: 'Chạy ngầm', pid: 0 }, children: p.kids || [], cmdShort: p.cmdShort || '',
    })
  }
  for (const s of sessions) {
    if (used.has(s) || (now - s.mtime > LOG_ONLY_MS && !busy(s, now))) continue
    const repoPath = s.projectPath ? repoOf(s.projectPath, repoPaths) : null
    out.push({
      id: s.source + ':log:' + s.session, source: s.source, pid: 0, via: 'log',
      cwd: s.projectPath || '', repoPath: repoPath || '', repo: repoPath ? path.basename(repoPath) : s.project || '',
      branch: s.branch || '', session: s.session, title: s.title || '',
      state: busy(s, now) ? 'busy' : 'idle', guess: false, startedAt: null, lastActive: new Date(s.mtime).toISOString(),
      host: aiFocus.logHost(), children: [], cmdShort: '',
    })
  }
  return out.sort((a, b) => (b.state === 'busy') - (a.state === 'busy') || String(b.startedAt || b.lastActive).localeCompare(String(a.startedAt || a.lastActive)))
}

/** Lượt hỏi trong file log còn dở không; chỉ đọc đuôi file khi mtime đổi (lúc tool chạy lâu log đứng yên nên gần như luôn trúng cache). */
const turnCache = new Map()
function openTurn(file, a, mtime) {
  const c = turnCache.get(file)
  if (c && c.mtime === mtime) return c.open
  const text = readText(file, !!(a.whole && a.whole(file)))
  const open = !!text && (a.inTurn ? a.inTurn(text) : !a.isDone(text, file))
  turnCache.set(file, { mtime, open })
  return open
}

let listed = { at: 0, files: [] }
/** Phiên log đổi gần đây: mỗi file một dòng (dòng cuối của log cho projectPath / nhánh). */
function recentSessions(now = Date.now()) {
  if (now - listed.at >= RELIST_MS) {
    const files = []
    for (const a of ADAPTERS) {
      if (!fs.existsSync(a.root)) continue
      try { for (const f of a.files()) { try { files.push({ file: f, a, mtime: fs.statSync(f).mtimeMs }) } catch { /* file vừa bị xoá */ } } } catch { /* nguồn lỗi chỉ làm nguồn đó rỗng */ }
    }
    listed = { at: now, files }
    const live = new Set(files.map((x) => x.file))
    for (const f of turnCache.keys()) if (!live.has(f)) turnCache.delete(f)
  }
  const out = []
  for (const { file, a } of listed.files) {
    let mtime
    try { mtime = fs.statSync(file).mtimeMs } catch { continue }
    if (now - mtime > WIDE_MS) continue
    const rows = parseCached(file, a.parse)
    const last = rows[rows.length - 1]
    if (!last) continue
    out.push({ source: a.id, projectPath: last.projectPath || '', project: last.project || '', branch: last.branch || '', session: last.session || path.basename(file, path.extname(file)), title: a.id === 'claude' ? sessionTitle(file) : '', mtime, turn: now - mtime > BUSY_MS && now - mtime <= TURN_MS && openTurn(file, a, mtime) })
  }
  // Một phiên có thể nằm trong nhiều file (subagent, phiên được resume): giữ bản mới nhất
  const best = new Map()
  for (const s of out) {
    const k = s.source + '|' + s.session, b = best.get(k)
    if (!b || b.mtime < s.mtime) best.set(k, b && !s.title ? { ...s, title: b.title } : s)
    else if (!b.title && s.title) b.title = s.title // file phụ (subagent) có thể không ghi tên
  }
  return [...best.values()]
}

let cache = null
let inflight = null
async function scan() {
  if (cache && Date.now() - cache.at < CACHE_MS) return cache.data
  if (inflight) return inflight
  inflight = (async () => {
    const all = await jobs.listProcesses((name) => classify({ name }) !== null || /^(node|bun)(\.exe)?$/i.test(name))
    const procs = []
    for (const p of all) { const source = classify(p); if (source) procs.push({ pid: p.pid, ppid: p.ppid, source, cwd: p.cwd || '', start: p.start || null, host: aiFocus.hostOf(p, all), kids: descendants(p.pid, all), cmdShort: safeCmd(p.cmd, source) }) }
    const sessions = recentSessions(), paths = git.repoPathsInfo().paths
    const running = build(procs, sessions, paths)
    const data = { running, history: history(sessions, running, paths), at: new Date().toISOString() }
    cache = { at: Date.now(), data }
    return data
  })()
  try { return await inflight } finally { inflight = null }
}

/** Đưa cửa sổ của một phiên lên trước. Chỉ nhận id có trong lần quét của server (không nhận hwnd / lệnh từ client). */
async function focusSession(id) {
  const item = (await scan()).running.find((x) => x.id === String(id))
  if (!item) return { ok: false, reason: 'gone', kind: 'unknown' }
  return aiFocus.focus(item)
}

module.exports = { scan, focusSession, _test: { classify, repoOf, build, descendants, safeCmd, history } }
