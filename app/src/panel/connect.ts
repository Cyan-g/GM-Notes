// How the TaleSpire panel reaches the GM Notes it's shown from: the key it was opened with (the Symbiote's address has
// `?k=`), the world over HTTP with that key (read-only; a player's panel sends its character's changes to GM Notes,
// which saves them), and the "changed" events that say a save happened.
import { HttpBackend, type Changes } from '../storage/backend'
import type { Entry } from '../model/types'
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
