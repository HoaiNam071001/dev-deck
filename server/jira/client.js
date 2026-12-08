// REST Jira. Cloud: /rest/api/3 + Basic (email:token). Server / Data Center: /rest/api/2 + Bearer (PAT).
// Chỉ gọi tới đúng baseUrl của account. Ghi (transition / comment / worklog) chỉ được gọi từ index.js sau khi kiểm account đã bật ghi.
const { request } = require('../remotes/http')

const FIELDS = 'summary,status,assignee,priority,issuetype,customfield_10020,description,updated,comment,issuelinks,parent,subtasks'
const KEY_RE = /\b[A-Z][A-Z0-9]+-\d+\b/g

const api = (acc) => acc.baseUrl + (acc.kind === 'cloud' ? '/rest/api/3' : '/rest/api/2')
const headers = (acc) => ({
  authorization: acc.kind === 'cloud'
    ? 'Basic ' + Buffer.from(`${acc.email}:${acc.token}`).toString('base64')
    : 'Bearer ' + acc.token,
})
const get = (acc, p) => request(api(acc) + p, { headers: headers(acc) }).then((r) => r.data)

/** Mã ticket trong một đoạn chữ; `projects` (Set) lọc bỏ chuỗi giống mã như UTF-8, ISO-8601. */
function extractKeys(text, projects) {
  const out = new Set()
  for (const m of String(text || '').matchAll(KEY_RE)) {
    if (!projects || projects.has(m[0].slice(0, m[0].lastIndexOf('-')))) out.add(m[0])
  }
  return [...out]
}

/** Mô tả / comment Cloud ở dạng ADF → chữ thuần. Server / DC đã là chữ. */
function adfText(n) {
  if (n == null) return ''
  if (typeof n === 'string') return n
  if (n.type === 'text') return n.text || ''
  if (n.type === 'hardBreak') return '\n'
  if (n.type === 'mention') return n.attrs?.text || ''
  const inner = (n.content || []).map(adfText).join('')
  return ['paragraph', 'heading', 'listItem', 'codeBlock', 'blockquote'].includes(n.type) ? inner + '\n' : inner
}

/** Comment có nhắc tôi không. Cloud: node ADF `mention` theo accountId; DC: `[~username]`. Account cũ chưa lưu id thì so `@Tên hiển thị`. */
function mentionsMe(acc, body) {
  const id = acc.userId
  const text = adfText(body)
  if (acc.kind === 'cloud') {
    const walk = (n) => !!n && typeof n === 'object' && ((n.type === 'mention' && !!id && n.attrs?.id === id) || (n.content || []).some(walk))
    if (id && walk(body)) return true
  } else if (id && text.toLowerCase().includes('[~' + id.toLowerCase() + ']')) return true
  return !id && !!acc.user && text.includes('@' + acc.user)
}

/** Ticket liên kết với issue: issue link (blocks, relates…), parent / epic, sub-task. Dùng gợi ý "ticket liên quan" khi ghim. */
function relatedOf(f) {
  const out = []
  const add = (i, rel) => { if (i?.key && !out.some((x) => x.key === i.key)) out.push({ key: i.key, summary: i.fields?.summary || '', rel }) }
  add(f.parent, 'Cha')
  for (const l of f.issuelinks || []) { add(l.outwardIssue, l.type?.outward || l.type?.name || 'Liên kết'); add(l.inwardIssue, l.type?.inward || l.type?.name || 'Liên kết') }
  for (const s of f.subtasks || []) add(s, 'Sub-task')
  return out.slice(0, 20)
}

/** Với mỗi trường theo dõi: lần đổi gần nhất do tôi làm không (đọc changelog). Không có changelog thì rỗng. */
const CHANGE_FIELDS = { status: 'status', assignee: 'assignee', priority: 'priority', sprint: 'sprint' }
function lastByMe(acc, i) {
  const latest = {}
  for (const h of i.changelog?.histories || []) {
    const t = Date.parse(h.created) || 0
    for (const it of h.items || []) {
      const k = CHANGE_FIELDS[String(it.field || '').toLowerCase()]
      if (k && (!latest[k] || t >= latest[k].t)) latest[k] = { t, by: h.author?.displayName || '', id: h.author?.accountId || h.author?.name || h.author?.key || '' }
    }
  }
  const mine = (a) => !!a && ((!!acc.userId && a.id === acc.userId) || (!!acc.user && a.by === acc.user))
  return Object.fromEntries(Object.entries(latest).map(([k, v]) => [k, mine(v)]))
}

const CATEGORY = { new: 'todo', indeterminate: 'doing', done: 'done' }
/** Chuẩn hóa một issue (cả hai bản API) về dạng chung cho giao diện. */
function normalize(acc, i) {
  const f = i.fields || {}
  const sprints = Array.isArray(f.customfield_10020) ? f.customfield_10020 : []
  const sp = sprints.find((s) => s?.state === 'active') || sprints[sprints.length - 1]
  const desc = adfText(f.description).trim()
  return {
    key: i.key,
    summary: f.summary || '',
    status: f.status?.name || '',
    category: CATEGORY[f.status?.statusCategory?.key] || 'todo',
    assignee: f.assignee?.displayName || '',
    priority: f.priority?.name || '',
    type: f.issuetype?.name || '',
    sprint: sp?.name || '',
    description: desc.slice(0, 4000),
    url: `${acc.baseUrl}/browse/${i.key}`,
    updated: f.updated || '',
    links: relatedOf(f),
    lastByMe: lastByMe(acc, i),
    comments: (f.comment?.comments || []).slice(-20).map((c) => ({ id: String(c.id), author: c.author?.displayName || '', mine: !!acc.user && c.author?.displayName === acc.user, mentionsMe: mentionsMe(acc, c.body), body: adfText(c.body).trim().slice(0, 200) })),
  }
}

async function whoami(acc) {
  const me = await get(acc, '/myself')
  return { user: me.displayName || me.name || me.emailAddress || '', userId: me.accountId || me.name || me.key || '' }
}
async function projectKeys(acc) {
  const p = await get(acc, '/project')
  return (Array.isArray(p) ? p : []).map((x) => x.key).filter(Boolean)
}
async function search(acc, jql, max = 50) {
  const q = new URLSearchParams({ jql, fields: FIELDS, maxResults: String(max), expand: 'changelog' })
  // Jira Cloud đã gỡ /search (HTTP 410), thay bằng /search/jql; Server / DC vẫn dùng /search
  const r = await get(acc, (acc.kind === 'cloud' ? '/search/jql?' : '/search?') + q)
  return (r?.issues || []).map((i) => normalize(acc, i))
}

const send = (acc, p, method, body) => request(api(acc) + p, { method, headers: { ...headers(acc), 'content-type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) }).then((r) => r.data)
/** Cloud (v3) nhận comment / ghi chú dạng ADF; Server / DC (v2) nhận chữ thuần. */
const rich = (acc, text) => acc.kind === 'cloud'
  ? { type: 'doc', version: 1, content: String(text).split(/\n{2,}/).map((para) => ({ type: 'paragraph', content: para.split('\n').flatMap((l, i) => (i ? [{ type: 'hardBreak' }] : []).concat(l ? [{ type: 'text', text: l }] : [])) })) }
  : String(text)

async function transitions(acc, key) {
  const r = await get(acc, `/issue/${key}/transitions`)
  return (r?.transitions || []).map((t) => ({ id: String(t.id), name: t.name || '', to: t.to?.name || '' }))
}
const transition = (acc, key, id) => send(acc, `/issue/${key}/transitions`, 'POST', { transition: { id: String(id) } })
const comment = (acc, key, text) => send(acc, `/issue/${key}/comment`, 'POST', { body: rich(acc, text) })
const worklog = (acc, key, seconds, text) => send(acc, `/issue/${key}/worklog`, 'POST', { timeSpentSeconds: seconds, ...(text ? { comment: rich(acc, text) } : {}) })

/** Tìm người theo tên (Cloud: query → accountId; Server / DC: username). Dùng để theo dõi việc của người đó. */
async function findUsers(acc, q) {
  const r = await get(acc, '/user/search?' + new URLSearchParams(acc.kind === 'cloud' ? { query: q, maxResults: '10' } : { username: q, maxResults: '10' }))
  return (Array.isArray(r) ? r : []).filter((u) => u.active !== false).map((u) => ({ id: acc.kind === 'cloud' ? u.accountId : u.name || u.key, name: u.displayName || u.name || '' })).filter((u) => u.id)
}
const jqlOfUser = (acc, id) => `assignee = "${String(id).replace(/["\\]/g, '')}" AND statusCategory != Done ORDER BY updated DESC`

module.exports = { mentionsMe, findUsers, jqlOfUser, transitions, transition, comment, worklog, rich, extractKeys, adfText, normalize, whoami, projectKeys, search, KEY_RE }
