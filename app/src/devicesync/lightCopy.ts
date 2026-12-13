// A phone paired with a computer keeps a light copy of the world: every entry, but pictures as previews (about 640 px)
// and attached files (PDFs) not at all until opened. The full picture or file then comes from the computer and stays.
// Maps are always kept whole (they're zoomed into at the table), and so are small pictures. "Keep everything on this
// phone" (per world, on this phone only) turns it off. A paired phone also thins its backups faster: the computer has
// them; not while changes made here have waited more than an hour to reach it (it's away), as they're only here then.
// Used by the phone's storage (android/bridge.ts), its sync (devices.ts), the saving (store.ts) and My devices.

/** How wide the light copy's preview of a picture is. */
export const LIGHT_W = 640
/** Pictures smaller than this are kept whole: a preview would save next to nothing. */
const SMALL = 200_000

/** Whether the open world's backups are thinned the light way now (devices.ts sets it: a phone, paired, not "keep
 * everything", and nothing made here waiting long for the computer). */
export const lightState = { on: () => false }
/** How long changes made here may wait for the computer before the backups are kept in full again. */
export const WAIT_MS = 3600e3

const KEY = (worldId: string) => `gm-notes.keep-everything.${worldId}`
/** "Keep everything on this phone" for a world (this phone only, not synced). */
export function keepsEverything(worldId: string | undefined | null) {
  if (!worldId) return false
  try { return localStorage.getItem(KEY(worldId)) === '1' } catch { return false }
}
export function setKeepEverything(worldId: string, on: boolean) {
  try { if (on) localStorage.setItem(KEY(worldId), '1'); else localStorage.removeItem(KEY(worldId)) } catch { /* private storage off */ }
}

/** Whether a picture or file arriving from the computer is kept light: a picture as a preview, a file not yet. */
export function keptLight(p: string, maps: Set<string>, worldId: string | undefined | null) {
  if (keepsEverything(worldId) || maps.has(p)) return false
  return p.startsWith('images/') || p.startsWith('files/')
}

/** The light preview of a picture (webp), or null when it should be kept whole: small already, or not a picture. */
export async function lightPreview(bytes: Uint8Array): Promise<Uint8Array | null> {
  if (bytes.length < SMALL) return null
  try {
    const full = await createImageBitmap(new Blob([bytes as BlobPart]))
    if (full.width <= LIGHT_W) { full.close(); return null }
    const small = await createImageBitmap(full, { resizeWidth: LIGHT_W, resizeHeight: Math.max(1, Math.round(full.height * LIGHT_W / full.width)), resizeQuality: 'medium' })
    full.close()
    const c = new OffscreenCanvas(small.width, small.height)
    c.getContext('2d')!.drawImage(small, 0, 0)
    small.close()
    const out = new Uint8Array(await (await c.convertToBlob({ type: 'image/webp', quality: 0.85 })).arrayBuffer())
    return out.length < bytes.length ? out : null
  } catch { return null }
}

/** The map pictures of a world's places: always kept whole. */
export function mapPictures(entries: Iterable<{ fields?: Record<string, unknown> }>) {
  const out = new Set<string>()
  for (const e of entries) { const m = e.fields?.map; if (typeof m === 'string' && m) out.add(m) }
  return out
}
