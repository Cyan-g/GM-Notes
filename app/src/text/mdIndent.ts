// Indented lines (a tab or 4 spaces in, as Tab writes them) shown indented, instead of markdown's grey code block: what's
// on them is read as text as usual (a list, a heading, a paragraph), inside a box moved one step right per level.
// Fenced code (```) still shows as code. A line indented further than the one above starts its own indented block
// (markdown would carry it on as the same paragraph). A markdown-it plugin: md.use(indentBlocks).
import type { MarkdownIt, StateBlock } from 'markdown-it'

function indentRule(state: StateBlock, startLine: number, endLine: number, silent: boolean): boolean {
  if (state.sCount[startLine] - state.blkIndent < 4) return false
  // the lines indented that far (blank lines between them too, not after them)
  let last = startLine + 1, next = last
  while (next < endLine) {
    if (state.isEmpty(next)) { next++; continue }
    if (state.sCount[next] - state.blkIndent < 4) break
    last = ++next
  }
  if (silent) return true
  const oldIndent = state.blkIndent, oldMax = state.lineMax
  const open = state.push('indent_open', 'div', 1)
  open.attrSet('class', 'md-indent')
  open.map = [startLine, last]
  open.block = true
  state.blkIndent += 4
  state.lineMax = last
  state.md.block.tokenize(state, startLine, last)
  state.blkIndent = oldIndent
  state.lineMax = oldMax
  state.push('indent_close', 'div', -1).block = true
  state.line = last
  return true
}

type BlockRule = (state: StateBlock, startLine: number, endLine: number, silent: boolean) => boolean

export function indentBlocks(md: MarkdownIt) {
  md.block.ruler.at('code', indentRule)
  // markdown-it's own paragraph rule, ended before the first line indented a step further (the ruler keeps its rules in
  // __rules__, not in its types)
  const rules = (md.block.ruler as unknown as { __rules__: { name: string; fn: BlockRule }[] }).__rules__
  const paragraph = rules.find(r => r.name === 'paragraph')!.fn
  md.block.ruler.at('paragraph', (state, startLine, endLine, silent) => {
    let end = startLine + 1
    while (end < endLine && !state.isEmpty(end) && state.sCount[end] - state.blkIndent < 4) end++
    return paragraph(state, startLine, end < endLine && !state.isEmpty(end) ? end : endLine, silent)
  })
}
