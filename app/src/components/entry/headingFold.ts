// Folding an entry's text (its page, the journal, notes, pop-ups) at its headings in read mode, as Obsidian does: an
// arrow by each heading folds away what follows up to the next heading of the same or a higher level (h2 folds its h3s,
// not the next h2); a heading with nothing under it has no arrow. Folds are kept while the app runs, per text (`key`: the entry and the part of its text) and heading (its words and which of that
// name it is), and are never saved to the world. Only headings at the text's top level fold, not those inside a box.
// Works on the rendered DOM (MarkdownView), after each render.
import { renderInline } from '../../text/markdown'

const folds = new Map<string, Set<string>>()
/** A heading's name among a text's folds: its words as read, and which of that name it is. */
const name = (words: string, n: number) => `${words}#${n}`
/** The same from its markdown (the text being written shares the folds: edit/live). */
export function foldName(md: string, n: number) {
  if (!/[*_`~[\]+\\&<]/.test(md)) return name(md, n)
  const el = document.createElement('template')
  el.innerHTML = renderInline(md)
  return name((el.content.textContent ?? '').trim(), n)
}
/** A text's folded headings by name, and putting them. */
export const foldsOf = (key: string): ReadonlySet<string> => folds.get(key) ?? new Set()
export const keepFolds = (key: string, set: Set<string>) => { if (set.size) folds.set(key, set); else folds.delete(key) }
const levelOf = (el: Element) => Number(/^H([1-6])$/.exec(el.tagName)?.[1] ?? 0)

/** Give each heading its arrow (once) and hide what folded headings hold. */
export function foldHeadings(root: HTMLElement, key: string) {
  const seen = new Map<string, number>()
  for (const h of [...root.children].filter(levelOf) as HTMLElement[]) {
    if (!h.dataset.fold) {
      const words = (h.textContent ?? '').trim()  // before the arrow and the "…" go in
      const n = seen.get(words) ?? 0
      seen.set(words, n + 1)
      h.dataset.fold = name(words, n)
      const b = document.createElement('button')
      b.type = 'button'
      b.className = 'md-fold'
      h.prepend(b)
      // "…" after a folded heading's words: an empty span drawn by CSS (themes use a heading's own ::after, and the
      // "On this page" outline reads the heading's text)
      const more = document.createElement('span')
      more.className = 'md-fold-more'
      h.append(more)
    } else seen.set(h.dataset.fold.replace(/#\d+$/, ''), Number(h.dataset.fold.match(/#(\d+)$/)?.[1] ?? 0) + 1)
  }
  apply(root, key)
}

function apply(root: HTMLElement, key: string) {
  const set = folds.get(key)
  let hiding = 0
  for (const el of [...root.children] as HTMLElement[]) {
    const lvl = levelOf(el)
    if (lvl && hiding && lvl <= hiding) hiding = 0
    el.classList.toggle('md-fold-hidden', !!hiding)
    if (!lvl) continue
    const shut = !!set?.has(el.dataset.fold ?? '')
    el.classList.toggle('md-folded', shut)
    const b = el.querySelector<HTMLButtonElement>(':scope > .md-fold')
    const next = el.nextElementSibling, nextLvl = next ? levelOf(next) : 1
    if (b) b.hidden = !!nextLvl && nextLvl <= lvl // nothing under it
    if (b) { b.setAttribute('aria-expanded', String(!shut)); b.title = shut ? 'Unfold this section' : 'Fold this section' }
    if (shut && !hiding) hiding = lvl
  }
}

/** A click on a heading's arrow: its section folded or unfolded. True when the click was one. */
export function foldClick(root: HTMLElement, key: string, target: EventTarget | null): boolean {
  const b = (target as Element | null)?.closest?.('.md-fold')
  const h = b?.parentElement
  if (!b || !h?.dataset.fold || h.parentElement !== root) return false
  const set = folds.get(key) ?? new Set<string>()
  if (set.has(h.dataset.fold)) set.delete(h.dataset.fold); else set.add(h.dataset.fold)
  if (set.size) folds.set(key, set); else folds.delete(key)
  apply(root, key)
  return true
}

/** Unfold whatever hides this heading (the "On this page" outline jumping to it). */
export function unfoldTo(el: HTMLElement) {
  const root = el.parentElement, key = root?.dataset.foldKey
  if (!root || !key || !el.classList.contains('md-fold-hidden')) return
  const set = folds.get(key)
  let below = levelOf(el) || 7
  for (let x = el.previousElementSibling as HTMLElement | null; x && below > 1; x = x.previousElementSibling as HTMLElement | null) {
    const lvl = levelOf(x)
    if (!lvl || lvl >= below) continue
    set?.delete(x.dataset.fold ?? '')
    below = lvl
  }
  if (set && !set.size) folds.delete(key)
  apply(root, key)
}
