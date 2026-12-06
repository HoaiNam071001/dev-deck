import { describe, expect, it } from 'vitest'
import { MAX_AGE_MS, MAX_ITEMS, addNotice, dayGroup, defaultSettings, eventOn, jobWorthNotice, setEvent, inQuietHours, osText, parseSettings, pruneNotices, unreadSummary, type Notice } from './notices'

const mk = (o: Partial<Notice> = {}): Notice => ({ id: 'x' + Math.random(), tab: 'ai', level: 'ok', title: 't', at: 1_000_000, read: false, ...o })

describe('notices', () => {
  it('gộp cùng tab + key trong vài phút, khác tab hoặc quá lâu thì giữ riêng', () => {
    const a = mk({ key: 'k', at: 1000 })
    expect(addNotice([a], mk({ key: 'k', at: 2000 }))).toHaveLength(1)
    expect(addNotice([a], mk({ key: 'k', tab: 'jira', at: 2000 }))).toHaveLength(2)
    expect(addNotice([a], mk({ key: 'k', at: 1000 + 6 * 60_000 }))).toHaveLength(2)
    expect(addNotice([a], mk({ at: 2000 }))).toHaveLength(2)
  })
  it('cắt 200 mục và 7 ngày', () => {
    const now = 10 * MAX_AGE_MS
    const many = Array.from({ length: MAX_ITEMS + 20 }, (_, i) => mk({ at: now - i }))
    expect(pruneNotices(many, now)).toHaveLength(MAX_ITEMS)
    expect(pruneNotices([mk({ at: now - MAX_AGE_MS - 1 }), mk({ at: now })], now)).toHaveLength(1)
  })
  it('đếm chưa đọc và có lỗi theo tab', () => {
    const s = unreadSummary([mk(), mk({ level: 'err', tab: 'jobs' }), mk({ read: true, level: 'err' })])
    expect(s.count).toBe(2)
    expect(s.hasErr).toBe(true)
    expect(s.byTab.jobs).toEqual({ count: 1, hasErr: true })
    expect(s.byTab.ai).toEqual({ count: 1, hasErr: false })
  })
  it('nhóm theo ngày', () => {
    const now = new Date(2026, 10, 30, 15).getTime()
    expect(dayGroup(new Date(2026, 10, 30, 1).getTime(), now)).toBe('Hôm nay')
    expect(dayGroup(new Date(2026, 10, 29, 23).getTime(), now)).toBe('Hôm qua')
    expect(dayGroup(new Date(2026, 10, 20).getTime(), now)).toBe('Trước đó')
  })
  it('khung không làm phiền, kể cả qua nửa đêm', () => {
    const at = (h: number, m = 0) => new Date(2026, 10, 30, h, m)
    expect(inQuietHours(at(23), '22:00', '07:00')).toBe(true)
    expect(inQuietHours(at(3), '22:00', '07:00')).toBe(true)
    expect(inQuietHours(at(12), '22:00', '07:00')).toBe(false)
    expect(inQuietHours(at(13), '12:00', '14:00')).toBe(true)
    expect(inQuietHours(at(12), '08:00', '08:00')).toBe(false)
  })
  it('tiêu đề hệ điều hành: Tab · Việc, lỗi có ⚠, tối đa 3 dòng', () => {
    expect(osText('jira', 'info', 'DEV-1').title).toBe('Jira · DEV-1')
    expect(osText('jobs', 'err', 'Lỗi: build').title).toBe('⚠ Job · Lỗi: build')
    expect(osText('git', 'ok', 'x', 'a\nb\nc\nd').body).toBe('a\nb\nc')
  })
  it('cài đặt: giá trị cũ notify=0 tắt hệ điều hành mọi tab, rác thì về mặc định', () => {
    expect(parseSettings(null, '0').tabs.ai.os).toBe(false)
    expect(parseSettings(null, '0').tabs.ai.toast).toBe(true)
    expect(parseSettings(null, null)).toEqual(defaultSettings())
    expect(parseSettings('rác', null)).toEqual(defaultSettings())
    const s = parseSettings({ tabs: { ai: { toast: false } }, quiet: { on: true } }, null)
    expect(s.tabs.ai.toast).toBe(false)
    expect(s.quiet.on).toBe(true)
    expect(s.quiet.from).toBe('22:00')
  })
  it('sự kiện: mặc định bật, tắt / bật lại riêng từng loại, bỏ khóa lạ khi đọc', () => {
    const d = defaultSettings()
    expect(eventOn(d, 'remotes', 'comment')).toBe(true)
    const off = setEvent(d, 'remotes', 'comment', false)
    expect(eventOn(off, 'remotes', 'comment')).toBe(false)
    expect(eventOn(off, 'remotes', 'pipeline')).toBe(true)
    expect(d.off).toEqual([])
    expect(setEvent(setEvent(off, 'remotes', 'comment', false), 'remotes', 'comment', true).off).toEqual([])
    expect(parseSettings({ off: ['remotes.comment', 'x.y', 3, 'remotes.comment'] }, null).off).toEqual(['remotes.comment'])
  })
  it('job: lỗi luôn báo, xong chỉ báo khi chạy đủ ngưỡng; ngưỡng đọc vào bị kẹp 0–3600', () => {
    const d = defaultSettings()
    expect(jobWorthNotice(true, 5000, d)).toBe(false)
    expect(jobWorthNotice(true, 20_000, d)).toBe(true)
    expect(jobWorthNotice(false, 500, d)).toBe(true)
    expect(jobWorthNotice(true, 0, { ...d, jobMinSeconds: 0 })).toBe(true)
    expect(parseSettings({ jobMinSeconds: 99999 }, null).jobMinSeconds).toBe(3600)
    expect(parseSettings({ jobMinSeconds: 'x' }, null).jobMinSeconds).toBe(20)
  })
})
