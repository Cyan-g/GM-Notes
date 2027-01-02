// GM Notes as a desktop app: one window showing the same pages as index.html, but reading and writing the
// data folder directly (no browser permission). The folder is picked once and remembered.
// Windows installs updates by itself; the Mac app (unsigned) is told about new versions and links to them.
const { app, BrowserWindow, Menu, dialog, ipcMain, safeStorage, shell } = require('electron')
const fs = require('node:fs')
const crypto = require('node:crypto')
const os = require('node:os')
const path = require('node:path')
const { WorldDb, convertFromJson } = require('./db.cjs')
const { createLive } = require('./live.cjs')
const { createDevices, ASK_MS } = require('./devices.cjs')
const { createTalespire, newKey } = require('./talespire.cjs')
const tsInstall = require('./talespireInstall.cjs')
const { addPairing } = require('../shared/pairs.js')
const { createW2g } = require('../shared/w2g.js')
const { createDbWorkers } = require('./dbWorkers.cjs')
const { createWorlds } = require('./worlds.cjs')
const { createSharing } = require('./sharing.cjs')
const { createSharedComputer, copyFeed } = require('./sharedComputer.cjs')
const { same, appWorldsDir, freeWorldDir } = require('./worldFolders.cjs')
const registerPdf = require('./pdf.cjs')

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
  try { fs.unlinkSync(inside(root, rel)); if (root === 'data') { openWorld().logFile(String(rel), 'delete'); devices.changed() } } catch {}
  return true
})

// ---------- the world's database (data/dndesk.sqlite) ----------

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
function closeWorld() { live.stopAll(); devices.stop(); stopSaver(); world?.close(); world = null; talespire.changed() }

// copies (backups) and saves are written in worker threads (dbWorkers.cjs)
const { copyInWorker, saveInWorker, stopSaver } = createDbWorkers({ dataDir: () => rootDir('data'), device })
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
  talespire.changed()
  return { ...loaded, converted, ...ids }
})
handleTimed('db:create', (_e, d, types, kinds) => openWorld().create(d, types, kinds))
handleTimed('db:save', async (_e, changes) => {
  // changes made in a world that's no longer open (a save under way while switching) never go into this one
  if (changes?.world && changes.world !== openWorld().setting('worldId')) throw new Error('This save belongs to a world that is no longer open; nothing was written.')
  const rev = await saveInWorker(changes)
  devices.changed()
  talespire.changed()
  // A renamed world is renamed in the list of worlds too.
  if (changes?.meta?.title) {
    const id = openWorld().setting('worldId')
    const known = (config.worlds ?? []).find(x => x.id === id && same(x.dir, rootDir('data')))
    if (known && known.title !== changes.meta.title) { known.title = changes.meta.title; writeConfig(config) }
  }
  return rev
})
// syncing with the user's other devices (src/sync): this world's changes after a point, and its own latest lines
handleTimed('sync:lines', (_e, keys) => openWorld().linesOf(Array.isArray(keys) ? keys.map(String) : []))
handleTimed('db:history', (_e, id) => openWorld().history(id))
handleTimed('db:deleted', () => openWorld().deleted())
handleTimed('db:in-history', (_e, paths) => openWorld().inHistory(Array.isArray(paths) ? paths.map(String) : []))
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

// ---------- worlds (worlds.cjs), sharing through a shared folder (sharing.cjs), and one computer for a GM and a
// player: player copies and the lock on GM worlds (sharedComputer.cjs) ----------

const sharing = createSharing({
  config: () => config, writeConfig, openWorld, world: () => world,
  // the lock's, made just below
  mayOpen: dir => mayOpen(dir), notLocked: what => notLocked(what),
})
const { followOf, stampFollows } = sharing
const gmLock = createSharedComputer({ config: () => config, writeConfig, openWorld, closeWorld, followOf, idOf: sharing.idOf })
const { mayOpen, notLocked, playersWorld } = gmLock
const { remember, identify } = createWorlds({
  config: () => config, writeConfig, openWorld, closeWorld, rootDir, followOf, claimFollow: sharing.claimFollow,
  mayOpen, notLocked, locked: gmLock.locked, playersWorld, relock: gmLock.relock,
  // the open world no longer waits for the copy question: it syncs with the user's other devices from now on
  settled: () => { copyPending = false; devices.start().catch(() => {}) },
})

// ---------- cards and pages as PDFs (pdf.cjs) ----------

registerPdf()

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

// ---------- Watch2Gether (shared/w2g.js): music links played in the GM's room ----------

/** Its settings in config.w2g: the room, and the key, encrypted with the system's own store where there is one. */
const w2g = createW2g({
  load() {
    const c = config.w2g ?? {}
    let key = c.key
    if (c.sealed) try { key = safeStorage.decryptString(Buffer.from(c.sealed, 'base64')) } catch { /* another user's or computer's: typed again */ }
    return { key, room: c.room }
  },
  save({ key, room }) {
    const kept = !key ? {} : safeStorage.isEncryptionAvailable() ? { sealed: safeStorage.encryptString(key).toString('base64') } : { key }
    config.w2g = { ...kept, ...(room ? { room } : {}) }
    writeConfig(config)
  },
  async post(url, body) {
    const r = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json', accept: 'application/json' }, body: JSON.stringify(body), signal: AbortSignal.timeout(15_000) })
    return { status: r.status, data: await r.json().catch(() => null) }
  },
  // (a stand-in for tests, in development only)
  api: (!app.isPackaged && process.env.GMN_W2G_API) || undefined,
})
ipcMain.handle('w2g:status', () => w2g.status())
ipcMain.handle('w2g:set', (_e, c) => w2g.set(c))
ipcMain.handle('w2g:new-room', (_e, url) => w2g.newRoom(url))
ipcMain.handle('w2g:play', (_e, x) => w2g.play(x))

// ---------- the TaleSpire panel (talespire.cjs): the open world, read-only, for TaleSpire on this computer ----------

const talespire = createTalespire({
  send: (channel, data) => { for (const w of BrowserWindow.getAllWindows()) w.webContents.send(channel, data) },
  // none while no world is open, or GM worlds are locked (rootDir says so)
  world: () => { try { return world ? { db: world, dir: rootDir('data') } : null } catch { return null } },
  dist: path.join(__dirname, '..', 'dist'),
  // whether GM Notes is added to TaleSpire (talespireInstall.cjs), with this key
  extra: () => tsInstall.installState(app.getPath('home'), config.talespire?.key ?? '', app.getVersion()),
})
/** Its settings in config: on (it starts with the app) and the key the Symbiote's address carries. Off until switched on. */
const tsConfig = () => (config.talespire ??= {})
ipcMain.handle('talespire:status', () => talespire.status())
ipcMain.handle('talespire:start', async () => {
  const c = tsConfig()
  c.key ??= newKey(); c.on = true
  writeConfig(config)
  return talespire.start(c.key)
})
ipcMain.handle('talespire:stop', () => { tsConfig().on = false; writeConfig(config); talespire.stop(); return talespire.status() })
/** A new key: the panel added to TaleSpire before no longer gets in (it has to be added again). */
ipcMain.handle('talespire:new-key', async () => {
  const c = tsConfig()
  c.key = newKey()
  writeConfig(config)
  // the Symbiote in TaleSpire gets it too (its key.js: nothing to download)
  tsInstall.writeKey(app.getPath('home'), c.key)
  return c.on ? talespire.start(c.key) : talespire.status()
})
/**
 * Add GM Notes to TaleSpire (its Symbiotes folder): the Symbiote of this version downloaded from GitHub (or the latest
 * release's), with this key; switched on with it, since the panel needs the server.
 */
ipcMain.handle('talespire:install', async () => {
  const symbiote = await tsInstall.downloadSymbiote(REPO, app.getVersion())
  const c = tsConfig()
  c.key ??= newKey(); c.on = true
  c.symbioteTried = app.getVersion()
  writeConfig(config)
  tsInstall.install(app.getPath('home'), c.key, symbiote)
  return talespire.start(c.key)
})
/**
 * On start: the Symbiote in TaleSpire kept at this version (after GM Notes updated, its own version's downloaded, once
 * per version: a failed try leaves the old one) and with this key. Nothing when it isn't added.
 */
async function keepSymbioteCurrent() {
  const home = app.getPath('home'), c = config.talespire
  const i = process.platform === 'win32' && c?.key ? tsInstall.installed(home) : null
  if (!i) return
  if (i.key !== c.key) tsInstall.writeKey(home, c.key)
  if (i.version !== app.getVersion() && c.symbioteTried !== app.getVersion()) {
    try {
      const s = await tsInstall.downloadSymbiote(REPO, app.getVersion())
      if (s.version !== i.version) tsInstall.install(home, c.key, s)
      c.symbioteTried = app.getVersion()
      writeConfig(config)
    } catch { /* offline: tried again next start; the TaleSpire dialog shows its version and Update it */ }
  }
  talespire.tell()
}
ipcMain.handle('talespire:uninstall', () => { tsInstall.uninstall(app.getPath('home')); return talespire.status() })

// ---------- live sessions on the local network (live.cjs) ----------

const live = createLive({
  send: (channel, data) => { for (const w of BrowserWindow.getAllWindows()) w.webContents.send(channel, data) },
  saveLiveHost: (host, port) => {
    const f = followOf(config.dataDir)
    if (f?.live && (f.live.host !== host || f.live.port !== port)) { f.live.host = host; f.live.port = port; writeConfig(config) }
  },
  // joined with a code saved before the sealed sessions: keep this app's own key instead of the code
  saveLiveDevice: device => {
    const f = followOf(config.dataDir)
    if (f?.live) { f.live.device = { id: device.id, key: device.key }; delete f.live.code; writeConfig(config) }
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
// `devices`: the players' apps the world knows (meta.liveDevices)
ipcMain.handle('live:host-start', (_e, title, code, devices) => live.startHost({ worldId: openWorld().setting('worldId'), title: String(title ?? ''), dir: rootDir('live'), code: liveCode(code), devices }))
ipcMain.handle('live:host-stop', () => { live.stopHost(); return true })
ipcMain.handle('live:new-code', () => { const c = liveCode(null, true); live.changeCode(c); return c })
ipcMain.handle('live:cut-off', (_e, id) => live.cutOff(String(id ?? '')))
ipcMain.handle('live:sent', () => { live.sent(); return true })
ipcMain.handle('live:discover', () => live.discover())
/** Join a session with its code (found by discovery, { host, port }, or typed, "192.168.1.20[:47100]"): this app's key. */
ipcMain.handle('live:join', (_e, target, code, who) => {
  const t = typeof target === 'string' ? live.parseAddress(target) : target
  if (!t) return { error: "That doesn't look like an address (e.g. 192.168.1.20)." }
  return live.join(t, String(code ?? ''), String(who ?? '')).then(r => (r.ok ? { ...r, host: t.host, port: t.port } : r))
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
    // backgroundThrottling off: a sync or a download the page has going keeps its pace while the window is minimized or
    // behind another (Chromium would slow the page's timers to once a second, then once a minute)
    webPreferences: { preload: path.join(__dirname, 'preload.cjs'), contextIsolation: true, sandbox: true, nodeIntegration: false, backgroundThrottling: false },
  })
  // Links to web pages open in the normal browser, never inside the app.
  win.webContents.setWindowOpenHandler(({ url }) => { if (/^https?:\/\//.test(url)) shell.openExternal(url); return { action: 'deny' } })
  const page = require('node:url').pathToFileURL(path.join(__dirname, '..', 'dist', 'index.html')).href
  win.webContents.on('will-navigate', (ev, url) => { if (url.split('#')[0] !== page) { ev.preventDefault(); if (/^https?:\/\//.test(url)) shell.openExternal(url) } })
  win.loadFile(path.join(__dirname, '..', 'dist', 'index.html'))
  win.webContents.once('did-finish-load', () => updates.check(win))
  // A right click in a text box: the system's spell checker says what's misspelled there and what it might be; the page
  // shows it in its own menu (components/edit/writeMenu.ts). Only the checker knows: the page can't ask it.
  win.webContents.on('context-menu', (_e, p) => {
    if (p.isEditable) win.webContents.send('spell:menu', { word: p.misspelledWord || '', fixes: (p.dictionarySuggestions || []).slice(0, 5) })
  })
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
    // the TaleSpire panel's server, when it was left on
    if (config.talespire?.on && config.talespire.key) talespire.start(config.talespire.key).catch(() => {})
    // and the Symbiote in TaleSpire at this version
    void keepSymbioteCurrent()
    app.on('activate', () => { if (!BrowserWindow.getAllWindows().length) createWindow() })
  })
  app.on('window-all-closed', () => app.quit())
  app.on('will-quit', closeWorld)
}
