// Kiểm thử tự cập nhật macOS bằng .app giả trong thư mục tạm (phần tải / đổi chỗ chỉ chạy trên macOS vì cần ditto, plutil)
const assert = require('assert')
const { execFileSync, spawn } = require('child_process')
const crypto = require('crypto')
const fs = require('fs')
const os = require('os')
const path = require('path')
const u = require('./mac-update.cjs')

assert.ok(u.newerVersion('v2.20.0', '2.19.1') && u.newerVersion('2.10.0', '2.9.9'))
assert.ok(!u.newerVersion('2.19.1', '2.19.1') && !u.newerVersion('2.19.0', '2.19.1'))

const H = 'a'.repeat(64)
const rel = (assets, tag = 'v2.20.0') => ({ tag_name: tag, assets })
const zipA = (arch, digest = 'sha256:' + H) => ({ name: `DevDeck-2.20.0-mac-${arch}.zip`, digest, size: 5, browser_download_url: 'https://x/' + arch })
assert.deepStrictEqual(u.parseRelease(rel([zipA('x64'), zipA('arm64')]), 'arm64'), { version: '2.20.0', asset: { url: 'https://x/arm64', size: 5, sha256: H } })
assert.strictEqual(u.parseRelease(rel([{ name: 'DevDeck-2.20.0-setup.exe', digest: 'sha256:' + H }]), 'arm64').asset, null, 'release chỉ có bản Windows')
assert.strictEqual(u.parseRelease(rel([zipA('arm64', null)]), 'arm64').asset, null, 'thiếu mã băm thì không cài')
assert.strictEqual(u.parseRelease(rel([], '../../x'), 'arm64'), null, 'tag lạ không được thành đường dẫn')

if (process.platform !== 'win32') {
  assert.strictEqual(u.bundleOf('/Applications/DevDeck.app/Contents/MacOS/DevDeck'), '/Applications/DevDeck.app')
  assert.strictEqual(u.bundleOf('/usr/local/bin/node'), null)
}
assert.strictEqual(u.canReplace('/private/var/folders/x/AppTranslocation/1/d/DevDeck.app'), false)
assert.strictEqual(u.canReplace(null), false)

async function mac() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'devdeck update ')) // có dấu cách để bắt lỗi thiếu ngoặc kép
  try {
    const makeApp = (dir, version) => {
      const app = path.join(dir, 'DevDeck.app')
      fs.mkdirSync(path.join(app, 'Contents'), { recursive: true })
      fs.writeFileSync(path.join(app, 'Contents', 'Info.plist'), `<?xml version="1.0" encoding="UTF-8"?><plist version="1.0"><dict><key>CFBundleShortVersionString</key><string>${version}</string></dict></plist>`)
      return app
    }
    const versionOf = (app) => /<string>(.*)<\/string>/.exec(fs.readFileSync(path.join(app, 'Contents', 'Info.plist'), 'utf8'))[1]
    const zip = path.join(root, 'new.zip')
    execFileSync('/usr/bin/ditto', ['-c', '-k', '--keepParent', makeApp(path.join(root, 'src'), '2.20.0'), zip])
    const body = fs.readFileSync(zip)
    const asset = { url: 'https://x', size: body.length, sha256: crypto.createHash('sha256').update(body).digest('hex') }
    let calls = 0
    const fetch = async () => { calls++; return new Response(body) }
    const dir = path.join(root, 'updates')

    // Sai mã băm / sai phiên bản: báo lỗi, không để lại gì
    await assert.rejects(u.prepare({ version: '2.20.0', asset: { ...asset, sha256: H }, dir, fetch }), /mã kiểm tra/)
    await assert.rejects(u.prepare({ version: '2.21.0', asset, dir, fetch }), /không phải 2\.21\.0/)
    await assert.rejects(u.prepare({ version: '2.20.0', asset, dir, fetch: async () => new Response('', { status: 404 }) }), /404/)
    assert.ok(!fs.existsSync(dir))

    const pcts = []
    calls = 0
    const staged = await u.prepare({ version: '2.20.0', asset, dir, fetch, onProgress: (p) => pcts.push(p) })
    assert.strictEqual(versionOf(staged), '2.20.0')
    assert.strictEqual(pcts.at(-1), 100)
    assert.strictEqual(await u.prepare({ version: '2.20.0', asset, dir, fetch }), staged)
    assert.strictEqual(calls, 1, 'đã tải rồi thì không tải lại')

    // Đổi chỗ: chờ tiến trình "app" thoát rồi mới thay
    const inst = path.join(root, 'Applications')
    const bundle = makeApp(inst, '2.19.1')
    assert.ok(u.canReplace(bundle))
    const swap = (st) => {
      const fake = spawn('/bin/sleep', ['1'])
      const child = u.swapAfterExit({ pid: fake.pid, staged: st, bundle, log: path.join(root, 'log'), opener: '/usr/bin/true' })
      child.ref() // không có dòng này node thoát trước khi đổi chỗ xong, test xanh giả
      return new Promise((r) => child.on('exit', r))
    }
    const p = swap(staged)
    await new Promise((r) => setTimeout(r, 400))
    assert.strictEqual(versionOf(bundle), '2.19.1', 'app chưa thoát thì chưa thay')
    await p
    assert.strictEqual(versionOf(bundle), '2.20.0')
    assert.deepStrictEqual(fs.readdirSync(inst), ['DevDeck.app'], 'không để lại bản cũ')

    // Bản mới biến mất: giữ nguyên bản đang cài
    await swap(path.join(root, 'khong-co.app'))
    assert.strictEqual(versionOf(bundle), '2.20.0')
    assert.deepStrictEqual(fs.readdirSync(inst), ['DevDeck.app'])
  } finally { fs.rmSync(root, { recursive: true, force: true }) }
}
(process.platform === 'darwin' ? mac() : Promise.resolve()).then(() => console.log('mac-update: ok'), (e) => { console.error(e); process.exit(1) })
