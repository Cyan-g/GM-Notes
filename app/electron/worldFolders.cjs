// Where worlds live on this computer: the app's own worlds folder and how a world's folder is named in it, and how two
// folders are compared. Plain helpers with nothing to remember, used by main.cjs, worlds.cjs and sharedComputer.cjs.
// Moved out of main.cjs.
const { app } = require('electron')
const fs = require('node:fs')
const path = require('node:path')

/** Whether two folders are the same one (Windows and the Mac don't care about case). */
const same = (a, b) => path.resolve(a).toLowerCase() === path.resolve(b).toLowerCase()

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

module.exports = { same, appWorldsDir, freeWorldDir, inAppWorlds }
