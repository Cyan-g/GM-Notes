// Watch2Gether (w2g.tv), set up by the GM in the settings: starting or queueing a music link in the GM's room, shared by
// the desktop (electron/main.cjs) and the Android app (src/android/bridge.ts).
//
// The account's key stays with the app (its own config on this computer, never the world's data) and is never handed
// back to the pages; they only learn whether there is one. The calls are the ones Watch2Gether documents
// (community.w2g.tv/t/watch2gether-api-documentation/133767): make a room, play a link now, add links to the playlist.
// Pausing, looping and the volume aren't among them.

export const W2G_API = 'https://api.w2g.tv'
export const W2G_ROOMS = 'https://w2g.tv/rooms/'
const ROOM = /^[A-Za-z0-9_-]{6,100}$/

/** The room's id in what the user pasted (its link in any of Watch2Gether's forms, or the id alone); null: none in it. */
export function roomId(text) {
  const s = String(text ?? '').trim()
  if (ROOM.test(s)) return s
  let u
  try { u = new URL(/^https?:\/\//i.test(s) ? s : `https://${s}`) } catch { return null }
  if (!/(^|\.)(w2g\.tv|watch2gether\.com)$/i.test(u.hostname)) return null
  const id = u.searchParams.get('room_id') ?? u.searchParams.get('r') ?? u.pathname.match(/\/rooms\/([^/]+)/)?.[1] ?? ''
  return ROOM.test(id) ? id : null
}

/**
 * @param {{ load: () => { key?: string, room?: string }, save: (c: { key?: string, room?: string }) => unknown,
 *   post: (url: string, body: unknown) => Promise<{ status: number, data: unknown }>, api?: string }} hooks
 *   load/save: the key and the room kept by the app; post: send JSON and get the answer's status and JSON.
 */
export function createW2g({ load, save, post, api = W2G_API }) {
  const status = () => { const c = load(); return { key: !!c.key, room: c.room ? W2G_ROOMS + c.room : '' } }

  async function call(path, body) {
    const { key } = load()
    if (!key) throw new Error('No Watch2Gether key is set (Settings → Watch2Gether).')
    let r
    try { r = await post(api + path, { w2g_api_key: key, ...body }) } catch { throw new Error("Watch2Gether can't be reached. Check the internet connection.") }
    if (r.status >= 200 && r.status < 300) return r.data
    if (r.status === 404) throw new Error("Watch2Gether doesn't know this room (temporary rooms are deleted after a day or so). Set another one in Settings → Watch2Gether.")
    if (r.status === 401 || r.status === 403) throw new Error('Watch2Gether refused. Check the key, and that your account is a member of the room.')
    throw new Error(`Watch2Gether answered with an error (${r.status}).`)
  }

  /** Make a room (with a link already in it) and keep it as the one to play in. */
  async function newRoom(url) {
    const id = (await call('/rooms/create.json', url ? { share: url } : {}))?.streamkey
    if (!ROOM.test(String(id ?? ''))) throw new Error("Watch2Gether didn't say which room it made.")
    await save({ ...load(), room: id })
    return status()
  }

  return {
    status,
    /** Change what's given: the key ('' forgets it), the room's link ('' forgets it). */
    async set({ key, room } = {}) {
      const c = { ...load() }
      if (key != null) { if (key.trim()) c.key = key.trim(); else delete c.key }
      if (room != null) {
        const id = roomId(room)
        if (room.trim() && !id) throw new Error("That isn't a Watch2Gether room's link.")
        if (id) c.room = id; else delete c.room
      }
      await save(c)
      return status()
    },
    newRoom,
    /** Play a link in the room now, or put it at the end of its playlist (`queue`). Without a room one is made:
     * `made` says so. */
    async play({ url, title, queue }) {
      if (!/^https?:\/\//i.test(String(url))) throw new Error("That isn't a web link.")
      const { room } = load()
      if (!room) return { ...(await newRoom(url)), made: true }
      if (queue) await call(`/rooms/${room}/playlists/current/playlist_items/sync_update`, { add_items: [{ url, title: title || url }] })
      else await call(`/rooms/${room}/sync_update`, { item_url: url })
      return { ...status(), made: false }
    },
  }
}
