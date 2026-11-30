import { useMemo, useRef, useState } from 'react'
import type { RemotePerson } from '../types'

/** Vị trí `@từ` đang gõ ngay trước con trỏ (null nếu không ở trong một mention). */
export function mentionAt(text: string, caret: number): { start: number; query: string } | null {
  const m = /(^|[\s(])@([\w.-]*)$/.exec(text.slice(0, caret))
  return m ? { start: caret - m[2].length - 1, query: m[2].toLowerCase() } : null
}

/** Lọc người theo từ khoá (username hoặc tên), username khớp đầu lên trước. */
export function matchPeople(people: RemotePerson[], query: string, max = 6): RemotePerson[] {
  const q = query.toLowerCase()
  const hit = people.filter((p) => !q || p.username.toLowerCase().includes(q) || p.name.toLowerCase().includes(q))
  const rank = (p: RemotePerson) => (p.username.toLowerCase().startsWith(q) ? 0 : 1)
  return hit.sort((a, b) => rank(a) - rank(b)).slice(0, max)
}

/** Ô nhập có gợi ý @mention từ danh sách người liên quan (↑↓ chọn, Enter / Tab chèn, Esc đóng). */
export function MentionTextarea({ value, onChange, people, ...rest }: {
  value: string; onChange: (v: string) => void; people: RemotePerson[]
} & Omit<React.TextareaHTMLAttributes<HTMLTextAreaElement>, 'value' | 'onChange'>) {
  const ref = useRef<HTMLTextAreaElement>(null)
  const [caret, setCaret] = useState(0)
  const [idx, setIdx] = useState(0)
  const [dismissed, setDismissed] = useState(false)
  const at = dismissed ? null : mentionAt(value, caret)
  const list = useMemo(() => (at ? matchPeople(people, at.query) : []), [at?.query, people]) // eslint-disable-line react-hooks/exhaustive-deps
  const open = !!at && list.length > 0

  const pick = (p: RemotePerson) => {
    if (!at) return
    const next = value.slice(0, at.start) + '@' + p.username + ' ' + value.slice(caret)
    const pos = at.start + p.username.length + 2
    onChange(next); setCaret(pos); setIdx(0)
    requestAnimationFrame(() => { ref.current?.focus(); ref.current?.setSelectionRange(pos, pos) })
  }

  return (
    <div className="relative">
      <textarea {...rest} ref={ref} value={value}
        onChange={(e) => { onChange(e.target.value); setCaret(e.target.selectionStart); setIdx(0); setDismissed(false) }}
        onSelect={(e) => setCaret(e.currentTarget.selectionStart)}
        onKeyDown={(e) => {
          if (!open) return
          if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); setIdx((i) => (i + (e.key === 'ArrowDown' ? 1 : -1) + list.length) % list.length) }
          else if (e.key === 'Enter' || e.key === 'Tab') { e.preventDefault(); pick(list[Math.min(idx, list.length - 1)]) }
          else if (e.key === 'Escape') { e.stopPropagation(); setDismissed(true) }
        }} />
      {open && (
        <div className="menu !absolute !right-auto left-2 !top-auto bottom-full mb-1 !w-[260px]" role="listbox" aria-label="Gợi ý mention">
          {list.map((p, i) => (
            <button key={p.username} type="button" role="option" aria-selected={i === idx} className={'menu-item' + (i === idx ? ' bg-primary-soft' : '')}
              onMouseDown={(e) => { e.preventDefault(); pick(p) }}>
              <span className="truncate">{p.name}</span><span className="menu-key">@{p.username}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  )
}
