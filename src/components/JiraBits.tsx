import type { JiraIssue } from '../types'

const COLORS = ['#5AA9F5', '#F2A65A', '#B18CF2', '#30CF43', '#F78C8C', '#7DD3C0', '#E6C86E']
const avColor = (n: string) => COLORS[[...n].reduce((a, c) => a + c.charCodeAt(0), 0) % COLORS.length]
export const initials = (n: string) => n.trim().split(/\s+/).slice(-2).map((w) => w[0]).join('').toUpperCase()

/** Avatar tròn: chữ cái đầu của 2 từ cuối, màu theo tên. */
export function Avatar({ name, size = 22, me = false }: { name?: string; size?: number; me?: boolean }) {
  if (!name?.trim()) return <span className="jav none" style={{ width: size, height: size }} title="Chưa giao">?</span>
  return <span className={'jav' + (me ? ' me' : '')} style={{ width: size, height: size, fontSize: size < 20 ? 8 : 10, background: avColor(name) }} title={me ? name + ' (bạn)' : name}>{initials(name)}</span>
}

const TYPE_COLOR: Record<string, string> = { bug: 'var(--danger)', story: 'var(--accent)', task: 'var(--ahead)', epic: 'var(--purple)', 'sub-task': 'var(--ahead)', subtask: 'var(--ahead)' }
export function TypeBadge({ type }: { type: string }) {
  return <span className="jtyp" style={{ background: TYPE_COLOR[type.toLowerCase()] ?? 'var(--fg-mute)' }} title={type}>{(type || '?').charAt(0).toUpperCase()}</span>
}

const CAT_CLASS = { todo: 'todo', doing: 'doing', done: 'done' } as const
export const StatusPill = ({ issue }: { issue: JiraIssue }) => <span className={'jst ' + CAT_CLASS[issue.category]}>{issue.status}</span>

const PRI: Record<string, [string, string]> = { highest: ['⇈', 'var(--danger)'], high: ['↑', 'var(--danger)'], medium: ['＝', 'var(--behind)'], low: ['↓', 'var(--ahead)'], lowest: ['⇊', 'var(--ahead)'] }
export function Priority({ value }: { value: string }) {
  if (!value) return null
  const [ic, c] = PRI[value.toLowerCase()] ?? ['', 'var(--fg-mute)']
  return <span style={{ color: c }}>{ic} {value}</span>
}
