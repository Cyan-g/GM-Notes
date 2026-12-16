// GM Notes as a desktop app: one window showing the same pages as index.html, but reading and writing the
// data folder directly (no browser permission). The folder is picked once and remembered.
// Windows installs updates by itself; the Mac app (unsigned) is told about new versions and links to them.
const { app, BrowserWindow, Menu, dialog, ipcMain, shell } = require('electron')
const fs = require('node:fs')
const crypto = require('node:crypto')
const os = require('node:os')
const path = require('node:path')
const { WorldDb, convertFromJson } = require('./db.cjs')
const { createLive } = require('./live.cjs')
const { createDevices, ASK_MS } = require('./devices.cjs')
const { addPairing } = require('../shared/pairs.js')
const { summarizeWorld } = require('../shared/worldSummary.js')
const lockRules = require('./lock.cjs')

const REPO = { owner: 'Cyan-g', repo: 'GM-Notes' }
const RELEASES = `https://github.com/${REPO.owner}/${REPO.repo}/releases/latest`

// ---------- remembered settings ----------

const configFile = () => path.join(app.getPath('userData'), 'config.json')
/** The app was called DnDesk: its remembered settings (data folder, worlds) are copied once into GM Notes' folder. */
function carryOverSettings() {
  try {
    const old = path.join(app.getPath('appData'), 'DnDesk', 'config.json')
    if (!fs.existsSync(configFile()) && fs.existsSync(old)) {
      fs.mkdirSync(path.dirname(configFile()), { recursive: true })
      fs.copyFileSync(old, configFile())
    }
  } catch { /* the app then asks for the data folder */ }
}
carryOverSettings()
function readConfig() {
  // the last good copy when the file is missing or broken (a crash while writing)
  for (const f of [configFile(), configFile() + '.bak']) { try { return JSON.parse(fs.readFileSync(f, 'utf8')) } catch { /* next */ } }
  return {}
}
/** Written to a temporary file and swapped in, with the previous one kept as config.json.bak. */
function writeConfig(c) {
  const f = configFile(), tmp = f + '.tmp'
  fs.mkdirSync(path.dirname(f), { recursive: true })
  fs.writeFileSync(tmp, JSON.stringify(c, null, 1))
  try { if (fs.existsSync(f)) fs.copyFileSync(f, f + '.bak') } catch { /* the backup is a nicety */ }
  fs.renameSync(tmp, f)
}
let config = {}
/** This computer's ID and name, for syncing a world with the user's other devices (made once, kept in config). */
function device() {
  if (!config.deviceId) { config.deviceId = crypto.randomUUID(); config.deviceName ??= os.hostname(); writeConfig(config) }
  return config.deviceId
}

/** The folders the pages may use: the data folder and the folder backups are copied to. */
const ROOTS = { data: 'dataDir', backup: 'backupDir' }
function rootDir(root) {
  // Publishing: <the shared folder chosen for this world>/<world id>. Following: <shared folder>/<followed world id>.
  if (root === 'publish') {
    const id = openWorld().setting('worldId')
    const base = config.publishDirs?.[id]
    if (!base) throw new Error('No shared folder chosen for publishing yet')
    return path.join(base, id)
  }
  if (root === 'shared') {
    const f = followOf(config.dataDir)
    if (!f) throw new Error('This world follows no shared world')
    if (f.here) return copyFeed(f.worldId)
    if (!f.folder) throw new Error("Your GM's live session isn't on this network right now. The world updates when they host again.")
    return path.join(f.folder, f.worldId)
  }
  // What a live session serves: the last "Send now" of this world, kept in the app's own folder.
  if (root === 'live') return path.join(app.getPath('userData'), 'live', openWorld().setting('worldId'))
  // What this world's player copies on this computer read (Share → Add a player on this device), written by "Send now".
  if (root === 'here') return copyFeed(openWorld().setting('worldId'))
  // While GM worlds are locked, only a world that follows a GM's opens.
  if (root === 'data' && !mayOpen(config.dataDir)) throw new Error('GM worlds are locked on this computer: type the PIN in the world list.')
  const key = ROOTS[root]
  if (!key) throw new Error(`Unknown folder "${root}"`)
  const dir = config[key]
  if (!dir) throw new Error(`No ${root} folder chosen yet`)
  return dir
}
/** A path inside a root folder; anything that would lead outside it is refused. */
function inside(root, rel) {
  const dir = path.resolve(rootDir(root))
  const full = path.resolve(dir, String(rel || ''))
  if (full !== dir && !full.startsWith(dir + path.sep)) throw new Error('Path outside the folder')
  return full
}

// ---------- file access for the pages ----------

ipcMain.handle('fs:read', async (_e, root, rel) => {
  // A followed world comes from the GM's live session while it can be reached, else from the shared folder.
  if (root === 'shared') { const b = await live.read(String(rel)); if (b !== undefined) return b }
  const f = inside(root, rel)
  // read without blocking: a big picture on a slow drive (a USB stick) would otherwise freeze the whole app meanwhile
  try { return await fs.promises.readFile(f) } catch (err) { if (err.code === 'ENOENT') return null; throw err }
})
// Small previews of big pictures (the Atlas's map tiles), made by the page and kept on this computer, in the app's own
// folder: never in the world, so nothing is written to its drive or synced. Named by the picture's path, size and
// date, so a changed picture gets a new one. Only for the world's own data folder.
async function previewFile(root, rel, width) {
  if (root !== 'data') return null
  const f = inside(root, rel)
  const st = await fs.promises.stat(f).catch(() => null)
  if (!st) return null
  const key = crypto.createHash('sha1').update(`${f}|${st.size}|${st.mtimeMs}|${Number(width)}`).digest('hex')
  return path.join(app.getPath('userData'), 'previews', `${key}.webp`)
}
ipcMain.handle('fs:preview-read', async (_e, root, rel, width) => {
  const p = await previewFile(root, rel, width)
  return p ? fs.promises.readFile(p).catch(() => null) : null
})
ipcMain.handle('fs:preview-write', async (_e, root, rel, width, bytes) => {
  const p = await previewFile(root, rel, width)
  if (!p) return false
  await fs.promises.mkdir(path.dirname(p), { recursive: true })
  await fs.promises.writeFile(p, Buffer.from(bytes))
  return true
})
ipcMain.handle('fs:write', async (_e, root, rel, bytes) => {
  const f = inside(root, rel)
  fs.mkdirSync(path.dirname(f), { recursive: true })
  // Written to a temporary file first and then swapped in, so a crash or a full disk never leaves half a file.
  const tmp = `${f}.${process.pid}.tmp`
  fs.writeFileSync(tmp, Buffer.from(bytes))
  // A virus scanner or sync tool briefly holding the old file makes the swap fail on Windows: try a few times.
  for (let attempt = 1; ; attempt++) {
    try { fs.renameSync(tmp, f); if (root === 'data') { openWorld().logFile(String(rel), 'put'); devices.changed() } return true } catch (err) {
      if (attempt >= 5 || !['EPERM', 'EBUSY', 'EACCES'].includes(err.code)) { try { fs.unlinkSync(tmp) } catch {} throw err }
      await new Promise(r => setTimeout(r, 200 * attempt))
    }
  }
})
ipcMain.handle('fs:list', (_e, root, rel) => {
  try { return fs.readdirSync(inside(root, rel)) } catch { return [] }
})
// files' sizes and change times, in one call: null for one that isn't there
ipcMain.handle('fs:stats', (_e, root, rels) => (Array.isArray(rels) ? rels : []).map(rel => {
  try { const st = fs.statSync(inside(root, rel)); return { size: st.size, mtime: st.mtimeMs } } catch { return null }
}))
ipcMain.handle('fs:remove', (_e, root, rel) => {
  try { fs.unlinkSync(inside(root, rel)); if (root === 'data') openWorld().logFile(String(rel), 'delete') } catch {}
  return true
})

// ---------- the world's database (data/dndesk.sqlite) ----------

/**
 * Copy the database (a backup) in a worker thread with its own read-only connection, so a slow drive (a USB stick)
 * never freezes the window while the copy is written. SQLite's VACUUM INTO makes a complete, consistent copy.
 */
const { Worker } = require('node:worker_threads')
const COPY_WORKER = `
  const { DatabaseSync } = require('node:sqlite')
  const { workerData: w, parentPort } = require('node:worker_threads')
  try { const db = new DatabaseSync(w.src, { readOnly: true }); db.prepare('VACUUM INTO ?').run(w.dest); db.close(); parentPort.postMessage({ ok: true }) }
  catch (e) { parentPort.postMessage({ ok: false, error: e.message }) }`
function copyInWorker(dest) {
  const src = path.join(rootDir('data'), 'dndesk.sqlite')
  fs.mkdirSync(path.dirname(dest), { recursive: true })
  if (fs.existsSync(dest)) fs.unlinkSync(dest)
  return new Promise((ok, fail) => {
    const w = new Worker(COPY_WORKER, { eval: true, workerData: { src, dest } })
    w.once('message', m => (m.ok ? ok() : fail(new Error(m.error))))
    w.once('error', fail)
  })
}

/** Slow database work is written to slow.log in the app's settings folder, to find what made the window hang. */
function timed(name, fn) {
  return async (...args) => {
    const t = Date.now()
    try { return await fn(...args) } finally {
      const ms = Date.now() - t
      if (ms > 250) { try { fs.appendFileSync(path.join(app.getPath('userData'), 'slow.log'), `${new Date().toISOString()} ${name} ${ms} ms
`) } catch {} }
    }
  }
}
const handleTimed = (channel, fn) => ipcMain.handle(channel, timed(channel, fn))

let world = null
function openWorld() {
  if (!world) world = new WorldDb(rootDir('data'), { device: device() })
  return world
}
function closeWorld() { live.stopAll(); devices.stop(); stopSaver(); world?.close(); world = null }

/**
 * Saves are written in a worker thread with its own connection (saveWorker.cjs): writing to a slow drive (a USB stick
 * can take seconds) never holds up this process, and with it the window. Started with the first save of a world,
 * stopped when the world closes; a save under way then fails rather than landing in another world.
 */
let saver = null
const waiting = new Map()
let saveId = 0
function startSaver() {
  if (saver) return saver
  const w = new Worker(path.join(__dirname, 'saveWorker.cjs'), { workerData: { dir: rootDir('data'), device: device() } })
  const failAll = err => { for (const p of waiting.values()) p.fail(err); waiting.clear() }
  w.on('message', m => {
    const p = waiting.get(m.id)
    if (!p) return
    waiting.delete(m.id)
    if (m.ok) p.ok(m.rev)
    else { const e = new Error(m.error); if (m.conflict) e.conflict = true; p.fail(e) }
  })
  w.on('error', e => { if (saver === w) saver = null; failAll(e) })
  w.on('exit', () => { if (saver === w) saver = null; failAll(new Error('The save was stopped before it was written (the world closed).')) })
  return (saver = w)
}
function stopSaver() { const w = saver; saver = null; w?.terminate() }
const saveInWorker = changes => new Promise((ok, fail) => { const id = ++saveId; waiting.set(id, { ok, fail }); startSaver().postMessage({ id, changes }) })
const stamp = () => { const d = new Date(), p = n => String(n).padStart(2, '0'); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}-${p(d.getHours())}-${p(d.getMinutes())}-${p(d.getSeconds())}` }

/**
 * Load the world. A data folder from before the database (eldoria.json) is converted first; the JSON files stay.
 * An empty folder answers { empty: true }, so the app can offer to start a new world there.
 */
handleTimed('db:load', (_e, types, kinds) => {
  const dir = rootDir('data')
  let converted
  if (!WorldDb.exists(dir)) {
    if (!fs.existsSync(path.join(dir, 'eldoria.json'))) return { empty: true }
    converted = convertFromJson(dir, types, kinds)
  }
  const w = openWorld()
  w.allow(types, kinds)
  const loaded = w.load()
  const ids = identify(w, loaded.data?.meta?.title)
  // the user's other devices with this world: found and kept in touch with (devices.cjs); not while it may be a copy
  copyPending = !!ids.copyOf
  devices.start().catch(() => {})
  return { ...loaded, converted, ...ids }
})
handleTimed('db:create', (_e, d, types, kinds) => openWorld().create(d, types, kinds))
handleTimed('db:save', async (_e, changes) => {
  // changes made in a world that's no longer open (a save under way while switching) never go into this one
  if (changes?.world && changes.world !== openWorld().setting('worldId')) throw new Error('This save belongs to a world that is no longer open; nothing was written.')
  const rev = await saveInWorker(changes)
  devices.changed()
  // A renamed world is renamed in the list of worlds too.
  if (changes?.meta?.title) {
    const id = openWorld().setting('worldId')
    const known = (config.worlds ?? []).find(x => x.id === id && same(x.dir, rootDir('data')))
    if (known && known.title !== changes.meta.title) { known.title = changes.meta.title; writeConfig(config) }
  }
  return rev
})

// ---------- worlds: each in its own folder, with a permanent ID; the app keeps a list of them ----------

const same = (a, b) => path.resolve(a).toLowerCase() === path.resolve(b).toLowerCase()
/** Put a world first in the list (`extra`: { unsettled: true } for a copy not settled yet). */
function remember(id, title, dir, extra = {}) {
  const rest = (config.worlds ?? []).filter(x => !same(x.dir, dir))
  config.worlds = [{ id, title: title || path.basename(dir), dir, opened: new Date().toISOString(), ...extra }, ...rest]
  writeConfig(config)
}
/**
 * The open world's ID (made once, when it has none) and whether it looks like a copy: the same ID in another
 * folder that still holds a world. A world found in a new folder whose old one is gone simply moved.
 */
function identify(w, title) {
  const dir = rootDir('data')
  let worldId = w.setting('worldId')
  if (!worldId) { worldId = crypto.randomUUID(); w.setSetting('worldId', worldId) }
  const other = (config.worlds ?? []).find(x => x.id === worldId && !same(x.dir, dir))
  // listed as a copy not settled yet, so it can be found again (and renamed) until the user says which it is
  if (other && WorldDb.exists(other.dir)) { remember(worldId, title, dir, { unsettled: true }); return { worldId, copyOf: { title: other.title, dir: other.dir } } }
  if (other) config.worlds = config.worlds.filter(x => x !== other)
  remember(worldId, title, dir)
  claimFollow(dir, worldId)
  return { worldId }
}
// ---------- sharing through a shared folder (e.g. Google Drive): publish on the GM's side, follow on a player's ----------

// A follow entry is kept by the follower's folder and carries the follower's own world ID (`me`), stamped when that world
// first opens: an entry whose `me` isn't the world now in the folder, or whose folder holds no world any more, is an old
// one (a new world made where a joined one was) and counts for nothing; a world opened from another folder (moved in Explorer, a USB stick's new drive letter)
// takes its entry along.
const followEntry = dir => (dir ? Object.entries(config.follow ?? {}).find(([d]) => same(d, dir)) : undefined)
function followOf(dir) {
  const f = followEntry(dir)?.[1]
  if (!f) return undefined
  if (!f.me) return f
  // the world it was stamped for is gone from the folder (a new one starts there), or another world is in it
  if (!WorldDb.exists(dir)) return undefined
  const id = idOf(dir)
  return id && f.me !== id ? undefined : f
}
/** The world `worldId` is open in `dir`: its entry gets its ID, or comes along from the folder it was moved from. */
function claimFollow(dir, worldId) {
  const here = followEntry(dir)
  if (here) {
    if (!here[1].me) { here[1].me = worldId; writeConfig(config) }
    return
  }
  const moved = Object.entries(config.follow ?? {}).find(([d, f]) => f.me === worldId && !WorldDb.exists(d))
  if (!moved) return
  const rest = Object.fromEntries(Object.entries(config.follow).filter(([d]) => d !== moved[0]))
  config.follow = { ...rest, [dir]: moved[1] }
  writeConfig(config)
}
/** Whether the world in `dir` is a GM's own: it follows nobody and has entries (a joined world or a player copy whose
 * first update never came is empty, and keeps its entry); can't tell: as if it weren't. */
function ownWorld(dir) {
  try {
    const w = new WorldDb(dir, { readOnly: true })
    try { if (w.setting('follow')) return false; return Object.keys(w.load().data?.entries ?? {}).length > 0 } finally { w.close() }
  } catch { return false }
}
/** Entries from before `me`: stamped once, with the world each folder holds; one whose folder holds a GM's own world
 * (a new world made where a joined one was) is an old entry, and goes. */
function stampFollows() {
  let changed = false
  for (const [d, f] of Object.entries(config.follow ?? {})) {
    if (f.me || !WorldDb.exists(d)) continue
    if (ownWorld(d)) { delete config.follow[d]; changed = true; continue }
    const id = idOf(d)
    if (id) { f.me = id; changed = true }
  }
  if (changed) writeConfig(config)
}
/** The shared folder this world publishes to, if one was chosen. */
// ---------- cards: the page's print layout as a PDF (made first, so the window can show it working), then saved
// where the user says and opened ----------
let cardsPdf = null
ipcMain.handle('cards:make-pdf', async (e, pageSize) => {
  cardsPdf = await e.sender.printToPDF({ pageSize: pageSize === 'Letter' ? 'Letter' : 'A4', printBackground: true, preferCSSPageSize: false, margins: { marginType: 'none' } })
  return cardsPdf.length
})
ipcMain.handle('cards:pdf', async (e, pageSize, name) => {
  const win = BrowserWindow.fromWebContents(e.sender)
  const pdf = cardsPdf ?? await e.sender.printToPDF({ pageSize: pageSize === 'Letter' ? 'Letter' : 'A4', printBackground: true, preferCSSPageSize: false, margins: { marginType: 'none' } })
  cardsPdf = null
  const safe = String(name || 'Cards').replace(/[\\/:*?"<>|]+/g, '').trim() || 'Cards'
  const r = await dialog.showSaveDialog(win, { title: 'Save the cards', defaultPath: path.join(app.getPath('documents'), `${safe}.pdf`), filters: [{ name: 'PDF', extensions: ['pdf'] }] })
  if (r.canceled || !r.filePath) return null
  fs.writeFileSync(r.filePath, pdf)
  shell.openPath(r.filePath)
  return r.filePath
})

// ---------- a page as a PDF (⚙ → Print this page, Ctrl+P): the page in its print styles, saved where the user says
// and opened ----------
ipcMain.handle('page:pdf', async (e, pageSize, name) => {
  const win = BrowserWindow.fromWebContents(e.sender)
  const pdf = await e.sender.printToPDF({ pageSize: pageSize === 'Letter' ? 'Letter' : 'A4', printBackground: true, margins: { marginType: 'custom', top: 0.55, bottom: 0.55, left: 0.55, right: 0.55 } })
  const safe = String(name || 'Page').replace(/[\/:*?"<>|]+/g, '').trim() || 'Page'
  const r = await dialog.showSaveDialog(win, { title: 'Save the page as a PDF', defaultPath: path.join(app.getPath('documents'), `${safe}.pdf`), filters: [{ name: 'PDF', extensions: ['pdf'] }] })
  if (r.canceled || !r.filePath) return null
  fs.writeFileSync(r.filePath, pdf)
  shell.openPath(r.filePath)
  return r.filePath
})

ipcMain.handle('publish:folder', () => config.publishDirs?.[openWorld().setting('worldId')] ?? null)
ipcMain.handle('publish:pick', async e => {
  const id = openWorld().setting('worldId')
  const win = BrowserWindow.fromWebContents(e.sender)
  const r = await dialog.showOpenDialog(win, {
    title: 'Choose the shared folder to publish to (e.g. a Google Drive folder shared with your players)',
    properties: ['openDirectory', 'createDirectory'],
    defaultPath: config.publishDirs?.[id] || undefined,
  })
  if (r.canceled || !r.filePaths[0]) return null
  config.publishDirs = { ...(config.publishDirs ?? {}), [id]: r.filePaths[0] }
  writeConfig(config)
  return r.filePaths[0]
})
/** The worlds published in a folder: each a subfolder named by its ID with a world.json. */
function scanShared(folder) {
  const out = []
  for (const name of (() => { try { return fs.readdirSync(folder) } catch { return [] } })()) {
    try {
      const w = JSON.parse(fs.readFileSync(path.join(folder, name, 'world.json'), 'utf8'))
      if (w?.format === 'dndesk-publish' && w.worldId === name) out.push({ worldId: w.worldId, title: w.title, published: w.published, dataVersion: w.dataVersion })
    } catch {}
  }
  return out
}
/** Pick a shared folder and list the worlds published in it (to join one). */
ipcMain.handle('shared:scan', async e => {
  const win = BrowserWindow.fromWebContents(e.sender)
  const r = await dialog.showOpenDialog(win, {
    title: 'Choose the shared folder your GM publishes to',
    properties: ['openDirectory'],
    defaultPath: config.lastShared || undefined,
  })
  if (r.canceled || !r.filePaths[0]) return null
  config.lastShared = r.filePaths[0]
  writeConfig(config)
  return { folder: r.filePaths[0], worlds: scanShared(r.filePaths[0]) }
})
/** The open world follows this published world from now on. */
/** The open world follows this published world from now on: through a shared folder, a live session, or both. */
ipcMain.handle('shared:follow', (_e, folder, worldId, liveCfg) => {
  // while locked, a GM world's folder can't be made a players' world (it would then open without the PIN)
  if (config.dataDir && !mayOpen(config.dataDir)) notLocked('follow a GM from this world')
  const before = followOf(config.dataDir)
  const keep = before?.worldId === worldId ? before : {}
  const me = world?.setting('worldId')
  const next = { ...keep, worldId, ...(me ? { me } : {}), ...(folder ? { folder } : {}), ...(liveCfg ? { live: { host: liveCfg.host, port: liveCfg.port, code: liveCfg.code } } : {}) }
  const rest = Object.fromEntries(Object.entries(config.follow ?? {}).filter(([d]) => !same(d, config.dataDir)))
  config.follow = { ...rest, [config.dataDir]: next }
  writeConfig(config)
  return true
})

// ---------- one computer for a GM and a player: player copies, and the lock on GM worlds (lock.cjs) ----------

/**
 * A player copy follows a GM world on this computer (its follow entry says `here`): it reads the publish from the
 * app's own folder (player-copies/<world id>), which the GM's "Send now" writes, so no shared folder or network.
 */
const copyFeed = worldId => path.join(app.getPath('userData'), 'player-copies', String(worldId))
/** The open world's player copies on this computer. */
ipcMain.handle('publish:copies', () => {
  const id = openWorld().setting('worldId')
  return (config.worlds ?? []).filter(x => { const f = followOf(x.dir); return f?.here && f.worldId === id && WorldDb.exists(x.dir) }).map(x => ({ dir: x.dir, title: x.title }))
})
/**
 * Make a player copy of the open world, named `name`: a folder in the app's worlds folder that follows it from this
 * computer, opened next (the page starts it there as a joined world, from what "Send now" wrote). Returns the folder.
 */
ipcMain.handle('publish:add-copy', (_e, name) => {
  const worldId = openWorld().setting('worldId')
  if (!worldId) throw new Error('This world has no ID yet.')
  if (!fs.existsSync(path.join(copyFeed(worldId), 'world.json'))) throw new Error('Nothing was sent for the player copy yet.')
  const dir = freeWorldDir(String(name ?? '') || 'Player copy')
  fs.mkdirSync(dir, { recursive: true })
  config.follow = { ...(config.follow ?? {}), [dir]: { worldId, here: true } }
  closeWorld()
  config.dataDir = dir
  config.worldsDir = appWorldsDir()
  writeConfig(config)
  return dir
})

/**
 * A player copy's characters go back to the GM world on this computer, and the GM's side of them comes back: only one
 * world is open at a time, so each writes a file the other reads when it opens (playerCharacters.ts), next to the copy
 * feed: player-copies/<GM world id>.hand-in/<player world id>.json (the player's characters, as a live session sends
 * them) and …hand-back/… (the GM's side of them). Each player copy has one file each way, the latest only.
 */
const mailbox = (box, gmId) => path.join(app.getPath('userData'), 'player-copies', `${gmId}.${box}`)
const safeId = id => typeof id === 'string' && /^[\w.-]{1,100}$/.test(id) && !/^\.+$/.test(id)
function writeMail(file, text) {
  if (typeof text !== 'string' || text.length > 200e6) throw new Error('That is too much to hand in.')
  fs.mkdirSync(path.dirname(file), { recursive: true })
  const tmp = `${file}.tmp`
  fs.writeFileSync(tmp, text)
  fs.renameSync(tmp, file)
}
const readMail = file => { try { return { text: fs.readFileSync(file, 'utf8'), at: fs.statSync(file).mtime.toISOString() } } catch { return null } }
/** In a player copy: hand its characters in for the GM world (true when written). */
ipcMain.handle('publish:hand-in', (_e, text) => {
  const f = followOf(config.dataDir), me = openWorld().setting('worldId')
  if (!f?.here || !safeId(f.worldId) || !safeId(me)) return false
  writeMail(path.join(mailbox('hand-in', f.worldId), `${me}.json`), text)
  return true
})
/** In the GM world: what its player copies handed in, by player world id, with when. */
ipcMain.handle('publish:hand-ins', () => {
  const id = openWorld().setting('worldId'), dir = mailbox('hand-in', id)
  if (!safeId(id) || followOf(config.dataDir) || !fs.existsSync(dir)) return []
  return fs.readdirSync(dir).filter(n => n.endsWith('.json')).map(n => ({ player: n.slice(0, -5), ...readMail(path.join(dir, n)) })).filter(x => x.text != null)
})
/** In the GM world: its side of a player copy's characters, for the copy to read when it opens (only to a copy that handed in). */
ipcMain.handle('publish:hand-back', (_e, player, text) => {
  const id = openWorld().setting('worldId')
  if (!safeId(id) || !safeId(player) || followOf(config.dataDir) || !fs.existsSync(path.join(mailbox('hand-in', id), `${player}.json`))) return false
  writeMail(path.join(mailbox('hand-back', id), `${player}.json`), text)
  return true
})
/** In a player copy: the GM's side of its characters, if the GM world wrote one. */
ipcMain.handle('publish:handed-back', () => {
  const f = followOf(config.dataDir), me = openWorld().setting('worldId')
  if (!f?.here || !safeId(f.worldId) || !safeId(me)) return null
  return readMail(path.join(mailbox('hand-back', f.worldId), `${me}.json`))?.text ?? null
})

/** Whether the PIN was typed since the app started (or GM worlds were locked again). Never kept: a restart locks. */
let unlocked = false
let pinFails = 0
/** A PIN being checked: tries come one at a time, so the wait after wrong ones can't be got round by asking at once. */
let checking = false
const locked = () => !!config.lock && !unlocked
const idOf = dir => (config.worlds ?? []).find(x => same(x.dir, dir))?.id
/**
 * A players' world, which opens while GM worlds are locked: one that follows a GM's (a player copy, a joined world),
 * one made as a player or while locked (config.playerWorlds, by world ID), or a folder with no world in it yet.
 */
const playersWorld = dir => !!followOf(dir) || (config.playerWorlds ?? []).includes(idOf(dir))
  || (fs.existsSync(dir) && !WorldDb.exists(dir) && !fs.existsSync(path.join(dir, 'eldoria.json')))
const mayOpen = dir => lockRules.mayOpen({ lock: config.lock, unlocked, players: playersWorld }, dir)
function notLocked(what) { if (locked()) throw new Error(`GM worlds are locked on this computer: type the PIN in the world list to ${what}.`) }
ipcMain.handle('lock:status', () => ({ set: !!config.lock, locked: locked() }))
/** Set a new PIN, or take the lock away (null); only while unlocked. Only a salted hash of the PIN is kept. */
ipcMain.handle('lock:set', (_e, pin) => {
  notLocked('change the lock')
  if (pin == null) delete config.lock
  else config.lock = lockRules.makeLock(String(pin))
  unlocked = !!config.lock
  writeConfig(config)
  return { set: !!config.lock, locked: locked() }
})
/** Type the PIN: true when it's right (GM worlds open until the app closes or they're locked again). */
ipcMain.handle('lock:unlock', async (_e, pin) => {
  if (!config.lock) return true
  if (checking) return false
  checking = true
  try {
    await new Promise(r => setTimeout(r, lockRules.waitAfter(pinFails)))
    if (!lockRules.checkPin(config.lock, String(pin ?? ''))) { pinFails++; return false }
    pinFails = 0
    unlocked = true
    return true
  } finally { checking = false }
})
/**
 * The open world is a player's (`on`: made in player mode), or no longer (switched to GM mode). One made or switched
 * while locked stays a player's: the lock never shuts a player out of their own world.
 */
ipcMain.handle('worlds:mark-player', (_e, on) => {
  const id = openWorld().setting('worldId')
  if (!id) return false
  const rest = (config.playerWorlds ?? []).filter(x => x !== id)
  config.playerWorlds = on || locked() ? [...rest, id] : rest
  writeConfig(config)
  return true
})
/** Lock GM worlds now; an open GM world is closed (the page saves first and reloads to the start screen). True when the
 * open world was closed. */
ipcMain.handle('lock:lock', () => {
  if (!config.lock) return false
  // the open world is closed first (closing still reads its folder), unless it's a players' world
  const close = !!config.dataDir && !playersWorld(config.dataDir)
  if (close) closeWorld()
  unlocked = false
  return close
})

// ---------- the user's other devices with the same world (devices.cjs; the merge is in src/devicesync) ----------

/** The open world looks like a copy and the user hasn't said yet whether it is: it syncs with no device until then
 * (two copies with one world ID would share the sync markers, and one would silently miss changes). */
let copyPending = false

const devices = createDevices({
  send: (channel, data) => { for (const w of BrowserWindow.getAllWindows()) w.webContents.send(channel, data) },
  me: () => ({ id: device(), name: config.deviceName || os.hostname() }),
  // the open world's ID while it waits for the copy question (a paired device is told so)
  waiting: () => (world && copyPending ? world.setting('worldId') : null),
  world: () => (world && !copyPending ? { db: world, worldId: world.setting('worldId'), title: world.setting('meta')?.title ?? '', dir: rootDir('data') } : null),
  pairs: () => (config.devices ??= {}),
  savePairs: () => writeConfig(config),
  // a device that only connects out (a phone) pushes its changes: the window merges them and says how it went
  apply: (id, batch) => new Promise((resolve, reject) => {
    const reqId = crypto.randomUUID()
    const timer = setTimeout(() => { if (pushes.delete(reqId)) reject(new Error('GM Notes on this computer did not take the changes in time.')) }, 120_000)
    pushes.set(reqId, { resolve: r => { clearTimeout(timer); resolve(r) }, reject: e => { clearTimeout(timer); reject(e) } })
    for (const w of BrowserWindow.getAllWindows()) w.webContents.send('devices:push', { reqId, id, batch })
  }),
  // a device with the right pairing code: whoever is at this computer says whether it may have the world
  allow: who => new Promise(resolve => {
    const reqId = crypto.randomUUID()
    const timer = setTimeout(() => {
      if (!asks.delete(reqId)) return
      for (const w of BrowserWindow.getAllWindows()) { w.flashFrame(false); w.webContents.send('devices:pair-ask-done', reqId) }
      resolve('late')
    }, ASK_MS)
    asks.set(reqId, yes => { clearTimeout(timer); resolve(yes === true) })
    for (const w of BrowserWindow.getAllWindows()) { if (w.isMinimized()) w.restore(); w.show(); w.focus(); w.flashFrame(true); w.webContents.send('devices:pair-ask', { reqId, ...who }) }
  }),
  acceptFile: async (_id, p, data, origin) => {
    const f = inside('data', p)
    fs.mkdirSync(path.dirname(f), { recursive: true })
    fs.writeFileSync(f, data)
    openWorld().logFile(String(p), 'put', origin)
  },
})
/** Pushed batches waiting for the window's answer, by request. */
const pushes = new Map()
/** Devices asking to pair, waiting for the user's yes or no, by request. */
const asks = new Map()
ipcMain.handle('devices:pair-answer', (_e, reqId, yes) => {
  const a = asks.get(String(reqId)); asks.delete(String(reqId))
  for (const w of BrowserWindow.getAllWindows()) w.flashFrame(false)
  a?.(yes === true)
  return !!a
})
ipcMain.handle('devices:push-done', (_e, reqId, result) => {
  const w = pushes.get(String(reqId)); pushes.delete(String(reqId))
  if (!w) return false
  if (result?.error) w.reject(new Error(String(result.error))); else w.resolve({ files: Array.isArray(result?.files) ? result.files : [] })
  return true
})
ipcMain.handle('devices:status', () => devices.status())
ipcMain.handle('devices:pair-start', () => {
  if (copyPending) throw new Error('First answer whether this world is a copy (the question at the top).')
  return devices.startPairing()
})
ipcMain.handle('devices:pair-stop', () => { devices.stopPairing(); return true })
ipcMain.handle('devices:find', () => devices.findPairing())
handleTimed('devices:pull', (_e, id) => devices.pull(String(id)))
ipcMain.handle('devices:pulled', (_e, id, upTo, log) => { devices.pulled(String(id), Number(upTo) || 0, String(log ?? '')); return true })
/** A picture or file from another device, logged as that device's change (`origin`). */
handleTimed('devices:file', async (_e, id, p, origin) => {
  await devices.fetchFile(String(id), String(p))
  openWorld().logFile(String(p), 'put', origin && typeof origin === 'object' ? { at: String(origin.at), device: String(origin.device) } : undefined)
  return true
})
ipcMain.handle('devices:forget', (_e, id) => { devices.forget(String(id)); return true })
ipcMain.handle('devices:nudge', (_e, id) => devices.nudge(String(id)))
ipcMain.handle('devices:retry', (_e, id) => { devices.retry(id ? String(id) : undefined) })
ipcMain.handle('devices:set-name', (_e, name) => { config.deviceName = String(name ?? '').trim().slice(0, 60) || os.hostname(); writeConfig(config); return devices.status() })
/**
 * Join a world another device is pairing (found by devices:find, or typed: "192.168.1.20[:47110]"): the copy goes
 * into a new folder in the app's worlds folder, with a change log of its own, and is opened (the page reloads).
 */
/** This computer's copy of world `id`, if it has one (the open one first, then the one opened last). */
function copyHere(id) {
  const list = [...(config.worlds ?? []).filter(x => same(x.dir, config.dataDir ?? '')), ...(config.worlds ?? [])]
  return list.find(x => x.id === id && fs.existsSync(path.join(x.dir, 'dndesk.sqlite'))) ?? null
}
handleTimed('devices:join', async (e, target, code) => {
  const t = typeof target === 'string' ? devices.parseAddress(target) : target
  if (!t?.host) throw new Error("That doesn't look like an address (e.g. 192.168.1.20).")
  const progress = (label, done, total) => e.sender.send('devices:join-progress', { label, done, total })
  const got = await devices.join(t, String(code ?? ''), progress, id => !!copyHere(id))
  // paired again (or with another computer) while this one has the world already: that copy is paired and synced
  // (only what differs comes, pictures it has stay), no second copy
  const mine = got.copy ? null : copyHere(got.worldId)
  if (!got.copy) {
    if (!mine) throw new Error("This computer's copy of the world is gone: join again to copy it.")
    // the world's other pairings stay; a second computer's own key is kept for it alone (shared/pairs.js)
    const old = config.devices?.[got.worldId]?.peers?.[got.device]
    config.devices = { ...(config.devices ?? {}), [got.worldId]: addPairing(config.devices?.[got.worldId], got, { name: got.name, host: got.host, port: got.port, got: 0, log: '', since: old?.since ?? '' }) }
    closeWorld()
    config.dataDir = mine.dir
    remember(got.worldId, mine.title, mine.dir)
    return mine.dir
  }
  const world = got.copy
  const dir = freeWorldDir(got.title || 'World')
  fs.mkdirSync(dir, { recursive: true })
  fs.writeFileSync(path.join(dir, 'dndesk.sqlite'), world.db)
  for (const f of world.files) {
    const to = path.resolve(dir, ...f.path.split('/'))
    if (!to.startsWith(path.resolve(dir) + path.sep)) continue   // never outside the new world's folder
    fs.mkdirSync(path.dirname(to), { recursive: true }); fs.writeFileSync(to, f.data)
  }
  const copy = new WorldDb(dir, { device: device() })
  try { copy.startOwnLog() } finally { copy.close() }
  // a new copy: pairings left from a copy that is gone don't count, unless they share the key
  config.devices = { ...(config.devices ?? {}), [got.worldId]: addPairing(config.devices?.[got.worldId]?.key === got.key ? config.devices[got.worldId] : null, got, { name: got.name, host: got.host, port: got.port, got: world.seq, log: world.log, since: new Date().toISOString() }) }
  closeWorld()
  config.dataDir = dir
  config.worldsDir = appWorldsDir()
  remember(got.worldId, got.title, dir)
  return dir
})

// ---------- live sessions on the local network (live.cjs) ----------

const live = createLive({
  send: (channel, data) => { for (const w of BrowserWindow.getAllWindows()) w.webContents.send(channel, data) },
  saveLiveHost: (host, port) => {
    const f = followOf(config.dataDir)
    if (f?.live && (f.live.host !== host || f.live.port !== port)) { f.live.host = host; f.live.port = port; writeConfig(config) }
  },
})
/**
 * The open world's code for live sessions. The world keeps it (meta.liveCode, synced to the user's other devices, never
 * published), so hosting from the laptop instead of the desktop takes the same code; the page passes it in. A world
 * without one yet takes the code this computer used for it before (players have it saved), else a new one. Kept here
 * too, for that. `renew`: a new code ("New code").
 */
function liveCode(fromWorld, renew = false) {
  const id = openWorld().setting('worldId')
  const known = typeof fromWorld === 'string' && /^[A-Z0-9]{4}-[A-Z0-9]{4}$/.test(fromWorld) ? fromWorld : config.liveCodes?.[id]
  const code = renew || !known ? live.newCode() : known
  if (config.liveCodes?.[id] !== code) { config.liveCodes = { ...(config.liveCodes ?? {}), [id]: code }; writeConfig(config) }
  return code
}
ipcMain.handle('live:host-status', () => live.hostStatus())
ipcMain.handle('live:host-start', (_e, title, code) => live.startHost({ worldId: openWorld().setting('worldId'), title: String(title ?? ''), dir: rootDir('live'), code: liveCode(code) }))
ipcMain.handle('live:host-stop', () => { live.stopHost(); return true })
ipcMain.handle('live:new-code', () => { const c = liveCode(null, true); live.changeCode(c); return c })
ipcMain.handle('live:sent', () => { live.sent(); return true })
ipcMain.handle('live:discover', () => live.discover())
/** Check a code with a session: found by discovery ({ host, port }) or typed ("192.168.1.20[:47100]"). */
ipcMain.handle('live:check', (_e, target, code) => {
  const t = typeof target === 'string' ? live.parseAddress(target) : target
  if (!t) return { error: "That doesn't look like an address (e.g. 192.168.1.20)." }
  return live.check(t, code).then(r => (r.ok ? { ...r, host: t.host, port: t.port } : r))
})
/** Keep in touch with the followed world's live session, if it has one (`who`: the name the GM sees). */
ipcMain.handle('live:follow', (_e, who) => {
  const f = followOf(config.dataDir)
  // `me`: this world's ID, so the GM's app sends it what's shared of its own characters
  if (f?.live) live.followLive({ worldId: f.worldId, ...f.live, who: String(who ?? ''), me: openWorld().setting('worldId') ?? '' }); else live.stopPlayer()
  return live.playerStatus()
})
ipcMain.handle('live:player-status', () => live.playerStatus())
ipcMain.handle('live:send-characters', (_e, text) => live.sendCharacters(String(text ?? '')))
ipcMain.handle('live:send-shared', (_e, text) => live.sendShared(String(text ?? '')))
// the board (src/board): the GM shows or takes down; a player's buy or sell, answered by the GM's window
ipcMain.handle('live:set-board', (_e, text) => live.setBoard(text == null ? null : String(text)))
ipcMain.handle('live:answer-trade', (_e, id, result) => live.answerTrade(Number(id), result))
ipcMain.handle('live:trade', (_e, text) => live.trade(String(text ?? '')))
ipcMain.handle('shared:get', () => followOf(config.dataDir) ?? null)

/** The known worlds, last opened first, with whether their folder still holds a world. */
ipcMain.handle('worlds:list', () => {
  const current = config.dataDir
  return {
    current,
    worldsDir: appWorldsDir(),
    // while GM worlds are locked, only those that may open are listed (the list shows a "GM… 🔒" row for the rest)
    worlds: (config.worlds ?? []).filter(x => mayOpen(x.dir))
      .map(x => {
        // a players' world says so: one that follows a GM's (with the GM world's name when it's known here), or one made as a player
        const f = followOf(x.dir), gm = f && (config.worlds ?? []).find(y => y.id === f.worldId)?.title
        const player = f ? { player: 'follows', ...(gm ? { follows: gm } : {}) } : (config.playerWorlds ?? []).includes(x.id) ? { player: 'own' } : {}
        return { ...x, exists: WorldDb.exists(x.dir), current: !!current && same(x.dir, current), inApp: inAppWorlds(x.dir), ...(f?.here ? { playerCopy: true } : {}), ...player }
      }),
    locked: locked(), lockSet: !!config.lock,
  }
})
/**
 * Move a world into the app's worlds folder: copied there (pictures, files and backups too), checked, and the app
 * switched to the copy; the old folder is renamed "… (moved to GM Notes)", not deleted, so nothing is lost if
 * something went wrong. Returns the new folder.
 */
ipcMain.handle('worlds:move', (_e, dir) => {
  notLocked('move a world')
  if (!dir || !WorldDb.exists(dir)) throw new Error('There is no world in that folder.')
  if (inAppWorlds(dir)) return dir
  const known = (config.worlds ?? []).find(x => same(x.dir, dir))
  const to = freeWorldDir(known?.title || path.basename(path.resolve(dir)))
  const wasOpen = !!config.dataDir && same(config.dataDir, dir)
  if (wasOpen) closeWorld()
  fs.cpSync(dir, to, { recursive: true, errorOnExist: true, preserveTimestamps: true })
  if (!WorldDb.exists(to)) throw new Error('The copy has no world in it; the world stays where it was.')
  const db = path.join(dir, 'dndesk.sqlite'), copy = path.join(to, 'dndesk.sqlite')
  if (fs.existsSync(db) && fs.statSync(db).size !== fs.statSync(copy).size) throw new Error('The copy differs from the world; it stays where it was.')
  const moveIn = p => (p && (same(p, dir) || path.resolve(p).toLowerCase().startsWith(path.resolve(dir).toLowerCase() + path.sep)) ? path.join(to, path.relative(dir, p)) : p)
  config.worlds = (config.worlds ?? []).map(x => (same(x.dir, dir) ? { ...x, dir: to } : x))
  if (wasOpen) config.dataDir = to
  config.backupDir = moveIn(config.backupDir)
  if (config.follow) config.follow = Object.fromEntries(Object.entries(config.follow).map(([d, f]) => [same(d, dir) ? to : d, f]))
  config.worldsDir = appWorldsDir()
  writeConfig(config)
  let old = `${dir} (moved to GM Notes)`
  for (let n = 2; fs.existsSync(old); n++) old = `${dir} (moved to GM Notes ${n})`
  try { fs.renameSync(dir, old) } catch { /* in use: it stays as it is; the app uses the copy now */ }
  return to
})
// ---- copying entries to another world: the copy waits in its folder (incoming/) until that world opens ----
/** A known world's folder other than the open one (only those can be read or copied to). */
function otherWorld(dir) {
  if (!dir || !(config.worlds ?? []).some(x => same(x.dir, dir)) || (config.dataDir && same(config.dataDir, dir))) throw new Error('That isn\'t one of your other worlds.')
  if (!WorldDb.exists(dir)) throw new Error('There is no world in that folder any more.')
  if (!mayOpen(dir)) throw new Error('GM worlds are locked on this computer.')
  return dir
}
/** Another world in a few numbers, to tell two copies apart ("Which is this?"). */
ipcMain.handle('worlds:summary', (_e, dir) => {
  const w = new WorldDb(otherWorld(dir), { readOnly: true })
  try { return summarizeWorld(w.load().data) } finally { w.close() }
})
/** Another world's entries, just enough to tell what it has (id, type, name, other names). */
ipcMain.handle('worlds:entries', (_e, dir) => {
  const w = new WorldDb(otherWorld(dir), { readOnly: true })
  try { return Object.values(w.load().data.entries).map(e => ({ id: e.id, type: e.type, name: e.name, aliases: e.aliases ?? [] })) } finally { w.close() }
})
/** Put a copy (an export file's text) into another world; it's imported when that world opens. */
ipcMain.handle('worlds:copy-to', (_e, dir, text) => {
  const inbox = path.join(otherWorld(dir), 'incoming')
  fs.mkdirSync(inbox, { recursive: true })
  const name = `copy-${new Date().toISOString().replace(/[:.]/g, '-')}.dndesk.json`
  fs.writeFileSync(path.join(inbox, name), String(text ?? ''), 'utf8')
  return true
})
/** The copies waiting for the open world (oldest first). They stay in its folder until imported (worlds:copy-done):
 * a preview closed, a copy that can't be read or a crash loses none. */
ipcMain.handle('worlds:take-copies', () => {
  const inbox = config.dataDir && path.join(config.dataDir, 'incoming')
  if (!inbox || !fs.existsSync(inbox)) return []
  return fs.readdirSync(inbox).filter(f => f.endsWith('.dndesk.json')).sort().map(f => ({ name: f, text: fs.readFileSync(path.join(inbox, f), 'utf8') }))
})
/** A waiting copy was imported: out of the folder. */
ipcMain.handle('worlds:copy-done', (_e, name) => {
  const inbox = config.dataDir && path.join(config.dataDir, 'incoming')
  if (!inbox || typeof name !== 'string' || !/^[^/\\]+\.dndesk\.json$/.test(name)) return false
  try { fs.rmSync(path.join(inbox, name)) } catch { return false }
  return true
})
/** Open another world (the pages reload afterwards). */
ipcMain.handle('worlds:switch', (_e, dir) => {
  if (!dir || !WorldDb.exists(dir)) throw new Error('There is no world in that folder any more.')
  if (!mayOpen(dir)) throw new Error('GM worlds are locked on this computer: type the PIN in the world list.')
  closeWorld()
  // handing the computer to the player: opening a players' world locks GM worlds again (when there's a PIN; after the
  // open world is closed, which still reads its folder)
  if (config.lock && playersWorld(dir)) unlocked = false
  config.dataDir = dir
  writeConfig(config)
  return true
})
/** Take a world off the list. Its folder and data stay where they are. */
ipcMain.handle('worlds:forget', (_e, dir) => {
  if (!mayOpen(dir)) notLocked('take a world off the list')
  config.worlds = (config.worlds ?? []).filter(x => !same(x.dir, dir))
  writeConfig(config)
  return true
})
/** Where worlds live: the app's own folder (%APPDATA%\gm-notes\Worlds), so nobody has to keep track of a folder. */
const appWorldsDir = () => path.join(app.getPath('userData'), 'Worlds')
/** A free folder for a world called `name` in the app's worlds folder. */
function freeWorldDir(name) {
  const root = appWorldsDir()
  fs.mkdirSync(root, { recursive: true })
  const base = String(name || 'New world').replace(/[\\/:*?"<>|]+/g, '').replace(/\s+/g, ' ').trim() || 'New world'
  let dir = path.join(root, base)
  for (let n = 2; fs.existsSync(dir); n++) dir = path.join(root, `${base} ${n}`)
  return dir
}
const inAppWorlds = dir => !!dir && path.resolve(dir).toLowerCase().startsWith(path.resolve(appWorldsDir()).toLowerCase() + path.sep)
/** Make the folder for a new world in the app's worlds folder and switch to it; the pages then start the world there. */
ipcMain.handle('worlds:create', async (_e, name) => {
  const dir = freeWorldDir(name)
  config.worldsDir = appWorldsDir()
  fs.mkdirSync(dir, { recursive: true })
  closeWorld()
  config.dataDir = dir
  writeConfig(config)
  return dir
})
/** The open world is a copy: give it its own ID, so it's a world of its own. */
ipcMain.handle('worlds:new-id', (_e, title) => {
  const w = openWorld()
  const old = w.setting('worldId'), worldId = crypto.randomUUID()
  w.setSetting('worldId', worldId)
  // the other copy keeps the old ID, alone now: no longer a copy to settle
  for (const x of config.worlds ?? []) if (x.id === old) delete x.unsettled
  remember(worldId, title, rootDir('data'))
  copyPending = false
  devices.start().catch(() => {})
  return worldId
})
/** The open world is the same world, moved: the list forgets its old folder. */
ipcMain.handle('worlds:moved', (_e, title) => {
  const worldId = openWorld().setting('worldId')
  config.worlds = (config.worlds ?? []).filter(x => x.id !== worldId)
  remember(worldId, title, rootDir('data'))
  copyPending = false
  devices.start().catch(() => {})
  return true
})
// syncing with the user's other devices (src/sync): this world's changes after a point, and its own latest lines
handleTimed('sync:lines', (_e, keys) => openWorld().linesOf(Array.isArray(keys) ? keys.map(String) : []))
handleTimed('db:history', (_e, id) => openWorld().history(id))
handleTimed('db:deleted', () => openWorld().deleted())
/** A copy of the database: an automatic backup in data/backups, or into the backup folder. */
handleTimed('db:copy-to', async (_e, root, rel) => { await copyInWorker(inside(root, rel)); return true })
/** Go back to a backup: the current database is kept as a backup first, then replaced. */
handleTimed('db:restore', (_e, name) => {
  const dir = rootDir('data')
  const src = inside('data', `backups/${name}`)
  if (!fs.existsSync(src)) throw new Error(`No backup called ${name}`)
  // The backup must be a sound database before anything is replaced.
  const { DatabaseSync } = require('node:sqlite')
  const test = new DatabaseSync(src, { readOnly: true })
  try { if (test.prepare('PRAGMA integrity_check').get().integrity_check !== 'ok') throw new Error(`${name} is damaged`) } finally { test.close() }
  openWorld().copyTo(inside('data', `backups/before-restore-${stamp()}.sqlite`))
  const before = openWorld().ids()
  closeWorld()
  fs.copyFileSync(src, path.join(dir, 'dndesk.sqlite'))
  // the restored database's change log is an old one: a new ID, so other devices sync everything again, and the
  // restored world logged as changed now, so it spreads to them (their newer versions give way)
  const w = openWorld()
  w.newLog()
  w.logRestored(before)
  return true
})

// ---------- choosing folders ----------

/** The players' world opened last (one that opens while GM worlds are locked), if there is one. */
const lastPlayersWorld = () => [...(config.worlds ?? [])].sort((a, b) => String(b.opened).localeCompare(String(a.opened)))
  .find(x => WorldDb.exists(x.dir) && playersWorld(x.dir))?.dir
ipcMain.handle('folder:get', (_e, root) => {
  // a locked GM world isn't opened on start: the players' world opened last opens instead (a player at a shared computer
  // gets their own), else the start screen lists what may open
  if (root === 'data' && config.dataDir && fs.existsSync(config.dataDir) && !mayOpen(config.dataDir)) {
    const next = lastPlayersWorld()
    if (!next) return null
    config.dataDir = next
    writeConfig(config)
  }
  const dir = config[ROOTS[root]]
  return dir && fs.existsSync(dir) && (root !== 'data' || mayOpen(dir)) ? dir : null
})
/**
 * Pick a folder with the system dialog. For the data folder, picking the folder that holds `data`
 * (the app's folder on the stick) works too.
 */
ipcMain.handle('folder:pick', async (e, root) => {
  if (root === 'data') notLocked('open a world from its folder')
  const win = BrowserWindow.fromWebContents(e.sender)
  const r = await dialog.showOpenDialog(win, {
    title: root === 'data' ? 'Choose the data folder' : 'Choose where to copy backups',
    properties: ['openDirectory', 'createDirectory'],
    defaultPath: config[ROOTS[root]] || undefined,
  })
  if (r.canceled || !r.filePaths[0]) return null
  let dir = r.filePaths[0]
  // Picking the folder that holds data/ means data/ itself.
  const world = d => WorldDb.exists(d) || fs.existsSync(path.join(d, 'eldoria.json'))
  if (root === 'data' && !world(dir) && world(path.join(dir, 'data'))) dir = path.join(dir, 'data')
  if (root === 'data') closeWorld()
  config[ROOTS[root]] = dir
  writeConfig(config)
  return dir
})

// ---------- about the app, links ----------

ipcMain.handle('app:info', () => ({ version: app.getVersion(), platform: process.platform, packaged: app.isPackaged }))
ipcMain.handle('app:open', (_e, url) => {
  if (/^https:\/\//.test(String(url))) shell.openExternal(url)
  return true
})
ipcMain.handle('app:show-folder', (_e, root) => { try { shell.openPath(rootDir(root)) } catch {} return true })

// ---------- updates (updates.cjs) ----------

const updates = require('./updates.cjs')({ repo: REPO, releases: RELEASES })
ipcMain.handle('update:install', () => { updates.install(); return true })

// ---------- the window ----------

function createWindow() {
  const win = new BrowserWindow({
    width: 1440, height: 920, minWidth: 720, minHeight: 500,
    title: 'GM Notes',
    backgroundColor: '#17120e',
    webPreferences: { preload: path.join(__dirname, 'preload.cjs'), contextIsolation: true, sandbox: true, nodeIntegration: false },
  })
  // Links to web pages open in the normal browser, never inside the app.
  win.webContents.setWindowOpenHandler(({ url }) => { if (/^https?:\/\//.test(url)) shell.openExternal(url); return { action: 'deny' } })
  const page = require('node:url').pathToFileURL(path.join(__dirname, '..', 'dist', 'index.html')).href
  win.webContents.on('will-navigate', (ev, url) => { if (url.split('#')[0] !== page) { ev.preventDefault(); if (/^https?:\/\//.test(url)) shell.openExternal(url) } })
  win.loadFile(path.join(__dirname, '..', 'dist', 'index.html'))
  win.webContents.once('did-finish-load', () => updates.check(win))
  return win
}

// One copy at a time: a second start brings the open window to the front instead (two would overwrite each other).
if (!app.requestSingleInstanceLock()) app.quit()
else {
  app.on('second-instance', () => { const w = BrowserWindow.getAllWindows()[0]; if (w) { if (w.isMinimized()) w.restore(); w.focus() } })
  app.whenReady().then(() => {
    config = readConfig()
    stampFollows()
    // The Mac keeps a standard menu (copy, paste, quit), but without Close Window: Cmd+W closes the app's open tab
    // (App.vue), and the menu's shortcut would take it first and close the window. Windows needs none, the app has its own.
    // The installed app's View menu has no developer tools: they'd reach past the PIN lock on GM worlds. The dev build keeps them.
    const view = app.isPackaged
      ? { label: 'View', submenu: [{ role: 'resetZoom' }, { role: 'zoomIn' }, { role: 'zoomOut' }, { type: 'separator' }, { role: 'togglefullscreen' }] }
      : { role: 'viewMenu' }
    if (process.platform !== 'darwin') Menu.setApplicationMenu(null)
    else Menu.setApplicationMenu(Menu.buildFromTemplate([{ role: 'appMenu' }, { role: 'editMenu' }, view, { label: 'Window', submenu: [{ role: 'minimize' }, { role: 'zoom' }, { type: 'separator' }, { role: 'front' }] }]))
    createWindow()
    app.on('activate', () => { if (!BrowserWindow.getAllWindows().length) createWindow() })
  })
  app.on('window-all-closed', () => app.quit())
  app.on('will-quit', closeWorld)
}
