import { useState } from 'react'
import { api, useLoad } from '../api'
import { relTime } from '../lib/format'
import { PROVIDERS, providerOf } from '../lib/usage'
import { busyFirst, groupByCwd, type AiGroup } from '../lib/aiGroups'
import { navigate } from '../lib/router'
import { setState, toast } from '../lib/store'
import type { AiRunningItem, Job } from '../types'
import { KIND, PortLinks, shortCmd } from './JobDetail'
import { canFocus, focusMessage, focusTip, hostText, HOST_STYLE } from '../lib/aiHost'
import { Chip, Icon, Segmented, Spinner } from './ui'
import { usePersisted } from '../lib/persist'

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

const openRepo = (it: AiRunningItem) => { if (it.repoPath) { setState({ selected: it.repoPath }); navigate('/git') } }

function RepoName({ it }: { it: AiRunningItem }) {
  return it.repoPath
    ? <button className="ai-nm" title={'Mở repo ở trang Git\n' + it.repoPath} onClick={() => openRepo(it)}>{it.repo}</button>
    : <span>{it.repo || '(ngoài repo)'}</span>
}

function Branch({ name }: { name: string }) {
  return name
    ? <span className="ai-br" title={name}><span className="truncate">{name}</span></span>
    : <span className="ai-br none">không rõ nhánh</span>
}

/** Nhánh của thư mục: phiên đang trả lời trước, rồi phiên đầu tiên có nhánh (phiên mới mở chưa có log thì không biết nhánh). */
const groupBranch = (g: AiGroup) => (g.items.find((x) => x.state === 'busy' && x.branch) ?? g.items.find((x) => x.branch))?.branch ?? ''

/** Nhãn số phiên của một thư mục: "2 phiên", hoặc "1/2 đang trả lời" (xanh) khi có phiên bận. */
function Count({ g }: { g: AiGroup }) {
  const n = g.items.length
  return g.busy
    ? <span className="ai-cnt hot" title={`${n} phiên, ${g.busy} đang trả lời`}><i className="ai-pulse" />{n > 1 ? `${g.busy}/${n} ` : ''}đang trả lời</span>
    : <span className="ai-cnt" title={`${n} phiên, đều rảnh`}>{n} phiên</span>
}

/** Nhãn app chủ: AI đang chạy ở đâu (VS Code · thư-mục, Windows Terminal, chạy ngầm…). */
function Host({ it }: { it: AiRunningItem }) {
  const st = HOST_STYLE[it.host.kind]
  const bg = it.host.kind === 'bg'
  return (
    <span className={'ai-host' + (bg ? ' bg' : '')} title={hostText(it)}>
      {!bg && <i style={{ background: st.color }}>{st.mark}</i>}
      <span className="truncate">{hostText(it)}</span>
    </span>
  )
}

/** Nút "Mở cửa sổ": đưa cửa sổ chứa phiên lên trước. Phiên chạy ngầm thì xám. */
function FocusBtn({ it }: { it: AiRunningItem }) {
  const [busy, setBusy] = useState(false)
  const ok = canFocus(it)
  const go = async () => {
    setBusy(true)
    try {
      const m = focusMessage(await api.aiFocus(it.id), it.host.label)
      toast({ kind: m.kind, title: m.title, detail: m.detail })
    } catch (e) { toast({ kind: 'err', title: 'Không mở được cửa sổ', detail: (e as Error).message }) }
    finally { setBusy(false) }
  }
  return <button className="ai-ib" disabled={!ok || busy} onClick={go} title={focusTip(it)} aria-label={focusTip(it)}>{busy ? <Spinner inline /> : <Icon name="ext" size={13} />}</button>
}

/** Một phiên trong thẻ: nguồn · trạng thái · đã mở. PID, giờ mở và thư mục để trong tooltip cho gọn. */
function Session({ it, guess }: { it: AiRunningItem; guess: boolean }) {
  const tip = [label(it.source), `PID ${it.pid || '—'}`, it.startedAt ? 'mở lúc ' + new Date(it.startedAt).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' }) : '', it.cwd].filter(Boolean).join(' · ')
  return (
    <div className="ai-ss" title={tip}>
      <Logo source={it.source} />
      <span className="truncate">{it.title ? <span className="text-fg">{it.title}</span> : <span className="text-fg-mute">{label(it.source)} · chưa có tên</span>}{it.via === 'log' && <> <Chip tone="muted" title="Không thấy tiến trình CLI (có thể chạy trong extension VS Code / Cursor); suy từ log mới đổi">qua log</Chip></>}</span>
      <span className="ai-st-w"><State it={it} />{guess && <span className="ai-guess" title="Nhiều phiên cùng thư mục: bận / rảnh đoán từ log">≈</span>}</span>
      <Host it={it} />
      <span className="ai-up" title="Từ lúc mở CLI">{it.startedAt ? uptime(it.startedAt) : '—'}</span>
      <FocusBtn it={it} />
    </div>
  )
}

/** Trang AI: mỗi thư mục một thẻ cùng cấu trúc, phiên luôn hiện. */
function FolderCard({ g, jobs }: { g: AiGroup; jobs: Job[] }) {
  const first = g.items[0]
  return (
    <article className={'ai-fc' + (g.busy ? ' hot' : '')} aria-label={`${first.repo || first.cwd}: ${g.items.length} phiên`}>
      <div className="ai-fc-h">
        <div className="min-w-0 flex-1">
          <div className="flex min-w-0 items-center gap-2 text-[13.5px] font-semibold"><RepoName it={first} /><Branch name={groupBranch(g)} /></div>
          <div className="mt-0.5 truncate font-mono text-[11px] text-fg-mute" title={first.cwd}>{first.cwd}</div>
        </div>
        <Count g={g} />
      </div>
      {g.items.map((it) => <Session key={it.id} it={it} guess={g.items.length > 1 && it.guess} />)}
      {jobs.length > 0 && <div className="ai-fc-f"><span className="text-fg-mute">Job</span>{jobs.map((j) => <JobChip key={j.pid} j={j} />)}</div>}
    </article>
  )
}

/** Tổng quan: một dòng mỗi thư mục (logo các nguồn, repo, nhánh, trạng thái chung). */
function FolderLine({ g }: { g: AiGroup }) {
  const first = g.items[0]
  const main = g.items.find((x) => x.state === 'busy' && x.title) ?? g.items.find((x) => x.title)
  return (
    <div className="ai-line">
      <span className="ai-stack">{g.items.slice(0, 4).map((it) => <Logo key={it.id} source={it.source} />)}</span>
      <div className="flex min-w-0 flex-1 items-center gap-2"><span className="flex-none font-medium"><RepoName it={first} /></span><Branch name={groupBranch(g)} />{main?.title && <span className="min-w-0 truncate text-fg-mute" title={main.title}>{main.title}</span>}</div>
      <Count g={g} />
    </div>
  )
}

type RunFilter = 'all' | 'busy' | 'idle'

/** Panel "AI đang chạy": đầu trang AI (đầy đủ) và Tổng quan (gọn). Chỉ theo dõi + mở cửa sổ của phiên; không có thao tác dừng. */
export function AiRunning({ compact, onMore }: { compact?: boolean; onMore?: () => void }) {
  const { data, error } = useLoad(api.aiRunning, [], POLL_MS, 'aiRunning')
  const jobsData = useLoad(async () => (compact ? null : api.jobs()), [compact], POLL_MS, 'aiRunningJobs').data
  const [filter, setFilter] = usePersisted<RunFilter>('ai.runFilter', 'all', (v) => v === 'all' || v === 'busy' || v === 'idle')
  const [offSrc, setOffSrc] = useState<string[]>([])
  const allJobs = jobsData?.jobs ?? []
  const all = data?.running ?? []
  const counts = PROVIDERS.map((p) => ({ p, n: all.filter((x) => x.source === p.id).length })).filter((c) => c.n)
  const list = compact ? all : all.filter((x) => !offSrc.includes(x.source))
  const groups = busyFirst(groupByCwd(list))
  const busy = list.filter((x) => x.state === 'busy').length
  const busyGroups = groups.filter((g) => g.busy > 0).length

  if (compact) {
    const shown = groups.slice(0, COMPACT_MAX), rest = groups.slice(COMPACT_MAX)
    const restBusy = rest.filter((g) => g.busy > 0).length
    return (
      <section className="panel" aria-label="AI đang chạy">
        <div className="pnl-h">
          <h2>AI đang chạy</h2>
          <Chip tone={list.length ? 'ok' : 'muted'}>{data ? `${list.length} phiên · ${groups.length} thư mục` : 'đang quét…'}</Chip>
          {busy > 0 && <span className="ai-st text-[12px]"><i className="ai-pulse" />{busy} đang trả lời</span>}
          <div className="r">{onMore && <button className="btn sm ghost" onClick={onMore}>Mở trang AI →</button>}</div>
        </div>
        {error && !data && <div className="px-3.5 py-3 text-[12.5px] text-danger">Không đọc được tiến trình: {error}</div>}
        {shown.map((g) => <FolderLine key={g.key} g={g} />)}
        {rest.length > 0 && (
          <button className="ai-more" onClick={onMore} disabled={!onMore}>
            Còn {rest.length} thư mục nữa{restBusy ? ` (${restBusy} đang trả lời)` : ' (đều đang rảnh)'} · xem tất cả →
          </button>
        )}
        {data && !list.length && <div className="px-3.5 py-4 text-center text-[12.5px] text-fg-mute">Không có AI nào đang chạy.</div>}
      </section>
    )
  }

  const shown = groups.filter((g) => filter === 'all' || (filter === 'busy' ? g.busy > 0 : g.busy === 0))
  return (
    <section className="panel" aria-label="AI đang chạy">
      <div className="pnl-h"><h2>Đang chạy</h2><span className="text-[12px] text-fg-mute">quét tiến trình mỗi 5 giây</span></div>
      {error && !data && <div className="px-3.5 py-3 text-[12.5px] text-danger">Không đọc được tiến trình: {error}</div>}
      {!data && !error && <div className="flex items-center justify-center gap-2 px-3.5 py-6 text-[12.5px] text-fg-mute"><Spinner inline />Đang quét tiến trình…</div>}
      {all.length > 0 && (
        <>
          <div className="ai-sum">
            <div><b>{list.length}</b><span>phiên đang mở</span></div>
            <div><b>{groups.length}</b><span>thư mục</span></div>
            <div className={busy ? 'busy' : ''}><b>{busy > 0 && <i className="ai-pulse" />}{busy}</b><span>đang trả lời</span></div>
            <div><b>{list.length - busy}</b><span>rảnh</span></div>
          </div>
          <div className="ai-bar">
            <Segmented<RunFilter> label="Lọc theo trạng thái" value={filter} onChange={setFilter} options={[
              { id: 'all', label: 'Tất cả', count: groups.length }, { id: 'busy', label: 'Đang trả lời', count: busyGroups }, { id: 'idle', label: 'Chỉ rảnh', count: groups.length - busyGroups },
            ]} />
            {counts.length > 1 && (
              <div className="ml-auto flex flex-wrap gap-1.5" role="group" aria-label="Lọc theo nguồn">
                {counts.map(({ p, n }) => {
                  const on = !offSrc.includes(p.id)
                  return (
                    <button key={p.id} type="button" className={'ai-src' + (on ? ' on' : '')} aria-pressed={on} onClick={() => setOffSrc(on ? [...offSrc, p.id] : offSrc.filter((x) => x !== p.id))}>
                      <i style={{ background: p.color }} />{p.label}<b>{n}</b>
                    </button>
                  )
                })}
              </div>
            )}
          </div>
          <div className="ai-cards">
            {shown.map((g) => <FolderCard key={g.key} g={g} jobs={jobsOf(g.items[0], allJobs)} />)}
            {!shown.length && <p className="empty col-span-full">Không có thư mục nào khớp bộ lọc.</p>}
          </div>
          <div className="ai-legend">
            <span><i className="ai-pulse" />Đang trả lời</span>
            <span><i className="ai-idle" />Rảnh</span>
            <span><span className="ai-guess">≈</span>Đoán từ log (nhiều phiên cùng thư mục)</span>
            <span>Rê chuột vào phiên để xem nguồn, PID và thư mục</span>
            <span><Icon name="ext" size={12} />Đưa cửa sổ của phiên lên trước (chạy ngầm thì không có cửa sổ)</span>
          </div>
        </>
      )}
      {data && !all.length && <div className="px-3.5 py-6 text-center text-[12.5px] text-fg-mute">Không có AI nào đang chạy. Mở <span className="font-mono">claude</span>, <span className="font-mono">codex</span>… trong terminal là thấy ở đây.</div>}
    </section>
  )
}
