// A player's side of sharing: taking the GM's publish into this world (their own entries stay theirs), who shared
// what, the player's notes, and checking for a new publish. Split out of sync.ts.
import { computed, reactive } from 'vue'
import type { Database, Entry, Follow, Id } from '../model/types'
import { mapRefs } from '../model/refs'
import { backupNow, db, save, state, syncSave, touch } from '../data/store'
import { DATA_VERSION, upgradeEntries, upgradeRulesTo32 } from '../data/migrations'
import { srdLookupFor } from '../combat/srd'
import { finish, stage, tick } from '../app/progress'
import { startWork, type Work } from '../app/backgroundWork'
import { desktop } from '../storage/desktop'
import { clone, dataPaths, repointPath } from '../data/transfer'
import { admitEntries, leftOutText } from '../data/admit'
import { changed, freeName } from '../data/edit'
import { toCarryOut, type Removals } from './partySync'
import { PUBLISH_FORMAT, Published, decode } from './common'
import { content, makeRoomForShared, releaseAdopted } from './takeIn'

// ---------- a player's side ----------

/**
 * Take this player's characters out of the campaigns the GM took them out of (what's not done yet), remembering it's
 * done: the GM's app leaves what this app sends of them aside until it hears so.
 */
export function carryOutRemovals(removals: Record<Id, Removals> | undefined) {
  const d = db(), said: string[] = []
  for (const [id, r] of Object.entries(removals ?? {})) {
    const pc = d.entries[id]
    if (!pc || pc.type !== 'pc' || d.follow?.ids.includes(id) || !r || typeof r !== 'object') continue
    const todo = toCarryOut(r, d.meta.campaignRemovals?.[id])
    if (!todo.length) continue
    const camps = (pc.fields.campaigns as Id[] | undefined) ?? []
    const out = todo.map(([c]) => c).filter(c => camps.includes(c))
    if (out.length) {
      pc.fields.campaigns = camps.filter(c => !out.includes(c))
      changed(pc)
      said.push(`${pc.name} out of ${out.map(c => d.entries[c]?.name ?? 'a campaign').join(' and ')}`)
    }
    d.meta.campaignRemovals = { ...d.meta.campaignRemovals, [id]: { ...d.meta.campaignRemovals?.[id], ...Object.fromEntries(todo) } }
    touch()
  }
  if (said.length) syncStatus.note = `Your GM took ${said.join(', ')}. You can link it again on its Edit page.`
}

/**
 * The GM's world: the characters players sent (playerCharacters.ts), with whose they are and whether still shared.
 * Only a character is a player's: what came with it (its items, a spell) is the GM's once it's here, to edit as any
 * other (the player's later edits to it don't replace the GM's; `entries` still maps their ids to the GM's).
 */
export const playerIndex = computed(() => {
  const m = new Map<Id, { player: string; who: string; gone: boolean }>()
  for (const [player, p] of Object.entries(state.db?.meta.fromPlayers ?? {})) {
    const gone = new Set(Object.values(p.characters).filter(c => c.gone).map(c => c.id))
    for (const id of Object.values(p.entries)) if (state.db?.entries[id]?.type === 'pc') m.set(id, { player, who: p.who, gone: gone.has(id) })
  }
  return m
})
/** Whose an entry is that a player sent (their character, or something it uses), if it is one. */
export const fromPlayer = (e: Entry | undefined) => (e ? playerIndex.value.get(e.id) : undefined)
/** Read-only here: shared by the followed world (a player's), or sent by a player (the GM's). */
export function isShared(e: Entry | undefined): boolean {
  return !!e && (!!state.db?.follow?.ids.includes(e.id) || playerIndex.value.has(e.id))
}
/** Who an entry that's read-only here comes from, in words: "your GM's Kirandreth", "Celeste's player". */
export function sharedBy(e: Entry | undefined): { label: string; title: string } | undefined {
  if (!e) return undefined
  const p = playerIndex.value.get(e.id)
  if (p) return { label: `from ${p.who}`, title: `Sent by ${p.who}'s app while they're connected to your live session; read-only here${p.gone ? '. They no longer share it' : ''}` }
  if (state.db?.follow?.ids.includes(e.id)) return { label: `from ${state.db.follow.title}`, title: `Shared by your GM from ${state.db.follow.title}; updated from there` }
  return undefined
}

/** `leftOut`: what the data check left out of the publish, in words (empty when nothing). */
export interface SyncResult { added: number; changed: number; removed: number; title: string; leftOut: string }

/** Move the player's own picture or file at `p` to a free name, and point their entries (not `shared`) at it. */
async function moveOwnFile(p: string, shared: Set<Id>) {
  const s = state.storage!, blob = await s.readBlob(p)
  if (!blob) return
  const [dir, file] = [p.slice(0, p.indexOf('/')), p.slice(p.indexOf('/') + 1)], dot = file.lastIndexOf('.')
  const to = `${dir}/${freeName(dot > 0 ? file.slice(0, dot) : file, dot > 0 ? file.slice(dot + 1) : '', new Set(await s.list(dir)))}`
  await s.writeBlob(to, blob)
  for (const e of Object.values(db().entries)) if (!shared.has(e.id) && dataPaths(e).includes(p)) repointPath(e, p, to)
}

/** When the player's world was last backed up before an update (0: not since it was opened). */
let lastBackup = 0
const BACKUP_EVERY = 60 * 60 * 1000

/**
 * Bring this world up to date with the world it follows. Returns what changed, or null when there's nothing new.
 * A backup is made before anything changes.
 */
export async function syncNow(): Promise<SyncResult | null> {
  // a new publish being taken in finishes even if the app leaves the screen (app/backgroundWork.ts)
  let work: Work | undefined
  try { return await takeShared(title => (work = startWork(`Updating from ${title}`))) } finally { work?.end() }
}
async function takeShared(begin: (title: string) => Work): Promise<SyncResult | null> {
  if (!desktop || !state.db || state.readOnly) return null
  const raw = decode(await desktop.read('shared', 'world.json'))
  if (!raw) throw new Error("The shared world isn't in the shared folder (yet). Is the folder synced to this computer?")
  const pub = JSON.parse(raw) as Published
  const d = db()
  if (pub.format !== PUBLISH_FORMAT) throw new Error("The shared folder's world.json isn't a GM Notes world.")
  if (d.follow && pub.worldId !== d.follow.worldId) throw new Error(`The shared folder holds “${pub.title}”, not the world this one follows.`)
  if (pub.dataVersion > DATA_VERSION) throw new Error(`“${pub.title}” was published by a newer GM Notes (data version ${pub.dataVersion}). Update GM Notes to get it.`)
  if (d.follow?.published === pub.published) return null
  const work = begin(pub.title)

  // the party: this player's own characters stay theirs (the others' are NPCs here); and those the GM took out of a
  // campaign come out of it
  const own = new Set((pub.party ?? []).filter(x => x.player === state.worldId).map(x => x.id))
  if (own.size) { pub.entries = pub.entries.filter(e => !own.has(e.id)); pub.relations = pub.relations.filter(r => !own.has(r.a) && !own.has(r.b)) }
  // Published by an older version: its entries are brought up to date, as the GM's world will be.
  if (pub.dataVersion < DATA_VERSION) {
    const u = upgradeEntries(pub.entries, pub.dataVersion, pub.options, [], await srdLookupFor(pub.dataVersion))
    pub.entries = u.entries
    if (u.lists) pub.options = u.lists
  }
  // Each entry as the data check lets it in (data/admit.ts, as an imported file's): one too damaged to read is left out
  // (as it was shared before, if it was), a field this app can't use is dropped; both are said after.
  const took = admitEntries(pub.entries)
  pub.entries = took.entries

  // Pictures and files that are new or changed come first, each stored as it arrives, before any entry here changes: a
  // live session that ends halfway (or a folder that stops syncing) leaves the entries as they were, and the next check
  // fetches what's still missing (with a bar when there are several). A picture of the player's own by the name of one
  // the GM shares now moves to a name of its own first, and the player's entries go along (the GM's would replace it);
  // one that is the same as the GM's (stored by an update that was cut short) stays.
  const hadFiles = d.follow?.files ?? {}
  const toFetch: [string, string][] = []
  const present = new Set([...(await state.storage!.list('images')).map(n => `images/${n}`), ...(await state.storage!.list('files')).map(n => `files/${n}`)])
  for (const [p, file] of Object.entries(pub.files)) {
    // only a picture or a file, by a plain name: a publish can't write the database, the backups or anything else
    if (!/^(images|files)\/[^/\\]+$/.test(p) || !/^[\w.-]+$/.test(file) || file.includes('..')) continue
    if (hadFiles[p] !== file || !present.has(p)) toFetch.push([p, file])
  }
  const sharedIds = new Set(pub.entries.map(e => e.id))
  if (toFetch.length > 3) await stage(`Updating from ${pub.title}`, 'Pictures and files', toFetch.length)
  try {
    let n = 0
    for (const [p, file] of toFetch) {
      const b = await desktop.read('shared', `files/${file}`)
      if (b && present.has(p) && !(p in hadFiles)) {
        const mine = await state.storage!.readBlob(p)
        if (mine && sameBytes(new Uint8Array(await mine.arrayBuffer()), b)) { work.progress(++n, toFetch.length); if (toFetch.length > 3) await tick(n); continue }
        await moveOwnFile(p, sharedIds)
      }
      if (b) await state.storage!.writeBlob(p, new Blob([b as BlobPart]))
      work.progress(++n, toFetch.length)
      if (toFetch.length > 3) await tick(n)
    }
  } finally { if (toFetch.length > 3) finish() }
  if (state.worldId) carryOutRemovals(pub.removals?.[state.worldId])

  const old = d.follow ?? { worldId: pub.worldId, title: pub.title, ids: [], relations: [], files: {} } as Follow
  const oldIds = new Set(old.ids)
  const newIds = new Set([...pub.entries.map(e => e.id), ...took.rejected.filter(id => oldIds.has(id) && d.entries[id])])
  const name = (id: Id) => d.entries[id]?.name ?? pub.names[id] ?? id

  // The player's own entry with the id of a newly shared one: adopted when it's the same, else moved aside (takeIn.ts).
  const adopted = new Set(old.adopted ?? [])
  makeRoomForShared(d, pub.entries, oldIds, adopted, name)

  // No longer shared: removed; the player's own entries keep the name where they pointed at it. One the player had
  // before it was shared (adopted) stays, as theirs again.
  releaseAdopted(oldIds, newIds, adopted)
  const gone = new Set([...oldIds].filter(id => !newIds.has(id) && d.entries[id]))
  // A backup first: the first update after opening the world, then at most every hour, and whenever entries go
  // (live sessions can send many small updates in an evening).
  if (gone.size || Date.now() - lastBackup > BACKUP_EVERY) { await backupNow(); lastBackup = Date.now() }
  if (gone.size) {
    for (const x of Object.values(d.entries)) if (!oldIds.has(x.id)) mapRefs(x, id => (gone.has(id) ? null : id), name)
    for (const id of gone) delete d.entries[id]
    // the GM unsharing many at once is no accident to stop at (store.ts checkBeforeSave); the backup is made above
    syncSave.removals += gone.size
  }

  // The shared entries, as published.
  let added = 0, changed = 0
  for (const e of pub.entries) {
    const before = d.entries[e.id]
    if (!before) added++
    else if (content(before) !== content(e)) changed++
    d.entries[e.id] = e
  }

  // Connections: the shared ones are replaced; the player's own stay unless they lead to something removed.
  const oldRel = new Set(old.relations)
  const pubRel = new Set(pub.relations.map(r => r.id))
  d.relations = [
    ...d.relations.filter(r => !oldRel.has(r.id) && !pubRel.has(r.id) && !gone.has(r.a) && !gone.has(r.b)),
    ...pub.relations.map(clone),
  ]


  // Lists: the GM's, plus options the player added themselves. Calendar, categories, today, the ruleset and the travel
  // paces: the GM's (a publish from before those were shared leaves the world's own).
  const lists = { ...(d.meta.lists ?? {}) }
  for (const [key, opts] of Object.entries(pub.options)) {
    const own = (lists[key] ?? []).filter(o => !opts.some(x => x.id === o.id))
    lists[key] = [...clone(opts), ...own]
  }
  d.meta.lists = lists
  const { rules, currency, travelModes, ...world } = clone(pub.world)
  Object.assign(d.meta, world)
  if (rules !== undefined) d.meta.rules = rules ?? undefined
  // the world's coins (a publish from before data v32 has them on its presets: taken from there)
  if (currency !== undefined) d.meta.currency = currency ?? undefined
  else if (rules) { delete d.meta.currency; upgradeRulesTo32({ meta: d.meta, entries: {} } as unknown as Database) }
  if (travelModes !== undefined) d.meta.travelModes = travelModes ?? undefined

  d.follow = { worldId: pub.worldId, title: pub.title, published: pub.published, ids: [...newIds], relations: [...pubRel], files: { ...pub.files }, ...(adopted.size ? { adopted: [...adopted].filter(id => newIds.has(id)) } : {}) }
  touch()
  await save()
  return { added, changed, removed: gone.size, title: pub.title, leftOut: leftOutText(took.problems) }
}

/** Whether two files are the same, byte for byte. */
function sameBytes(a: Uint8Array, b: Uint8Array) {
  if (a.length !== b.length) return false
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false
  return true
}

/** The player's own note on a shared entry. */
export function setPlayerNote(id: Id, text: string) {
  const d = db()
  const notes = { ...(d.playerNotes ?? {}) }
  if (text.trim()) notes[id] = text; else delete notes[id]
  d.playerNotes = notes
  touch()
}

// ---------- checking for updates ----------

/** What the last check said, for the banner and ⚙. */
export const syncStatus = reactive({ note: '', error: '', busy: false, checked: '' })

/** Look for a new publish and apply it. `manual`: say so too when there's nothing new. */
export async function checkShared(manual = false) {
  if (syncStatus.busy) return
  syncStatus.busy = true
  try {
    const r = await syncNow()
    syncStatus.error = ''
    syncStatus.checked = new Date().toISOString()
    if (r && (r.added || r.changed || r.removed || r.leftOut || manual)) syncStatus.note = `Updated from ${r.title}: ${r.added} new, ${r.changed} changed, ${r.removed} removed.${r.leftOut ? ` Left out as damaged: ${r.leftOut}.` : ''}`
    else if (manual) syncStatus.note = 'Already up to date.'
  } catch (e) {
    syncStatus.error = (e as Error).message
  } finally { syncStatus.busy = false }
}
