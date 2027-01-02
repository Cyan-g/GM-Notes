// Changing the database: every change goes through here so it gets timestamped and saved.
import type { Entry, EntryType, Id, Relation, RelationKind } from '../model/types'
import { db, get, playerMode, state, touch } from './store'
import { slug } from '../model/text'
import { android } from '../app/shell'
import { byKey, isEmpty, TYPES } from '../model/schema'
import { LINK, nameLinksToIds } from '../model/refs'
import { entryByName } from '../entries/lookup'

export function newId(name: string): Id {
  const base = slug(name)
  let id = base, i = 2
  while (db().entries[id]) id = `${base}-${i++}`
  return id
}

/** Mark an entry as changed (call after editing its fields, name or body). */
export function changed(e: Entry) {
  linkByIds(e)
  e.updated = new Date().toISOString()
  touch()
}

/** [[links]] written by name in an entry's text and longtext fields made to point at the id (model/refs.ts), the way
 * the page finds them, so linked from, export and renames see them too. */
/** The box a [[link]] was left as typed in, because the caret is inside it: a name typed letter by letter isn't caught
 * by a shorter one on the way ("Bob" while typing "Bobby"). The box saves once more when it's left. */
type LinkBox = { readonly value: string; readonly selectionStart: number }
export const linkHold = { box: null as LinkBox | null }
/** Writing boxes that aren't text areas, by the element that has the focus (live/LiveEditor.vue). */
export const writeBoxes = new WeakMap<Element, LinkBox>()
/** The [[link]] the caret is inside, in the text box being written in. */
function linkAtCaret(): { link: string; box: LinkBox } | undefined {
  const at = typeof document === 'undefined' ? null : document.activeElement
  const box = at instanceof HTMLTextAreaElement ? at : at ? writeBoxes.get(at) : undefined
  if (!box) return undefined
  const c = box.selectionStart
  for (const m of box.value.matchAll(LINK)) if (m.index + 2 <= c && c <= m.index + m[0].length - 2) return { link: m[0], box }
  return undefined
}
function linkByIds(e: Entry) {
  const held = linkAtCaret()
  const keep = held && ((l: string) => { if (l !== held.link) return false; linkHold.box = held.box; return true })
  const fix = (s: string) => nameLinksToIds(s, id => !!get(id), name => entryByName(name)?.id, keep)
  const body = fix(e.body ?? '')
  if (body !== e.body) e.body = body
  const f = byKey(e.fields)
  for (const def of TYPES[e.type]?.fields ?? []) {
    const v = f[def.key]
    if (def.kind !== 'longtext' || typeof v !== 'string') continue
    const n = fix(v)
    if (n !== v) f[def.key] = n
  }
}

/**
 * Set a field of an entry, or remove it when the value is empty (model/schema.ts isEmpty), and mark the entry as
 * changed. `false` is removed too: a yes/no field stores nothing for off (toggleField), so "off" and "never set" are
 * one state everywhere that reads it (`!!f.magical`).
 */
export function setField(e: Entry, key: string, v: unknown) {
  const f = byKey(e.fields)
  if (isEmpty(v) || v === false) delete f[key]
  else f[key] = v
  changed(e)
}
/** Turn a yes/no field on or off (off is no field at all). */
export const toggleField = (e: Entry, key: string) => setField(e, key, !byKey(e.fields)[key])

export function createEntry(type: EntryType, name: string, fields: Record<string, unknown> = {}): Entry {
  const now = new Date().toISOString()
  // The GM's new entries start GM only, until marked Known to players. A player's own entries never go anywhere,
  // and characters are never shared, so for those "GM only" means nothing: they start known.
  const known = playerMode.value || type === 'pc'
  const e: Entry = {
    id: newId(name), type, name: name.trim(), aliases: [], tags: [], fields, body: '',
    visibility: known ? 'known' : 'secret', created: now, updated: now,
  }
  db().entries[e.id] = e
  touch()
  return db().entries[e.id]
}

/** Remove an entry and every relation that involves it. Links to it in other texts stay and show as missing. */
/** Delete an entry with its relations. Returns what puts it back as it was (an undo note's Undo): the entry, its
 * relations whose other end is still there, and its star. */
export function deleteEntry(id: Id): () => void {
  const d = db()
  const was = d.entries[id], rels = d.relations.filter(r => r.a === id || r.b === id), starred = !!d.meta.favourites?.includes(id)
  delete d.entries[id]
  if (d.meta.favourites) d.meta.favourites = d.meta.favourites.filter(f => f !== id)
  d.relations = d.relations.filter(r => r.a !== id && r.b !== id)
  touch()
  return () => {
    const d = db()
    if (!was || d.entries[id]) return
    d.entries[id] = { ...was, updated: new Date().toISOString() }
    for (const r of rels) if (d.entries[r.a] && d.entries[r.b] && !d.relations.some(x => x.id === r.id)) d.relations.push(r)
    if (starred) d.meta.favourites = [...(d.meta.favourites ?? []), id]
    touch()
  }
}

// ---- favourites ----
export const isFavourite = (id: Id) => !!state.db?.meta.favourites?.includes(id)
export function toggleFavourite(id: Id) {
  const m = db().meta
  const list = m.favourites ?? []
  m.favourites = list.includes(id) ? list.filter(f => f !== id) : [...list, id]
  touch()
}

let seq = 0
export function addRelation(a: Id, b: Id, kind: RelationKind): Relation {
  const d = db()
  let id: string
  do id = `r${Date.now().toString(36)}${(seq++).toString(36)}`
  while (d.relations.some(r => r.id === id))
  // known to players when they know both entries (store.ts relationsOf, transfer.ts); the GM can mark it GM only
  const r: Relation = { id, a, b, kind, visibility: 'known' }
  d.relations.push(r)
  touch()
  return d.relations[d.relations.length - 1]
}

export function removeRelation(id: string) {
  const d = db()
  d.relations = d.relations.filter(r => r.id !== id)
  touch()
}

export function relationChanged(r: Relation) {
  for (const id of [r.a, r.b]) { const e = get(id); if (e) e.updated = new Date().toISOString() }
  touch()
}

/**
 * A free name for a new picture or file: its own name with a short random tag ("portrait-k3f9.png"), so two devices
 * adding one of the same name while apart never pick the same name (the newer would replace the older on both).
 */
export function freeName(base: string, ext: string, taken: Set<string>): string {
  let name: string
  do name = `${base}-${Math.random().toString(36).slice(2).padEnd(4, '0').slice(0, 4)}${ext ? `.${ext}` : ''}`
  while (taken.has(name))
  return name
}

/** Store a pasted or dropped picture in data/images and return its Markdown path. */
export async function saveImage(file: File | Blob, hint = 'image'): Promise<string> {
  const s = state.storage!
  // a phone photo is made smaller first (android/photo.ts); a computer keeps the picture as it is
  if (android) file = await (await import('../android/photo')).shrinkPhoto(file)
  const ext = (file.type.split('/')[1] || 'png').replace('jpeg', 'jpg').replace('svg+xml', 'svg')
  const base = ('name' in file && file.name ? file.name.replace(/\.[^.]+$/, '') : hint).replace(/[^\w\- ]+/g, '').trim() || 'image'
  const existing = new Set(await s.list('images'))
  // a light copy's pictures kept only as previews (android/bridge.ts) are taken names too: the same name would replace
  // that picture on the computer when it syncs
  if (android) for (const p of await (await import('../storage/desktop')).desktop?.devices.lightFiles?.() ?? []) if (p.startsWith('images/')) existing.add(p.slice(7))
  const name = freeName(base, ext, existing)
  await s.writeBlob(`images/${name}`, file)
  return `images/${name}`
}
