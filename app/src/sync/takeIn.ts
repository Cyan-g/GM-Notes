// The part of taking a GM's publish into a player's world (sync/follow.ts, syncNow) that decides what happens to the
// player's own entries: one with the id of a newly shared entry, and one they had before it was shared when the GM
// stops sharing it. Plain data in and out, nothing read from the store or the files, so tests/followAdopt.mjs checks it.
import type { Database, Entry, Id } from '../model/types'
import { mapRefs } from '../model/refs'
import { stable } from '../model/text'

/** An entry's content, to tell whether two copies are the same (when it was made or last changed doesn't count). */
export const content = (e: Entry) => stable({ ...e, updated: undefined, created: undefined })

/**
 * Before the shared entries are written: an entry here with the id of a newly shared one. If it's the same (a spell of
 * the starting world, unchanged) it becomes the shared one and is remembered as the player's (`adopted`); anything else
 * of the player's own, even with the same name, moves aside under a new id and stays theirs (references and
 * connections follow). `oldIds`: what the world already followed; `name` words a reference that can't stay a link.
 * Returns what moved, old id → new.
 */
export function makeRoomForShared(d: Database, shared: Entry[], oldIds: Set<Id>, adopted: Set<Id>, name: (id: Id) => string): Map<Id, Id> {
  const newIds = new Set(shared.map(e => e.id)), moved = new Map<Id, Id>()
  for (const e of shared) {
    const mine = d.entries[e.id]
    if (!mine || oldIds.has(e.id)) continue
    if (content(mine) === content(e)) { adopted.add(e.id); continue }
    let to = `${e.id}-own`
    for (let i = 2; d.entries[to] || newIds.has(to); i++) to = `${e.id}-own-${i}`
    delete d.entries[e.id]
    mine.id = to
    d.entries[to] = mine
    for (const x of Object.values(d.entries)) if (!oldIds.has(x.id)) mapRefs(x, id => (id === e.id ? to : id), name)
    for (const r of d.relations) { if (r.a === e.id) r.a = to; if (r.b === e.id) r.b = to }
    moved.set(e.id, to)
  }
  return moved
}

/**
 * When the GM stops sharing entries: one the player had before it was shared (adopted) stays, as theirs again, so it
 * leaves `oldIds` (what's removed as no longer shared) and `adopted`. Shared ones that were never the player's stay.
 */
export function releaseAdopted(oldIds: Set<Id>, newIds: Set<Id>, adopted: Set<Id>) {
  for (const id of [...oldIds]) if (!newIds.has(id) && adopted.has(id)) { oldIds.delete(id); adopted.delete(id) }
}
