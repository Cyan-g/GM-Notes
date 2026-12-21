// Adding GM Notes to TaleSpire as a Symbiote, keeping it at the app's version, and taking it away: a folder "GM Notes"
// in TaleSpire's Symbiotes folder. Its files (a manifest and a start page) aren't part of the app: each release has
// them as one file (GM-Notes-TaleSpire-Symbiote.json, made by symbiote/build.cjs), downloaded from GitHub for the app's
// version (or the latest release's, when that version has none), checked, and written here; a key.js beside them,
// written here only, holds the key. TaleSpire opens the start page; it finds GM Notes' panel server on this computer
// (talespire.cjs) and moves to the panel with the key. A new key rewrites key.js only. Windows only: TaleSpire runs
// nowhere else.
const fs = require('node:fs')
const path = require('node:path')

/** The Symbiote's own ID (TaleSpire keys its links and saved data by it): the same on every computer, never changed. */
const INTEROP_ID = '2dab3fac-4d65-4ae9-9f33-9ad166042422'
const NAME = 'GM Notes'
/** The release file with the Symbiote in it. */
const FILE_NAME = 'GM-Notes-TaleSpire-Symbiote.json'
/** The files a Symbiote file may hold: nothing else is written. */
const FILES = ['manifest.json', 'index.html']
const MAX_FILE = 256 * 1024

/** TaleSpire's folder of this user (it's there once TaleSpire has run), and the Symbiotes folder in it. */
function folders(home) {
  const talespire = path.join(home, 'AppData', 'LocalLow', 'BouncyRock Entertainment', 'TaleSpire')
  return { talespire, symbiote: path.join(talespire, 'Symbiotes', NAME) }
}

/** The installed Symbiote, when it's GM Notes' own: its version and the key in its key.js ('' if none). */
function installed(home) {
  const dir = folders(home).symbiote
  let m
  try { m = JSON.parse(fs.readFileSync(path.join(dir, 'manifest.json'), 'utf8')) } catch { return null }
  if (m?.api?.interop?.id !== INTEROP_ID) return null
  let key = ''
  try { key = fs.readFileSync(path.join(dir, 'key.js'), 'utf8').match(/GMN_KEY = "([^"]+)"/)?.[1] ?? '' } catch { /* none */ }
  return { version: String(m.version ?? ''), key }
}

/**
 * Whether it's added: 'unsupported' (not Windows), 'no-talespire' (TaleSpire never ran here), 'no', 'yes', or
 * 'outdated' (another version's Symbiote, or without this key: updated by itself, or with Add again). `version`: the
 * Symbiote's in TaleSpire.
 */
function installState(home, key, appVersion, platform = process.platform) {
  if (platform !== 'win32') return { added: 'unsupported' }
  const f = folders(home)
  if (!fs.existsSync(f.talespire)) return { added: 'no-talespire' }
  if (!fs.existsSync(path.join(f.symbiote, 'manifest.json'))) return { added: 'no' }
  const i = installed(home)
  if (!i) return { added: 'not-ours' }
  return { added: i.key === key && i.version === appVersion ? 'yes' : 'outdated', version: i.version }
}

/** A downloaded Symbiote file, checked: only the known files, as text, small, with GM Notes' own manifest. */
function checkSymbiote(s) {
  if (!s || s.format !== 1 || typeof s.files !== 'object') throw new Error('The TaleSpire files from GitHub are not in a form this GM Notes knows.')
  for (const [name, text] of Object.entries(s.files)) {
    if (!FILES.includes(name) || typeof text !== 'string' || text.length > MAX_FILE) throw new Error(`The TaleSpire files from GitHub hold something unexpected (${name}).`)
  }
  let m
  try { m = JSON.parse(s.files['manifest.json']) } catch { throw new Error('The TaleSpire files from GitHub have no readable manifest.') }
  if (m?.api?.interop?.id !== INTEROP_ID || typeof s.files['index.html'] !== 'string') throw new Error('The TaleSpire files from GitHub are not GM Notes\' Symbiote.')
  return { version: String(m.version ?? s.version ?? ''), files: s.files }
}

/**
 * The Symbiote for `version` from the GitHub release, or the latest release's when that version has none (a version
 * from before, or a build that was never released). `fetchImpl`: for tests.
 */
async function downloadSymbiote(repo, version, fetchImpl = fetch) {
  const base = `https://github.com/${repo.owner}/${repo.repo}/releases`
  let lastError = ''
  for (const url of [`${base}/download/v${version}/${FILE_NAME}`, `${base}/latest/download/${FILE_NAME}`]) {
    let r
    try { r = await fetchImpl(url, { headers: { 'User-Agent': 'GM Notes' }, redirect: 'follow' }) } catch (e) { throw new Error(`Couldn't reach GitHub for the TaleSpire files: ${e.message}. Are you online?`) }
    if (r.ok) return checkSymbiote(await r.json())
    lastError = `${r.status}`
  }
  throw new Error(`No release on GitHub has the TaleSpire files yet (${lastError}).`)
}

/** The key the start page uses, beside it (never in the release). */
const keyScript = key => `// Written by GM Notes on this computer: the key its TaleSpire panel opens with. Not shared, not in any release.\nwindow.GMN_KEY = ${JSON.stringify(key)}\n`

/** Add it, or replace it with this (checked) Symbiote, with this key. */
function install(home, key, symbiote) {
  const f = folders(home)
  if (!fs.existsSync(f.talespire)) throw new Error('TaleSpire has not run on this computer yet: start it once, then add GM Notes.')
  // a folder of that name that isn't ours is left alone
  if (fs.existsSync(path.join(f.symbiote, 'manifest.json')) && !installed(home)) throw new Error(`TaleSpire already has a Symbiote folder "${NAME}" that GM Notes didn't make: nothing was changed.`)
  const { files } = checkSymbiote({ format: 1, ...symbiote })
  fs.mkdirSync(f.symbiote, { recursive: true })
  for (const name of FILES) if (files[name] != null) fs.writeFileSync(path.join(f.symbiote, name), files[name])
  fs.writeFileSync(path.join(f.symbiote, 'key.js'), keyScript(key))
}
/** A new key into the Symbiote that's there (nothing to download). */
function writeKey(home, key) {
  if (!installed(home)) return false
  fs.writeFileSync(path.join(folders(home).symbiote, 'key.js'), keyScript(key))
  return true
}

/** Take it away: only its folder, and only when it's GM Notes' own. */
function uninstall(home) {
  const f = folders(home)
  if (!fs.existsSync(f.symbiote)) return
  if (fs.existsSync(path.join(f.symbiote, 'manifest.json')) && !installed(home)) throw new Error(`The Symbiote folder "${NAME}" isn't GM Notes' own: nothing was removed.`)
  fs.rmSync(f.symbiote, { recursive: true, force: true })
}

module.exports = { installState, installed, install, writeKey, uninstall, downloadSymbiote, checkSymbiote, folders, INTEROP_ID, FILE_NAME }
