import { useMemo, useState } from 'react'
import type { UsageRow } from '../types'
import { CompareChart } from './CompareChart'
import { Segmented } from './ui'
import { ShortNum } from './ShortNum'
import { fmt } from '../lib/format'
import { CMP_KINDS, CMP_MAX, compareSeries, cumulative, defaultPeriods, deltaVs, periodLabel, periodStart, shiftPeriod, type CmpKind } from '../lib/compare'
import { dayKey } from '../lib/format'
import { usePersisted } from '../lib/persist'
import { SERIES_COLORS } from '../lib/usage'


/** So sánh token giữa nhiều ngày / tuần / tháng. Mặc định: kỳ hiện tại với kỳ liền trước. `rows` đã lọc theo nhà cung cấp / dự án / nhánh. */
export function AiCompare({ rows }: { rows: UsageRow[] }) {
  const [kind, setKind] = usePersisted<CmpKind>('ai.cmpKind', 'day', (v) => v === 'day' || v === 'week' || v === 'month')
  const [dayS, setDayS] = useState<string[]>(() => defaultPeriods('day'))
  const [weekS, setWeekS] = useState<string[]>(() => defaultPeriods('week'))
  const [monthS, setMonthS] = useState<string[]>(() => defaultPeriods('month'))
  const [accum, setAccum] = usePersisted<boolean>('ai.cmpAccum', false, (v) => typeof v === 'boolean')
  const [pick, setPick] = useState('')
  const now = new Date()
  const cur = periodStart(kind, dayKey(now))
  const starts = kind === 'day' ? dayS : kind === 'week' ? weekS : monthS
  const setStarts = kind === 'day' ? setDayS : kind === 'week' ? setWeekS : setMonthS

  const series = useMemo(() => compareSeries(rows, kind, starts), [rows, kind, starts]) // eslint-disable-line react-hooks/exhaustive-deps
  const lines = series.map((s, i) => ({
    key: s.start, label: periodLabel(kind, s.start, now), color: SERIES_COLORS[i % SERIES_COLORS.length], values: accum ? cumulative(s.slots) : s.slots,
  }))
  const add = (start: string) => setStarts((l) => (l.includes(start) || l.length >= CMP_MAX ? l : [...l, start]))
  const oldest = [...starts].sort()[0]
  const base = series[0]
  const unit = kind === 'day' ? 'giờ' : 'ngày'

  return (
    <>
      <section className="panel pad">
        <div className="panel-bar flex-wrap gap-x-4 gap-y-2">
          <h2>So sánh token theo {kind === 'day' ? 'ngày' : kind === 'week' ? 'tuần' : 'tháng'}</h2>
          <div className="ml-auto flex flex-wrap items-center gap-2">
            <Segmented label="Loại kỳ" value={kind} onChange={setKind} options={CMP_KINDS.map(({ id, label }) => ({ id, label }))} />
            <Segmented label="Kiểu đường" value={accum ? 'sum' : 'each'} onChange={(v) => setAccum(v === 'sum')}
              options={[{ id: 'each', label: `Theo ${unit}`, title: `Token trong từng ${unit}` }, { id: 'sum', label: 'Tích lũy', title: 'Cộng dồn từ đầu kỳ' }]} />
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2 pb-2">
          {series.map((s, i) => (
            <span key={s.start} className="chip" style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
              <i style={{ background: SERIES_COLORS[i % SERIES_COLORS.length], width: 10, height: 10, borderRadius: 2, display: 'inline-block' }} />
              {periodLabel(kind, s.start, now)}
              {starts.length > 1 && <button type="button" className="ghost" aria-label={'Bỏ ' + periodLabel(kind, s.start, now)} title="Bỏ kỳ này" onClick={() => setStarts((l) => l.filter((x) => x !== s.start))}>✕</button>}
            </span>
          ))}
          {starts.length < CMP_MAX && <>
            {!starts.includes(cur) && <button type="button" className="btn sm" onClick={() => add(cur)}>+ {kind === 'day' ? 'Hôm nay' : kind === 'week' ? 'Tuần này' : 'Tháng này'}</button>}
            <button type="button" className="btn sm" title="Thêm kỳ liền trước kỳ cũ nhất đang so" onClick={() => add(shiftPeriod(kind, oldest, -1))}>+ Kỳ trước nữa</button>
            <input type="date" aria-label="Chọn ngày để thêm kỳ" value={pick} max={dayKey(now)} style={{ height: 28 }}
              onChange={(e) => { if (e.target.value) { add(periodStart(kind, e.target.value)); setPick('') } }} />
          </>}
          <button type="button" className="btn sm ml-auto" onClick={() => setStarts(defaultPeriods(kind))}>Mặc định</button>
        </div>
        <CompareChart kind={kind} lines={lines} />
      </section>

      <section className="panel">
        <h2 className="panel-h">Tổng từng kỳ</h2>
        <table className="tbl">
          <thead><tr><th scope="col">Kỳ</th><th scope="col">Tin</th><th scope="col">In / Out</th><th scope="col">Cache</th><th scope="col" className="w-total">Tổng</th><th scope="col">So với {base ? periodLabel(kind, base.start, now) : 'kỳ đầu'}</th></tr></thead>
          <tbody>
            {series.map((s, i) => {
              const d = i === 0 ? null : deltaVs(base, s)
              const total = s.input + s.output + s.cacheWrite + s.cacheRead
              return (
                <tr key={s.start}>
                  <td><i className="pdot" style={{ background: SERIES_COLORS[i % SERIES_COLORS.length] }} />{periodLabel(kind, s.start, now)}{s.start === cur && <span className="muted"> · đang diễn ra</span>}</td>
                  <td className="muted">{fmt(s.msgs)}</td>
                  <td><ShortNum n={s.input} /> / <ShortNum n={s.output} /></td>
                  <td><ShortNum n={s.cacheRead + s.cacheWrite} /></td>
                  <td title={fmt(total) + ' token'}><ShortNum n={total} /></td>
                  <td>{i === 0 ? <span className="muted">kỳ gốc</span> : d === null ? <span className="muted">—</span> : <span style={{ color: d > 0 ? 'var(--behind)' : 'var(--accent)' }}>{d > 0 ? '▲' : '▼'} {Math.abs(d * 100).toFixed(0)}%</span>}</td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </section>
      <p className="muted px-1">Kỳ đang diễn ra mới có số liệu tới hiện tại nên thường thấp hơn kỳ đã qua; xem đường "Tích lũy" để so cùng thời điểm. Tuần tính từ thứ Hai. Theo bộ lọc nhà cung cấp / dự án / nhánh đang chọn.</p>
    </>
  )
}
