// One computer for a GM and a player: player copies of a GM world on the same computer (fed by the GM's "Send now",
// with their characters handed in and back through files in the app's folder), and the lock on GM worlds (the PIN
// itself is in lock.cjs; this keeps whether it was typed and decides which worlds may open). What it needs from the
// rest of the app is passed in (hooks). Moved out of main.cjs.
const { app, ipcMain } = require('electron')
const fs = require('node:fs')
const path = require('node:path')
const { WorldDb } = require('./db.cjs')
const { appWorldsDir, freeWorldDir } = require('./worldFolders.cjs')
const lockRules = require('./lock.cjs')

/**
 * A player copy follows a GM world on this computer (its follow entry says `here`): it reads the publish from the
 * app's own folder (player-copies/<world id>), which the GM's "Send now" writes, so no shared folder or network.
 */
const copyFeed = worldId => path.join(app.getPath('userData'), 'player-copies', String(worldId))

/**
 * @param {{ config: () => any, writeConfig: (c: any) => void, openWorld: () => any, closeWorld: () => void,
 *   followOf: (dir: string) => any, idOf: (dir: string) => string | undefined }} hooks
 */
function createSharedComputer({ config: cfg, writeConfig, openWorld, closeWorld, followOf, idOf }) {
  /** The open world's player copies on this computer. */
  ipcMain.handle('publish:copies', () => {
    const config = cfg()
    const id = openWorld().setting('worldId')
    return (config.worlds ?? []).filter(x => { const f = followOf(x.dir); return f?.here && f.worldId === id && WorldDb.exists(x.dir) }).map(x => ({ dir: x.dir, title: x.title }))
  })
  /**
   * Make a player copy of the open world, named `name`: a folder in the app's worlds folder that follows it from this
   * computer, opened next (the page starts it there as a joined world, from what "Send now" wrote). Returns the folder.
   */
  ipcMain.handle('publish:add-copy', (_e, name) => {
    const config = cfg()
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
    const f = followOf(cfg().dataDir), me = openWorld().setting('worldId')
    if (!f?.here || !safeId(f.worldId) || !safeId(me)) return false
    writeMail(path.join(mailbox('hand-in', f.worldId), `${me}.json`), text)
    return true
  })
  /** In the GM world: what its player copies handed in, by player world id, with when. */
  ipcMain.handle('publish:hand-ins', () => {
    const id = openWorld().setting('worldId'), dir = mailbox('hand-in', id)
    if (!safeId(id) || followOf(cfg().dataDir) || !fs.existsSync(dir)) return []
    return fs.readdirSync(dir).filter(n => n.endsWith('.json')).map(n => ({ player: n.slice(0, -5), ...readMail(path.join(dir, n)) })).filter(x => x.text != null)
  })
  /** In the GM world: its side of a player copy's characters, for the copy to read when it opens (only to a copy that handed in). */
  ipcMain.handle('publish:hand-back', (_e, player, text) => {
    const id = openWorld().setting('worldId')
    if (!safeId(id) || !safeId(player) || followOf(cfg().dataDir) || !fs.existsSync(path.join(mailbox('hand-in', id), `${player}.json`))) return false
    writeMail(path.join(mailbox('hand-back', id), `${player}.json`), text)
    return true
  })
  /** In a player copy: the GM's side of its characters, if the GM world wrote one. */
  ipcMain.handle('publish:handed-back', () => {
    const f = followOf(cfg().dataDir), me = openWorld().setting('worldId')
    if (!f?.here || !safeId(f.worldId) || !safeId(me)) return null
    return readMail(path.join(mailbox('hand-back', f.worldId), `${me}.json`))?.text ?? null
  })

  /** Whether the PIN was typed since the app started (or GM worlds were locked again). Never kept: a restart locks. */
  let unlocked = false
  let pinFails = 0
  /** A PIN being checked: tries come one at a time, so the wait after wrong ones can't be got round by asking at once. */
  let checking = false
  const locked = () => !!cfg().lock && !unlocked
  /**
   * A players' world, which opens while GM worlds are locked: one that follows a GM's (a player copy, a joined world),
   * one made as a player or while locked (config.playerWorlds, by world ID), or a folder with no world in it yet.
   */
  const playersWorld = dir => !!followOf(dir) || (cfg().playerWorlds ?? []).includes(idOf(dir))
    || (fs.existsSync(dir) && !WorldDb.exists(dir) && !fs.existsSync(path.join(dir, 'eldoria.json')))
  const mayOpen = dir => lockRules.mayOpen({ lock: cfg().lock, unlocked, players: playersWorld }, dir)
  function notLocked(what) { if (locked()) throw new Error(`GM worlds are locked on this computer: type the PIN in the world list to ${what}.`) }
  /** GM worlds are locked again (the PIN has to be typed again). */
  const relock = () => { unlocked = false }
  ipcMain.handle('lock:status', () => ({ set: !!cfg().lock, locked: locked() }))
  /** Set a new PIN, or take the lock away (null); only while unlocked. Only a salted hash of the PIN is kept. */
  ipcMain.handle('lock:set', (_e, pin) => {
    const config = cfg()
    notLocked('change the lock')
    if (pin == null) delete config.lock
    else config.lock = lockRules.makeLock(String(pin))
    unlocked = !!config.lock
    writeConfig(config)
    return { set: !!config.lock, locked: locked() }
  })
  /** Type the PIN: true when it's right (GM worlds open until the app closes or they're locked again). */
  ipcMain.handle('lock:unlock', async (_e, pin) => {
    const config = cfg()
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
    const config = cfg()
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
    const config = cfg()
    if (!config.lock) return false
    // the open world is closed first (closing still reads its folder), unless it's a players' world
    const close = !!config.dataDir && !playersWorld(config.dataDir)
    if (close) closeWorld()
    unlocked = false
    return close
  })

  return { locked, playersWorld, mayOpen, notLocked, relock }
}

module.exports = { createSharedComputer, copyFeed }
