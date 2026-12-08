import type { UsageRow } from '../types'
import { dayKey } from './format'
import { totalOf, sum, type Totals } from './usage'

export type CmpKind = 'day' | 'week' | 'month'
export const CMP_KINDS: { id: CmpKind; label: string }[] = [{ id: 'day', label: 'Ngày' }, { id: 'week', label: 'Tuần' }, { id: 'month', label: 'Tháng' }]
export const CMP_MAX = 6

const parse = (k: string) => { const [y, m, d] = k.split('-').map(Number); return new Date(y, m - 1, d) }
const addDays = (d: Date, n: number) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n)

/** Đưa một ngày bất kỳ về ngày đầu kỳ: ngày = chính nó, tuần = thứ Hai, tháng = mùng 1. Trả khóa `YYYY-MM-DD`. */
export function periodStart(kind: CmpKind, day: string): string {
  const d = parse(day)
  if (kind === 'week') return dayKey(addDays(d, -((d.getDay() + 6) % 7)))
  if (kind === 'month') return dayKey(new Date(d.getFullYear(), d.getMonth(), 1))
  return dayKey(d)
}

/** Kỳ liền trước (n kỳ trước nếu n > 1). */
export function shiftPeriod(kind: CmpKind, start: string, n: number): string {
  const d = parse(start)
  if (kind === 'month') return dayKey(new Date(d.getFullYear(), d.getMonth() + n, 1))
  return dayKey(addDays(d, n * (kind === 'week' ? 7 : 1)))
}

/** Kỳ hiện tại + kỳ liền trước: mặc định khi mở so sánh. */
export const defaultPeriods = (kind: CmpKind, now = new Date()): string[] => {
  const cur = periodStart(kind, dayKey(now))
  return [cur, shiftPeriod(kind, cur, -1)]
}

/** Số ô trên trục: ngày = 24 giờ, tuần = 7 ngày, tháng = số ngày của tháng (tối đa 31 để các tháng cùng trục). */
export const slotCount = (kind: CmpKind) => (kind === 'day' ? 24 : kind === 'week' ? 7 : 31)

const WEEKDAYS = ['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN']
export const slotLabel = (kind: CmpKind, i: number) => (kind === 'day' ? String(i).padStart(2, '0') + 'h' : kind === 'week' ? WEEKDAYS[i] : String(i + 1))

export function periodLabel(kind: CmpKind, start: string, now = new Date()): string {
  const d = parse(start)
  const dm = (x: Date) => `${String(x.getDate()).padStart(2, '0')}/${String(x.getMonth() + 1).padStart(2, '0')}`
  const cur = periodStart(kind, dayKey(now)) === start
  if (kind === 'day') {
    const diff = Math.round((parse(dayKey(now)).getTime() - d.getTime()) / 864e5)
    return diff === 0 ? 'Hôm nay' : diff === 1 ? 'Hôm qua' : `${WEEKDAYS[(d.getDay() + 6) % 7]} ${dm(d)}`
  }
  if (kind === 'week') return (cur ? 'Tuần này' : `Tuần ${dm(d)}`) + ` (${dm(d)}–${dm(addDays(d, 6))})`
  return (cur ? 'Tháng này' : `Tháng ${d.getMonth() + 1}/${d.getFullYear()}`)
}

export interface CmpSeries extends Totals {
  start: string
  /** Token từng ô trên trục (độ dài `slotCount`). Ô nằm ngoài kỳ (vd ngày 31 của tháng 30 ngày) hoặc chưa tới là null. */
  slots: (number | null)[]
}

/** Token của từng kỳ, chia ô theo giờ (ngày) / ngày (tuần, tháng). Giờ địa phương. */
export function compareSeries(rows: UsageRow[], kind: CmpKind, starts: string[], now = new Date()): CmpSeries[] {
  const n = slotCount(kind)
  return starts.map((start) => {
    const from = parse(start)
    const to = kind === 'month' ? new Date(from.getFullYear(), from.getMonth() + 1, 1) : addDays(from, kind === 'week' ? 7 : 1)
    const t0 = from.getTime(), t1 = to.getTime()
    const inP: UsageRow[] = []
    const slots: (number | null)[] = Array.from({ length: n }, () => 0)
    for (const r of rows) {
      const d = new Date(r.t), t = d.getTime()
      if (t < t0 || t >= t1) continue
      inP.push(r)
      const i = kind === 'day' ? d.getHours() : Math.floor((new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime() - t0 + 36e5) / 864e5)
      slots[i] = (slots[i] ?? 0) + r.input + r.output + r.cacheWrite + r.cacheRead
    }
    // Ô ngoài kỳ hoặc chưa xảy ra → null (đường dừng lại ở "bây giờ")
    const days = Math.round((t1 - t0) / 864e5)
    for (let i = 0; i < n; i++) {
      const slotStart = kind === 'day' ? t0 + i * 36e5 : addDays(from, i).getTime()
      if ((kind !== 'day' && i >= days) || slotStart > now.getTime()) slots[i] = null
    }
    return { start, slots, ...sum(inP) }
  })
}

/** Chênh lệch so với kỳ gốc; null khi gốc = 0. */
export const deltaVs = (base: Totals, x: Totals): number | null => { const b = totalOf(base); return b ? (totalOf(x) - b) / b : null }

/** Cộng dồn các ô (null giữ nguyên null) để xem đường tích lũy trong kỳ. */
export function cumulative(slots: (number | null)[]): (number | null)[] {
  let acc = 0
  return slots.map((v) => (v === null ? null : (acc += v)))
}
