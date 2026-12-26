// Tự cập nhật trên macOS. electron-updater dùng Squirrel.Mac, bắt buộc app ký Developer ID; bản DevDeck không ký nên tự làm:
// tải zip từ GitHub Release → so sha256 do GitHub công bố → giải nén sẵn → khi app thoát, một tiến trình sh đổi chỗ .app rồi mở lại.
// Không phụ thuộc Electron (fetch truyền vào) để thử được bằng node.
const { execFile, spawn } = require('child_process')
const crypto = require('crypto')
const fs = require('fs')
const path = require('path')
const { promisify } = require('util')
const run = promisify(execFile)

const STALL_MS = 60_000

/** a > b theo số phiên bản x.y.z (bỏ tiền tố v, phần sau dấu - không xét). */
function newerVersion(a, b) {
  const p = (v) => String(v || '').replace(/^v/, '').split('-')[0].split('.').map((n) => parseInt(n, 10) || 0)
  const x = p(a), y = p(b)
  for (let i = 0; i < 3; i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0)
  return false
}

/** Đọc release của GitHub API → { version, asset }. asset = null khi release chưa có bản Mac cho kiến trúc này. */
function parseRelease(release, arch) {
  const m = /^v?(\d+\.\d+\.\d+)$/.exec(String(release?.tag_name || ''))
  if (!m) return null
  const version = m[1]
  const a = (release.assets || []).find((x) => x.name === `DevDeck-${version}-mac-${arch}.zip`)
  const sha256 = /^sha256:([0-9a-f]{64})$/.exec(String(a?.digest || ''))?.[1]
  // Không có mã băm thì coi như chưa có bản Mac: không cài file chưa kiểm được
  return { version, asset: a && sha256 ? { url: a.browser_download_url, size: Number(a.size) || 0, sha256 } : null }
}

/** Đường dẫn .app đang chạy, từ process.execPath (…/DevDeck.app/Contents/MacOS/DevDeck). */
function bundleOf(execPath) {
  const b = path.resolve(execPath, '..', '..', '..')
  return b.endsWith('.app') ? b : null
}

/** Thay được .app tại chỗ không. Chạy thẳng từ Downloads thì macOS cho chạy ở bản sao chỉ đọc (AppTranslocation). */
function canReplace(bundle) {
  if (!bundle || bundle.includes('/AppTranslocation/')) return false
  try { fs.accessSync(path.dirname(bundle), fs.constants.W_OK); fs.accessSync(bundle, fs.constants.W_OK); return true } catch { return false }
}

const findApp = (dir) => {
  try { const n = fs.readdirSync(dir).find((x) => x.endsWith('.app')); return n ? path.join(dir, n) : null } catch { return null }
}

async function download(asset, file, fetch, onProgress) {
  const ctl = new AbortController()
  let timer
  // Mất mạng giữa chừng: không nhận thêm dữ liệu trong STALL_MS thì bỏ, không treo mãi ở "Đang tải"
  const alive = () => { clearTimeout(timer); timer = setTimeout(() => ctl.abort(new Error('Tải bị ngắt giữa chừng')), STALL_MS) }
  const out = await fs.promises.open(file, 'w')
  try {
    alive()
    const res = await fetch(asset.url, { signal: ctl.signal })
    if (!res.ok || !res.body) throw new Error('Tải bản mới lỗi: GitHub trả về ' + res.status)
    const hash = crypto.createHash('sha256')
    let got = 0, last = -1
    for await (const chunk of res.body) {
      alive()
      hash.update(chunk)
      await out.writeFile(chunk)
      got += chunk.length
      const pct = asset.size ? Math.min(100, Math.floor((got / asset.size) * 100)) : 0
      if (pct !== last) { last = pct; onProgress?.(pct) }
    }
    if (hash.digest('hex') !== asset.sha256) throw new Error('File tải về không khớp mã kiểm tra, đã bỏ')
  } finally {
    clearTimeout(timer)
    await out.close()
  }
}

/** Tải + kiểm tra + giải nén vào dir/<version>/. Đã chuẩn bị từ lần trước thì dùng lại. Trả về đường dẫn .app mới. */
async function prepare({ version, asset, dir, fetch, onProgress }) {
  const ready = path.join(dir, version)
  const done = findApp(ready)
  if (done) return done
  // Dọn bản cũ / bản tải dở; chỉ đổi tên thành <version> khi mọi bước đã xong
  await fs.promises.rm(dir, { recursive: true, force: true })
  const tmp = path.join(dir, 'tmp'), zip = path.join(dir, 'update.zip')
  await fs.promises.mkdir(tmp, { recursive: true })
  try {
    await download(asset, zip, fetch, onProgress)
    await run('/usr/bin/ditto', ['-x', '-k', zip, tmp])
    const app = findApp(tmp)
    if (!app) throw new Error('File cập nhật không có ứng dụng')
    const { stdout } = await run('/usr/bin/plutil', ['-extract', 'CFBundleShortVersionString', 'raw', '-o', '-', path.join(app, 'Contents', 'Info.plist')])
    if (stdout.trim() !== version) throw new Error(`File cập nhật là bản ${stdout.trim()}, không phải ${version}`)
    await fs.promises.rm(zip, { force: true })
    await fs.promises.rename(tmp, ready)
    return findApp(ready)
  } catch (e) {
    await fs.promises.rm(dir, { recursive: true, force: true })
    throw e
  }
}

// $1 = pid của app, $2 = .app mới, $3 = .app đang cài, $4 = lệnh mở app. Lỗi ở bước nào cũng để lại một bản chạy được.
const SWAP = `
pid=$1; new=$2; app=$3; opener=$4
old="$(dirname "$app")/.devdeck-old-$pid"
i=0
while kill -0 "$pid" 2>/dev/null; do
  i=$((i+1))
  if [ "$i" -ge 120 ]; then echo "app chua thoat, bo cap nhat"; exit 1; fi
  sleep 0.5
done
if mv "$app" "$old"; then
  if mv "$new" "$app"; then rm -rf "$old"; echo "da cap nhat $app"
  else rm -rf "$app"; mv "$old" "$app"; echo "khong chep duoc ban moi, giu ban cu"; fi
else echo "khong doi ten duoc ban cu"; fi
"$opener" "$app" || { sleep 2; "$opener" "$app"; }
`

/** Chạy tiến trình tách rời: chờ `pid` thoát, đổi chỗ .app, mở lại. Gọi xong thì app phải tự thoát. */
function swapAfterExit({ pid, staged, bundle, log, opener = '/usr/bin/open' }) {
  const fd = fs.openSync(log, 'a')
  try {
    const child = spawn('/bin/sh', ['-c', SWAP, 'devdeck-update', String(pid), staged, bundle, opener], { detached: true, cwd: '/', stdio: ['ignore', fd, fd] })
    child.unref()
    return child
  } finally { fs.closeSync(fd) }
}

module.exports = { newerVersion, parseRelease, bundleOf, canReplace, prepare, swapAfterExit }
