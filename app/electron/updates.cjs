// Updates of the installed app: on Windows downloaded in the background (the window shows how far it got) and installed
// on a restart; on a Mac (unsigned, it can't install them itself) the latest release is looked up and pointed to.
// Moved out of main.cjs.
const { app } = require('electron')

/** @param {{ repo: { owner: string, repo: string }, releases: string }} o */
module.exports = function updates({ repo: REPO, releases: RELEASES }) {
  /** "1.2.10" > "1.2.9" */
  const newer = (a, b) => {
    const pa = String(a).replace(/^v/, '').split('.').map(Number), pb = String(b).replace(/^v/, '').split('.').map(Number)
    for (let i = 0; i < 3; i++) if ((pa[i] || 0) !== (pb[i] || 0)) return (pa[i] || 0) > (pb[i] || 0)
    return false
  }
  let updater = null
  function checkForUpdates(win) {
    if (!app.isPackaged) return
    const tell = info => win.webContents.send('update', info)
    if (process.platform === 'win32') {
      // Windows: download in the background (the window shows how far it got), then offer a restart.
      updater = require('electron-updater').autoUpdater
      updater.autoDownload = true
      let version = '', percent = -1
      updater.on('update-available', i => { version = i.version; percent = 0; tell({ state: 'downloading', version, percent }) })
      updater.on('download-progress', p => {
        const n = Math.floor(p.percent)
        if (version && n !== percent) { percent = n; tell({ state: 'downloading', version, percent }) }
      })
      updater.on('update-downloaded', i => { version = ''; tell({ state: 'ready', version: i.version }) })
      // Offline, or the releases aren't public yet: only said when a download had started (it's tried again next time).
      updater.on('error', () => { if (version) tell({ state: 'failed', version }); version = '' })
      updater.checkForUpdates().catch(() => {})
    } else {
      // Mac (unsigned, so it can't install updates itself): look at the latest release and point to it.
      fetch(`https://api.github.com/repos/${REPO.owner}/${REPO.repo}/releases/latest`, { headers: { 'User-Agent': 'GM Notes' } })
        .then(r => (r.ok ? r.json() : null))
        .then(rel => { if (rel?.tag_name && newer(rel.tag_name, app.getVersion())) tell({ state: 'available', version: rel.tag_name.replace(/^v/, ''), url: rel.html_url || RELEASES }) })
        .catch(() => {})
    }
  }
  return { check: checkForUpdates, install: () => updater?.quitAndInstall() }
}
