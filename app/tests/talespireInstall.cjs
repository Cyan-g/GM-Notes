// Adding GM Notes to TaleSpire, keeping it current and taking it away (electron/talespireInstall.cjs), in a made-up home
// folder (never the real TaleSpire's), with the Symbiote a release carries (symbiote/build.cjs) and a made-up GitHub:
// what each state says, the manifest TaleSpire reads (the tested shape, no runInBackground), the key in key.js only,
// the version's download or the latest release's, downloads that aren't the Symbiote refused, and that a Symbiote
// folder of the same name that isn't GM Notes' is left alone.
const assert = require('node:assert')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const { installState, installed, install, writeKey, uninstall, downloadSymbiote, checkSymbiote, folders, INTEROP_ID, FILE_NAME } = require('../electron/talespireInstall.cjs')
const { makeSymbiote } = require('../symbiote/build.cjs')

const REPO = { owner: 'o', repo: 'r' }
/** A made-up GitHub: releases by tag, and which one is the latest. */
const github = (releases, latest) => async url => {
  const tag = url.match(/download\/(v[^/]+)\//)?.[1] ?? (url.includes('/latest/') ? latest : '')
  const body = releases[tag]
  return body ? { ok: true, status: 200, json: async () => body } : { ok: false, status: 404 }
}

async function main() {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'gm-talespire-home-'))
  const f = folders(home)
  try {
    const s1 = makeSymbiote('1.0.0')
    assert.deepEqual(Object.keys(s1.files).sort(), ['index.html', 'manifest.json'])
    const m = JSON.parse(s1.files['manifest.json'])
    assert.equal(m.manifestVersion, 1)
    assert.equal(m.entryPoint, '/index.html')
    assert.equal(m.api.version, '0.1')
    assert.equal(m.api.interop.id, INTEROP_ID)
    assert.equal(m.version, '1.0.0')
    assert.deepEqual(Object.keys(m.api.subscriptions).sort(), ['creatures', 'initiative', 'symbiote'])
    assert.equal(m.environment, undefined, 'no runInBackground')
    assert.match(s1.files['index.html'], /src="key\.js"/)
    assert.match(s1.files['index.html'], /FIRST = 47120, LAST = 47129/)
    assert.doesNotMatch(s1.files['index.html'], /__PORT/)
    console.log('ok   the release\'s Symbiote: the manifest in the tested shape at the app\'s version, a page with no key')

    assert.deepEqual(installState(home, 'k1', '1.0.0', 'darwin'), { added: 'unsupported' })
    assert.deepEqual(installState(home, 'k1', '1.0.0', 'win32'), { added: 'no-talespire' })
    assert.throws(() => install(home, 'k1', s1), /TaleSpire has not run/)
    console.log('ok   not Windows, or TaleSpire never ran: said so, nothing written')

    fs.mkdirSync(path.join(f.talespire, 'Symbiotes'), { recursive: true })
    assert.equal(installState(home, 'k1', '1.0.0', 'win32').added, 'no')
    install(home, 'k1', s1)
    assert.deepEqual(installState(home, 'k1', '1.0.0', 'win32'), { added: 'yes', version: '1.0.0' })
    assert.match(fs.readFileSync(path.join(f.symbiote, 'key.js'), 'utf8'), /window\.GMN_KEY = "k1"/)
    assert.deepEqual(fs.readdirSync(f.symbiote).sort(), ['index.html', 'key.js', 'manifest.json'])
    console.log('ok   added: its files and a key.js with the key')

    assert.equal(installState(home, 'k2', '1.0.0', 'win32').added, 'outdated', 'a new key')
    assert.equal(writeKey(home, 'k2'), true)
    assert.equal(installState(home, 'k2', '1.0.0', 'win32').added, 'yes', 'a new key: only key.js')
    assert.deepEqual(installState(home, 'k2', '1.1.0', 'win32'), { added: 'outdated', version: '1.0.0' }, 'GM Notes updated')
    console.log('ok   a new key goes into key.js; an updated GM Notes finds it outdated')

    const gh = github({ 'v1.0.0': s1, 'v1.1.0': makeSymbiote('1.1.0') }, 'v1.1.0')
    assert.equal((await downloadSymbiote(REPO, '1.1.0', gh)).version, '1.1.0')
    assert.equal((await downloadSymbiote(REPO, '1.0.5-dev', gh)).version, '1.1.0', 'no release of this version: the latest\'s')
    install(home, 'k2', await downloadSymbiote(REPO, '1.1.0', gh))
    assert.deepEqual(installed(home), { version: '1.1.0', key: 'k2' })
    await assert.rejects(downloadSymbiote(REPO, '1.0.0', github({}, '')), /No release on GitHub/)
    await assert.rejects(downloadSymbiote(REPO, '1.0.0', async () => { throw new Error('offline') }), /Are you online/)
    console.log('ok   downloaded for the version, or the latest release\'s; none, or offline: said so')

    const bad = [
      null,
      { format: 2, files: s1.files },
      { format: 1, files: { ...s1.files, 'run.exe': 'x' } },
      { format: 1, files: { ...s1.files, 'key.js': 'window.GMN_KEY="stolen"' } },
      { format: 1, files: { ...s1.files, 'index.html': 'x'.repeat(300 * 1024) } },
      { format: 1, files: { ...s1.files, 'manifest.json': JSON.stringify({ ...m, api: { ...m.api, interop: { id: 'other' } } }) } },
    ]
    for (const b of bad) assert.throws(() => checkSymbiote(b))
    await assert.rejects(downloadSymbiote(REPO, '9.9.9', github({ 'v9.9.9': bad[2] }, '')))
    assert.deepEqual(installed(home), { version: '1.1.0', key: 'k2' }, 'a refused download changes nothing')
    console.log('ok   a download that isn\'t only GM Notes\' Symbiote (other files, too big, another ID) is refused')

    uninstall(home)
    assert.ok(!fs.existsSync(f.symbiote))
    assert.equal(installState(home, 'k2', '1.1.0', 'win32').added, 'no')
    uninstall(home)
    assert.equal(writeKey(home, 'k3'), false, 'nothing added: no key written')
    console.log('ok   removed (twice is fine)')

    fs.mkdirSync(f.symbiote)
    fs.writeFileSync(path.join(f.symbiote, 'notes.txt'), 'mine')
    assert.equal(installState(home, 'k1', '1.1.0', 'win32').added, 'not-ours', 'a folder without a manifest is someone\'s too')
    assert.throws(() => install(home, 'k1', s1), /didn't make/)
    assert.throws(() => uninstall(home), /isn't GM Notes' own/)
    assert.ok(fs.existsSync(path.join(f.symbiote, 'notes.txt')))
    fs.writeFileSync(path.join(f.symbiote, 'manifest.json'), JSON.stringify({ name: 'GM Notes', api: { interop: { id: 'someone-else' } } }))
    assert.equal(installState(home, 'k1', '1.1.0', 'win32').added, 'not-ours')
    assert.throws(() => install(home, 'k1', s1), /didn't make/)
    assert.throws(() => uninstall(home), /isn't GM Notes' own/)
    assert.equal(writeKey(home, 'k1'), false)
    assert.ok(!fs.existsSync(path.join(f.symbiote, 'key.js')))
    console.log('ok   a "GM Notes" folder that isn\'t GM Notes\' own is neither written over nor removed')
    assert.equal(FILE_NAME, 'GM-Notes-TaleSpire-Symbiote.json')
  } finally {
    fs.rmSync(home, { recursive: true, force: true })
  }
}
main().then(() => {}, e => { console.error(e); process.exit(1) })
