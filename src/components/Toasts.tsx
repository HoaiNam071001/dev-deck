import { useEffect, useRef, useState } from 'react'
import { dismissToast, useStore, type Toast } from '../lib/store'
import { setCenterOpen, tabLabel, type NoticeTab } from '../lib/notices'
import { Icon } from './ui'

const AUTO_MS = { info: 5000, ok: 4000, warn: 10000 } as const
const MAX_SHOWN = 3

const levelOf = (t: Toast) => t.level ?? (t.kind === 'err' ? 'err' : 'ok')
const hhmm = (at?: number) => (at ? new Date(at).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' }) : '')

/** Một toast: thanh màu theo mức, tự tắt (lỗi thì giữ tới khi đóng), tạm dừng đếm ngược khi rê chuột. Nội dung luôn là chữ, không HTML. */
function ToastItem({ t }: { t: Toast }) {
  const level = levelOf(t)
  const total = level === 'err' ? 0 : AUTO_MS[level]
  const [paused, setPaused] = useState(false)
  const left = useRef(total)
  useEffect(() => {
    if (!total || paused) return
    const start = Date.now()
    const id = setTimeout(() => dismissToast(t.id), left.current)
    return () => { clearTimeout(id); left.current = Math.max(0, left.current - (Date.now() - start)) }
  }, [paused, total, t.id])
  const open = t.onOpen
  return (
    <div className={'toast lv-' + level} role={level === 'err' ? 'alert' : 'status'} onMouseEnter={() => setPaused(true)} onMouseLeave={() => setPaused(false)}>
      <span className={'toast-ic ' + (level === 'err' || level === 'warn' ? 'err' : 'ok')}><Icon name={level === 'ok' || level === 'info' ? 'check' : 'alert'} size={12} /></span>
      <span className="toast-body">
        {(t.tab || t.at) && <span className="toast-meta">{t.tab ? tabLabel(t.tab as NoticeTab) : ''}{t.tab && t.at ? ' · ' : ''}{hhmm(t.at)}</span>}
        <span className="toast-t">{t.title}</span>
        {t.detail && <span className="toast-d">{t.detail}</span>}
        <span className="toast-actions">
          {open && <button className="btn sm" onClick={() => { dismissToast(t.id); open() }}>Mở</button>}
          <button className="btn sm ghost" onClick={() => dismissToast(t.id)}>{open ? 'Bỏ qua' : 'Đóng'}</button>
        </span>
      </span>
      {total > 0 && <span className="toast-bar" style={{ animationDuration: total + 'ms', animationPlayState: paused ? 'paused' : 'running' }} />}
    </div>
  )
}

export function Toasts() {
  const toasts = useStore((s) => s.toasts)
  const ref = useRef<HTMLDivElement>(null)
  // Modal dùng showModal() nên nằm ở top layer, z-index không vượt được. Toast là popover (cũng top layer);
  // hiện lại mỗi khi có toast mới để nó nằm trên modal đang mở.
  useEffect(() => {
    const el = ref.current as (HTMLDivElement & { showPopover?: () => void; hidePopover?: () => void }) | null
    if (!el?.showPopover) return
    try {
      if (el.matches(':popover-open')) el.hidePopover?.()
      if (toasts.length) el.showPopover()
    } catch { /* trình duyệt không hỗ trợ: toast vẫn hiện bằng z-index */ }
  }, [toasts])
  const shown = toasts.slice(-MAX_SHOWN)
  const more = toasts.length - shown.length
  return (
    <div ref={ref} className="toasts" role="region" aria-label="Thông báo" {...({ popover: 'manual' } as object)}>
      {more > 0 && <button className="toast-more" onClick={() => { toasts.slice(0, more).forEach((t) => dismissToast(t.id)); setCenterOpen(true) }}>+{more} thông báo nữa</button>}
      {shown.map((t) => <ToastItem key={t.id} t={t} />)}
    </div>
  )
}
