import { useSyncExternalStore } from 'react'
import type { ChangeRequest, RepoSummary } from '../types'
import { isDirty, isOut } from './repo'

/** `onOpen`: bấm vào thông báo thì làm việc này (vd mở MR / PR liên quan) rồi đóng toast. */
export interface Toast { id: number; kind: 'ok' | 'err'; level?: 'info' | 'ok' | 'warn' | 'err'; tab?: string; title: string; detail?: string; onOpen?: () => void; at?: number }

interface State {
  repos: RepoSummary[]
  scannedAt: string | null
  scanMs: number | null
  scanning: boolean
  /** Số repo cần chú ý (có thay đổi hoặc lệch remote), hiện ở thanh bên */
  attention: number
  /** Số thread review mới trên MR / PR từ lần mở tab Remotes gần nhất, hiện ở thanh bên */
  remoteUnread: number
  jiraUnread: number
  openAiNotify: boolean // palette xin mở panel Thông báo ở trang AI
  openJiraNotify: boolean // palette xin mở cấu hình thông báo ở trang Jira
  /** MR / PR đang chờ tôi review (không tính draft) và số đã quá ngưỡng đỏ */
  reviewQueue: { waiting: number; late: number }
  /** MR / PR của tôi + chờ tôi review từ lần poll Remotes gần nhất (Tổng quan đọc, không gọi mạng thêm) */
  crs: ChangeRequest[]
  selected: string | null
  /** Tăng sau mỗi thao tác ghi để danh sách và khung chi tiết tải lại */
  rev: number
  palette: boolean
  toasts: Toast[]
  pinned: string[]
  /** Lệnh chờ trang Git xử lý khi mở (từ bảng lệnh / phím tắt ở trang khác) */
  pending: 'rescan' | 'fetchAll' | 'pullAll' | 'cleanup' | null
  wantTab: string | null // palette xin mở một tab của chi tiết repo
  /** Khóa MR / PR cần mở chi tiết khi vào trang Remotes (từ thông báo); trang Remotes nhận rồi xóa */
  openRemote: string | null
}

const loadPinned = (): string[] => {
  try { const v = JSON.parse(localStorage.getItem('git.pinned') || '[]'); return Array.isArray(v) ? v.filter((x) => typeof x === 'string') : [] } catch { return [] }
}

let state: State = { repos: [], scannedAt: null, scanMs: null, scanning: false, attention: 0, remoteUnread: 0, jiraUnread: 0, openAiNotify: false, openJiraNotify: false, reviewQueue: { waiting: 0, late: 0 }, crs: [], selected: null, rev: 0, palette: false, toasts: [], pinned: loadPinned(), pending: null, wantTab: null, openRemote: null }
const subs = new Set<() => void>()

export const getState = () => state
export function setState(patch: Partial<State>) {
  state = { ...state, ...patch }
  subs.forEach((f) => f())
}
export function useStore<T>(sel: (s: State) => T): T {
  return useSyncExternalStore((cb) => { subs.add(cb); return () => { subs.delete(cb) } }, () => sel(state))
}

export function setRepos(repos: RepoSummary[], scannedAt: string | null, scanMs: number | null) {
  setState({ repos, scannedAt, scanMs, attention: repos.filter((r) => isDirty(r) || isOut(r)).length })
}
export const bump = () => setState({ rev: state.rev + 1 })

export function setPinned(next: string[]) {
  try { localStorage.setItem('git.pinned', JSON.stringify(next)) } catch { /* bỏ qua */ }
  setState({ pinned: next })
}
/** Ghim (hoặc đưa lên đầu nếu đã ghim). */
export const pinRepo = (p: string) => setPinned([p, ...state.pinned.filter((x) => x !== p)])
export const unpinRepo = (p: string) => setPinned(state.pinned.filter((x) => x !== p))

let tid = 0
export function toast(t: Omit<Toast, 'id'>) {
  const id = ++tid
  // Tự tắt do component Toasts quản (có tạm dừng khi rê chuột); ở đây chỉ giữ tối đa 20 cái
  setState({ toasts: [...state.toasts.slice(-19), { ...t, id, at: Date.now() }] })
}
export const dismissToast = (id: number) => setState({ toasts: state.toasts.filter((t) => t.id !== id) })
export const openPalette = (open = true) => setState({ palette: open })
