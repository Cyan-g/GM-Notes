// Music links in a text (++…++, text/markdown.ts draws them as a.ml), wherever it's shown: with a Watch2Gether key set a
// click plays the link in the room, and a right click offers its playlist; without one they're plain web links. In
// player mode they're plain links too: the room is the GM's.
import { playerMode } from '../data/store'
import type { MusicLink } from '../model/types'
import { busy, isBusy } from './busy'
import { openContextMenu } from './contextMenu'
import { loadW2g, playInRoom, w2gOn } from './w2g'

/** One at a time: a second click while the room is being told would start it twice. */
export const sendMusic = (l: MusicLink, queue = false) => { if (!isBusy('w2g')) void busy('w2g', 'Telling Watch2Gether', () => playInRoom(l, queue)) }

function musicOf(ev: Event) {
  const a = (ev.target as Element | null)?.closest?.('a.ml') as HTMLAnchorElement | null
  return a && w2gOn.value && !playerMode.value ? { a, l: { url: a.href, name: a.textContent?.trim() } } : null
}
function onClick(ev: MouseEvent) {
  const m = ev.ctrlKey || ev.metaKey || ev.shiftKey ? null : musicOf(ev) // (Ctrl+click opens the page itself)
  if (!m) return
  ev.preventDefault()
  sendMusic(m.l)
}
function onMenu(ev: MouseEvent) {
  const m = musicOf(ev)
  if (!m) return
  openContextMenu(ev, [
    { label: 'Play in the room now', action: () => sendMusic(m.l) },
    { label: "Add to the room's playlist", action: () => sendMusic(m.l, true) },
    { label: 'Open the link', hint: 'Ctrl+click', action: () => { window.open(m.a.href, '_blank') } },
  ])
}
export function catchMusicLinks() {
  void loadW2g()
  document.addEventListener('click', onClick)
  document.addEventListener('contextmenu', onMenu)
}
