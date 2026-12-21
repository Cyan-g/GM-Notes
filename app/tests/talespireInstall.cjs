// Adding GM Notes to TaleSpire and taking it away (electron/talespireInstall.cjs), in a made-up home folder (never the
// real TaleSpire's): what each state says, the manifest TaleSpire reads (the tested shape, no runInBackground), the key
// in the page, adding again with a new key, and that a Symbiote folder of the same name that isn't GM Notes' is left alone.
const assert = require('node:assert')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const { installState, install, uninstall, folders, INTEROP_ID } = require('../electron/talespireInstall.cjs')

const home = fs.mkdtempSync(path.join(os.tmpdir(), 'gm-talespire-home-'))
const f = folders(home)
try {
  assert.equal(installState(home, 'k1', 'darwin'), 'unsupported')
  assert.equal(installState(home, 'k1', 'win32'), 'no-talespire')
  assert.throws(() => install(home, 'k1'), /TaleSpire has not run/)
  console.log('ok   not Windows, or TaleSpire never ran: said so, nothing written')

  fs.mkdirSync(path.join(f.talespire, 'Symbiotes'), { recursive: true })
  assert.equal(installState(home, 'k1', 'win32'), 'no')
  install(home, 'k1')
  assert.equal(installState(home, 'k1', 'win32'), 'yes')
  const m = JSON.parse(fs.readFileSync(path.join(f.symbiote, 'manifest.json'), 'utf8'))
  assert.equal(m.manifestVersion, 1)
  assert.equal(m.entryPoint, '/index.html')
  assert.equal(m.api.version, '0.1')
  assert.equal(m.api.interop.id, INTEROP_ID)
  assert.deepEqual(Object.keys(m.api.subscriptions).sort(), ['creatures', 'initiative', 'symbiote'])
  assert.equal(m.environment, undefined, 'no runInBackground')
  const page = fs.readFileSync(path.join(f.symbiote, 'index.html'), 'utf8')
  assert.match(page, /const KEY = "k1"/)
  assert.match(page, /\/panel\/ping/)
  console.log('ok   added: the manifest in the tested shape, no runInBackground, the key in the page')

  assert.equal(installState(home, 'k2', 'win32'), 'old-key', 'a new key: added with the old one')
  install(home, 'k2')
  assert.equal(installState(home, 'k2', 'win32'), 'yes')
  uninstall(home)
  assert.ok(!fs.existsSync(f.symbiote))
  assert.equal(installState(home, 'k2', 'win32'), 'no')
  uninstall(home)
  console.log('ok   added again with a new key; removed (twice is fine)')

  fs.mkdirSync(f.symbiote)
  fs.writeFileSync(path.join(f.symbiote, 'manifest.json'), JSON.stringify({ name: 'GM Notes', api: { interop: { id: 'someone-else' } } }))
  assert.throws(() => install(home, 'k1'), /didn't make/)
  assert.throws(() => uninstall(home), /isn't GM Notes' own/)
  assert.ok(fs.existsSync(path.join(f.symbiote, 'manifest.json')), 'someone else\'s folder stays')
  console.log('ok   a "GM Notes" folder that isn\'t GM Notes\' own is neither written over nor removed')
} finally {
  fs.rmSync(home, { recursive: true, force: true })
}
