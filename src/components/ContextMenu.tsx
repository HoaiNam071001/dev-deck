import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { createPortal } from 'react-dom'

export type MenuItem = { sep: true } | { label: string; key?: string; danger?: boolean; disabled?: boolean; run: () => void }

/** Menu nổi gắn vào phần tử cha (position: relative). Đóng khi bấm ra ngoài hoặc nhấn Esc; ↑↓ chọn mục. */
export function ContextMenu({ items, onClose, label, up, children }: { items: MenuItem[]; onClose: () => void; label: string; up?: boolean; children?: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null)
  const anchor = useRef<HTMLSpanElement>(null)
  const [pos, setPos] = useState<CSSProperties>({ visibility: 'hidden' })
  // Menu dựng ở body (position: fixed) để không bị khung cuộn / contain của hàng cắt mất;
  // đặt theo phần tử cha của anchor, hết chỗ phía dưới thì mở lên trên.
  useLayoutEffect(() => {
    const host = anchor.current?.parentElement?.getBoundingClientRect(), m = ref.current
    if (!host || !m) return
    const h = m.offsetHeight, w = m.offsetWidth, vh = window.innerHeight
    let top = up ? host.bottom - 40 - h : host.top + 40
    if (top + h > vh - 8) top = host.bottom - 40 - h
    top = Math.max(8, Math.min(top, vh - h - 8))
    const left = Math.max(8, Math.min(host.right - 8 - w, window.innerWidth - w - 8))
    setPos({ top, left, right: 'auto', bottom: 'auto', position: 'fixed' })
  }, [up])
  useEffect(() => {
    ref.current?.querySelector<HTMLButtonElement>('button:not(:disabled)')?.focus()
    const down = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) onClose() }
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { e.stopPropagation(); onClose() }
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault()
        const btns = [...(ref.current?.querySelectorAll<HTMLButtonElement>('button:not(:disabled)') ?? [])]
        const i = btns.indexOf(document.activeElement as HTMLButtonElement)
        btns[(i + (e.key === 'ArrowDown' ? 1 : -1) + btns.length) % btns.length]?.focus()
      }
    }
    document.addEventListener('mousedown', down)
    document.addEventListener('keydown', key, true)
    return () => { document.removeEventListener('mousedown', down); document.removeEventListener('keydown', key, true) }
  }, [onClose])
  return (<>
    <span ref={anchor} hidden />
    {createPortal(
    <div ref={ref} className="menu" role="menu" aria-label={label} style={pos}>
      {items.map((m, i) => 'sep' in m
        ? <div key={i} className="menu-sep" role="separator" />
        : <button key={i} role="menuitem" className={'menu-item' + (m.danger ? ' danger' : '')} disabled={m.disabled} onClick={() => { onClose(); m.run() }}>
            {m.label}{m.key && <span className="menu-key">{m.key}</span>}
          </button>)}
      {children}
    </div>, document.body)}
  </>)
}
