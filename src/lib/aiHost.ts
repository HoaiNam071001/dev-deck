import type { AiFocusResult, AiHostKind, AiRunningItem } from '../types'

/** Biểu tượng + màu nhãn app chủ (cùng bảng màu với design/desktop/v2/AIRunning-v4.html). */
export const HOST_STYLE: Record<AiHostKind, { mark: string; color: string }> = {
  vscode: { mark: 'VS', color: '#5AA9F5' },
  cursor: { mark: 'Cu', color: '#E6E6E6' },
  windsurf: { mark: 'Ws', color: '#7DD3C0' },
  jetbrains: { mark: 'JB', color: '#F78C8C' },
  wt: { mark: '>_', color: '#7DD3C0' },
  gitbash: { mark: '$', color: '#F2A65A' },
  console: { mark: '>_', color: '#A3B1C6' },
  terminal: { mark: '>_', color: '#A3B1C6' },
  bg: { mark: '·', color: '#6B7686' },
  unknown: { mark: '?', color: '#6B7686' },
}

/** Phiên có cửa sổ để thử mở không: chạy ngầm thì không; phiên chỉ thấy qua log thì thử đoán theo tên thư mục. */
export const canFocus = (it: Pick<AiRunningItem, 'host'>) => it.host.kind !== 'bg'

/** Tên app chủ kèm thư mục cho editor ("VS Code · goerp-web"): nhiều cửa sổ editor thì thư mục mới là thứ phân biệt. */
export function hostText(it: Pick<AiRunningItem, 'host' | 'repo' | 'cwd'>): string {
  const k = it.host.kind
  if (k !== 'vscode' && k !== 'cursor' && k !== 'windsurf' && k !== 'jetbrains') return it.host.label
  const dir = it.repo || it.cwd.split(/[\\/]/).filter(Boolean).pop() || ''
  return dir ? `${it.host.label} · ${dir}` : it.host.label
}

/** Chữ trên nút / tooltip. */
export function focusTip(it: Pick<AiRunningItem, 'host'>): string {
  if (it.host.kind === 'bg') return 'Chạy ngầm, không có cửa sổ để mở'
  if (it.host.kind === 'unknown') return 'Mở cửa sổ (đoán theo tên thư mục: phiên chỉ thấy qua log)'
  return 'Mở cửa sổ: đưa ' + it.host.label + ' lên trước'
}

/** Thông báo sau khi bấm "Mở cửa sổ". */
export function focusMessage(r: AiFocusResult, label: string): { kind: 'ok' | 'err'; title: string; detail?: string } {
  if (r.ok) return { kind: 'ok', title: r.guess ? 'Đã mở cửa sổ (đoán)' : 'Đã đưa cửa sổ lên trước', detail: r.guess ? 'Nhiều cửa sổ cùng tên thư mục: nếu sai, dùng Alt+Tab' : r.title }
  switch (r.reason) {
    case 'background': return { kind: 'err', title: 'Phiên chạy ngầm', detail: 'Không có cửa sổ để mở' }
    case 'no-window': return { kind: 'err', title: `Không thấy cửa sổ ${label}`, detail: 'Cửa sổ có thể đã đóng hoặc chạy bằng quyền cao hơn DevDeck' }
    case 'blocked': return { kind: 'err', title: 'Hệ điều hành không cho đưa cửa sổ lên trước', detail: 'Windows: thanh tác vụ có thể đang nhấp nháy, bấm vào đó. macOS: cấp quyền Trợ năng (Accessibility) cho DevDeck' }
    case 'unsupported': return { kind: 'err', title: 'Chưa hỗ trợ trên hệ điều hành này', detail: 'Mở cửa sổ chỉ có trên Windows và macOS' }
    case 'gone': return { kind: 'err', title: 'Phiên đã kết thúc', detail: 'Không còn trong danh sách đang chạy' }
    default: return { kind: 'err', title: 'Không mở được cửa sổ' }
  }
}
