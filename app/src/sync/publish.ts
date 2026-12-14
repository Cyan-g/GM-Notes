// The GM's side of sharing: what a publish holds and writing it to the shared folder or the live session, the party as
// players see it, and sending changes as they're made while hosting. Split out of sync.ts.
import { reactive, watch } from 'vue'
import type { Entry, Id, PlayerShare } from '../model/types'
import { LISTS } from '../model/lists'
import { db, listOptions, save, state, touch } from '../data/store'
import { DATA_VERSION } from '../data/migrations'
import { desktop } from '../storage/desktop'
import { clone, dataPaths, outgoingEntries, planExport } from '../data/transfer'
import { stable } from '../model/text'
import { classText, totalLevel } from '../model/classes'
import { partyNpc, type Removals } from './partySync'
import { PUBLISH_FORMAT, Published, WORLD_PARTS, decode, fileName } from './common'
import { content } from './takeIn'
import { playerIndex } from './follow'
import { live } from './live'

// ---------- the GM's side ----------

export interface PublishPlan {
  pub: Published
  /** The publish's files by name, with the data path each is read from when a target lacks it. */
  sources: Map<string, string>
  added: Entry[]
  changed: Entry[]
  removed: { id: Id; name: string }[]
  /** What else differs from the last publish ("today's date", "the ruleset"). */
  worldChanged: string[]
  /** The last publish, if any. */
  previous?: string
}

/** Where a publish goes: the shared folder ('publish'), the live session ('live') and/or the player copies on this
 * computer ('here', playerCopy.ts). */
export type PublishTarget = 'publish' | 'live' | 'here'

/**
 * What a publish would send now: shared entries (no characters), compared with the last publish to `since` (the
 * shared folder, or the live session's last "Send now" when the world has no folder).
 */
export async function planPublish(since: PublishTarget = 'publish'): Promise<PublishPlan> {
  if (!state.worldId) throw new Error('This world has no ID yet; reopen it in the desktop app.')
  // what players sent (their characters and their own things) stays with the GM
  const plan = planExport(null, { dmText: false, hidden: false, textLinks: false, skip: ['pc'], exclude: e => playerIndex.value.has(e.id) })!
  // the party, as NPCs for the other players
  const party = partyMembers()
  plan.entries.push(...party.map(p => partyNpc(p, classText(p, id => db().entries[id]?.name) || `Level ${totalLevel(p)}`, partyCampaigns(p))))
  const { entries, names } = outgoingEntries(plan)
  const ids = new Set(entries.map(e => e.id))
  const files: Record<string, string> = {}
  const sources = new Map<string, string>()
  const paths = [...new Set(entries.flatMap(dataPaths))]
  const stats = (await state.storage!.stats?.(paths)) ?? []
  for (const [n, p] of paths.entries()) {
    const name = await fileName(p, stats[n])
    if (!name) continue
    files[p] = name
    sources.set(name, p)
  }
  const m = db().meta
  const pub: Published = {
    format: PUBLISH_FORMAT, version: 1, worldId: state.worldId, title: m.title, dataVersion: db().version ?? DATA_VERSION,
    published: new Date().toISOString(),
    entries, relations: plan.relations.filter(r => ids.has(r.a) && ids.has(r.b)).map(clone),
    options: Object.fromEntries(LISTS.map(l => [l.key, listOptions(l.key)])),
    names, world: clone({ calendar: m.calendar, eventCategories: m.eventCategories, today: m.today, rules: m.rules ?? null, currency: m.currency ?? null, travelModes: m.travelModes ?? null }), files,
    party: party.map(p => ({ id: p.id, ...(playerIndex.value.get(p.id) ? { player: playerIndex.value.get(p.id)!.player } : {}) })),
  }
  const removals = Object.fromEntries(Object.entries(m.fromPlayers ?? {}).map(([w, p]) => [w, removalsOf(p)]).filter(([, r]) => r))
  if (Object.keys(removals).length) pub.removals = removals
  let last: Published | null = null
  try { last = JSON.parse(decode(await desktop!.read(since, 'world.json')) ?? 'null') } catch { last = null }
  const before = new Map((last?.entries ?? []).map(e => [e.id, e]))
  return {
    pub, sources,
    added: entries.filter(e => !before.has(e.id)),
    changed: entries.filter(e => before.has(e.id) && content(before.get(e.id)!) !== content(e)),
    removed: [...before.values()].filter(e => !ids.has(e.id)).map(e => ({ id: e.id, name: e.name })),
    worldChanged: !last ? [] : [
      ...WORLD_PARTS.filter(([k]) => stable(last!.world?.[k] ?? null) !== stable(pub.world[k] ?? null)).map(([, label]) => label),
      ...(stable(last.options ?? {}) !== stable(pub.options) ? ['the dropdown lists'] : []),
      ...(stable(last.removals ?? {}) !== stable(pub.removals ?? {}) ? ['who was taken out of a campaign'] : []),
    ],
    previous: last?.published,
  }
}

/**
 * Write a publish to each target (the shared folder, the live session): new files first, then world.json (swapped in
 * whole), then old files out. Players connected live are told right after.
 */
export async function publish(p: PublishPlan, progress?: (done: number, total: number) => void, targets: PublishTarget[] = ['publish']) {
  // an old copy of the world must not replace what players have
  if (state.copyOf) throw new Error('First answer whether this world is a copy (the question at the top).')
  p.pub.published = new Date().toISOString()
  for (const root of targets) {
    const have = new Set(await desktop!.list(root, 'files'))
    const missing = [...p.sources].filter(([name]) => !have.has(name))
    let done = 0
    for (const [name, path] of missing) {
      const b = await state.storage!.readBlob(path)
      if (b) await desktop!.write(root, `files/${name}`, new Uint8Array(await b.arrayBuffer()))
      progress?.(++done, missing.length)
    }
    await desktop!.write(root, 'world.json', new TextEncoder().encode(JSON.stringify(p.pub)))
    for (const name of have) if (!p.sources.has(name)) await desktop!.remove(root, `files/${name}`)
  }
  if (targets.includes('live')) await desktop!.live.sent()
  // the players' publish (a player copy on this computer alone isn't one)
  if (targets.some(t => t !== 'here')) db().meta.lastPublished = p.pub.published
  touch()
  await save()
}

/**
 * The characters players see as the party: every one in a campaign players know of (its own or put in it by the GM),
 * except those the GM keeps out and those their player no longer shares.
 */
export function partyMembers(): Entry[] {
  const d = db(), hidden = new Set(d.meta.partyHidden ?? [])
  const camps = Object.values(d.entries).filter(e => e.type === 'campaign' && e.visibility === 'known')
  const known = new Set(camps.map(c => c.id)), extra = new Set(camps.flatMap(c => (c.fields.members as Id[] | undefined) ?? []))
  return Object.values(d.entries).filter(e => e.type === 'pc' && !hidden.has(e.id) && !playerIndex.value.get(e.id)?.gone
    && (extra.has(e.id) || ((e.fields.campaigns as Id[] | undefined) ?? []).some(c => known.has(c))))
}
/** The campaigns players know of that a party member plays in (its own list, or the campaign's members). */
export function partyCampaigns(p: Entry): Id[] {
  return Object.values(db().entries).filter(c => c.type === 'campaign' && c.visibility === 'known'
    && (((p.fields.campaigns as Id[] | undefined) ?? []).includes(c.id) || ((c.fields.members as Id[] | undefined) ?? []).includes(p.id))).map(c => c.id)
}
/** A player's characters the GM took out of campaigns: their id → campaign → when (none when there are none). */
export function removalsOf(p: PlayerShare): Record<Id, Removals> | undefined {
  const out = Object.fromEntries(Object.entries(p.characters).filter(([, c]) => c.removed && Object.keys(c.removed).length).map(([their, c]) => [their, { ...c.removed }]))
  return Object.keys(out).length ? out : undefined
}

// ---------- sending changes as they're made ----------

/** What auto-send did last, for the Live button. */
export const autoSend = reactive({ sent: '', error: '', busy: false })
/** How long after the last saved change auto-send waits, so a burst of edits goes out once. */
const AUTO_DELAY = 5000
let autoTimer: number | undefined
let sending = false
/** Whether a publish would change anything for the players. */
export const hasChanges = (p: PublishPlan) => !!(p.added.length || p.changed.length || p.removed.length || p.worldChanged.length)

/** Send what players don't have yet to the live session (nothing happens when nothing they see changed). */
export async function sendChanges() {
  if (!desktop?.live || !live.host.hosting || sending || state.copyOf) return
  sending = true
  autoSend.busy = true
  try {
    const p = await planPublish('live')
    if (p.previous && p.previous === live.host.published && !hasChanges(p)) return
    // the player copies on this computer get it too (playerCopy.ts)
    const here = (await desktop.publish.copies().catch(() => [])).length ? ['here' as const] : []
    await publish(p, undefined, ['live', ...here])
    live.host = await desktop.live.hostStatus()
    autoSend.sent = p.pub.published
    autoSend.error = ''
  } catch (e) {
    autoSend.error = (e as Error).message
  } finally { sending = false; autoSend.busy = false }
}
// Every save while hosting with auto-send on starts the wait again (a send's own save doesn't count).
watch(() => state.savedAt, () => {
  if (sending || !live.host.hosting || !state.db?.meta.sharing?.autoSend || state.db.follow || state.copyOf) return
  clearTimeout(autoTimer)
  autoTimer = window.setTimeout(sendChanges, AUTO_DELAY)
}, { flush: 'sync' })
