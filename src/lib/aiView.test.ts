import { describe, expect, it } from 'vitest'
import { filterRunning, groupRunning, limitItems, pinKey, sharedOf, sortRunning, splitBackground, tokensOf } from './aiView'
import type { AiHost, AiRunningItem, UsageRow } from '../types'

const H = (kind: AiHost['kind']): AiHost => ({ kind, label: kind === 'vscode' ? 'VS Code' : kind === 'bg' ? 'Chạy ngầm' : 'Windows Terminal', pid: 1 })
const mk = (id: string, o: Partial<AiRunningItem> = {}): AiRunningItem => ({
  id, host: H('vscode'), children: [], cmdShort: '', source: 'claude', pid: 1, via: 'proc', cwd: 'C:/w/shop', repoPath: 'C:/w/shop', repo: 'shop', branch: 'main', session: id,
  title: 'Phiên ' + id, state: 'idle', guess: false, startedAt: null, lastActive: null, ...o,
})
const NONE = { q: '', state: 'all' as const, src: '', host: '' }

describe('filterRunning', () => {
  const l = [mk('a', { state: 'busy', title: 'Sửa giỏ hàng' }), mk('b', { source: 'codex', host: H('wt'), branch: 'fix/x' }), mk('c', { host: H('bg'), pid: 4242 })]
  it('lọc theo trạng thái, nguồn, app chủ', () => {
    expect(filterRunning(l, { ...NONE, state: 'busy' }).map((x) => x.id)).toEqual(['a'])
    expect(filterRunning(l, { ...NONE, src: 'codex' }).map((x) => x.id)).toEqual(['b'])
    expect(filterRunning(l, { ...NONE, host: 'bg' }).map((x) => x.id)).toEqual(['c'])
  })
  it('tìm theo tiêu đề, nhánh, PID, không phân biệt hoa thường', () => {
    expect(filterRunning(l, { ...NONE, q: 'GIỎ' }).map((x) => x.id)).toEqual(['a'])
    expect(filterRunning(l, { ...NONE, q: 'fix/x' }).map((x) => x.id)).toEqual(['b'])
    expect(filterRunning(l, { ...NONE, q: '4242' }).map((x) => x.id)).toEqual(['c'])
    expect(filterRunning(l, { ...NONE, q: 'không có' })).toEqual([])
  })
})

describe('sortRunning', () => {
  it('act: bận trước, rồi mới hoạt động gần đây', () => {
    const l = [mk('old', { lastActive: '2026-01-01T00:00:00Z' }), mk('busy', { state: 'busy', lastActive: '2025-01-01T00:00:00Z' }), mk('new', { lastActive: '2026-06-01T00:00:00Z' })]
    expect(sortRunning(l, 'act').map((x) => x.id)).toEqual(['busy', 'new', 'old'])
  })
  it('run: mở lâu nhất trước, không rõ giờ mở thì cuối; không đổi mảng gốc', () => {
    const l = [mk('x'), mk('young', { startedAt: '2026-06-01T00:00:00Z' }), mk('elder', { startedAt: '2026-01-01T00:00:00Z' })]
    expect(sortRunning(l, 'run').map((x) => x.id)).toEqual(['elder', 'young', 'x'])
    expect(l[0].id).toBe('x')
  })
})

describe('groupRunning / splitBackground', () => {
  const l = [mk('a'), mk('b', { cwd: 'C:/w/api', repo: 'api', state: 'busy' }), mk('c', { host: H('wt') }), mk('d', { host: H('bg'), repo: '', cwd: 'C:/tools/scan' })]
  it('gom theo thư mục, nhóm có phiên bận lên trước, tên là repo hoặc thư mục cuối', () => {
    const g = groupRunning(l, 'dir')
    expect(g.map((x) => [x.label, x.items.length, x.busy])).toEqual([['api', 1, 1], ['shop', 2, 0], ['scan', 1, 0]])
  })
  it('gom theo app chủ, nguồn, hoặc không gom', () => {
    expect(groupRunning(l, 'host').map((x) => x.label).sort()).toEqual(['Chạy ngầm', 'VS Code', 'Windows Terminal'])
    expect(groupRunning(l, 'src').map((x) => x.label)).toEqual(['Claude'])
    expect(groupRunning(l, 'none')).toHaveLength(1)
    expect(groupRunning([], 'none')).toEqual([])
  })
  it('phiên chạy ngầm tách riêng', () => {
    const s = splitBackground(l)
    expect(s.windowed).toHaveLength(3)
    expect(s.background.map((x) => x.id)).toEqual(['d'])
  })
})

describe('sharedOf', () => {
  it('chỉ khi gom theo thư mục: app chủ / nhánh giống nhau thì ghi một lần ở đầu nhóm', () => {
    expect(sharedOf([mk('a'), mk('b')], 'dir')).toEqual({ host: true, br: true })
    expect(sharedOf([mk('a'), mk('b', { host: H('wt') })], 'dir')).toEqual({ host: false, br: true })
    expect(sharedOf([mk('a'), mk('b', { branch: 'dev' })], 'dir')).toEqual({ host: true, br: false })
    expect(sharedOf([mk('a', { branch: '' })], 'dir')).toEqual({ host: true, br: false })
    expect(sharedOf([mk('a'), mk('b')], 'host')).toEqual({ host: false, br: false })
  })
})

describe('limitItems', () => {
  const l = ['a', 'b', 'c', 'd', 'e'].map((i) => mk(i, i === 'e' ? { state: 'busy' } : {}))
  it('mặc định 2 phiên, báo số phiên ẩn và số đang trả lời trong đó', () => {
    const r = limitItems(l, false)
    expect(r.shown.map((x) => x.id)).toEqual(['a', 'b'])
    expect([r.hidden, r.hiddenBusy, r.canFold]).toEqual([3, 1, true])
  })
  it('mở rộng thì hiện hết nhưng vẫn cho thu gọn; nhóm nhỏ không có nút', () => {
    expect(limitItems(l, true)).toMatchObject({ hidden: 0, canFold: true })
    expect(limitItems(l.slice(0, 2), false)).toMatchObject({ hidden: 0, canFold: false })
    expect(limitItems([], false).shown).toEqual([])
  })
})

describe('tokensOf', () => {
  const row = (session: string, o: Partial<UsageRow> = {}): UsageRow =>
    ({ provider: 'claude', t: '2026-01-01T00:00:00Z', project: 'p', model: 'm1', input: 10, output: 5, cacheWrite: 1, cacheRead: 2, session, ...o } as UsageRow)
  it('cộng theo phiên và nguồn, null khi chưa có log', () => {
    const r = tokensOf({ source: 'claude', session: 's1' }, [row('s1'), row('s1', { model: 'm2' }), row('s2'), row('s1', { provider: 'codex' })])
    expect(r).toMatchObject({ input: 20, output: 10, msgs: 2, models: ['m1', 'm2'] })
    expect(tokensOf({ source: 'claude', session: 'zz' }, [row('s1')])).toBeNull()
    expect(tokensOf({ source: 'claude', session: '' }, [row('')])).toBeNull()
  })
})

describe('ghim phiên', () => {
  const a = mk('a', { session: 'sa', lastActive: '2026-06-01T00:00:00Z' }), b = mk('b', { session: 'sb', lastActive: '2025-01-01T00:00:00Z' }), c = mk('c', { session: '', cwd: 'C:/w/other', repo: 'other' })
  it('pinKey: nguồn + id phiên, rỗng khi chưa có id', () => {
    expect(pinKey(a)).toBe('claude:sa')
    expect(pinKey(c)).toBe('')
  })
  it('phiên ghim lên đầu dù cũ hơn; phiên chưa có id không bao giờ coi là đã ghim', () => {
    expect(sortRunning([a, b, c], 'act', ['claude:sb']).map((x) => x.id)).toEqual(['b', 'a', 'c'])
    expect(sortRunning([a, b, c], 'act', ['claude:']).map((x) => x.id)).toEqual(['a', 'b', 'c'])
    expect(sortRunning([a, b], 'run', ['claude:sb'])[0].id).toBe('b')
  })
  it('nhóm có phiên ghim lên trước nhóm đang trả lời', () => {
    const busy = mk('busy', { state: 'busy', cwd: 'C:/w/hot', repo: 'hot', session: 'sh' })
    expect(groupRunning([busy, c, b], 'dir').map((g) => g.label)).toEqual(['hot', 'other', 'shop'])
    expect(groupRunning([busy, c, b], 'dir', ['claude:sb']).map((g) => g.label)).toEqual(['shop', 'hot', 'other'])
  })
})
