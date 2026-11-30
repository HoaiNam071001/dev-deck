import { ShortNum } from './ShortNum'
import { fmt } from '../lib/format'
import { KEYS, totalOf, type Totals } from '../lib/usage'

export interface ChartRow extends Totals { k: string }

/**
 * Biểu đồ cột ngang cho một nhóm (nhà cung cấp / model / dự án / nhánh / phiên).
 * Độ dài cột = tổng token so với dòng lớn nhất; cột chia đoạn theo loại token (cùng màu với biểu đồ Tổng quan).
 */
export function GroupChart({ title, rows, render, dot, tip, sub }: {
  title: string
  rows: ChartRow[]
  render: (k: string) => string
  dot?: (k: string) => string | undefined
  tip?: (k: string) => string | undefined
  sub?: (k: string) => string
}) {
  const max = Math.max(1, ...rows.map(totalOf))
  const sum = rows.reduce((n, r) => n + totalOf(r), 0) || 1
  return (
    <section className="panel" aria-label={title}>
      <h2 className="panel-h">{title}</h2>
      <div className="gc">
        {rows.map((r) => {
          const t = totalOf(r)
          const w = (t / max) * 100
          const s = sub?.(r.k)
          return (
            <div key={r.k} className="gc-row" title={tip?.(r.k) ?? r.k}>
              <div className="gc-top">
                <span className="gc-name">{dot?.(r.k) && <i className="pdot" style={{ background: dot(r.k) }} />}<span className="truncate">{render(r.k)}</span></span>
                <span className="gc-val"><ShortNum n={t} /><span className="gc-pct">{((t / sum) * 100).toFixed(t / sum >= 0.1 ? 0 : 1)}%</span></span>
              </div>
              <div className="gc-bar" role="img" aria-label={`${render(r.k)}: ${fmt(t)} token`}>
                <div className="gc-fill" style={{ width: w + '%' }}>
                  {KEYS.map(({ k, color }) => {
                    const v = r[k as keyof Totals] as number
                    return v > 0 ? <span key={k} style={{ flex: v, background: color }} /> : null
                  })}
                </div>
              </div>
              <div className="gc-sub">
                <span>{fmt(r.msgs)} tin</span>
                <span>in <ShortNum n={r.input} /> · out <ShortNum n={r.output} /></span>
                <span>cache <ShortNum n={r.cacheRead + r.cacheWrite} /></span>
                {s && <span className="ml-auto">{s}</span>}
              </div>
            </div>
          )
        })}
        {!rows.length && <div className="empty">Không có dữ liệu</div>}
      </div>
    </section>
  )
}

export function TypeLegend() {
  return <div className="legend">{KEYS.map(({ k, label, color }) => <span key={k}><i style={{ background: color }} />{label}</span>)}</div>
}
