import { useEffect, useRef, useState } from 'react'
import { axisParts, fmt } from '../lib/format'
import { slotCount, slotLabel, type CmpKind } from '../lib/compare'

export interface CmpLine { key: string; label: string; color: string; values: (number | null)[] }

const H = 240
const PAD = { l: 48, r: 12, t: 10, b: 28 }

/** Mỗi kỳ một đường trên cùng trục (giờ trong ngày / ngày trong tuần / ngày trong tháng). Đường dừng ở "bây giờ" với kỳ đang diễn ra. */
export function CompareChart({ kind, lines }: { kind: CmpKind; lines: CmpLine[] }) {
  const wrap = useRef<HTMLDivElement>(null)
  const [W, setW] = useState(800)
  const [hover, setHover] = useState<{ i: number; x: number; y: number } | null>(null)
  useEffect(() => {
    const el = wrap.current
    if (!el) return
    const ro = new ResizeObserver(() => setW(el.clientWidth || 800))
    ro.observe(el)
    setW(el.clientWidth || 800)
    return () => ro.disconnect()
  }, [])

  // Tháng: bỏ ô thừa ở cuối nếu mọi kỳ đều null ở đó (tháng 28–30 ngày)
  let n = slotCount(kind)
  while (n > 1 && lines.every((l) => l.values[n - 1] == null)) n--
  const max = Math.max(1, ...lines.flatMap((l) => l.values.slice(0, n).map((v) => v ?? 0)))
  const bw = (W - PAD.l - PAD.r) / n
  const cx = (i: number) => PAD.l + i * bw + bw / 2
  const y = (v: number) => PAD.t + (H - PAD.t - PAD.b) * (1 - v / max)
  const step = kind === 'day' ? 3 : kind === 'month' ? Math.ceil(n / 10) : 1

  return (
    <div ref={wrap} className="chart-wrap">
      <svg viewBox={`0 0 ${W} ${H}`} width="100%" height={H} role="img" aria-label={`So sánh token giữa ${lines.length} kỳ, cao nhất ${fmt(max)} token`} onMouseLeave={() => setHover(null)}>
        {[0, 1, 2, 3, 4].map((i) => {
          const v = (max * i) / 4
          const [num, unit] = axisParts(Math.round(v))
          return (
            <g key={i}>
              <line x1={PAD.l} x2={W - PAD.r} y1={y(v)} y2={y(v)} className="grid-line" />
              <text x={PAD.l - 6} y={y(v) + 4} textAnchor="end" className="axis">{num}{unit && <tspan className={'unit-svg unit-svg-' + unit}>{unit}</tspan>}</text>
            </g>
          )
        })}
        {Array.from({ length: n }, (_, i) => i % step === 0 && <text key={i} x={cx(i)} y={H - PAD.b + 17} textAnchor="middle" className="axis">{slotLabel(kind, i)}</text>)}
        {hover && <line x1={cx(hover.i)} x2={cx(hover.i)} y1={PAD.t} y2={H - PAD.b} className="day-line" />}
        {lines.map((l) => {
          const pts = l.values.slice(0, n).map((v, i) => (v === null ? null : [cx(i), y(v)] as const))
          const drawn = pts.filter((p): p is readonly [number, number] => !!p)
          return (
            <g key={l.key}>
              <polyline fill="none" stroke={l.color} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" points={drawn.map((p) => p.join(',')).join(' ')} />
              {drawn.length <= 31 && drawn.map((p, i) => <circle key={i} cx={p[0]} cy={p[1]} r={2.5} fill={l.color} />)}
            </g>
          )
        })}
        {Array.from({ length: n }, (_, i) => (
          <rect key={i} x={PAD.l + i * bw} y={PAD.t} width={bw} height={H - PAD.t - PAD.b} fill="transparent" onMouseMove={(e) => setHover({ i, x: e.clientX, y: e.clientY })} />
        ))}
      </svg>
      {hover && (
        <div className="tip" style={{ left: Math.min(hover.x + 12, window.innerWidth - 220), top: hover.y + 12 }}>
          <b>{kind === 'day' ? slotLabel(kind, hover.i) : kind === 'week' ? slotLabel(kind, hover.i) : 'Ngày ' + slotLabel(kind, hover.i)}</b>
          {lines.map((l) => <div key={l.key} className="tip-r"><span><i style={{ background: l.color }} />{l.label}</span><span className="mono">{l.values[hover.i] == null ? '—' : fmt(l.values[hover.i]!)}</span></div>)}
        </div>
      )}
    </div>
  )
}
