// Drag and drop for a finger. A touchscreen WebView never fires the HTML5 drag events, so a press-and-hold on a
// `draggable` element sends the same events (dragstart, dragenter, dragover, dragleave, drop, dragend) from here, to
// the handlers the desktop drag already uses. Moving before the hold ends is a scroll as usual; once the drag has
// started the page doesn't scroll, except toward an edge the finger nears.
// A mouse and the real HTML5 drag are untouched, and so are file drops from outside the window.

const HOLD_MS = 350
/** More movement than this during the hold is a scroll, not a drag. */
const SLOP = 8
const EDGE = 40
/** The finger must have travelled this far before the edges scroll (a drag that starts near an edge stays put). */
const TRAVEL = 16

type Pt = { x: number; y: number }
const point = (t: Touch): Pt => ({ x: t.clientX, y: t.clientY })

function fire(type: string, el: Element | null, at: Pt, related: Element | null = null) {
  if (!el) return false
  const ev = new DragEvent(type, { bubbles: true, cancelable: true, composed: true, clientX: at.x, clientY: at.y, relatedTarget: related })
  return el.dispatchEvent(ev) === false // true: a handler called preventDefault (a drop is accepted here)
}

/** The nearest ancestor that scrolls (or the page), for the edge scroll. */
function scroller(el: Element | null): Element {
  for (let e = el; e && e !== document.body; e = e.parentElement) {
    const o = getComputedStyle(e).overflowY
    if ((o === 'auto' || o === 'scroll') && e.scrollHeight > e.clientHeight) return e
  }
  return document.scrollingElement ?? document.documentElement
}

export function startTouchDrag() {
  if (!matchMedia('(pointer: coarse)').matches) return
  let timer: number | undefined
  let src: HTMLElement | null = null
  let start: Pt = { x: 0, y: 0 }
  let at: Pt = { x: 0, y: 0 }
  let dragging = false
  let over: Element | null = null
  let accepted = false
  let ghost: HTMLElement | null = null
  let raf = 0
  let travelled = false

  const cancelHold = () => { clearTimeout(timer); timer = undefined }
  const stopClick = (ev: Event) => { ev.stopPropagation(); ev.preventDefault() }

  function begin() {
    if (!src) return
    dragging = true
    // dragstart first: a handler that can't drag this (a locked sheet) doesn't call preventDefault, so it goes ahead
    if (src.getAttribute('draggable') !== 'true') { dragging = false; return }
    fire('dragstart', src, at)
    ghost = document.createElement('div')
    ghost.className = 'touch-ghost'
    ghost.textContent = (src.textContent ?? '').trim().replace(/\s+/g, ' ').slice(0, 40)
    document.body.append(ghost)
    place()
    document.documentElement.classList.add('touch-dragging')
    navigator.vibrate?.(15)
    raf = requestAnimationFrame(tick)
  }
  const place = () => { if (ghost) ghost.style.transform = `translate(${at.x + 12}px, ${at.y - 36}px)` }

  /** Move the drag to the element under the finger: enter and leave it, and say where we are over it. */
  function track() {
    const now = document.elementFromPoint(at.x, at.y)
    if (now !== over) {
      if (over) fire('dragleave', over, at, now)
      if (now) fire('dragenter', now, at, over)
      over = now
    }
    accepted = over ? fire('dragover', over, at) : false
  }
  function tick() {
    if (!dragging) return
    const sc = scroller(over)
    const root = sc === document.scrollingElement || sc === document.documentElement
    // under the top bar, which stays in place
    const bar = document.querySelector('.topbar')?.getBoundingClientRect().bottom ?? 0
    const top = root ? bar : sc.getBoundingClientRect().top, bottom = root ? innerHeight : sc.getBoundingClientRect().bottom
    if (!travelled) { /* not yet */ }
    else if (at.y < top + EDGE) { sc.scrollTop -= 9; track() }
    else if (at.y > bottom - EDGE) { sc.scrollTop += 9; track() }
    raf = requestAnimationFrame(tick)
  }
  function finish(drop: boolean) {
    cancelAnimationFrame(raf)
    if (drop && accepted && over) fire('drop', over, at)
    else if (over) fire('dragleave', over, at, null)
    if (src) fire('dragend', src, at)
    ghost?.remove(); ghost = null
    document.documentElement.classList.remove('touch-dragging')
    over = null; accepted = false; dragging = false; src = null; travelled = false
    // lifting the finger after a hold must not also count as a tap on what was under it
    window.addEventListener('click', stopClick, true)
    setTimeout(() => window.removeEventListener('click', stopClick, true), 400)
  }

  document.addEventListener('touchstart', ev => {
    if (dragging || ev.touches.length !== 1) { cancelHold(); return }
    const t = ev.target as Element | null
    if (!t || t.closest('input, textarea, select, [contenteditable="true"], .no-touch-drag')) return
    const el = t.closest<HTMLElement>('[draggable="true"]')
    if (!el) return
    src = el
    start = at = point(ev.touches[0])
    cancelHold()
    timer = window.setTimeout(begin, HOLD_MS)
  }, { passive: true })

  document.addEventListener('touchmove', ev => {
    const p = point(ev.touches[0])
    if (!dragging) {
      if (timer != null && Math.hypot(p.x - start.x, p.y - start.y) > SLOP) { cancelHold(); src = null }
      return
    }
    ev.preventDefault() // no scrolling while a line is held
    at = p
    if (Math.hypot(p.x - start.x, p.y - start.y) > TRAVEL) travelled = true
    place(); track()
  }, { passive: false })

  const end = (drop: boolean) => () => { cancelHold(); if (dragging) finish(drop); else src = null }
  document.addEventListener('touchend', end(true))
  document.addEventListener('touchcancel', end(false))
  // a long press would otherwise open the system's text-selection or context menu over the drag
  document.addEventListener('contextmenu', ev => { if (dragging || timer != null || (ev.target as Element).closest?.('[draggable="true"]')) ev.preventDefault() })
}
