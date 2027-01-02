// Markdown rendering with [[id|label]] links, ++music links++ (world/musicLinks.ts), :::secret blocks, callout boxes (> [!note]), indented lines (mdIndent.ts)
// and images from the data folder.
// Text may hold HTML (a table, a <details>), but it comes from imported files and the GM's publishes too, so what's
// rendered is cleaned (DOMPurify): no scripts, event handlers (onerror=…), frames, forms or javascript: links.
import MarkdownIt from 'markdown-it'
import DOMPurify from 'dompurify'
import { get, hiddenFromPlayers, playerMode, state } from '../data/store'
import { hrefEntry } from '../app/router'
import { replaceSecrets, stripSecrets } from '../model/text'
import { entryByName } from '../entries/lookup'
import { indentBlocks } from './mdIndent'
import { linkName, musicAt } from '../world/musicLinks'

const md = new MarkdownIt({ html: true, linkify: true, breaks: true }).use(indentBlocks)

// [[id]] / [[id|label]] / [[id\|label]] (inside tables)
md.inline.ruler.before('link', 'wikilink', (state, silent) => {
  const src = state.src, pos = state.pos
  if (src.charCodeAt(pos) !== 0x5b || src.charCodeAt(pos + 1) !== 0x5b) return false
  let end = src.indexOf(']]', pos + 2)
  if (end < 0) return false
  // a link inside a link ([[polaris|[[Polaris|the raven queen]]]], once made by linking mentions): one link, with the
  // inner link's words
  const nested = (src.slice(pos + 2, end).match(/\[\[/g) ?? []).length
  for (let i = 0; i < nested; i++) { const next = src.indexOf(']]', end + 2); if (next < 0) break; end = next }
  if (!silent) {
    const inner = src.slice(pos + 2, end).replace(/\[\[[^\]|]*\\?\|/g, '').replace(/\[\[|\]\]/g, '')
    const [id, ...rest] = inner.split(/\\?\|/)
    // an id (as the [[ autocomplete writes it), else a name typed by hand
    const found = get(id.trim()) ?? entryByName(id)
    // in player mode an entry players don't know isn't a link (just its words)
    const e = hiddenFromPlayers(found) ? undefined : found
    const label = rest.join('|') || found?.name || id
    if (found && !e) {
      state.push('text', '', 0).content = label
    } else if (e) {
      const open = state.push('link_open', 'a', 1)
      open.attrSet('href', hrefEntry(e.id))
      open.attrSet('class', 'wl')
      state.push('text', '', 0).content = label
      state.push('link_close', 'a', -1)
    } else {
      const open = state.push('span_open', 'span', 1)
      open.attrSet('class', 'wl missing')
      open.attrSet('title', 'No entry with this id')
      state.push('text', '', 0).content = label
      state.push('span_close', 'span', -1)
    }
  }
  state.pos = end + 2
  return true
})

// ++https://…++ / ++https://…|Tavern++: a music link (app/musicClicks.ts plays it in the Watch2Gether room when one is set up)
md.inline.ruler.before('link', 'musiclink', (state, silent) => {
  const m = musicAt(state.src, state.pos)
  if (!m) return false
  if (!silent) {
    const open = state.push('link_open', 'a', 1)
    open.attrSet('href', m.link.url)
    open.attrSet('class', 'ml')
    open.attrSet('title', m.link.url)
    state.push('text', '', 0).content = linkName(m.link)
    state.push('link_close', 'a', -1)
  }
  state.pos += m.length
  return true
})

// Checklist items ("- [ ] open", "- [x] done") become checkboxes, numbered in order (see checklist.ts); they can be
// ticked only where the page passes `tasks: true`.
md.core.ruler.after('inline', 'tasks', st => {
  const env = st.env as { tasks?: boolean; taskN?: number }
  const toks = st.tokens
  for (let i = 2; i < toks.length; i++) {
    const t = toks[i]
    if (t.type !== 'inline' || toks[i - 1].type !== 'paragraph_open' || toks[i - 2].type !== 'list_item_open') continue
    const first = t.children?.[0]
    const m = first?.type === 'text' ? first.content.match(/^\[([ xX])\](\s+|$)/) : null
    if (!m || !first) continue
    const n = env.taskN = (env.taskN ?? -1) + 1
    first.content = first.content.slice(m[0].length)
    const box = new st.Token('html_inline', '', 0)
    const said = String(first.content ?? '').trim().replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!)
    box.content = `<input type="checkbox" class="task" data-task="${n}" aria-label="${said || 'Done'}"${m[1] === ' ' ? '' : ' checked'}${env.tasks ? '' : ' disabled'}>`
    t.children!.unshift(box)
    toks[i - 2].attrJoin('class', 'task-item')
    if (m[1] !== ' ') toks[i - 2].attrJoin('class', 'done')
  }
})

// Images and files inside the data folder are resolved after rendering (see MarkdownView).
// a table in a text: in a frame that scrolls sideways when it's wider than the text, so the table itself can take the
// text's full width like the app's own tables (on its own, each was as wide as its content: 125 to 800 px)
md.renderer.rules.table_open = (tokens, idx, opts, _env, self) => `<div class="md-table">${self.renderToken(tokens, idx, opts)}`
md.renderer.rules.table_close = (tokens, idx, opts, _env, self) => `${self.renderToken(tokens, idx, opts)}</div>`
const defaultImage = md.renderer.rules.image!
md.renderer.rules.image = (tokens, idx, opts, env, self) => {
  const t = tokens[idx]
  const src = String(t.attrGet('src') ?? '')
  if (/^(images|files)\//.test(src)) {
    t.attrSet('data-path', decodeURI(src))
    t.attrSet('src', '')
    t.attrSet('loading', 'lazy')
  }
  return defaultImage(tokens, idx, opts, env, self)
}
const defaultLink = md.renderer.rules.link_open ?? ((tokens, idx, opts, _env, self) => self.renderToken(tokens, idx, opts))
md.renderer.rules.link_open = (tokens, idx, opts, env, self) => {
  const t = tokens[idx]
  const href = String(t.attrGet('href') ?? '')
  if (/^files\//.test(href)) { t.attrSet('data-path', decodeURI(href)); t.attrSet('href', '#'); t.attrSet('class', 'file') }
  else if (/^https?:/.test(href)) t.attrSet('target', '_blank')
  return defaultLink(tokens, idx, opts, env, self)
}

/**
 * Headings with nothing under them (the next heading is the same level or higher, or the text ends) aren't shown:
 * an outline started and not filled in yet ("-" placeholders count as nothing). The text keeps them. Code blocks are left alone.
 */
function dropEmptyHeadings(lines: string[], keepEnd = false): string[] {
  const level = (l: string) => l.match(/^(#{1,6})\s/)?.[1].length ?? 0
  const fence: boolean[] = []
  let inFence = false
  for (const l of lines) { if (/^\s*(```|~~~)/.test(l)) inFence = !inFence; fence.push(inFence) }
  // a lone "-" (an outline's placeholder, an empty bullet) counts as nothing and isn't shown
  const blank = (i: number) => !fence[i] && /^\s*[-–—*]?\s*$/.test(lines[i])
  return lines.filter((l, i) => {
    const n = level(l)
    if (fence[i]) return true
    if (!n) return !(l.trim() && blank(i))
    let j = i + 1
    while (j < lines.length && blank(j)) j++
    if (j >= lines.length) return keepEnd
    const next = fence[j] ? 0 : level(lines[j])
    return !(next && next <= n)
  })
}

/** Turn callout boxes ("> [!tip] Title", foldable with + or -) and :::secret blocks into HTML before parsing. */
function preprocess(src: string, keepEnd = false, allHeadings = false): string {
  // Player mode never shows GM-only text.
  src = replaceSecrets(src, inner => playerMode.value ? '' : `<div class="secret"><span class="secret-tag">GM only</span>\n\n${inner}\n\n</div>\n`)
  // "- 24. August 892" is a date, not a list numbered from 24
  const months = state.db?.meta.calendar?.months.map(m => m.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')) ?? []
  if (months.length) src = src.replace(new RegExp(`^(\\s*(?:[-*+]\\s+)?)(\\d+)\\.(?=[ \\t]+(?:${months.join('|')})\\b)`, 'gm'), '$1$2\\.')
  const lines = allHeadings ? src.split('\n') : dropEmptyHeadings(src.split('\n'), keepEnd)
  const out: string[] = []
  for (let i = 0; i < lines.length; i++) {
    const m = lines[i].match(/^>\s*\[!([\w-]+)\]([+-]?)\s*(.*)$/)
    if (!m) { out.push(lines[i]); continue }
    const body: string[] = []
    let j = i + 1
    while (j < lines.length && lines[j].startsWith('>')) { body.push(lines[j].replace(/^>\s?/, '')); j++ }
    const kind = m[1].toLowerCase(), title = m[3] || kind[0].toUpperCase() + kind.slice(1)
    const tag = m[2] ? 'details' : 'div'
    const head = m[2] ? `<summary>${md.renderInline(title)}</summary>` : `<div class="callout-title">${md.renderInline(title)}</div>`
    out.push(`<${tag} class="callout callout-${kind}"${m[2] === '+' ? ' open' : ''}>${head}\n\n${body.join('\n')}\n\n</${tag}>`)
    i = j - 1
  }
  return out.join('\n')
}

/** Rendered HTML without anything that runs code; links may still open in a new window (target), pictures load lazily. */
const clean = (html: string) => DOMPurify.sanitize(html, { ADD_ATTR: ['target', 'loading'], FORBID_TAGS: ['style', 'form', 'button', 'textarea', 'select'] })
/** `allHeadings`: headings with nothing under them are shown too (the editor's preview: a template's outline). */
export const renderMarkdown = (src: string, opts: { tasks?: boolean; keepEnd?: boolean; allHeadings?: boolean } = {}) => clean(md.render(preprocess(src || '', !!opts.keepEnd, !!opts.allHeadings), { tasks: !!opts.tasks }))
/** One line of text: a GM-only block in it (a field's :::secret) is left out, it shows only as a block on the page. */
export const renderInline = (src: string) => clean(md.renderInline(stripSecrets(src || '').trim()))
