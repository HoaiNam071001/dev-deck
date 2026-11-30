import type { AiRunningItem } from '../types'

export interface AiGroup { key: string; items: AiRunningItem[]; busy: number; guess: boolean }

const normCwd = (p: string) => p.replace(/[\\/]+/g, '/').replace(/\/$/, '').toLowerCase()

/** Gom phiên AI theo thư mục đang đứng (khóa chính xác, không gộp thư mục anh em). Giữ thứ tự xuất hiện đầu tiên. */
export function groupByCwd(list: AiRunningItem[]): AiGroup[] {
  const map = new Map<string, AiGroup>()
  for (const it of list) {
    const key = normCwd(it.cwd || it.repoPath) || it.id
    let g = map.get(key)
    if (!g) { g = { key, items: [], busy: 0, guess: false }; map.set(key, g) }
    g.items.push(it)
    if (it.state === 'busy') g.busy++
    if (it.guess) g.guess = true
  }
  return [...map.values()]
}

/** Nhóm có phiên đang trả lời lên trước (sắp ổn định). */
export const busyFirst = (gs: AiGroup[]): AiGroup[] => [...gs].sort((a, b) => Number(b.busy > 0) - Number(a.busy > 0))

export interface RunningProject { n: number; busy: number }

const underOrSame = (child: string, parent: string) => !!parent && (child === parent || child.startsWith(parent + '/'))

/** Dự án (tên trong log token) nào đang có phiên AI chạy: khớp thư mục phiên / repo với `projectPath` của dự án. */
export function runningProjects(running: AiRunningItem[], projPath: Map<string, string>): Map<string, RunningProject> {
  const out = new Map<string, RunningProject>()
  for (const [name, path] of projPath) {
    const p = normCwd(path)
    for (const it of running) {
      const cwd = normCwd(it.cwd), repo = normCwd(it.repoPath)
      if (underOrSame(cwd, p) || underOrSame(p, repo) || (repo && repo === p)) {
        const cur = out.get(name) ?? { n: 0, busy: 0 }
        cur.n++
        if (it.state === 'busy') cur.busy++
        out.set(name, cur)
      }
    }
  }
  return out
}
