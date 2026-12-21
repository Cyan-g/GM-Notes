// How the TaleSpire panel reaches the GM Notes it's shown from: the key it was opened with (the Symbiote's address has
// `?k=`), the read-only world over HTTP with that key, and the "changed" events that say a save happened.
import { HttpBackend } from '../storage/backend'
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
