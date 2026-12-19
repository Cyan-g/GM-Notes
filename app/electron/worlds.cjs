// Worlds: each in its own folder, with a permanent ID; the app keeps a list of them in config.json. This tells a moved
// world from a copy, and answers the pages' worlds: questions (list, switch, move into the app's folder, make, forget,
// and copying entries to another world). What it needs from the rest of the app is passed in (hooks). Moved out of
// main.cjs.
const { ipcMain } = require('electron')
const fs = require('node:fs')
const crypto = require('node:crypto')
const path = require('node:path')
const { WorldDb } = require('./db.cjs')
const { summarizeWorld } = require('../shared/worldSummary.js')
const { same, appWorldsDir, freeWorldDir, inAppWorlds } = require('./worldFolders.cjs')

/**
 * @param {{ config: () => any, writeConfig: (c: any) => void, openWorld: () => any, closeWorld: () => void,
 *   rootDir: (root: string) => string, followOf: (dir: string) => any, claimFollow: (dir: string, worldId: string) => void,
 *   mayOpen: (dir: string) => boolean, notLocked: (what: string) => void, locked: () => boolean,
 *   playersWorld: (dir: string) => boolean, relock: () => void, settled: () => void }} hooks
 *   `relock`: GM worlds are locked again; `settled`: the open world isn't waiting for the copy question any more
 */
function createWorlds({ config: cfg, writeConfig, openWorld, closeWorld, rootDir, followOf, claimFollow, mayOpen, notLocked, locked, playersWorld, relock, settled }) {
  /** Put a world first in the list (`extra`: { unsettled: true } for a copy not settled yet). */
  function remember(id, title, dir, extra = {}) {
    const config = cfg()
    const rest = (config.worlds ?? []).filter(x => !same(x.dir, dir))
    config.worlds = [{ id, title: title || path.basename(dir), dir, opened: new Date().toISOString(), ...extra }, ...rest]
    writeConfig(config)
  }
  /**
   * The open world's ID (made once, when it has none) and whether it looks like a copy: the same ID in another
   * folder that still holds a world. A world found in a new folder whose old one is gone simply moved.
   */
  function identify(w, title) {
    const config = cfg()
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

  /** The known worlds, last opened first, with whether their folder still holds a world. */
  ipcMain.handle('worlds:list', () => {
    const config = cfg()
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
    const config = cfg()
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
    const config = cfg()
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
  /** Another world's entries, just enough to tell what it has (id, type, name, other names, rule presets). */
  ipcMain.handle('worlds:entries', (_e, dir) => {
    const w = new WorldDb(otherWorld(dir), { readOnly: true })
    try {
      return Object.values(w.load().data.entries).map(e => ({ id: e.id, type: e.type, name: e.name, aliases: e.aliases ?? [], presets: Array.isArray(e.fields?.presets) ? e.fields.presets : [] }))
    } finally { w.close() }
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
    const config = cfg()
    const inbox = config.dataDir && path.join(config.dataDir, 'incoming')
    if (!inbox || !fs.existsSync(inbox)) return []
    return fs.readdirSync(inbox).filter(f => f.endsWith('.dndesk.json')).sort().map(f => ({ name: f, text: fs.readFileSync(path.join(inbox, f), 'utf8') }))
  })
  /** A waiting copy was imported: out of the folder. */
  ipcMain.handle('worlds:copy-done', (_e, name) => {
    const config = cfg()
    const inbox = config.dataDir && path.join(config.dataDir, 'incoming')
    if (!inbox || typeof name !== 'string' || !/^[^/\\]+\.dndesk\.json$/.test(name)) return false
    try { fs.rmSync(path.join(inbox, name)) } catch { return false }
    return true
  })
  /** Open another world (the pages reload afterwards). */
  ipcMain.handle('worlds:switch', (_e, dir) => {
    const config = cfg()
    if (!dir || !WorldDb.exists(dir)) throw new Error('There is no world in that folder any more.')
    if (!mayOpen(dir)) throw new Error('GM worlds are locked on this computer: type the PIN in the world list.')
    closeWorld()
    // handing the computer to the player: opening a players' world locks GM worlds again (when there's a PIN; after the
    // open world is closed, which still reads its folder)
    if (config.lock && playersWorld(dir)) relock()
    config.dataDir = dir
    writeConfig(config)
    return true
  })
  /** Take a world off the list. Its folder and data stay where they are. */
  ipcMain.handle('worlds:forget', (_e, dir) => {
    const config = cfg()
    if (!mayOpen(dir)) notLocked('take a world off the list')
    config.worlds = (config.worlds ?? []).filter(x => !same(x.dir, dir))
    writeConfig(config)
    return true
  })
  /** Make the folder for a new world in the app's worlds folder and switch to it; the pages then start the world there. */
  ipcMain.handle('worlds:create', async (_e, name) => {
    const config = cfg()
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
    const config = cfg()
    const w = openWorld()
    const old = w.setting('worldId'), worldId = crypto.randomUUID()
    w.setSetting('worldId', worldId)
    // the other copy keeps the old ID, alone now: no longer a copy to settle
    for (const x of config.worlds ?? []) if (x.id === old) delete x.unsettled
    remember(worldId, title, rootDir('data'))
    settled()
    return worldId
  })
  /** The open world is the same world, moved: the list forgets its old folder. */
  ipcMain.handle('worlds:moved', (_e, title) => {
    const config = cfg()
    const worldId = openWorld().setting('worldId')
    config.worlds = (config.worlds ?? []).filter(x => x.id !== worldId)
    remember(worldId, title, rootDir('data'))
    settled()
    return true
  })

  return { remember, identify }
}

module.exports = { createWorlds }
