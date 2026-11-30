import { describe, expect, it } from 'vitest'
import { busyFirst, groupByCwd, runningProjects } from './aiGroups'
import type { AiRunningItem } from '../types'

const mk = (id: string, cwd: string, state: 'busy' | 'idle', guess = false): AiRunningItem =>
  ({ id, host: { kind: 'bg', label: 'Chạy ngầm', pid: 0 }, children: [], cmdShort: '', source: 'claude', pid: 1, via: 'proc', cwd, repoPath: cwd, repo: 'r', branch: 'main', session: id, state, guess, startedAt: null, lastActive: null })

describe('groupByCwd', () => {
  it('gom cùng thư mục, bỏ qua kiểu gạch và hoa thường, không gộp thư mục anh em', () => {
    const gs = groupByCwd([mk('a', 'C:\\x\\goerp-web', 'idle'), mk('b', 'c:/x/goerp-web/', 'busy', true), mk('c', 'C:\\x\\goerp-web-2', 'idle')])
    expect(gs).toHaveLength(2)
    expect(gs[0].items.map((i) => i.id)).toEqual(['a', 'b'])
    expect(gs[0].busy).toBe(1)
    expect(gs[0].guess).toBe(true)
  })
  it('busyFirst đưa nhóm đang trả lời lên đầu, giữ thứ tự cũ trong từng loại', () => {
    const gs = busyFirst(groupByCwd([mk('a', '/a', 'idle'), mk('b', '/b', 'busy'), mk('c', '/c', 'idle')]))
    expect(gs.map((g) => g.items[0].id)).toEqual(['b', 'a', 'c'])
  })
})

describe('runningProjects', () => {
  it('khớp dự án với phiên chạy ở thư mục con / repo, đếm phiên và phiên đang trả lời', () => {
    const paths = new Map([['goerp-web', 'C:/x/goerp-web'], ['goerp-web-2', 'C:/x/goerp-web-2'], ['other', 'C:/y/other']])
    const run = [mk('a', 'c:/x/goerp-web/src', 'busy'), mk('b', 'c:/x/goerp-web', 'idle')]
    const m = runningProjects(run, paths)
    expect(m.get('goerp-web')).toEqual({ n: 2, busy: 1 })
    expect(m.has('goerp-web-2')).toBe(false)
    expect(m.has('other')).toBe(false)
  })
})
