// GM-only blocks read the same everywhere, [[Name]] links saved as ids, links in longtext fields followed:
// npx jiti tests/textLinksSecrets.mjs
import assert from 'node:assert'
import { hasSecrets, replaceSecrets, secretLines, stripSecrets } from '../src/model/text.ts'
import { carryOver } from '../src/text/checklist.ts'
import { mapRefs, nameLinksToIds, refsOf } from '../src/model/refs.ts'

// a block at the line's start, indented, with CRLF, empty, and one never closed (secret to the end)
assert.equal(stripSecrets('a\n:::secret\nhidden\n:::\nb'), 'a\n\nb')
assert.equal(stripSecrets('a\n  :::secret\n  hidden\n  :::\nb'), 'a\n\nb')
assert.equal(stripSecrets('a\r\n\t:::secret\r\nhidden\r\n:::\r\nb'), 'a\r\n\r\nb')
assert.equal(stripSecrets('a\n:::secret\n:::\nb'), 'a\n\nb')
assert.equal(stripSecrets('a\n :::secret\nhidden\nstill hidden'), 'a\n')
assert.equal(stripSecrets('a :::secret\nb\n:::'), 'a :::secret\nb\n:::') // not on a line of its own
assert.ok(hasSecrets('x\n  :::secret\ny'))
assert.ok(!hasSecrets('x :::secret y'))
assert.equal(replaceSecrets('  :::secret\nin\n:::', s => `<${s}>`), '<in>')
assert.deepEqual(secretLines('a\n  :::secret\nb\n:::\nc'), [undefined, 'open', 'in', 'close', undefined])
assert.deepEqual(secretLines(':::secret\nb'), ['open', 'in'])

// carry-over keeps the open items of an indented or unclosed block secret
assert.equal(carryOver('## Todo\n  :::secret\n- [ ] ambush\n  :::\n- [ ] shop'), '## Todo\n\n:::secret\n- [ ] ambush\n:::\n\n- [ ] shop\n')
assert.equal(carryOver('## Todo\n- [ ] shop\n:::secret\n- [ ] ambush'), '## Todo\n\n- [ ] shop\n:::secret\n- [ ] ambush\n:::\n')

// [[Name]] links to ids: by name or alias, label kept, ids and unknown names left alone, a table's bar escaped
const ids = new Set(['aldric-the-bold', 'thorn'])
const byName = n => ({ 'aldric the bold': 'aldric-the-bold', aldric: 'aldric-the-bold' })[n.trim().toLowerCase()]
const fix = s => nameLinksToIds(s, id => ids.has(id), byName)
assert.equal(fix('Met [[Aldric the Bold]].'), 'Met [[aldric-the-bold|Aldric the Bold]].')
assert.equal(fix('[[aldric|the old man]]'), '[[aldric-the-bold|the old man]]')
assert.equal(fix('[[thorn]] [[thorn|T]] [[thorn\\|T]] [[Nobody]]'), '[[thorn]] [[thorn|T]] [[thorn\\|T]] [[Nobody]]')
assert.equal(fix('| who | [[Aldric]] |'), '| who | [[aldric-the-bold\\|Aldric]] |')
assert.equal(fix('| who | [[Aldric\\|him]] |'), '| who | [[aldric-the-bold\\|him]] |')
// the link being typed (the caret in it) is left as written until the box is left
assert.equal(nameLinksToIds('[[Aldric]] and [[Aldric the Bold]]', id => ids.has(id), byName, l => l === '[[Aldric]]'), '[[Aldric]] and [[aldric-the-bold|Aldric the Bold]]')

// links in longtext fields: seen by refsOf, renamed and dropped by mapRefs like the body's
const npc = { id: 'mara', type: 'npc', name: 'Mara', aliases: [], tags: [], body: 'See [[thorn]].', fields: { bonds: 'Owes [[aldric-the-bold|Aldric]]; table [[thorn\\|T]]', secret: 'Spy for [[gone]]' } }
assert.deepEqual(refsOf(npc).sort(), ['aldric-the-bold', 'gone', 'thorn'])
const c = JSON.parse(JSON.stringify(npc))
mapRefs(c, id => (id === 'gone' ? null : id === 'thorn' ? 'thorn-2' : id), id => id.toUpperCase())
assert.equal(c.body, 'See [[thorn-2]].')
assert.equal(c.fields.bonds, 'Owes [[aldric-the-bold|Aldric]]; table [[thorn-2\\|T]]')
assert.equal(c.fields.secret, 'Spy for GONE')

console.log('ok')
