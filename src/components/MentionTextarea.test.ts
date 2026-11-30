import { describe, expect, it } from 'vitest'
import { matchPeople, mentionAt } from './MentionTextarea'

describe('mention', () => {
  it('nhận @từ ngay trước con trỏ', () => {
    expect(mentionAt('chào @na', 8)).toEqual({ start: 5, query: 'na' })
    expect(mentionAt('@', 1)).toEqual({ start: 0, query: '' })
    expect(mentionAt('a@b', 3)).toBeNull()
    expect(mentionAt('xong @nam rồi', 13)).toBeNull()
  })
  it('lọc theo username / tên, khớp đầu lên trước', () => {
    const ppl = [{ name: 'Tô Hữu Quân', username: 'quanth' }, { name: 'Nam', username: 'nam1' }, { name: 'Anna', username: 'zz' }]
    expect(matchPeople(ppl, 'na').map((p) => p.username)).toEqual(['nam1', 'zz'])
    expect(matchPeople(ppl, '')).toHaveLength(3)
  })
})
