// Live sessions on the local network: hosting as the GM, joining as a player, and who this player is to the GM.
// Split out of sync.ts.
import { errorText } from '../app/errors'
import { reactive } from 'vue'
import type { Database, LiveDevice } from '../model/types'
import { db, state, touch } from '../data/store'
import { desktop, type HostStatus, type LiveKey, type PlayerStatus } from '../storage/desktop'
import { sendChanges } from './publish'
import { checkShared } from './follow'

// ---------- live sessions ----------

/**
 * The GM's hosting and a player's connection, as the main process reports them; how a player's world gets its
 * updates (`via`: from the live session and/or a shared folder); and why hosting on opening didn't start.
 */
export const live = reactive({
  host: { hosting: false } as HostStatus, player: { state: 'off' } as PlayerStatus,
  via: { live: false, folder: false, here: false }, hostError: '',
})
if (desktop?.live) {
  desktop.live.onHost(s => { live.host = s })
  desktop.live.onPlayer(s => { live.player = s })
  // a reloaded page: the main process may be hosting or connected already, and only tells of changes
  void desktop.live.hostStatus().then(s => { live.host = s }).catch(() => {})
  void desktop.live.playerStatus().then(s => { live.player = s }).catch(() => {})
  // The GM sent a new version: fetch it (nothing happens when it's the one this world already has).
  desktop.live.onPublished(p => { if (state.db?.follow?.published !== p) checkShared() })
  // a player's app joined, or one was cut off: the world keeps their keys (every computer of the GM's hosts with them)
  desktop.live.onDevices(list => {
    if (!state.db || state.db.follow) return
    state.db.meta.liveDevices = list.length ? list.map(d => ({ id: d.id, key: d.key, who: d.who, added: d.added })) : undefined
    touch()
  })
}
/** The name the GM sees for this player: their current character, or the world's title. */
export const whoAmI = () => {
  const id = state.db?.meta.currentCharacter
  return (id && state.db?.entries[id]?.name) || ''
}

let timer: number | undefined
/**
 * In a world that follows a shared one: keep in touch with the GM's live session (if it has one), and check the
 * shared folder now and every 5 minutes (if it has one).
 */
export async function startFollowing() {
  if (!desktop) return
  const f = await desktop.shared.get()
  // nothing to check from here: a GM's world reaches this device neither live nor through a folder (a player's world on
  // their own paired phone gets what was shared from their computer, by device sync)
  if (!f || !(f.live || f.folder || f.here)) return
  // a player copy on this computer reads the GM's publish from a folder too (playerCopy.ts)
  live.via = { live: !!f?.live, folder: !!(f?.folder || f?.here), here: !!f?.here }
  if (f?.live) live.player = await desktop.live.follow(whoAmI())
  if (f?.live && !live.via.folder) return
  await checkShared()
  clearInterval(timer)
  timer = window.setInterval(() => checkShared(), 5 * 60 * 1000)
}

/** Follow the world's live session from now on (a world that already follows the same GM world, e.g. via Drive). */
export async function connectLive(s: { host: string; port: number; worldId: string }, device: LiveKey) {
  await desktop!.shared.follow(null, s.worldId, { host: s.host, port: s.port, device: { id: device.id, key: device.key } })
  live.via.live = true
  live.player = await desktop!.live.follow(whoAmI())
}

/** On opening a world: follow the GM's world (a player's), or host the live session if the GM asked for that. */
export async function startSharing() {
  await startFollowing()
  await startHosting()
}
/** Host the live session if the GM asked for it on opening: not while the world may be a copy of another folder's (the
 * question at the top; answered, App.vue calls this again), or an old copy would replace what players have. */
export async function startHosting() {
  if (!desktop?.live || state.db?.follow || state.readOnly || !state.db?.meta.sharing?.hostOnOpen || state.copyOf || live.host.hosting) return
  try {
    live.host = await hostLive()
    live.hostError = ''
    if (state.db.meta.sharing.autoSend) await sendChanges()
  } catch (e) { live.hostError = hostErrorText(e) }
}
/** Start the live session with the world's code (one this computer used before, or a new one, the first time: then
 * the world keeps it, and the GM's other computers host with it too). */
export async function hostLive(): Promise<HostStatus> {
  // plain copies: the main process can't take Vue's reactive ones
  const devices: LiveDevice[] = (db().meta.liveDevices ?? []).map(d => ({ id: d.id, key: d.key, who: d.who, added: d.added }))
  const h = await desktop!.live.start(db().meta.title, db().meta.liveCode, devices)
  if (h.hosting) keepCode(h.code)
  return h
}
/** A new code for the live session ("New code"): for joining from now on (apps that joined stay); the world keeps it. */
export async function renewLiveCode() { keepCode(await desktop!.live.newCode()) }
function keepCode(code: string | undefined) {
  if (!code || db().meta.liveCode === code) return
  db().meta.liveCode = code
  touch()
}
/** Forget a player's app ("Cut off"): it's dropped now and needs the code to come back. */
export async function cutOffDevice(id: string) {
  await desktop!.live.cutOff(id)
  live.host = await desktop!.live.hostStatus()
}
/** A hosting error without Electron's wrapping. */
export const hostErrorText = (e: unknown) => errorText(e)

/** Change the GM's sharing choices; turning auto-send on while hosting sends what's new right away. */
export function setSharing(patch: NonNullable<Database['meta']['sharing']>) {
  const m = db().meta
  const next = { ...m.sharing, ...patch }
  for (const k of Object.keys(next) as (keyof typeof next)[]) if (!next[k]) delete next[k]
  m.sharing = Object.keys(next).length ? next : undefined
  touch()
  if (patch.autoSend && live.host.hosting) sendChanges()
}
