// The decorative styles' mark (Wax & Ribbon's bookmark ribbon, styles/base.css "mark") goes on one card per page: the
// first in the page's content. On every card it stacked up in side columns and covered header links ("Atlas →").
// The first card is found again whenever the page changes, at most once a frame.

const CARDS = '.card, .item-card, .spell-card, .start-card'
let queued = false

function mark() {
  queued = false
  const main = document.querySelector('main.main') ?? document.body
  const first = main.querySelector(CARDS)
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
