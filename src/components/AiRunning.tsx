import { api, useLoad } from '../api'
import { busyFirst, groupByCwd, type AiGroup } from '../lib/aiGroups'
import { Branch, Count, Logo, RepoName } from './AiBits'
import { AiRunPanel } from './AiRunPanel'
import { Chip } from './ui'

const POLL_MS = 5000
/** Số thư mục tối đa ở panel gọn (Tổng quan). */
const COMPACT_MAX = 3

/** Nhánh của thư mục: phiên đang trả lời trước, rồi phiên đầu tiên có nhánh (phiên mới mở chưa có log thì không biết nhánh). */
const groupBranch = (g: AiGroup) => (g.items.find((x) => x.state === 'busy' && x.branch) ?? g.items.find((x) => x.branch))?.branch ?? ''

/** Tổng quan: một dòng mỗi thư mục (logo các nguồn, repo, nhánh, trạng thái chung). */
function FolderLine({ g }: { g: AiGroup }) {
  const first = g.items[0]
  const main = g.items.find((x) => x.state === 'busy' && x.title) ?? g.items.find((x) => x.title)
  return (
    <div className="ai-line">
      <span className="ai-stack">{g.items.slice(0, 4).map((it) => <Logo key={it.id} source={it.source} />)}</span>
      <div className="flex min-w-0 flex-1 items-center gap-2"><span className="flex-none font-medium"><RepoName it={first} /></span><Branch name={groupBranch(g)} />{main?.title && <span className="min-w-0 truncate text-fg-mute" title={main.title}>{main.title}</span>}</div>
      <Count n={g.items.length} busy={g.busy} />
    </div>
  )
}

/** "AI đang chạy": panel gọn ở Tổng quan (`compact`) hoặc khối đầy đủ ở trang AI (lọc, nhóm, lưới / danh sách, chọn phiên để xem chi tiết). */
export function AiRunning({ compact, onMore, selected = null, onSelect, pinned = [] }: { compact?: boolean; onMore?: () => void; selected?: string | null; onSelect?: (id: string | null) => void; pinned?: string[] }) {
  if (!compact) return <AiRunPanel selected={selected} onSelect={onSelect ?? (() => undefined)} pinned={pinned} />
  return <Compact onMore={onMore} />
}

function Compact({ onMore }: { onMore?: () => void }) {
  const { data, error } = useLoad(api.aiRunning, [], POLL_MS, 'aiRunning')
  const list = data?.running ?? []
  const groups = busyFirst(groupByCwd(list))
  const busy = list.filter((x) => x.state === 'busy').length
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
