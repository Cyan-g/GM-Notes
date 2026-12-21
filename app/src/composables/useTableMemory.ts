// What a list was narrowed down to (its search, filters, sort and grouping), kept per list and world while the app
// runs: back from an entry, or to the list by the menu or another tab, it's as it was left. A restart starts clean.
import { watch, type Ref } from 'vue'
import { state } from '../data/store'

export interface TableView { q: string; sortKey: string; sortDir: number; chosen: Record<string, string>; groupBy: string }
const kept = new Map<string, TableView>()

/** Fill the refs with what the list `name` was left at (if anything), and keep them from now on. No name: nothing kept. */
export function useTableMemory(name: string | undefined, refs: { [K in keyof TableView]: Ref<TableView[K]> }) {
  if (!name) return
  const key = `${state.worldId ?? ''}|${name}`
  const was = kept.get(key)
  if (was) for (const k of Object.keys(refs) as (keyof TableView)[]) (refs[k] as Ref<unknown>).value = k === 'chosen' ? { ...was.chosen } : was[k]
  watch(Object.values(refs), () => {
    kept.set(key, { q: refs.q.value, sortKey: refs.sortKey.value, sortDir: refs.sortDir.value, chosen: { ...refs.chosen.value }, groupBy: refs.groupBy.value })
  }, { deep: true })
}
