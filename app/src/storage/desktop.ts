// The desktop app (Electron): the data folder is read and written directly through electron/preload.cjs.
// No permission prompts, no folder handle that can go stale.
import { LIGHT_W } from '../devicesync/lightCopy'
import '../android/install'
import type { Storage } from './storage'
import type { LiveDevice } from '../model/types'

/** A new version: downloading (with how far, in percent), downloaded, failed to download (with why, on a phone), or out
 * (Mac: a link; a phone downloads it in the app). */
export interface UpdateInfo { state: 'downloading' | 'ready' | 'failed' | 'available'; version: string; percent?: number; url?: string; message?: string }
export interface Bridge {
  read(root: string, rel: string): Promise<Uint8Array | null>
  /** A picture's small preview kept on this computer (main.cjs), if made yet. */
  previewRead(root: string, rel: string, width: number): Promise<Uint8Array | null>
  previewWrite(root: string, rel: string, width: number, bytes: Uint8Array): Promise<boolean>
  write(root: string, rel: string, bytes: Uint8Array): Promise<boolean>
  list(root: string, rel: string): Promise<string[]>
  /** Files' sizes and change times (null: not there). */
  stats(root: string, rels: string[]): Promise<({ size: number; mtime: number } | null)[]>
  remove(root: string, rel: string): Promise<boolean>
  getFolder(root: string): Promise<string | null>
  pickFolder(root: string): Promise<string | null>
  showFolder(root: string): Promise<boolean>
  info(): Promise<{ version: string; platform: string; packaged: boolean }>
  open(url: string): Promise<boolean>
  /** The page's print layout (the cards) as a PDF, saved where the user picks and opened; null if cancelled. */
  cardsPdf(pageSize: 'A4' | 'Letter', name: string): Promise<string | null>
  /** Make the cards' PDF (kept for cardsPdf, which asks where to save it). */
  cardsMakePdf(pageSize: 'A4' | 'Letter'): Promise<number>
  /** The open page as a PDF in its print styles, saved where the user says and opened; null if they cancelled. */
  pagePdf(pageSize: 'A4' | 'Letter', name: string): Promise<string | null>
  db: {
    load(types: string[], kinds: string[]): Promise<import('./backend').Loaded>
    create(d: unknown, types: string[], kinds: string[]): Promise<number>
    save(c: unknown): Promise<number>
    history(id: string): Promise<import('./backend').Version[]>
    deleted(): Promise<{ saved: string; entry: import('../model/types').Entry }[]>
    inHistory(paths: string[]): Promise<string[]>
    copyTo(root: string, rel: string): Promise<boolean>
    restore(name: string): Promise<boolean>
  }
  /** Syncing with the user's other devices: this world's changes after a point in its log, and its latest lines. */
  sync: {
    lines(keys: string[]): Promise<Record<string, import('../devicesync/merge').Line>>
  }
  /** The user's other devices with the open world (electron/devices.cjs). */
  devices: {
    status(): Promise<DeviceStatus>
    pairStart(): Promise<DeviceStatus>
    pairStop(): Promise<boolean>
    find(): Promise<{ host: string; port: number; title: string; name: string }[]>
    join(target: string | { host: string; port: number }, code: string): Promise<string>
    /** `first`: from the top (the first sync after pairing), when pictures this device has already needn't come again. */
    pull(id: string): Promise<{ batch: import('../devicesync/merge').SyncBatch; since: string; first?: boolean }>
    pulled(id: string, upTo: number, log: string): Promise<boolean>
    /** `light`: kept as a phone's light copy keeps it (devicesync/lightCopy.ts); a computer keeps everything. */
    file(id: string, path: string, origin?: import('../devicesync/merge').Line, light?: boolean): Promise<boolean>
    /** A phone's light copy: a picture or file that's only on the computer fetched now and kept (false: not reachable). */
    fetchMissing?(path: string): Promise<boolean>
    /** A phone's light copy: what's here only as a preview, or not at all (pictures and files the computer has). */
    lightFiles?(): Promise<string[]>
    /** A phone's light copy: whole pictures that are on the computer too, made previews again (its preview kept); how many. */
    makeLight?(paths: string[]): Promise<number>
    forget(id: string): Promise<boolean>
    /** Try a paused device again (all paused ones without `id`): a new round of tries (see DeviceStatus `paused`). */
    retry(id?: string): Promise<void>
    /** "Sync now" with a device that only connects out (a phone): told to sync on its event stream. False: pull from it as usual. */
    nudge(id: string): Promise<boolean>
    setName(name: string): Promise<DeviceStatus>
    onStatus(cb: (s: DeviceStatus) => void): void
    onChanged(cb: (id: string) => void): void
    /** A device that only connects out (a phone) pushes its changes here: they are merged and `pushDone` says how it went (the pictures they point to, or an error). */
    onPush(cb: (m: { reqId: string; id: string; batch: import('../devicesync/merge').SyncBatch }) => void): void
    pushDone(reqId: string, result: { files?: { p: string; origin?: { at: string; device: string } }[]; error?: string }): Promise<boolean>
    onJoinProgress(cb: (p: { label: string; done: number; total: number }) => void): void
    /** A device with the right pairing code asks to pair (a computer only): `pairAnswer` says whether the user allowed it. */
    onPairAsk?(cb: (m: { reqId: string; name: string; host: string; title: string }) => void): void
    pairAnswer?(reqId: string, yes: boolean): Promise<boolean>
    /** The computer stopped waiting for that answer (no answer in time): its question closes. */
    onPairAskDone?(cb: (reqId: string) => void): void
  }
  publish: {
    folder(): Promise<string | null>
    pick(): Promise<string | null>
    /** The open world's player copies on this computer (Share → Add a player on this device). */
    copies(): Promise<{ dir: string; title: string }[]>
    /** Make a player copy of the open world, called `name`, and switch to it (the page reloads); its folder. */
    addCopy(name: string): Promise<string>
    /** In a player copy: hand its characters in for the GM world on this computer (playerCharacters.ts). */
    handIn?(text: string): Promise<boolean>
    /** In the GM world: what its player copies handed in (player world id, the message, when). */
    handIns?(): Promise<{ player: string; text: string; at: string }[]>
    /** In the GM world: its side of a player copy's characters, for the copy to read when it opens. */
    handBack?(player: string, text: string): Promise<boolean>
    /** In a player copy: the GM world's side of its characters, if any. */
    handedBack?(): Promise<string | null>
  }
  /** The optional PIN on GM worlds on this computer (electron/lock.cjs): only player copies open while locked. */
  lock: {
    status(): Promise<LockStatus>
    /** A new PIN (4–6 digits), or null to take the lock away; only while unlocked. */
    set(pin: string | null): Promise<LockStatus>
    /** True when the PIN is right. */
    unlock(pin: string): Promise<boolean>
    /** Lock GM worlds now; true when the open (GM) world was closed: save first, then reload. */
    lock(): Promise<boolean>
  }
  shared: {
    scan(): Promise<{ folder: string; worlds: { worldId: string; title: string; published: string; dataVersion: number }[] } | null>
    /** Follow a GM world through a folder, a live session, or both (null keeps the folder it has). */
    follow(folder: string | null, worldId: string, live?: LiveTarget & { device: LiveKey }): Promise<boolean>
    /** `here`: a player copy of a GM world on this computer (playerCopy.ts). */
    get(): Promise<{ folder?: string; worldId: string; here?: boolean; live?: LiveTarget & { device?: LiveKey; code?: string } } | null>
  }
  /** Watch2Gether (shared/w2g.js): the key goes in and never comes back; playing links in the GM's room. */
  w2g: import('../../shared/w2g').W2g extends infer W ? { [K in keyof W]: W[K] extends (...a: infer A) => infer R ? (...a: A) => Promise<Awaited<R>> : never } : never
  /** The TaleSpire panel's server (electron/talespire.cjs): the open world, read-only, for TaleSpire on this computer.
   *  The desktop app's only (TaleSpire doesn't run on phones). */
  talespire?: {
    status(): Promise<TalespireStatus>
    /** Switch it on (a key is made the first time); it starts with the app after. */
    start(): Promise<TalespireStatus>
    stop(): Promise<TalespireStatus>
    /** A new key: a panel added to TaleSpire before has to be added again. */
    newKey(): Promise<TalespireStatus>
    /** Add GM Notes to TaleSpire's Symbiotes (it switches the server on too), or take it away. */
    install(): Promise<TalespireStatus>
    uninstall(): Promise<TalespireStatus>
    onStatus(cb: (s: TalespireStatus) => void): void
    /** What TaleSpire's panel sent (a mini's HP, the turn order), as it sent it. */
    onEvent(cb: (msg: unknown) => void): void
  }
  live: {
    hostStatus(): Promise<HostStatus>
    /** `code`: the world's live code (meta.liveCode), if it has one. */
    start(title: string, code?: string, devices?: LiveDevice[]): Promise<HostStatus>
    stop(): Promise<boolean>
    newCode(): Promise<string>
    /** Forget a player's app: it needs the code to come back. */
    cutOff(id: string): Promise<boolean>
    /** The players' apps the world knows changed (one joined, one was cut off): keep them in meta.liveDevices. */
    onDevices(cb: (list: LiveDevice[]) => void): void
    sent(): Promise<boolean>
    discover(): Promise<FoundSession[]>
    /** Join a found session, or an address typed in ("192.168.1.20" or with ":port"), with its code: this app's own key. */
    join(target: LiveTarget | string, code: string, who?: string): Promise<{ ok: true; worldId: string; title: string; host: string; port: number; device: LiveKey } | { ok?: false; error: string }>
    follow(who: string): Promise<PlayerStatus>
    playerStatus(): Promise<PlayerStatus>
    onHost(cb: (s: HostStatus) => void): void
    onPlayer(cb: (s: PlayerStatus) => void): void
    onPublished(cb: (published: string) => void): void
    /** A player: send their characters (JSON) to the GM's live session. */
    sendCharacters(text: string): Promise<{ ok?: true; error?: string }>
    /** The GM: characters a player sent. */
    onCharacter(cb: (msg: unknown) => void): void
    /** The GM's app: what's shared of a player's characters, to that player's app (sharedParts.ts). */
    sendShared(text: string): Promise<{ ok?: true; sent?: number; error?: string }>
    /** A player's app: the GM's side of its characters' shared parts. */
    onShared(cb: (msg: string) => void): void
    /** The GM: put something on the board (JSON text) or take it down (null), for every connected player. */
    setBoard(text: string | null): Promise<{ ok?: true; players?: number; error?: string }>
    /** The GM's app: a player's buy or sell at the board (src/board/protocol.ts TradeRequest, with its number). */
    onTrade(cb: (msg: unknown) => void): void
    /** The GM's app: how a trade went, the answer to the player's request. */
    answerTrade(id: number, result: { ok: true; note: string } | { error: string }): Promise<boolean>
    /** A player's app: the board as the GM shows it (JSON text, "null" when taken down). */
    onBoard(cb: (text: string) => void): void
    /** A player's app: buy or sell at the board (JSON text); how it went. */
    trade(text: string): Promise<{ ok?: true; note?: string; error?: string }>
  }
  worlds: {
    /** `locked`: GM worlds are locked, and only the worlds that may open are listed; `lockSet`: there's a PIN. */
    list(): Promise<{ current: string | null; worldsDir: string | null; worlds: import('../data/worlds').KnownWorld[]; locked?: boolean; lockSet?: boolean }>
    switch(dir: string): Promise<boolean>
    forget(dir: string): Promise<boolean>
    create(name: string): Promise<string | null>
    newId(title?: string): Promise<string>
    moved(title?: string): Promise<boolean>
    /** Another of the known worlds' entries: what it has, by id, type and names. */
    entries(dir: string): Promise<{ id: string; type: string; name: string; aliases: string[]; presets: string[] }[]>
    /** Another of the known worlds in a few numbers, to tell two copies apart (shared/worldSummary.js). */
    summary(dir: string): Promise<import('../../shared/worldSummary').WorldSummary>
    /** Put a copy (an export file's text) into another world, for when it opens. */
    copyTo(dir: string, text: string): Promise<boolean>
    /** The copies waiting for the open world (taken out of its folder). */
    takeCopies(): Promise<{ name: string; text: string }[]>
    copyDone(name: string): Promise<boolean>
    /** The open world is a player's (made in player mode), or no longer (switched to GM mode): it opens while GM worlds
     * are locked (electron/lock.cjs). One made or switched while locked stays a player's. */
    markPlayer(on: boolean): Promise<boolean>
    /** Move a world into the app's worlds folder (the old folder is renamed, not deleted). */
    move(dir: string): Promise<string>
  }
  onUpdate(cb: (info: UpdateInfo) => void): void
  /** Phones: downloads the new version in the app (the bar then shows its progress); without it, the bar links to it. */
  downloadUpdate?(): Promise<boolean>
  installUpdate(): Promise<boolean>
  /** After a right click in a text box: the word there the system's spell checker finds misspelled ('' if none) and
   *  its corrections. */
  onSpelling?(cb: (s: Spelling) => void): void
}

/** The desktop bridge, if this runs in the desktop app. */
export const desktop: Bridge | undefined = (window as unknown as { dndesk?: Bridge }).dndesk

export interface Spelling { word: string; fixes: string[] }
export type DesktopRoot = 'data' | 'backup' | 'publish' | 'shared' | 'live' | 'here'
/** The lock on GM worlds on this computer: whether there's a PIN, and whether it's locked now. */
export interface LockStatus { set: boolean; locked: boolean }

// ---- live sessions on the local network (electron/live.cjs) ----
export interface LiveTarget { host: string; port: number }
/** The TaleSpire panel's server: on with its port and the panel's address (with its key), and whether a panel is open. */
export type TalespireStatus = ({ on: true; port: number; url: string; connected: boolean } | { on: false; connected: false }) & {
  /** Whether it's added to TaleSpire (electron/talespireInstall.cjs): 'outdated' needs adding again (a new key, or added by an older GM Notes). */
  added: 'yes' | 'no' | 'outdated' | 'no-talespire' | 'not-ours' | 'unsupported'
  /** The version of GM Notes' Symbiote in TaleSpire, when one is there. */
  version?: string
}

/** This device and the open world's other devices: found, talking or away; pairing, when open. */
export interface DeviceStatus {
  me: { id: string; name: string }
  port: number | null
  addresses: string[]
  pairing: { code: string; until: number } | null
  /**
   * `waitingSince` (a phone): since when it has changes that device hasn't got yet. `paused`: no more tries by
   * themselves, after 3 that found nothing (`not-found`) or with no local network here (`no-network`), until Retry,
   * a new local network, or the app or world opened again.
   */
  devices: { id: string; name: string; state: 'connected' | 'connecting' | 'away'; host: string | null; port: number | null; lastSync: string | null; clockOff: number; error?: string; waitingSince?: string | null; paused?: Paused | null }[]
}
/** Why device sync stopped trying by itself (DeviceStatus `paused`). */
export type Paused = 'not-found' | 'no-network'
export interface FoundSession extends LiveTarget { worldId: string; title: string }
export type HostStatus =
  | { hosting: false }
  | { hosting: true; port: number; code: string; title: string; addresses: string[]; players: string[]; devices: { id: string; who: string; added: string; connected: boolean }[]; published: string | null }
/** `wrong-code`: the app needs the code (again); `old-gm`: the GM's GM Notes is too old for this one. */
export interface PlayerStatus { state: 'off' | 'searching' | 'connected' | 'wrong-code' | 'old-gm'; host?: string; port?: number }
/** A player's app's own key for a GM's live session, given when it joined with the code. */
export interface LiveKey { id: string; key: string }

export class DesktopStorage implements Storage {
  private urls = new Map<string, string>()
  /** Previews being made: two at a time, so a page of big maps doesn't hold them all decoded at once. */
  private making = 0
  private waiting: (() => void)[] = []
  constructor(private root: DesktopRoot, readonly label: string) {}

  async readBlob(path: string) {
    const b = await desktop!.read(this.root, path)
    return b ? new Blob([b as BlobPart]) : null
  }
  async writeBlob(path: string, blob: Blob) {
    await desktop!.write(this.root, path, new Uint8Array(await blob.arrayBuffer()))
    for (const [k, u] of this.urls) if (k === path || k.endsWith(`|${path}`)) { URL.revokeObjectURL(u); this.urls.delete(k) }
  }
  list(dir: string) { return desktop!.list(this.root, dir) }
  stats(paths: string[]) { return desktop!.stats(this.root, paths) }
  async remove(path: string) { await desktop!.remove(this.root, path) }
  async fileUrl(path: string): Promise<string | null> {
    const hit = this.urls.get(path)
    if (hit) return hit
    const b = await this.readBlob(path)
    // a phone's light copy (devicesync/lightCopy.ts): only the preview is here, which does wherever it's shown
    if (!b) return desktop!.devices.fetchMissing ? this.previewUrl(path, LIGHT_W) : null
    const url = URL.createObjectURL(b)
    this.urls.set(path, url)
    return url
  }
  async fullUrl(path: string) {
    if (desktop!.devices.fetchMissing && !(await this.stats([path]))[0]) {
      if (!await desktop!.devices.fetchMissing(path).catch(() => false)) return null
      for (const [k, u] of this.urls) if (k === path || k.endsWith(`|${path}`)) { URL.revokeObjectURL(u); this.urls.delete(k) }
    }
    return this.fileUrl(path)
  }
  async previewUrl(path: string, width: number): Promise<string | null> {
    const k = `${width}|${path}`, hit = this.urls.get(k)
    if (hit) return hit
    const kept = await desktop!.previewRead(this.root, path, width).catch(() => null)
    const b = kept ? new Blob([kept as BlobPart], { type: 'image/webp' }) : await this.queued(() => this.makePreview(path, width))
    // a picture that's small already (or can't be read as one): the picture itself (not on a phone's light copy, where
    // the picture isn't here: fileUrl would ask for this preview again)
    if (!b) return desktop!.devices.fetchMissing && width === LIGHT_W ? null : this.fileUrl(path)
    const url = URL.createObjectURL(b)
    this.urls.set(k, url)
    return url
  }
  private async queued<T>(fn: () => Promise<T>): Promise<T> {
    if (this.making >= 2) await new Promise<void>(r => this.waiting.push(r))
    this.making++
    try { return await fn() } finally { this.making--; this.waiting.shift()?.() }
  }
  /** The picture scaled down to `width` (decoded off the page's thread), kept for next time; null if it's no bigger. */
  private async makePreview(path: string, width: number): Promise<Blob | null> {
    const b = await this.readBlob(path)
    if (!b || b.size < 200_000) return null
    try {
      const full = await createImageBitmap(b)
      if (full.width <= width) { full.close(); return null }
      const small = await createImageBitmap(full, { resizeWidth: width, resizeHeight: Math.max(1, Math.round(full.height * width / full.width)), resizeQuality: 'medium' })
      full.close()
      const c = new OffscreenCanvas(small.width, small.height)
      c.getContext('2d')!.drawImage(small, 0, 0)
      small.close()
      const out = await c.convertToBlob({ type: 'image/webp', quality: 0.85 })
      desktop!.previewWrite(this.root, path, width, new Uint8Array(await out.arrayBuffer())).catch(() => {})
      return out
    } catch { return null }
  }
}

/** The data folder's name for the title and the Data page: its last part, or the full path on request. */
export const folderName = (dir: string) => dir.split(/[\\/]/).filter(Boolean).pop() ?? dir
