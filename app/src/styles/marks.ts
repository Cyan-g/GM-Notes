// The decorative styles' mark (Wax & Ribbon's bookmark ribbon, styles/base.css "mark") goes on one card per page: the
// first in the page's content, as it shows: the top-left one (a side column first in the page's order but shown on the
// right, the spellbook's, doesn't take it). On every card it stacked up in side columns and covered header links
// ("Atlas →"). The first card is found again whenever the page changes, at most once a frame.

const CARDS = '.card, .item-card, .spell-card, .start-card'
let queued = false

function mark() {
  queued = false
  const main = document.querySelector('main.main') ?? document.body
  // the first few in the page's order: the top-left one is among them (rows of cards further down can't be)
  let first: Element | undefined, best = [Infinity, Infinity]
  // (not a card in a pop-up: the page's own)
  for (const el of [...main.querySelectorAll(CARDS)].filter(x => !x.closest('.modal-back')).slice(0, 12)) {
    const r = el.getBoundingClientRect()
    if (!r.width) continue
    const at = [Math.round(r.top), r.left]
    if (at[0] < best[0] || (at[0] === best[0] && at[1] < best[1])) { first = el; best = at }
  }
  for (const el of document.querySelectorAll('.fx-marked')) if (el !== first) el.classList.remove('fx-marked')
  first?.classList.add('fx-marked')
}

export function startMarks() {
  new MutationObserver(() => {
    if (queued) return
    queued = true
    requestAnimationFrame(mark)
  }).observe(document.body, { childList: true, subtree: true })
}
