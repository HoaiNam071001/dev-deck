import type { AiRunningItem, UsageRow } from '../types'
import { busyFirst, groupByCwd } from './aiGroups'
import { providerOf, sum, type Totals } from './usage'

export type RunState = 'all' | 'busy' | 'idle'
export type RunGroupBy = 'dir' | 'host' | 'src' | 'none'
export type RunSort = 'act' | 'run'
/** Bộ lọc của khối "Đang chạy"; '' = không lọc. */
export interface RunFilter { q: string; state: RunState; src: string; host: string }

/** Số phiên hiện mặc định mỗi nhóm; phần còn lại nằm sau nút "+N phiên". */
export const GROUP_LIMIT = 2

const text = (it: AiRunningItem) => [it.title, it.repo, it.branch, it.cwd, it.pid || '', it.host.label, providerOf(it.source)?.label ?? it.source].join(' ').toLowerCase()

export function filterRunning(list: AiRunningItem[], f: RunFilter): AiRunningItem[] {
  const q = f.q.trim().toLowerCase()
  return list.filter((it) => (f.state === 'all' || it.state === f.state) && (!f.src || it.source === f.src) && (!f.host || it.host.kind === f.host) && (!q || text(it).includes(q)))
}

/** Khoá ghim của phiên (nguồn + id phiên trong log); '' nếu phiên chưa có id nên không ghim được. */
export const pinKey = (it: Pick<AiRunningItem, 'source' | 'session'>) => (it.session ? it.source + ':' + it.session : '')

const at = (iso: string | null) => (iso ? Date.parse(iso) || 0 : 0)

/** act: đang trả lời trước, rồi hoạt động gần nhất; run: mở lâu nhất trước (không rõ giờ mở thì cuối). */
export function sortRunning(list: AiRunningItem[], sort: RunSort, pinned: readonly string[] = []): AiRunningItem[] {
  const l = [...list]
  const pin = (x: AiRunningItem) => Number(pinned.includes(pinKey(x)) && !!pinKey(x))
  if (sort === 'run') return l.sort((a, b) => pin(b) - pin(a) || (at(a.startedAt) || Infinity) - (at(b.startedAt) || Infinity))
  return l.sort((a, b) => pin(b) - pin(a) || Number(b.state === 'busy') - Number(a.state === 'busy') || (at(b.lastActive) || at(b.startedAt)) - (at(a.lastActive) || at(a.startedAt)))
}

/** Phiên chạy ngầm (không có cửa sổ) tách riêng khỏi phần còn lại. */
export function splitBackground(list: AiRunningItem[]) {
  return { windowed: list.filter((x) => x.host.kind !== 'bg'), background: list.filter((x) => x.host.kind === 'bg') }
}

export interface RunGroup { key: string; label: string; sub: string; items: AiRunningItem[]; busy: number }

const lastDir = (p: string) => p.split(/[\/]/).filter(Boolean).pop() ?? ''
const mk = (key: string, label: string, sub: string, items: AiRunningItem[]): RunGroup => ({ key, label, sub, items, busy: items.filter((x) => x.state === 'busy').length })

/** Gom theo thư mục / app chủ / nguồn AI / không gom. Nhóm có phiên ghim lên trước, rồi nhóm có phiên đang trả lời; thứ tự phiên trong nhóm giữ như đã sắp. */
export function groupRunning(list: AiRunningItem[], by: RunGroupBy, pinned: readonly string[] = []): RunGroup[] {
  const hasPin = (g: RunGroup) => Number(g.items.some((x) => !!pinKey(x) && pinned.includes(pinKey(x))))
  const top = (gs: RunGroup[]) => (pinned.length ? [...gs].sort((a, b) => hasPin(b) - hasPin(a)) : gs)
  return top(groupBase(list, by))
}

function groupBase(list: AiRunningItem[], by: RunGroupBy): RunGroup[] {
  if (by === 'none') return list.length ? [mk('all', 'Tất cả phiên', '', list)] : []
  if (by === 'dir') return busyFirst(groupByCwd(list)).map((g) => mk(g.key, g.items[0].repo || lastDir(g.items[0].cwd) || '(ngoài repo)', g.items[0].cwd, g.items))
  const m = new Map<string, AiRunningItem[]>()
  for (const it of list) { const k = by === 'host' ? it.host.kind : it.source; m.set(k, [...(m.get(k) ?? []), it]) }
  const out = [...m.entries()].map(([k, items]) => mk(k, by === 'host' ? items[0].host.label : providerOf(k)?.label ?? k, '', items))
  return out.sort((a, b) => Number(b.busy > 0) - Number(a.busy > 0))
}

/** Phần giống nhau của cả nhóm (cùng app chủ / cùng nhánh): ghi một lần ở đầu nhóm, thẻ phiên không lặp lại. Chỉ khi gom theo thư mục. */
export function sharedOf(items: AiRunningItem[], by: RunGroupBy): { host: boolean; br: boolean } {
  if (by !== 'dir' || !items.length) return { host: false, br: false }
  const f = items[0]
  return { host: items.every((x) => x.host.kind === f.host.kind), br: !!f.branch && items.every((x) => x.branch === f.branch) }
}

/** Phiên hiện ra: tối đa `limit` phiên đầu nếu chưa mở rộng; `hidden` là số phiên còn lại, `hiddenBusy` trong đó đang trả lời. */
export function limitItems(items: AiRunningItem[], expanded: boolean, limit = GROUP_LIMIT) {
  if (expanded || items.length <= limit) return { shown: items, hidden: 0, hiddenBusy: 0, canFold: items.length > limit }
  const rest = items.slice(limit)
  return { shown: items.slice(0, limit), hidden: rest.length, hiddenBusy: rest.filter((x) => x.state === 'busy').length, canFold: true }
}

/** Token của phiên (từ log): null nếu chưa có dòng log nào của phiên hoặc phiên chưa biết id. */
export function tokensOf(it: Pick<AiRunningItem, 'source' | 'session'>, rows: UsageRow[]): (Totals & { models: string[] }) | null {
  if (!it.session) return null
  const mine = rows.filter((r) => r.provider === it.source && r.session === it.session)
  return mine.length ? { ...sum(mine), models: [...new Set(mine.map((r) => r.model))] } : null
}
