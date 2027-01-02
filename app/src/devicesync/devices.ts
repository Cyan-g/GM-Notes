// Taking the user's other devices' changes into the open world. The network side is electron/devices.cjs: it
// finds the devices and says when one of them changed something; here those changes are fetched, merged (merge.ts)
// into the world in memory and saved, each marked as the other device's in the change log (so it isn't sent back as
// new), every replaced entry kept in History; pictures the changes point to are fetched after (on a phone as its
// light copy keeps them, lightCopy.ts). Two devices keeping the world at different data versions (one updated, the
// other not) take nothing from each other until both run the same version: the changes wait on each side.
import { reactive } from 'vue'
import { askOrNot } from '../app/ask'
import { keepWorking, startWork, type Work } from '../app/backgroundWork'
import { desktop, type DeviceStatus, type Paused } from '../storage/desktop'
import { db, keepVersion, save, state, syncSave, touch } from '../data/store'
import { DATA_VERSION } from '../data/migrations'
import { applyPlan, planMerge, type Conflict, type Line, type SyncBatch } from './merge'
import { WAIT_MS, keepsEverything, keptLight, lightState, mapPictures, setKeepEverything } from './lightCopy'
import { dataPaths } from '../data/transfer'
import { admitEntry } from '../data/admit'
import type { Problem } from '../data/validate'
import { noteJoinForLock } from '../data/lock'
import { openOther } from '../data/worlds'

export interface MergeResult { changed: number; conflicts: Conflict[]; skipped: number; leftOut: Problem[]; files: { need: string[]; gone: string[] }; origin: Record<string, Line> }

/** What the window shows about syncing: the devices, and what the last syncs brought (for a notice). */
export const devices = reactive({
  status: null as DeviceStatus | null,
  /** "Keep everything on this phone" for the open world (lightCopy.ts); a computer always does. */
  keepAll: false,
  /** Changed on both devices since they last talked, newest last (cleared when the notice is closed). */
  conflicts: [] as (Conflict & { device: string })[],
  /** What the data check left out of another device's changes (merge.ts), newest last (cleared with the notice). */
  leftOut: [] as (Problem & { device: string })[],
  /** The last sync's error, if any. */
  error: '',
  /** Devices whose world is at another data version, by ID: 'here' when this device needs the update, 'there' when they do. */
  behind: {} as Record<string, 'here' | 'there'>,
  busy: false,
})

/** Take `batch` (another device's changes) into the open world and save. `since`: when the two last talked. */
let mergeChain: Promise<unknown> = Promise.resolve()
/** One merge at a time: a pull and a pushed batch must not decide on lines the other is about to change. */
export function mergeBatch(batch: SyncBatch, since = '', from = ''): Promise<MergeResult> {
  const run = mergeChain.then(() => mergeBatchNow(batch, since, from))
  mergeChain = run.catch(() => undefined)
  return run
}
async function mergeBatchNow(batch: SyncBatch, since = '', from = ''): Promise<MergeResult> {
  if (!desktop || !state.db || state.readOnly) throw new Error('This world can\'t take changes right now.')
  // it may be a copy of another folder's world: nothing comes in until the user says (they'd share the sync markers)
  if (state.copyOf) throw new Error('Waiting: first answer whether this world is a copy (the question at the top).')
  // another data version: nothing is merged (its entries could be of a shape this one can't store, or older than it
  // expects), and nothing is marked as received, so it all comes once both run the same version
  const gap = batch.version == null || batch.version === DATA_VERSION ? null : batch.version > DATA_VERSION ? 'here' : 'there'
  if (from) { if (gap) devices.behind[from] = gap; else delete devices.behind[from] }
  if (gap) {
    const name = devices.status?.devices.find(d => d.id === from)?.name ?? 'The other device'
    throw new Error(gap === 'here' ? `${name} runs a newer GM Notes: update GM Notes here to sync with it. Changes on both wait until then.`
      : `${name} runs an older GM Notes: update GM Notes there to sync with it. Changes on both wait until then.`)
  }
  // anything waiting to be saved here goes first, so its time is in the log before comparing
  if (state.dirty && !await save()) throw new Error(state.error || 'This world couldn\'t save its own changes first.')
  const keys = [...new Set(batch.items.map(x => `${x.kind}:${x.key}`))]
  const local: Record<string, Line> = await desktop.sync.lines(keys)
  const plan = planMerge(db(), batch, local, since, admitEntry)
  const changed = applyPlan(db(), plan)
  if (changed) {
    for (const id of plan.keep) keepVersion.add(id)
    syncSave.origin = { ...syncSave.origin, ...plan.origin }
    syncSave.removals += plan.delEntries.length
    touch()
    // not saved: not marked as received either (pullFrom stops before `pulled`), so it's pulled again next time
    if (!await save()) throw new Error(state.error || state.readOnly || 'The changes from the other device couldn\'t be saved.')
  }
  return { changed, conflicts: plan.conflicts, skipped: plan.skipped, leftOut: plan.leftOut, files: plan.files, origin: plan.origin }
}

// ---- pulling from a device: one at a time, again if it changed while pulling ----
const queue = new Set<string>()
let running = false
async function pullAll() {
  if (running) return
  running = true
  devices.busy = true
  try {
    while (queue.size) {
      const id = queue.values().next().value as string
      queue.delete(id)
      try { await pullFrom(id); devices.error = '' } catch (e) { devices.error = (e as Error).message }
    }
  } finally { running = false; devices.busy = false }
}
// ---- pictures that didn't come (a network hiccup): kept per device and tried again at its next sync ----
type Later = { p: string; origin?: Line }
/** Whether a picture or file coming from a computer is kept light here: only on a phone (which can say what it has as
 * previews), never a map. */
const light = (p: string) => !!desktop?.devices.lightFiles && keptLight(p, mapPictures(Object.values(db().entries)), state.worldId)
/** The open world's light copy settings: its backups thin faster while a phone is paired and keeps it light, unless
 * changes made here have waited over an hour for a computer (they're only on this phone meanwhile). */
function lightNow() {
  devices.keepAll = keepsEverything(state.worldId)
  lightState.on = () => !!desktop?.devices.lightFiles && !!devices.status?.devices.length && !devices.keepAll
    && !devices.status.devices.some(d => d.waitingSince && Date.now() - Date.parse(d.waitingSince) > WAIT_MS)
}
// kept per world and device: a device paired in two worlds has a list for each
const LATER_KEY = 'gm-notes-device-files-later'
const laterKey = (id: string) => `${state.worldId}:${id}`
const readLater = (): Record<string, Later[]> => { try { return JSON.parse(localStorage.getItem(LATER_KEY) ?? '{}') } catch { return {} } }
const writeLater = (m: Record<string, Later[]>) => { try { localStorage.setItem(LATER_KEY, JSON.stringify(m)) } catch { /* private storage off: tried again only this time */ } }
function laterFiles(id: string, p: string, origin?: Later['origin']) {
  const m = readLater(), l = (m[laterKey(id)] ??= [])
  if (!l.some(x => x.p === p)) l.push({ p, ...(origin ? { origin } : {}) })
  writeLater(m)
}
async function retryFiles(id: string) {
  const m = readLater(), l = m[laterKey(id)] ?? []
  // a list from before they were kept per world: dropped (which world it was for isn't known; the check after pairing,
  // fetchMissed, finds what's still missing)
  if (m[id]) { delete m[id]; writeLater(m) }
  if (!l.length) return
  const left: Later[] = []
  for (const x of l) { try { await desktop!.devices.file(id, x.p, x.origin, light(x.p)) } catch { left.push(x) } }
  if (left.length) m[laterKey(id)] = left; else delete m[laterKey(id)]
  writeLater(m)
}
// ---- after pairing: every picture and file the world's entries use is checked once (per device), and what the first
// copy didn't get (a network hiccup while copying) is fetched, or queued for the next sync like any picture ----
const CHECKED_KEY = 'gm-notes-device-files-checked'
const checkedKey = (id: string) => `${state.worldId}:${id}`
function readChecked(): string[] { try { return JSON.parse(localStorage.getItem(CHECKED_KEY) ?? '[]') } catch { return [] } }
async function fetchMissed(id: string) {
  if (!state.worldId || readChecked().includes(checkedKey(id))) return
  const used = [...new Set(Object.values(db().entries).flatMap(dataPaths))].filter(p => /^(images|files)\/[^/]+$/.test(p))
  const here = used.length ? await desktop!.stats('data', used) : [], previews = new Set(await desktop!.devices.lightFiles?.() ?? [])
  const missed = used.filter((p, i) => !here[i] && !previews.has(p))
  if (missed.length) {
    // each logged as the other device's (with the line it has here, else as old as can be), so it isn't sent back as new
    const lines = await desktop!.sync.lines(missed.map(p => `file:${p}`))
    for (const p of missed) {
      const origin: Line = lines[`file:${p}`] ?? { at: new Date(0).toISOString(), device: id }
      try { await desktop!.devices.file(id, p, origin, light(p)) } catch { laterFiles(id, p, origin) }
    }
  }
  try { localStorage.setItem(CHECKED_KEY, JSON.stringify([...readChecked(), checkedKey(id)])) } catch { /* checked again next time */ }
}

/** Everything a device changed since this one last got its changes, batch by batch (pictures that didn't come last time
 * first; after pairing, what the first copy missed). */
async function pullFrom(id: string) {
  // once changes or pictures come, the rest of the round finishes even if the app leaves the screen meanwhile
  let work: Work | undefined
  try { await pullRounds(id, name => (work ??= startWork(`Syncing with ${name}`))) } finally { work?.end() }
}
async function pullRounds(id: string, busy: (name: string) => Work) {
  await retryFiles(id)
  await fetchMissed(id)
  for (let round = 0; round < 50; round++) {
    if (!state.db || state.readOnly) return
    const { batch, since, first } = await desktop!.devices.pull(id)
    const name = devices.status?.devices.find(d => d.id === id)?.name ?? 'another device'
    const work = batch.items.length || batch.more ? busy(name) : undefined
    const r = await mergeBatch(batch, since, id)
    devices.conflicts.push(...r.conflicts.map(c => ({ ...c, device: name })))
    devices.leftOut.push(...r.leftOut.map(p => ({ ...p, device: name })))
    // the first sync after pairing names every picture of the world: the ones here already (a copy paired again) stay
    let need = r.files.need
    if (first && need.length) {
      const here = await desktop!.stats('data', need), previews = new Set(await desktop!.devices.lightFiles?.() ?? [])
      need = need.filter((p, i) => !here[i] && !previews.has(p))
    }
    const pics = need.length ? work ?? busy(name) : undefined
    for (let i = 0; i < need.length; i++) {
      const p = need[i]
      pics?.progress(i, need.length, `Syncing with ${name}: pictures`)
      try { await desktop!.devices.file(id, p, r.origin[`file:${p}`], light(p)) } catch { laterFiles(id, p, r.origin[`file:${p}`]) }
    }
    await desktop!.devices.pulled(id, batch.upTo, batch.log)
    if (!batch.more) return
  }
}

// ---- what the screens use (DevicesDialog, DeviceJoin) ----
const plainError = (e: unknown) => new Error(String((e as Error).message ?? e).replace(/^Error invoking remote method '[^']+': (Error: )?/, ''))
async function call<T>(job: () => Promise<T>): Promise<T> { try { return await job() } catch (e) { throw plainError(e) } }
export async function refreshDevices() { if (desktop?.devices) { devices.status = await desktop.devices.status(); lightNow() } }
/** "Keep everything on this phone" on or off for the open world. On: what's only a preview or on the computer comes
 * now (`progress` as it goes; how many couldn't). Off: the whole pictures that aren't maps become previews again. */
export async function setKeepAll(on: boolean, progress: (done: number, total: number) => void = () => {}) {
  if (!state.worldId || !desktop?.devices.lightFiles) return 0
  setKeepEverything(state.worldId, on)
  lightNow()
  if (on) {
    const list = await desktop.devices.lightFiles()
    let failed = 0
    // finishes even if the app leaves the screen meanwhile (app/backgroundWork.ts)
    await keepWorking('Copying whole pictures to this phone', async w => {
      for (let i = 0; i < list.length; i++) { progress(i, list.length); w.progress(i, list.length); if (!await desktop!.devices.fetchMissing!(list[i]).catch(() => false)) failed++ }
    })
    return failed
  }
  return freeUpSpace(progress)
}
/** The whole pictures here that the light copy keeps as previews (not maps), made previews again; how many. Only ones
 * that came from another device: a picture added on this phone may not have reached the computer yet. One with no line
 * in the log came with the first copy (a joined copy starts its log empty); every picture saved here is logged. */
export async function freeUpSpace(progress: (done: number, total: number) => void = () => {}) {
  const me = devices.status?.me.id
  if (!desktop?.devices.makeLight || !devices.status?.devices.length || !me) return 0
  const maps = mapPictures(Object.values(db().entries))
  const pics = (await desktop.list('data', 'images')).map(n => `images/${n}`).filter(p => !maps.has(p))
  const lines = await desktop.sync.lines(pics.map(p => `file:${p}`))
  const all = pics.filter(p => { const l = lines[`file:${p}`]; return !l || l.device !== me })
  let n = 0
  for (let i = 0; i < all.length; i += 20) { progress(i, all.length); n += await desktop.devices.makeLight(all.slice(i, i + 20)) }
  return n
}
export async function setDeviceName(name: string) { devices.status = await call(() => desktop!.devices.setName(name)) }
export async function startPairing() { devices.status = await call(() => desktop!.devices.pairStart()) }
export async function stopPairing() { await call(() => desktop!.devices.pairStop()); await refreshDevices() }
export async function forgetDevice(id: string) { await call(() => desktop!.devices.forget(id)); await refreshDevices() }
/** Try a paused device again (all of them without `id`): sync stops trying by itself after 3 misses or with no network. */
export async function retryDevices(id?: string) { await call(() => desktop!.devices.retry(id)); await refreshDevices() }
/** Why a device is paused, in plain words (empty when it isn't). */
export function pausedText(d: { id?: string; paused?: Paused | null }, phone = false): string {
  const gap = d.id ? devices.behind[d.id] : undefined
  if (gap) return gap === 'here' ? 'Paused: update GM Notes here (it runs a newer one)' : 'Paused: update GM Notes there (it runs an older one)'
  if (d.paused === 'no-network') return phone ? 'Paused: this phone is on no Wi-Fi (mobile data only)' : 'Paused: this computer is on no network'
  if (d.paused === 'not-found') return 'Paused: not found 3 times'
  return ''
}
/** Get a device's latest changes now (also happens by itself after each change there). */
export async function syncNow(id: string) {
  // a phone runs no server: it is told to sync instead (it sends its changes, then gets this one's)
  if (await desktop?.devices.nudge(id)) return
  queue.add(id); await pullAll(); if (devices.error) throw new Error(devices.error)
}
/** Computers on this network showing a pairing code. */
export const findPairing = () => call(() => desktop!.devices.find())
/**
 * Join the world another device is pairing, with its code: the copy is made in GM Notes' own folder and opened
 * (this page reloads). `target`: "host:port" or an address typed in.
 */
export async function joinDevice(target: string, code: string) {
  if (state.db && (state.dirty || state.saving)) await save()
  await noteJoinForLock()
  await call(() => desktop!.devices.join(target, code))
  openOther()
}

/** Listen to the network side: device status, and "this device changed something". */
export function startDeviceSync() {
  if (!desktop?.devices) return
  desktop.devices.onStatus(s => { devices.status = s; lightNow() })
  desktop.devices.onChanged(id => { queue.add(id); void pullAll() })
  // a device that only connects out pushes its changes (and then its pictures): taken in one after the other
  let pushing: Promise<unknown> = Promise.resolve()
  desktop.devices.onPush(m => {
    pushing = pushing.then(async () => {
      try {
        const since = devices.status?.devices.find(d => d.id === m.id)?.lastSync ?? ''
        const r = await mergeBatch(m.batch, since, m.id)
        const name = devices.status?.devices.find(d => d.id === m.id)?.name ?? 'another device'
        devices.conflicts.push(...r.conflicts.map(c => ({ ...c, device: name })))
        devices.leftOut.push(...r.leftOut.map(p => ({ ...p, device: name })))
        await desktop!.devices.pushDone(m.reqId, { files: r.files.need.map(p => ({ p, origin: r.origin[`file:${p}`] })) })
      } catch (e) { await desktop!.devices.pushDone(m.reqId, { error: (e as Error).message }) }
    })
  })
  // the right code isn't enough: the user here allows the device (someone nearby may have seen the code)
  // its question closes when the computer stops waiting (no answer in time, pairing stopped); one closed without an
  // answer (another question took its place) isn't a no: the computer then waits until its time is up
  const open = new Map<string, () => void>()
  desktop.devices.onPairAsk?.(async m => {
    const q = askOrNot({ title: `Let “${m.name}” pair with ${m.title ? `“${m.title}”` : 'this world'}?`,
      text: `It typed the right code, from ${m.host}. Once allowed, it gets a full copy of the world, GM secrets included, and keeps syncing with it.\n\nOnly allow your own devices. Not yours? Choose Don't allow, and pairing stops.`,
      // the safe answer has the focus: a stray Enter mustn't let a device in
      yes: 'Allow', no: "Don't allow", danger: true })
    open.set(m.reqId, q.close)
    const yes = await q.answer
    open.delete(m.reqId)
    if (yes !== null) await desktop!.devices.pairAnswer?.(m.reqId, yes)
  })
  desktop.devices.onPairAskDone?.(reqId => { open.get(reqId)?.() })
  desktop.devices.status().then(s => { devices.status = s; lightNow() }).catch(() => {})
}
