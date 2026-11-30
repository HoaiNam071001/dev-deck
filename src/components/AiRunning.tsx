import { useState } from 'react'
import { api, useLoad } from '../api'
import { relTime } from '../lib/format'
import { PROVIDERS, providerOf } from '../lib/usage'
import { busyFirst, groupByCwd, type AiGroup } from '../lib/aiGroups'
import { navigate } from '../lib/router'
import { setState } from '../lib/store'
import type { AiRunningItem, Job } from '../types'
import { KIND, PortLinks, shortCmd } from './JobDetail'
import { Chip } from './ui'

const POLL_MS = 5000
/** Số phiên tối đa ở panel gọn (Tổng quan). */
const COMPACT_MAX = 3

/** Thời gian từ lúc tiến trình CLI được mở (không phải thời gian AI làm việc): '13 phút', '1 giờ 12 phút'. */
function uptime(iso: string): string {
  const m = Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 60000))
  if (m < 1) return '< 1 phút'
  if (m < 60) return m + ' phút'
  if (m < 1440) return Math.floor(m / 60) + ' giờ' + (m % 60 ? ' ' + (m % 60) + ' phút' : '')
  return Math.floor(m / 1440) + ' ngày ' + Math.floor((m % 1440) / 60) + ' giờ'
}

/** Tên nguồn + màu theo `PROVIDERS` (cùng màu với biểu đồ token). */
const label = (s: string) => providerOf(s)?.label ?? s
const color = (s: string) => providerOf(s)?.color ?? 'var(--fg-mute)'

function Logo({ source }: { source: string }) {
  return <span className="ai-logo" style={{ background: color(source) }} aria-hidden="true">{label(source).charAt(0)}</span>
}

function State({ it }: { it: AiRunningItem }) {
  return it.state === 'busy'
    ? <span className="ai-st"><i className="ai-pulse" />Đang trả lời</span>
    : <span className="ai-st text-fg-mute"><i className="ai-idle" />Rảnh{it.lastActive ? ' · ' + relTime(it.lastActive) : ''}</span>
}

const SEP = String.fromCharCode(92)
const norm = (p: string) => p.split('/').join(SEP).replace(/[\\/]+$/, '').toLowerCase()
const within = (child: string, parent: string) => !!parent && (child === parent || child.startsWith(parent + SEP))

/** Job chạy cùng repo với phiên AI (hoặc trong thư mục phiên đang đứng). */
export function jobsOf(it: AiRunningItem, jobs: Job[]): Job[] {
  const repo = norm(it.repoPath), cwd = norm(it.cwd)
  return jobs.filter((j) => (repo && norm(j.repo) === repo) || (cwd && (within(norm(j.cwd), cwd) || within(cwd, norm(j.cwd)))))
}

function JobChip({ j }: { j: Job }) {
  const kind = KIND[j.kind]
  const p = j.progress && !j.progress.finished ? j.progress : null
  return (
    <button className="ai-job" title={j.cmd + '\n' + j.cwd + '\nBấm để mở tab Job'} onClick={() => navigate('/jobs')}>
      {kind && <b className={'ai-job-k chip-' + kind.tone}>{kind.label}</b>}
      <span className="mono">{shortCmd(j.cmd) || j.name}</span>
      {p && <span className="mono text-fg-mute">{p.done}/{p.total} file{p.fail ? ` · ${p.fail} lỗi` : ''}</span>}
      {j.ports.length > 0 && <PortLinks ports={j.ports} small />}
    </button>
  )
}

function Row({ it, compact, jobs }: { it: AiRunningItem; compact?: boolean; jobs?: Job[] }) {
  const openRepo = () => { if (it.repoPath) { setState({ selected: it.repoPath }); navigate('/git') } }
  return (
    <div className={'ai-run' + (compact ? ' compact' : '')}>
      <Logo source={it.source} />
      <div className="min-w-0">
        <div className="truncate">
          {it.repoPath ? <button className="ai-nm" title="Mở repo ở trang Git" onClick={openRepo}>{it.repo}</button> : <span>{it.repo || '(ngoài repo)'}</span>}{' '}
          {it.via === 'log' && <Chip tone="muted" title="Không thấy tiến trình CLI (có thể chạy trong extension VS Code / Cursor); suy từ log mới đổi">qua log</Chip>}
          {it.guess && <Chip tone="behind" title="Nhiều phiên cùng thư mục: bận / rảnh là đoán từ log">đoán trạng thái</Chip>}
        </div>
        <div className="text-[11.5px] text-fg-mute">{label(it.source)}{compact && it.branch ? ' · ' : ''}{compact && <span className="font-mono">{it.branch}</span>}</div>
      </div>
      {!compact && (
        <div className="min-w-0">
          <div className="truncate font-mono text-[12px]">{it.branch || <span className="text-fg-mute">(không rõ nhánh)</span>}</div>
          <div className="truncate font-mono text-[11.5px] text-fg-mute" title={it.cwd}>{it.cwd}</div>
          {jobs && jobs.length > 0 && <div className="ai-jobs">{jobs.map((j) => <JobChip key={j.pid} j={j} />)}</div>}
        </div>
      )}
      <State it={it} />
      {!compact && <span className="font-mono text-[12px]">{it.startedAt ? uptime(it.startedAt) : '—'}</span>}
      {!compact && <span className="font-mono text-[12px] text-fg-mute">{it.pid || '—'}</span>}
    </div>
  )
}

function GroupBlock({ g, compact, allJobs }: { g: AiGroup; compact?: boolean; allJobs: Job[] }) {
  // Tổng quan: mặc định thu gọn, bấm số phiên để mở; trang AI mở sẵn.
  const [open, setOpen] = useState(!compact)
  if (g.items.length === 1) return <Row it={g.items[0]} compact={compact} jobs={compact ? undefined : jobsOf(g.items[0], allJobs)} />
  const first = g.items[0]
  const openRepo = () => { if (first.repoPath) { setState({ selected: first.repoPath }); navigate('/git') } }
  const jobs = compact ? [] : jobsOf(first, allJobs)
  return (
    <div className="ai-grp">
      <div className={'ai-run ai-grp-h' + (compact ? ' compact' : '')}>
        <button className="ai-logo ai-logo-n ai-tg" aria-expanded={open} title={open ? 'Thu gọn' : 'Xem từng phiên'} onClick={() => setOpen(!open)}>{g.items.length}</button>
        <div className="min-w-0">
          <div className="truncate">
            {first.repoPath ? <button className="ai-nm" title="Mở repo ở trang Git" onClick={openRepo}>{first.repo}</button> : <span>{first.repo || '(ngoài repo)'}</span>}{' '}
            <Chip tone="muted">{g.items.length} phiên</Chip>{' '}
            {g.guess && <Chip tone="behind" title="Nhiều phiên cùng thư mục: bận / rảnh là đoán từ log">đoán trạng thái</Chip>}
          </div>
          <div className="truncate font-mono text-[11.5px] text-fg-mute" title={first.cwd}>{first.branch || '(không rõ nhánh)'}{compact ? '' : ' · ' + first.cwd}</div>
          {jobs.length > 0 && <div className="ai-jobs">{jobs.map((j) => <JobChip key={j.pid} j={j} />)}</div>}
        </div>
        {g.busy ? <span className="ai-st"><i className="ai-pulse" />Đang trả lời{g.busy < g.items.length ? ` ${g.busy}/${g.items.length}` : ''}</span> : <span className="ai-st text-fg-mute"><i className="ai-idle" />Đều rảnh</span>}
      </div>
      {open && g.items.map((it) => (
        <div key={it.id} className="ai-sub">
          <Logo source={it.source} />
          <span>{label(it.source)}</span>
          <State it={it} />
          {!compact && <span className="font-mono text-[12px] text-fg-mute">{it.startedAt ? uptime(it.startedAt) : '—'} · {it.pid || '—'}</span>}
        </div>
      ))}
    </div>
  )
}

/** Panel "AI đang chạy": đầu trang AI (đầy đủ) và Tổng quan (gọn). Chỉ theo dõi, không có thao tác dừng. */
export function AiRunning({ compact, onMore }: { compact?: boolean; onMore?: () => void }) {
  const { data, error } = useLoad(api.aiRunning, [], POLL_MS, 'aiRunning')
  const jobsData = useLoad(async () => (compact ? null : api.jobs()), [compact], POLL_MS, 'aiRunningJobs').data
  const allJobs = jobsData?.jobs ?? []
  const list = data?.running ?? []
  // Gom theo thư mục. Tổng quan chỉ hiện COMPACT_MAX nhóm, nhóm đang trả lời lên trước; trang AI hiện hết.
  const groups = compact ? busyFirst(groupByCwd(list)) : groupByCwd(list)
  const shown = compact ? groups.slice(0, COMPACT_MAX) : groups
  const rest = compact ? groups.slice(COMPACT_MAX) : []
  const hidden = rest.length
  const hiddenBusy = rest.filter((g) => g.busy > 0).length
  const counts = PROVIDERS.map((p) => ({ p, n: list.filter((x) => x.source === p.id).length })).filter((c) => c.n)
  return (
    <section className="panel" aria-label="AI đang chạy">
      <div className="pnl-h">
        <h2>{compact ? 'AI đang chạy' : 'Đang chạy'}</h2>
        <Chip tone={list.length ? 'ok' : 'muted'}>{list.length} phiên</Chip>
        {!compact && counts.map(({ p, n }) => <span key={p.id} className="chip" style={{ background: p.color + '22', color: p.color }}>{p.label} {n}</span>)}
        <div className="r">{onMore && <button className="btn sm ghost" onClick={onMore}>Mở trang AI →</button>}</div>
      </div>
      {error && !data && <div className="px-3.5 py-3 text-[12.5px] text-danger">Không đọc được tiến trình: {error}</div>}
      {!compact && list.length > 0 && (
        <div className="ai-run ai-head"><span /><span>Repo · nguồn</span><span>Nhánh · thư mục đang đứng</span><span>Trạng thái</span><span title="Từ lúc mở CLI trong terminal">Đã mở</span><span>PID</span></div>
      )}
      {shown.map((g) => <GroupBlock key={g.key} g={g} compact={compact} allJobs={allJobs} />)}
      {hidden > 0 && (
        <button className="ai-more" onClick={onMore} disabled={!onMore}>
          Còn {hidden} thư mục nữa{hiddenBusy ? ` (${hiddenBusy} đang trả lời)` : ' (đều đang rảnh)'} · xem tất cả →
        </button>
      )}
      {data && !list.length && <div className="px-3.5 py-4 text-center text-[12.5px] text-fg-mute">Không có AI nào đang chạy. Mở <span className="font-mono">claude</span>, <span className="font-mono">codex</span>… trong terminal là thấy ở đây.</div>}
      {!compact && list.length > 0 && <div className="px-3.5 py-2 text-[11.5px] text-fg-mute">Thư mục lấy từ tiến trình nên có thể là thư mục con của repo. “qua log”: không thấy tiến trình CLI. “đoán”: nhiều phiên cùng thư mục nên bận / rảnh suy từ log. Job = test / dev server / build đang chạy trong cùng repo.</div>}
    </section>
  )
}
