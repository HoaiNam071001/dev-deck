// Kiểm thử phần đọc tiến trình macOS / Linux (dữ liệu mẫu từ ps / lsof, không phụ thuộc máy chạy)
const assert = require('assert')
const { _test: t } = require('./procs-unix')

assert.strictEqual(t.parseCpuTime('0:12.50'), 125000000)
assert.strictEqual(t.parseCpuTime('1:02:03'), (3600 + 120 + 3) * 1e7)
assert.strictEqual(t.parseCpuTime('2-01:00:00'), (49 * 3600) * 1e7)
assert.strictEqual(t.parseCpuTime('???'), 0)

const stat = t.parseStat('  501   1  20480   0:01.25 Thu Nov 27 19:43:15 2026\n 9001 501 512000 1:00:00 Fri Nov  7 08:00:01 2025\nrác\n')
assert.deepStrictEqual(stat.map((p) => [p.pid, p.ppid, p.mem, p.cpu]), [[501, 1, 20480 * 1024, 12500000], [9001, 501, 512000 * 1024, 36000000000]])
assert.ok(/^\d{4}-\d\d-\d\dT/.test(stat[0].start), 'start là ISO')

const names = t.parsePidText(' 501 /usr/local/bin/node\n 502 /Applications/Google Chrome.app/Contents/MacOS/Google Chrome Helper\n')
assert.strictEqual(t.baseName(names.get(501)), 'node')
assert.strictEqual(t.baseName(names.get(502)), 'Google Chrome Helper')

const l = t.parseLsof('p501\nfcwd\nn/Users/bob/app\np777\nf20\nn*:5173\nn[::1]:5173\nn127.0.0.1:3000\n')
assert.deepStrictEqual(l.get(501), ['/Users/bob/app'])
assert.deepStrictEqual(l.get(777).map(t.parseListenAddr), [{ port: 5173, host: '0.0.0.0' }, { port: 5173, host: '[::1]' }, { port: 3000, host: '127.0.0.1' }])
console.log('ok jobs unix')

// Chạy script npm (giai đoạn 12)
const { _test: rt } = require('./runner')
assert.deepStrictEqual(rt.parseArgs('  a.test.ts  -t foo '), ['a.test.ts', '-t', 'foo'])
for (const bad of ['a&b', 'x|y', '$(id)', 'a;b', '"q"', '`x`', '%PATH%']) assert.throws(() => rt.parseArgs(bad), /không cho phép/, bad)
assert.deepStrictEqual(rt.parseArgs(''), [])
console.log('ok jobs runner')

const { _test: rt2 } = require('./runner')
assert.strictEqual(rt2.PORT_RE.exec('  ➜  Local:   \u001b[36mhttp://localhost:5183/\u001b[0m'.replace(/\u001b\[[0-9;]*[A-Za-z]/g, ''))[1], '5183')
assert.strictEqual(rt2.PORT_RE.exec('listening on http://127.0.0.1:3000')[1], '3000')
console.log('ok jobs port')

const { _test: rt3 } = require('./runner')
assert.ok(!rt3.NAME_RE.test('-rf') && rt3.NAME_RE.test('test:unit') && rt3.NAME_RE.test('build-all'))
console.log('ok jobs name')

const { _test: rp } = require('./reporter')
const orig = 'export PATH="$HOME/bin:$PATH"\nalias ll="ls -l"\n'
const on = rp.withRcBlock(orig, true)
assert.ok(on.startsWith(orig.trim()) && rp.rcHasBlock(on) && on.includes('--require='))
assert.strictEqual(rp.withRcBlock(on, true), on, 'bật hai lần không nhân đôi khối')
assert.strictEqual(rp.withRcBlock(on, false), orig, 'tắt trả đúng nội dung cũ')
assert.strictEqual(rp.withRcBlock('', true).split('devdeck >>>').length, 2)
assert.strictEqual(rp.withRcBlock(null, false), '')
console.log('ok jobs rc block')
