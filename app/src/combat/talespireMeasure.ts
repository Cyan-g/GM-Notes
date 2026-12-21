// A spell's area measured with TaleSpire's ruler, in the TaleSpire panel (TaleSpire's API, the global TS): the ruler
// that fits is switched on for this player to place and drag, then followed until it's finished; what was measured
// comes back in words, with the fighters whose linked minis are in it, as a hint (nothing is decided). Used by the
// spell card's Measure button (components/spells/TsRuler.vue) and by casting a spell in the spellbook.
import type { Entry, SpellArea } from '../model/types'
import { talespireHere } from '../app/shell'
import { inArea, measuredSize, rulerKinds, type Measured } from './rulerArea'
import { linkOf } from './talespire'
import { state } from '../data/store'
import { areaOf } from '../spells/spells'
import { noteUndo } from '../app/undoNote'

const api = () => (typeof TS !== 'undefined' ? TS : undefined)
const sleep = (ms: number) => new Promise(r => setTimeout(r, ms))
let run = 0
/** What TaleSpire said when a call failed (an Error, a failure state such as "toolInUse", or an object). */
function errorText(err: unknown): string {
  if (typeof err === 'string') return err
  const e = err as { message?: unknown; cause?: unknown; name?: unknown } | null
  const said = e?.cause ?? e?.message ?? e?.name
  if (said) return typeof said === 'string' ? said : JSON.stringify(said)
  try { return JSON.stringify(err) } catch { return String(err) }
}

/**
 * Switch TaleSpire to the area's ruler and follow it (up to 3 minutes). `status` hears "place it" while it waits.
 * Returns what was measured in words; '' when TaleSpire isn't there, the ruler wasn't placed, or another measuring
 * started meanwhile.
 */
export async function measureArea(area: SpellArea, status: (s: string) => void = () => {}): Promise<string> {
  const ts = api()
  if (!ts) return ''
  const mine = ++run
  let kind = '', why = ''
  for (const k of rulerKinds(area)) {
    try { await ts.rulers.startRuler(k); kind = k; break } catch (err) { why ||= `${k}: ${errorText(err)}` }
  }
  // (TaleSpire's own words, so a refused ruler can be told from a name it doesn't know)
  if (!kind) { status(''); return `TaleSpire didn't start the ruler (${why}).` }
  status('Place the ruler in TaleSpire…')
  let last: Measured | undefined
  for (let i = 0; i < 450 && mine === run; i++) {
    await sleep(400)
    let info
    try { const r = await ts.rulers.getLocalRuler(); info = (await ts.rulers.getMoreInfo([r.id]))[0] } catch { info = undefined }
    if (info) last = { ...info, kind }
    if (last && (!info || !info.beingEdited)) break
  }
  if (mine !== run) return ''
  status('')
  return last ? describe(area, last) : ''
}

async function describe(area: SpellArea, m: Measured): Promise<string> {
  const ts = api()!
  let unit = 'tiles', per = 1
  try { const u = await ts.units.getDistanceUnitsForThisCampaign(); if (u?.numberPerTile > 0) { unit = u.name || 'units'; per = u.numberPerTile } } catch { /* in tiles */ }
  const size = measuredSize(m).map(n => Math.round(n * per * 10) / 10)
  const said = area.shape === 'sphere' || area.shape === 'cylinder' ? 'radius' : area.shape === 'cube' ? 'side' : 'long'
  const parts = [`Measured ${size.join(' × ')} ${unit}${size.length === 1 ? ` ${said}` : ''} (the spell: ${area.size} ft)`]
  // the fighters whose linked minis are in it (the GM sees every mini; a player only their own)
  const fighters = (state.db?.tracker?.combatants ?? []).map(c => ({ c, mini: linkOf(c) })).filter(x => x.mini)
  if (fighters.length) {
    try {
      const at = new Map((await ts.creatures.getMoreInfo(fighters.map(x => x.mini!))).map(x => [x.id, x.position]))
      const halfWidth = (area.width ?? 5) / 2 / (unit === 'ft' ? per : 5)
      const inside = fighters.filter(x => { const p = at.get(x.mini!); return p && inArea(m, p, halfWidth) }).map(x => x.c.name)
      parts.push(inside.length ? `in it: ${inside.join(', ')}` : 'no linked fighter in it')
    } catch { /* positions not given */ }
  }
  return parts.join('; ')
}

/** A spell cast in the panel: if it has an area, TaleSpire's ruler for it comes up; what was measured shows after. */
export function measureCast(e: Entry) {
  const area = talespireHere.value ? areaOf(e) : undefined
  if (!area) return
  void measureArea(area).then(text => { if (text) noteUndo(`${e.name}: ${text}`, undefined, 15000) })
}
