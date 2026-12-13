// The Android side of what electron/preload.cjs gives the desktop pages: the same `window.dndesk` calls, answered here
// from the app's own storage (Capacitor Filesystem for pictures and files, the native SQLite plugin for the world).
// Worlds live in the app's private storage, one folder each: files/worlds/<folder>/ (images, files, backups) and a
// database named after the folder. What can't exist on a phone (hosting, the Drive folder, printing, folders on the
// disk) answers "nothing there", and the pages hide those controls.
import { App } from '@capacitor/app'
import { Directory, Filesystem } from '@capacitor/filesystem'
import { Preferences } from '@capacitor/preferences'
import type { Bridge } from '../storage/desktop'
import type { KnownWorld } from '../data/worlds'
import { AndroidWorldDb } from './worldDb'
import { SqlDriver } from './sqlDriver'
import { createLiveClient } from './liveClient'
import { createDevicesClient, type Pair } from './devicesClient'
import type { SyncBatch } from '../devicesync/merge'

interface Follow { worldId: string; live?: { host: string; port: number; code: string } }
interface Config { deviceId?: string; deviceName?: string; dataDir?: string; worlds: { id: string; title: string; dir: string; opened: string }[]; follow?: Record<string, Follow>; devices?: Record<string, Pair> }
const WORLDS = 'worlds'
/** "1.2.10" is newer than "1.2.9". */
function isNewer(a: string, b: string) {
  const x = a.split('.').map(Number), y = b.split('.').map(Number)
  for (let i = 0; i < 3; i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0)
  return false
}
const notHere = (what: string) => async (): Promise<never> => { throw new Error(`${what} isn't available on Android.`) }

export function createBridge(): Bridge {
  let config: Config = { worlds: [] }
  // (a config that can't be read is started over rather than failing every call)
  const ready = Preferences.get({ key: 'config' }).then(({ value }) => { if (value) try { config = { worlds: [], ...JSON.parse(value) } } catch { /* unreadable: the worlds on disk are still there */ } }, () => undefined)
  const saveConfig = () => Preferences.set({ key: 'config', value: JSON.stringify(config) })
  const stamp = () => new Date().toISOString().replace(/[:.]/g, '-')

  async function device() {
    await ready
    if (!config.deviceId) { config.deviceId = crypto.randomUUID(); config.deviceName ??= 'Android'; await saveConfig() }
    return config.deviceId
  }

  /** The followed GM world of the open world, if it follows one. */
  const followOf = () => (config.dataDir ? config.follow?.[config.dataDir] : undefined)
  const liveClient = createLiveClient({
    saveLiveHost(host, port) { const f = followOf(); if (f?.live && (f.live.host !== host || f.live.port !== port)) { f.live.host = host; f.live.port = port; void saveConfig() } },
  })

  // ---------- where things are ----------
  const dbName = (dir: string) => `w_${dir.replace(/[^A-Za-z0-9]+/g, '_')}`
  const clean = (rel: string) => {
    const parts = String(rel || '').split('/').filter(Boolean)
    if (parts.some(p => p === '..')) throw new Error('Path outside the folder')
    return parts.join('/')
  }
  /** A folder the pages may use, relative to the app's files folder. */
  async function rootPath(root: string) {
    await ready
    if (root !== 'data' && root !== 'backup') throw new Error(`The "${root}" folder isn't available on Android.`)
    if (!config.dataDir) throw new Error('No world chosen yet')
    return root === 'data' ? `${WORLDS}/${config.dataDir}` : `${WORLDS}/${config.dataDir}/external-backups`
  }
  async function pathOf(root: string, rel: string) { const r = clean(rel); return r ? `${await rootPath(root)}/${r}` : rootPath(root) }
  async function absolute(path: string) {
    const { uri } = await Filesystem.getUri({ path, directory: Directory.Data })
    return decodeURIComponent(uri.replace(/^file:\/\//, ''))
  }
  const exists = (path: string) => Filesystem.stat({ path, directory: Directory.Data }).then(() => true, () => false)
  const toBase64 = (bytes: Uint8Array) => new Promise<string>((resolve, reject) => {
    const fr = new FileReader()
    fr.onload = () => resolve(String(fr.result).split(',')[1] ?? '')
    fr.onerror = () => reject(fr.error)
    fr.readAsDataURL(new Blob([bytes as BlobPart]))
  })
  const fromBase64 = async (s: string) => new Uint8Array(await (await fetch(`data:application/octet-stream;base64,${s}`)).arrayBuffer())

  // ---------- the open world ----------
  let world: AndroidWorldDb | null = null
  let worldDir = ''
  let opening: Promise<AndroidWorldDb> | null = null
  let openingDir = ''
  async function openWorld() {
    await ready
    if (!config.dataDir) throw new Error('No world chosen yet')
    const dir = config.dataDir
    if (world && worldDir === dir) return world
    // Everything asks for the world at once when a page opens: they all get the one open in progress, and a world that
    // was switched away from while it opened is closed again instead of becoming "the open world".
    if (!opening || openingDir !== dir) {
      openingDir = dir
      let mine: Promise<AndroidWorldDb> | undefined
      mine = opening = (async () => {
        const w = await AndroidWorldDb.open(dbName(dir), await device())
        if (config.dataDir !== dir || opening !== mine) { await w.close(); throw new Error('The world was switched while it was opening.') }
        world = w; worldDir = dir
        void startDevices(w)
        return w
      })()
      mine.catch(() => { if (opening === mine) opening = null })
    }
    return opening
  }
  async function closeWorld() {
    const pending = opening
    opening = null
    devicesClient.stop()
    if (pending) await pending.catch(() => undefined)
    const w = world
    world = null; worldDir = ''
    await w?.close()
  }
  /** Stay in touch with the paired computers of the world that just opened. */
  async function startDevices(w: AndroidWorldDb) { const id = await w.setting('worldId'); devicesClient.start(id ? String(id) : null) }
  const isCurrent = (dir: string) => config.dataDir === dir

  async function remember(id: string, title: string, dir: string) {
    config.worlds = [{ id, title: title || dir, dir, opened: new Date().toISOString() }, ...config.worlds.filter(x => x.dir !== dir)]
    await saveConfig()
  }
  /** The open world's ID (made once, when it has none), and whether it looks like a copy of one in another folder. */
  async function identify(w: AndroidWorldDb, title: string | undefined) {
    const dir = config.dataDir!
    let worldId = await w.setting('worldId')
    if (!worldId) { worldId = crypto.randomUUID(); await w.setSetting('worldId', worldId) }
    const other = config.worlds.find(x => x.id === worldId && x.dir !== dir)
    if (other && await exists(`${WORLDS}/${other.dir}`)) return { worldId, copyOf: { title: other.title, dir: other.dir } }
    if (other) config.worlds = config.worlds.filter(x => x !== other)
    await remember(worldId, title ?? '', dir)
    return { worldId }
  }
  async function freeDir(name: string) {
    const base = String(name || 'New world').replace(/[\\/:*?"<>|]+/g, '').replace(/\s+/g, ' ').trim() || 'New world'
    let dir = base
    for (let n = 2; await exists(`${WORLDS}/${dir}`) || config.worlds.some(x => x.dir === dir); n++) dir = `${base} ${n}`
    return dir
  }

  const devicesClient = createDevicesClient({
    async me() { return { id: await device(), name: config.deviceName || 'Android' } },
    pairs: () => (config.devices ??= {}),
    savePairs: saveConfig,
    async world() {
      await ready
      if (!config.dataDir) return null
      const w = await openWorld(), id = await w.setting('worldId')
      if (!id) return null
      return {
        id: String(id),
        changeBatch: seq => w.changeBatch(seq) as Promise<SyncBatch>,
        async readFile(p) { try { return await fromBase64(String((await Filesystem.readFile({ path: await pathOf('data', p), directory: Directory.Data })).data)) } catch { return null } },
      }
    },
    async writeFile(p, bytes, origin) {
      await Filesystem.writeFile({ path: await pathOf('data', p), data: await toBase64(bytes), directory: Directory.Data, recursive: true })
      await (await openWorld()).logFile(p, 'put', origin)
    },
  })
  // back in front (Android pauses the page, and the network may have dropped meanwhile): reconnect and send at once
  void App.addListener('resume', () => devicesClient.wake())
  const nothing = () => undefined
  /** The open world, opened if there is one (so its paired computers are being kept in touch with). */
  async function openWorldIfAny() { if (config.dataDir) await openWorld().catch(nothing) }

  const bridge: Bridge = {
    async read(root, rel) {
      // a followed world comes from the GM's live session (there is no shared folder on a phone)
      if (root === 'shared') {
        await ready
        const b = await liveClient.read(String(rel))
        if (b === undefined) throw new Error("Your GM's live session isn't on this network right now. The world updates when they host again.")
        return b
      }
      try { const r = await Filesystem.readFile({ path: await pathOf(root, rel), directory: Directory.Data }); return await fromBase64(String(r.data)) } catch { return null }
    },
    async previewRead() { return null },
    async previewWrite() { return false },
    async write(root, rel, bytes) {
      const path = await pathOf(root, rel)
      await Filesystem.writeFile({ path, data: await toBase64(bytes), directory: Directory.Data, recursive: true })
      if (root === 'data') { await (await openWorld()).logFile(String(rel), 'put'); devicesClient.pushSoon() }
      return true
    },
    async list(root, rel) {
      try { return (await Filesystem.readdir({ path: await pathOf(root, rel), directory: Directory.Data })).files.map(f => f.name) } catch { return [] }
    },
    async stats(root, rels) {
      return Promise.all(rels.map(async rel => {
        try { const s = await Filesystem.stat({ path: await pathOf(root, rel), directory: Directory.Data }); return { size: s.size, mtime: Number(s.mtime) } } catch { return null }
      }))
    },
    async remove(root, rel) {
      try { await Filesystem.deleteFile({ path: await pathOf(root, rel), directory: Directory.Data }); if (root === 'data') await (await openWorld()).logFile(String(rel), 'delete') } catch { /* not there */ }
      return true
    },
    async getFolder(root) { await ready; return root === 'data' && config.dataDir && await exists(`${WORLDS}/${config.dataDir}`) ? config.dataDir : null },
    async pickFolder() { return null },
    async showFolder() { return false },
    async info() { const i = await App.getInfo(); return { version: i.version, platform: 'android', packaged: true } },
    async open(url) { if (/^https:\/\//.test(String(url))) window.open(String(url), '_blank'); return true },
    async cardsPdf() { return null },
    async cardsMakePdf() { return 0 },
    async pagePdf() { return null },

    db: {
      async load(types, kinds) {
        await ready
        if (!config.dataDir) return { empty: true }
        const w = await openWorld()
        await w.allow(types, kinds)
        const loaded = await w.load()
        if (!Object.keys(loaded.data.entries).length && !loaded.rev) return { empty: true }
        return { ...loaded, ...await identify(w, loaded.data?.meta?.title) }
      },
      async create(d, types, kinds) { return (await openWorld()).create(d, types, kinds) },
      async save(changes) {
        const c = changes as { world?: string; meta?: { title?: string } }
        const w = await openWorld()
        // changes made in a world that's no longer open (a save under way while switching) never go into this one
        if (c?.world && c.world !== await w.setting('worldId')) throw new Error('This save belongs to a world that is no longer open; nothing was written.')
        const rev = await w.save(changes)
        devicesClient.pushSoon()
        // A renamed world is renamed in the list of worlds too.
        if (c?.meta?.title) {
          const known = config.worlds.find(x => x.dir === config.dataDir)
          if (known && known.title !== c.meta.title) { known.title = c.meta.title; await saveConfig() }
        }
        return rev
      },
      async history(id) { return (await openWorld()).history(id) },
      async deleted() { return (await openWorld()).deleted() },
      async copyTo(root, rel) {
        const w = await openWorld()
        const path = await pathOf(root, rel)
        await Filesystem.mkdir({ path: path.split('/').slice(0, -1).join('/'), directory: Directory.Data, recursive: true }).catch(nothing)
        await Filesystem.deleteFile({ path, directory: Directory.Data }).catch(nothing)
        await w.copyTo(await absolute(path))
        return true
      },
      restore: notHere('Restoring a backup'),
    },
    sync: { async lines(keys) { return (await openWorld()).linesOf(keys) } },

    // sharing between devices comes with the sync work; until then the pages see no other device and no sessions
    devices: {
      async status() { await ready; await openWorldIfAny(); return devicesClient.status() },
      pairStart: notHere('Showing a pairing code'),
      async pairStop() { return true },
      find: () => devicesClient.find(),
      async join(target, code) {
        await ready
        const t = typeof target === 'string' ? devicesClient.parseAddress(target) : target
        if (!t?.host) throw new Error("That doesn't look like an address (e.g. 192.168.1.20).")
        const got = await devicesClient.join(t, String(code ?? ''), devicesClient.progress)
        const dir = await freeDir(got.title || 'World')
        await Filesystem.mkdir({ path: `${WORLDS}/${dir}`, directory: Directory.Data, recursive: true })
        const tmp = `${WORLDS}/${dir}/incoming.sqlite`
        await Filesystem.writeFile({ path: tmp, data: await toBase64(got.db), directory: Directory.Data })
        await closeWorld()
        const copy = await AndroidWorldDb.open(dbName(dir), await device())
        try { await copy.importFrom(await absolute(tmp)); await copy.startOwnLog() } finally { await copy.close() }
        await Filesystem.deleteFile({ path: tmp, directory: Directory.Data }).catch(nothing)
        for (let i = 0; i < got.files.length; i++) {
          devicesClient.progress('Copying pictures and files', i, got.files.length)
          try {
            const bytes = await got.fetch(got.files[i])
            if (bytes) await Filesystem.writeFile({ path: `${WORLDS}/${dir}/${got.files[i]}`, data: await toBase64(bytes), directory: Directory.Data, recursive: true })
          } catch { /* a picture that didn't come is fetched with the next sync */ }
        }
        config.devices = { ...(config.devices ?? {}), [got.worldId]: { key: got.key, peers: { [got.device]: { name: got.name, host: got.host, port: got.port, got: got.seq, log: got.log, since: new Date().toISOString() } } } }
        config.dataDir = dir
        await remember(got.worldId, got.title, dir)
        return dir
      },
      pull: id => devicesClient.pull(String(id)),
      async pulled(id, upTo, log) { await devicesClient.pulled(String(id), Number(upTo) || 0, String(log ?? '')); return true },
      async file(id, p, origin) { return devicesClient.fetchFile(String(id), String(p), origin) },
      async forget(id) { await devicesClient.forget(String(id)); return true },
      // the phone always asks the computer itself
      async nudge() { return false },
      async setName(name) { await ready; config.deviceName = String(name ?? '').trim().slice(0, 60) || 'Android'; await saveConfig(); return devicesClient.status() },
      onStatus: cb => devicesClient.onStatus(cb),
      onChanged: cb => devicesClient.onChanged(cb),
      onJoinProgress: cb => devicesClient.onJoinProgress(cb),
      onPush: nothing, async pushDone() { return true },
    },
    publish: { async folder() { return null }, async pick() { return null } },
    shared: {
      async scan() { return null },
      async follow(_folder, worldId, live) {
        await ready
        if (!config.dataDir) return false
        const before = followOf()
        config.follow = { ...(config.follow ?? {}), [config.dataDir]: { ...(before?.worldId === worldId ? before : {}), worldId, ...(live ? { live: { host: live.host, port: live.port, code: live.code } } : {}) } }
        await saveConfig()
        return true
      },
      async get() { await ready; return followOf() ?? null },
    },
    live: {
      async hostStatus() { return { hosting: false } },
      start: notHere('Hosting a session'),
      async stop() { return true },
      newCode: notHere('Hosting a session'),
      async sent() { return true },
      discover: () => liveClient.discover(),
      async check(target, code) {
        const t = typeof target === 'string' ? liveClient.parseAddress(target) : target
        if (!t) return { error: "That doesn't look like an address (e.g. 192.168.1.20)." }
        const r = await liveClient.check(t, code)
        return r.ok ? { ...r, host: t.host, port: t.port } : r
      },
      async follow(who) {
        await ready
        const f = followOf()
        if (f?.live) liveClient.followLive({ worldId: f.worldId, ...f.live, who: String(who ?? ''), me: String((await (await openWorld()).setting('worldId')) ?? '') })
        else liveClient.stopPlayer()
        return liveClient.status()
      },
      async playerStatus() { return liveClient.status() },
      onHost: nothing,
      onPlayer: cb => liveClient.onPlayer(cb),
      onPublished: cb => liveClient.onPublished(cb),
      sendCharacters: text => liveClient.sendCharacters(String(text ?? '')),
      onCharacter: nothing,
      async sendShared() { return { error: 'Hosting a session is not available on Android.' } },
      onShared: cb => liveClient.onShared(cb),
      // the board: a player sees what the GM shows and trades at it; the GM's side (setBoard, trades) is the host's
      async setBoard() { return { error: 'Hosting a session is not available on Android.' } },
      onTrade: nothing,
      async answerTrade() { return false },
      onBoard: cb => liveClient.onBoard(cb),
      trade: text => liveClient.trade(String(text ?? '')),
    },

    worlds: {
      async list() {
        await ready
        const worlds: KnownWorld[] = await Promise.all(config.worlds.map(async x => ({ ...x, exists: await exists(`${WORLDS}/${x.dir}`), current: isCurrent(x.dir), inApp: true })))
        return { current: config.dataDir ?? null, worldsDir: WORLDS, worlds }
      },
      async switch(dir) {
        await ready
        if (!config.worlds.some(x => x.dir === dir) || !await exists(`${WORLDS}/${dir}`)) throw new Error('There is no world in that folder any more.')
        await closeWorld(); config.dataDir = dir; await saveConfig(); return true
      },
      /** On a phone a world exists only in the app's private storage, so "forget" deletes it: folder, database and what
       * was kept for it. The open world is never deleted (the pages offer it only for the others). */
      async forget(dir) {
        await ready
        if (dir === config.dataDir) throw new Error('Open another world first, then delete this one.')
        const known = config.worlds.find(x => x.dir === dir)
        await SqlDriver.deleteDatabase(dbName(dir))
        await Filesystem.rmdir({ path: `${WORLDS}/${clean(dir)}`, directory: Directory.Data, recursive: true }).catch(nothing)
        config.worlds = config.worlds.filter(x => x.dir !== dir)
        if (known && config.devices) delete config.devices[known.id]
        if (config.follow) delete config.follow[dir]
        await saveConfig()
        return true
      },
      async create(name) {
        await ready
        const dir = await freeDir(name)
        await Filesystem.mkdir({ path: `${WORLDS}/${dir}`, directory: Directory.Data, recursive: true })
        await closeWorld()
        config.dataDir = dir
        await saveConfig()
        return dir
      },
      async newId(title) {
        const w = await openWorld(), worldId = crypto.randomUUID()
        await w.setSetting('worldId', worldId)
        await remember(worldId, title ?? '', config.dataDir!)
        return worldId
      },
      async moved(title) {
        const w = await openWorld(), worldId = await w.setting('worldId')
        config.worlds = config.worlds.filter(x => x.id !== worldId)
        await remember(worldId, title ?? '', config.dataDir!)
        return true
      },
      async entries(dir) {
        const driver = await AndroidWorldDb.open(dbName(dir), await device(), true)
        try { return Object.values((await driver.load()).data.entries as Record<string, { id: string; type: string; name: string; aliases?: string[] }>).map(e => ({ id: e.id, type: e.type, name: e.name, aliases: e.aliases ?? [] })) } finally { await driver.close() }
      },
      async copyTo(dir, text) {
        await Filesystem.writeFile({ path: `${WORLDS}/${dir}/incoming/${stamp()}.json`, data: await toBase64(new TextEncoder().encode(text)), directory: Directory.Data, recursive: true })
        return true
      },
      async takeCopies() {
        await ready
        const folder = `${WORLDS}/${config.dataDir}/incoming`
        const names = (await Filesystem.readdir({ path: folder, directory: Directory.Data }).catch(() => ({ files: [] }))).files.map(f => f.name).sort()
        return Promise.all(names.map(async name => ({ name, text: new TextDecoder().decode(await fromBase64(String((await Filesystem.readFile({ path: `${folder}/${name}`, directory: Directory.Data })).data))) })))
      },
      async copyDone(name) { await Filesystem.deleteFile({ path: `${WORLDS}/${config.dataDir}/incoming/${clean(name)}`, directory: Directory.Data }).catch(nothing); return true },
      move: notHere('Moving a world'),
    },
    // A new version is looked up on GitHub (an APK can't update itself): the bar says so and links to the download.
    onUpdate(cb) {
      void (async () => {
        try {
          const [{ version }, rel] = await Promise.all([App.getInfo(), fetch('https://api.github.com/repos/Cyan-g/GM-Notes/releases/latest').then(r => (r.ok ? r.json() : null))])
          const tag = String(rel?.tag_name ?? '').replace(/^v/, '')
          const newer = isNewer(tag, version)
          const apk = (rel?.assets ?? []).find((a: { name: string }) => /\.apk$/i.test(a.name))
          if (tag && newer) cb({ state: 'available', version: tag, url: apk?.browser_download_url ?? rel.html_url })
        } catch { /* offline, or no release yet */ }
      })()
    },
    async installUpdate() { return false },
  }
  return bridge
}
