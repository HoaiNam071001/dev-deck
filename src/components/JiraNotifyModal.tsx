import { useState } from 'react'
import { api, useLoad } from '../api'
import { toast } from '../lib/store'
import type { JiraNotify, JiraNotifyRule } from '../types'
import { Modal } from './Modal'

const KINDS: { id: string; label: string }[] = [
  { id: 'status', label: 'Trạng thái' }, { id: 'comment', label: 'Comment' }, { id: 'assignee', label: 'Người nhận' }, { id: 'priority', label: 'Ưu tiên' }, { id: 'sprint', label: 'Sprint' },
]
const SOURCES: { id: keyof JiraNotify; label: string; hint: string }[] = [
  { id: 'mine', label: 'Việc của tôi', hint: 'Ticket giao cho tôi, chưa Done' },
  { id: 'pinned', label: 'Đã ghim', hint: 'Ticket tôi ghim' },
]

function Rule({ label, hint, rule, onChange }: { label: string; hint: string; rule: JiraNotifyRule; onChange: (r: JiraNotifyRule) => void }) {
  const [text, setText] = useState(rule.toStatuses.join(', '))
  const toggle = (k: string) => onChange({ ...rule, kinds: rule.kinds.includes(k) ? rule.kinds.filter((x) => x !== k) : [...rule.kinds, k] })
  const dim = rule.on ? '' : ' opacity-50'
  return (
    <section className="border-b border-border py-3 last:border-0">
      <div className="flex items-center gap-2">
        <div className="min-w-0"><div className="text-[13px] font-semibold">{label}</div><div className="text-[11.5px] text-fg-mute">{hint}</div></div>
        <button className="jr-switch ml-auto" role="switch" aria-checked={rule.on} aria-label={'Báo ' + label} onClick={() => onChange({ ...rule, on: !rule.on })} />
      </div>
      <div className={'mt-2 flex flex-col gap-2 text-[12.5px]' + dim}>
        <div className="flex flex-wrap gap-x-4 gap-y-1">
          {KINDS.map((k) => <label key={k.id} className="flex items-center gap-1.5"><input type="checkbox" disabled={!rule.on} checked={rule.kinds.includes(k.id)} onChange={() => toggle(k.id)} />{k.label}</label>)}
        </div>
        <label className="flex items-center gap-1.5"><input type="checkbox" disabled={!rule.on || !rule.kinds.includes('comment')} checked={rule.onlyMention} onChange={() => onChange({ ...rule, onlyMention: !rule.onlyMention })} />Comment chỉ khi nhắc tôi (@)</label>
        <label className="flex items-center gap-1.5"><input type="checkbox" disabled={!rule.on} checked={rule.skipMine} onChange={() => onChange({ ...rule, skipMine: !rule.skipMine })} />Bỏ thay đổi do tôi làm</label>
        <label className="flex items-center gap-2">Trạng thái chỉ khi sang
          <input className="input flex-1" disabled={!rule.on || !rule.kinds.includes('status')} placeholder="để trống = mọi trạng thái; vd Done, In Review" value={text} maxLength={400}
            onChange={(e) => { setText(e.target.value); onChange({ ...rule, toStatuses: e.target.value.split(',').map((t) => t.trim()).filter(Boolean) }) }} />
        </label>
      </div>
    </section>
  )
}

/** Cấu hình thông báo (13f): loại thay đổi nào được báo cho từng nguồn. Loại bị tắt không vào "Có gì mới" và không tính badge. */
export function JiraNotifyModal({ onClose, onSaved }: { onClose: () => void; onSaved: () => void }) {
  const { data, error } = useLoad(async () => (await api.jiraNotify()).notify, [], 0)
  const [draft, setDraft] = useState<JiraNotify | null>(null)
  const [busy, setBusy] = useState(false)
  const cfg = draft ?? data
  const save = async () => {
    if (!cfg) return
    setBusy(true)
    try { await api.jiraSetNotify(cfg); toast({ kind: 'ok', title: 'Đã lưu cấu hình thông báo' }); onSaved(); onClose() } catch (e) { toast({ kind: 'err', title: 'Không lưu được', detail: (e as Error).message }); setBusy(false) }
  }
  return (
    <Modal size="sm" onClose={onClose} header={<span>Thông báo Jira</span>}>
      {error && <div className="text-[12.5px] text-danger">{error}</div>}
      {cfg && (
        <>
          {SOURCES.map((s) => <Rule key={s.id} label={s.label} hint={s.hint} rule={cfg[s.id]} onChange={(r) => setDraft({ ...cfg, [s.id]: r })} />)}
          <p className="py-2 text-[11.5px] text-fg-mute">Nhóm theo dõi (người / JQL) có tick loại riêng khi thêm. Loại đã tắt không hiện ở “Có gì mới” và không tính vào số trên chuông.</p>
          <div className="flex justify-end gap-2 pt-1"><button className="btn" onClick={onClose}>Hủy</button><button className="btn primary" disabled={busy} onClick={save}>Lưu</button></div>
        </>
      )}
    </Modal>
  )
}
