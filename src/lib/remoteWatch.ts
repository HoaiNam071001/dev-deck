import { useEffect } from 'react'
import { api } from '../api'
import { unresolved } from '../components/RemoteBits'
import type { ChangeRequest } from '../types'
import { eventOn, getNotifySettings, notify } from './notices'
import { currentRoute, navigate } from './router'
import { queueCounts, reviewQueue, waitAlerts, type WaitSeen } from './reviewQueue'
import { setState } from './store'

const SEEN_KEY = 'remote.seen'
const READ_KEY = 'remote.read'
const WAIT_KEY = 'remote.waitSeen'
const WATCH_MS = 120000

/** Phần trạng thái của một MR / PR đủ để nhận ra thay đổi đáng báo. */
export interface CrSnap { ci: string; threads: number; open: number; conflict: boolean | null; reviewMe: boolean }
export type Seen = Record<string, CrSnap>
/** `kind`: loại sự kiện trong EVENTS.remotes (notices.ts), để tắt riêng từng loại */
export interface CrEvent { key: string; kind: string; title: string; body: string }

/** Conflict "chưa rõ" (null: GitLab / GitHub đang kiểm tra) giữ giá trị đã biết trước đó, kẻo lần sau có kết quả bị tưởng là mới conflict. */
const snap = (c: ChangeRequest, old?: CrSnap): CrSnap => ({ ci: c.ci, threads: c.threads?.total ?? 0, open: unresolved(c), conflict: typeof c.conflict === 'boolean' ? c.conflict : (old?.conflict ?? null), reviewMe: c.reviewMe })

/**
 * So danh sách hiện tại với lần thấy trước. Chưa có `prev` (lần đầu) thì chỉ ghi nhớ, không báo.
 * MR của tôi: CI chuyển sang lỗi, có thread mới, bị conflict. MR cần tôi review: mới xuất hiện.
 */
export function diffCrs(prev: Seen | null, items: ChangeRequest[]): { next: Seen; events: CrEvent[] } {
  const next: Seen = {}
  const events: CrEvent[] = []
  for (const c of items) {
    if (c.state !== 'opened') continue
    const old = prev?.[c.key]
    const cur = snap(c, old)
    next[c.key] = cur
    if (!prev) continue
    const ref = `${c.project} #${c.number}`
    if (c.reviewMe && !c.mine && (!old || !old.reviewMe)) { events.push({ key: c.key, kind: 'review', title: 'Cần bạn review', body: `${ref} · ${c.title}` }); continue }
    if (!c.mine || !old) continue
    if (cur.ci === 'failed' && old.ci !== 'failed') events.push({ key: c.key, kind: 'pipeline', title: 'Pipeline lỗi', body: `${ref} · ${c.title}` })
    if (cur.open > old.open) events.push({ key: c.key, kind: 'thread', title: 'Thread review mới', body: `${ref} · ${cur.open} thread chưa resolve` })
    else if (cur.threads > old.threads) events.push({ key: c.key, kind: 'comment', title: 'Có comment mới', body: `${ref} · ${c.title}` })
    if (cur.conflict === true && old.conflict === false) events.push({ key: c.key, kind: 'conflict', title: 'MR bị conflict', body: `${ref} · ${c.title}` })
  }
  return { next, events }
}

/** Số thread của từng MR / PR (đang mở) tại lần mở tab Remotes gần nhất. */
export type ReadMark = Record<string, number>

/**
 * Đếm thread mới chưa xem: số thread tăng thêm so với mốc đã xem. MR chưa có trong mốc (mới xuất hiện) tính cả thread đang có.
 * Chưa có mốc (lần đầu) thì lấy hiện tại làm mốc, đếm 0. Thread bị xóa thì hạ mốc theo để thread mới sau đó vẫn được đếm.
 */
export function unreadThreads(read: ReadMark | null, items: ChangeRequest[]): { count: number; read: ReadMark } {
  const next: ReadMark = {}
  let count = 0
  for (const c of items) {
    if (c.state !== 'opened') continue
    const cur = c.threads?.total ?? 0
    const base = read ? (read[c.key] ?? 0) : cur
    count += Math.max(0, cur - base)
    next[c.key] = Math.min(base, cur)
  }
  return { count, read: next }
}

const readMark = (): ReadMark | null => {
  try { const v = JSON.parse(localStorage.getItem(READ_KEY) || 'null'); return v && typeof v === 'object' ? (v as ReadMark) : null } catch { return null }
}
const writeMark = (m: ReadMark) => { try { localStorage.setItem(READ_KEY, JSON.stringify(m)) } catch { /* bỏ qua */ } }

/** Danh sách lần poll gần nhất, để đánh dấu đã xem khi mở tab Remotes mà không phải gọi API lại. */
let latest: ChangeRequest[] | null = null

/** Mở tab Remotes: mọi thread hiện có coi như đã xem, badge về 0. */
export function markRemotesRead() {
  setState({ remoteUnread: 0 })
  if (!latest) return
  const cur: ReadMark = {}
  for (const c of latest) if (c.state === 'opened') cur[c.key] = c.threads?.total ?? 0
  writeMark(cur)
}

const readSeen = (): Seen | null => {
  try { const v = JSON.parse(localStorage.getItem(SEEN_KEY) || 'null'); return v && typeof v === 'object' ? (v as Seen) : null } catch { return null }
}
const writeSeen = (s: Seen) => { try { localStorage.setItem(SEEN_KEY, JSON.stringify(s)) } catch { /* bỏ qua */ } }

const readWait = (): WaitSeen | null => {
  try { const v = JSON.parse(localStorage.getItem(WAIT_KEY) || 'null'); return v && typeof v === 'object' ? (v as WaitSeen) : null } catch { return null }
}
const writeWait = (s: WaitSeen) => { try { localStorage.setItem(WAIT_KEY, JSON.stringify(s)) } catch { /* bỏ qua */ } }

async function poll() {
  const accounts = await api.remoteAccounts()
  if (!accounts.length) return
  const [mine, review] = await Promise.all([api.changeRequests('all', 'mine', 'opened'), api.changeRequests('all', 'review', 'opened')])
  // Account lỗi thì danh sách thiếu: không cập nhật mốc để tránh báo nhầm khi account hoạt động lại
  if (mine.errors.length || review.errors.length) return
  const byKey = new Map<string, ChangeRequest>()
  for (const c of [...mine.items, ...review.items]) byKey.set(c.key, byKey.get(c.key) ? { ...c, mine: c.mine || byKey.get(c.key)!.mine, reviewMe: c.reviewMe || byKey.get(c.key)!.reviewMe } : c)
  const all = [...byKey.values()]
  latest = all
  setState({ crs: all })
  if (currentRoute() === '/remotes') markRemotesRead()
  else {
    const u = unreadThreads(readMark(), all)
    writeMark(u.read)
    setState({ remoteUnread: u.count })
  }
  // Hàng đợi review: đếm cho badge / khay và nhắc một lần khi vượt ngưỡng chờ
  const queue = reviewQueue(all)
  setState({ reviewQueue: queueCounts(queue) })
  const w = waitAlerts(readWait(), queue)
  writeWait(w.next)
  const ev = diffCrs(readSeen(), all)
  writeSeen(ev.next)
  const s = getNotifySettings()
  const events = [...ev.events, ...w.alerts.map((a) => ({ ...a, kind: 'wait' }))].filter((e) => eventOn(s, 'remotes', e.kind))
  if (!events.length) return
  const first = events[0]
  const title = events.length === 1 ? first.title : `${events.length} cập nhật MR / PR`
  const body = events.length === 1 ? first.body : events.slice(0, 3).map((e) => `${e.title}: ${e.body}`).join('\n')
  // Mọi sự kiện cùng một MR / PR thì bấm vào mở thẳng MR / PR đó; nhiều MR thì mở tab Remotes
  const target = events.every((e) => e.key === first.key) ? first.key : ''
  const bad = events.some((e) => e.title === 'Pipeline lỗi' || e.title === 'MR bị conflict')
  notify({ tab: 'remotes', level: bad ? 'err' : events.some((e) => e.title === 'Review trễ hạn') ? 'warn' : 'info', title, detail: body, key: target || undefined, target: 'remote:' + target })
}

/** Mở tab Remotes; có `key` thì mở luôn chi tiết MR / PR đó (trang Remotes tự bỏ bộ lọc nếu cần). */
export function openRemoteCr(key: string) {
  setState({ openRemote: key || null })
  navigate('/remotes')
}

/** Poll nền MR / PR của tôi và cần tôi review, báo khi có thay đổi (mount một lần ở App). */
export function useRemoteWatch() {
  useEffect(() => {
    let stop = false
    const run = () => { if (!stop) poll().catch(() => { /* lỗi mạng: thử lại lần sau */ }) }
    const first = setTimeout(run, 5000)
    const t = setInterval(run, WATCH_MS)
    return () => { stop = true; clearTimeout(first); clearInterval(t) }
  }, [])
}
