import { describe, expect, it } from 'vitest'
import { compareSeries, cumulative, defaultPeriods, deltaVs, periodLabel, periodStart, shiftPeriod } from './compare'
import type { UsageRow } from '../types'

const row = (t: string, n: number): UsageRow => ({ t, input: n, output: 0, cacheWrite: 0, cacheRead: 0, provider: 'claude', project: 'p', model: 'm' } as UsageRow)
const NOW = new Date(2026, 11, 9, 15, 30) // Thứ Tư 09/12/2026

describe('kỳ', () => {
  it('đưa về đầu kỳ', () => {
    expect(periodStart('week', '2026-12-09')).toBe('2026-12-07')
    expect(periodStart('week', '2026-12-06')).toBe('2026-11-30')
    expect(periodStart('month', '2026-12-09')).toBe('2026-12-01')
    expect(periodStart('day', '2026-12-09')).toBe('2026-12-09')
  })
  it('lùi kỳ', () => {
    expect(shiftPeriod('month', '2026-01-01', -1)).toBe('2025-12-01')
    expect(shiftPeriod('week', '2026-12-07', -1)).toBe('2026-11-30')
    expect(defaultPeriods('day', NOW)).toEqual(['2026-12-09', '2026-12-08'])
  })
  it('nhãn', () => {
    expect(periodLabel('day', '2026-12-09', NOW)).toBe('Hôm nay')
    expect(periodLabel('day', '2026-12-08', NOW)).toBe('Hôm qua')
    expect(periodLabel('week', '2026-12-07', NOW)).toBe('Tuần này (07/12–13/12)')
    expect(periodLabel('month', '2026-11-01', NOW)).toBe('Tháng 11/2026')
  })
})

describe('compareSeries', () => {
  it('ngày: chia theo giờ, giờ chưa tới là null', () => {
    const [today, yest] = compareSeries([row('2026-12-09T08:10:00', 5), row('2026-12-09T08:50:00', 7), row('2026-12-08T23:00:00', 3)], 'day', ['2026-12-09', '2026-12-08'], NOW)
    expect(today.slots[8]).toBe(12)
    expect(today.slots[15]).toBe(0)
    expect(today.slots[16]).toBeNull()
    expect(yest.slots[23]).toBe(3)
    expect(yest.slots[23] !== null && yest.slots.every((x) => x !== null)).toBe(true)
    expect(today.msgs).toBe(2)
  })
  it('tuần: thứ Hai là ô 0; tháng 30 ngày có ô 31 là null', () => {
    const [w] = compareSeries([row('2026-12-07T01:00:00', 4), row('2026-12-09T01:00:00', 6)], 'week', ['2026-12-07'], NOW)
    expect(w.slots.slice(0, 4)).toEqual([4, 0, 6, null])
    expect(w.slots[4]).toBeNull()
    const [m] = compareSeries([row('2026-11-30T10:00:00', 9)], 'month', ['2026-11-01'], NOW)
    expect(m.slots[29]).toBe(9)
    expect(m.slots[30]).toBeNull()
  })
})

describe('chênh lệch / tích lũy', () => {
  it('deltaVs', () => {
    const t = (input: number) => ({ input, output: 0, cacheWrite: 0, cacheRead: 0, msgs: 1 })
    expect(deltaVs(t(100), t(150))).toBe(0.5)
    expect(deltaVs(t(0), t(5))).toBeNull()
  })
  it('cumulative giữ null', () => expect(cumulative([1, 2, null, null])).toEqual([1, 3, null, null]))
})
