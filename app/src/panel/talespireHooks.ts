// What TaleSpire calls in the panel: the handlers its manifest names (electron/talespireInstall.cjs), as functions on
// the page. In the panel's DM mode they tell GM Notes about the fight (POST /ts, as combat/talespireRules.ts TsNews):
// the minis in TaleSpire's initiative order and the ones the GM selects (name and HP), each HP or name change, and
// whose turn it is. The panel keeps the same news on its own board (combat/talespire.ts), so its tracker offers the
// minis for linking; a link picked here goes to GM Notes as news too, and GM Notes makes it. In player mode, or outside
// TaleSpire, nothing is sent. TaleSpire's events don't always reach a page it loads from GM Notes, so the order and the
// selection are also looked at every second, and sent when they changed; the enemies' linked minis every 2 seconds, and
// one killed (gone from the board) is sent as removed.
import type { TsCreatureEvent, TsCreatureInfo, TsInitiativeQueue } from './talespire'
import type { TsMini, TsNews } from '../combat/talespireRules'
import { playerMode, state } from '../data/store'
import { panelOptions } from './connect'
import { hearNews, panelBoard, tsBoard } from '../combat/talespire'
import { isParty } from '../combat/tracker'
import { talespireHere } from '../app/shell'

/** The latest of each kind TaleSpire sent, for a look in the developer tools. */
export const lastNews: { state?: unknown; creature?: unknown; initiative?: unknown; selection?: unknown } = {}

const ts = () => (typeof TS !== 'undefined' ? TS : undefined)
// (TaleSpire's API arrives after the page started: what needs it shows from then on)
setInterval(() => { if (ts() && !talespireHere.value) talespireHere.value = true }, 500)
/** Only the GM's panel tells GM Notes anything (a world loaded, in DM mode). */
const telling = () => !!ts() && !!state.db && !playerMode.value

function send(news: TsNews) {
  if (!telling()) return
  hearNews(news)
  void fetch('/ts', { method: 'POST', headers: { 'content-type': 'application/json', ...panelOptions().headers }, body: JSON.stringify(news) }).catch(() => {})
}
const mini = (x: TsCreatureInfo): TsMini => ({ id: x.id, name: x.name ?? '', hp: x.hp?.value, max: x.hp?.max })
/** Look minis up (name and HP) and send them. */
async function sendMinis(ids: string[]) {
  const api = ts()
  if (!api || !ids.length || !telling()) return
  try { send({ kind: 'minis', minis: (await api.creatures.getMoreInfo(ids)).map(mini) }) } catch { /* a mini gone meanwhile */ }
}
/** The order as TaleSpire gives it (in an event as { queue }, or the queue itself). */
function sendQueue(q: TsInitiativeQueue | undefined) {
  if (!q || !Array.isArray(q.items)) return
  const order = q.items.map(x => x.id)
  send({ kind: 'queue', order, active: q.activeItemIndex >= 0 ? order[q.activeItemIndex] ?? null : null })
  void sendMinis(order)
}
/** What the GM has selected now (a fighter's right-click links it), with the minis' names and HP. */
function sendSelected(ids: string[]) {
  send({ kind: 'selected', ids })
  void sendMinis(ids)
}
/** Everything at once: the order with its minis, and what's selected. */
async function snapshot() {
  const api = ts()
  if (!api || !telling()) return
  try { sendQueue(await api.initiative.getQueue()) } catch { /* no initiative yet */ }
  try { sendSelected((await api.creatures.getSelectedCreatures()).map(x => x.id)) } catch { /* none */ }
}

// a link picked on the panel's tracker: GM Notes makes it (and the panel sees it after the save)
panelBoard((fighter, mini) => send({ kind: 'link', fighter, mini }))

const g = globalThis as unknown as Record<string, (ev: never) => void>
g.onStateChangeEvent = (ev: { kind?: string }) => { lastNews.state = ev; if (ev?.kind === 'hasInitialized') void snapshot() }
g.onCreatureStateChange = (ev: TsCreatureEvent) => {
  lastNews.creature = ev
  const p = ev?.payload as { id?: string; hp?: { value: number; max: number }; name?: string } | undefined
  if (ev?.kind === 'creatureHpChanged' && p?.id && p.hp) send({ kind: 'hp', id: p.id, hp: p.hp.value, max: p.hp.max })
  else if (ev?.kind === 'creatureNameChanged' && p?.id) send({ kind: 'name', id: p.id, name: String(p.name ?? '') })
  else if (ev?.kind === 'creatureRemoved' && p?.id) send({ kind: 'removed', id: p.id })
}
g.onCreatureSelectionChange = (ev: { payload?: { creatures?: { id: string }[] } }) => {
  lastNews.selection = ev
  sendSelected((ev?.payload?.creatures ?? []).map(x => x.id))
}
g.onInitiativeEvent = (ev: { payload?: TsInitiativeQueue & { queue?: TsInitiativeQueue } }) => {
  lastNews.initiative = ev
  sendQueue(ev?.payload?.queue ?? ev?.payload)
}

// every second: the order and the selection, sent when they changed (in case TaleSpire's events don't come)
const seen = { queue: '', selected: '' }
async function look() {
  const api = ts()
  if (!api || !telling()) return
  try {
    const q = await api.initiative.getQueue(), k = JSON.stringify([q.items?.map(x => x.id), q.activeItemIndex])
    if (k !== seen.queue) { seen.queue = k; sendQueue(q) }
  } catch { /* no initiative yet */ }
  try {
    const ids = (await api.creatures.getSelectedCreatures()).map(x => x.id), k = JSON.stringify(ids)
    if (k !== seen.selected) { seen.selected = k; sendSelected(ids) }
  } catch { /* none */ }
}
setInterval(() => void look(), 1000)

// every 2 seconds: whether the enemies' linked minis are still on the board (a killed mini leaves it; its event may
// not come). Gone twice in a row while another mini the fight knows (any fighter's, any in TaleSpire's order) is still
// there: sent as removed. All gone at once is a board switched or a hiccup, not a killing.
const misses = new Map<string, number>()
async function lookForKilled() {
  const api = ts()
  if (!api || !telling()) return
  const fighters = state.db?.tracker?.combatants ?? []
  const enemies = new Set(fighters.filter(c => !isParty(c) && c.tsMini).map(c => c.tsMini!))
  if (!enemies.size) return
  const ids = [...new Set([...enemies, ...fighters.map(c => c.tsMini), ...Object.values(state.db?.tracker?.pcMinis ?? {}), ...tsBoard.order].filter((x): x is string => !!x))]
  // (one call for all; only when TaleSpire refuses it, as a gone mini may make it, one call per mini)
  const found = await api.creatures.getMoreInfo(ids).then(r => new Set(r.map(x => x.id)), () => null)
  const there = found ? ids.map(id => found.has(id)) : await Promise.all(ids.map(id => api.creatures.getMoreInfo([id]).then(r => r.some(x => x.id === id), () => false)))
  if (!there.some(Boolean)) { misses.clear(); return }
  ids.forEach((id, i) => {
    if (!enemies.has(id)) return
    if (there[i]) { misses.delete(id); return }
    const n = (misses.get(id) ?? 0) + 1
    misses.set(id, n)
    if (n >= 2) { misses.delete(id); send({ kind: 'removed', id }) }
  })
}
setInterval(() => void lookForKilled(), 2000)

/** The world loaded (or loaded again): a fresh look at the fight, if TaleSpire is there already (after the page moved
 * to the panel, or a reload, it may not say hasInitialized again). */
export function talespireWorldLoaded() { void snapshot() }
