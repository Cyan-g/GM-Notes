// A player's side of sharing: taking the DM's publish into this world (their own entries stay theirs), who shared
// what, the player's notes, and checking for a new publish. Split out of sync.ts.
import { computed, reactive } from 'vue'
import type { Database, Entry, Follow, Id } from '../model/types'
import { mapRefs } from '../model/refs'
import { backupNow, db, save, state, syncSave, touch } from '../store'
import { DATA_VERSION, upgradeEntries, upgradeRulesTo32 } from '../migrations'
import { finish, stage, tick } from '../progress'
import { desktop } from '../storage/desktop'
import { clone } from '../transfer'
import { changed } from '../edit'
import { toCarryOut, type Removals } from '../partySync'
import { PUBLISH_FORMAT, Published, content, decode } from './common'

// ---------- a player's side ----------

/**
 * Take this player's characters out of the campaigns the DM took them out of (what's not done yet), remembering it's
 * done: the DM's app leaves what this app sends of them aside until it hears so.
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
  if (said.length) syncStatus.note = `Your DM took ${said.join(', ')}. You can link it again on its Edit page.`
}

/** The DM's world: the entries players sent (playerCharacters.ts), with whose they are and whether still shared. */
export const playerIndex = computed(() => {
  const m = new Map<Id, { player: string; who: string; gone: boolean }>()
  for (const [player, p] of Object.entries(state.db?.meta.fromPlayers ?? {})) {
    const gone = new Set(Object.values(p.characters).filter(c => c.gone).map(c => c.id))
    for (const id of Object.values(p.entries)) m.set(id, { player, who: p.who, gone: gone.has(id) })
  }
  return m
})
/** Whose an entry is that a player sent (their character, or something it uses), if it is one. */
export const fromPlayer = (e: Entry | undefined) => (e ? playerIndex.value.get(e.id) : undefined)
/** Read-only here: shared by the followed world (a player's), or sent by a player (the DM's). */
export function isShared(e: Entry | undefined): boolean {
  return !!e && (!!state.db?.follow?.ids.includes(e.id) || playerIndex.value.has(e.id))
}
/** Who an entry that's read-only here comes from, in words: "your DM's Kirandreth", "Celeste's player". */
export function sharedBy(e: Entry | undefined): { label: string; title: string } | undefined {
  if (!e) return undefined
  const p = playerIndex.value.get(e.id)
  if (p) return { label: `from ${p.who}`, title: `Sent by ${p.who}'s app while they're connected to your live session; read-only here${p.gone ? '. They no longer share it' : ''}` }
  if (state.db?.follow?.ids.includes(e.id)) return { label: `from ${state.db.follow.title}`, title: `Shared by your DM from ${state.db.follow.title}; updated from there` }
  return undefined
}

export interface SyncResult { added: number; changed: number; removed: number; title: string }

/** When the player's world was last backed up before an update (0: not since it was opened). */
let lastBackup = 0
const BACKUP_EVERY = 60 * 60 * 1000

/**
 * Bring this world up to date with the world it follows. Returns what changed, or null when there's nothing new.
 * A backup is made before anything changes.
 */
export async function syncNow(): Promise<SyncResult | null> {
  if (!desktop || !state.db || state.readOnly) return null
  const raw = decode(await desktop.read('shared', 'world.json'))
  if (!raw) throw new Error("The shared world isn't in the shared folder (yet). Is the folder synced to this computer?")
  const pub = JSON.parse(raw) as Published
  const d = db()
  if (pub.format !== PUBLISH_FORMAT) throw new Error("The shared folder's world.json isn't a GM Notes world.")
  if (d.follow && pub.worldId !== d.follow.worldId) throw new Error(`The shared folder holds “${pub.title}”, not the world this one follows.`)
  if (pub.dataVersion > DATA_VERSION) throw new Error(`“${pub.title}” was published by a newer GM Notes (data version ${pub.dataVersion}). Update GM Notes to get it.`)
  if (d.follow?.published === pub.published) return null
  // the party: this player's own characters stay theirs (the others' are NPCs here); and those the DM took out of a
  // campaign come out of it
  const own = new Set((pub.party ?? []).filter(x => x.player === state.worldId).map(x => x.id))
  if (own.size) { pub.entries = pub.entries.filter(e => !own.has(e.id)); pub.relations = pub.relations.filter(r => !own.has(r.a) && !own.has(r.b)) }
  if (state.worldId) carryOutRemovals(pub.removals?.[state.worldId])
  // Published by an older version: its entries are brought up to date, as the DM's world will be.
  if (pub.dataVersion < DATA_VERSION) {
    const u = upgradeEntries(pub.entries, pub.dataVersion, pub.options)
    pub.entries = u.entries
    if (u.lists) pub.options = u.lists
  }

  const old = d.follow ?? { worldId: pub.worldId, title: pub.title, ids: [], relations: [], files: {} } as Follow
  const oldIds = new Set(old.ids)
  const newIds = new Set(pub.entries.map(e => e.id))
  const name = (id: Id) => d.entries[id]?.name ?? pub.names[id] ?? id

  // An entry here with the id of a newly shared one: if it's the same (a spell of the starting world, unchanged) it
  // becomes the shared one and is remembered as the player's (adopted); anything else of the player's own, even with
  // the same name, moves aside under a new id and stays theirs (references follow).
  const adopted = new Set(old.adopted ?? [])
  for (const e of pub.entries) {
    const here = d.entries[e.id]
    if (here && !oldIds.has(e.id) && content(here) === content(e)) adopted.add(e.id)
    else if (here && !oldIds.has(e.id)) {
      const mine = d.entries[e.id]
      let to = `${e.id}-own`
      for (let i = 2; d.entries[to] || newIds.has(to); i++) to = `${e.id}-own-${i}`
      delete d.entries[e.id]
      mine.id = to
      d.entries[to] = mine
      for (const x of Object.values(d.entries)) if (!oldIds.has(x.id)) mapRefs(x, id => (id === e.id ? to : id), name)
      for (const r of d.relations) { if (r.a === e.id) r.a = to; if (r.b === e.id) r.b = to }
    }
  }

  // No longer shared: removed; the player's own entries keep the name where they pointed at it. One the player had
  // before it was shared (adopted) stays, as theirs again.
  for (const id of [...oldIds]) if (!newIds.has(id) && adopted.has(id)) { oldIds.delete(id); adopted.delete(id) }
  const gone = new Set([...oldIds].filter(id => !newIds.has(id) && d.entries[id]))
  // A backup first: the first update after opening the world, then at most every hour, and whenever entries go
  // (live sessions can send many small updates in an evening).
  if (gone.size || Date.now() - lastBackup > BACKUP_EVERY) { await backupNow(); lastBackup = Date.now() }
  if (gone.size) {
    for (const x of Object.values(d.entries)) if (!oldIds.has(x.id)) mapRefs(x, id => (gone.has(id) ? null : id), name)
    for (const id of gone) delete d.entries[id]
    // the DM unsharing many at once is no accident to stop at (store.ts checkBeforeSave); the backup is made above
    syncSave.removals += gone.size
  }

  // The shared entries, as published.
  let added = 0, changed = 0
  for (const e of pub.entries) {
    const before = d.entries[e.id]
    if (!before) added++
    else if (content(before) !== content(e)) changed++
    d.entries[e.id] = clone(e)
  }

  // Connections: the shared ones are replaced; the player's own stay unless they lead to something removed.
  const oldRel = new Set(old.relations)
  const pubRel = new Set(pub.relations.map(r => r.id))
  d.relations = [
    ...d.relations.filter(r => !oldRel.has(r.id) && !pubRel.has(r.id) && !gone.has(r.a) && !gone.has(r.b)),
    ...pub.relations.map(clone),
  ]

  // Pictures and files that are new or changed (with a bar when there are several).
  const toFetch: [string, string][] = []
  const present = new Set([...(await state.storage!.list('images')).map(n => `images/${n}`), ...(await state.storage!.list('files')).map(n => `files/${n}`)])
  for (const [p, file] of Object.entries(pub.files)) {
    // only a picture or a file, by a plain name: a publish can't write the database, the backups or anything else
    if (!/^(images|files)\/[^/\\]+$/.test(p) || !/^[\w.-]+$/.test(file) || file.includes('..')) continue
    if (old.files[p] !== file || !present.has(p)) toFetch.push([p, file])
  }
  if (toFetch.length > 3) await stage(`Updating from ${pub.title}`, 'Pictures and files', toFetch.length)
  try {
    let n = 0
    for (const [p, file] of toFetch) {
      const b = await desktop.read('shared', `files/${file}`)
      if (b) await state.storage!.writeBlob(p, new Blob([b as BlobPart]))
      if (toFetch.length > 3) await tick(++n)
    }
  } finally { if (toFetch.length > 3) finish() }

  // Lists: the DM's, plus options the player added themselves. Calendar, categories, today, the ruleset and the travel
  // paces: the DM's (a publish from before those were shared leaves the world's own).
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
  return { added, changed, removed: gone.size, title: pub.title }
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
    if (r && (r.added || r.changed || r.removed || manual)) syncStatus.note = `Updated from ${r.title}: ${r.added} new, ${r.changed} changed, ${r.removed} removed.`
    else if (manual) syncStatus.note = 'Already up to date.'
  } catch (e) {
    syncStatus.error = (e as Error).message
  } finally { syncStatus.busy = false }
}
