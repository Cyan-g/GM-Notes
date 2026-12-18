// Tab indents, the right-click menu's inserts and indented lines shown indented: npx jiti tests/textInsert.mjs
import assert from 'node:assert'
import MarkdownIt from 'markdown-it'
import { indentLines, headingAt, listAt, blockAt, secretAt, calloutAt } from '../src/text/textInsert.ts'
import { indentBlocks } from '../src/text/mdIndent.ts'

const apply = (v, ed) => v.slice(0, ed.from) + ed.text + v.slice(ed.to)

// Tab: the caret's line in, the caret along with it; Shift+Tab back out
let v = 'one\ntwo\nthree', ed = indentLines(v, 5, 5)
assert.equal(apply(v, ed), 'one\n\ttwo\nthree'); assert.deepEqual(ed.sel, [6, 6])
v = apply(v, ed); ed = indentLines(v, 6, 6, true)
assert.equal(apply(v, ed), 'one\ntwo\nthree'); assert.deepEqual(ed.sel, [5, 5])
// several lines: each in, empty ones left empty, a selection ending at a line's start leaves that line alone
v = 'a\n\nb\nc'; ed = indentLines(v, 0, 5)
assert.equal(apply(v, ed), '\ta\n\n\tb\nc'); assert.deepEqual(ed.sel, [1, 7])
// out: spaces too, nothing to take: no edit
assert.equal(apply('  x', indentLines('  x', 3, 3, true)), 'x')
assert.equal(indentLines('x', 0, 0, true), null)

// headings: set, changed, taken off again
assert.equal(apply('Title', headingAt('Title', 2, 2)), '## Title')
assert.equal(apply('## Title', headingAt('## Title', 4, 1)), '# Title')
assert.equal(apply('## Title', headingAt('## Title', 4, 2)), 'Title')
assert.equal(apply('a\n\nb', headingAt('a\n\nb', 2, 3)), 'a\n### \nb')

// lists and checklists: the caret's line, or every selected line
assert.equal(apply('milk', listAt('milk', 0, 0)), '- milk')
assert.equal(apply('- milk', listAt('- milk', 0, 0, true)), '- [ ] milk')
assert.equal(listAt('- milk', 0, 0), null)
assert.equal(listAt('- [ ] milk', 0, 0, true), null)
v = 'milk\n\n- eggs\n- [x] bread'; ed = listAt(v, 0, v.length, true)
assert.equal(apply(v, ed), '- [ ] milk\n\n- [ ] eggs\n- [x] bread'); assert.deepEqual(ed.sel, [0, ed.text.length])

// blocks on lines of their own, a blank line around them
assert.equal(apply('above\nbelow', blockAt('above\nbelow', 6, 6, '---')), 'above\n\n---\n\nbelow')
assert.equal(apply('', blockAt('', 0, 0, '---')), '---')
// nothing selected: after the caret's line, or before it from the line's start; never inside a word
assert.equal(apply('one two\nnext', blockAt('one two\nnext', 2, 2, '---')), 'one two\n\n---\n\nnext')
assert.equal(apply('one\ntwo', blockAt('one\ntwo', 4, 4, '---')), 'one\n\n---\n\ntwo')
v = 'x word y'; ed = secretAt(v, 2, 6)
assert.equal(apply(v, ed), 'x \n\n:::secret\nword\n:::\n\n y'); assert.equal(apply(v, ed).slice(...ed.sel), 'word')
v = ''; ed = calloutAt(v, 0, 0, true)
assert.equal(apply(v, ed), '> [!note]- More\n> Text'); assert.equal(apply(v, ed).slice(...ed.sel), 'More')

// indented lines are shown indented (not as code), what's on them read as usual; fences stay code
const md = new MarkdownIt({ breaks: true }).use(indentBlocks)
assert.equal(md.render('a\n\n\tb'), '<p>a</p>\n<div class="md-indent">\n<p>b</p>\n</div>\n')
assert.equal(md.render('\t\tdeep'), '<div class="md-indent">\n<div class="md-indent">\n<p>deep</p>\n</div>\n</div>\n')
assert.match(md.render('\t- item'), /^<div class="md-indent">\n<ul>\n<li>item<\/li>/)
assert.match(md.render('- a\n\t- b'), /<li>a\n<ul>\n<li>b<\/li>/)
assert.match(md.render('```\ncode\n```'), /<pre><code>code/)
// a line indented further than the one above is its own indented block (markdown would carry the paragraph on)
assert.equal(md.render('a\n    b\nc'), '<p>a</p>\n<div class="md-indent">\n<p>b</p>\n</div>\n<p>c</p>\n')
assert.equal(md.render('\ta\n\t\tb'), '<div class="md-indent">\n<p>a</p>\n<div class="md-indent">\n<p>b</p>\n</div>\n</div>\n')
// a heading a step in is a heading
assert.match(md.render('\t## H'), /<div class="md-indent">\n<h2>H<\/h2>/)
console.log('ok')
