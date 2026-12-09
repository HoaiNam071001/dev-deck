import { useEffect, useRef, useState } from 'react'
import { api, useLoad } from '../api'
import { ticketKey } from '../lib/jiraKey'
import { forgetNotified } from '../lib/jiraWatch'
import { setSettingsOpen } from '../lib/notices'
import { setState, toast, useStore } from '../lib/store'
import { ConfirmDialog } from '../components/ConfirmDialog'
import { JiraAccountModal } from '../components/JiraAccountModal'
import { DetailDock, useDockMode } from '../components/DetailDock'
import { JiraPanel } from '../components/JiraPanel'
import { JiraFollows } from '../components/JiraFollows'
import { JiraNotifyModal } from '../components/JiraNotifyModal'
import { JiraPinModal } from '../components/JiraPinModal'
import { Avatar, Priority, StatusPill, TypeBadge } from '../components/JiraBits'
import { SideSlot } from '../components/Shell'
import { ErrorBanner, Icon, NavLabel, Spinner } from '../components/ui'
import { relTime } from '../lib/format'

/** Trang Jira: ticket của tôi và đã ghim kèm thay đổi, account Jira. Chỉ đọc. */
export function JiraPage() {
  const accounts = useLoad(api.jiraAccounts, [], 0, 'jiraAccounts')
  const hasAcc = (accounts.data?.length ?? 0) > 0
  const news = useLoad(async () => (hasAcc ? api.jiraNew() : { items: [], follows: [], errors: [] }), [hasAcc], 0)
  const [askWrite, setAskWrite] = useState<string | null>(null)
  const [q, setQ] = useState('')
  const [dockMode, setDockMode] = useDockMode('jira', 'panel')
  const [openKey, setOpenKey] = useState<string | null>(null)
  const [view, setView] = useState<string>('new')
  const [addFollow, setAddFollow] = useState(false)
  const [group, setGroup] = useState<'all' | 'todo' | 'doing' | 'done'>('all')
  const [sort, setSort] = useState<'updated' | 'pri'>('updated')
  const [bell, setBell] = useState(false)
  const [pinFor, setPinFor] = useState<{ key: string; initial: string[]; edit: boolean } | null>(null)
  const [notifyCfg, setNotifyCfg] = useState(false)
  const wantNotify = useStore((s) => s.openJiraNotify)
  useEffect(() => { if (wantNotify) { setNotifyCfg(true); setState({ openJiraNotify: false }) } }, [wantNotify])
  const search = useRef<HTMLInputElement>(null)
  // Phím "/" nhảy vào ô tìm (bỏ qua khi đang gõ ở ô khác)
  useEffect(() => {
    const on = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement
      if (e.key === '/' && !/^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName) && !t.isContentEditable) { e.preventDefault(); search.current?.focus() }
    }
    window.addEventListener('keydown', on)
    return () => window.removeEventListener('keydown', on)
  }, [])
  const pin = async (key: string, on: boolean) => {
    try { await api.jiraPin(key, on); news.reload() } catch (x) { toast({ kind: 'err', title: 'Không ghim được', detail: (x as Error).message }) }
  }
  const savePin = async (key: string, related: string[]) => {
    try { await api.jiraPin(key, true, related); news.reload() } catch (x) { toast({ kind: 'err', title: 'Không lưu được ghim', detail: (x as Error).message }); throw x }
  }
  const seen = async (key?: string) => {
    const marks = Object.fromEntries((news.data?.items ?? []).filter((x) => !key || x.issue.key === key).map((x) => [x.issue.key, x.issue.updated]))
    try { await api.jiraSeen(marks); forgetNotified(key); news.reload(); setState({ jiraUnread: 0 }) } catch (x) { toast({ kind: 'err', title: 'Không đánh dấu được', detail: (x as Error).message }) }
  }
  const [adding, setAdding] = useState(false)
  const all = news.data?.items ?? []
  const follows = news.data?.follows ?? []
  const unseen = all.filter((x) => x.events.length)
  const needle = q.trim().toLowerCase()
  const fol = follows.find((f) => f.id === view)
  const base = all.filter((x) => (view === 'new' ? x.events.length > 0 : view === 'mine' ? !x.pinned && !x.via.length : view === 'pinned' ? x.pinned : fol ? x.via.includes(fol.label) : true))
  const inView = base.filter((x) => !needle || `${x.issue.key} ${x.issue.summary} ${x.issue.assignee ?? ''} ${x.issue.status ?? ''} ${x.issue.sprint ?? ''}`.toLowerCase().includes(needle))
  const groupN = (g: 'todo' | 'doing' | 'done') => inView.filter((x) => x.issue.category === g).length
  const PRI_ORD: Record<string, number> = { highest: 0, high: 1, medium: 2, low: 3, lowest: 4 }
  const shown = inView.filter((x) => group === 'all' || x.issue.category === group).sort((a, b) =>
    sort === 'pri' ? (PRI_ORD[a.issue.priority.toLowerCase()] ?? 9) - (PRI_ORD[b.issue.priority.toLowerCase()] ?? 9) : b.issue.updated.localeCompare(a.issue.updated))
  const openItem = openKey ? all.find((x) => x.issue.key === openKey) : undefined
  // J / K chọn ticket kế / trước, P ghim, E đã xem (bỏ qua khi đang gõ)
  useEffect(() => {
    const on = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement
      if (e.ctrlKey || e.metaKey || e.altKey || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName) || t.isContentEditable || !shown.length || document.querySelector('dialog[open]')) return
      const i = shown.findIndex((x) => x.issue.key === openKey)
      const cur = shown[i]
      const k = e.key.toLowerCase()
      if (k === 'j' || k === 'k') { e.preventDefault(); setOpenKey(shown[Math.max(0, Math.min(shown.length - 1, i < 0 ? 0 : i + (k === 'j' ? 1 : -1)))].issue.key) }
      else if (k === 'p' && cur) { e.preventDefault(); void pin(cur.issue.key, !cur.pinned) }
      else if (k === 'e' && cur) { e.preventDefault(); void seen(cur.issue.key) }
    }
    window.addEventListener('keydown', on)
    return () => window.removeEventListener('keydown', on)
  })
  // Esc đóng chuông thông báo
  useEffect(() => {
    if (!bell) return
    const on = (e: KeyboardEvent) => { if (e.key === 'Escape') setBell(false) }
    window.addEventListener('keydown', on)
    return () => window.removeEventListener('keydown', on)
  }, [bell])
  const qKey = ticketKey(q)
  const canPin = !!qKey && !all.some((x) => x.issue.key === qKey)
  const setWrite = async (id: string, on: boolean) => {
    try { await api.setJiraWrite(id, on); accounts.reload(); toast({ kind: 'ok', title: on ? 'Đã bật thao tác ghi' : 'Đã tắt thao tác ghi' }) }
    catch (x) { toast({ kind: 'err', title: 'Không đổi được', detail: (x as Error).message }); return false }
    return true
  }
  const remove = async (id: string) => {
    try { await api.removeJiraAccount(id); accounts.reload(); toast({ kind: 'ok', title: 'Đã xóa account Jira', detail: 'Token đã bị xóa khỏi máy.' }) }
    catch (x) { toast({ kind: 'err', title: 'Không xóa được', detail: (x as Error).message }) }
  }

  const removeFollow = async (id: string) => { try { await api.jiraFollow({ action: 'remove', id }); if (view === id) setView('all'); news.reload() } catch (x) { toast({ kind: 'err', title: 'Không bỏ theo dõi được', detail: (x as Error).message }) } }
  const viewInfo: Record<string, [string, string]> = {
    new: ['Có gì mới', 'Thay đổi chưa xem trên ticket của bạn, đã ghim và đang theo dõi'],
    mine: ['Việc của tôi', 'Giao cho bạn, chưa Done'],
    pinned: ['Đã ghim', 'Ghim lưu trên máy, không ghi lên Jira'],
    all: ['Tất cả', 'Mọi ticket đang theo dõi'],
  }
  const [title, sub] = fol ? [fol.label, fol.jql] : viewInfo[view] ?? viewInfo.all
  const views = [
    ['new', 'Có gì mới', unseen.length, <span key="i" className="size-2.5 rounded-full bg-behind" />],
    ['mine', 'Việc của tôi', all.filter((x) => !x.pinned && !x.via.length).length, <span key="i" className="size-2.5 rounded-full border-[3px] border-ahead" />],
    ['pinned', 'Đã ghim', all.filter((x) => x.pinned).length, <span key="i" className="text-behind">★</span>],
    ['all', 'Tất cả', all.length, <span key="i" className="text-fg-mute">☰</span>],
  ] as const
  const row = ({ issue: i, pinned, mine, related, via, events }: (typeof all)[number]) => (
    <div key={i.key} role="listitem" className={'jtk' + (events.length ? ' unread' : '') + (openKey === i.key ? ' on' : '')} tabIndex={0} onClick={() => setOpenKey(i.key)}
      onKeyDown={(e) => { if (e.key === 'Enter' && e.target === e.currentTarget) setOpenKey(i.key) }}>
      <span className="dot" title={events.length ? 'Có thay đổi chưa xem' : undefined} />
      <TypeBadge type={i.type} />
      <span className="key">{i.key}</span>
      <span className="sum" title={i.summary}>{i.summary}</span>
      <Avatar name={i.assignee} me={mine} />
      <button className={'icon-btn ' + (pinned ? 'text-behind' : '')} aria-pressed={pinned} title={(pinned ? 'Bỏ ghim' : 'Ghim để theo dõi') + ' (P)'} aria-label={(pinned ? 'Bỏ ghim ' : 'Ghim ') + i.key} onClick={(e) => { e.stopPropagation(); void pin(i.key, !pinned) }}>{pinned ? '★' : '☆'}</button>
      <div className="meta">
        <StatusPill issue={i} />
        {events.length > 0
          ? <span><b>{events.map((e) => (e.kind === 'comment' ? '💬 ' : '') + e.text).join(' · ')}</b></span>
          : <><Priority value={i.priority} />{i.sprint && <span>{i.sprint}</span>}{via.length > 0 && <span className="via">◎ {via.join(', ')}</span>}</>}
        <span className="ml-auto flex-none">{relTime(i.updated)}</span>
      </div>
      {pinned && (
        <div className="rel" onClick={(e) => e.stopPropagation()}>
          {related.length > 0 && <span className="lb">Liên quan</span>}
          {related.map((r) => (
            <a key={r.key} className={'jrel ' + r.category} href={r.url} target="_blank" rel="noreferrer" aria-label={`${r.key}${r.summary ? ' · ' + r.summary : ''}${r.status ? ' · ' + r.status : ''}`}>
              <span className="k">{r.key}</span>
              {r.status && <span className={'jst ' + r.category}>{r.status}</span>}
              <Avatar name={r.assignee} size={16} />
              <span className="tip">
                <span className="th"><b>{r.key}</b>{r.status && <span className={'jst ' + r.category}>{r.status}</span>}</span>
                {r.summary && <span className="tt">{r.summary}</span>}
                <span className="tf"><Avatar name={r.assignee} size={18} /><span>{r.assignee || 'Chưa giao'}</span></span>
              </span>
            </a>
          ))}
          <button className="jrel-edit" title="Chọn ticket liên quan: ghim này để check cho ticket nào" onClick={() => setPinFor({ key: i.key, initial: related.map((r) => r.key), edit: true })}>{related.length ? '✎ Sửa' : '+ Liên quan'}</button>
        </div>
      )}
    </div>
  )
  const withNew = view !== 'new' && shown.some((x) => x.events.length) && shown.some((x) => !x.events.length)

  return (
    <>
    <SideSlot>
      <div className="side-group">
        <NavLabel>Xem</NavLabel>
        {views.map(([id, label, n, ic]) => <button key={id} className={'jr-ri' + (view === id ? ' on' : '')} aria-pressed={view === id} onClick={() => { setView(id); setGroup('all') }}><span className="ic">{ic}</span><span className="lb">{label}</span><span className={'n' + (id === 'new' && n ? ' hot' : '')}>{n}</span></button>)}
      </div>
      {hasAcc && (
        <div className="side-group">
          <NavLabel action={<button className="ghost flex size-[22px] items-center justify-center" aria-label="Thêm theo dõi" title="Theo dõi người / JQL" onClick={() => setAddFollow(true)}><Icon name="plus" size={13} /></button>}>Theo dõi</NavLabel>
          {follows.map((f) => {
            const mine = all.filter((x) => x.via.includes(f.label))
            const news = mine.filter((x) => x.events.length).length
            return (
              <button key={f.id} className={'jr-ri' + (view === f.id ? ' on' : '')} aria-pressed={view === f.id} title={f.jql} onClick={() => { setView(f.id); setGroup('all') }}>
                <span className="ic">{/assignee/i.test(f.jql) ? <Avatar name={f.label} size={16} /> : <span className="text-purple">#</span>}</span>
                <span className="lb">{f.label}</span>
                <span className="x" role="button" tabIndex={-1} aria-label={'Bỏ theo dõi ' + f.label} title="Bỏ theo dõi" onClick={(e) => { e.stopPropagation(); void removeFollow(f.id) }}>×</span>
                <span className={'n' + (news ? ' hot' : '')}>{news || mine.length}</span>
              </button>
            )
          })}
          {!follows.length && <span className="px-2 text-sm text-fg-mute">Chưa theo dõi ai</span>}
        </div>
      )}
      {(accounts.data ?? []).map((a) => (
        <div key={a.id} className="jr-acc">
          <div className="row">
            <span className="min-w-0 truncate text-[12.5px] font-semibold" title={`${a.kind === 'cloud' ? 'Cloud' : 'Server / DC'} · ${a.user} · …${a.tokenHint}`}>{a.name}</span>
            <span className="text-[11px] text-fg-mute">{a.kind === 'cloud' ? 'Cloud' : 'Server'}</span>
            <button className="icon-btn sm ml-auto" aria-label={'Xóa account ' + a.name} title="Xóa account và token khỏi máy" onClick={() => void remove(a.id)}><Icon name="x" size={11} /></button>
          </div>
          <small className="block truncate text-[11px] text-fg-mute">{a.user} · token …{a.tokenHint}</small>
          <div className="row"><span>Cho phép ghi</span>
            <button className="jr-switch ml-auto" role="switch" aria-checked={a.write} title="Chuyển trạng thái, comment, ghi giờ" aria-label={'Cho phép ghi cho ' + a.name} onClick={() => (a.write ? void setWrite(a.id, false) : setAskWrite(a.id))} />
          </div>
        </div>
      ))}
    </SideSlot>
    <div className="relative flex min-h-0 flex-1">
    <div className="flex min-h-0 min-w-0 flex-1 flex-col">
      <div className="jr-lh">
        <div className="flex items-center gap-2.5">
          <div className="min-w-0">
            <h1>{title}</h1>
            <div className="truncate text-[12px] text-fg-mute" title={sub}>{sub}</div>
          </div>
          <div className="relative ml-auto flex flex-none items-center gap-2">
            <button className="icon-btn jr-bell relative" style={{ width: 30, height: 30 }} aria-label="Thay đổi chưa xem" aria-expanded={bell} title="Thay đổi chưa xem" onClick={() => setBell(!bell)}>
              <Icon name="bell" size={15} />{unseen.length > 0 && <span className="cnt">{unseen.length}</span>}
            </button>
            {hasAcc && <button className="btn whitespace-nowrap" onClick={news.reload} disabled={news.loading}><Icon name="refresh" size={12} /> Làm mới</button>}
            <button className="btn whitespace-nowrap" onClick={() => setAdding(true)}>+ Thêm account</button>
            {bell && (
              <div className="absolute top-9 right-0 z-30 flex max-h-[420px] w-[340px] flex-col overflow-auto rounded-[10px] border border-border-pop bg-selected shadow-[0_16px_40px_rgba(0,0,0,.45)]" role="dialog" aria-label="Thay đổi chưa xem">
                <div className="flex items-center gap-2 border-b border-border px-3 py-2.5 text-[12.5px] font-semibold">Thông báo{unseen.length > 0 && <button className="btn sm ghost ml-auto" onClick={() => { void seen(); setBell(false) }}>Đã xem tất cả</button>}</div>
                {unseen.map(({ issue: i, events }) => (
                  <button key={i.key} className="ghost flex flex-col items-start gap-0.5 border-b border-border px-3 py-2 text-left text-[12.5px] hover:bg-active" onClick={() => { setOpenKey(i.key); setBell(false) }}>
                    <span className="font-mono text-[11.5px] text-fg-mute">{i.key} · {relTime(i.updated)}</span>
                    <span className="max-w-full truncate !text-fg-soft">{events[0].text}{events.length > 1 && <span className="text-fg-mute"> +{events.length - 1}</span>}</span>
                  </button>
                ))}
                {!unseen.length && <span className="px-3 py-2.5 text-[12.5px] text-fg-mute">Không có gì mới.</span>}
                <div className="flex flex-col gap-2 px-3 py-2.5 text-[12px]">
                  <button className="btn sm ghost self-start" onClick={() => { setBell(false); setSettingsOpen(true) }}>Cài đặt thông báo…</button>
                  <button className="btn sm ghost self-start" onClick={() => { setBell(false); setNotifyCfg(true) }}>Chọn loại thông báo…</button>
                </div>
              </div>
            )}
            {notifyCfg && <JiraNotifyModal onClose={() => setNotifyCfg(false)} onSaved={news.reload} />}
          </div>
        </div>
        {hasAcc && (
          <>
            <div className="jr-search">
              <span className="mag"><Icon name="search" size={13} /></span>
              <input ref={search} type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Tìm mã, tiêu đề, người… hoặc dán link để ghim" aria-label="Tìm ticket"
                onKeyDown={(e) => { if (e.key === 'Enter' && canPin && qKey) { setPinFor({ key: qKey, initial: [], edit: false }); setQ('') } }} />
              <span className="kbd">/</span>
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              {([['all', 'Tất cả', '', inView.length], ['todo', 'Cần làm', 'var(--fg-mute)', groupN('todo')], ['doing', 'Đang làm', 'var(--ahead)', groupN('doing')], ['done', 'Xong', 'var(--accent)', groupN('done')]] as const).map(([id, lb, c, n]) => (
                <button key={id} className={'jr-fchip' + (group === id ? ' on' : '')} aria-pressed={group === id} onClick={() => setGroup(id)}>{c && <i style={{ background: c }} />}{lb} <span className="text-fg-mute">{n}</span></button>
              ))}
              <span className="ml-auto flex items-center gap-1.5 text-[12px] text-fg-mute">Sắp xếp
                <select aria-label="Sắp xếp" value={sort} onChange={(e) => setSort(e.target.value as 'updated' | 'pri')} style={{ height: 24, fontSize: 12, padding: '0 6px' }}><option value="updated">Mới cập nhật</option><option value="pri">Ưu tiên</option></select>
              </span>
            </div>
          </>
        )}
      </div>
      {pinFor && <JiraPinModal key={pinFor.key} issueKey={pinFor.key} initial={pinFor.initial} edit={pinFor.edit} onClose={() => setPinFor(null)} onSave={(r) => savePin(pinFor.key, r)} />}
      {adding && <JiraAccountModal onClose={() => setAdding(false)} onAdded={() => accounts.reload()} />}
      {askWrite && (
        <ConfirmDialog title="Cho phép ghi lên Jira?" confirmLabel="Bật ghi" danger={false} onClose={() => setAskWrite(null)} onConfirm={async () => { const ok = await setWrite(askWrite, true); if (ok) setAskWrite(null); return ok }}>
          <p className="text-[12.5px] leading-relaxed">DevDeck sẽ được chuyển trạng thái, gửi comment và ghi giờ làm trên ticket bằng token của account này. Mỗi thao tác đều ghi vào nhật ký (không lưu nội dung comment). Token cần quyền ghi trên Jira.</p>
        </ConfirmDialog>
      )}
      <div className="jr-rows">
        {accounts.error && <ErrorBanner onRetry={accounts.reload}>{accounts.error}</ErrorBanner>}
        {accounts.data && !accounts.data.length && (
          <div className="m-[18px] flex flex-col items-center gap-3 rounded-[10px] border border-border bg-surface px-6 py-12 text-center">
            <Icon name="ticket" size={28} />
            <b className="text-[15px]">Chưa có account Jira</b>
            <p className="max-w-md text-[12.5px] leading-relaxed text-fg-mute">Thêm API token của Jira để theo dõi ticket của bạn, ticket đã ghim và nhận thông báo khi ticket đổi trạng thái hoặc có comment mới.</p>
            <button className="btn primary" onClick={() => setAdding(true)}><Icon name="plus" size={13} />Thêm account</button>
          </div>
        )}
        {hasAcc && (
          <>
            <JiraFollows accounts={accounts.data ?? []} follows={follows} onChanged={news.reload} open={addFollow} onOpen={setAddFollow} hideList />
            {news.loading && !news.data && <Spinner label="Đang tải ticket…" />}
            {news.error && <ErrorBanner onRetry={news.reload}>{news.error}</ErrorBanner>}
            {news.data?.errors.map((e) => <div key={e.accountId} className="banner err">{e.name}: {e.error}</div>)}
            {canPin && qKey && (
              <div className="mx-2 my-1.5 flex items-center gap-2.5 rounded-lg border border-dashed border-border-pop px-3 py-2.5 text-[12.5px]">📌 <span>Chưa theo dõi <span className="font-mono text-fg">{qKey}</span>.</span><button className="btn sm primary ml-auto" onClick={() => { setPinFor({ key: qKey, initial: [], edit: false }); setQ('') }}>Ghim {qKey}</button></div>
            )}
            {news.data && !shown.length && !canPin && !news.data.errors.length && (
              view === 'new' && !q
                ? <div className="jr-empty"><b>✓ Đã xem hết</b>Khi ticket đổi trạng thái, có comment mới hay đổi người nhận, chúng sẽ hiện ở đây.</div>
                : <div className="jr-empty"><b>Không có ticket nào khớp</b>Thử từ khoá khác, bỏ bộ lọc, hoặc dán link / mã ticket để ghim.</div>
            )}
            {shown.length > 0 && (
              <div role="list" aria-label="Danh sách ticket">
                {withNew
                  ? <>
                      <div className="jr-grp">Có thay đổi<span className="l" /></div>{shown.filter((x) => x.events.length).map(row)}
                      <div className="jr-grp">Còn lại<span className="l" /></div>{shown.filter((x) => !x.events.length).map(row)}
                    </>
                  : <>
                      {view === 'new' && <div className="jr-grp">{shown.length} ticket có thay đổi<span className="l" /><button className="btn sm ghost" onClick={() => void seen()}>✓ Đã xem tất cả</button></div>}
                      {shown.map(row)}
                    </>}
              </div>
            )}
          </>
        )}
      </div>
    </div>
    {openItem && (
      <DetailDock pageKey="jira" mode={dockMode} open onClose={() => setOpenKey(null)} label={'Chi tiết ' + openItem.issue.key} minW={380} maxW={720} defW={420}>
        <JiraPanel key={openItem.issue.key} issue={openItem.issue} events={openItem.events} pinned={openItem.pinned} mine={openItem.mine} via={openItem.via} onPin={() => void pin(openItem.issue.key, !openItem.pinned)} onSeen={() => void seen(openItem.issue.key)} onClose={() => setOpenKey(null)} dock={{ mode: dockMode, onMode: setDockMode }} />
      </DetailDock>
    )}
    </div>
    </>
  )
}
