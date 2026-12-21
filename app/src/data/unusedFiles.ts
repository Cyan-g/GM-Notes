// Pictures and files in the world's folder that nothing uses any more: no entry (any of its fields or texts, an item's
// summary too), no player note or other play state, no earlier version of an entry (History), no deleted entry that
// could be brought back. The app never deletes them by itself; the Data page lists them and removes them when the user
// says so (and the removal reaches the paired devices like any other).
import { LOGGED_FILE } from '../../shared/worldLogic'
import { db, save, state } from './store'

export interface Unused { path: string; size: number }

/** Saved first, so a just-deleted entry's pictures count as its kept version's; nothing is looked at if that fails. */
async function saved() {
  if (state.dirty && !(await save())) throw new Error("The latest changes couldn't be saved, so nothing is looked at or deleted. Save them first.")
}

/** The unused pictures and files, biggest first. A path counts as used wherever it's written in the world's data (as it
 * is, or as a link), in any letter case (Windows finds the file either way): when in doubt, it's kept. */
export async function findUnused(): Promise<Unused[]> {
  const s = state.storage!
  await saved()
  const all: string[] = []
  for (const dir of ['images', 'files']) for (const n of await s.list(dir)) if (LOGGED_FILE.test(`${dir}/${n}`)) all.push(`${dir}/${n}`)
  const text = JSON.stringify(db()).toLowerCase()
  const left = all.filter(p => !text.includes(p.toLowerCase()) && !text.includes(encodeURI(p).toLowerCase()))
  if (!left.length) return []
  const kept = new Set(await state.backend!.inHistory(left))
  const out = left.filter(p => !kept.has(p))
  const sizes = await s.stats?.(out)
  return out.map((path, i) => ({ path, size: sizes?.[i]?.size ?? 0 })).sort((a, b) => b.size - a.size)
}

/** Remove these, each only if it's still unused now (asked again, as something may have changed). Returns what went. */
export async function removeUnused(paths: string[]): Promise<Unused[]> {
  const still = new Map((await findUnused()).map(u => [u.path, u]))
  const gone: Unused[] = []
  for (const p of paths) { const u = still.get(p); if (u) { await state.storage!.remove(p); gone.push(u) } }
  return gone
}
