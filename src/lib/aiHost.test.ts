import { describe, expect, it } from 'vitest'
import { canFocus, focusMessage, focusTip, hostText } from './aiHost'
import type { AiFocusResult, AiHost } from '../types'

const host = (kind: AiHost['kind'], label: string): AiHost => ({ kind, label, pid: 1 })

describe('hostText', () => {
  it('editor kèm thư mục, terminal chỉ tên app', () => {
    expect(hostText({ host: host('vscode', 'VS Code'), repo: 'goerp-web', cwd: 'C:\\w\\goerp-web' })).toBe('VS Code · goerp-web')
    expect(hostText({ host: host('cursor', 'Cursor'), repo: '', cwd: 'C:\\w\\app\\' })).toBe('Cursor · app')
    expect(hostText({ host: host('wt', 'Windows Terminal'), repo: 'x', cwd: 'C:\\x' })).toBe('Windows Terminal')
  })
})

describe('canFocus / focusTip', () => {
  it('chạy ngầm không mở được, phiên chỉ thấy qua log thì thử đoán', () => {
    expect(canFocus({ host: host('bg', 'Chạy ngầm') })).toBe(false)
    expect(canFocus({ host: host('unknown', 'Không rõ') })).toBe(true)
    expect(focusTip({ host: host('bg', 'Chạy ngầm') })).toContain('không có cửa sổ')
    expect(focusTip({ host: host('unknown', 'Không rõ') })).toContain('đoán')
  })
})

describe('focusMessage', () => {
  const r = (o: Partial<AiFocusResult>): AiFocusResult => ({ ok: false, kind: 'vscode', ...o })
  it('thành công: nói rõ khi đoán cửa sổ', () => {
    expect(focusMessage(r({ ok: true, title: 'a - VS Code' }), 'VS Code')).toMatchObject({ kind: 'ok', title: 'Đã đưa cửa sổ lên trước', detail: 'a - VS Code' })
    expect(focusMessage(r({ ok: true, guess: true }), 'VS Code').title).toContain('đoán')
  })
  it('thất bại: mỗi lý do một thông báo riêng, không im lặng', () => {
    for (const reason of ['background', 'no-window', 'blocked', 'unsupported', 'gone', 'error'] as const) {
      const m = focusMessage(r({ reason }), 'VS Code')
      expect(m.kind).toBe('err')
      expect(m.title).toBeTruthy()
    }
    expect(focusMessage(r({ reason: 'no-window' }), 'Cursor').title).toContain('Cursor')
  })
})
