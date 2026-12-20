// Pictures and files in the world's folder that nothing uses any more: no entry, no earlier version of one (History),
// no deleted entry that could be brought back. The app never deletes them by itself; the Data page lists them and
// removes them when the user says so (and the removal reaches the paired devices like any other).
import { LOGGED_FILE } from '../../shared/worldLogic'
import { db, save, state } from './store'
import { dataPaths } from './transfer'

export interface Unused { path: string; size: number }

/** The unused pictures and files, biggest first. Unsaved changes are saved first, so a just-deleted entry's pictures
 * are counted as its kept version's. */
export async function findUnused(): Promise<Unused[]> {
  const s = state.storage!
  if (state.dirty) await save()
  const all: string[] = []
  for (const dir of ['images', 'files']) for (const n of await s.list(dir)) if (LOGGED_FILE.test(`${dir}/${n}`)) all.push(`${dir}/${n}`)
  const used = new Set(Object.values(db().entries).flatMap(dataPaths))
  const left = all.filter(p => !used.has(p))
  if (!left.length) return []
  const kept = new Set(await state.backend!.inHistory(left))
  const out = left.filter(p => !kept.has(p))
  const sizes = await s.stats?.(out)
  return out.map((path, i) => ({ path, size: sizes?.[i]?.size ?? 0 })).sort((a, b) => b.size - a.size)
}

/** Remove these, each only if it's still unused now (asked again, as something may have changed). Returns how many went. */
export async function removeUnused(paths: string[]): Promise<number> {
  const still = new Set((await findUnused()).map(u => u.path))
  let n = 0
  for (const p of paths) if (still.has(p)) { await state.storage!.remove(p); n++ }
  return n
}
