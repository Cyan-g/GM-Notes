// Writing an NPC's or creature's stat blocks (fields.stats, by rule preset id): a block once added stays, empty too,
// until it's removed, so "Add stats" gives a form to fill in.
import type { Entry, Statblock } from '../model/types'
import { changed } from '../data/edit'
import { statBlocks } from './encounter'

/** Set the block for a preset. */
export function putBlock(e: Entry, id: string, sb: Statblock) {
  e.fields.stats = { ...statBlocks(e), [id]: sb }
  changed(e)
}
/** Remove the block for a preset. */
export function dropBlock(e: Entry, id: string) {
  const { [id]: _gone, ...rest } = statBlocks(e)
  if (Object.keys(rest).length) e.fields.stats = rest
  else delete e.fields.stats
  changed(e)
}
