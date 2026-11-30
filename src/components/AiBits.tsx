import { useState, type MouseEvent } from 'react'
import { api } from '../api'
import { canFocus, focusMessage, focusTip, hostText, HOST_STYLE } from '../lib/aiHost'
import { relTime } from '../lib/format'
import { navigate } from '../lib/router'
import { setState, toast } from '../lib/store'
import { providerOf } from '../lib/usage'
import type { AiRunningItem, Job } from '../types'
import { KIND, PortLinks, shortCmd } from './JobDetail'
import { Icon, Spinner } from './ui'

/** Mảnh dùng chung của khối "AI đang chạy": panel gọn (Tổng quan), khối đầy đủ (trang AI) và khung chi tiết phiên. */

/** Thời gian từ lúc tiến trình CLI được mở (không phải thời gian AI làm việc): '13 phút', '1 giờ 12 phút'. */
export function uptime(iso: string): string {
  const m = Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 60000))
  if (m < 1) return '< 1 phút'
  if (m < 60) return m + ' phút'
  if (m < 1440) return Math.floor(m / 60) + ' giờ' + (m % 60 ? ' ' + (m % 60) + ' phút' : '')
  return Math.floor(m / 1440) + ' ngày ' + Math.floor((m % 1440) / 60) + ' giờ'
}
/** Bản gọn cho dòng / thẻ: '6p', '1g25p'. */
export const uptimeShort = (iso: string) => uptime(iso).replace(' giờ ', 'g').replace(' phút', 'p').replace(' ngày ', 'n')

/** Tên nguồn + màu theo `PROVIDERS` (cùng màu với biểu đồ token). */
export const label = (s: string) => providerOf(s)?.label ?? s
export const color = (s: string) => providerOf(s)?.color ?? 'var(--fg-mute)'

export function Logo({ source }: { source: string }) {
  return <span className="ai-logo" style={{ background: color(source) }} aria-hidden="true">{label(source).charAt(0)}</span>
}

export function State({ it }: { it: AiRunningItem }) {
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

export function JobChip({ j }: { j: Job }) {
  const kind = KIND[j.kind]
  const p = j.progress && !j.progress.finished ? j.progress : null
  return (
    <button className="ai-job" title={j.cmd + '\n' + j.cwd + '\nBấm để mở tab Job'} onClick={(e) => { e.stopPropagation(); navigate('/jobs') }}>
      {kind && <b className={'ai-job-k chip-' + kind.tone}>{kind.label}</b>}
      <span className="mono">{shortCmd(j.cmd) || j.name}</span>
      {p && <span className="mono text-fg-mute">{p.done}/{p.total} file{p.fail ? ` · ${p.fail} lỗi` : ''}</span>}
      {j.ports.length > 0 && <PortLinks ports={j.ports} small />}
    </button>
  )
}

export const openRepo = (it: Pick<AiRunningItem, 'repoPath'>) => { if (it.repoPath) { setState({ selected: it.repoPath }); navigate('/git') } }

export function RepoName({ it }: { it: Pick<AiRunningItem, 'repo' | 'repoPath'> }) {
  return it.repoPath
    ? <button className="ai-nm" title={'Mở repo ở trang Git\n' + it.repoPath} onClick={(e) => { e.stopPropagation(); openRepo(it) }}>{it.repo}</button>
    : <span>{it.repo || '(ngoài repo)'}</span>
}

export function Branch({ name }: { name: string }) {
  return name
    ? <span className="ai-br" title={name}><span className="truncate">{name}</span></span>
    : <span className="ai-br none">không rõ nhánh</span>
}

/** Nhãn số phiên: "2 phiên", hoặc "1/2 đang trả lời" (xanh) khi có phiên bận. */
export function Count({ n, busy }: { n: number; busy: number }) {
  return busy
    ? <span className="ai-cnt hot" title={`${n} phiên, ${busy} đang trả lời`}><i className="ai-pulse" />{n > 1 ? `${busy}/${n} ` : ''}đang trả lời</span>
    : <span className="ai-cnt" title={`${n} phiên, đều rảnh`}>{n} phiên</span>
}

/** App chủ: chỉ icon cho gọn, tên app + thư mục hiện ở tooltip khi rê chuột. */
export function Host({ it }: { it: AiRunningItem }) {
  const st = HOST_STYLE[it.host.kind]
  const bg = it.host.kind === 'bg'
  return (
    <span className={'ai-host' + (bg ? ' bg' : '')} title={hostText(it)} aria-label={hostText(it)} role="img">
      <i style={bg ? undefined : { background: st.color }}>{st.mark}</i>
    </span>
  )
}

const jobTip = (j: Job) => [`${KIND[j.kind]?.label ?? 'Job'}: ${shortCmd(j.cmd) || j.name}`, j.cwd, j.ports.length ? 'Cổng ' + j.ports.map((x) => x.port).join(', ') : '', j.progress && !j.progress.finished ? `${j.progress.done}/${j.progress.total} file` : ''].filter(Boolean).join('\n')

/** Job của repo ở đầu nhóm: tối đa 2 chip gọn (một dòng, co lại + cắt "…" chứ không chồng nhau), còn lại gom vào "+N" (tooltip liệt kê đủ). */
export function JobStrip({ jobs }: { jobs: Job[] }) {
  if (!jobs.length) return null
  const go = (e: MouseEvent) => { e.stopPropagation(); navigate('/jobs') }
  return (
    <span className="ai-jobs-s">
      {jobs.slice(0, 2).map((j, i) => {
        const kind = KIND[j.kind]
        const p = j.progress && !j.progress.finished ? j.progress : null
        return (
          <button key={j.pid} className={'ai-job' + (i === 1 ? ' j2' : '')} title={jobTip(j) + '\nBấm để mở tab Job'} onClick={go}>
            {kind && <b className={'ai-job-k chip-' + kind.tone}>{kind.label === 'Dev server' ? 'Dev' : kind.label}</b>}
            <span className="mono">{shortCmd(j.cmd) || j.name}</span>
            {p && <span className="mono flex-none text-fg-mute">{p.done}/{p.total}</span>}
          </button>
        )
      })}
      {/* Hẹp: 1 chip + "+N"; đủ rộng: 2 chip + "+N" (CSS container query ở .ai-gp) */}
      {jobs.length > 1 && <button className="ai-job more mA" title={jobs.slice(1).map(jobTip).join('\n\n') + '\nBấm để mở tab Job'} onClick={go}>+{jobs.length - 1}</button>}
      {jobs.length > 2 && <button className="ai-job more mB" title={jobs.slice(2).map(jobTip).join('\n\n') + '\nBấm để mở tab Job'} onClick={go}>+{jobs.length - 2}</button>}
    </span>
  )
}

/** Gọi "Mở cửa sổ" cho một phiên và báo kết quả bằng toast (kể cả lý do thất bại). */
export function useFocus(it: AiRunningItem) {
  const [busy, setBusy] = useState(false)
  const go = async () => {
    setBusy(true)
    try {
      const m = focusMessage(await api.aiFocus(it.id), it.host.label)
      toast({ kind: m.kind, title: m.title, detail: m.detail })
    } catch (e) { toast({ kind: 'err', title: 'Không mở được cửa sổ', detail: (e as Error).message }) }
    finally { setBusy(false) }
  }
  return { busy, go, ok: canFocus(it), tip: focusTip(it) }
}

/** Nút icon "Mở cửa sổ" (dòng / thẻ). Phiên chạy ngầm thì xám. */
export function FocusBtn({ it }: { it: AiRunningItem }) {
  const f = useFocus(it)
  return (
    <button className="ai-ib" disabled={!f.ok || f.busy} title={f.tip} aria-label={f.tip}
      onClick={(e: MouseEvent) => { e.stopPropagation(); void f.go() }}>
      {f.busy ? <Spinner inline /> : <Icon name="ext" size={13} />}
    </button>
  )
}

/** Nút lớn "Mở cửa sổ" trong khung chi tiết. */
export function FocusBtnLg({ it }: { it: AiRunningItem }) {
  const f = useFocus(it)
  return (
    <button className="btn primary" disabled={!f.ok || f.busy} title={f.tip} onClick={() => void f.go()}>
      {f.busy ? <Spinner inline /> : <Icon name="ext" size={13} />}{f.ok ? 'Mở cửa sổ' : 'Không có cửa sổ'}
    </button>
  )
}
