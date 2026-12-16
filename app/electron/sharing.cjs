// Sharing a world through a shared folder (e.g. Google Drive): publish on the GM's side, follow on a player's. Keeps
// the follow entries in config.json (which world folder follows which published world, through a shared folder, a
// live session, or this computer) and the shared folder each world publishes to. What it needs from the rest of the
// app is passed in (hooks). Moved out of main.cjs.
const { BrowserWindow, dialog, ipcMain } = require('electron')
const fs = require('node:fs')
const path = require('node:path')
const { WorldDb } = require('./db.cjs')
const { same } = require('./worldFolders.cjs')

/**
 * @param {{ config: () => any, writeConfig: (c: any) => void, openWorld: () => any, world: () => any,
 *   mayOpen: (dir: string) => boolean, notLocked: (what: string) => void }} hooks
 *   `world`: the open world's database if it was opened already (null otherwise; it isn't opened for this)
 */
function createSharing({ config: cfg, writeConfig, openWorld, world, mayOpen, notLocked }) {
  /** The ID the list of worlds has for the world in `dir`. */
  const idOf = dir => (cfg().worlds ?? []).find(x => same(x.dir, dir))?.id

  // A follow entry is kept by the follower's folder and carries the follower's own world ID (`me`), stamped when that world
  // first opens: an entry whose `me` isn't the world now in the folder, or whose folder holds no world any more, is an old
  // one (a new world made where a joined one was) and counts for nothing; a world opened from another folder (moved in Explorer, a USB stick's new drive letter)
  // takes its entry along.
  const followEntry = dir => (dir ? Object.entries(cfg().follow ?? {}).find(([d]) => same(d, dir)) : undefined)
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
    const config = cfg()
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
    const config = cfg()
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
  ipcMain.handle('publish:folder', () => cfg().publishDirs?.[openWorld().setting('worldId')] ?? null)
  ipcMain.handle('publish:pick', async e => {
    const config = cfg()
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
    const config = cfg()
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
    const config = cfg()
    // while locked, a GM world's folder can't be made a players' world (it would then open without the PIN)
    if (config.dataDir && !mayOpen(config.dataDir)) notLocked('follow a GM from this world')
    const before = followOf(config.dataDir)
    const keep = before?.worldId === worldId ? before : {}
    const me = world()?.setting('worldId')
    const next = { ...keep, worldId, ...(me ? { me } : {}), ...(folder ? { folder } : {}), ...(liveCfg ? { live: { host: liveCfg.host, port: liveCfg.port, device: { id: String(liveCfg.device?.id ?? ''), key: String(liveCfg.device?.key ?? '') } } } : {}) }
    const rest = Object.fromEntries(Object.entries(config.follow ?? {}).filter(([d]) => !same(d, config.dataDir)))
    config.follow = { ...rest, [config.dataDir]: next }
    writeConfig(config)
    return true
  })
  ipcMain.handle('shared:get', () => followOf(cfg().dataDir) ?? null)

  return { idOf, followOf, claimFollow, stampFollows }
}

module.exports = { createSharing }
