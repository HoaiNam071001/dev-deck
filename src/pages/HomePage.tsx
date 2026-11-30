import { useState } from 'react'
import { api, useLoad } from '../api'
import { AiRunning } from '../components/AiRunning'
import { FolderPicker } from '../components/FolderPicker'
import { SideSlot, StatusSlot } from '../components/Shell'
import { Chip, ErrorBanner, Icon, Kbd, NavLabel, Spinner, type Tone } from '../components/ui'
import { buildInbox, type InboxSource } from '../lib/inbox'
import { usePersisted } from '../lib/persist'
import { effective } from '../lib/limits'
import { fmt, relTime, short } from '../lib/format'
import { bridge, MOD, notifyEnabled } from '../lib/platform'
import { baseName, toneColor, toneOf } from '../lib/repo'
import { Link, navigate } from '../lib/router'
import { openRemoteCr } from '../lib/remoteWatch'
import { openPalette, setState, toast, useStore } from '../lib/store'
import type { ActivityItem, ChangeRequest, UsageRow } from '../types'

const VERBS: Record<string, [string, Tone]> = {
  push: ['Push', 'ok'], pushBranch: ['Push', 'ok'], pull: ['Pull', 'behind'], pullBranch: ['Pull', 'behind'], fetch: ['Fetch', 'muted'],
  commit: ['Commit', 'ahead'], createBranch: ['Nhánh', 'purple'], checkout: ['Nhánh', 'purple'], stage: ['Stage', 'muted'], unstage: ['Stage', 'muted'], scan: ['Quét', 'muted'],
}
const hhmm = (iso: string) => {
  const d = new Date(iso)
  return Date.now() - d.getTime() < 864e5 ? d.toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' }) : relTime(iso)
}
const greeting = () => { const h = new Date().getHours(); return h < 11 ? 'Chào buổi sáng' : h < 14 ? 'Chào buổi trưa' : h < 18 ? 'Chào buổi chiều' : 'Chào buổi tối' }

const Panel = ({ title, icon, src, note, action, children }: { title: string; icon?: string; src?: InboxSource; note?: React.ReactNode; action?: React.ReactNode; children: React.ReactNode }) => (
  <section className="panel min-w-0">
    <div className="pnl-h">
      {icon && <span className={'src-ic src-' + src}><Icon name={icon} size={13} /></span>}
      <h2>{title}</h2>{note}
      <div className="r">{action}</div>
    </div>
    {children}
  </section>
)

const SRC: Record<InboxSource, { icon: string; label: string }> = {
  git: { icon: 'git', label: 'Git' }, ai: { icon: 'ai', label: 'AI' }, jobs: { icon: 'terminal', label: 'Job' }, remotes: { icon: 'merge', label: 'Remotes' }, jira: { icon: 'ticket', label: 'Jira' },
}
const clock = (d: Date) => d.toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' })
const limitColor = (p: number) => (p >= 85 ? 'var(--danger)' : p >= 60 ? 'var(--behind)' : 'var(--accent)')
const resetText = (iso: string | null) => {
  if (!iso) return ''
  const at = new Date(iso), ms = at.getTime() - Date.now()
  const when = ms < 864e5 ? clock(at) : at.toLocaleDateString('vi-VN', { weekday: 'short' })
  return `reset ${when}` + (ms > 0 && ms < 864e5 ? ` · còn ${Math.floor(ms / 36e5)} giờ ${Math.round((ms % 36e5) / 6e4)} phút` : '')
}

/** Token hôm nay theo giờ + so với hôm qua cùng giờ; tách ra để Tổng quan đọc nhanh. */
function todayStats(rows: UsageRow[]) {
  const now = new Date(), midnight = new Date(now).setHours(0, 0, 0, 0), yStart = midnight - 864e5, yNow = now.getTime() - 864e5
  const hours = Array<number>(24).fill(0)
  let total = 0, cacheRead = 0, fresh = 0, msgs = 0, yesterday = 0
  const byProject = new Map<string, number>()
  for (const r of rows) {
    const t = new Date(r.t).getTime()
    if (t >= midnight) {
      const e = effective(r)
      total += e; msgs++; cacheRead += r.cacheRead; fresh += e
      hours[new Date(t).getHours()] += e
      byProject.set(r.project, (byProject.get(r.project) ?? 0) + e)
    } else if (t >= yStart && t <= yNow) yesterday += effective(r)
  }
  const top = [...byProject].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null
  const spark = hours.slice(0, now.getHours() + 1)
  return { total, msgs, top, spark: spark.slice(-15), cachePct: cacheRead + fresh > 0 ? Math.round((cacheRead / (cacheRead + fresh)) * 100) : 0, delta: yesterday > 0 ? Math.round(((total - yesterday) / yesterday) * 100) : null }
}

const ciChip = (c: ChangeRequest): [Tone, string] => c.ci === 'failed' ? ['danger', 'CI lỗi'] : c.ci === 'success' ? ['ok', 'CI qua'] : c.ci === 'running' || c.ci === 'pending' ? ['muted', 'CI đang chạy'] : ['muted', 'Không CI']

export function HomePage() {
  const ov = useLoad(api.overview, [], 30000, 'overview')
  const pinned = useStore((s) => s.pinned)
  const rq = useStore((s) => s.reviewQueue)
  const crs = useStore((s) => s.crs)
  const usage = useLoad(api.usage, [], 0, 'usage')
  const jobs = useLoad(api.jobs, [], 0, 'jobs')
  const acc = useLoad(() => api.claudeAccount(''), [], 0, 'claudeAccount:')
  const jiraAcc = useLoad(api.jiraAccounts, [], 0, 'jiraAccounts')
  const remoteAcc = useLoad(api.remoteAccounts, [], 0, 'remoteAccounts')
  const hasJira = (jiraAcc.data?.length ?? 0) > 0
  const tickets = useLoad(async () => (hasJira ? api.jiraNew() : null), [hasJira], 0, 'homeJira')
  const repos = useStore((s) => s.repos)
  const remoteUnread = useStore((s) => s.remoteUnread)
  const jiraUnread = useStore((s) => s.jiraUnread)
  const [done, setDone] = usePersisted<string[]>('home.inboxDone', [], Array.isArray)
  const [tf, setTf] = useState<InboxSource | ''>('')

  const mine = crs.filter((c) => c.mine && c.state === 'opened')
  const failedCis = mine.filter((c) => c.ci === 'failed')
  const openThreads = mine.reduce((n, c) => n + (c.threads ? c.threads.total - c.threads.resolved : 0), 0)
  const jobList = jobs.data?.jobs ?? []
  const testFails = jobList.filter((j) => j.kind === 'test' && j.progress && j.progress.fail > 0)
  const limits = [
    ...(acc.data?.five ? [{ id: 'claude5', label: 'Claude · 5 giờ', pct: acc.data.five.pct, resetAt: acc.data.five.resetsAt }] : []),
    ...(acc.data?.week ? [{ id: 'claudeW', label: 'Claude · tuần', pct: acc.data.week.pct, resetAt: acc.data.week.resetsAt }] : []),
  ]
  const inboxAll = buildInbox({
    repos, reviewQueue: rq, remoteUnread, jiraUnread,
    failedCis: failedCis.map((c) => ({ key: c.key, number: c.number, title: c.title, project: c.project })),
    limits: limits.map((l) => ({ id: l.id, label: l.label, pct: l.pct, resetText: resetText(l.resetAt) })),
    testFails: testFails.map((j) => ({ pid: j.pid, repo: baseName(j.repo || j.cwd), fail: j.progress!.fail, done: j.progress!.done, total: j.progress!.total })),
  }).filter((i) => !done.includes(i.id))
  const inbox = tf ? inboxAll.filter((i) => i.source === tf) : inboxAll
  const sources = (Object.keys(SRC) as InboxSource[]).filter((k) => inboxAll.some((i) => i.source === k))

  const ai = usage.data ? todayStats(usage.data) : null
  const dirty = repos.filter((r) => r.staged + r.modified + r.untracked + r.conflicts > 0).length
  const [picking, setPicking] = useState(false)
  const b = bridge()
  const cfg = ov.data?.config
  const scan = ov.data?.scan
  const [off, setOff] = useState<string[]>([])
  const reloadAll = () => { ov.reload(); usage.reload(); jobs.reload(); acc.reload(); tickets.reload() }

  // Thư mục đang quét + thư mục gần đây chưa chọn; bỏ tick = không quét thư mục đó
  const known = cfg ? [...new Set([...cfg.roots, ...cfg.recent])] : []
  const active = (cfg?.roots ?? []).filter((r) => !off.includes(r))
  const saveRoots = async (next: string[]) => {
    if (!next.length) { toast({ kind: 'err', title: 'Cần ít nhất một thư mục quét' }); return }
    try { await api.saveConfig({ roots: next, depth: cfg?.depth ?? 4 }); setOff([]); ov.reload() } catch (e) { toast({ kind: 'err', title: 'Không lưu được', detail: (e as Error).message }) }
  }
  const toggleRoot = (r: string) => void saveRoots(active.includes(r) ? active.filter((x) => x !== r) : [...active, r])

  const activity: (ActivityItem | { at: string; scan: true })[] = [
    ...(ov.data?.activity ?? []), ...(scan ? [{ at: scan.at, scan: true as const }] : []),
  ].sort((a, b2) => b2.at.localeCompare(a.at)).slice(0, 6)

  const addFolder = async () => {
    const dirs = (await b?.pickFolder?.()) ?? null
    if (dirs === null) setPicking(true)
    else if (dirs.length) void saveRoots([...new Set([...active, ...dirs])])
  }
  const [notify, setNotify] = useState(notifyEnabled)
  const openRepo = (p: string) => { setState({ selected: p }); navigate('/git') }
  const keys: [string, string][] = [['Bảng lệnh', MOD + 'K'], ['Mở Git và quét', MOD + '3'], ['Mở AI', MOD + '2'], ['Quét lại repo', MOD + 'R'], ['Commit', MOD + 'Enter']]

  const pinnedTickets = (tickets.data?.items ?? []).filter((x) => x.pinned)
  // Project có việc (CI lỗi của tôi, MR chờ tôi review) lên trước, rồi theo số MR / PR đang mở
  const projects = [...crs.filter((c) => c.state === 'opened').reduce((m, c) => {
    const e = m.get(c.project) ?? { n: 0, bad: false, review: 0 }
    m.set(c.project, { n: e.n + 1, bad: e.bad || (c.mine && c.ci === 'failed'), review: e.review + (c.reviewMe ? 1 : 0) })
    return m
  }, new Map<string, { n: number; bad: boolean; review: number }>())]
    .sort((a, b2) => Number(b2[1].bad) - Number(a[1].bad) || b2[1].review - a[1].review || b2[1].n - a[1].n || a[0].localeCompare(b2[0]))
  const firstChanged = (tickets.data?.items ?? []).find((x) => x.events.length > 0)
  const testJob = jobList.find((j) => j.kind === 'test' && j.progress)
  const devJob = jobList.find((j) => j.kind === 'dev' && j.ports[0])
  const ram = jobList.reduce((n, j) => n + j.mem, 0)
  const mb = (n: number) => Math.round(n / 1048576) + ' MB'
  const c5 = acc.data?.five

  const stats: { to: '/git' | '/ai' | '/jobs' | '/remotes' | '/jira'; src: InboxSource; label: string; k: string; big: React.ReactNode; unit: string; sub: React.ReactNode; hot?: boolean }[] = [
    { to: '/git', src: 'git', label: 'Git', k: '3', big: repos.length ? dirty : '—', unit: repos.length ? 'chưa commit' : 'chưa quét',
      sub: repos.length ? <><span className="text-ahead">↑{repos.filter((r) => r.ahead > 0).length} cần push</span> · <span className="text-behind">↓{repos.filter((r) => r.behind > 0).length} cần pull</span> · {repos.length} repo</> : scan ? `${scan.repos} repo lần quét trước · mở Git để quét` : 'Mở Git để quét' },
    { to: '/ai', src: 'ai', label: 'AI hôm nay', k: '2', big: ai ? short(ai.total) : usage.error ? '!' : '…', unit: 'token',
      sub: c5 ? <>Claude 5 giờ <b style={{ color: limitColor(c5.pct) }}>{Math.round(c5.pct)}%</b> · {resetText(c5.resetsAt).split(' · ')[0]}</> : 'Mở AI để xem hạn mức' },
    { to: '/jobs', src: 'jobs', label: 'Job', k: '4', big: jobs.data ? jobList.length : jobs.error ? '!' : '…', unit: 'đang chạy',
      sub: jobs.data && !jobs.data.supported ? 'chưa hỗ trợ hệ điều hành này' : [testJob?.progress ? `test ${testJob.progress.done}/${testJob.progress.total} file` : '', devJob ? `dev :${devJob.ports[0].port}` : '', jobList.length ? mb(ram) : 'không có job'].filter(Boolean).join(' · ') },
    { to: '/remotes', src: 'remotes', label: 'Remotes', k: '5', big: rq.waiting, unit: 'chờ review', hot: rq.waiting > 0 || remoteUnread > 0,
      sub: crs.length ? <><span className={failedCis.length ? 'text-danger' : ''}>{failedCis.length} CI lỗi</span> · {openThreads} thread chưa resolve</> : remoteAcc.data && !remoteAcc.data.length ? 'Chưa có account' : rq.late ? `${rq.late} trễ hơn 24 giờ` : 'MR / PR chờ bạn review' },
    { to: '/jira', src: 'jira', label: 'Jira', k: '6', big: jiraUnread, unit: 'ticket đổi', hot: jiraUnread > 0,
      sub: firstChanged ? `${firstChanged.issue.key} · ${firstChanged.events.length} thay đổi` : hasJira ? 'Chưa có thay đổi mới' : 'Chưa có account' },
  ]

  return (
    <>
      <SideSlot>
        <div className="side-group">
          <NavLabel>Repo đã ghim</NavLabel>
          {pinned.map((p) => {
            const r = repos.find((x) => x.path === p)
            const n = r ? r.staged + r.modified + r.untracked + r.conflicts : 0
            return (
              <button key={p} className="nav-item" title={p} onClick={() => openRepo(p)}>
                <span className="sdot" style={{ background: r ? toneColor(toneOf(r)) : 'var(--border-pop)' }} /><span className="flex-1 truncate text-left">{baseName(p)}</span>
                {n > 0 && <span className="font-mono text-sm text-fg-mute">{n}</span>}
              </button>
            )
          })}
          {!pinned.length && <span className="px-2 text-sm text-fg-mute">Chưa ghim repo nào</span>}
        </div>
        <div className="side-group">
          <NavLabel>Ticket đã ghim</NavLabel>
          {pinnedTickets.slice(0, 8).map(({ issue: i, events }) => (
            <button key={i.key} className="nav-item" title={i.summary} onClick={() => navigate('/jira')}>
              <span className="sdot" style={{ background: events.length ? 'var(--behind)' : 'var(--border-pop)' }} /><span className="truncate font-mono text-sm">{i.key}</span>
            </button>
          ))}
          {!pinnedTickets.length && <span className="px-2 text-sm text-fg-mute">{hasJira ? 'Chưa ghim ticket nào' : 'Chưa có account Jira'}</span>}
        </div>
        <div className="side-group">
          <NavLabel>Project Remotes</NavLabel>
          {projects.slice(0, 8).map(([p, v]) => (
            <button key={p} className="nav-item" title={p} onClick={() => navigate('/remotes')}>
              <span className="sdot" style={{ background: v.bad ? 'var(--danger)' : v.review ? 'var(--behind)' : 'var(--border-pop)' }} /><span className="flex-1 truncate text-left">{p.split('/').pop()}</span>
              {v.review > 0 && <span className="font-mono text-sm text-behind" title={v.review + ' MR / PR chờ bạn review'}>R{v.review}</span>}
              <span className="font-mono text-sm text-fg-mute" title="MR / PR đang mở">{v.n}</span>
            </button>
          ))}
          {!projects.length && <span className="px-2 text-sm text-fg-mute">{remoteAcc.data && !remoteAcc.data.length ? 'Chưa có account' : 'Chưa có MR / PR mở'}</span>}
        </div>
      </SideSlot>
      <StatusSlot>
        <span className="sb-item"><span className="dot" />Rảnh · không có tác vụ nền</span>
        <span>{cfg ? cfg.roots.length : '—'} thư mục làm việc{scan ? ` · ${scan.repos} repo lần quét trước` : ''}</span>
        <span className="sb-end">{rq.waiting} MR chờ review · {jiraUnread} ticket đổi · {jobList.length} job</span>
      </StatusSlot>

      {picking && cfg && <FolderPicker start={cfg.roots[0] ?? ''} selected={active} recent={cfg.recent} onClose={() => setPicking(false)}
        onToggle={(p) => void saveRoots(active.includes(p) ? active.filter((x) => x !== p) : [...active, p])} />}

      <div className="page">
        <header className="page-h">
          <div className="flex flex-col gap-0.5">
            <h1 style={{ fontSize: 21 }}>{greeting()}</h1>
            <span className="text-[12px] text-fg-mute">{new Date().toLocaleDateString('vi-VN', { weekday: 'long', day: '2-digit', month: '2-digit', year: 'numeric' })} · {inboxAll.length ? `${inboxAll.length} việc cần xử lý` : 'không có việc cần xử lý'}</span>
          </div>
          <div className="flex items-center gap-2">
            <span className="text-[11px] text-fg-mute">Cập nhật {clock(new Date(Math.max(ov.at ?? 0, usage.at ?? 0, jobs.at ?? 0) || Date.now()))}</span>
            <button className="icon-btn" title="Tải lại số liệu (không quét repo)" aria-label="Tải lại số liệu" onClick={reloadAll}><Icon name="refresh" size={14} spin={ov.loading} /></button>
            <button className="btn" onClick={() => openPalette()}>Bảng lệnh <span className="font-mono text-xs text-fg-mute">{MOD}K</span></button>
          </div>
        </header>

        {ov.error && <ErrorBanner onRetry={ov.reload}>Không đọc được dữ liệu: {ov.error}</ErrorBanner>}

        <section className="stats" aria-label="Chỉ số các trang">
          {stats.map((s) => (
            <Link key={s.to} to={s.to} className={'st' + (s.hot ? ' hot' : '')}>
              <span className="st-top"><span className={'src-ic src-' + s.src}><Icon name={SRC[s.src].icon} size={14} /></span>{s.label}<Kbd>{MOD}{s.k}</Kbd></span>
              <span className="st-big">{s.big}<small>{s.unit}</small></span>
              <span className="st-sub">{s.sub}</span>
            </Link>
          ))}
        </section>

        <AiRunning compact onMore={() => navigate('/ai')} />

        <div className="grid grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)] items-start gap-3.5">
          <div className="flex min-w-0 flex-col gap-3.5">
            <Panel title="Cần xử lý" note={<><Chip tone="behind">{inboxAll.length}</Chip><span className="text-[12px] text-fg-mute">gom từ mọi trang</span></>}
              action={done.length ? <button className="link-btn" onClick={() => setDone([])}>Hiện lại {done.length} mục đã ẩn</button> : inboxAll.length ? <button className="btn sm" onClick={() => setDone([...done, ...inboxAll.map((i) => i.id)].slice(-200))}>Xong hết</button> : undefined}>
              {sources.length > 1 && (
                <div className="flex flex-wrap gap-1 border-b border-line px-3.5 py-2">
                  <button className={'fchip' + (tf === '' ? ' on' : '')} onClick={() => setTf('')}>Tất cả <span className="text-fg-mute">{inboxAll.length}</span></button>
                  {sources.map((k) => <button key={k} className={'fchip' + (tf === k ? ' on' : '')} onClick={() => setTf(k)}>{SRC[k].label} <span className="text-fg-mute">{inboxAll.filter((i) => i.source === k).length}</span></button>)}
                </div>
              )}
              {inbox.slice(0, 10).map((i) => (
                <div key={i.id} className="todo-row">
                  <span className={'src-ic src-' + i.source} title={SRC[i.source].label}><Icon name={SRC[i.source].icon} size={14} /></span>
                  <span className="min-w-0"><div className="todo-t">{i.title}</div><div className="todo-s">{i.sub}</div></span>
                  <span className="flex items-center gap-1">
                    <button className="btn sm" onClick={() => (i.repo ? openRepo(i.repo) : navigate(i.to))}>{i.action ?? 'Mở'}</button>
                    <button className="icon-btn" style={{ width: 24, height: 24 }} aria-label="Đánh dấu xong" title="Đánh dấu xong (ẩn trên máy này đến khi mục thay đổi)" onClick={() => setDone([...done, i.id].slice(-200))}><Icon name="check" size={13} /></button>
                  </span>
                </div>
              ))}
              {!inbox.length && <p className="empty border-t border-line">{inboxAll.length ? 'Không có việc nào ở nguồn này.' : repos.length || crs.length || jobs.data ? '✓ Không còn việc nào.' : 'Chưa có số liệu để gom. Mở Git để quét repo.'}</p>}
            </Panel>

            <Panel title="Repo đã ghim" icon="git" src="git" note={repos.length ? undefined : <span className="text-[12px] text-fg-mute">chưa quét</span>} action={<Link to="/git" className="text-[12px] !text-fg-mute">Mở Git →</Link>}>
              {pinned.slice(0, 6).map((p) => {
                const r = repos.find((x) => x.path === p)
                const n = r ? r.staged + r.modified + r.untracked + r.conflicts : 0
                return (
                  <div key={p} className="hrow">
                    <span className="sdot" style={{ background: r ? toneColor(toneOf(r)) : 'var(--border-pop)' }} />
                    <span className="min-w-0 flex-1">
                      <button className="hrow-nm" onClick={() => openRepo(p)}>{baseName(p)}</button>
                      <div className="hrow-sub">{r ? <>{r.branch && <span className="chip chip-muted">{r.branch}</span>}{r.lastCommit && <span>· {relTime(r.lastCommit.date)}</span>}</> : <span className="truncate font-mono" title={p}>{p}</span>}</div>
                    </span>
                    {r && <span className="font-mono text-[12px]">
                      {n > 0 && <span className="text-behind">●{n} </span>}{r.ahead > 0 && <span className="text-ahead">↑{r.ahead} </span>}{r.behind > 0 && <span className="text-behind">↓{r.behind}</span>}
                      {n + r.ahead + r.behind === 0 && <span className="text-accent">✓ sạch</span>}
                    </span>}
                    <span className="flex">
                      {b?.openVSCode && <button className="icon-btn" style={{ width: 26, height: 26 }} title="VS Code" aria-label="Mở VS Code" onClick={() => b.openVSCode!(p)}><Icon name="code" size={13} /></button>}
                      {b?.openTerminal && <button className="icon-btn" style={{ width: 26, height: 26 }} title="Terminal" aria-label="Mở Terminal" onClick={() => b.openTerminal!(p)}><Icon name="terminal" size={13} /></button>}
                      {!b && <button className="btn sm" onClick={() => openRepo(p)}>Mở</button>}
                    </span>
                  </div>
                )
              })}
              {!pinned.length && <p className="empty border-t border-line">Ghim repo ở trang Git để mở nhanh từ đây.</p>}
            </Panel>

            <Panel title="MR / PR của tôi" icon="merge" src="remotes" note={mine.length ? <span className="text-[12px] text-fg-mute">{mine.length} đang mở</span> : undefined} action={<Link to="/remotes" className="text-[12px] !text-fg-mute">Mở Remotes →</Link>}>
              {mine.slice(0, 5).map((c) => {
                const [tone, label] = ciChip(c)
                const open = c.threads ? c.threads.total - c.threads.resolved : 0
                return (
                  <div key={c.key} className="hrow">
                    <span className="min-w-0 flex-1">
                      <div className="truncate"><span className="font-mono text-[12px] text-fg-mute">{c.provider === 'github' ? '#' : '!'}{c.number}</span> <button className="hrow-nm" onClick={() => openRemoteCr(c.key)}>{c.title}</button></div>
                      <div className="hrow-sub">{c.project}{c.draft && ' · Draft'}</div>
                    </span>
                    <span className="flex gap-1"><Chip tone={tone}>{label}</Chip>{c.approvals && <Chip tone={c.approvals.approved ? 'ok' : 'muted'}>{c.approvals.have}{c.approvals.need ? '/' + c.approvals.need : ''} approve</Chip>}{open > 0 && <Chip tone="behind">{open} thread</Chip>}</span>
                  </div>
                )
              })}
              {!mine.length && <p className="empty border-t border-line">{remoteAcc.data && !remoteAcc.data.length ? <>Chưa có account GitLab / GitHub. <Link to="/remotes">Thêm account</Link> để theo dõi MR / PR.</> : 'Bạn chưa có MR / PR nào đang mở (hoặc chưa tải xong).'}</p>}
            </Panel>
          </div>

          <div className="flex min-w-0 flex-col gap-3.5">
            <Panel title="AI hôm nay" icon="ai" src="ai" action={<Link to="/ai" className="text-[12px] !text-fg-mute">Mở AI →</Link>}>
              {ai ? (
                <div className="grid grid-cols-[minmax(0,1fr)_170px] gap-3.5 p-3.5">
                  <div>
                    <div className="text-[11px] text-fg-mute">Tổng token</div>
                    <div className="flex items-baseline gap-2 font-mono text-[24px] font-semibold tracking-tight">{short(ai.total)}{ai.delta !== null && <span className={'font-sans text-[12px] font-medium ' + (ai.delta > 0 ? 'text-behind' : 'text-accent')}>{ai.delta > 0 ? '▲' : '▼'} {Math.abs(ai.delta)}%</span>}</div>
                    <div className="text-[11px] text-fg-mute">cache đọc {ai.cachePct}% · {fmt(ai.msgs)} tin{ai.top && <> · nhiều nhất <b className="font-medium text-fg-soft">{ai.top}</b></>}</div>
                    <div className="spark" title="Token theo giờ hôm nay">{ai.spark.map((v, i) => <i key={i} className={i === ai.spark.length - 1 ? 'now' : ''} style={{ height: Math.max(4, (v / Math.max(...ai.spark, 1)) * 100) + '%' }} />)}</div>
                  </div>
                  <div>
                    {limits.map((l) => (
                      <div key={l.id} className="lim">
                        <div className="lim-t"><span>{l.label}</span><span className="font-mono" style={{ color: limitColor(l.pct) }}>{Math.round(l.pct)}%</span></div>
                        <div className="lim-bar"><i style={{ width: Math.min(100, l.pct) + '%', background: limitColor(l.pct) }} /></div>
                        <span className="text-fg-mute">{resetText(l.resetAt)}</span>
                      </div>
                    ))}
                    {!limits.length && <span className="text-[11px] text-fg-mute">{acc.loading ? 'Đang đọc hạn mức…' : 'Chưa đọc được hạn mức tài khoản.'}</span>}
                  </div>
                </div>
              ) : <div className="spinner-wrap compact"><span className="spinner" aria-hidden="true" /></div>}
            </Panel>

            <Panel title="Job đang chạy" icon="terminal" src="jobs" note={jobList.length ? <span className="text-[12px] text-fg-mute">{mb(ram)} RAM</span> : undefined} action={<Link to="/jobs" className="text-[12px] !text-fg-mute">Mở Job →</Link>}>
              {jobList.slice(0, 5).map((j) => {
                const pr = j.progress
                return (
                  <div key={j.pid} className="hrow">
                    <span className="sdot" style={{ background: 'var(--accent)', boxShadow: '0 0 0 3px rgba(48,207,67,.16)' }} />
                    <span className="min-w-0 flex-1">
                      <button className="hrow-nm" onClick={() => navigate('/jobs')}>{baseName(j.repo || j.cwd) || j.name}</button>
                      <div className="hrow-sub font-mono"><span className="truncate">{j.cmd}</span></div>
                    </span>
                    {pr && pr.total > 0 ? <span className="w-[120px] text-[11px]"><span className="flex justify-between"><span><b>{pr.done}/{pr.total}</b> file</span>{pr.fail > 0 && <span className="text-danger">{pr.fail} lỗi</span>}</span>
                      <span className="lim-bar mt-1 flex"><i style={{ width: (pr.pass / pr.total) * 100 + '%', background: 'var(--accent)' }} /><i style={{ width: (pr.fail / pr.total) * 100 + '%', background: 'var(--danger)' }} /><i style={{ width: (pr.running / pr.total) * 100 + '%', background: 'var(--behind)' }} /></span></span>
                      : j.ports[0] ? <a className="font-mono text-[12px]" href={'http://localhost:' + j.ports[0].port} target="_blank" rel="noreferrer">localhost:{j.ports[0].port} ↗</a> : <span className="font-mono text-[11px] text-fg-mute">PID {j.pid}</span>}
                    <span className="text-right font-mono text-[12px] leading-tight">{mb(j.mem)}</span>
                  </div>
                )
              })}
              {!jobList.length && <p className="empty border-t border-line">{jobs.data && !jobs.data.supported ? 'Hệ điều hành này chưa hỗ trợ xem job.' : 'Không có job nào đang chạy.'}</p>}
            </Panel>

            <Panel title="Ticket của tôi" icon="ticket" src="jira" note={jiraUnread > 0 ? <Chip tone="behind">{jiraUnread} có thay đổi</Chip> : undefined} action={<Link to="/jira" className="text-[12px] !text-fg-mute">Mở Jira →</Link>}>
              {(tickets.data?.items ?? []).slice(0, 5).map(({ issue: i, events }) => (
                <div key={i.key} className="hrow text-[12px]">
                  <span className="w-[72px] flex-none font-mono text-fg-soft"><span className="sdot mr-1.5" style={{ background: events.length ? 'var(--behind)' : 'var(--border-pop)' }} />{i.key}</span>
                  <span className="min-w-0 flex-1 truncate" style={{ fontWeight: events.length ? 600 : 400 }} title={i.summary}>{i.summary}</span>
                  {events.length > 0 ? <Chip tone="behind">{events.length} mới</Chip> : null}
                </div>
              ))}
              {jiraAcc.data && !hasJira && <p className="empty border-t border-line">Chưa có account Jira. <Link to="/jira">Thêm account</Link> để thấy ticket tại đây.</p>}
              {hasJira && tickets.data && !tickets.data.items.length && <p className="empty border-t border-line">Không có ticket nào giao cho bạn hoặc đã ghim.</p>}
              {hasJira && tickets.loading && !tickets.data && <div className="border-t border-line"><div className="spinner-wrap compact"><span className="spinner" aria-hidden="true" /></div></div>}
            </Panel>

            <Panel title="Thao tác gần đây">
              {activity.map((a, i) => {
                const sc = 'scan' in a
                const [verb, tone] = VERBS['scan' in a ? 'scan' : (a as ActivityItem).action] ?? [(a as ActivityItem).action, 'muted' as Tone]
                return (
                  <div key={i} className="grid grid-cols-[64px_64px_1fr] items-center gap-2 border-t border-line px-3.5 py-[7px] text-[12px]">
                    <span className="font-mono text-sm text-fg-mute">{hhmm(a.at)}</span>
                    <span className="justify-self-start">{!sc && !a.ok ? <Chip tone="danger">Lỗi</Chip> : <Chip tone={tone}>{verb}</Chip>}</span>
                    <span className="truncate">{sc ? <>{scan!.roots.length} thư mục <span className="text-fg-mute">{scan!.repos} repo · {(scan!.ms / 1000).toFixed(1)}s</span></> : <>{a.repo} <span className="text-fg-mute">{a.ok ? a.detail : a.error}</span></>}</span>
                  </div>
                )
              })}
              {!activity.length && (ov.loading && !ov.data ? <div className="border-t border-line"><div className="spinner-wrap compact"><span className="spinner" aria-hidden="true" /></div></div> : <p className="empty border-t border-line">Chưa có thao tác nào.</p>)}
            </Panel>
          </div>
        </div>

        <details className="rounded-[10px] border border-border bg-surface">
          <summary className="cursor-pointer px-3.5 py-2.5 text-[13px] font-semibold">Thiết lập nhanh <span className="font-normal text-fg-mute">thư mục làm việc, thông báo, phím tắt</span></summary>
          <div className="grid grid-cols-2 gap-3.5 p-3.5 pt-0">
          <Panel title="Thư mục làm việc" action={<button className="btn sm !border !border-border-strong" onClick={addFolder}>+ Thêm thư mục</button>}>
            <div className="flex flex-col gap-1.5 px-3.5 pt-0.5 pb-3">
              {known.map((r) => (
                <label key={r} className="flex h-7 items-center gap-2 text-[12px]">
                  <input type="checkbox" checked={active.includes(r)} onChange={() => toggleRoot(r)} aria-label={'Quét ' + r} />
                  <span className="min-w-0 flex-1 truncate font-mono" title={r}>{r}</span>
                  <span className="text-sm text-fg-mute">{cfg!.roots.includes(r) ? (scan?.byRoot[r] !== undefined ? `${scan.byRoot[r]} repo lần trước` : 'chưa quét') : 'gần đây, không quét'}</span>
                </label>
              ))}
              {!known.length && <span className="text-sm text-fg-mute">{ov.loading ? <span className="flex items-center gap-2"><Spinner inline />Đang tải…</span> : 'Chưa chọn thư mục nào'}</span>}
            </div>
          </Panel>

          <Panel title="Phím tắt">
            {b?.notify && (
              <label className="flex items-center gap-2 px-3.5 pb-1 text-[12px] text-fg-soft">
                <input type="checkbox" checked={notify} onChange={(e) => { setNotify(e.target.checked); try { localStorage.setItem('notify', e.target.checked ? '1' : '0') } catch { /* bỏ qua */ } }} />
                Thông báo hệ thống khi Push/Pull lỗi
              </label>
            )}
            <div className="flex flex-col gap-1.5 px-3.5 pt-0.5 pb-3">
              {keys.map(([label, k]) => <div key={label} className="flex h-6 items-center justify-between text-[12px] text-fg-soft">{label}<Kbd>{k}</Kbd></div>)}
            </div>
          </Panel>
          </div>
        </details>
      </div>
    </>
  )
}
