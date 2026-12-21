// Pictures and attached files in the data folder go through this interface, so the pages don't care whether
// they run in the desktop app (desktop.ts) or over HTTP (below: the dev server). The world itself is in the database
// (backend.ts).

export interface Storage {
  readonly label: string
  readBlob(path: string): Promise<Blob | null>
  writeBlob(path: string, blob: Blob): Promise<void>
  list(dir: string): Promise<string[]>
  /** Files' sizes and change times (null: not there), where the storage can tell without reading them. */
  stats?(paths: string[]): Promise<({ size: number; mtime: number } | null)[]>
  remove(path: string): Promise<void>
  /** A URL an <img> can show. */
  fileUrl(path: string): Promise<string | null>
  /** A URL of the picture scaled down to about `width` pixels, for small tiles (the picture itself where there are no previews). */
  previewUrl?(path: string, width: number): Promise<string | null>
  /** The whole picture or file, for opening it large: on a phone's light copy fetched from the computer first, when
   * only a preview is here (null: it couldn't be had). Elsewhere the same as fileUrl. */
  fullUrl?(path: string): Promise<string | null>
}

// ---------- over HTTP (electron/dbHttp.cjs) ----------

/** How a page reaches a world over HTTP: whether it may change anything, its name, and headers for every request. */
export interface HttpOptions {
  readOnly: boolean
  label: string
  headers?: Record<string, string>
}

/**
 * The dev server (npm run dev). It reads the live data folder, so it's read-only unless the address has `?write`:
 * a stray reload of a test tab must never save over edits made in the real app.
 */
export function devServer(): HttpOptions {
  const readOnly = !new URLSearchParams(location.search).has('write')
  return { readOnly, label: readOnly ? 'dev server (read-only)' : 'dev server' }
}

/** Pictures and files over HTTP (GET a file or a folder's listing; PUT and DELETE unless read-only). */
export class HttpStorage implements Storage {
  readonly label: string
  constructor(private readonly opts: HttpOptions = devServer(), private readonly base = '/__data/') { this.label = opts.label }
  private enc(p: string) { return this.base + p.split('/').map(encodeURIComponent).join('/') }

  async readBlob(path: string) {
    const r = await fetch(this.enc(path), { cache: 'no-store', headers: this.opts.headers })
    return r.ok ? r.blob() : null
  }
  async writeBlob(path: string, blob: Blob) {
    if (this.opts.readOnly) return
    const r = await fetch(this.enc(path), { method: 'PUT', body: blob, headers: this.opts.headers })
    if (!r.ok) throw new Error(`Saving ${path} failed (${r.status})`)
  }
  async list(dir: string) {
    const r = await fetch(this.enc(dir.replace(/\/?$/, '/')), { cache: 'no-store', headers: this.opts.headers })
    return r.ok ? (await r.json()) as string[] : []
  }
  async remove(path: string) { if (this.opts.readOnly) return; await fetch(this.enc(path), { method: 'DELETE', headers: this.opts.headers }) }
  async fileUrl(path: string) { return this.enc(path) }
}
