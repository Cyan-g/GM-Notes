// Watch2Gether as the window knows it (shared/w2g.js, in the main process or the phone's bridge): whether it's set up,
// and playing music links in the GM's room. Without a key (or in a browser) music links are plain links.
import { computed, reactive } from 'vue'
import { desktop } from '../storage/desktop'
import type { W2gStatus } from '../../shared/w2g'
import type { MusicLink } from '../model/types'
import { linkName } from '../world/musicLinks'
import { errorText } from './errors'
import { noteUndo } from './undoNote'

export const w2g = reactive({ status: null as W2gStatus | null })
/** Whether music links play in the Watch2Gether room. */
export const w2gOn = computed(() => !!w2g.status?.key)

let asked = false
/** The status, asked for once (setting it up keeps it current). */
export async function loadW2g() {
  if (asked || !desktop?.w2g) return
  asked = true
  try { w2g.status = await desktop.w2g.status() } catch { asked = false }
}
export const setW2g = async (c: { key?: string; room?: string }) => { w2g.status = await desktop!.w2g.set(c) }
export const newW2gRoom = async () => { w2g.status = await desktop!.w2g.newRoom() }

/** Play a link in the room now (or put it on its playlist), and say how it went. A room made for it is opened. */
export async function playInRoom(l: MusicLink, queue = false) {
  try {
    const { made, ...status } = await desktop!.w2g.play({ url: l.url, title: linkName(l), queue })
    w2g.status = status
    if (made) void desktop!.open(status.room)
    noteUndo(made ? `Made a Watch2Gether room with “${linkName(l)}”. Its link for your players is in Settings → Watch2Gether.`
      : `${queue ? 'Added to' : 'Playing in'} the Watch2Gether room: ${linkName(l)}`, undefined, made ? 15000 : 4000)
  } catch (e) { noteUndo(errorText(e)) }
}
