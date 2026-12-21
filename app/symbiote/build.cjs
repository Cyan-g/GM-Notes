// The GM Notes Symbiote for TaleSpire, as one file for a release (GM-Notes-TaleSpire-Symbiote.json): its manifest and
// start page (index.html here) at this version. The desktop app downloads it from the release when the GM adds GM Notes
// to TaleSpire, checks it and writes it into TaleSpire's Symbiotes folder with a key.js of its own
// (electron/talespireInstall.cjs). Not part of the installed app. The release workflow runs it:
//   node symbiote/build.cjs <out folder>
const fs = require('node:fs')
const path = require('node:path')
const { PORT } = require('../electron/talespire.cjs')
const { INTEROP_ID, FILE_NAME } = require('../electron/talespireInstall.cjs')

/** The Symbiote at `version` (the app's): `{ format, version, files }`, the files as text by name. */
function makeSymbiote(version) {
  const manifest = {
    manifestVersion: 1,
    name: 'GM Notes',
    summary: 'The combat tracker or your character sheet from GM Notes on this computer',
    version,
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
  }
  const page = fs.readFileSync(path.join(__dirname, 'index.html'), 'utf8')
    .replace('__PORT_FIRST__', String(PORT)).replace('__PORT_LAST__', String(PORT + 9))
  return { format: 1, version, files: { 'manifest.json': JSON.stringify(manifest, null, 2), 'index.html': page } }
}

if (require.main === module) {
  const out = path.resolve(process.argv[2] || 'release')
  const { version } = require('../package.json')
  fs.mkdirSync(out, { recursive: true })
  fs.writeFileSync(path.join(out, FILE_NAME), JSON.stringify(makeSymbiote(version)))
  console.log(`${FILE_NAME} (GM Notes ${version}) in ${out}`)
}

module.exports = { makeSymbiote }
