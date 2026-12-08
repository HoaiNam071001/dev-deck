// Theo dõi ticket (13d, chỉ đọc với Jira): ghim + mốc "đã xem" lưu cục bộ ở data/jira-watch.json.
// So sánh ảnh chụp ticket với mốc đã xem để biết cái gì đổi; lần đầu thấy một ticket chỉ lấy mốc, không báo dồn.
const fs = require('fs')
const path = require('path')

const FILE = path.join(process.env.DEVDECK_DATA || path.join(__dirname, '..', '..', 'data'), 'jira-watch.json')
const KEY = /^[A-Z][A-Z0-9]+-\d+$/
const MAX_PINS = 50

// 13f: cấu hình thông báo riêng cho "Việc của tôi" và "Đã ghim" (nhóm theo dõi dùng tick events của 13e).
const MAX_STATUSES = 20
const SOURCES = ['mine', 'pinned']
function normRule(r, strict) {
  const x = r && typeof r === 'object' ? r : {}
  const kinds = Array.isArray(x.kinds) ? KINDS.filter((k) => x.kinds.includes(k)) : KINDS
  const raw = Array.isArray(x.toStatuses) ? x.toStatuses.map((t) => String(t).trim()).filter(Boolean) : []
  if (strict && raw.some((t) => t.length > 50)) throw new Error('Tên trạng thái tối đa 50 ký tự')
  if (strict && raw.length > MAX_STATUSES) throw new Error('Tối đa ' + MAX_STATUSES + ' trạng thái')
  return { on: x.on !== false, kinds, onlyMention: x.onlyMention === true, skipMine: x.skipMine === true, toStatuses: [...new Set(raw.map((t) => t.slice(0, 50)))].slice(0, MAX_STATUSES) }
}
function normNotify(n, strict) {
  const o = n && typeof n === 'object' ? n : {}
  return { mine: normRule(o.mine, strict), pinned: normRule(o.pinned, strict) }
}
const notifyConfig = () => read().notify
function setNotify(input) {
  const d = read()
  d.notify = normNotify(input, true)
  write(d)
  return d.notify
}
/** Sự kiện có qua được luật của một nguồn không (tắt nguồn / loại / chỉ comment nhắc tôi / chỉ sang trạng thái chọn trước). */
function passes(ev, rule) {
  if (!rule.on || !rule.kinds.includes(ev.kind)) return false
  if (rule.skipMine && ev.byMe) return false
  if (ev.kind === 'comment' && rule.onlyMention && !ev.mention) return false
  if (ev.kind === 'status' && rule.toStatuses.length && !rule.toStatuses.some((t) => t.toLowerCase() === String(ev.to || '').toLowerCase())) return false
  return true
}

// 13g: ticket liên quan của từng ghim (ghim để check cho ticket nào). Chỉ lưu cục bộ.
const MAX_RELATED = 10
const cleanRelated = (key, list) => [...new Set((Array.isArray(list) ? list : []).map((k) => String(k).trim().toUpperCase()).filter((k) => KEY.test(k) && k !== key))].slice(0, MAX_RELATED)
function normRelated(r, pins) {
  const o = r && typeof r === 'object' ? r : {}
  return Object.fromEntries(pins.filter((k) => KEY.test(k)).map((k) => [k, cleanRelated(k, o[k])]).filter(([, v]) => v.length))
}

function read() {
  try { const d = JSON.parse(fs.readFileSync(FILE, 'utf8')); return { follows: Array.isArray(d.follows) ? d.follows.filter((f) => f && f.id && f.jql && f.account) : [], pinned: Array.isArray(d.pinned) ? d.pinned.filter((k) => KEY.test(k)) : [], seen: d.seen && typeof d.seen === 'object' ? d.seen : {}, notify: normNotify(d.notify), related: normRelated(d.related, Array.isArray(d.pinned) ? d.pinned : []) } } catch { return { follows: [], pinned: [], seen: {}, notify: normNotify(), related: {} } }
}
function write(d) { fs.mkdirSync(path.dirname(FILE), { recursive: true }); fs.writeFileSync(FILE, JSON.stringify(d, null, 2)) }

function pin(key, on, related) {
  if (!KEY.test(key)) throw new Error('Mã ticket không hợp lệ')
  if (related !== undefined && !Array.isArray(related)) throw new Error('Danh sách ticket liên quan không hợp lệ')
  if (Array.isArray(related) && related.length > MAX_RELATED) throw new Error('Tối đa ' + MAX_RELATED + ' ticket liên quan cho mỗi ghim')
  if (Array.isArray(related) && related.some((k) => !KEY.test(String(k).trim().toUpperCase()))) throw new Error('Mã ticket liên quan không hợp lệ')
  const d = read()
  const set = new Set(d.pinned)
  if (on) { if (set.size >= MAX_PINS && !set.has(key)) throw new Error('Ghim tối đa ' + MAX_PINS + ' ticket'); set.add(key) } else set.delete(key)
  d.pinned = [...set]
  if (!on) delete d.related[key]
  else if (Array.isArray(related)) { const c = cleanRelated(key, related); if (c.length) d.related[key] = c; else delete d.related[key] }
  write(d)
  return d.pinned
}
const pinned = () => read().pinned
const relatedMap = () => read().related

/** Ảnh chụp những thứ cần so sánh. */
const snapshot = (i) => ({ status: i.status, assignee: i.assignee, priority: i.priority, sprint: i.sprint, lastComment: i.comments.at(-1)?.id || '' })

/** Sự kiện = khác biệt giữa mốc đã xem và hiện tại. Comment mới của chính mình bị bỏ. */
function diff(prev, issue) {
  const ev = []
  const me = issue.lastByMe || {}
  if (prev.status !== issue.status) ev.push({ kind: 'status', byMe: !!me.status, to: issue.status, text: `${prev.status} → ${issue.status}` })
  if (prev.assignee !== issue.assignee) ev.push({ kind: 'assignee', byMe: !!me.assignee, text: `${prev.assignee || 'Chưa giao'} → ${issue.assignee || 'Chưa giao'}` })
  if (prev.priority !== issue.priority) ev.push({ kind: 'priority', byMe: !!me.priority, text: `${prev.priority || '—'} → ${issue.priority || '—'}` })
  if (prev.sprint !== issue.sprint) ev.push({ kind: 'sprint', byMe: !!me.sprint, text: `${prev.sprint || '—'} → ${issue.sprint || '—'}` })
  const at = prev.lastComment ? issue.comments.findIndex((c) => c.id === prev.lastComment) : -1
  const fresh = prev.lastComment && at < 0 ? issue.comments : issue.comments.slice(at + 1)
  for (const c of prev.lastComment === undefined ? [] : fresh) if (!c.mine) ev.push({ kind: 'comment', mention: !!c.mentionsMe, text: `${c.author}: “${c.body.split('\n')[0].slice(0, 120)}”` })
  return ev
}

/** Đối chiếu danh sách ticket hiện tại với mốc đã xem. Ticket mới thấy lần đầu: ghi mốc, không có sự kiện. */
function compare(issues) {
  const d = read()
  let dirty = false
  const out = issues.map((i) => {
    const prev = d.seen[i.key]
    if (!prev) { d.seen[i.key] = snapshot(i); dirty = true; return { key: i.key, events: [] } }
    return { key: i.key, events: diff(prev, i) }
  })
  if (dirty) write(d)
  return out
}

/** Đánh dấu đã xem: ghi mốc bằng trạng thái hiện tại của các ticket. */
function markSeen(issues) {
  const d = read()
  for (const i of issues) d.seen[i.key] = snapshot(i)
  write(d)
}

const MAX_FOLLOWS = 10
const follows = () => read().follows

/** Theo dõi một nhóm ticket theo JQL (theo người hoặc JQL tự viết). Chỉ lưu cục bộ. */
const KINDS = ['status', 'assignee', 'priority', 'sprint', 'comment']
function addFollow({ account, label, jql, events }) {
  const q = String(jql || '').trim()
  if (!q) throw new Error('Cần nhập JQL')
  if (q.length > 500) throw new Error('JQL quá dài (tối đa 500 ký tự)')
  const scope = Array.isArray(events) ? KINDS.filter((k) => events.includes(k)) : KINDS
  if (!scope.length) throw new Error('Chọn ít nhất một loại thay đổi cần báo')
  const d = read()
  if (d.follows.length >= MAX_FOLLOWS) throw new Error('Theo dõi tối đa ' + MAX_FOLLOWS + ' nhóm')
  if (d.follows.some((f) => f.account === account && f.jql === q)) throw new Error('Đã theo dõi nhóm này')
  const f = { id: require('crypto').randomUUID(), account: String(account), label: String(label || q).trim().slice(0, 80), jql: q, events: scope }
  d.follows.push(f)
  write(d)
  return f
}
function removeFollow(id) { const d = read(); d.follows = d.follows.filter((f) => f.id !== id); write(d); return d.follows }

module.exports = { SOURCES, notifyConfig, setNotify, passes, KINDS, follows, addFollow, removeFollow, pin, pinned, relatedMap, compare, markSeen, diff, snapshot }
