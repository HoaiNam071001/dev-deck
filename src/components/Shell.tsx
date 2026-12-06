import { createContext, useContext, useEffect, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { api, useLoad } from '../api'
import { Link, navigate, useRoute, type Route } from '../lib/router'
import { useResizable } from '../lib/useResizable'
import { bridge, MOD, type UpdateStatus } from '../lib/platform'
import { getState, openPalette, setState, useStore } from '../lib/store'
import { markRemotesRead, openRemoteCr } from '../lib/remoteWatch'
import { CommandPalette } from './CommandPalette'
import { ReleaseNotesModal } from './ReleaseNotesModal'
import { Toasts } from './Toasts'
import { BellButton, NotifyCenter } from './NotifyCenter'
import { markTabRead, openTarget, centerOpen, setCenterOpen, unreadSummary, useNotices, useNotifySettings } from '../lib/notices'
import { Icon, Spinner } from './ui'

/** Đồng bộ số repo cần chú ý lên khay hệ thống và nhận lệnh từ khay. */
function useDesktopSync() {
  const attention = useStore((s) => s.attention)
  useEffect(() => { bridge()?.setAttention?.(attention) }, [attention])
  const waiting = useStore((s) => s.reviewQueue.waiting)
  useEffect(() => { bridge()?.setReviewWaiting?.(waiting) }, [waiting])
  useEffect(() => bridge()?.onCommand?.((cmd) => {
    if (cmd === 'rescan') { setState({ pending: 'rescan' }); navigate('/git') }
    else if (cmd.startsWith('open:/') || cmd.startsWith('open:remote:')) openTarget(cmd.slice(5))
    else if (cmd === 'open:ai') navigate('/ai')
    else if (cmd.startsWith('open:')) openRemoteCr(cmd.slice(5))
  }), [])
}

/** Nút kiểm tra / cài bản mới trên thanh trạng thái (chỉ có trong app desktop). */
function UpdateButton() {
  const b = bridge()
  const [s, setS] = useState<UpdateStatus>({ state: 'idle' })
  useEffect(() => {
    let alive = true
    b?.updateStatus?.().then((v) => { if (alive && v) setS(v) }).catch(() => {})
    const off = b?.onUpdateStatus?.(setS)
    return () => { alive = false; off?.() }
  }, [b])
  // Tự về nhãn mặc định sau khi báo "đã là bản mới nhất"
  useEffect(() => {
    if (s.state !== 'none') return
    const t = setTimeout(() => setS({ state: 'idle' }), 6000)
    return () => clearTimeout(t)
  }, [s.state])
  if (!b?.updateCheck || s.state === 'unsupported') return null // chạy từ mã nguồn: không có cập nhật

  const busy = s.state === 'checking' || s.state === 'downloading'
  const label = {
    idle: 'Kiểm tra cập nhật', checking: 'Đang kiểm tra…', none: 'Đã là bản mới nhất',
    downloading: `Đang tải ${s.version ?? ''} ${s.percent ?? 0}%`, ready: `Cài ${s.version ?? 'bản mới'} và khởi động lại`,
    manual: `Có bản ${s.version ?? 'mới'} · cách cập nhật`,
    error: 'Không kiểm tra được · thử lại'
  }[s.state]
  const title = s.state === 'error' ? s.message : undefined
  const onClick = async () => {
    if (busy) return
    if (s.state === 'ready' || s.state === 'manual') { await b.updateInstall?.(); return }
    setS({ state: 'checking' })
    try { setS(await b.updateCheck!()) } catch { setS({ state: 'error' }) }
  }
  return (
    <button className="sb-btn" style={s.state === 'ready' || s.state === 'manual' ? { color: 'var(--accent, #30cf43)', fontWeight: 600 } : undefined}
      disabled={busy} title={title} onClick={onClick}>{busy && <Spinner inline />}{busy ? ' ' : ''}{label}</button>
  )
}

const Slots = createContext<{ side: HTMLElement | null; status: HTMLElement | null }>({ side: null, status: null })

/** Nội dung thanh bên riêng của từng trang (dưới phần điều hướng). */
export function SideSlot({ children }: { children: ReactNode }) {
  const { side } = useContext(Slots)
  return side ? createPortal(children, side) : null
}
/** Nội dung thanh trạng thái riêng của từng trang. */
export function StatusSlot({ children }: { children: ReactNode }) {
  const { status } = useContext(Slots)
  return status ? createPortal(children, status) : null
}

const NAV: { to: Route; label: string; icon: string; n: string }[] = [
  { to: '/', label: 'Tổng quan', icon: 'home', n: '1' },
  { to: '/ai', label: 'AI', icon: 'ai', n: '2' },
  { to: '/git', label: 'Git', icon: 'git', n: '3' },
  { to: '/jobs', label: 'Job', icon: 'terminal', n: '4' },
  { to: '/remotes', label: 'Remotes', icon: 'merge', n: '5' },
  { to: '/jira', label: 'Jira', icon: 'ticket', n: '6' },
]

function TitleBar() {
  const route = useRoute()
  const label = (NAV.find((n) => n.to === route) ?? NAV[0]).label
  const b = bridge()
  return (
    <header className={'titlebar' + (b?.platform === 'darwin' ? ' mac' : '')}>
      <div className="tb-brand">DevDeck · <b>{label}</b></div>
      <div className="tb-center">
        <button className="tb-search" onClick={() => openPalette()}>
          <Icon name="search" size={13} />Tìm lệnh, repo, ticket, trang…<span className="tb-key">{MOD}K</span>
        </button>
      </div>
      <div className="tb-state"><BellButton /></div>
      {b?.close && b.platform !== 'darwin' && (   // macOS đã có 3 nút tròn hệ thống ở góc trái
        <div className="wc-group">
          <button className="wc" aria-label="Thu nhỏ" onClick={() => b.minimize?.()}><svg width="10" height="10" viewBox="0 0 10 10" aria-hidden="true"><path d="M0 5h10" stroke="currentColor" /></svg></button>
          <button className="wc" aria-label="Phóng to" onClick={() => b.maximize?.()}><svg width="10" height="10" viewBox="0 0 10 10" fill="none" aria-hidden="true"><rect x=".5" y=".5" width="9" height="9" stroke="currentColor" /></svg></button>
          <button className="wc wc-x" aria-label="Đóng" onClick={() => b.close?.()}><svg width="10" height="10" viewBox="0 0 10 10" aria-hidden="true"><path d="M0 0l10 10M10 0 0 10" stroke="currentColor" /></svg></button>
        </div>
      )}
    </header>
  )
}

const SIDE_MIN = 160, SIDE_MAX = 420, SIDE_DEFAULT = 216

function Sidebar({ slotRef }: { slotRef: (el: HTMLElement | null) => void }) {
  const route = useRoute()
  const attention = useStore((s) => s.attention)
  const remoteUnread = useStore((s) => s.remoteUnread)
  const jiraUnread = useStore((s) => s.jiraUnread)
  const waiting = useStore((s) => s.reviewQueue.waiting)
  const jobs = useLoad(api.jobs, [], 60000, 'jobs')
  const jobCount = jobs.data?.jobs.length ?? 0
  const aiRun = useLoad(api.aiRunning, [], 15000, 'aiRunningRail')
  const aiCount = aiRun.data?.running.filter((x) => x.state === 'busy').length ?? 0
  useEffect(() => { if (route === '/remotes') markRemotesRead() }, [route])
  const unread = unreadSummary(useNotices()).byTab
  const prefs = useNotifySettings().tabs
  useEffect(() => { if (route === '/ai') markTabRead('ai'); else if (route === '/jobs') markTabRead('jobs') }, [route, unread.ai.count, unread.jobs.count])
  const cur = NAV.find((n) => n.to === route) ?? NAV[0]
  // Độ rộng panel trái nhớ riêng từng trang; khóa chung cũ dùng làm mặc định để không mất cài đặt trước đây
  const { width: w, dragging, handleProps } = useResizable(`devdeck.sidebar.w.${cur.to}`, { min: SIDE_MIN, max: SIDE_MAX, def: SIDE_DEFAULT, edge: 'right', fallbackKeys: ['devdeck.sidebar.w'] })
  return (
    <div className="side">
      {/* Dải icon: chuyển giữa các tab, giống thanh hoạt động của VS Code */}
      <nav aria-label="Trang" className="rail">
        {NAV.map((n) => (
          <Link key={n.to} to={n.to} className={'rail-btn' + (route === n.to ? ' on' : '')} aria-current={route === n.to ? 'page' : undefined}
            aria-label={n.label} title={`${n.label} (${MOD}${n.n})`}>
            <Icon name={n.icon} size={19} />
            {n.to === '/git' && prefs.git.badge && attention > 0 && <span className="rail-badge" title="Repo có thay đổi hoặc lệch remote">{attention}</span>}
            {n.to === '/remotes' && prefs.remotes.badge && route !== '/remotes' && remoteUnread > 0 && <span className="rail-badge" title="Thread review mới chưa xem">{remoteUnread > 99 ? '99+' : remoteUnread}</span>}
            {n.to === '/ai' && prefs.ai.badge && (unread.ai.count > 0 ? <span className={'rail-badge' + (unread.ai.hasErr ? ' red' : '')} title="Lượt AI vừa xong chưa xem">{unread.ai.count > 99 ? '99+' : unread.ai.count}</span> : aiCount > 0 && <span className="rail-badge dot" title="AI đang chạy" />)}
            {n.to === '/jobs' && prefs.jobs.badge && (unread.jobs.count > 0 ? <span className={'rail-badge' + (unread.jobs.hasErr ? ' red' : '')} title="Script vừa xong chưa xem">{unread.jobs.count > 99 ? '99+' : unread.jobs.count}</span> : jobCount > 0 && <span className="rail-badge dot" title="Job đang chạy" />)}
            {n.to === '/jira' && prefs.jira.badge && route !== '/jira' && jiraUnread > 0 && <span className="rail-badge" title="Ticket Jira có thay đổi chưa xem">{jiraUnread > 99 ? '99+' : jiraUnread}</span>}
            {n.to === '/remotes' && prefs.remotes.badge && route !== '/remotes' && remoteUnread === 0 && waiting > 0 && <span className="rail-badge" title="MR / PR đang chờ bạn review">{waiting > 99 ? '99+' : waiting}</span>}
          </Link>
        ))}
      </nav>
      {/* Panel trái: danh sách riêng của tab đang mở (thư mục, repo ghim…) */}
      <aside className="sidebar" aria-label={'Danh sách của ' + cur.label} style={{ width: w }}>
        <div className="side-slot" ref={slotRef} />
      </aside>
      <div className={'side-resize' + (dragging ? ' dragging' : '')} aria-label={'Đổi độ rộng panel trái (nhớ riêng trang ' + cur.label + ')'} {...handleProps} />
    </div>
  )
}

export function Shell({ children }: { children: ReactNode }) {
  const route = useRoute()
  useDesktopSync()
  // Số phiên bản thật của app đã đóng gói; ngoài app desktop thì dùng số lúc build
  const [version, setVersion] = useState(__APP_VERSION__)
  useEffect(() => { bridge()?.version?.().then((v) => { if (v) setVersion(v) }).catch(() => {}) }, [])
  const [notesSignal, setNotesSignal] = useState(0)
  const [side, setSide] = useState<HTMLElement | null>(null)
  const [status, setStatus] = useState<HTMLElement | null>(null)

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.altKey) return
      const k = e.key.toLowerCase()
      if (e.shiftKey) { if (k === 'n') { e.preventDefault(); setCenterOpen(!centerOpen()) } return }
      const go = (to: Route) => { e.preventDefault(); navigate(to) }
      if (k === '1') go('/')
      else if (k === '2') go('/ai')
      else if (k === '3') go('/git')
      else if (k === '4') go('/jobs')
      else if (k === '5') go('/remotes')
      else if (k === '6') go('/jira')
      else if (k === 'k') { e.preventDefault(); setState({ palette: !getState().palette }) }
      else if (k === 'r') { e.preventDefault(); setState({ pending: 'rescan' }); navigate('/git') }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  useEffect(() => {
    document.title = { '/': 'Tổng quan', '/ai': 'AI', '/git': 'Git', '/jobs': 'Job', '/remotes': 'Remotes', '/jira': 'Jira' }[route] + ' · DevDeck'
  }, [route])

  return (
    <Slots.Provider value={{ side, status }}>
      <div className="app">
        <TitleBar />
        <div className="body">
          <Sidebar slotRef={setSide} />
          <main className="main">{children}</main>
        </div>
        <footer className="statusbar">
          <div className="sb-slot" ref={setStatus} />
          <UpdateButton />
          <button className="ghost mono sb-ver cursor-pointer px-1 hover:text-fg" title="Xem có gì mới trong bản này" onClick={() => setNotesSignal((n) => n + 1)}>v{version}</button>
        </footer>
        <CommandPalette />
        <ReleaseNotesModal version={version} openSignal={notesSignal} />
        <Toasts />
        <NotifyCenter />
      </div>
    </Slots.Provider>
  )
}
