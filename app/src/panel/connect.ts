// How the TaleSpire panel reaches the GM Notes it's shown from: the key it was opened with (the Symbiote's address has
// `?k=`), the world over HTTP with that key (read-only; a player's panel sends its character's changes to GM Notes,
// which saves them), and the "changed" events that say a save happened.
import { HttpBackend, type Changes } from '../storage/backend'
import type { Database, Entry, Id } from '../model/types'
import { HttpStorage, type HttpOptions } from '../storage/storage'

const KEY = 'gmn-panel-key'
/** The panel's key: from the address the first time, then kept for this page's reloads. */
function key(): string {
  const k = new URLSearchParams(location.search).get('k')
  if (k) { try { sessionStorage.setItem(KEY, k) } catch { /* kept in the address only */ } return k }
  try { return sessionStorage.getItem(KEY) ?? '' } catch { return '' }
}

/** Read-only, with the key on every request. */
export function panelOptions(): HttpOptions {
  const k = key()
  return { readOnly: true, label: 'TaleSpire panel (read-only)', headers: k ? { 'x-gmn-key': k } : undefined }
}
export const panelBackend = () => new HttpBackend(panelOptions())

/**
 * A player's panel: the world read as above; a save sends only their character (`own`) to GM Notes (POST
 * /panel/save), with the character as the panel had it before (`base`: as loaded, then as last sent), so GM Notes
 * takes only what changed here. Anything else changed here isn't sent (the panel shows it read-only), and no backups
 * are made from here.
 */
export class PlayerPanelBackend extends HttpBackend {
  override readonly readOnly = false
  readonly noBackups = true
  private before: string
  /** `loaded`: the character as the world loaded. */
  constructor(private readonly own: string, loaded: Entry) { super(panelOptions()); this.before = JSON.stringify(loaded) }
  override async save(c: Changes) {
    const entry = c.upsert.find((e: Entry) => e.id === this.own)
    if (!entry) return c.rev
    const sent = JSON.stringify(entry)
    const r = await fetch('/panel/save', { method: 'POST', headers: { 'content-type': 'application/json', ...panelOptions().headers }, body: `{"entry":${sent},"base":${this.before}}` })
    if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error ?? `GM Notes didn't take the change (${r.status}).`)
    this.before = sent
    return c.rev
  }
  override async copyTo() {}
  override async restore() {}
}
/**
 * The GM's panel: the world read as above; a save sends only the fight to GM Notes (POST /panel/save): the tracker and
 * the party characters in it that changed (their HP and conditions are on their sheets), each with how the panel had
 * it before, so GM Notes takes only what changed here. No backups are made from here.
 */
export class FightPanelBackend extends HttpBackend {
  override readonly readOnly = false
  readonly noBackups = true
  private before: string
  private entries = new Map<Id, string>()
  /** `d`: the world as it loaded. */
  constructor(d: Database) {
    super(panelOptions())
    this.before = JSON.stringify(d.tracker ?? { round: 0, turn: -1, combatants: [] })
    for (const c of d.tracker?.combatants ?? []) { const e = c.entry ? d.entries[c.entry] : undefined; if (e?.type === 'pc') this.entries.set(e.id, JSON.stringify(e)) }
  }
  override async save(c: Changes) {
    const tracker = c.play?.tracker
    // (only the fight's party characters: anything else changed here isn't sent)
    const changed = c.upsert.filter((e: Entry) => this.entries.has(e.id)).map(e => [e.id, JSON.stringify(e)] as const)
    if (!tracker && !changed.length) return c.rev
    const sent = tracker ? JSON.stringify(tracker) : this.before
    const body = `{"tracker":${sent},"base":${this.before},"entries":[${changed.map(([id, e]) => `{"entry":${e},"base":${this.entries.get(id)}}`).join(',')}]}`
    const r = await fetch('/panel/save', { method: 'POST', headers: { 'content-type': 'application/json', ...panelOptions().headers }, body })
    if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error ?? `GM Notes didn't take the change (${r.status}).`)
    this.before = sent
    for (const [id, e] of changed) this.entries.set(id, e)
    return c.rev
  }
  override async copyTo() {}
  override async restore() {}
}
export const panelStorage = () => new HttpStorage(panelOptions())

/**
 * Calls `onChanged` after every save in GM Notes (an event stream from its panel server). Where there is none (the dev
 * server) it tries again now and then, quietly. Returns a function that stops it.
 */
export function watchChanges(onChanged: () => void): () => void {
  let es: EventSource | null = null, timer: ReturnType<typeof setTimeout> | undefined, stopped = false
  const connect = () => {
    if (stopped) return
    es = new EventSource('/events')
    es.addEventListener('changed', () => onChanged())
    es.onerror = () => { es?.close(); es = null; timer = setTimeout(connect, 10_000) }
  }
  connect()
  return () => { stopped = true; clearTimeout(timer); es?.close() }
}
