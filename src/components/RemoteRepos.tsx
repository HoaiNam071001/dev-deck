import { useMemo } from 'react'
import { api, useLoad } from '../api'
import { relTime } from '../lib/format'
import { usePersisted } from '../lib/persist'
import { OWNER_GROUPS } from '../lib/remoteGroups'
import type { RemoteAccount, RemoteRepo, RepoOwner } from '../types'
import { ProviderTag, safeUrl } from './RemoteBits'
import { Chip, ErrorBanner, Icon, Segmented, Select, Spinner } from './ui'

type OwnerFilter = 'all' | RepoOwner
type Sort = 'updated' | 'name' | 'stars'
type View = 'list' | 'grid'
const OWNER_FILTERS: OwnerFilter[] = ['all', 'mine', 'org', 'other']
const SORTS: Sort[] = ['updated', 'name', 'stars']
const SORT_LABEL: Record<Sort, string> = { updated: 'Mới cập nhật', name: 'Tên', stars: 'Sao' }
const OWNER_LABEL: Record<RepoOwner, string> = { mine: 'Của tôi', org: 'Tổ chức', other: 'Của người khác' }

/** Lọc + sắp xếp danh sách repo (thuần, để test). */
export function filterRepos(list: RemoteRepo[], owner: OwnerFilter, q: string, sort: Sort): RemoteRepo[] {
  const needle = q.trim().toLowerCase()
  const out = list.filter((r) => (owner === 'all' || r.owner === owner) && (!needle || `${r.project} ${r.description} ${r.language ?? ''}`.toLowerCase().includes(needle)))
  const by: Record<Sort, (a: RemoteRepo, b: RemoteRepo) => number> = {
    updated: (a, b) => String(b.updatedAt ?? '').localeCompare(String(a.updatedAt ?? '')),
    name: (a, b) => a.project.localeCompare(b.project),
    stars: (a, b) => b.stars - a.stars,
  }
  return out.sort((a, b) => by[sort](a, b) || a.project.localeCompare(b.project))
}

/** Danh sách repo / project của account như trang Repositories của GitHub: lọc theo chủ sở hữu, tìm, sắp xếp; bấm một dòng để xem MR / PR của repo đó. */
export function RemoteRepos({ account, accounts, onPick }: { account: string; accounts: RemoteAccount[]; onPick: (projectKey: string) => void }) {
  const d = useLoad(() => api.remoteRepos(account), [account], 0, `repos:${account}`)
  const [owner, setOwner] = usePersisted<OwnerFilter>('remotes.repos.owner', 'all', (v) => OWNER_FILTERS.includes(v as OwnerFilter))
  const [sort, setSort] = usePersisted<Sort>('remotes.repos.sort', 'updated', (v) => SORTS.includes(v as Sort))
  const [view, setView] = usePersisted<View>('remotes.repos.view', 'list', (v) => v === 'list' || v === 'grid')
  const [q, setQ] = usePersisted<string>('remotes.repos.q', '', (v) => typeof v === 'string')
  const items = d.data?.items ?? []
  const counts = useMemo(() => ({ all: items.length, mine: items.filter((r) => r.owner === 'mine').length, org: items.filter((r) => r.owner === 'org').length, other: items.filter((r) => r.owner === 'other').length }), [items])
  const shown = useMemo(() => filterRepos(items, owner, q, sort), [items, owner, q, sort])
  const grid = view === 'grid'
  const accName = (id: string) => accounts.find((a) => a.id === id)?.name ?? id

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <input type="search" className="!h-[30px] min-w-[220px] flex-1" placeholder="Tìm repository…" aria-label="Tìm repository" value={q} onChange={(e) => setQ(e.target.value)} />
        <Segmented<OwnerFilter> label="Chủ sở hữu" value={owner} onChange={setOwner}
          options={[{ id: 'all', label: 'Tất cả', count: counts.all }, ...OWNER_GROUPS.map((g) => ({ id: g.id as OwnerFilter, label: OWNER_LABEL[g.id], count: counts[g.id] }))]} />
        <Select<Sort> label="Sắp xếp" prefix="Sắp xếp" value={sort} onChange={setSort} options={SORTS.map((s) => ({ id: s, label: SORT_LABEL[s] }))} />
        <Segmented<View> label="Kiểu hiển thị" value={view} onChange={setView} options={[{ id: 'list', label: 'Danh sách' }, { id: 'grid', label: 'Lưới' }]} />
        <button className="btn sm" onClick={d.reload} title="Tải lại danh sách"><Icon name="refresh" size={13} /></button>
      </div>
      {d.loading && !d.data && <Spinner label="Đang tải danh sách repository…" />}
      {d.error && <ErrorBanner onRetry={d.reload}>{d.error}</ErrorBanner>}
      {(d.data?.errors ?? []).map((e) => <div key={e.accountId} className="banner err" role="alert">{e.name}: {e.error}</div>)}
      {d.data && shown.length === 0 && <div className="text-fg-mute">Không có repository nào khớp.</div>}
      <ul className={grid ? 'grid grid-cols-[repeat(auto-fill,minmax(300px,1fr))] gap-3' : 'flex flex-col divide-y divide-border rounded-[7px] border border-border'} aria-label="Repositories">
        {shown.map((r) => {
          const key = `${r.accountId}|${r.project}`
          const href = safeUrl(r.url)
          return (
            <li key={key} className={grid ? 'flex items-start gap-3 rounded-[7px] border border-border bg-surface px-3 py-2.5' : 'flex items-start gap-3 px-3 py-2.5'}>
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <button className="link truncate text-[14px] font-semibold" title="Xem MR / PR của repo này" onClick={() => onPick(key)}>{r.project}</button>
                  <Chip tone="muted">{r.private ? 'Riêng tư' : 'Công khai'}</Chip>
                  <Chip tone={r.owner === 'mine' ? 'ok' : r.owner === 'org' ? 'info' : 'muted'} title={r.ownerName}>{OWNER_LABEL[r.owner]}</Chip>
                  {r.fork && <Chip tone="muted">Fork</Chip>}
                  {r.local && <Chip tone="ok" title={r.local.path}>Đã clone</Chip>}
                </div>
                {r.description && <div className={'mt-0.5 text-[12px] text-fg-mute ' + (grid ? 'line-clamp-2' : 'truncate')} title={r.description}>{r.description}</div>}
                <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[12px] text-fg-mute">
                  {accounts.length > 1 && <span>{accName(r.accountId)}</span>}
                  <ProviderTag provider={r.provider} />
                  {r.language && <span>{r.language}</span>}
                  {r.stars > 0 && <span className="mono">★ {r.stars}</span>}
                  {r.updatedAt && <span title={r.updatedAt}>Cập nhật {relTime(r.updatedAt)}</span>}
                </div>
              </div>
              {href && <a className="btn sm flex-none" href={href} target="_blank" rel="noopener noreferrer">Mở</a>}
            </li>
          )
        })}
      </ul>
    </div>
  )
}
