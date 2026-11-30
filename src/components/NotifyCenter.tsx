import { useState } from 'react'
import {
  TABS, centerOpen, clearNotices, dayGroup, markAllRead, markRead, openTarget, setCenterOpen, setNotifySettings, setSettingsOpen, tabLabel, unreadSummary,
  useCenterOpen, useNotices, useNotifySettings, useSettingsOpen, type DayGroup, type NoticeTab, type TabPrefs
} from '../lib/notices'
import { navigate } from '../lib/router'
import { setState } from '../lib/store'
import { bridge } from '../lib/platform'
import { Modal } from './Modal'
import { Icon } from './ui'

/** Chuông ở thanh tiêu đề: số chưa đọc (cam, đỏ nếu có lỗi chưa đọc). */
export function BellButton() {
  const sum = unreadSummary(useNotices())
  return (
    <button className="tb-bell" aria-label="Hộp thông báo" title="Hộp thông báo (Ctrl+Shift+N)" onClick={() => setCenterOpen(!centerOpen())}>
      <Icon name="bell" size={15} />
      {sum.count > 0 && <span className={'rail-badge' + (sum.hasErr ? ' red' : '')}>{sum.count > 99 ? '99+' : sum.count}</span>}
    </button>
  )
}

const hhmm = (at: number) => new Date(at).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' })
const GROUPS: DayGroup[] = ['Hôm nay', 'Hôm qua', 'Trước đó']

function CenterModal() {
  const list = useNotices()
  const [tab, setTab] = useState<NoticeTab | 'all'>('all')
  const sum = unreadSummary(list)
  const shown = list.filter((n) => tab === 'all' || n.tab === tab)
  const now = Date.now()
  const close = () => setCenterOpen(false)
  return (
    <Modal onClose={close} size="sm" header={<span>Thông báo{sum.count > 0 && <span className="text-fg-mute"> · {sum.count} chưa đọc</span>}</span>}>
      <div className="flex flex-wrap gap-1 border-b border-border px-3 py-2">
        <button className={'btn sm' + (tab === 'all' ? ' primary' : ' ghost')} onClick={() => setTab('all')}>Tất cả{sum.count > 0 ? ` ${sum.count}` : ''}</button>
        {TABS.map((t) => <button key={t.id} className={'btn sm' + (tab === t.id ? ' primary' : ' ghost')} onClick={() => setTab(t.id)}>{t.label}{sum.byTab[t.id].count > 0 ? ` ${sum.byTab[t.id].count}` : ''}</button>)}
      </div>
      <div className="flex flex-col">
        {!shown.length && <span className="px-3 py-6 text-center text-[12.5px] text-fg-mute">Chưa có thông báo nào.</span>}
        {GROUPS.map((g) => {
          const rows = shown.filter((n) => dayGroup(n.at, now) === g)
          if (!rows.length) return null
          return (
            <div key={g}>
              <div className="nc-group">{g}</div>
              {rows.map((n) => (
                <button key={n.id} className={`nc-row lv-${n.level}` + (n.read ? '' : ' unread')} onClick={() => { markRead(n.id); if (n.target) { close(); openTarget(n.target) } }}>
                  <span className="nc-meta">{tabLabel(n.tab)} · {hhmm(n.at)}</span>
                  <span className={n.read ? 'text-fg-soft' : 'font-medium'}>{n.title}</span>
                  {n.detail && <span className="nc-meta whitespace-pre-wrap break-words">{n.detail.split('\n').slice(0, 3).join('\n')}</span>}
                </button>
              ))}
            </div>
          )
        })}
      </div>
      <div className="flex items-center gap-2 border-t border-border px-3 py-2">
        <button className="btn sm ghost" disabled={!sum.count} onClick={markAllRead}>Đọc hết</button>
        <button className="btn sm ghost" disabled={!list.length} onClick={clearNotices}>Xóa hết</button>
        <span className="flex-1" />
        <button className="btn sm" onClick={() => { close(); setSettingsOpen(true) }}>Cài đặt thông báo</button>
      </div>
    </Modal>
  )
}

const KINDS: { key: keyof TabPrefs; label: string }[] = [{ key: 'toast', label: 'Toast' }, { key: 'os', label: 'Hệ điều hành' }, { key: 'badge', label: 'Badge' }]

function SettingsModal() {
  const s = useNotifySettings()
  const hasOs = !!bridge()?.notify
  const setTabPref = (t: NoticeTab, k: keyof TabPrefs, v: boolean) => setNotifySettings({ ...s, tabs: { ...s.tabs, [t]: { ...s.tabs[t], [k]: v } } })
  const close = () => setSettingsOpen(false)
  const types = (t: NoticeTab) => {
    if (t === 'ai') return () => { close(); setState({ openAiNotify: true }); navigate('/ai') }
    if (t === 'jira') return () => { close(); setState({ openJiraNotify: true }); navigate('/jira') }
    return null
  }
  return (
    <Modal onClose={close} header="Cài đặt thông báo">
      <div className="flex flex-col gap-4 p-4">
        <div className="nc-matrix">
          <span />{KINDS.map((k) => <span key={k.key} className="h">{k.label}</span>)}
          {TABS.map((t) => {
            const open = types(t.id)
            return [
              <span key={t.id} className="flex items-center gap-2">{t.label}{open && <button className="btn sm ghost" onClick={open}>Loại sự kiện…</button>}</span>,
              ...KINDS.map((k) => (
                <input key={t.id + k.key} type="checkbox" aria-label={`${t.label}: ${k.label}`} disabled={k.key === 'os' && !hasOs} checked={s.tabs[t.id][k.key]} onChange={(e) => setTabPref(t.id, k.key, e.target.checked)} />
              ))
            ]
          })}
        </div>
        {!hasOs && <span className="text-[12px] text-fg-mute">Thông báo hệ điều hành chỉ có trong app desktop.</span>}
        <label className="flex items-center gap-2 text-[12.5px]">
          <input type="checkbox" checked={s.quiet.on} onChange={(e) => setNotifySettings({ ...s, quiet: { ...s.quiet, on: e.target.checked } })} />
          Không làm phiền từ
          <input type="time" value={s.quiet.from} onChange={(e) => setNotifySettings({ ...s, quiet: { ...s.quiet, from: e.target.value } })} />
          đến
          <input type="time" value={s.quiet.to} onChange={(e) => setNotifySettings({ ...s, quiet: { ...s.quiet, to: e.target.value } })} />
        </label>
        <span className="-mt-3 text-[11.5px] text-fg-mute">Trong khung này không hiện toast, thông báo hệ điều hành và âm; badge và hộp thông báo vẫn cập nhật.</span>
        <label className="flex items-center gap-2 text-[12.5px]">
          <input type="checkbox" checked={s.onlyBlurred} onChange={(e) => setNotifySettings({ ...s, onlyBlurred: e.target.checked })} />
          Chỉ báo hệ điều hành khi cửa sổ không được xem
        </label>
        <label className="flex items-center gap-2 text-[12.5px]">
          <input type="checkbox" checked={s.sound} onChange={(e) => setNotifySettings({ ...s, sound: e.target.checked })} />
          Phát âm báo (chỉ cảnh báo và lỗi)
        </label>
      </div>
    </Modal>
  )
}

export function NotifyCenter() {
  const center = useCenterOpen()
  const settings = useSettingsOpen()
  return <>{center && <CenterModal />}{settings && <SettingsModal />}</>
}
