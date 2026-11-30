import { useState, type KeyboardEvent } from 'react'
import { api, useLoad } from '../api'
import { filterRunning, groupRunning, limitItems, pinKey, sharedOf, sortRunning, splitBackground, type RunGroup, type RunGroupBy, type RunSort, type RunState } from '../lib/aiView'
import { usePersisted } from '../lib/persist'
import { PROVIDERS } from '../lib/usage'
import { relTime } from '../lib/format'
import type { AiHistoryItem, AiRunningItem, Job } from '../types'
import { Count, FocusBtn, Host, JobStrip, jobsOf, label, Logo, RepoName, State, uptimeShort } from './AiBits'
import { Icon, Segmented, Spinner } from './ui'

const POLL_MS = 5000
type View = 'grid' | 'list'
interface Shared { host: boolean }

/** Tooltip của phiên: nhánh, thư mục, PID (không chiếm chỗ trong danh sách). */
const tipOf = (it: AiRunningItem) => [it.branch && 'Nhánh ' + it.branch, it.cwd, it.pid ? 'PID ' + it.pid : 'chỉ thấy qua log'].filter(Boolean).join('\n')

/** Phiên chỉ có thể chọn bằng phím Enter / Space như nút. */
const press = (fn: () => void) => (e: KeyboardEvent) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); fn() } }

function Title({ it, pinned }: { it: AiRunningItem; pinned?: boolean }) {
  const t = it.title ? <span className="truncate font-semibold text-fg" title={it.title}>{it.title}</span> : <span className="truncate text-fg-mute">{label(it.source)} · chưa có tên</span>
  return pinned ? <><span className="ai-pin" title="Đã ghim"><Icon name="pin" size={12} fill /></span>{t}</> : t
}

const isPinned = (pinned: string[], it: AiRunningItem) => !!pinKey(it) && pinned.includes(pinKey(it))

/** Dòng phiên (xem dạng danh sách). App chủ chỉ hiện (dạng icon) khi khác với phần chung của nhóm. */
function Row({ it, sh, sel, onSelect, pinned }: { it: AiRunningItem; sh: Shared; sel: boolean; onSelect: () => void; pinned: boolean }) {
  return (
    <div role="button" tabIndex={0} aria-pressed={sel} className={'ai-lr' + (sel ? ' sel' : '') + (sh.host ? ' nohost' : '')} onClick={onSelect} onKeyDown={press(onSelect)} title={tipOf(it)}>
      <Logo source={it.source} />
      <span className="ai-ti"><Title it={it} pinned={pinned} />{it.host.kind === 'bg' && it.cmdShort && <span className="ai-cmd" title={it.cmdShort}>{it.cmdShort}</span>}{it.via === 'log' && <span className="chip chip-muted" title="Không thấy tiến trình CLI; suy từ log mới đổi">qua log</span>}</span>
      <span className="ai-st-w"><State it={it} />{it.guess && <span className="ai-guess" title="Nhiều phiên cùng thư mục: bận / rảnh đoán từ log">≈</span>}</span>
      {!sh.host && <Host it={it} />}
      <span className="ai-up" title="Từ lúc mở CLI">{it.startedAt ? uptimeShort(it.startedAt) : '—'}</span>
      <FocusBtn it={it} />
    </div>
  )
}

/** Thẻ phiên (xem dạng lưới): luôn một dòng. */
function Card({ it, sh, sel, onSelect, pinned }: { it: AiRunningItem; sh: Shared; sel: boolean; onSelect: () => void; pinned: boolean }) {
  return (
    <div role="button" tabIndex={0} aria-pressed={sel} className={'ai-sc' + (sel ? ' sel' : '') + (it.state === 'busy' ? ' hot' : '')} onClick={onSelect} onKeyDown={press(onSelect)} title={tipOf(it)}>
      <div className="ai-sc-h">
        <Logo source={it.source} /><Title it={it} pinned={pinned} />
        {!sh.host && <Host it={it} />}
        <span className="ai-st-w"><State it={it} />{it.guess && <span className="ai-guess" title="Nhiều phiên cùng thư mục: bận / rảnh đoán từ log">≈</span>}</span>
        <span className="ai-up">{it.startedAt ? uptimeShort(it.startedAt) : '—'}</span>
        <FocusBtn it={it} />
      </div>
    </div>
  )
}

interface BlockProps { pinned: string[]; g: RunGroup; by: RunGroupBy; view: View; selected: string | null; onSelect: (id: string) => void; jobs: Job[]; folded: boolean; expanded: boolean; onFold: () => void; onMore: () => void }

/** Một nhóm = MỘT khung liền: đầu nhóm, các phiên (mặc định 2), nút "+N phiên", chân Job. */
function GroupBlock({ pinned, g, by, view, selected, onSelect, jobs, folded, expanded, onFold, onMore }: BlockProps) {
  const sh: Shared = { host: sharedOf(g.items, by).host }
  const first = g.items[0]
  const lim = limitItems(g.items, expanded)
  return (
    <section className={'ai-grp' + (g.busy ? ' hot' : '')} aria-label={`${g.label}: ${g.items.length} phiên`}>
      <div className="ai-grp-h">
        <button className="ai-fold" aria-expanded={!folded} aria-label={folded ? 'Mở nhóm' : 'Thu gọn nhóm'} title={folded ? 'Mở nhóm' : 'Thu gọn nhóm'} onClick={onFold}>
          <span style={{ display: 'inline-flex', transform: folded ? 'rotate(-90deg)' : undefined }}><Icon name="down" size={13} /></span>
        </button>
        <span className="ai-gn" title={g.sub || undefined}>{by === 'dir' ? <RepoName it={first} /> : g.label}</span>
        {sh.host && <Host it={first} />}
        <span className="ai-gp">{by === 'dir' && <JobStrip jobs={jobs} />}</span>
        <Count n={g.items.length} busy={g.busy} />
      </div>
      {!folded && (
        <>
          <div className={view === 'grid' ? 'ai-grid' : 'ai-list'}>
            {lim.shown.map((it) => view === 'grid'
              ? <Card key={it.id} it={it} sh={sh} sel={selected === it.id} onSelect={() => onSelect(it.id)} pinned={isPinned(pinned, it)} />
              : <Row key={it.id} it={it} sh={sh} sel={selected === it.id} onSelect={() => onSelect(it.id)} pinned={isPinned(pinned, it)} />)}
          </div>
          {lim.canFold && (
            <button className="ai-more2" onClick={onMore}>
              {expanded ? 'Thu gọn ↑' : `+${lim.hidden} phiên${lim.hiddenBusy ? ` · ${lim.hiddenBusy} đang trả lời` : ''} ↓`}
            </button>
          )}
        </>
      )}
    </section>
  )
}

/** Phiên đã hết trong 24 giờ qua (từ log): thu gọn mặc định, chỉ để xem lại, không có thao tác. */
function History({ items }: { items: AiHistoryItem[] }) {
  const [open, setOpen] = useState(false)
  if (!items.length) return null
  return (
    <section className="ai-grp hist" aria-label="Phiên đã kết thúc gần đây">
      <button className="ai-grp-h ai-hist-h" aria-expanded={open} onClick={() => setOpen(!open)}>
        <span className="ai-fold" aria-hidden="true"><span style={{ display: 'inline-flex', transform: open ? undefined : 'rotate(-90deg)' }}><Icon name="down" size={13} /></span></span>
        <span className="ai-gn">Đã kết thúc gần đây</span>
        <span className="ai-gp">Không còn tiến trình, có hoạt động trong 24 giờ qua (từ log)</span>
        <span className="ai-cnt">{items.length} phiên</span>
      </button>
      {open && (
        <div className="ai-list">
          {items.map((it) => (
            <div key={it.source + it.session} className="ai-hr" title={[it.branch && 'Nhánh ' + it.branch, it.cwd].filter(Boolean).join('\n')}>
              <Logo source={it.source} />
              <span className="ai-ti"><span className="truncate text-fg-soft">{it.title || label(it.source) + ' · chưa có tên'}</span></span>
              <span className="truncate text-[12px] text-fg-mute"><RepoName it={it} /></span>
              <span className="text-[12px] text-fg-mute">{relTime(it.lastActive)}</span>
            </div>
          ))}
        </div>
      )}
    </section>
  )
}

/** Khối "Chạy ngầm": phiên không có cửa sổ (headless, cron, SSH, dịch vụ). Chỉ theo dõi, không có nút mở. */
function Background({ items, selected, onSelect, pinned }: { items: AiRunningItem[]; selected: string | null; onSelect: (id: string) => void; pinned: string[] }) {
  if (!items.length) return null
  return (
    <section className="ai-grp bg" aria-label="Phiên chạy ngầm">
      <div className="ai-grp-h">
        <span className="ai-gn">Chạy ngầm</span>
        <span className="ai-gp">Không có cửa sổ: lệnh headless, cron, SSH, dịch vụ. Chỉ theo dõi.</span>
        <Count n={items.length} busy={items.filter((x) => x.state === 'busy').length} />
      </div>
      <div className="ai-list">{items.map((it) => <Row key={it.id} it={it} sh={{ host: true }} sel={selected === it.id} onSelect={() => onSelect(it.id)} pinned={isPinned(pinned, it)} />)}</div>
    </section>
  )
}

const GROUPS: { id: RunGroupBy; label: string }[] = [{ id: 'dir', label: 'Nhóm: Thư mục' }, { id: 'host', label: 'Nhóm: App chủ' }, { id: 'src', label: 'Nhóm: Nguồn AI' }, { id: 'none', label: 'Không nhóm' }]
const SORTS: { id: RunSort; label: string }[] = [{ id: 'act', label: 'Xếp: Gần nhất' }, { id: 'run', label: 'Xếp: Chạy lâu nhất' }]

/** Khối "Đang chạy" ở trang AI: tìm / lọc / nhóm / sắp xếp, xem lưới hoặc danh sách, bấm phiên để mở chi tiết. */
export function AiRunPanel({ selected, onSelect, pinned }: { selected: string | null; onSelect: (id: string | null) => void; pinned: string[] }) {
  const { data, error } = useLoad(api.aiRunning, [], POLL_MS, 'aiRunning')
  const jobsData = useLoad(api.jobs, [], POLL_MS, 'aiRunningJobs').data
  const [state, setState] = usePersisted<RunState>('ai.runFilter', 'all', (v) => v === 'all' || v === 'busy' || v === 'idle')
  const [by, setBy] = usePersisted<RunGroupBy>('ai.runGroup', 'dir', (v) => v === 'dir' || v === 'host' || v === 'src' || v === 'none')
  const [sort, setSort] = usePersisted<RunSort>('ai.runSort', 'act', (v) => v === 'act' || v === 'run')
  const [view, setView] = usePersisted<View>('ai.runView', 'grid', (v) => v === 'grid' || v === 'list')
  const [q, setQ] = useState('')
  const [src, setSrc] = useState('')
  const [host, setHost] = useState('')
  const [folded, setFolded] = useState<string[]>([])
  const [more, setMore] = useState<string[]>([])
  const toggle = (set: string[], put: (v: string[]) => void, k: string) => put(set.includes(k) ? set.filter((x) => x !== k) : [...set, k])

  const all = data?.running ?? []
  const allJobs = jobsData?.jobs ?? []
  const filtered = sortRunning(filterRunning(all, { q, state, src, host }), sort, pinned)
  const { windowed, background } = splitBackground(filtered)
  const groups = groupRunning(windowed, by, pinned)
  const nBusy = all.filter((x) => x.state === 'busy').length
  const nBg = all.filter((x) => x.host.kind === 'bg').length
  const srcs = PROVIDERS.filter((p) => all.some((x) => x.source === p.id))
  const hosts = [...new Map(all.map((x) => [x.host.kind, x.host.label])).entries()]
  const pick = (id: string) => onSelect(selected === id ? null : id)

  return (
    <section className="panel" aria-label="AI đang chạy">
      <div className="pnl-h"><h2>Đang chạy</h2><span className="text-[12px] text-fg-mute">quét tiến trình mỗi 5 giây</span></div>
      {error && !data && <div className="px-3.5 py-3 text-[12.5px] text-danger">Không đọc được tiến trình: {error}</div>}
      {!data && !error && <div className="flex items-center justify-center gap-2 px-3.5 py-6 text-[12.5px] text-fg-mute"><Spinner inline />Đang quét tiến trình…</div>}
      {all.length > 0 && (
        <>
          <div className="ai-sum">
            <div><b>{all.length}</b><span>phiên đang mở</span></div>
            <div className={nBusy ? 'busy' : ''}><b>{nBusy > 0 && <i className="ai-pulse" />}{nBusy}</b><span>đang trả lời</span></div>
            <div><b>{all.length - nBusy}</b><span>rảnh</span></div>
            <div><b>{nBg}</b><span>chạy ngầm (không có cửa sổ)</span></div>
          </div>
          <div className="ai-tb">
            <input className="ai-q" type="search" placeholder="Tìm tiêu đề, repo, nhánh, PID…" aria-label="Tìm phiên" value={q} onChange={(e) => setQ(e.target.value)} />
            <Segmented<RunState> label="Lọc theo trạng thái" value={state} onChange={setState} options={[
              { id: 'all', label: 'Tất cả', count: all.length }, { id: 'busy', label: 'Đang trả lời', count: nBusy }, { id: 'idle', label: 'Chỉ rảnh', count: all.length - nBusy },
            ]} />
            {srcs.length > 1 && <select aria-label="Lọc theo nguồn" value={src} onChange={(e) => setSrc(e.target.value)}><option value="">Mọi nguồn</option>{srcs.map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}</select>}
            {hosts.length > 1 && <select aria-label="Lọc theo app chủ" value={host} onChange={(e) => setHost(e.target.value)}><option value="">Mọi app</option>{hosts.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>}
            <span className="flex-1" />
            <select aria-label="Cách nhóm" value={by} onChange={(e) => setBy(e.target.value as RunGroupBy)}>{GROUPS.map((o) => <option key={o.id} value={o.id}>{o.label}</option>)}</select>
            <select aria-label="Sắp xếp" value={sort} onChange={(e) => setSort(e.target.value as RunSort)}>{SORTS.map((o) => <option key={o.id} value={o.id}>{o.label}</option>)}</select>
            <div className="seg" role="group" aria-label="Cách xem">
              <button type="button" className={view === 'grid' ? 'on' : ''} aria-pressed={view === 'grid'} title="Lưới" aria-label="Xem dạng lưới" onClick={() => setView('grid')}><Icon name="grid" size={13} /></button>
              <button type="button" className={view === 'list' ? 'on' : ''} aria-pressed={view === 'list'} title="Danh sách" aria-label="Xem dạng danh sách" onClick={() => setView('list')}><Icon name="list" size={13} /></button>
            </div>
          </div>
          <div className="ai-body">
            {groups.map((g) => (
              <GroupBlock key={g.key} pinned={pinned} g={g} by={by} view={view} selected={selected} onSelect={pick} jobs={jobsOf(g.items[0], allJobs)}
                folded={folded.includes(g.key)} expanded={more.includes(g.key)} onFold={() => toggle(folded, setFolded, g.key)} onMore={() => toggle(more, setMore, g.key)} />
            ))}
            <Background items={background} selected={selected} onSelect={pick} pinned={pinned} />
            {!q && !src && !host && state === 'all' && <History items={data?.history ?? []} />}
            {!groups.length && !background.length && <p className="empty">Không có phiên nào khớp bộ lọc.</p>}
          </div>
          <div className="ai-legend">
            <span><i className="ai-pulse" />Đang trả lời</span>
            <span><i className="ai-idle" />Rảnh</span>
            <span><span className="ai-guess">≈</span>Đoán từ log (nhiều phiên cùng thư mục)</span>
            <span><Icon name="ext" size={12} />Đưa cửa sổ của phiên lên trước</span>
            <span>Bấm phiên để xem chi tiết</span>
          </div>
        </>
      )}
      {data && !all.length && <div className="px-3.5 py-6 text-center text-[12.5px] text-fg-mute">Không có AI nào đang chạy. Mở <span className="font-mono">claude</span>, <span className="font-mono">codex</span>… trong terminal là thấy ở đây.</div>}
    </section>
  )
}
