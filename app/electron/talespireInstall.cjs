// Adding GM Notes to TaleSpire as a Symbiote, and taking it away: a folder "GM Notes" in TaleSpire's Symbiotes folder
// with a manifest and one small page. TaleSpire opens that page; it looks for GM Notes' panel server on this computer
// (talespire.cjs, ports 47120–47129) and moves to the panel with the key, or says to start GM Notes. The key is written
// into the page, so a new key means adding it again. Windows only: TaleSpire runs nowhere else.
const fs = require('node:fs')
const path = require('node:path')
const { PORT } = require('./talespire.cjs')

/** The Symbiote's own ID (TaleSpire keys its links and saved data by it): the same on every computer, never changed. */
const INTEROP_ID = '2dab3fac-4d65-4ae9-9f33-9ad166042422'
const NAME = 'GM Notes'
/** The manifest's version: a Symbiote added by an older GM Notes (other subscriptions) has to be added again. */
const VERSION = '2'

/** TaleSpire's folder of this user (it's there once TaleSpire has run), and the Symbiotes folder in it. */
function folders(home) {
  const talespire = path.join(home, 'AppData', 'LocalLow', 'BouncyRock Entertainment', 'TaleSpire')
  return { talespire, symbiote: path.join(talespire, 'Symbiotes', NAME) }
}

const manifest = () => ({
  manifestVersion: 1,
  name: NAME,
  summary: 'The combat tracker or your character sheet from GM Notes on this computer, read-only',
  version: VERSION,
  entryPoint: '/index.html',
  api: {
    version: '0.1',
    initTimeout: 10,
    interop: { id: INTEROP_ID },
    // the panel's handlers (src/panel/talespireHooks.ts); no runInBackground: it works while it's open
    subscriptions: {
      symbiote: { onStateChangeEvent: 'onStateChangeEvent' },
      creatures: { onCreatureStateChange: 'onCreatureStateChange', onCreatureSelectionChange: 'onCreatureSelectionChange' },
      initiative: { onInitiativeEvent: 'onInitiativeEvent' },
    },
  },
})

/** The page TaleSpire opens: finds GM Notes (its ping answers with CORS) and moves to the panel, or says what to do. */
const page = key => `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>GM Notes</title>
<style>
  body { margin: 0; min-height: 100vh; display: grid; place-content: center; gap: .75rem; padding: 1.5rem; box-sizing: border-box;
    background: #17120e; color: #e8dcc8; font: 15px/1.45 system-ui, sans-serif; text-align: center; }
  h1 { margin: 0; font-size: 1.15rem; color: #e0895a; }
  p { margin: 0; color: #b9ab95; }
  button { justify-self: center; padding: .45rem 1.1rem; border-radius: 8px; border: 1px solid #6b4a35; background: #2a1f18; color: #e8dcc8; font: inherit; cursor: pointer; }
</style>
</head>
<body>
<h1>GM Notes</h1>
<p id="say">Looking for GM Notes on this computer…</p>
<button id="again" hidden>Try again</button>
<script>
const KEY = ${JSON.stringify(key)}
async function find() {
  for (let port = ${PORT}; port < ${PORT + 10}; port++) {
    try {
      const r = await fetch('http://127.0.0.1:' + port + '/panel/ping', { cache: 'no-store' })
      if (r.ok && (await r.json()).app === 'gm-notes') return port
    } catch (e) { /* not there: the next port */ }
  }
  return 0
}
async function go() {
  document.getElementById('again').hidden = true
  document.getElementById('say').textContent = 'Looking for GM Notes on this computer…'
  const port = await find()
  if (port) return location.replace('http://127.0.0.1:' + port + '/panel/?k=' + encodeURIComponent(KEY))
  document.getElementById('say').textContent = 'GM Notes isn\\'t answering. Start it, switch on the TaleSpire panel in its Settings, then try again.'
  document.getElementById('again').hidden = false
}
document.getElementById('again').onclick = go
go()
</script>
</body>
</html>
`

/** The installed manifest, when it's ours. */
function ourManifest(dir) {
  try {
    const m = JSON.parse(fs.readFileSync(path.join(dir, 'manifest.json'), 'utf8'))
    return m?.api?.interop?.id === INTEROP_ID ? m : null
  } catch { return null }
}
/** The key in an installed page, or '' when it's not there or not ours. */
function installedKey(dir) {
  try {
    if (!ourManifest(dir)) return ''
    return fs.readFileSync(path.join(dir, 'index.html'), 'utf8').match(/const KEY = "([^"]+)"/)?.[1] ?? ''
  } catch { return '' }
}

/**
 * Whether it's added: 'unsupported' (not Windows), 'no-talespire' (TaleSpire never ran here), 'no', 'yes', or
 * 'outdated' (added with a key that's no longer this one, or by an older GM Notes: it has to be added again).
 */
function installState(home, key, platform = process.platform) {
  if (platform !== 'win32') return 'unsupported'
  const f = folders(home)
  if (!fs.existsSync(f.talespire)) return 'no-talespire'
  if (!fs.existsSync(path.join(f.symbiote, 'manifest.json'))) return 'no'
  return installedKey(f.symbiote) === key && ourManifest(f.symbiote)?.version === VERSION ? 'yes' : 'outdated'
}

/** Add it (or write it again, with this key). */
function install(home, key) {
  const f = folders(home)
  if (!fs.existsSync(f.talespire)) throw new Error('TaleSpire has not run on this computer yet: start it once, then add GM Notes.')
  // a folder of that name that isn't ours is left alone
  if (fs.existsSync(path.join(f.symbiote, 'manifest.json')) && !installedKey(f.symbiote)) throw new Error(`TaleSpire already has a Symbiote folder "${NAME}" that GM Notes didn't make: nothing was changed.`)
  fs.mkdirSync(f.symbiote, { recursive: true })
  fs.writeFileSync(path.join(f.symbiote, 'manifest.json'), JSON.stringify(manifest(), null, 2))
  fs.writeFileSync(path.join(f.symbiote, 'index.html'), page(key))
}

/** Take it away: only its folder, and only when it's GM Notes' own. */
function uninstall(home) {
  const f = folders(home)
  if (!fs.existsSync(f.symbiote)) return
  if (!installedKey(f.symbiote)) throw new Error(`The Symbiote folder "${NAME}" isn't GM Notes' own: nothing was removed.`)
  fs.rmSync(f.symbiote, { recursive: true, force: true })
}

module.exports = { installState, install, uninstall, folders, INTEROP_ID }
