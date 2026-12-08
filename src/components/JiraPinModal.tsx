import { useState } from 'react'
import { api, useLoad } from '../api'
import { ticketKey } from '../lib/jiraKey'
import { Modal } from './Modal'
import { Spinner } from './ui'

const MAX = 10

/** Ghim ticket + chọn ticket liên quan (13g): gợi ý lấy từ Jira một lần (issue link, epic / parent, sub-task), nhập thêm mã tay được; sửa lại sau bằng cùng hộp thoại. */
export function JiraPinModal({ issueKey, initial, edit, onClose, onSave }: { issueKey: string; initial: string[]; edit: boolean; onClose: () => void; onSave: (related: string[]) => Promise<void> }) {
  const sug = useLoad(async () => (await api.jiraRelated(issueKey)).suggestions, [issueKey], 0)
  const [picked, setPicked] = useState<string[]>(initial)
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const suggestions = sug.data ?? []
  const manual = picked.filter((k) => !suggestions.some((s) => s.key === k))
  const toggle = (k: string) => setPicked((p) => (p.includes(k) ? p.filter((x) => x !== k) : p.length < MAX ? [...p, k] : p))
  const k = ticketKey(text)
  const add = () => { if (k && k !== issueKey) { setPicked((p) => (p.includes(k) || p.length >= MAX ? p : [...p, k])); setText('') } }
  const save = async () => { setBusy(true); try { await onSave(picked); onClose() } catch { /* savePin đã báo lỗi */ } finally { setBusy(false) } }
  const row = (key: string, summary: string, rel: string) => (
    <label key={key} className="flex items-center gap-2 border-b border-border px-1 py-1.5 text-[12.5px] last:border-0">
      <input type="checkbox" checked={picked.includes(key)} onChange={() => toggle(key)} />
      <span className="font-mono text-[11.5px] text-fg-soft">{key}</span>
      <span className="min-w-0 flex-1 truncate" title={summary}>{summary}</span>
      {rel && <span className="flex-none text-[11px] text-fg-mute">{rel}</span>}
    </label>
  )
  return (
    <Modal size="sm" onClose={onClose} header={<span>{edit ? 'Ticket liên quan' : 'Ghim'} <span className="font-mono">{issueKey}</span></span>}>
      <div className="flex flex-col gap-2 px-4 py-3">
        <p className="text-[12px] text-fg-mute">Chọn ticket mà bạn ghim <span className="font-mono">{issueKey}</span> để theo dõi / kiểm tra cho. Chỉ lưu trên máy, không ghi lên Jira.</p>
        {sug.loading && !sug.data && <Spinner label="Đang lấy ticket liên quan từ Jira…" />}
        {sug.error && <div className="text-[12px] text-fg-mute">Không lấy được gợi ý từ Jira ({sug.error}). Vẫn nhập mã tay được.</div>}
        {sug.data && !suggestions.length && <div className="text-[12px] text-fg-mute">Jira không có ticket liên kết nào.</div>}
        <div className="max-h-[260px] overflow-auto">
          {suggestions.map((s) => row(s.key, s.summary, s.rel))}
          {manual.map((m) => row(m, 'Nhập tay', ''))}
        </div>
        <div className="flex items-center gap-2">
          <input className="input flex-1" placeholder="Thêm mã hoặc dán link ticket, vd PG-5571" value={text} maxLength={300} onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); add() } }} />
          <button className="btn" disabled={!k || k === issueKey} onClick={add}>Thêm</button>
        </div>
        {picked.length >= MAX && <span className="text-[11.5px] text-fg-mute">Tối đa {MAX} ticket liên quan.</span>}
        <div className="flex items-center justify-end gap-2 pt-1">
          <button className="btn" onClick={onClose}>Hủy</button>
          <button className="btn primary" disabled={busy} onClick={() => void save()}>{edit ? 'Lưu' : picked.length ? `Ghim kèm ${picked.length} ticket` : 'Ghim'}</button>
        </div>
      </div>
    </Modal>
  )
}
