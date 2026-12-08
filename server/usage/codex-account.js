const { spawn } = require('child_process')
const fs = require('fs')
const os = require('os')
const path = require('path')
const readline = require('readline')

function launch() {
  const dirs = (process.env.PATH || '').split(path.delimiter).filter(Boolean)
  if (process.platform === 'darwin') {
    dirs.push('/Applications/Codex.app/Contents/Resources', '/opt/homebrew/bin', '/usr/local/bin')
    const nvm = path.join(process.env.NVM_DIR || path.join(os.homedir(), '.nvm'), 'versions', 'node')
    try {
      const versions = fs.readdirSync(nvm).sort((a, b) => b.localeCompare(a, undefined, { numeric: true }))
      dirs.push(...versions.map(version => path.join(nvm, version, 'bin')))
    } catch { /* nvm is optional */ }
  }
  if (process.platform === 'win32' && process.env.APPDATA) dirs.push(path.join(process.env.APPDATA, 'npm'))
  for (const dir of dirs) {
    const bin = path.join(dir, process.platform === 'win32' ? 'codex.exe' : 'codex')
    if (fs.existsSync(bin)) return spawn(bin, ['app-server'], {
      cwd: os.homedir(), env: { ...process.env, PATH: [dir, ...dirs].join(path.delimiter) },
      stdio: ['pipe', 'pipe', 'ignore'], windowsHide: true,
    })
    if (process.platform !== 'win32') continue
    const script = path.join(dir, 'node_modules', '@openai', 'codex', 'bin', 'codex.js')
    if (fs.existsSync(script)) return spawn(process.execPath, [script, 'app-server'], {
      cwd: os.homedir(), env: { ...process.env, ELECTRON_RUN_AS_NODE: '1' },
      stdio: ['pipe', 'pipe', 'ignore'], windowsHide: true,
    })
  }
  return null
}

function quotaWindow(w) {
  if (!Number.isFinite(w?.usedPercent) || !Number.isFinite(w.windowDurationMins) || w.windowDurationMins <= 0) return null
  const reset = new Date(w.resetsAt * 1000)
  return {
    minutes: w.windowDurationMins,
    pct: w.usedPercent,
    resetsAt: w.resetsAt && Number.isFinite(reset.getTime()) ? reset.toISOString() : null,
  }
}

function codexAccount() {
  const child = launch()
  if (!child) return Promise.resolve({ error: 'cli-missing' })
  return new Promise(resolve => {
    let identity = {}
    let finished = false
    const lines = readline.createInterface({ input: child.stdout })
    const finish = error => {
      if (finished) return
      finished = true
      clearTimeout(timeout)
      lines.close()
      child.stdin.destroy()
      child.kill()
      resolve(error ? { ...identity, error } : identity)
    }
    const timeout = setTimeout(() => finish('timeout'), 12000)
    const send = (method, id, params) => child.stdin.write(JSON.stringify({ method, id, params }) + '\n')
    child.once('error', () => finish('cli-error'))
    child.once('close', () => finish('cli-error'))
    child.stdin.on('error', () => finish('cli-error'))
    lines.on('line', line => {
      let msg
      try { msg = JSON.parse(line) } catch { return }
      if (msg?.id === 1) {
        if (msg.error) return finish('cli-error')
        send('initialized')
        send('account/read', 2, { refreshToken: false })
      } else if (msg?.id === 2) {
        if (msg.error) return finish('account-error')
        const account = msg.result?.account
        if (!account) return finish('signed-out')
        if (account.type !== 'chatgpt') return finish('chatgpt-required')
        identity = { email: account.email, plan: account.planType }
        send('account/rateLimits/read', 3)
      } else if (msg?.id === 3) {
        const bucket = msg.result?.rateLimitsByLimitId?.codex ?? msg.result?.rateLimits
        const windows = [quotaWindow(bucket?.primary), quotaWindow(bucket?.secondary)].filter(Boolean)
        if (!windows.length) return finish('quota-unavailable')
        identity = { ...identity, windows }
        finish()
      }
    })
    send('initialize', 1, { clientInfo: { name: 'devdeck', version: '1.0.0' } })
  })
}

let pending
module.exports = { codexAccount: () => pending ??= codexAccount().finally(() => { pending = undefined }) }
