// The loaded world plus lookups the pages need, and saving it (only what changed) with backups.
import { errorDetail, errorText } from '../app/errors'
import { reactive, computed, shallowRef } from 'vue'
import type { Database, Entry, EntryType, Id, Relation, RelationKind, WorldDate } from '../model/types'
import type { Storage } from '../storage/storage'
import type { Backend, Changes } from '../storage/backend'
import { SCHEMA, RELATION_KINDS, type FieldDef } from '../model/schema'
import { refsOf } from '../model/refs'
import { LIST_BY_KEY, LISTS, labelIn, listKeyOf, optionsIn, subtypesIn, type ListOption } from '../model/lists'
import { checkDatabase, type Problem } from './validate'
import { defaultCalendar, formatYear } from '../world/calendar'
import { DATA_VERSION, OLDEST_VERSION, upgrade } from './migrations'
import { srdLookupFor } from '../combat/srd'
import { BACKUP_DIR, backupsOverCap, backupsToDelete, stampOf } from './backupNames'
import { lightState } from '../devicesync/lightCopy'
import SYNC_KEYS from '../../electron/syncKeys.json'

/** The play state (the fight, the world's own spellbook and workbench): saved like the rest, but not a "world edit". */
/** The play state kept as plain settings (one list with the main process: electron/syncKeys.json). */
const PLAY_KEYS = SYNC_KEYS.playKeys as ('tracker' | 'spellbook' | 'crafting' | 'follow' | 'playerNotes')[]
const BACKUP_EVERY_MS = 10 * 60 * 1000
/** What the database must allow: every entry type and relation kind the app knows. */
const TYPES_LIST = SCHEMA.map(t => t.type) as string[]
const KINDS_LIST = Object.keys(RELATION_KINDS)

export const state = reactive({
  /** What the data check found when the data was opened (see validate.ts and the Data page). */
  problems: [] as Problem[],
  /** Pictures and attached files in the data folder. */
  storage: null as Storage | null,
  /** The world's database. */
  backend: null as Backend | null,
  db: null as Database | null,
  dirty: false,
  saving: false,
  error: '' as string,
  /** The error as it came, behind the banner's Details (errors.ts). */
  errorDetail: '' as string,
  lastBackup: 0,
  /** Bumped on every change; lets a save notice edits made while it was writing. */
  changes: 0,
  savedAt: 0,
  /** Why nothing is saved, if it isn't (newer or too old data, the data changed elsewhere). */
  readOnly: '' as string,
  /** Another copy of the app saved since this one loaded. */
  conflict: false,
  /** The last save stopped because many entries would disappear at once (it can be saved anyway, after a backup). */
  massRemoval: false,
  /** The data was just converted from the JSON files of an earlier version. */
  converted: null as { entries: number; relations: number } | null,
  /** The open world's permanent ID (desktop app), and the world it may be a copy of. */
  worldId: null as string | null,
  copyOf: null as { title: string; dir: string } | null,
})

/** The world as last loaded or saved, piece by piece (as JSON), to find what changed. */
const saved = { entries: new Map<Id, string>(), relations: new Map<string, string>(), meta: '', play: {} as Record<string, string>, version: 0 }
let rev = 0
/** Entries whose current version must go into the history on the next save (see HistoryDialog). */
export const keepVersion = new Set<Id>()
/**
 * For the next save, about changes taken from another device (devicesync/devices.ts): which device made each and
 * when (for the change log), and how many entry deletions came from there (not counted as a mass deletion here).
 */
export const syncSave: { origin: Record<string, { at: string; device: string }>; removals: number } = { origin: {}, removals: 0 }

export const db = () => state.db!

function remember(d: Database) {
  saved.entries = new Map(Object.values(d.entries).map(e => [e.id, JSON.stringify(e)]))
  saved.relations = new Map(d.relations.map(r => [r.id, JSON.stringify(r)]))
  saved.meta = JSON.stringify(d.meta)
  saved.play = Object.fromEntries(PLAY_KEYS.map(k => [k, JSON.stringify(d[k] ?? null)]))
  saved.version = d.version
}

/** Open the world. Returns false if the folder has no world yet (the app then offers to start one). */
export async function open(backend: Backend, storage: Storage): Promise<boolean> {
  state.backend = backend
  state.storage = storage
  const l = await backend.load(TYPES_LIST, KINDS_LIST)
  if (l.empty || !l.data) return false
  const d = l.data
  rev = l.rev ?? 0
  state.converted = l.converted ?? null
  state.worldId = l.worldId ?? null
  state.copyOf = l.copyOf ?? null
  state.db = d
  state.dirty = false
  remember(d)
  if ((d.version ?? 1) < OLDEST_VERSION) {
    state.readOnly = `This data is from an early test version of the app (data version ${d.version ?? 1}); this one opens data version ${OLDEST_VERSION} and newer. Nothing is saved here.`
    return true
  }
  if ((d.version ?? 1) > DATA_VERSION) {
    state.readOnly = `This data was saved by a newer version of the app (data version ${d.version}, this one knows up to ${DATA_VERSION}). Update the app; until then nothing is saved here.`
    return true
  }
  // a data upgrade: an upgrade that fails leaves nothing open (and nothing saved); one that works gets a backup of the
  // data as it was, before its first save, that thinning never removes
  const from = d.version ?? 1
  let upgraded = false
  try { upgraded = upgrade(d, await srdLookupFor(d.version)) } catch (e) {
    state.db = null
    state.readOnly = `This world couldn't be brought up to date for this version of the app (${(e as Error).message}). Nothing was changed or saved.`
    throw e
  }
  if (upgraded) { upgradedFrom = from; touch() }
  // a current character that no longer exists (deleted, or made again under another id) is forgotten
  if (d.meta.currentCharacter && d.entries[d.meta.currentCharacter]?.type !== 'pc') { delete d.meta.currentCharacter; touch() }
  state.problems = checkDatabase(d)
  return true
}

/**
 * What changed since the last save, as a copy taken now (from the JSON it's compared by): what's sent is exactly what's
 * recorded as saved afterwards, so an edit made while the save is under way is still unsaved after it. Stamps "last
 * edit" when the world itself changed.
 */
function changesOf(d: Database) {
  const upsert: Entry[] = [], relUpsert: Relation[] = []
  const json = { entries: new Map<Id, string>(), relations: new Map<string, string>(), play: {} as Record<string, string>, meta: '' }
  for (const e of Object.values(d.entries)) { const j = JSON.stringify(e); if (saved.entries.get(e.id) !== j) { upsert.push(JSON.parse(j)); json.entries.set(e.id, j) } }
  const remove = [...saved.entries.keys()].filter(id => !d.entries[id])
  const ids = new Set(d.relations.map(r => r.id))
  for (const r of d.relations) { const j = JSON.stringify(r); if (saved.relations.get(r.id) !== j) { relUpsert.push(JSON.parse(j)); json.relations.set(r.id, j) } }
  const relRemove = [...saved.relations.keys()].filter(id => !ids.has(id))
  const play: Changes['play'] = {}
  for (const k of PLAY_KEYS) { const j = JSON.stringify(d[k] ?? null); if (saved.play[k] !== j) { play[k] = JSON.parse(j); json.play[k] = j } }
  const world = !!(upsert.length || remove.length || relUpsert.length || relRemove.length)
  // "Last edit" on the Data page: stamped only when the world itself changes, not on every click in a fight.
  if (world) d.meta.edited = new Date().toISOString()
  json.meta = JSON.stringify(d.meta)
  const meta = saved.meta !== json.meta || world ? JSON.parse(json.meta) as Database['meta'] : undefined
  const c: Changes = { rev, upsert, remove, relUpsert, relRemove, play, meta, version: d.version !== saved.version ? d.version : undefined, world: state.worldId ?? undefined }
  return { c, json }
}
/** After a save landed: exactly what it sent counts as saved. */
function recordSaved(c: Changes, json: ReturnType<typeof changesOf>['json']) {
  for (const [id, j] of json.entries) saved.entries.set(id, j)
  for (const id of c.remove) saved.entries.delete(id)
  for (const [id, j] of json.relations) saved.relations.set(id, j)
  for (const id of c.relRemove) saved.relations.delete(id)
  for (const [k, j] of Object.entries(json.play)) saved.play[k] = j
  if (c.meta) saved.meta = json.meta
  if (c.version != null) saved.version = c.version
}

/**
 * What must hold before saving. A bug that wiped or mangled the world in memory must never reach the disk.
 * The database refuses broken entries and links by itself; this catches mass deletions it can't tell from intent.
 */
function checkBeforeSave(c: Changes): string {
  if (c.remove.length - syncSave.removals > 10) return `${c.remove.length} entries would disappear in one go`
  return ''
}

/**
 * Save what changed, as one transaction: it lands completely or not at all. At most every 10 minutes a copy of
 * the database goes to data/backups first. Another copy of the app having saved in between stops the save.
 * Saves run one after another (a call while one runs waits its turn), and the promise says whether what changed up to
 * the call is on disk, so callers (device sync, switching worlds) never carry on after a failed save.
 * `force`: after a conflict, overwrite what another copy saved. `removals`: save even though many entries go at once.
 */
let queue: Promise<boolean> = Promise.resolve(true)
/** The data version a world was upgraded from when it opened, until its first save backs it up as it was. */
let upgradedFrom: number | null = null
export function save(force = false, removals = false): Promise<boolean> {
  queue = queue.then(() => saveNow(force, removals), () => saveNow(force, removals))
  return queue
}
async function saveNow(force: boolean, removals: boolean): Promise<boolean> {
  const b = state.backend, d = state.db
  if (!b || !d || state.readOnly) return false
  state.saving = true
  const at = state.changes
  try {
    const { c, json } = changesOf(d)
    const nothing = !c.upsert.length && !c.remove.length && !c.relUpsert.length && !c.relRemove.length && !c.meta && c.version == null && !Object.keys(c.play ?? {}).length
    if (!nothing) {
      const problem = checkBeforeSave(c)
      state.massRemoval = !!problem && !force && !removals
      if (state.massRemoval) throw new Error(`Not saved, because ${problem}. Reload to get the last saved data back, or save anyway (a backup is made first).`)
      // the data as it was before an upgrade: a backup of its own, outside the thinning (its name isn't an automatic one's)
      if (upgradedFrom != null) { await b.copyTo('data', `${BACKUP_DIR}/dndesk-${stampOf(new Date())}-before-upgrade-from-v${upgradedFrom}.sqlite`); upgradedFrom = null }
      const backupDue = !b.noBackups && (force || removals || Date.now() - state.lastBackup > BACKUP_EVERY_MS)
      if (backupDue) await b.copyTo('data', `${BACKUP_DIR}/dndesk-${stampOf(new Date())}.sqlite`)
      if (force) c.rev = -1
      c.keep = c.upsert.filter(e => keepVersion.has(e.id)).map(e => e.id)
      if (Object.keys(syncSave.origin).length) c.origin = syncSave.origin
      rev = await b.save(c)
      keepVersion.clear()
      syncSave.origin = {}
      syncSave.removals = 0
      recordSaved(c, json)
      if (backupDue && !b.readOnly) {
        await thinBackups()
        state.lastBackup = Date.now()
      }
    }
    state.dirty = state.changes !== at
    state.savedAt = Date.now()
    state.error = ''
    return true
  } catch (e) {
    const m = (e as Error).message
    if (m.startsWith('Conflict')) {
      state.conflict = true
      state.readOnly = "The data was saved by another copy of the app since this one loaded it. To keep those changes, reload. To keep this window's version instead, overwrite (the other version is kept in the backups)."
    } else { state.error = errorText(e); state.errorDetail = errorDetail(e) }
    return false
  } finally {
    state.saving = false
    if (state.dirty && !state.error && !state.readOnly) scheduleSave()
  }
}

/** The automatic backups thinned out as they age, then the oldest deleted while they take up more than the cap
 * (backupNames.ts; where the storage can't tell file sizes, the thinning only). */
async function thinBackups() {
  const s = state.storage!
  for (const n of backupsToDelete(await s.list(BACKUP_DIR), Date.now(), lightState.on())) await s.remove(`${BACKUP_DIR}/${n}`)
  const left = await s.list(BACKUP_DIR)
  const sizes = await s.stats?.(left.map(n => `${BACKUP_DIR}/${n}`))
  if (!sizes) return
  for (const n of backupsOverCap(left.map((name, i) => ({ name, size: sizes[i]?.size ?? 0 })))) await s.remove(`${BACKUP_DIR}/${n}`)
}

/** A backup of the database right now (as the automatic ones, so they're thinned out the same way). */
export async function backupNow() {
  const b = state.backend
  if (!b || b.readOnly) return
  await save()
  await b.copyTo('data', `${BACKUP_DIR}/dndesk-${stampOf(new Date())}.sqlite`)
}

/** After a conflict: write this window's version anyway (the database is backed up first). */
export async function overwrite() {
  if (!state.conflict) return
  state.conflict = false
  state.readOnly = ''
  await save(true)
}

let timer: number | undefined
/** Save a moment after the last change, so typing doesn't write on every key. */
export function scheduleSave(delay = 1200) {
  clearTimeout(timer)
  timer = window.setTimeout(save, delay)
}

/** Names in order, the user's way (much faster than localeCompare for a few thousand names). */
const byName = new Intl.Collator()
// ---------- lookups ----------

const version = shallowRef(0)
/** Call after changing entries or relations so the indexes rebuild. */
export const touch = () => {
  version.value++
  state.dirty = true
  state.changes++
  scheduleSave()
}

// ---------- the dropdown lists (model/lists.ts) ----------

/** A list's options in this world. */
export const listOptions = (key: string | undefined): ListOption[] => (key ? optionsIn(state.db?.meta, key) : [])
/** The options a field picks from (none for a field without a list). */
export const fieldOptions = (f: FieldDef | undefined) => listOptions(listKeyOf(f))
/** The subtypes set for an item kind (Lists → Item · Kind). */
export const itemSubtypes = (kind: unknown) => subtypesIn(state.db?.meta, kind)
/** What a field's stored value reads as: an option's label, or for list fields each one's. */
export function fieldLabel(f: FieldDef | undefined, v: unknown): string {
  const key = listKeyOf(f)
  return Array.isArray(v) ? v.map(x => labelIn(state.db?.meta, key, x)).join(', ') : labelIn(state.db?.meta, key, v)
}
/** An option's label in a list. */
export const optionLabel = (key: string, id: unknown) => labelIn(state.db?.meta, key, id)
/** Replace a list (the Lists page); stored only once changed. */
export function setList(key: string, options: ListOption[]) {
  if (!LIST_BY_KEY.has(key)) return
  const m = db().meta
  m.lists = { ...m.lists, [key]: options }
  touch()
}
export { LISTS }

/** Player mode: the app trimmed for a player's own world (see meta.mode). */
export const playerMode = computed(() => state.db?.meta.mode === 'player')
/** The GM's fight material, which player mode leaves out of search and lists: encounters (creatures are shared with
 * players once they're known). */
export const DM_TYPES: string[] = ['encounter']
/**
 * Player mode shows what players see: what isn't Known to players (GM only) is left out everywhere (lists, search,
 * menus, links), and so are the GM's encounters. Characters are always the players'.
 */
export const hiddenFromPlayers = (e: Entry | undefined) => !!e && playerMode.value && (DM_TYPES.includes(e.type) || (e.visibility === 'secret' && e.type !== 'pc'))
export function setMode(mode: 'dm' | 'player') {
  const m = db().meta
  if (mode === 'dm') delete m.mode; else m.mode = mode
  touch()
  // a world switched to GM mode no longer opens while GM worlds are locked (electron/lock.cjs; unless switched while locked)
  // (imported here, not on top: the store also loads outside the window, in the tests)
  if (mode === 'dm') void import('../storage/desktop').then(m => m.desktop?.worlds.markPlayer(false)).catch(() => {})
}

/** What every new world starts with: src/seed/world.json, made by `npm run seed` from the GM's world. */
interface Seed {
  dataVersion: number
  meta: Pick<Database['meta'], 'calendar' | 'eventCategories' | 'today' | 'lists'>
  entries: Entry[]
  relations: Database['relations']
}

/** What a new world starts with: the D&D 5e seed (SRD spells, feats, races, lists, calendar), or next to nothing. */
export type WorldStart = 'srd' | 'empty'

/**
 * Start a new world in a folder that has none, in GM or player mode. 'srd': the seed's lists, calendar, races,
 * subclasses, spells, feats and tools (a seed from an older data version is brought up to date like any older data).
 * 'empty', or a seed that can't be used: no entries, a plain calendar, and in each dropdown list only the options
 * the app relies on.
 */
export async function createWorld(backend: Backend, storage: Storage, title: string, start: WorldStart = 'srd', mode: 'dm' | 'player' = 'player') {
  const seed = start === 'srd' ? (await import('../seed/world.json')).default as unknown as Seed : undefined
  const name = title.trim() || 'My world'
  let d: Database
  if (seed && seed.dataVersion >= OLDEST_VERSION && seed.dataVersion <= DATA_VERSION) {
    d = {
      version: seed.dataVersion,
      meta: { title: name, ...JSON.parse(JSON.stringify(seed.meta)) },
      entries: Object.fromEntries(seed.entries.map(e => [e.id, JSON.parse(JSON.stringify(e)) as Entry])),
      relations: JSON.parse(JSON.stringify(seed.relations)),
    }
    upgrade(d, await srdLookupFor(seed.dataVersion))
  } else {
    d = {
      version: DATA_VERSION,
      meta: {
        title: name,
        today: { year: 1, month: 1, day: 1 },
        calendar: defaultCalendar(),
        eventCategories: [],
        lists: Object.fromEntries(LISTS.map(l => [l.key, l.fixed.map(id => ({ id, label: id }))])),
      },
      entries: {},
      relations: [],
    }
  }
  if (mode === 'player') d.meta.mode = 'player'; else delete d.meta.mode
  await backend.create(d, TYPES_LIST, KINDS_LIST)
  await open(backend, storage)
}

// every entry there is to see: in player mode, only what players know (hiddenFromPlayers)
// The list keeps its identity while only what's inside entries changes (a typed body, a sheet): the lookups built from
// it (byType's sorting, the name index) aren't rebuilt on every keystroke, only when an entry comes, goes or is renamed.
let lastEntries: Entry[] = [], lastShape = ''
export const entries = computed(() => {
  version.value
  const all = state.db ? Object.values(state.db.entries) : []
  const list = playerMode.value ? all.filter(e => !hiddenFromPlayers(e)) : all
  const shape = list.map(e => `${e.id}\u0001${e.type}\u0001${e.name}`).join('\u0002')
  if (shape === lastShape && list.length === lastEntries.length && list.every((e, i) => e === lastEntries[i])) return lastEntries
  lastShape = shape; lastEntries = list
  return list
})

/** In a player's world: the entries that come from the GM's published world (they're replaced by every update). */
export const dmIds = computed(() => { version.value; return new Set(state.db?.follow?.ids ?? []) })
export const byType = computed(() => {
  const m = new Map<EntryType, Entry[]>()
  for (const e of entries.value) {
    if (!m.has(e.type)) m.set(e.type, [])
    m.get(e.type)!.push(e)
  }
  for (const list of m.values()) list.sort((a, b) => byName.compare(a.name, b.name))
  return m
})

export const relationsOf = computed(() => {
  version.value
  const m = new Map<Id, Relation[]>()
  // player mode shows what the players get (transfer.ts): no GM-only relation, none to an entry they don't know
  const hidden = (r: Relation) => playerMode.value && (r.visibility === 'secret' || hiddenFromPlayers(state.db!.entries[r.a]) || hiddenFromPlayers(state.db!.entries[r.b]))
  for (const r of state.db?.relations ?? []) {
    if (hidden(r)) continue
    for (const id of [r.a, r.b]) {
      if (!m.has(id)) m.set(id, [])
      m.get(id)!.push(r)
    }
  }
  return m
})

/** Which way a relation runs from an entry: `out` where it's the first end (a), `in` where it's the second (b). */
export type RelationDir = 'out' | 'in' | 'both'
/**
 * An entry's relations of a kind (any kind without one) running the given way; with `current`, only those true
 * today in the world (isCurrent).
 */
export function relationsWith(id: Id, kind?: RelationKind, dir: RelationDir = 'both', opts: { current?: boolean } = {}): Relation[] {
  return (relationsOf.value.get(id) ?? []).filter(r => (!kind || r.kind === kind) && (dir === 'both' || (dir === 'out' ? r.a === id : r.b === id)) && (!opts.current || isCurrent(r)))
}
/** The entries at the other end of those relations (see relationsWith), in the relations' order. */
export const relatedIds = (id: Id, kind?: RelationKind, dir: RelationDir = 'both', opts: { current?: boolean } = {}): Id[] =>
  relationsWith(id, kind, dir, opts).map(r => (r.a === id ? r.b : r.a))

/** Entries whose `parent` field points at this one (sub-places, sub-organizations). */
export const childrenOf = computed(() => {
  const m = new Map<Id, Entry[]>()
  for (const e of entries.value) {
    const p = e.fields.parent
    if (!p) continue
    if (!m.has(p)) m.set(p, [])
    m.get(p)!.push(e)
  }
  for (const list of m.values()) list.sort((a, b) => byName.compare(a.name, b.name))
  return m
})

/** Every entry that mentions this one: in a field or a [[link]] in its text (model/refs.ts, the walk sharing uses). */
export const backlinks = computed(() => {
  const m = new Map<Id, Set<Id>>()
  for (const e of entries.value) for (const to of refsOf(e)) {
    if (to === e.id) continue
    if (!m.has(to)) m.set(to, new Set())
    m.get(to)!.add(e.id)
  }
  return m
})

export const get = (id: Id | undefined | null) => (id ? state.db?.entries[id] ?? standIns.get(id) : undefined)
/** Entries shown but not stored: the creator's preview of the SRD gear it adds when the character is made (wizard.ts
 * draftSheet), so the summary's AC and gear match the sheet. Ids start with "srd-preview:". */
export const standIns = new Map<Id, Entry>()

/** Places from the top down to this entry: World › Region › City. */
export function placePath(id: Id): Entry[] {
  const out: Entry[] = []
  const seen = new Set<Id>()
  let cur = get(id)
  while (cur && !seen.has(cur.id)) {
    seen.add(cur.id)
    out.unshift(cur)
    cur = get(cur.fields.parent)
  }
  return out
}

// ---------- formatting ----------

/** An amount (in base coins) in the world's coins: "12 gp 5 sp 3 cp" (the Ruleset's "Currency"). */

export function formatDate(d: WorldDate | undefined | null): string {
  if (!d || d.year == null) return ''
  const cal = state.db?.meta.calendar
  const y = formatYear(cal, d.year)
  if (!d.month) return y
  const month = cal?.months[d.month - 1]?.name ?? `Month ${d.month}`
  return d.day ? `${d.day} ${month} ${y}` : `${month} ${y}`
}

export const dateKey = (d?: WorldDate | null) => d ? d.year * 10000 + (d.month ?? 0) * 100 + (d.day ?? 0) : Number.NEGATIVE_INFINITY
/** Is a dated relation true today (in the world)? An end date without month or day runs to the end of that year or month. */
export function isCurrent(r: Relation): boolean {
  const today = dateKey(state.db?.meta.today)
  if (r.from && dateKey(r.from) > today) return false
  if (r.to && r.to.year * 10000 + (r.to.month ?? 12) * 100 + (r.to.day ?? 99) < today) return false
  return true
}
