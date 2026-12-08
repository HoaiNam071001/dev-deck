import { useEffect, useMemo, useState } from 'react'
import { api, useLoad } from '../api'
import { AiCompare } from '../components/AiCompare'
import { AiNotifyPanel } from '../components/AiNotifyPanel'
import { AiRunning } from '../components/AiRunning'
import { jobsOf } from '../components/AiBits'
import { AiSessionDetail } from '../components/AiSessionDetail'
import { DetailDock, useDockMode } from '../components/DetailDock'
import { RefreshInfo, useRefreshMs } from '../components/RefreshInfo'
import { SideSlot, StatusSlot } from '../components/Shell'
import { GroupChart, TypeLegend } from '../components/GroupChart'
import { StackedChart } from '../components/StackedChart'
import { UsageWindows } from '../components/UsageWindows'
import { ErrorBanner, Icon, Kpi, KpiStrip, NavLabel, Segmented, ShareBar, Spinner } from '../components/ui'
import { ShortNum } from '../components/ShortNum'
import { dayKey, fmt, relTime } from '../lib/format'
import { baseName } from '../lib/repo'
import { setState, useStore } from '../lib/store'
import { downloadCsv } from '../lib/csv'
import { usePersisted } from '../lib/persist'
import { groupByCwd, runningProjects } from '../lib/aiGroups'
import { pinKey } from '../lib/aiView'
import { buckets, byBranch, bySession, filterRows, granOf, group, KEYS, topSeries, PROVIDERS, providerOf, sum, totalOf, type Totals } from '../lib/usage'

const RANGES = [
  { id: 'h1', label: '1h', name: '1 giờ qua' }, { id: 'h6', label: '6h', name: '6 giờ qua' }, { id: 'h24', label: '24h', name: '24 giờ qua' },
  { id: '1', label: 'Hôm nay', name: 'Hôm nay' }, { id: '7', label: '7 ngày', name: '7 ngày qua' }, { id: '30', label: '30 ngày', name: '30 ngày qua' },
  { id: '0', label: 'Tất cả', name: 'Toàn bộ' },
]


/** Màu theo phần của dòng so với dòng lớn nhất: xanh ít → cam nhiều → đỏ chiếm phần lớn. */
const heat = (r: number) => (r >= 0.85 ? 'var(--danger)' : r >= 0.5 ? 'var(--behind)' : r >= 0.15 ? 'var(--accent)' : 'var(--fg-mute)')

function GroupTable({ title, label, rows, render, dot, tip, extra }: { extra?: { label: string; of: (k: string) => string }; tip?: (k: string) => string | undefined; title: string; label: string; rows: (Totals & { k: string })[]; render: (k: string) => string; dot?: (k: string) => string | undefined }) {
  const max = Math.max(1, ...rows.map(totalOf))
  return (
    <section className="panel">
      <h2 className="panel-h">{title}</h2>
      <table className="tbl">
        <thead><tr><th scope="col">{label}</th>{extra && <th scope="col">{extra.label}</th>}<th scope="col">Tin</th><th scope="col">In / Out</th><th scope="col">Cache</th><th scope="col" className="w-total">Tổng</th></tr></thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.k}>
              <td title={tip?.(r.k) ?? r.k}>{dot?.(r.k) && <i className="pdot" style={{ background: dot(r.k) }} />}{render(r.k)}</td>
              {extra && <td className="muted">{extra.of(r.k)}</td>}
              <td className="muted">{fmt(r.msgs)}</td>
              <td>{<ShortNum n={r.input} />} / {<ShortNum n={r.output} />}</td>
              <td>{<ShortNum n={r.cacheRead + r.cacheWrite} />}</td>
              <td><span className="total-cell"><ShareBar pct={(totalOf(r) / max) * 100} color={heat((totalOf(r) / max))} /><span style={{ color: heat(totalOf(r) / max) }}>{<ShortNum n={totalOf(r)} />}</span></span></td>
            </tr>
          ))}
          {!rows.length && <tr><td colSpan={extra ? 6 : 5} className="empty">Không có dữ liệu</td></tr>}
        </tbody>
      </table>
    </section>
  )
}

export function TokenPage() {
  const [ms, sec, setSec] = useRefreshMs('ai', 30)
  const { data, error, loading, reload, at, ms: tookMs } = useLoad(api.usage, [], ms, 'usage')
  const [range, setRange] = usePersisted<string>('ai.range', '1', (v) => typeof v === 'string' && RANGES.some((r) => r.id === v))
  const [gran, setGran] = usePersisted<number>('ai.gran', 0, (v) => typeof v === 'number')
  const [tab, setTab] = usePersisted<'chart' | 'compare' | 'detail' | 'running'>('ai.tab', 'chart', (v) => v === 'chart' || v === 'compare' || v === 'detail' || v === 'running')
  const [view, setView] = usePersisted<'chart' | 'table'>('ai.detailView', 'chart', (v) => v === 'chart' || v === 'table')
  const [stack, setStack] = usePersisted<'type' | 'provider' | 'project' | 'line'>('ai.stack', 'type', (v) => v === 'type' || v === 'provider' || v === 'project' || v === 'line')
  const [project, setProject] = usePersisted<string>('ai.project', '', (v) => typeof v === 'string')
  const [quotaRefresh, setQuotaRefresh] = useState(0)
  const [provider, setProvider] = usePersisted<string>('ai.provider', '', (v) => typeof v === 'string')
  const [notifyOpen, setNotifyOpen] = useState(false)
  const wantNotify = useStore((s) => s.openAiNotify)
  useEffect(() => { if (wantNotify) { setNotifyOpen(true); setState({ openAiNotify: false }) } }, [wantNotify])
  const [branch, setBranch] = useState('')   // lọc theo nhánh, chỉ khi đã chọn dự án; không nhớ giữa các lần mở
  const [onlyRunning, setOnlyRunning] = usePersisted<boolean>('ai.onlyRunning', false, (v) => typeof v === 'boolean')
  const running = useLoad(api.aiRunning, [], 5000, 'aiRunning').data?.running
  // Phiên đang xem chi tiết ở tab Đang chạy (khung bên phải hoặc cửa sổ nổi, như trang Job)
  const [selRun, setSelRun] = useState<string | null>(null)
  const [pinnedRuns, setPinnedRuns] = usePersisted<string[]>('ai.pinned', [], (v) => Array.isArray(v) && v.every((x) => typeof x === 'string'))
  const togglePin = (k: string) => k && setPinnedRuns((p) => (p.includes(k) ? p.filter((x) => x !== k) : [k, ...p]))
  const [dockMode, setDockMode] = useDockMode('ai', 'panel')
  const selItem = tab === 'running' ? running?.find((x) => x.id === selRun) : undefined
  const runJobs = useLoad(async () => (selItem ? api.jobs() : null), [!!selItem], 5000, 'aiRunDetailJobs').data?.jobs ?? []
  const sources = useLoad(api.usageSources, [], ms, 'usageSources').data ?? []

  const all = data ?? []
  const projects = useMemo(() => [...new Set(all.map((r) => r.project))].sort(), [all])
  const projPath = useMemo(() => { const m = new Map<string, string>(); for (const r of all) if (r.projectPath && !m.has(r.project)) m.set(r.project, r.projectPath); return m }, [all])
  const runMap = useMemo(() => runningProjects(running ?? [], projPath), [running, projPath])
  // Số cho viên "live" ở header và số trên tab Đang chạy
  const runN = running?.length ?? 0
  const busyN = running?.filter((x) => x.state === 'busy').length ?? 0
  const runDirs = useMemo(() => groupByCwd(running ?? []).length, [running])
  const shownProjects = onlyRunning ? projects.filter((p) => runMap.has(p)) : projects
  // Đổi nhà cung cấp mà dự án đang chọn không có ở đó thì bỏ lọc dự án
  useEffect(() => { if (project && data && !data.some((r) => r.project === project && (!provider || r.provider === provider))) setProject('') }, [provider, project, data])
  const inRange = useMemo(() => filterRows(all, range, '', provider), [all, range, provider])
  const projTotals = useMemo(() => new Map(group(inRange, (r) => r.project).map((g) => [g.k, totalOf(g)])), [inRange])
  const inProject = useMemo(() => (project ? inRange.filter((r) => r.project === project) : inRange), [inRange, project])
  const branchList = useMemo(() => (project ? group(inProject, (r) => r.branch ?? '').sort((a, b) => totalOf(b) - totalOf(a)) : []), [inProject, project])
  useEffect(() => { if (branch && (!project || !branchList.some((b) => b.k === branch))) setBranch('') }, [project, branchList, branch])
  const rows = useMemo(() => (project && branch !== '' ? inProject.filter((r) => (r.branch ?? '') === branch) : inProject), [inProject, project, branch])
  const s = useMemo(() => sum(rows), [rows])
  // Tab So sánh tự chọn kỳ nên không theo khoảng thời gian ở trên; vẫn theo nhà cung cấp / dự án / nhánh
  const cmpRows = useMemo(() => (tab === 'compare' ? all.filter((r) => (!provider || r.provider === provider) && (!project || r.project === project) && (!project || branch === '' || (r.branch ?? '') === branch)) : []), [all, tab, provider, project, branch])
  const g = granOf(gran, range)
  const [hiddenSeries, setHiddenSeries] = useState<string[]>([])
  const projSeries = useMemo(() => (stack === 'project' || stack === 'line' ? topSeries(rows) : []), [rows, stack])
  const series = useMemo(
    () => (stack === 'project' || stack === 'line' ? buckets(rows, g, (r) => r.project, new Set(projSeries.map((s) => s.k))) : buckets(rows, g)),
    [rows, g, stack, projSeries],
  )
  const byTotal = (a: Totals, b: Totals) => totalOf(b) - totalOf(a)
  const byModel = useMemo(() => group(rows, (r) => r.model).sort(byTotal), [rows])
  const byProject = useMemo(() => group(rows, (r) => r.project).sort(byTotal), [rows])
  const byProvider = useMemo(() => group(rows, (r) => r.provider as string).sort(byTotal), [rows])
  const modelProvider = useMemo(() => new Map(rows.map((r) => [r.model, r.provider as string])), [rows])
  const storeRepos = useStore((st) => st.repos)
  const loadedRepos = useLoad(async () => (storeRepos.length || tab !== 'detail' ? null : api.repos()), [tab, storeRepos.length], 0, 'aiRepos').data
  const repoPaths = useMemo(() => (storeRepos.length ? storeRepos : loadedRepos?.repos ?? []).map((r) => r.path), [storeRepos, loadedRepos])
  const branchRows = useMemo(() => (tab === 'detail' ? byBranch(rows, repoPaths) : []), [rows, repoPaths, tab])
  const branchInfo = useMemo(() => new Map(branchRows.map((b) => [b.repo + '\0' + b.branch, b])), [branchRows])
  const branchGroups = useMemo(() => branchRows.map((b) => ({ ...b, k: b.repo + '\0' + b.branch })).sort(byTotal), [branchRows])
  const sessionRows = useMemo(() => (tab === 'detail' ? bySession(rows).sort(byTotal).slice(0, 20) : []), [rows, tab])
  const knownRepos = useMemo(() => new Map((storeRepos.length ? storeRepos : loadedRepos?.repos ?? []).map((r) => [r.path, r.branches])), [storeRepos, loadedRepos])
  const branchLabel = (k: string) => {
    const [repo, br] = k.split('\0')
    const gone = !!br && !!repo && !!knownRepos.get(repo)?.length && !knownRepos.get(repo)!.includes(br)
    return (repo ? baseName(repo) : 'ngoài repo') + ' · ' + (br || 'không rõ nhánh') + (gone ? ' (không còn)' : '')
  }
  const hasData = (id: string) => sources.find((s) => s.id === id)?.rows ? true : all.some((r) => r.provider === id)

  const total = totalOf(s)
  const hitBase = s.cacheRead + s.cacheWrite + s.input
  const hit = hitBase ? s.cacheRead / hitBase : 0

  // So với hôm qua (cùng khoảng giờ đã trôi qua trong ngày), chỉ khi xem "Hôm nay"
  const delta = useMemo(() => {
    if (range !== '1') return null
    const now = new Date()
    const y0 = new Date(new Date().setHours(0, 0, 0, 0) - 864e5)
    const yNow = new Date(now.getTime() - 864e5)
    const yRows = all.filter((r) => { const t = new Date(r.t); return t >= y0 && t <= yNow && (!project || r.project === project) && (!provider || r.provider === provider) })
    const yTotal = totalOf(sum(yRows))
    return yTotal ? (total - yTotal) / yTotal : null
  }, [all, range, project, provider, total])

  const exportCsv = () => {
    const stamp = dayKey(new Date())
    const num = (t: Totals) => [t.input, t.output, t.cacheWrite, t.cacheRead, totalOf(t), t.msgs]
    if (tab === 'detail') {
      const head = ['Nhóm', 'Tên', 'Input', 'Output', 'Cache ghi', 'Cache đọc', 'Tổng', 'Tin nhắn']
      const body = [
        ...byProvider.map((r) => ['Nhà cung cấp', providerOf(r.k)?.label ?? r.k, ...num(r)]),
        ...byModel.map((r) => ['Model', r.k, ...num(r)]),
        ...byProject.map((r) => ['Dự án', r.k, ...num(r)]),
        ...branchGroups.map((r) => ['Nhánh', branchLabel(r.k), ...num(r)]),
        ...sessionRows.map((r) => ['Phiên', `${r.session} (${r.project}${r.branches.length ? ' · ' + r.branches.join(', ') : ''})`, ...num(r)]),
      ]
      downloadCsv(`ai-token-chi-tiet-${stamp}.csv`, [head, ...body])
      return
    }
    const cols = stack === 'project' || stack === 'line' ? projSeries : []
    const head = ['Thời điểm', 'Input', 'Output', 'Cache ghi', 'Cache đọc', 'Tổng', 'Tin nhắn', ...cols.map((c) => 'Dự án: ' + c.label)]
    const body = series.map((x) => [`${dayKey(new Date(x.b))} ${x.time}`, ...num(x), ...cols.map((c) => x.bySeries[c.k] ?? 0)])
    downloadCsv(`ai-token-${stamp}.csv`, [head, ...body])
  }

  const rangeName = RANGES.find((r) => r.id === range)!.name

  return (
    <>
      <SideSlot>
        <div className="side-group">
          <NavLabel>Dự án</NavLabel>
          <button className={'nav-item' + (onlyRunning ? ' on' : '')} aria-pressed={onlyRunning} title="Chỉ hiện dự án đang có AI chạy trên máy" onClick={() => setOnlyRunning(!onlyRunning)}>
            <span className="flex items-center gap-1.5"><i className="ai-pulse" />Đang chạy</span><span className="nav-n">{runMap.size}</span>
          </button>
          <button className={'nav-item' + (!project ? ' on' : '')} aria-pressed={!project} onClick={() => setProject('')}>
            Mọi dự án<span className="nav-n">{<ShortNum n={totalOf(sum(inRange))} />}</span>
          </button>
          {onlyRunning && !shownProjects.length && <span className="px-2 text-sm text-fg-mute">Không dự án nào đang có AI chạy</span>}
          {shownProjects.map((p) => (
            <button key={p} className={'nav-item' + (project === p ? ' on' : '')} aria-pressed={project === p} title={projPath.get(p) ?? p} onClick={() => setProject(p)}>
              <span className="flex min-w-0 items-center gap-1.5">{runMap.has(p) && <i className={runMap.get(p)!.busy ? 'ai-pulse flex-none' : 'ai-idle flex-none'} title={runMap.get(p)!.n + ' phiên đang chạy'} />}<span className="truncate">{p}</span></span><span className="nav-n">{<ShortNum n={projTotals.get(p) ?? 0} />}</span>
            </button>
          ))}
        </div>
        {project && branchList.length > 1 && (
          <div className="side-group">
            <NavLabel>Nhánh</NavLabel>
            <button className={'nav-item' + (!branch ? ' on' : '')} aria-pressed={!branch} onClick={() => setBranch('')}>
              Mọi nhánh<span className="nav-n">{<ShortNum n={totalOf(sum(inProject))} />}</span>
            </button>
            {branchList.filter((b) => b.k).map((b) => (
              <button key={b.k} className={'nav-item' + (branch === b.k ? ' on' : '')} aria-pressed={branch === b.k} title={b.k} onClick={() => setBranch(b.k)}>
                <span className="truncate font-mono">{b.k}</span><span className="nav-n">{<ShortNum n={totalOf(b)} />}</span>
              </button>
            ))}
          </div>
        )}
        <div className="side-foot">
          <span className="text-[10.5px] font-semibold uppercase tracking-[.07em]">Nguồn log</span>
          {(sources.length ? sources : PROVIDERS.map((p) => ({ id: p.id, label: p.label, root: '', found: false, files: 0, rows: 0 }))).map((s) => (
            <span key={s.id} className="src" title={s.found ? `${s.root}
${s.files} file · ${s.rows} tin` : `Chưa thấy log${s.root ? ' tại ' + s.root : ''}`} style={{ opacity: s.found ? 1 : 0.5 }}>
              <i className="pdot" style={{ background: providerOf(s.id)?.color }} />{s.label}<span className="mono ml-auto text-[11px] text-fg-mute">{s.found ? fmt(s.rows) : 'chưa có'}</span>
            </span>
          ))}
        </div>
      </SideSlot>
      <StatusSlot>
        <span className="sb-item"><span className={'dot ' + (error ? 'bad' : loading ? 'busy' : 'ok')} />{error ? 'Lỗi đọc log' : 'Log'}</span>
        <span>{fmt(all.length)} tin · {projects.length} dự án</span>
        <RefreshInfo at={at} ms={tookMs} loading={loading} sec={sec} onSec={setSec} />
      </StatusSlot>

      <div className="relative flex min-h-0 flex-1">
      <div className="page min-w-0">
        <header className="page-h">
          <div className="flex min-w-0 flex-col gap-px">
            <div className="flex min-w-0 items-center gap-3">
              <h1>Token AI</h1>
              {runN > 0 && (
                <button type="button" className={'ai-live' + (busyN ? '' : ' quiet')} onClick={() => setTab('running')}
                  title={`${runN} phiên AI trong ${runDirs} thư mục${busyN ? `, ${busyN} đang trả lời` : ', đều rảnh'} · bấm để xem`}>
                  <i className={busyN ? 'ai-pulse' : 'ai-idle'} /><b>{runN}</b>{busyN ? 'AI đang chạy' : 'AI đang mở'}
                  <span className="sep" /><span className={busyN ? 'text-accent' : ''}>{busyN ? `${busyN} đang trả lời` : 'đều rảnh'}</span>
                </button>
              )}
            </div>
            <span className="truncate text-[12px] text-fg-mute">{rangeName} · {project || 'mọi dự án'}</span>
          </div>
          <div className="page-tools">
            <select aria-label="Nhà cung cấp" value={provider} onChange={(e) => setProvider(e.target.value as typeof provider)}>
              {[{ id: '', label: 'Mọi nhà cung cấp' }, ...PROVIDERS.filter((p) => hasData(p.id) || provider === p.id).map((p) => ({ id: p.id as string, label: p.label }))].map((o) => <option key={o.id} value={o.id}>{o.label}</option>)}
            </select>
            <button className="icon-btn" aria-label="Thông báo khi AI xong" title="Thông báo khi AI chạy xong" onClick={() => setNotifyOpen(true)}><Icon name="bell" size={15} /></button>
            <button className="icon-btn" aria-label="Xuất CSV" title={tab === 'detail' ? 'Xuất CSV (bảng chi tiết)' : 'Xuất CSV (theo thời gian)'} onClick={exportCsv} disabled={!series.length}><Icon name="download" size={15} /></button>
            <button className="icon-btn" aria-label="Tải lại" title="Tải lại" onClick={() => { reload(); setQuotaRefresh((n) => n + 1) }} disabled={loading}><Icon name="refresh" size={15} spin={loading} /></button>
          </div>
        </header>

        {notifyOpen && <AiNotifyPanel onClose={() => setNotifyOpen(false)} />}
        {error && <ErrorBanner onRetry={reload}>Không đọc được dữ liệu: {error}</ErrorBanner>}

        <div className="flex flex-wrap items-center gap-2">
          {(tab === 'chart' || tab === 'detail') && <Segmented label="Khoảng thời gian" value={range} onChange={setRange} options={RANGES.map(({ id, label }) => ({ id, label }))} />}
          <span className="ml-auto"><Segmented label="Mục xem" value={tab} onChange={setTab}
            options={[{ id: 'chart', label: 'Tổng quan' }, { id: 'compare', label: 'So sánh' }, {
              id: 'running', title: runN ? `${busyN} đang trả lời / ${runN} phiên` : undefined,
              label: <>Đang chạy{runN > 0 && <span className={'ai-tabn' + (busyN ? '' : ' quiet')}>{busyN > 0 && <i className="ai-pulse" />}{busyN ? `${busyN}/${runN}` : runN}</span>}</>,
            }, { id: 'detail', label: 'Chi tiết', count: byProvider.length + byModel.length + byProject.length }]} /></span>
        </div>

        {tab === 'running' && <AiRunning selected={selRun} onSelect={setSelRun} pinned={pinnedRuns} />}

        {(tab === 'chart' || tab === 'detail') && <UsageWindows provider={provider} refresh={quotaRefresh} rows={provider ? all.filter((r) => r.provider === provider) : all} />}

        {tab !== 'running' && loading && !data && <Spinner label="Đang đọc log token…" />}

        {data && tab === 'chart' && <>
        <KpiStrip label="Chỉ số">
          <Kpi label="Tổng token" value={<ShortNum n={total} />}
            sub={delta === null ? `${fmt(total)} token` : <><span style={{ color: delta > 0 ? 'var(--behind)' : 'var(--accent)' }}>{delta > 0 ? '▲' : '▼'} {Math.abs(delta * 100).toFixed(0)}%</span> so với hôm qua</>} />
          <Kpi label="Input + Output" value={<ShortNum n={s.input + s.output} />} sub={<><span style={{ color: 'var(--series-input)' }}>in</span> <ShortNum n={s.input} /> · <span style={{ color: 'var(--series-output)' }}>out</span> <ShortNum n={s.output} /></>} />
          <Kpi label="Cache" value={<ShortNum n={s.cacheRead + s.cacheWrite} />} sub={<>đọc <ShortNum n={s.cacheRead} /> · ghi <ShortNum n={s.cacheWrite} /></>} />
          <Kpi label="Tỉ lệ cache đọc" value={(hit * 100).toFixed(1) + '%'} valueColor="var(--accent)"><ShareBar pct={hit * 100} color="var(--accent)" /></Kpi>
          <Kpi label="Tin nhắn" value={fmt(s.msgs)} sub="phản hồi của model" />
        </KpiStrip>

        <section className="panel pad">
          <div className="panel-bar flex-wrap gap-x-4 gap-y-2">
            <h2>Token theo {g >= 1440 ? 'ngày' : g === 60 ? 'giờ' : g + ' phút'}</h2>
            <div className="legend mr-auto">{(stack === 'project' || stack === 'line' ? projSeries : stack === 'provider' ? PROVIDERS.map((p) => ({ k: p.id, label: p.label, color: p.color })) : KEYS).map(({ k, label, color }) => stack === 'line'
              ? <button key={k} type="button" className="ghost" aria-pressed={!hiddenSeries.includes(k)} title="Bấm để ẩn / hiện đường" style={{ opacity: hiddenSeries.includes(k) ? 0.4 : 1 }} onClick={() => setHiddenSeries((h) => (h.includes(k) ? h.filter((x) => x !== k) : [...h, k]))}><i style={{ background: color }} />{label}</button>
              : <span key={k}><i style={{ background: color }} />{label}</span>)}</div>
            <div className="flex items-center gap-2">
              <select value={gran} onChange={(e) => setGran(Number(e.target.value))} aria-label="Độ chi tiết" style={{ height: 30 }}>
                <option value="0">Tự động</option><option value="1">1 phút</option><option value="5">5 phút</option>
                <option value="15">15 phút</option><option value="60">Theo giờ</option><option value="1440">Theo ngày</option>
              </select>
              <Segmented label="Chia biểu đồ theo" value={stack} onChange={setStack}
                options={[{ id: 'type', label: 'Loại token' }, { id: 'provider', label: 'Nhà cung cấp' }, { id: 'project', label: 'Dự án' }, { id: 'line', label: 'Theo repo' }]} />
            </div>
          </div>
          <StackedChart data={series} g={g} by={stack} series={stack === 'line' ? projSeries.filter((x) => !hiddenSeries.includes(x.k)) : projSeries} />
        </section>
        </>}

        {data && tab === 'compare' && <AiCompare rows={cmpRows} />}

        {data && tab === 'detail' && <>
        <div className="flex flex-wrap items-center gap-3">
          {view === 'chart' && <TypeLegend />}
          <span className="ml-auto"><Segmented label="Kiểu hiển thị" value={view} onChange={setView} options={[{ id: 'chart', label: 'Biểu đồ' }, { id: 'table', label: 'Bảng' }]} /></span>
        </div>
        {(() => {
          const sessKey = (x: { provider: string; session: string }) => x.provider + '\0' + x.session
          const sess = (k: string) => sessionRows.find((y) => sessKey(y) === k)
          const sessRows = sessionRows.map((x) => ({ ...x, k: sessKey(x) }))
          const sessLabel = (k: string) => { const x = sess(k); return x ? `${x.project} · ${x.branches.join(', ') || 'không rõ nhánh'}` : k }
          const sessTip = (k: string) => { const x = sess(k); return x ? `${x.session}
${x.models.join(', ')}` : k }
          const sessDot = (k: string) => providerOf(k.split('\0')[0])?.color
          const branchSub = (k: string) => { const b = branchInfo.get(k); return b ? `${b.sessions} phiên · ${relTime(b.last)}` : '' }
          const sessSub = (k: string) => { const x = sess(k); return x ? 'bắt đầu ' + relTime(x.start) : '' }
          const modelDot = (k: string) => providerOf(modelProvider.get(k) ?? '')?.color
          const provLabel = (k: string) => providerOf(k)?.label ?? k
          return view === 'chart' ? <>
            <div className="two">
              <GroupChart title="Theo nhà cung cấp" rows={byProvider} render={provLabel} dot={(k) => providerOf(k)?.color} />
              <GroupChart title="Theo model" rows={byModel} render={(k) => k} dot={modelDot} />
            </div>
            <div className="two">
              <GroupChart title="Theo dự án" rows={byProject} render={(k) => k} tip={(k) => projPath.get(k)} />
              <GroupChart title="Theo nhánh" rows={branchGroups} render={branchLabel} tip={(k) => k.split('\0')[0]} sub={branchSub} />
            </div>
            <GroupChart title="Phiên ngốn nhiều nhất (20)" rows={sessRows} render={sessLabel} tip={sessTip} dot={sessDot} sub={sessSub} />
          </> : <>
            <div className="two">
              <GroupTable title="Theo nhà cung cấp" label="Nhà cung cấp" rows={byProvider} render={provLabel} dot={(k) => providerOf(k)?.color} />
              <GroupTable title="Theo model" label="Model" rows={byModel} render={(k) => k} dot={modelDot} />
            </div>
            <div className="two">
              <GroupTable title="Theo dự án" label="Dự án" rows={byProject} render={(k) => k} tip={(k) => projPath.get(k)} />
              <GroupTable title="Theo nhánh" label="Repo · nhánh" rows={branchGroups} render={branchLabel} tip={(k) => k.split('\0')[0]}
                extra={{ label: 'Phiên · lần cuối', of: (k) => { const b = branchInfo.get(k); return b ? `${b.sessions} · ${relTime(b.last)}` : '' } }} />
            </div>
            <div className="two">
              <GroupTable title="Phiên ngốn nhiều nhất (20)" label="Phiên" rows={sessRows} render={sessLabel} tip={sessTip} dot={sessDot}
                extra={{ label: 'Bắt đầu', of: (k) => { const x = sess(k); return x ? relTime(x.start) : '' } }} />
            </div>
          </>
        })()}
        <p className="muted px-1">Số liệu theo nhánh chỉ gồm Claude Code và Codex (Gemini, Antigravity không ghi nhánh → "không rõ nhánh").</p>
        </>}
      </div>
      {selItem && (
        <DetailDock pageKey="ai" mode={dockMode} open onClose={() => setSelRun(null)} label={'Chi tiết phiên ' + (selItem.title || selItem.repo)} minW={360} maxW={640} defW={420}>
          <AiSessionDetail key={selItem.id} it={selItem} jobs={jobsOf(selItem, runJobs)} dock={{ mode: dockMode, onMode: setDockMode }} onClose={() => setSelRun(null)} pinned={pinnedRuns.includes(pinKey(selItem))} onPin={() => togglePin(pinKey(selItem))} />
        </DetailDock>
      )}
      </div>
    </>
  )
}
