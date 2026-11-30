// Tên hội thoại của phiên Claude Code: tên người dùng đặt bằng /rename (`custom-title`) hoặc tên Claude tự sinh (`ai-title`).
// Chỉ đọc đúng hai loại dòng này, không đọc nội dung hội thoại.
// Đọc tăng dần: lần đầu đọc cả file (file quá lớn thì chỉ phần đuôi), sau đó chỉ đọc phần mới ghi thêm.
const fs = require('fs')

const FIRST_MAX = 16 * 1024 * 1024
const MAX_LEN = 120
const state = new Map() // file → { size, mtime, custom, ai }

/** Quét đoạn văn bản, cập nhật tên mới nhất mỗi loại. */
function scan(text, cur) {
  for (const line of text.split('\n')) {
    const isCustom = line.includes('"type":"custom-title"'), isAi = !isCustom && line.includes('"type":"ai-title"')
    if (!isCustom && !isAi) continue
    let o
    try { o = JSON.parse(line) } catch { continue }
    const v = isCustom ? o.customTitle : o.aiTitle
    if (typeof v !== 'string' || !v.trim()) continue
    if (isCustom) cur.custom = v; else cur.ai = v
  }
  return cur
}

const clean = (s) => s.replace(/\s+/g, ' ').trim().slice(0, MAX_LEN)

/** Tên trong một đoạn log (dùng cho test và hook). Ưu tiên tên tự đặt. */
function titleOf(text) {
  const t = scan(text, { custom: '', ai: '' })
  return clean(t.custom || t.ai)
}

function readRange(file, from, to) {
  const fd = fs.openSync(file, 'r')
  try {
    const buf = Buffer.alloc(to - from)
    fs.readSync(fd, buf, 0, to - from, from)
    return buf.toString('utf8')
  } finally { fs.closeSync(fd) }
}

/** Tên phiên từ file log Claude (.jsonl); '' nếu chưa có. */
function sessionTitle(file) {
  let st
  try { st = fs.statSync(file) } catch { state.delete(file); return '' }
  let cur = state.get(file)
  if (cur && cur.size === st.size && cur.mtime === st.mtimeMs) return clean(cur.custom || cur.ai)
  try {
    // File bị ghi đè / cắt ngắn → quét lại từ đầu
    if (!cur || st.size < cur.size) cur = { size: Math.max(0, st.size - FIRST_MAX), mtime: 0, custom: '', ai: '' }
    let text = readRange(file, cur.size, st.size)
    // Chỉ quét tới dòng trọn vẹn cuối cùng; phần dở dang đọc lại lần sau
    const end = text.lastIndexOf('\n')
    const done = end < 0 ? '' : text.slice(0, end + 1)
    scan(done, cur)
    cur.size += Buffer.byteLength(done, 'utf8')
    cur.mtime = st.mtimeMs
    state.set(file, cur)
  } catch { /* đọc lỗi: giữ tên cũ */ }
  return cur ? clean(cur.custom || cur.ai) : ''
}

module.exports = { sessionTitle, titleOf, reset: () => state.clear() }
