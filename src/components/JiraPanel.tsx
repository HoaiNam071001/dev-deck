import { useState } from 'react'
import { api, useLoad } from '../api'
import { branchName, DEFAULT_BRANCH_TEMPLATE } from '../lib/jiraBranch'
import { usePersisted } from '../lib/persist'
import { suggestTransition } from '../lib/jiraSuggest'
import { fmtDuration, parseDuration } from '../lib/jiraTime'
import { navigate } from '../lib/router'
import { openRemoteCr } from '../lib/remoteWatch'
import { setState, toast } from '../lib/store'
import type { JiraEvent, JiraIssue } from '../types'
import { DockButtons, type DockMode } from './DetailDock'
import { Modal } from './Modal'
import { Icon } from './ui'
import { relTime } from '../lib/format'
import { Avatar, Priority, StatusPill, TypeBadge } from './JiraBits'

const safeUrl = (u: string) => /^https?:\/\//i.test(u) ? u : undefined

export function JiraPanel({ issue, onClose, dock, events, onSeen, pinned, via, onPin, mine }: {
  issue: JiraIssue; onClose: () => void
  /** Có = hiện trong khung `DetailDock` (không bọc Modal), chia tab */
  dock?: { mode: DockMode; onMode: (m: DockMode) => void }
  /** Thay đổi chưa xem của ticket (chỉ dùng ở khung dock) */
  events?: JiraEvent[]; onSeen?: () => void
  pinned?: boolean; via?: string[]; onPin?: () => void
  /** Ticket giao cho tôi: avatar nổi */
  mine?: boolean
}) {
  const [tab, setTab] = useState<'changes' | 'info' | 'continue' | 'update'>(events?.length ? 'changes' : 'info')
  const icon = { status: '⇄', comment: '💬', assignee: '👤', priority: '!', sprint: '⏱' }
  const panes = (
    <>
        {tab === 'changes' && (events?.length
          ? <>
              <div className="jr-seenbar"><span className="size-2 rounded-full bg-fg" /><span>{events.length} thay đổi chưa xem</span>{onSeen && <button className="btn sm" onClick={onSeen}>✓ Đánh dấu đã xem <span className="kbd">E</span></button>}</div>
              <div>{events.map((e, n) => <div key={n} className="jr-ev"><span className="ic">{icon[e.kind]}</span><div>{e.text}<span className="newtag">MỚI</span></div></div>)}</div>
            </>
          : <div className="jr-empty !py-8"><b>Không có thay đổi chưa xem</b>DevDeck ghi lại thay đổi từ lúc ticket được theo dõi.</div>)}
        {tab === 'info' && (
          <>
            <dl className="jr-kv">
              <dt>Trạng thái</dt><dd><StatusPill issue={issue} /></dd>
              <dt>Người nhận</dt><dd><Avatar name={issue.assignee} />{issue.assignee || 'Chưa giao'}</dd>
              <dt>Ưu tiên</dt><dd>{issue.priority ? <Priority value={issue.priority} /> : '—'}</dd>
              <dt>Loại</dt><dd><TypeBadge type={issue.type} />{issue.type}</dd>
              <dt>Sprint</dt><dd>{issue.sprint || '—'}</dd>
              {!!via?.length && <><dt>Theo dõi vì</dt><dd><span className="text-purple">◎ {via.join(', ')}</span></dd></>}
            </dl>
            <div className="flex flex-col gap-2 rounded-lg border border-border bg-surface p-3"><h5 className="m-0 text-[12px] font-semibold text-fg-soft">Mô tả</h5><div className="whitespace-pre-wrap text-[12.5px] leading-relaxed text-fg-soft">{issue.description || 'Không có mô tả.'}</div></div>
          </>
        )}
        {tab === 'continue' && <JiraContinue issue={issue} onDone={onClose} />}
        {tab === 'update' && <JiraWrite issue={issue} />}
    </>
  )
  if (dock) {
    const tabs = [['changes', 'Thay đổi'], ['info', 'Chi tiết'], ['continue', 'Làm tiếp'], ['update', 'Cập nhật']] as const
    return (
      <>
        <div className="jr-dh">
          <div className="k">
            <TypeBadge type={issue.type} /><span className="font-mono text-[12.5px] text-fg-soft">{issue.key}</span>
            <div className="r">
              {onPin && <button className={'icon-btn sm ' + (pinned ? 'text-behind' : '')} aria-pressed={pinned} title={(pinned ? 'Bỏ ghim' : 'Ghim') + ' (P)'} aria-label={pinned ? 'Bỏ ghim' : 'Ghim'} onClick={onPin}>{pinned ? '★' : '☆'}</button>}
              <button className="icon-btn sm" title="Chép mã" aria-label="Chép mã ticket" onClick={() => { void navigator.clipboard?.writeText(issue.key); toast({ kind: 'ok', title: 'Đã chép ' + issue.key }) }}><Icon name="copy" size={13} /></button>
              {safeUrl(issue.url) && <a className="icon-btn sm" href={safeUrl(issue.url)} target="_blank" rel="noreferrer noopener" title="Mở trong Jira" aria-label="Mở trong Jira">↗</a>}
              <DockButtons mode={dock.mode} onMode={dock.onMode} onClose={onClose} />
            </div>
          </div>
          <h2>{issue.summary}</h2>
          <div className="jr-facts">
            <StatusPill issue={issue} /><Avatar name={issue.assignee} /><span>{issue.assignee || 'Chưa giao'}</span>
            {issue.priority && <><span className="opacity-40">·</span><Priority value={issue.priority} /></>}
            {issue.sprint && <><span className="opacity-40">·</span><span>{issue.sprint}</span></>}
          </div>
        </div>
        <div role="tablist" className="jr-tabs">
          {tabs.map(([id, label]) => (
            <button key={id} role="tab" aria-selected={tab === id} onClick={() => setTab(id)} className={'jr-tab' + (tab === id ? ' on' : '')}>
              {label}{id === 'changes' && !!events?.length && <em>{events.length}</em>}
            </button>
          ))}
        </div>
        <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-auto px-4 pt-3.5 pb-[18px]">
          {panes}
        </div>
        <div className="jr-foot"><span>Cập nhật {relTime(issue.updated)}</span><span className="ml-auto"><span className="kbd">P</span> ghim</span><span><span className="kbd">E</span> đã xem</span></div>
      </>
    )
  }
  const mtabs = (events ? [['changes', 'Thay đổi'], ['info', 'Chi tiết'], ['continue', 'Làm tiếp'], ['update', 'Cập nhật']] : [['info', 'Chi tiết'], ['continue', 'Làm tiếp'], ['update', 'Cập nhật']]) as readonly (readonly [typeof tab, string])[]
  return (
    <Modal size="lg" onClose={onClose} titleId="jira-title" header={
      <span className="flex min-w-0 items-center gap-2">
        <TypeBadge type={issue.type} /><span className="mono flex-none text-[12.5px] text-fg-soft" id="jira-title">{issue.key}</span>
        <span className="ml-auto flex flex-none items-center gap-0.5">
          {onPin && <button className={'icon-btn sm ' + (pinned ? 'text-behind' : '')} aria-pressed={pinned} title={pinned ? 'Bỏ ghim' : 'Ghim'} aria-label={pinned ? 'Bỏ ghim' : 'Ghim'} onClick={onPin}>{pinned ? '★' : '☆'}</button>}
          <button className="icon-btn sm" title="Chép mã" aria-label="Chép mã ticket" onClick={() => { void navigator.clipboard?.writeText(issue.key); toast({ kind: 'ok', title: 'Đã chép ' + issue.key }) }}><Icon name="copy" size={13} /></button>
          {safeUrl(issue.url) && <a className="icon-btn sm" href={safeUrl(issue.url)} target="_blank" rel="noreferrer noopener" title="Mở trong Jira" aria-label="Mở trong Jira">↗</a>}
        </span>
      </span>
    }>
      <div className="flex h-full min-h-0 flex-col">
        <div className="flex-none px-4 pt-3">
          <h2 className="jr-mtitle" title={issue.summary}>{issue.summary}</h2>
          <div className="jr-facts mt-2">
            <StatusPill issue={issue} /><Avatar name={issue.assignee} me={mine} /><span>{issue.assignee || 'Chưa giao'}</span>
            {issue.priority && <><span className="opacity-40">·</span><Priority value={issue.priority} /></>}
            {issue.sprint && <><span className="opacity-40">·</span><span>{issue.sprint}</span></>}
          </div>
          <div role="tablist" className="jr-tabs !px-0">
            {mtabs.map(([id, label]) => (
              <button key={id} role="tab" aria-selected={tab === id} onClick={() => setTab(id)} className={'jr-tab' + (tab === id ? ' on' : '')}>
                {label}{id === 'changes' && !!events?.length && <em>{events.length}</em>}
              </button>
            ))}
          </div>
        </div>
        <div className="grid min-h-0 flex-1 grid-cols-[minmax(0,1fr)_240px]">
          <div className="flex min-h-0 min-w-0 flex-col gap-3 overflow-auto px-4 py-3.5">{panes}</div>
          <aside className="flex min-h-0 flex-col gap-3 overflow-auto border-l border-border bg-surface-2 px-3.5 py-3.5">
            <h6 className="m-0 text-[10.5px] font-semibold uppercase tracking-wider text-fg-mute">Thông tin</h6>
            <dl className="jr-kv !grid-cols-[78px_1fr]">
              <dt>Trạng thái</dt><dd><StatusPill issue={issue} /></dd>
              <dt>Người nhận</dt><dd><Avatar name={issue.assignee} me={mine} />{issue.assignee || 'Chưa giao'}</dd>
              <dt>Ưu tiên</dt><dd>{issue.priority ? <Priority value={issue.priority} /> : '—'}</dd>
              <dt>Loại</dt><dd><TypeBadge type={issue.type} />{issue.type}</dd>
              <dt>Sprint</dt><dd>{issue.sprint || '—'}</dd>
            </dl>
          </aside>
        </div>
        <div className="jr-foot"><span>Cập nhật {relTime(issue.updated)}</span></div>
      </div>
    </Modal>
  )
}

/** "Làm tiếp": nhánh local và MR / PR đã nối với ticket; chưa có nhánh thì tạo từ ticket. */
function JiraContinue({ issue, onDone }: { issue: JiraIssue; onDone: () => void }) {
  const links = useLoad(() => api.jiraLinks(issue.key), [issue.key], 0)
  const crs = useLoad(async () => {
    if (!(await api.remoteAccounts()).length) return []
    const [a, b] = await Promise.all([api.changeRequests('all', 'mine', 'opened'), api.changeRequests('all', 'review', 'opened')])
    const re = new RegExp(`(^|[^A-Za-z0-9])${issue.key}(?!\\d)`, 'i')
    const seen = new Map(a.items.concat(b.items).filter((c) => re.test(c.title) || re.test(c.source)).map((c) => [c.key, c]))
    return [...seen.values()]
  }, [issue.key], 0)
  const [tpl, setTpl] = usePersisted<string>('devdeck.jira.branchTemplate', DEFAULT_BRANCH_TEMPLATE, (v) => typeof v === 'string')
  const [typed, setTyped] = useState<string | null>(null)
  const name = typed ?? branchName(issue, tpl)
  const setName = setTyped
  const [repo, setRepo] = useState('')
  const [busy, setBusy] = useState(false)
  const repos = links.data ?? []
  const pick = repo || (repos[0]?.path ?? '')
  const have = repos.flatMap((r) => r.branches.map((b) => ({ path: r.path, repo: r.name, branch: b })))

  const open = (path: string) => { setState({ selected: path, wantTab: 'branches' }); navigate('/git'); onDone() }
  const create = async () => {
    if (!pick) return
    setBusy(true)
    try {
      await api.action(pick, 'createBranch', { name: name.trim() })
      toast({ kind: 'ok', title: 'Đã tạo nhánh', detail: name.trim() })
      open(pick)
    } catch (e) { toast({ kind: 'err', title: 'Không tạo được nhánh', detail: (e as Error).message }) }
    setBusy(false)
  }
  return (
    <div className="flex flex-col gap-2 border-t border-border pt-2 text-[12.5px]">
      <span className="font-semibold">Làm tiếp</span>
      {links.loading && !links.data && <span className="text-fg-mute">Đang tìm nhánh…</span>}
      {have.map((h) => <button key={h.path + h.branch} className="btn sm justify-start" onClick={() => open(h.path)} title={h.path}><span className="font-mono">{h.branch}</span><span className="text-fg-mute"> · {h.repo}</span></button>)}
      {(crs.data ?? []).map((c) => <button key={c.key} className="btn sm justify-start" onClick={() => { openRemoteCr(c.key); onDone() }}>{c.project} · {c.title}</button>)}
      {!have.length && !links.loading && (
        <div className="flex flex-col gap-1.5">
          <span className="text-fg-mute">Chưa có nhánh local cho ticket này.</span>
          {repos.length > 0
            ? <>
                <select value={pick} onChange={(e) => setRepo(e.target.value)} aria-label="Repo tạo nhánh">{repos.map((r) => <option key={r.path} value={r.path}>{r.name}{r.suggested ? ' (cùng project)' : ''}</option>)}</select>
                <input className="mono" value={name} onChange={(e) => setName(e.target.value)} aria-label="Tên nhánh" spellCheck={false} />
                <label className="flex items-center gap-2 text-[11.5px] text-fg-mute">Mẫu
                  <input className="mono min-w-0 flex-1" value={tpl} onChange={(e) => { setTpl(e.target.value); setTyped(null) }} aria-label="Mẫu tên nhánh" title="Dùng {type} {key} {slug}; áp dụng cho mọi ticket" spellCheck={false} />
                </label>
                <button className="btn primary self-start" disabled={busy || !name.trim()} onClick={() => void create()}>Tạo nhánh và mở</button>
              </>
            : <span className="text-fg-mute">Chưa quét repo nào; thêm thư mục repo ở trang Git rồi quay lại.</span>}
        </div>
      )}
    </div>
  )
}

/** Chuyển trạng thái, comment, ghi thời gian: chỉ hiện khi account của ticket đã bật ghi. */
function JiraWrite({ issue }: { issue: JiraIssue }) {
  const acc = useLoad(api.jiraAccounts, [], 0, 'jiraAccounts').data?.find((a) => a.id === issue.accountId)
  const trans = useLoad(() => (acc?.write ? api.jiraTransitions(issue.key, issue.accountId) : Promise.resolve([])), [acc?.write, issue.key], 0)
  const crStates = useLoad(async () => {
    if (!acc?.write || !(await api.remoteAccounts()).length) return []
    const re = new RegExp(`(^|[^A-Za-z0-9])${issue.key}(?!\\d)`, 'i')
    const [o, m] = await Promise.all([api.changeRequests('all', 'mine', 'opened'), api.changeRequests('all', 'mine', 'merged')])
    return o.items.concat(m.items).filter((c) => re.test(c.title) || re.test(c.source)).map((c) => c.state as string)
  }, [acc?.write, issue.key], 0).data ?? []
  const sug = suggestTransition(trans.data ?? [], issue.status, crStates)
  const [tid, setTid] = useState('')
  const [text, setText] = useState('')
  const [dur, setDur] = useState('')
  const [busy, setBusy] = useState(false)
  if (!acc) return null
  if (!acc.write) return <div className="border-t border-border pt-2 text-[12px] text-fg-mute">Account này đang chỉ đọc. Bật "cho phép ghi" ở trang Jira để chuyển trạng thái, comment, ghi thời gian.</div>
  const wt = useLoad(() => api.jiraWorktime(issue.key), [issue.key], 0).data
  const secs = parseDuration(dur)
  const run = async (label: string, body: Parameters<typeof api.jiraAct>[0], done?: () => void) => {
    setBusy(true)
    try { await api.jiraAct(body); toast({ kind: 'ok', title: label, detail: issue.key }); done?.() }
    catch (e) { toast({ kind: 'err', title: 'Không thực hiện được', detail: (e as Error).message }) }
    setBusy(false)
  }
  const t = (trans.data ?? []).find((x) => x.id === tid)
  return (
    <div className="flex flex-col gap-2 border-t border-border pt-2 text-[12.5px]">
      <span className="font-semibold">Cập nhật ticket</span>
      {sug && (
        <div className="flex items-center gap-2 rounded-md border border-primary/35 bg-primary/10 px-2.5 py-1.5">
          <span className="min-w-0 flex-1">{sug.reason}: chuyển sang <b>{sug.transition.to || sug.transition.name}</b>?</span>
          <button className="btn sm" disabled={busy} onClick={() => void run('Đã chuyển trạng thái', { action: 'transition', key: issue.key, account: issue.accountId, transitionId: sug.transition.id })}>Chuyển</button>
        </div>
      )}
      <div className="flex items-center gap-2">
        <select value={tid} onChange={(e) => setTid(e.target.value)} aria-label="Chuyển trạng thái" className="min-w-0 flex-1">
          <option value="">Chuyển trạng thái…</option>
          {(trans.data ?? []).map((x) => <option key={x.id} value={x.id}>{x.name}{x.to && x.to !== x.name ? ` → ${x.to}` : ''}</option>)}
        </select>
        <button className="btn sm" disabled={busy || !t} onClick={() => void run('Đã chuyển trạng thái', { action: 'transition', key: issue.key, account: issue.accountId, transitionId: tid }, () => setTid(''))}>Chuyển</button>
      </div>
      <textarea value={text} onChange={(e) => setText(e.target.value)} rows={3} placeholder="Viết comment…" aria-label="Comment" maxLength={20000} />
      <div className="flex items-center gap-2">
        <button className="btn sm" disabled={busy || !text.trim()} onClick={() => void run('Đã gửi comment', { action: 'comment', key: issue.key, account: issue.accountId, body: text }, () => setText(''))}>Gửi comment</button>
        {wt && wt.seconds > 0 && <button className="btn sm ml-auto" title={`Ước lượng từ ${wt.commits} commit của bạn trên nhánh ticket (${wt.sessions} phiên làm việc); sửa lại nếu không đúng`} onClick={() => setDur(fmtDuration(wt.seconds))}>Gợi ý {fmtDuration(wt.seconds)}</button>}
        <input className={'mono w-24 ' + (wt && wt.seconds > 0 ? '' : 'ml-auto')} value={dur} onChange={(e) => setDur(e.target.value)} placeholder="1h30m" aria-label="Thời gian làm" spellCheck={false} />
        <button className="btn sm" disabled={busy || secs === null} title={secs === null ? 'Nhập dạng 1h30m, 45m, 2h (1 phút – 24 giờ)' : undefined} onClick={() => void run('Đã ghi thời gian', { action: 'worklog', key: issue.key, account: issue.accountId, seconds: secs! }, () => setDur(''))}>Ghi giờ</button>
      </div>
    </div>
  )
}
