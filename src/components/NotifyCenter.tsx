import { useEffect, useRef, useState } from 'react'
import {
  EVENTS, TABS, centerOpen, clampJobSeconds, clearNotices, dayGroup, eventOn, markAllRead, markRead, openTarget, setCenterOpen, setEvent, setNotifySettings, setSettingsOpen, tabLabel, unreadSummary,
  useCenterOpen, useNotices, useNotifySettings, useSettingsOpen, type DayGroup, type NoticeTab, type NotifySettings, type TabPrefs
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
const TAB_UI: Record<NoticeTab, { icon: string; color: string }> = {
  ai: { icon: 'ai', color: '#a78bfa' }, jira: { icon: 'ticket', color: '#60a5fa' }, remotes: { icon: 'merge', color: '#f59e0b' },
  jobs: { icon: 'terminal', color: '#34d399' }, git: { icon: 'git', color: '#f472b6' }
}
const GROUPS: DayGroup[] = ['Hôm nay', 'Hôm qua', 'Trước đó']

function CenterModal() {
  const list = useNotices()
  const [tab, setTab] = useState<NoticeTab | 'all'>('all')
  const sum = unreadSummary(list)
  const shown = list.filter((n) => tab === 'all' || n.tab === tab)
  const now = Date.now()
  const close = () => setCenterOpen(false)
  return (
    <Modal onClose={close} size="lg" header={<span>Thông báo{sum.count > 0 && <span className="text-fg-mute"> · {sum.count} chưa đọc</span>}</span>}>
      <div className="flex h-full flex-col">
      <div className="flex flex-none flex-wrap gap-1 border-b border-border px-3 py-2">
        <button className={'btn sm nc-tab' + (tab === 'all' ? ' primary' : ' ghost')} onClick={() => setTab('all')}>Tất cả{sum.count > 0 && <span className="nc-cnt">{sum.count}</span>}</button>
        {TABS.map((t) => <button key={t.id} className={'btn sm nc-tab' + (tab === t.id ? ' primary' : ' ghost')} style={{ ['--c' as string]: TAB_UI[t.id].color }} onClick={() => setTab(t.id)}>
          <Icon name={TAB_UI[t.id].icon} size={13} />{t.label}{sum.byTab[t.id].count > 0 && <span className={'nc-cnt' + (sum.byTab[t.id].hasErr ? ' err' : '')}>{sum.byTab[t.id].count}</span>}
        </button>)}
      </div>
      <div className="flex min-h-0 flex-1 flex-col overflow-y-auto">
        {!shown.length && <span className="px-3 py-6 text-center text-[12.5px] text-fg-mute">Chưa có thông báo nào.</span>}
        {GROUPS.map((g) => {
          const rows = shown.filter((n) => dayGroup(n.at, now) === g)
          if (!rows.length) return null
          return (
            <div key={g}>
              <div className="nc-group">{g}</div>
              {rows.map((n) => (
                <button key={n.id} className={`nc-row lv-${n.level}` + (n.read ? '' : ' unread')} onClick={() => { markRead(n.id); if (n.target) { close(); openTarget(n.target) } }}>
                  <span className="nc-ico" style={{ ['--c' as string]: TAB_UI[n.tab].color }}><Icon name={TAB_UI[n.tab].icon} size={16} /></span>
                  <span className="nc-main">
                    <span className="nc-top">
                      <span className="nc-tag" style={{ ['--c' as string]: TAB_UI[n.tab].color }}>{tabLabel(n.tab)}</span>
                      <span className="nc-meta">{hhmm(n.at)}</span>
                    </span>
                    <span className={n.read ? 'text-fg-soft' : 'font-medium'}>{n.title}</span>
                    {n.detail && <span className="nc-meta whitespace-pre-wrap break-words">{n.detail.split('\n').slice(0, 3).join('\n')}</span>}
                  </span>
                </button>
              ))}
            </div>
          )
        })}
      </div>
      <div className="flex flex-none items-center gap-2 border-t border-border px-3 py-2">
        <button className="btn sm ghost" disabled={!sum.count} onClick={markAllRead}>Đọc hết</button>
        <button className="btn sm ghost" disabled={!list.length} onClick={clearNotices}>Xóa hết</button>
        <span className="flex-1" />
        <button className="btn sm" onClick={() => { close(); setSettingsOpen(true) }}>Cài đặt thông báo</button>
      </div>
      </div>
    </Modal>
  )
}

const KINDS: { key: keyof TabPrefs; label: string }[] = [{ key: 'toast', label: 'Toast' }, { key: 'os', label: 'Hệ điều hành' }, { key: 'badge', label: 'Badge' }]

/** Một công tắc trong cài đặt: đọc và ghi trên bản cài đặt (không đụng bản cũ). */
type Flag = { on: (s: NotifySettings) => boolean; set: (s: NotifySettings, v: boolean) => NotifySettings }
const kindFlag = (t: NoticeTab, k: keyof TabPrefs): Flag => ({ on: (s) => s.tabs[t][k], set: (s, v) => ({ ...s, tabs: { ...s.tabs, [t]: { ...s.tabs[t], [k]: v } } }) })
const eventFlag = (t: NoticeTab, e: string): Flag => ({ on: (s) => eventOn(s, t, e), set: (s, v) => setEvent(s, t, e, v) })

/** Ô chọn gộp nhiều công tắc: tick khi bật hết, gạch ngang khi bật một phần; bấm thì bật hết (hoặc tắt hết nếu đang bật hết). */
function GroupBox({ s, flags, label }: { s: NotifySettings; flags: Flag[]; label: string }) {
  const ref = useRef<HTMLInputElement>(null)
  const n = flags.filter((f) => f.on(s)).length
  const all = n === flags.length && n > 0
  useEffect(() => { if (ref.current) ref.current.indeterminate = n > 0 && !all }, [n, all])
  return <input ref={ref} type="checkbox" aria-label={label} disabled={!flags.length} checked={all} onChange={() => setNotifySettings(flags.reduce((acc, f) => f.set(acc, !all), s))} />
}

function SettingsModal() {
  const s = useNotifySettings()
  const hasOs = !!bridge()?.notify
  const close = () => setSettingsOpen(false)
  const usable = KINDS.filter((k) => k.key !== 'os' || hasOs)
  const tabFlags = (t: NoticeTab) => [...usable.map((k) => kindFlag(t, k.key)), ...EVENTS[t].map((e) => eventFlag(t, e.id))]
  const types = (t: NoticeTab) => {
    if (t === 'ai') return () => { close(); setState({ openAiNotify: true }); navigate('/ai') }
    if (t === 'jira') return () => { close(); setState({ openJiraNotify: true }); navigate('/jira') }
    return null
  }
  return (
    <Modal onClose={close} header="Cài đặt thông báo">
      <div className="flex flex-col gap-4 px-4 pb-4 pt-2">
        <div className="nc-matrix">
          <span className="h">Nguồn / sự kiện</span>{KINDS.map((k) => <span key={k.key} className="h">{k.label}</span>)}
          <label className="all flex items-center gap-2"><GroupBox s={s} label="Tất cả thông báo" flags={TABS.flatMap((t) => tabFlags(t.id))} />Tất cả</label>
          {KINDS.map((k) => (
            <span key={k.key} className="all flex justify-center">
              <GroupBox s={s} label={'Tất cả: ' + k.label} flags={k.key === 'os' && !hasOs ? [] : TABS.map((t) => kindFlag(t.id, k.key))} />
            </span>
          ))}
          {TABS.map((t) => {
            const open = types(t.id)
            return [
              <span key={t.id} className="flex items-center gap-2 pt-1 font-medium">
                <GroupBox s={s} label={'Tất cả thông báo ' + t.label} flags={tabFlags(t.id)} />{t.label}
                {open && <button className="btn sm ghost" title={'Tùy chỉnh chi tiết thông báo ' + t.label} onClick={open}>Chi tiết…</button>}
              </span>,
              ...KINDS.map((k) => (
                <input key={t.id + k.key} type="checkbox" aria-label={`${t.label}: ${k.label}`} disabled={k.key === 'os' && !hasOs} checked={s.tabs[t.id][k.key]} onChange={(e) => setNotifySettings(kindFlag(t.id, k.key).set(s, e.target.checked))} />
              )),
              <div key={t.id + '-ev'} className="nc-events">
                {EVENTS[t.id].map((e) => (
                  <label key={e.id}><input type="checkbox" checked={eventOn(s, t.id, e.id)} onChange={(ev) => setNotifySettings(setEvent(s, t.id, e.id, ev.target.checked))} />{e.label}</label>
                ))}
                {t.id === 'jobs' && (
                  <label title="Script lỗi luôn được báo">Chỉ báo xong khi chạy ≥
                    <input type="number" className="input w-16" min={0} max={3600} value={s.jobMinSeconds} disabled={!eventOn(s, 'jobs', 'ok')}
                      onChange={(e) => setNotifySettings({ ...s, jobMinSeconds: clampJobSeconds(Number(e.target.value) || 0) })} />giây
                  </label>
                )}
              </div>
            ]
          })}
        </div>
        <span className="-mt-2 text-[11.5px] text-fg-mute">Sự kiện bị bỏ tick thì không báo và không ghi vào hộp thông báo.{!hasOs && ' Thông báo hệ điều hành chỉ có trong app desktop.'}</span>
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
