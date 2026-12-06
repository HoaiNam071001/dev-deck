import { useSyncExternalStore } from 'react'
import { bridge } from './platform'
import { navigate, type Route } from './router'
import { setState, toast } from './store'

export type NoticeTab = 'ai' | 'jira' | 'remotes' | 'jobs' | 'git'
export type NoticeLevel = 'info' | 'ok' | 'warn' | 'err'

export const TABS: { id: NoticeTab; label: string }[] = [
  { id: 'ai', label: 'AI' }, { id: 'jira', label: 'Jira' }, { id: 'remotes', label: 'Remotes' }, { id: 'jobs', label: 'Job' }, { id: 'git', label: 'Git' }
]
/** Loại sự kiện của từng tab, bật / tắt riêng trong Cài đặt thông báo. Tắt = không ghi vào hộp, không toast / hệ điều hành. */
export const EVENTS: Record<NoticeTab, { id: string; label: string }[]> = {
  ai: [{ id: 'done', label: 'AI chạy xong' }],
  jira: [{ id: 'change', label: 'Ticket có thay đổi' }],
  remotes: [
    { id: 'review', label: 'Cần bạn review' }, { id: 'pipeline', label: 'Pipeline lỗi' }, { id: 'thread', label: 'Thread review mới' },
    { id: 'comment', label: 'Comment mới' }, { id: 'conflict', label: 'MR bị conflict' }, { id: 'wait', label: 'MR chờ review lâu / trễ hạn' }
  ],
  jobs: [{ id: 'ok', label: 'Script chạy xong' }, { id: 'err', label: 'Script lỗi' }],
  git: [{ id: 'fail', label: 'Push / pull lỗi' }]
}
export const tabLabel = (t: NoticeTab) => TABS.find((x) => x.id === t)?.label ?? t

export interface Notice {
  id: string
  tab: NoticeTab
  level: NoticeLevel
  title: string
  detail?: string
  at: number
  read: boolean
  /** Nơi mở khi bấm: đường dẫn trang ('/ai', '/jobs'…) hoặc 'remote:<khóa MR / PR>' */
  target?: string
  /** Cùng tab + key trong MERGE_MS thì gộp thành một dòng */
  key?: string
}

export const MAX_ITEMS = 200
export const MAX_AGE_MS = 7 * 24 * 3600_000
const MERGE_MS = 5 * 60_000

// ---- Hàm thuần (có test) ----

/** Bỏ mục quá 7 ngày, giữ tối đa 200 mục mới nhất. Danh sách luôn mới nhất ở đầu. */
export function pruneNotices(list: Notice[], now: number): Notice[] {
  return list.filter((n) => now - n.at <= MAX_AGE_MS).slice(0, MAX_ITEMS)
}

/** Thêm một thông báo vào đầu danh sách; cùng tab + key trong vài phút thì thay dòng cũ (đếm lại là chưa đọc). */
export function addNotice(list: Notice[], n: Notice): Notice[] {
  const rest = n.key ? list.filter((x) => !(x.tab === n.tab && x.key === n.key && n.at - x.at <= MERGE_MS)) : list
  return pruneNotices([n, ...rest], n.at)
}

export function unreadSummary(list: Notice[]): { count: number; hasErr: boolean; byTab: Record<NoticeTab, { count: number; hasErr: boolean }> } {
  const byTab = Object.fromEntries(TABS.map((t) => [t.id, { count: 0, hasErr: false }])) as Record<NoticeTab, { count: number; hasErr: boolean }>
  let count = 0, hasErr = false
  for (const n of list) {
    if (n.read) continue
    count++
    byTab[n.tab].count++
    if (n.level === 'err') { hasErr = true; byTab[n.tab].hasErr = true }
  }
  return { count, hasErr, byTab }
}

export type DayGroup = 'Hôm nay' | 'Hôm qua' | 'Trước đó'
export function dayGroup(at: number, now: number): DayGroup {
  const start = new Date(now); start.setHours(0, 0, 0, 0)
  const t0 = start.getTime()
  if (at >= t0) return 'Hôm nay'
  if (at >= t0 - 86400_000) return 'Hôm qua'
  return 'Trước đó'
}

const minutes = (hhmm: string) => { const m = /^(\d{1,2}):(\d{2})$/.exec(hhmm); return m ? Number(m[1]) * 60 + Number(m[2]) : 0 }
/** Giờ hiện tại có nằm trong khung không làm phiền không (khung có thể qua nửa đêm). */
export function inQuietHours(d: Date, from: string, to: string): boolean {
  const cur = d.getHours() * 60 + d.getMinutes(), a = minutes(from), b = minutes(to)
  if (a === b) return false
  return a < b ? cur >= a && cur < b : cur >= a || cur < b
}

/** Tiêu đề thông báo hệ điều hành: `Tab · Việc`, lỗi có tiền tố ⚠; nội dung tối đa 3 dòng. */
export function osText(tab: NoticeTab, level: NoticeLevel, title: string, detail?: string) {
  return {
    title: (level === 'err' ? '⚠ ' : '') + tabLabel(tab) + ' · ' + title,
    body: (detail ?? '').split('\n').slice(0, 3).join('\n')
  }
}

// ---- Cài đặt ----

export interface TabPrefs { toast: boolean; os: boolean; badge: boolean }
export interface NotifySettings {
  tabs: Record<NoticeTab, TabPrefs>
  quiet: { on: boolean; from: string; to: string }
  /** true: chỉ báo hệ điều hành khi cửa sổ không được xem (mặc định) */
  onlyBlurred: boolean
  sound: boolean
  /** Sự kiện đã tắt, khóa `tab.sự kiện` (vd 'remotes.comment'); không có = bật */
  off: string[]
  /** Job xong (thành công) chỉ báo khi chạy ít nhất bấy nhiêu giây; job lỗi luôn báo */
  jobMinSeconds: number
}
const SETTINGS_KEY = 'notify.settings'

export function defaultSettings(osOff = false): NotifySettings {
  return {
    tabs: Object.fromEntries(TABS.map((t) => [t.id, { toast: true, os: !osOff, badge: true }])) as Record<NoticeTab, TabPrefs>,
    quiet: { on: false, from: '22:00', to: '07:00' }, onlyBlurred: true, sound: false, off: [], jobMinSeconds: 20
  }
}

/** Đọc cài đặt đã lưu; giá trị lạ thì dùng mặc định. `legacyNotify === '0'` (công tắc cũ) = tắt hệ điều hành mọi tab. */
export function parseSettings(raw: unknown, legacyNotify: string | null): NotifySettings {
  const d = defaultSettings(legacyNotify === '0')
  if (!raw || typeof raw !== 'object') return d
  const r = raw as Partial<NotifySettings>
  for (const t of TABS) {
    const p = r.tabs?.[t.id]
    if (p && typeof p === 'object') d.tabs[t.id] = { toast: p.toast !== false, os: p.os !== false, badge: p.badge !== false }
  }
  if (r.quiet && typeof r.quiet === 'object') d.quiet = { on: r.quiet.on === true, from: typeof r.quiet.from === 'string' ? r.quiet.from : d.quiet.from, to: typeof r.quiet.to === 'string' ? r.quiet.to : d.quiet.to }
  if (typeof r.onlyBlurred === 'boolean') d.onlyBlurred = r.onlyBlurred
  if (typeof r.sound === 'boolean') d.sound = r.sound
  const known = new Set(TABS.flatMap((t) => EVENTS[t.id].map((e) => t.id + '.' + e.id)))
  if (Array.isArray(r.off)) d.off = [...new Set(r.off.filter((k): k is string => typeof k === 'string' && known.has(k)))]
  if (typeof r.jobMinSeconds === 'number' && Number.isFinite(r.jobMinSeconds)) d.jobMinSeconds = clampJobSeconds(r.jobMinSeconds)
  return d
}

export const clampJobSeconds = (n: number) => Math.min(3600, Math.max(0, Math.round(n)))
/** Có báo một job vừa kết thúc không: lỗi luôn báo, thành công chỉ khi chạy đủ lâu (lệnh ngắn không báo). */
export const jobWorthNotice = (ok: boolean, ms: number, s: NotifySettings) => !ok || ms >= s.jobMinSeconds * 1000

export const eventOn = (s: NotifySettings, tab: NoticeTab, event: string) => !s.off.includes(tab + '.' + event)
/** Bật / tắt một loại sự kiện, trả về cài đặt mới (không đụng cài đặt cũ). */
export function setEvent(s: NotifySettings, tab: NoticeTab, event: string, on: boolean): NotifySettings {
  const k = tab + '.' + event, rest = s.off.filter((x) => x !== k)
  return { ...s, off: on ? rest : [...rest, k] }
}

// ---- Kho (localStorage, hỏng thì chỉ giữ trong bộ nhớ) ----

const HISTORY_KEY = 'notify.history'
const lsGet = (k: string) => { try { return localStorage.getItem(k) } catch { return null } }
const lsSet = (k: string, v: string) => { try { localStorage.setItem(k, v) } catch { /* bộ nhớ đầy / bị chặn: chỉ mất lịch sử */ } }
const parse = (s: string | null): unknown => { try { return s ? JSON.parse(s) : null } catch { return null } }

function loadHistory(): Notice[] {
  const v = parse(lsGet(HISTORY_KEY))
  if (!Array.isArray(v)) return []
  const ok = v.filter((n): n is Notice => !!n && typeof n.id === 'string' && typeof n.title === 'string' && typeof n.at === 'number' && TABS.some((t) => t.id === n.tab))
  return pruneNotices(ok, Date.now())
}

let history: Notice[] = loadHistory()
let settings: NotifySettings = parseSettings(parse(lsGet(SETTINGS_KEY)), lsGet('notify'))
let center = false
let settingsOpen = false
const subs = new Set<() => void>()
const emit = () => subs.forEach((f) => f())
const subscribe = (cb: () => void) => { subs.add(cb); return () => { subs.delete(cb) } }

export const useNotices = () => useSyncExternalStore(subscribe, () => history)
export const useNotifySettings = () => useSyncExternalStore(subscribe, () => settings)
export const useCenterOpen = () => useSyncExternalStore(subscribe, () => center)
export const getNotifySettings = () => settings
export const useSettingsOpen = () => useSyncExternalStore(subscribe, () => settingsOpen)
export const centerOpen = () => center
export const setCenterOpen = (open: boolean) => { center = open; emit() }
export const setSettingsOpen = (open: boolean) => { settingsOpen = open; emit() }

function saveHistory(next: Notice[]) { history = next; lsSet(HISTORY_KEY, JSON.stringify(next)); emit() }
export function setNotifySettings(next: NotifySettings) { settings = next; lsSet(SETTINGS_KEY, JSON.stringify(next)); emit() }

export const markRead = (id: string) => saveHistory(history.map((n) => (n.id === id ? { ...n, read: true } : n)))
export const markTabRead = (tab: NoticeTab) => { if (history.some((n) => n.tab === tab && !n.read)) saveHistory(history.map((n) => (n.tab === tab ? { ...n, read: true } : n))) }
export const markAllRead = () => saveHistory(history.map((n) => ({ ...n, read: true })))
export const clearNotices = () => saveHistory([])

/** Mở nơi liên quan của một thông báo. */
export function openTarget(target?: string) {
  if (!target) return
  if (target.startsWith('remote:')) { const k = target.slice(7); setState({ openRemote: k || null }); navigate('/remotes') }
  else navigate(target as Route)
}

let seq = 0
function beep() {
  try {
    const Ctx = window.AudioContext
    const ctx = new Ctx(), o = ctx.createOscillator(), g = ctx.createGain()
    o.frequency.value = 660; g.gain.value = 0.05
    o.connect(g); g.connect(ctx.destination); o.start(); o.stop(ctx.currentTime + 0.15)
    o.onended = () => { void ctx.close() }
  } catch { /* không phát được âm: bỏ qua */ }
}

export interface NotifyInput { tab: NoticeTab; level: NoticeLevel; title: string; detail?: string; key?: string; target?: string; /** Loại sự kiện trong EVENTS[tab]; đã tắt thì bỏ hẳn */ event?: string }

/** Điểm ra duy nhất của thông báo nền: ghi lịch sử (luôn), rồi toast / hệ điều hành / âm theo cài đặt. */
export function notify(i: NotifyInput) {
  if (i.event && !eventOn(settings, i.tab, i.event)) return
  const now = Date.now()
  const n: Notice = { id: now.toString(36) + '-' + ++seq, tab: i.tab, level: i.level, title: i.title, detail: i.detail, at: now, read: false, target: i.target, key: i.key }
  saveHistory(addNotice(history, n))
  const s = settings
  if (s.quiet.on && inQuietHours(new Date(now), s.quiet.from, s.quiet.to)) return
  const p = s.tabs[i.tab]
  if (p.toast) toast({ kind: i.level === 'err' || i.level === 'warn' ? 'err' : 'ok', level: i.level, tab: i.tab, title: i.title, detail: i.detail, onOpen: i.target ? () => { markRead(n.id); openTarget(i.target) } : undefined })
  if (p.os) { const t = osText(i.tab, i.level, i.title, i.detail); bridge()?.notify?.(t.title, t.body, i.target, !s.onlyBlurred) }
  if (s.sound && (i.level === 'err' || i.level === 'warn')) beep()
}
