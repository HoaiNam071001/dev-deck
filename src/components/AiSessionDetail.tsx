import { useState } from 'react'
import { api, useLoad } from '../api'
import { HOST_STYLE } from '../lib/aiHost'
import { pinKey, tokensOf } from '../lib/aiView'
import { fmt, relTime } from '../lib/format'
import { totalOf } from '../lib/usage'
import type { AiRunningItem, Job } from '../types'
import { Branch, color, FocusBtnLg, JobChip, label, Logo, openRepo, State, uptime } from './AiBits'
import { DockButtons, type DockMode } from './DetailDock'
import { CopyBtn } from './JobDetail'
import { ShortNum } from './ShortNum'
import { Icon } from './ui'

type Tab = 'ov' | 'tok' | 'proc'
const TABS: { id: Tab; label: string }[] = [{ id: 'ov', label: 'Tổng quan' }, { id: 'tok', label: 'Token' }, { id: 'proc', label: 'Tiến trình' }]

const Row = ({ k, children }: { k: string; children: React.ReactNode }) => <><dt className="text-fg-mute">{k}</dt><dd className="m-0 flex min-w-0 items-center gap-1.5">{children}</dd></>

function Overview({ it, jobs }: { it: AiRunningItem; jobs: Job[] }) {
  const st = HOST_STYLE[it.host.kind]
  const bg = it.host.kind === 'bg'
  return (
    <>
      <div className="flex flex-col gap-2.5 rounded-[10px] border border-border bg-surface p-3">
        <div className="flex items-center gap-2.5">
          <span className="grid size-[34px] flex-none place-items-center rounded-lg font-bold text-[#10151c]" style={{ background: st.color }}>{st.mark}</span>
          <div className="min-w-0 flex-1">
            <b>{it.host.label}</b>{bg && <span className="text-fg-mute"> · không có cửa sổ</span>}
            {it.via === 'log' && <div className="text-[11.5px] text-fg-mute">Chỉ thấy qua log, chưa biết editor nào</div>}
          </div>
          <FocusBtnLg it={it} />
        </div>
        <p className="m-0 text-[11.5px] leading-[1.45] text-fg-mute">
          {bg ? 'Phiên chạy ngầm nên DevDeck không có cửa sổ để đưa lên trước. Có thể sao chép thư mục bên dưới.'
            : it.via === 'log' ? 'DevDeck sẽ tìm cửa sổ VS Code / Cursor có tên thư mục này; luôn là đoán.'
            : 'Bấm để đưa cửa sổ này lên trước. DevDeck chỉ đưa cửa sổ lên, không gõ phím, không đóng gì.'}
        </p>
      </div>
      <dl className="m-0 grid grid-cols-[110px_minmax(0,1fr)] gap-x-3 gap-y-[7px] text-[12.5px]">
        <Row k="Đã chạy"><span className="mono">{it.startedAt ? uptime(it.startedAt) : '—'}</span></Row>
        <Row k="Hoạt động cuối">{it.state === 'busy' ? 'đang diễn ra' : relTime(it.lastActive)}</Row>
        <Row k="Phát hiện qua">{it.via === 'proc' ? <>tiến trình <span className="text-fg-mute">+ log</span></> : 'log'}</Row>
        <Row k="PID"><span className="mono">{it.pid || '—'}</span>{it.pid > 0 && <CopyBtn text={String(it.pid)} title="Chép PID" />}</Row>
        {it.host.kind === 'bg' && it.cmdShort && <Row k="Lệnh"><span className="mono truncate" title={it.cmdShort}>{it.cmdShort}</span></Row>}
        <Row k="Thư mục"><span className="mono truncate" title={it.cwd}>{it.cwd || '—'}</span>{it.cwd && <CopyBtn text={it.cwd} title="Chép thư mục" />}</Row>
      </dl>
      {jobs.length > 0 && (
        <div>
          <h3 className="mb-2 text-[10.5px] font-semibold uppercase tracking-[.07em] text-fg-mute">Job đang chạy trong repo này</h3>
          <div className="flex flex-wrap gap-1.5">{jobs.map((j) => <JobChip key={j.pid} j={j} />)}</div>
        </div>
      )}
      {it.repoPath && <div><button className="btn sm" onClick={() => openRepo(it)}><Icon name="git" size={13} />Mở repo ở trang Git</button></div>}
    </>
  )
}

function Tokens({ it }: { it: AiRunningItem }) {
  const usage = useLoad(api.usage, [], 0, 'usage')
  const t = tokensOf(it, usage.data ?? [])
  if (!it.session) return <p className="m-0 text-fg-mute">Phiên này chưa có dòng log nào (mới mở, chưa hỏi gì) nên chưa có token.</p>
  if (usage.loading && !usage.data) return <p className="m-0 text-fg-mute">Đang đọc log token…</p>
  if (!t) return <p className="m-0 text-fg-mute">Chưa thấy token của phiên này trong log.</p>
  const total = totalOf(t) || 1
  const parts = [['Đầu vào', t.input, 'var(--series-input)'], ['Đầu ra', t.output, 'var(--series-output)'], ['Cache ghi', t.cacheWrite, 'var(--series-cache-write)'], ['Cache đọc', t.cacheRead, 'var(--series-cache-read)']] as const
  return (
    <div className="flex flex-col gap-3">
      <div className="grid grid-cols-3 gap-2">
        {[['Tổng token', <ShortNum key="a" n={totalOf(t)} />], ['Tin nhắn', fmt(t.msgs)], ['Model', t.models.length]].map(([k, v]) => (
          <div key={String(k)} className="rounded-lg border border-border bg-surface px-2.5 py-2"><b className="mono block text-[15px]">{v}</b><span className="text-[11px] text-fg-mute">{k}</span></div>
        ))}
      </div>
      <div className="flex h-1.5 overflow-hidden rounded-[3px] bg-border">{parts.map(([k, n, c]) => <i key={k} style={{ width: (n / total) * 100 + '%', background: c }} />)}</div>
      <div className="flex flex-wrap gap-x-3 gap-y-1 text-[11.5px] text-fg-mute">{parts.map(([k, n, c]) => <span key={k}><span style={{ color: c }}>●</span> {k} {Math.round((n / total) * 100)}%</span>)}</div>
      <p className="m-0 text-[11.5px] text-fg-mute">Model: {t.models.join(', ')}. Chi phí chưa tính vì log không ghi giá.</p>
    </div>
  )
}

function Procs({ it }: { it: AiRunningItem }) {
  if (it.via === 'log' || !it.pid) return <p className="m-0 text-fg-mute">Không thấy tiến trình CLI của phiên này (chỉ suy từ log) nên không có cây tiến trình.</p>
  return (
    <div className="flex flex-col gap-2">
      <div className="mono overflow-hidden rounded-lg border border-border bg-surface text-[11.5px]">
        <div className="flex items-center gap-2 px-2.5 py-1.5"><span className="rounded px-1.5 text-[10px] font-semibold text-[#1a1a1a]" style={{ background: color(it.source) }}>AI</span>{label(it.source).toLowerCase()}<span className="ml-auto text-fg-mute">{it.pid}</span></div>
        {it.children.map((c) => (
          <div key={c.pid} className="flex items-center gap-2 border-t border-line px-2.5 py-1.5" style={{ paddingLeft: 10 + c.depth * 16 }}>
            {c.name}<span className="ml-auto text-fg-mute">{c.pid}</span>
          </div>
        ))}
        {!it.children.length && <div className="border-t border-line px-2.5 py-1.5 font-sans text-fg-mute">Chưa có tiến trình con (MCP, node…)</div>}
      </div>
      <p className="m-0 text-[11.5px] text-fg-mute">Chỉ đọc danh sách tiến trình (tên và PID), không đọc dòng lệnh hay nội dung phiên.{it.children.length >= 12 ? ' Hiện tối đa 12 tiến trình.' : ''}</p>
    </div>
  )
}

/** Chi tiết một phiên AI: đặt trong `DetailDock` (khung bên phải hoặc cửa sổ nổi). */
export function AiSessionDetail({ it, jobs, dock, onClose, pinned, onPin }: { it: AiRunningItem; jobs: Job[]; dock: { mode: DockMode; onMode: (m: DockMode) => void }; onClose: () => void; pinned: boolean; onPin: () => void }) {
  const [tab, setTab] = useState<Tab>('ov')
  return (
    <>
      <div className="flex flex-none flex-col gap-2 border-b border-border px-3.5 pb-2.5 pt-3">
        <div className="flex items-center gap-2 text-[12px]">
          <Logo source={it.source} /><span className="text-fg-mute">{label(it.source)}</span><State it={it} />
          <span className="ml-auto flex items-center">
            {pinKey(it) && <button className={'icon-btn sm' + (pinned ? ' ai-pin' : '')} title={pinned ? 'Bỏ ghim phiên' : 'Ghim phiên (lên đầu danh sách)'} aria-label={pinned ? 'Bỏ ghim phiên' : 'Ghim phiên'} aria-pressed={pinned} onClick={onPin}><Icon name="pin" size={13} fill={pinned} /></button>}
            <DockButtons mode={dock.mode} onMode={dock.onMode} onClose={onClose} /></span>
        </div>
        <h2 className="m-0 text-[15px] font-semibold leading-snug">{it.title || label(it.source) + ' · chưa có tên'}</h2>
        <div className="flex flex-wrap gap-1.5"><Branch name={it.branch} /><span className="ai-br" title={it.cwd}><Icon name="folder" size={12} /><span className="truncate">{it.repo || it.cwd}</span></span></div>
      </div>
      <div className="flex flex-none gap-0.5 border-b border-border px-2.5" role="tablist">
        {TABS.map(({ id, label: l }) => (
          <button key={id} role="tab" aria-selected={tab === id} onClick={() => setTab(id)}
            className={'-mb-px border-b-2 px-3 py-2 text-[13px] ' + (tab === id ? 'border-primary text-fg' : 'border-transparent text-fg-mute hover:text-fg')}>{l}</button>
        ))}
      </div>
      <div className="flex min-h-0 flex-1 flex-col gap-3.5 overflow-auto px-3.5 py-3.5">
        {tab === 'ov' && <Overview it={it} jobs={jobs} />}
        {tab === 'tok' && <Tokens it={it} />}
        {tab === 'proc' && <Procs it={it} />}
      </div>
    </>
  )
}

