// The text as it's drawn while written, and what keeps typing from breaking what isn't seen: marks left out, headings
// with what they hold, folded sections and tables as grids: npx jiti tests/liveEditor.mjs
import assert from 'node:assert'
import { EditorState } from '@codemirror/state'
import { lineSpans, outlineOf } from '../src/text/liveSpans.ts'
import { tableRanges } from '../src/text/textTables.ts'
import { foldedOf, folds, liveState, toggleFold } from '../src/components/edit/live/liveState.ts'

/** A line as it reads with the marks left out. */
const read = l => {
  let out = '', at = 0
  const cuts = lineSpans(l).flatMap(s => (s.inner != null ? [[s.from, s.to, `<${s.inner}>`]] : s.hide.map(([a, b]) => [a, b, '']))).sort((a, b) => a[0] - b[0])
  for (const [a, b, t] of cuts) { assert.ok(a >= at, `marks overlap in ${l}`); out += l.slice(at, a) + t; at = b }
  return out + l.slice(at)
}
for (const [l, want] of [
  ['a **bold** and *it* word', 'a bold and it word'], ['***both*** ~~gone~~ __b__ _i_', 'both gone b i'],
  ['**a *b* c**', 'a b c'], ['*a **b** c*', 'a b c'], ['2 * 3 * 4, snake_case_name, 5*', '2 * 3 * 4, snake_case_name, 5*'],
  ['see [[foreman-gore|Gore]] and **[[x]]**', 'see <foreman-gore|Gore> and <x>'], ['`**code**`', '**code**'],
  ['++https://youtu.be/a_b_c|The *tavern*++ and C++', '<The *tavern*> and C++'], ['[site](https://x.example/a_b_c)', 'site'],
  ['![**p**](images/a_b.png)', '![**p**](images/a_b.png)'], ['https://x.example/a_b_c and \\*no\\*', 'https://x.example/a_b_c and \\*no\\*'], ['**open', '**open'],
]) assert.equal(read(l), want, l)
console.log('ok   marks')

const T = '# One\ntext\n\n## Sub\nmore\n# Empty\n\n# Two\n:::secret\n# In it\n:::\n```\n# code\n```\nlast'
const o = outlineOf(T)
assert.deepEqual(o.headings.map(h => [h.text, h.level, h.folds, h.folds ? T.slice(h.end, h.to) : '']), [
  ['One', 1, true, '\ntext\n\n## Sub\nmore'], ['Sub', 2, true, '\nmore'], ['Empty', 1, false, ''], ['Two', 1, true, '\n:::secret\n# In it\n:::\n```\n# code\n```\nlast'], ['In it', 1, false, '']])
assert.deepEqual([...o.code], [11, 12, 13])
assert.deepEqual(outlineOf('# A\nx\n# A\ny').headings.map(h => h.n), [0, 1])
assert.deepEqual(outlineOf('#no\n#\n# ').headings, [])
console.log('ok   headings')

const make = (doc, shut = []) => EditorState.create({ doc, extensions: liveState(h => shut.includes(h.text)) })
const shutOf = s => foldedOf(s).map(h => h.text)
const type = (s, at, insert, to = at) => s.update({ changes: { from: at, to, insert }, selection: { anchor: at + insert.length }, userEvent: insert ? 'input.type' : 'delete.backward' }).state
let s = make(T, ['One'])
const one = foldedOf(s)[0]
assert.deepEqual(shutOf(s), ['One'])
assert.deepEqual(shutOf(type(s, one.end, '!')), ['One!'])                               // its name typed on: stays shut
assert.deepEqual(shutOf(type(s, one.end, '\n')), [])                                     // a new line there opens it
let d = type(s, one.end, '', one.end + 1)
assert.equal(d.doc.toString(), T); assert.deepEqual(shutOf(d), [])                       // deleting into it only opens it
d = type(s, one.to, '', one.to + 1)
assert.equal(d.doc.toString(), T)                                                        // Backspace at the next heading's start too
assert.equal(type(s, 0, '', one.to).doc.toString(), T.slice(one.to))                     // selected whole: goes
assert.equal(s.update({ selection: { anchor: one.to } }).state.selection.main.head, one.end) // a click right of it
assert.deepEqual(shutOf(s.update({ selection: { anchor: one.end + 2 } }).state), [])     // the caret going in opens it
assert.deepEqual(shutOf(type(s, 0, 'x')), [])                                            // no heading any more: nothing hidden
assert.deepEqual(shutOf(s.update({ effects: toggleFold.of(0) }).state), [])
assert.deepEqual(make(T, ['One', 'Sub']).field(folds).length, 2)
assert.deepEqual(shutOf(make(T, ['One', 'Sub'])), ['One'])
console.log('ok   folded sections')

const G = '| a | b |\n|---|---|\n| 1 | 2 |', D = `up\n\n${G}\n\ndown`
const [t] = tableRanges(D)
assert.equal(D.slice(t.from, t.to), G)
s = make(D)
const txt = x => x.doc.toString()
assert.equal(txt(type(s, t.to, 'x')), D.replace(G, `${G}\n\nx`))
assert.equal(txt(type(s, t.from, 'x')), D.replace(G, `x\n\n${G}`))
assert.equal(txt(type(s, t.to + 1, 'x')), D.replace(`${G}\n`, `${G}\n\nx`))               // not its next row
assert.equal(txt(type(s, t.to, '', t.to + 1)), D)                                        // the text under it isn't pulled into it
assert.equal(txt(type(s, t.to + 1, '', t.to + 2)), D)
assert.equal(txt(type(s, t.from + 3, 'x')), D)
assert.equal(txt(type(s, 0, '', t.from + 3)), D)
assert.equal(txt(type(s, 0, '', D.length)), '')
assert.equal(txt(type(make(`up\n\n\n${G}`), 4, '', 5)), `up\n\n${G}`)                     // an empty line above it can go
assert.equal(tableRanges('a | b\nno table').length, 0)
console.log('ok   tables')
