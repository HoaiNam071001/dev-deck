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
