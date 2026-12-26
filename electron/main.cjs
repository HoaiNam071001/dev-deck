// Tiến trình chính của app desktop: chạy server DevDeck nội bộ (cổng ngẫu nhiên, chỉ 127.0.0.1) rồi mở cửa sổ không viền trỏ tới nó.
const { app, BrowserWindow, shell, Menu, dialog, ipcMain, Tray, Notification, nativeImage, screen, safeStorage, net } = require('electron')
const { execFile, spawn } = require('child_process')
const fs = require('fs')
const path = require('path')

// Chạy từ mã nguồn (npm run desktop): userData riêng (không đụng khóa single-instance của bản đã cài đang mở).
// Dữ liệu cũng tách riêng vì token được mã hóa bằng khóa gắn với userData, bản dev không giải mã được dữ liệu của bản cài.
if (!app.isPackaged) app.setPath('userData', app.getPath('userData') + '-dev')
// Windows: thông báo hiện tên theo AppUserModelID. Phải trùng appId của electron-builder (shortcut cài đặt mang ID này),
// không thì hiện mặc định "electron.app.DevDeck".
if (process.platform === 'win32') app.setAppUserModelId(app.isPackaged ? 'com.hoainam.devdeck' : 'DevDeck (dev)')
// Dữ liệu (cấu hình, audit log) nằm ở thư mục người dùng, không mất khi cập nhật
process.env.DEVDECK_DATA = path.join(app.getPath('userData'), 'data')

let win = null
let tray = null
let httpServer = null
let attention = 0
let reviewWaiting = 0
const STATE_FILE = path.join(app.getPath('userData'), 'window-state.json')

if (!app.requestSingleInstanceLock()) app.quit()
app.on('second-instance', () => showWindow())

function showWindow() {
  if (!win) return
  if (win.isMinimized()) win.restore()
  win.show(); win.focus()
}

// ---- Nhớ vị trí và kích thước cửa sổ ----
function loadBounds() {
  try {
    const s = JSON.parse(fs.readFileSync(STATE_FILE, 'utf8'))
    const disp = screen.getAllDisplays().find((d) => {
      const a = d.workArea
      return s.x >= a.x - 20 && s.y >= a.y - 20 && s.x < a.x + a.width - 100 && s.y < a.y + a.height - 100
    })
    // Kích thước đã lưu có thể lớn hơn màn hình hiện tại (đổi màn hình / tỉ lệ): kẹp vào vùng làm việc để cửa sổ không tràn mất mép
    const a = (disp || screen.getPrimaryDisplay()).workArea
    // minWidth/minHeight cũng phải kẹp: nếu vùng làm việc nhỏ hơn 1100x700 (màn hình scale cao) thì Electron ép cửa sổ to hơn màn hình
    const minW = Math.min(1100, a.width), minH = Math.min(700, a.height)
    const width = Math.min(Math.max(Number(s.width) || 1280, minW), a.width), height = Math.min(Math.max(Number(s.height) || 800, minH), a.height)
    const pos = disp ? { x: Math.min(Math.max(s.x, a.x), a.x + a.width - width), y: Math.min(Math.max(s.y, a.y), a.y + a.height - height) } : {}
    return { width, height, ...pos, minW, minH, maximized: !!s.maximized }
  } catch {
    const a = screen.getPrimaryDisplay().workArea
    return { width: Math.min(1280, a.width), height: Math.min(800, a.height), minW: Math.min(1100, a.width), minH: Math.min(700, a.height), maximized: false }
  }
}
function saveBounds() {
  if (!win) return
  try { fs.writeFileSync(STATE_FILE, JSON.stringify({ ...win.getNormalBounds(), maximized: win.isMaximized() })) } catch { /* bỏ qua */ }
}

// ---- Thao tác hệ thống: chỉ nhận đường dẫn nằm trong danh sách repo đã quét, không qua shell của người dùng ----
function knownRepo(p) {
  if (typeof p !== 'string') throw new Error('Đường dẫn không hợp lệ')
  return require('../server/git.js').knownRepo(p)
}
// cmd.exe diễn giải các ký tự này, nên từ chối thay vì cố thoát chuỗi
const UNSAFE_FOR_CMD = /[&|<>^%"\r\n]/

function openVSCode(dir) {
  if (process.platform === 'win32') {
    if (UNSAFE_FOR_CMD.test(dir)) throw new Error('Tên thư mục có ký tự đặc biệt, hãy mở VS Code thủ công')
    execFile('cmd.exe', ['/c', 'code', dir], { windowsHide: true }, () => {})
  } else execFile('code', [dir], () => {})
}
function openTerminal(dir) {
  if (process.platform === 'win32') {
    const t = spawn('wt.exe', ['-d', dir], { detached: true, stdio: 'ignore' })
    t.on('error', () => spawn('cmd.exe', ['/c', 'start', 'cmd.exe'], { cwd: dir, detached: true, stdio: 'ignore' }).unref())
    t.unref()
  } else if (process.platform === 'darwin') execFile('open', ['-a', 'Terminal', dir], () => {})
  else spawn('x-terminal-emulator', [], { cwd: dir, detached: true, stdio: 'ignore' }).unref()
}

const liveNotes = new Set()

function setupIpc() {
  const guard = (fn) => async (_e, p) => { try { fn(knownRepo(p)) } catch (e) { return String(e.message || e) } }
  ipcMain.handle('devdeck:version', () => app.getVersion())
  ipcMain.handle('devdeck:openVSCode', guard(openVSCode))
  ipcMain.handle('devdeck:openTerminal', guard(openTerminal))
  ipcMain.handle('devdeck:reveal', guard((d) => shell.showItemInFolder(d)))
  ipcMain.handle('devdeck:pickFolder', async () => {
    const r = await dialog.showOpenDialog(win, { title: 'Chọn thư mục quét', properties: ['openDirectory', 'multiSelections'] })
    return r.canceled ? [] : r.filePaths
  })
  ipcMain.on('devdeck:win', (e, cmd) => {
    const w = BrowserWindow.fromWebContents(e.sender)
    if (!w) return
    if (cmd === 'minimize') w.minimize()
    else if (cmd === 'maximize') w.isMaximized() ? w.unmaximize() : w.maximize()
    else if (cmd === 'close') w.close()
  })
  ipcMain.on('devdeck:notify', (_e, title, body, target, force) => {
    // Mặc định chỉ báo khi cửa sổ không đang được xem (force = người dùng chọn báo cả khi đang xem); bật/tắt do giao diện quyết định
    if (!force && win && win.isFocused()) return
    if (!Notification.isSupported()) return
    const n = new Notification({ title: String(title).slice(0, 120), body: String(body).slice(0, 300) })
    // Giữ tham chiếu tới khi đóng, nếu không bị thu gom rác thì bấm vào không có tác dụng
    liveNotes.add(n)
    const done = () => liveNotes.delete(n)
    n.on('close', done)
    n.on('failed', done)
    n.on('click', () => {
      done()
      showWindow()
      // `target` là khóa MR / PR do giao diện gửi; chỉ chuyển tiếp lại cho giao diện, không dùng ở đây
      win?.webContents.send('devdeck:command', 'open:' + String(target || '').slice(0, 500))
    })
    n.show()
  })
  ipcMain.on('devdeck:attention', (_e, n) => { attention = Math.max(0, n | 0); updateTray() })
  ipcMain.on('devdeck:reviewWaiting', (_e, n) => { reviewWaiting = Math.max(0, n | 0); updateTray() })
}

// ---- Khay hệ thống ----
/** Icon khay: khung cửa sổ bo góc + vạch panel trái (giống bố cục app), vẽ khử răng cưa ở 32px (@2x).
 *  macOS: ảnh template đơn sắc để hệ thống tự tô theo menu bar sáng / tối; nơi khác: màu chính chàm. */
function trayIcon() {
  const mac = process.platform === 'darwin'
  const scale = 2, size = 16 * scale, buf = Buffer.alloc(size * size * 4)
  const [r, g, b] = mac ? [0, 0, 0] : [0x8b, 0x93, 0xff]
  const w = 1.6 // độ dày nét, theo đơn vị 16pt
  // Khoảng cách có dấu tới hình chữ nhật bo góc (tâm 8,8; nửa rộng 6.5, nửa cao 5.5; bo 2)
  const rect = (x, y) => {
    const qx = Math.abs(x - 8) - 6.5 + 2, qy = Math.abs(y - 8) - 5.5 + 2
    return Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - 2
  }
  const inside = (x, y) => Math.abs(rect(x, y)) <= w / 2 || (Math.abs(x - 6) <= w / 2 && y > 2.5 && y < 13.5) || (x > 8.2 && x < 12.3 && Math.abs(y - 6.2) <= 0.7)
  const ss = 4
  for (let py = 0; py < size; py++) for (let px = 0; px < size; px++) {
    let hit = 0
    for (let sy = 0; sy < ss; sy++) for (let sx = 0; sx < ss; sx++) if (inside((px + (sx + 0.5) / ss) / scale, (py + (sy + 0.5) / ss) / scale)) hit++
    const i = (py * size + px) * 4
    buf[i] = b; buf[i + 1] = g; buf[i + 2] = r; buf[i + 3] = Math.round((hit / (ss * ss)) * 255) // BGRA
  }
  const img = nativeImage.createFromBitmap(buf, { width: size, height: size, scaleFactor: scale })
  if (mac) img.setTemplateImage(true)
  return img
}
function updateTray() {
  if (!tray) return
  const tip = [attention ? `${attention} repo cần chú ý` : '', reviewWaiting ? `${reviewWaiting} MR / PR chờ review` : ''].filter(Boolean)
  tray.setToolTip(tip.length ? 'DevDeck · ' + tip.join(' · ') : 'DevDeck')
  // macOS: hiện số việc cần chú ý ngay cạnh icon trên menu bar
  if (process.platform === 'darwin') tray.setTitle(attention + reviewWaiting > 0 ? String(attention + reviewWaiting) : '', { fontType: 'monospacedDigit' })
  tray.setContextMenu(Menu.buildFromTemplate([
    { label: 'Mở DevDeck', click: showWindow },
    { label: `Repo cần chú ý: ${attention}`, enabled: false },
    { label: `MR / PR chờ review: ${reviewWaiting}`, enabled: false },
    { label: 'Quét lại', click: () => { showWindow(); win?.webContents.send('devdeck:command', 'rescan') } },
    { type: 'separator' },
    { label: 'Thoát', click: () => app.quit() },
  ]))
}

async function createWindow() {
  const { start } = require('../server/index.js')
  // Token GitLab / GitHub được mã hóa bằng khóa của hệ điều hành (DPAPI / Keychain) khi có thể
  if (safeStorage.isEncryptionAvailable()) require('../server/remotes').setCrypto({ encrypt: (t) => safeStorage.encryptString(t), decrypt: (b) => safeStorage.decryptString(b) })
  // Chế độ dev: API cố định 4317 (Vite proxy /api về đó), giao diện lấy từ Vite để có hot reload
  const devUrl = process.env.DEVDECK_DEV_URL
  // Cổng cố định để origin (và localStorage: ghim, bộ lọc, cache) không đổi giữa các lần mở app; bận thì lùi về cổng ngẫu nhiên
  const { server, port } = await (devUrl ? start(4317) : start(app.isPackaged ? 47317 : 47318).catch(() => start(0)))
  httpServer = server
  const origin = devUrl || `http://localhost:${port}`

  const b = loadBounds()
  const mac = process.platform === 'darwin'
  win = new BrowserWindow({
    width: b.width, height: b.height, x: b.x, y: b.y, minWidth: b.minW, minHeight: b.minH,
    backgroundColor: '#151719', title: 'DevDeck',
    // Windows/Linux: không viền, giao diện tự vẽ nút; macOS: giữ 3 nút tròn hệ thống
    frame: false, ...(mac ? { frame: true, titleBarStyle: 'hidden', trafficLightPosition: { x: 14, y: 12 } } : {}),
    webPreferences: { contextIsolation: true, nodeIntegration: false, sandbox: true, preload: path.join(__dirname, 'preload.cjs') },
  })
  // Chốt lần cuối: nếu cửa sổ vẫn tràn vùng làm việc (scale DPI lệch lúc tạo) thì kéo lại vào trong
  // Nhiều màn hình khác tỉ lệ DPI: Electron có thể đổi kích thước theo scale của màn hình chính khi tạo cửa sổ ở màn hình phụ,
  // nên đặt lại bounds mong muốn sau khi tạo (lúc này đã biết màn hình đích) rồi mới kẹp theo vùng làm việc của màn hình đó.
  if (!b.maximized) {
    if (b.x !== undefined) win.setBounds({ x: b.x, y: b.y, width: b.width, height: b.height })
    const cur = win.getBounds(), a = screen.getDisplayMatching(cur).workArea
    const w = Math.min(b.width, a.width), h = Math.min(b.height, a.height)
    const x = Math.min(Math.max(cur.x, a.x), a.x + a.width - w), y = Math.min(Math.max(cur.y, a.y), a.y + a.height - h)
    win.setBounds({ x, y, width: w, height: h })
  }
  if (b.maximized) win.maximize()
  win.on('close', saveBounds)
  // Link ngoài mở bằng trình duyệt, không điều hướng cửa sổ app
  win.webContents.setWindowOpenHandler(({ url }) => { if (/^https?:/.test(url)) shell.openExternal(url); return { action: 'deny' } })
  win.webContents.on('will-navigate', (e, url) => { if (!url.startsWith(origin)) { e.preventDefault(); if (/^https?:/.test(url)) shell.openExternal(url) } })
  await win.loadURL(origin + '/')
  win.on('closed', () => { win = null })
}

// Trạng thái cập nhật gửi cho giao diện: { state: 'idle'|'checking'|'none'|'downloading'|'ready'|'manual'|'error'|'unsupported', version?, percent?, message? }
// 'manual': macOS có bản mới nhưng không ghi được vào nơi đang cài, người dùng phải tự thay
let updateStatus = { state: 'idle' }
let manualCheck = false
function setUpdateStatus(s) {
  updateStatus = s
  win?.webContents.send('devdeck:updateStatus', s)
}

const REPO = 'HoaiNam071001/dev-deck'

/** Bản mới đã sẵn sàng (kiểm tra nền): hỏi khởi động lại để cài. */
function askRestart(version, install) {
  dialog.showMessageBox(win ?? undefined, {
    type: 'info', buttons: ['Cập nhật ngay', 'Để sau'], defaultId: 0, cancelId: 1,
    title: 'Có bản mới', message: `DevDeck ${version} đã tải xong.`, detail: 'Khởi động lại để cài bản mới.',
  }).then((r) => { if (r.response === 0) install() })
}

/** macOS: app không ký nên electron-updater không dùng được, tự tải và thay .app (xem mac-update.cjs). */
function setupMacUpdater() {
  const mac = require('./mac-update.cjs')
  const dir = path.join(app.getPath('userData'), 'updates')
  const bundle = mac.bundleOf(process.execPath)
  // Bản Intel chạy qua Rosetta trên máy Apple Silicon thì chuyển luôn sang bản arm64
  const arch = app.runningUnderARM64Translation ? 'arm64' : process.arch
  let staged = null
  const busy = () => ['checking', 'downloading', 'ready'].includes(updateStatus.state)

  const install = () => {
    if (!staged) return
    try {
      mac.swapAfterExit({ pid: process.pid, staged, bundle, log: path.join(app.getPath('userData'), 'update.log') })
      staged = null
      app.quit()
    } catch (e) { setUpdateStatus({ state: 'error', message: String(e?.message || e).slice(0, 200) }) }
  }
  const check = async (manual) => {
    if (busy()) return
    setUpdateStatus({ state: 'checking' })
    try {
      const res = await net.fetch(`https://api.github.com/repos/${REPO}/releases/latest`, { headers: { accept: 'application/vnd.github+json', 'user-agent': 'DevDeck' } })
      if (!res.ok) throw new Error('GitHub trả về ' + res.status)
      const rel = mac.parseRelease(await res.json(), arch)
      if (!rel || !mac.newerVersion(rel.version, app.getVersion())) { setUpdateStatus({ state: 'none' }); return }
      const { version, asset } = rel
      // Bản Mac được đính vào Release sau bản Windows vài phút
      if (!asset) throw new Error(`Bản ${version} chưa có file cho macOS, hãy thử lại sau ít phút`)
      if (!mac.canReplace(bundle)) { setUpdateStatus({ state: 'manual', version }); return }
      setUpdateStatus({ state: 'downloading', version, percent: 0 })
      staged = await mac.prepare({ version, asset, dir, fetch: (url, o) => net.fetch(url, o), onProgress: (percent) => setUpdateStatus({ state: 'downloading', version, percent }) })
      setUpdateStatus({ state: 'ready', version })
      if (!manual) askRestart(version, install)
    } catch (e) {
      console.error('update:', e?.message || e)
      setUpdateStatus({ state: 'error', message: String(e?.message || e).split('\n')[0].slice(0, 200) })
    }
  }
  /** Không ghi được vào chỗ đang cài (chạy từ Downloads, không có quyền): chỉ đường tự thay. */
  const explain = () => dialog.showMessageBox(win ?? undefined, {
    type: 'info', buttons: ['Mở trang tải', 'Đóng'], defaultId: 0, cancelId: 1,
    title: 'Có bản mới', message: `DevDeck ${updateStatus.version} đã phát hành (đang dùng ${app.getVersion()}).`,
    detail: `DevDeck không có quyền ghi vào nơi đang chạy nên không tự cập nhật được. Kéo DevDeck vào thư mục Applications rồi mở lại, hoặc tải DevDeck-${updateStatus.version}-mac-${arch}.zip và thay bản cũ.`,
  }).then((r) => { if (r.response === 0) shell.openExternal(`https://github.com/${REPO}/releases/tag/v${updateStatus.version}`) })

  ipcMain.handle('devdeck:updateCheck', async () => { await check(true); return updateStatus })
  ipcMain.handle('devdeck:updateInstall', () => { if (updateStatus.state === 'ready') install(); else if (updateStatus.state === 'manual') void explain() })
  setTimeout(() => void check(false), 5000)
  setInterval(() => void check(false), 6 * 3600_000).unref?.()
}

function setupUpdater() {
  ipcMain.handle('devdeck:updateStatus', () => updateStatus)
  if (app.isPackaged && process.platform === 'darwin') { setupMacUpdater(); return }
  if (!app.isPackaged) {
    // Bản chạy từ mã nguồn (npm run desktop/dev) không tự cập nhật được
    updateStatus = { state: 'unsupported' }
    ipcMain.handle('devdeck:updateCheck', () => updateStatus)
    ipcMain.handle('devdeck:updateInstall', () => {})
    return
  }
  const { autoUpdater } = require('electron-updater')
  autoUpdater.autoDownload = true
  autoUpdater.on('checking-for-update', () => setUpdateStatus({ state: 'checking' }))
  autoUpdater.on('update-not-available', () => setUpdateStatus({ state: 'none' }))
  autoUpdater.on('update-available', (info) => setUpdateStatus({ state: 'downloading', version: info.version, percent: 0 }))
  autoUpdater.on('download-progress', (p) => setUpdateStatus({ state: 'downloading', version: updateStatus.version, percent: Math.round(p.percent) }))
  autoUpdater.on('update-downloaded', (info) => {
    setUpdateStatus({ state: 'ready', version: info.version })
    // Kiểm tra nền thì hỏi luôn; người dùng tự bấm kiểm tra thì đã thấy nút cài trong giao diện
    if (manualCheck) return
    askRestart(info.version, () => autoUpdater.quitAndInstall())
  })
  autoUpdater.on('error', (e) => {
    console.error('update:', e?.message || e)
    setUpdateStatus({ state: 'error', message: String(e?.message || e).split('\n')[0].slice(0, 200) })
  })
  ipcMain.handle('devdeck:updateCheck', async () => {
    // Đang tải hoặc đã tải xong thì không kiểm tra lại
    if (updateStatus.state === 'checking' || updateStatus.state === 'downloading' || updateStatus.state === 'ready') return updateStatus
    manualCheck = true
    try { await autoUpdater.checkForUpdates() } catch { /* sự kiện 'error' đã báo */ }
    return updateStatus
  })
  ipcMain.handle('devdeck:updateInstall', () => { if (updateStatus.state === 'ready') autoUpdater.quitAndInstall() })
  setTimeout(() => autoUpdater.checkForUpdates().catch(() => {}), 5000)
}

app.whenReady().then(async () => {
  Menu.setApplicationMenu(null)
  setupIpc()
  try { await createWindow() } catch (e) { dialog.showErrorBox('DevDeck không khởi động được', String(e?.message || e)); app.quit(); return }
  tray = new Tray(trayIcon())
  tray.on('click', showWindow)
  updateTray()
  setupUpdater()
})
app.on('window-all-closed', () => app.quit())
app.on('before-quit', () => { try { require('../server/jobs/runner').stopAll() } catch { /* chưa nạp */ } httpServer?.close() })
