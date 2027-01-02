// The Android side of what electron/preload.cjs gives the desktop pages: the same `window.dndesk` calls, answered here
// from the app's own storage (Capacitor Filesystem for pictures and files, the native SQLite plugin for the world).
// Worlds live in the app's private storage, one folder each: files/worlds/<folder>/ (images, files, backups) and a
// database named after the folder. What can't exist on a phone (hosting, the Drive folder, printing, folders on the
// disk) answers "nothing there", and the pages hide those controls. Smaller copies of pictures are kept in
// previews/<width>/ of the world's folder (not part of the world: not logged, not synced), and a world paired with a
// computer is a light copy there (devicesync/lightCopy.ts): a picture only as its LIGHT_W preview, an attached file
// only as a marker in previews/remote/, until it's opened.
import { App } from '@capacitor/app'
import { keepWorking } from '../app/backgroundWork'
import { Directory, Filesystem } from '@capacitor/filesystem'
import { CapacitorHttp } from '@capacitor/core'
import { Preferences } from '@capacitor/preferences'
import type { Bridge } from '../storage/desktop'
import type { KnownWorld } from '../data/worlds'
import { AndroidWorldDb } from './worldDb'
import { downloadUpdate, installUpdate, watchUpdates } from './update'
import { SqlDriver } from './sqlDriver'
import { createLiveClient } from './liveClient'
import { createDevicesClient, type Pair } from './devicesClient'
import { addPairing } from '../../shared/pairs'
import { createW2g, type W2gConfig } from '../../shared/w2g'
import { summarizeWorld } from '../../shared/worldSummary'
import type { SyncBatch } from '../devicesync/merge'
import { LIGHT_W, keptLight, lightPreview, mapPictures } from '../devicesync/lightCopy'

/** `live.code`: saved before the sealed sessions (the client joins with it once and keeps `device` instead). */
interface Follow { worldId: string; live?: { host: string; port: number; device?: { id: string; key: string }; code?: string } }
interface Config { w2g?: W2gConfig; deviceId?: string; deviceName?: string; dataDir?: string; worlds: { id: string; title: string; dir: string; opened: string; unsettled?: boolean; older?: boolean }[]; follow?: Record<string, Follow>; devices?: Record<string, Pair> }
const WORLDS = 'worlds'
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
    saveLiveDevice(device) { const f = followOf(); if (f?.live) { f.live.device = { id: device.id, key: device.key }; delete f.live.code; void saveConfig() } },
  })

  // Watch2Gether, through the native side (its server doesn't answer to pages)
  const w2g = createW2g({
    load: () => config.w2g ?? {},
    save(c) { config.w2g = c; return saveConfig() },
    async post(url, body) {
      const r = await CapacitorHttp.post({ url, headers: { 'content-type': 'application/json', accept: 'application/json' }, data: body, connectTimeout: 15000, readTimeout: 15000 })
      return { status: r.status, data: r.data }
    },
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
  /** Stay in touch with the paired computers of the world that just opened; not while it looks like a copy the user
   * hasn't settled yet (two copies with one world ID share the sync markers, and one would silently miss changes). */
  async function startDevices(w: AndroidWorldDb) {
    const id = await w.setting('worldId')
    devicesClient.start(id && !await copyOfHere(String(id)) ? String(id) : null)
  }
  const isCurrent = (dir: string) => config.dataDir === dir
  /** This phone's copy of world `id`, if it has one (the open one first, then the one opened last). */
  async function copyHere(id: string) {
    const list = [...config.worlds.filter(x => x.dir === config.dataDir), ...config.worlds]
    for (const x of list) if (x.id === id && await exists(`${WORLDS}/${x.dir}`)) return x
    return null
  }

  /** Put a world first in the list (`extra`: { unsettled: true } for a copy not settled yet). */
  async function remember(id: string, title: string, dir: string, extra: { unsettled?: boolean; older?: boolean } = {}) {
    config.worlds = [{ id, title: title || dir, dir, opened: new Date().toISOString(), ...extra }, ...config.worlds.filter(x => x.dir !== dir)]
    await saveConfig()
  }
  /** Another folder that still holds a world with this ID (the open world then looks like a copy of it); an older copy
   * the user already set aside (`older`) doesn't count. */
  async function copyOfHere(worldId: string) {
    for (const x of config.worlds) if (x.id === worldId && x.dir !== config.dataDir && !x.older && await exists(`${WORLDS}/${x.dir}`)) return x
    return null
  }
  /** The open world's ID (made once, when it has none), and whether it looks like a copy of one in another folder. */
  async function identify(w: AndroidWorldDb, title: string | undefined) {
    const dir = config.dataDir!
    let worldId = await w.setting('worldId')
    if (!worldId) { worldId = crypto.randomUUID(); await w.setSetting('worldId', worldId) }
    const other = await copyOfHere(worldId)
    // listed as a copy not settled yet, so it can be found again (and renamed) until the user says which it is
    if (other) {
      devicesClient.start(null)
      // an older copy opened to look at it stays an older copy (else the kept one would count it again and ask anew)
      const older = config.worlds.find(x => x.dir === dir)?.older
      await remember(worldId, title ?? '', dir, older ? { older } : { unsettled: true })
      return { worldId, copyOf: { title: other.title, dir: other.dir } }
    }
    // rows of this ID whose folder is gone go (an older copy set aside stays listed)
    const gone = new Set<string>()
    for (const x of config.worlds) if (x.id === worldId && x.dir !== dir && !await exists(`${WORLDS}/${x.dir}`)) gone.add(x.dir)
    config.worlds = config.worlds.filter(x => !gone.has(x.dir))
    await remember(worldId, title ?? '', dir)
    return { worldId }
  }
  // ---------- previews and the light copy ----------
  const previewOf = (dir: string, rel: string, width: number | 'remote') => `${WORLDS}/${dir}/previews/${width}/${clean(rel)}${width === 'remote' ? '' : '.webp'}`
  async function readPath(path: string) { try { return await fromBase64(String((await Filesystem.readFile({ path, directory: Directory.Data })).data)) } catch { return null } }
  async function writePath(path: string, bytes: Uint8Array) { await Filesystem.writeFile({ path, data: await toBase64(bytes), directory: Directory.Data, recursive: true }) }
  const unlink = (path: string) => Filesystem.deleteFile({ path, directory: Directory.Data }).then(() => true, () => false)
  /** A picture that changed or went: its previews go too (they'd show the old one). */
  async function dropPreviews(dir: string, rel: string) {
    let widths: string[] = []
    try { widths = (await Filesystem.readdir({ path: `${WORLDS}/${dir}/previews`, directory: Directory.Data })).files.map(f => f.name) } catch { return }
    for (const w of widths) await unlink(previewOf(dir, rel, w === 'remote' ? 'remote' : Number(w)))
  }
  /** Keep a picture or file from the computer as the light copy does: a picture as its preview, a file as a marker
   * (the whole one goes, if an older one was here). False: it's to be kept whole (a small picture). */
  async function keepLight(dir: string, rel: string, bytes: Uint8Array) {
    if (rel.startsWith('files/')) await writePath(previewOf(dir, rel, 'remote'), new Uint8Array())
    else {
      const small = await lightPreview(bytes)
      if (!small) return false
      await writePath(previewOf(dir, rel, LIGHT_W), small)
    }
    await unlink(`${WORLDS}/${dir}/${clean(rel)}`)
    return true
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
    async writeFile(p, bytes, origin, light) {
      const w = await openWorld(), dir = worldDir
      await dropPreviews(dir, p)
      if (!light || !await keepLight(dir, p, bytes)) await writePath(await pathOf('data', p), bytes)
      await w.logFile(p, 'put', origin)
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
    async previewRead(root, rel, width) {
      if (root !== 'data') return null
      await ready
      if (!config.dataDir) return null
      const dir = config.dataDir
      // a picture that's only here as the light copy's preview: that one, whatever the size asked for
      return await readPath(previewOf(dir, String(rel), Number(width))) ?? (await exists(`${WORLDS}/${dir}/${clean(String(rel))}`) ? null : await readPath(previewOf(dir, String(rel), LIGHT_W)))
    },
    async previewWrite(root, rel, width, bytes) {
      if (root !== 'data') return false
      await ready
      if (!config.dataDir) return false
      await writePath(previewOf(config.dataDir, String(rel), Number(width)), bytes)
      return true
    },
    async write(root, rel, bytes) {
      const path = await pathOf(root, rel)
      await Filesystem.writeFile({ path, data: await toBase64(bytes), directory: Directory.Data, recursive: true })
      if (root === 'data') { await dropPreviews(config.dataDir!, String(rel)); await (await openWorld()).logFile(String(rel), 'put'); devicesClient.changedHere() }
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
      if (root === 'data' && config.dataDir) await dropPreviews(config.dataDir, String(rel))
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
        devicesClient.changedHere()
        // A renamed world is renamed in the list of worlds too.
        if (c?.meta?.title) {
          const known = config.worlds.find(x => x.dir === config.dataDir)
          if (known && known.title !== c.meta.title) { known.title = c.meta.title; await saveConfig() }
        }
        return rev
      },
      async history(id) { return (await openWorld()).history(id) },
      async deleted() { return (await openWorld()).deleted() },
      async inHistory(paths) { return (await openWorld()).inHistory(paths.map(String)) },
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
        const joinWith = async (progress: (label: string, done: number, total: number) => void) => {
          const got = await devicesClient.join(t, String(code ?? ''), progress, async id => !!await copyHere(id))
          // paired again (or with another computer) while this phone has the world already: that copy is paired and
          // synced (only what differs comes, pictures it has stay), no second copy
          const mine = got.copy ? null : await copyHere(got.worldId)
          if (!got.copy) {
            if (!mine) throw new Error("This phone's copy of the world is gone: join again to copy it.")
            // the world's other pairings stay; a second computer's own key is kept for it alone (shared/pairs.js)
            const old = config.devices?.[got.worldId]?.peers?.[got.device]
            config.devices = { ...(config.devices ?? {}), [got.worldId]: addPairing(config.devices?.[got.worldId], got, { name: got.name, host: got.host, port: got.port, got: 0, log: '', since: old?.since ?? '' }) }
            await closeWorld()
            config.dataDir = mine.dir
            await remember(got.worldId, mine.title, mine.dir)
            return mine.dir
          }
          const world = got.copy
          const dir = await freeDir(got.title || 'World')
          await Filesystem.mkdir({ path: `${WORLDS}/${dir}`, directory: Directory.Data, recursive: true })
          const tmp = `${WORLDS}/${dir}/incoming.sqlite`
          await Filesystem.writeFile({ path: tmp, data: await toBase64(world.db), directory: Directory.Data })
          await closeWorld()
          const copy = await AndroidWorldDb.open(dbName(dir), await device())
          // the light copy (devicesync/lightCopy.ts) keeps maps whole: which pictures those are, from the copy itself
          let maps = new Set<string>()
          try {
            await copy.importFrom(await absolute(tmp)); await copy.startOwnLog()
            try { maps = mapPictures(Object.values(((await copy.load()) as { data: { entries: Record<string, { fields?: Record<string, unknown> }> } }).data.entries)) } catch { /* every picture whole, then */ }
          } finally { await copy.close() }
          await Filesystem.deleteFile({ path: tmp, directory: Directory.Data }).catch(nothing)
          // a picture that doesn't come (a network hiccup) is tried once more at the end; one still missing is fetched by
          // the first sync, which checks every picture the world uses (devicesync/devices.ts, fetchMissed)
          const again: string[] = []
          const fetchOne = async (p: string) => {
            const light = keptLight(p, maps, got.worldId)
            // an attached file isn't fetched at all in a light copy: it comes when it's opened
            if (light && p.startsWith('files/')) { await keepLight(dir, p, new Uint8Array()); return true }
            try {
              const bytes = await world.fetch(p)
              if (bytes && !(light && await keepLight(dir, p, bytes))) await writePath(`${WORLDS}/${dir}/${p}`, bytes)
              return true
            } catch { return false }
          }
          for (let i = 0; i < world.files.length; i++) {
            const p = world.files[i]
            progress(keptLight(p, maps, got.worldId) ? 'Copying pictures as previews' : 'Copying pictures and files', i, world.files.length)
            if (!await fetchOne(p)) again.push(p)
          }
          for (const p of again) await fetchOne(p)
          // a new copy: pairings left from a copy that is gone don't count, unless they share the key
          config.devices = { ...(config.devices ?? {}), [got.worldId]: addPairing(config.devices?.[got.worldId]?.key === got.key ? config.devices[got.worldId] : null, got, { name: got.name, host: got.host, port: got.port, got: world.seq, log: world.log, since: new Date().toISOString() }) }
          config.dataDir = dir
          await remember(got.worldId, got.title, dir)
          return dir
        }
        // copying the world finishes even if the app leaves the screen meanwhile (app/backgroundWork.ts)
        return keepWorking('Copying the world from the computer', w => joinWith((label, done, total) => { devicesClient.progress(label, done, total); w.progress(done, total, label) }))
      },
      pull: id => devicesClient.pull(String(id)),
      async pulled(id, upTo, log) { await devicesClient.pulled(String(id), Number(upTo) || 0, String(log ?? '')); return true },
      async file(id, p, origin, light) { return devicesClient.fetchFile(String(id), String(p), origin, !!light) },
      async fetchMissing(p) {
        await ready
        const rel = clean(String(p)), dir = config.dataDir
        if (!dir) return false
        if (await exists(`${WORLDS}/${dir}/${rel}`)) return true
        const bytes = await devicesClient.fetchAny(rel)
        if (!bytes) return false
        // kept from now on, not logged: the world's log has it already, as the computer's
        await writePath(`${WORLDS}/${dir}/${rel}`, bytes)
        await unlink(previewOf(dir, rel, 'remote'))
        return true
      },
      async lightFiles() {
        await ready
        const dir = config.dataDir
        if (!dir) return []
        const ls = async (path: string) => { try { return (await Filesystem.readdir({ path, directory: Directory.Data })).files.map(f => f.name) } catch { return [] } }
        const out: string[] = []
        for (const n of await ls(`${WORLDS}/${dir}/previews/${LIGHT_W}/images`)) { const p = `images/${n.replace(/\.webp$/, '')}`; if (!await exists(`${WORLDS}/${dir}/${p}`)) out.push(p) }
        for (const n of await ls(`${WORLDS}/${dir}/previews/remote/files`)) { const p = `files/${n}`; if (!await exists(`${WORLDS}/${dir}/${p}`)) out.push(p) }
        return out
      },
      async makeLight(paths) {
        await ready
        const dir = config.dataDir
        if (!dir) return 0
        let n = 0
        for (const p of paths) {
          const rel = clean(String(p)), bytes = rel.startsWith('images/') ? await readPath(`${WORLDS}/${dir}/${rel}`) : null
          if (bytes && await keepLight(dir, rel, bytes)) n++
        }
        return n
      },
      async forget(id) { await devicesClient.forget(String(id)); return true },
      async retry(id) { devicesClient.retry(id ? String(id) : undefined) },
      // the phone always asks the computer itself
      async nudge() { return false },
      async setName(name) { await ready; config.deviceName = String(name ?? '').trim().slice(0, 60) || 'Android'; await saveConfig(); return devicesClient.status() },
      onStatus: cb => devicesClient.onStatus(cb),
      onChanged: cb => devicesClient.onChanged(cb),
      onJoinProgress: cb => devicesClient.onJoinProgress(cb),
      onPush: nothing, async pushDone() { return true },
    },
    publish: { async folder() { return null }, async pick() { return null }, async copies() { return [] }, addCopy: notHere('A player copy on this device') },
    // the lock on GM worlds is the computer's (a phone isn't shared at the table the same way)
    w2g: { async status() { await ready; return w2g.status() }, set: w2g.set, newRoom: w2g.newRoom, play: w2g.play },
    lock: { async status() { return { set: false, locked: false } }, set: notHere('Locking GM worlds'), async unlock() { return true }, async lock() { return false } },
    shared: {
      async scan() { return null },
      async follow(_folder, worldId, live) {
        await ready
        if (!config.dataDir) return false
        const before = followOf()
        config.follow = { ...(config.follow ?? {}), [config.dataDir]: { ...(before?.worldId === worldId ? before : {}), worldId, ...(live ? { live: { host: live.host, port: live.port, device: { id: live.device.id, key: live.device.key } } } : {}) } }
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
      cutOff: notHere('Hosting a session'),
      onDevices: nothing,
      async sent() { return true },
      discover: () => liveClient.discover(),
      async join(target, code, who) {
        const t = typeof target === 'string' ? liveClient.parseAddress(target) : target
        if (!t) return { error: "That doesn't look like an address (e.g. 192.168.1.20)." }
        const r = await liveClient.join(t, code, String(who ?? ''))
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
        // a world that follows a GM's says so (with the GM world's name when it's on this phone too)
        const playerOf = (dir: string) => { const f = config.follow?.[dir], gm = f && config.worlds.find(y => y.id === f.worldId)?.title; return f ? { player: 'follows' as const, ...(gm ? { follows: gm } : {}) } : {} }
        const worlds: KnownWorld[] = await Promise.all(config.worlds.map(async x => ({ ...x, exists: await exists(`${WORLDS}/${x.dir}`), current: isCurrent(x.dir), inApp: true, ...playerOf(x.dir) })))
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
        // the pairing belongs to the world's ID: it stays while another copy of it is kept
        if (known && config.devices && !config.worlds.some(x => x.id === known.id)) delete config.devices[known.id]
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
        const w = await openWorld(), old = await w.setting('worldId'), worldId = crypto.randomUUID()
        await w.setSetting('worldId', worldId)
        // the other copy keeps the old ID, alone now: no longer a copy to settle
        for (const x of config.worlds) if (x.id === old) delete x.unsettled
        await remember(worldId, title ?? '', config.dataDir!)
        void startDevices(w)
        return worldId
      },
      async moved(title) {
        // a phone can't open a folder: the other copy stays listed as an older copy (deleted there when the user is sure)
        const w = await openWorld(), worldId = await w.setting('worldId')
        config.worlds = config.worlds.map(x => (x.id === worldId && x.dir !== config.dataDir ? { ...x, older: true, unsettled: undefined } : x))
        await remember(worldId, title ?? '', config.dataDir!)
        void startDevices(w)
        return true
      },
      async summary(dir) {
        if (dir === config.dataDir || !config.worlds.some(x => x.dir === dir)) throw new Error("That isn't one of your other worlds.")
        const driver = await AndroidWorldDb.open(dbName(dir), await device(), true)
        try { return summarizeWorld((await driver.load()).data) } finally { await driver.close() }
      },
      async entries(dir) {
        const driver = await AndroidWorldDb.open(dbName(dir), await device(), true)
        try { return Object.values((await driver.load()).data.entries as Record<string, { id: string; type: string; name: string; aliases?: string[]; fields?: { presets?: unknown } }>).map(e => ({ id: e.id, type: e.type, name: e.name, aliases: e.aliases ?? [], presets: Array.isArray(e.fields?.presets) ? e.fields.presets as string[] : [] })) } finally { await driver.close() }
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
      // the lock on GM worlds is the computer's: nothing to mark on a phone
      async markPlayer() { return false },
      async copyDone(name) { await Filesystem.deleteFile({ path: `${WORLDS}/${config.dataDir}/incoming/${clean(name)}`, directory: Directory.Data }).catch(nothing); return true },
      move: notHere('Moving a world'),
    },
    // A new version: looked up on GitHub, downloaded in the app and handed to Android's installer (android/update.ts)
    onUpdate(cb) { watchUpdates(cb) },
    downloadUpdate,
    installUpdate,
  }
  return bridge
}
