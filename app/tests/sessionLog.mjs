// A session's log (its `log` field, noted while playing): read with its text by search, links and music, never for a
// player, and GM-only in the schema, so that shares and exports leave it out (data/transfer.ts dmOnlyKeys).
import assert from 'node:assert/strict'
import { textWithLog } from '../src/model/text.ts'
import { TYPES } from '../src/model/schema.ts'
import { musicIn } from '../src/world/musicLinks.ts'

const s = { updated: '1', body: '# Plans', fields: { log: 'They met ++https://youtu.be/a|Gore++' } }
assert.equal(textWithLog(s, false), 'They met ++https://youtu.be/a|Gore++\n\n# Plans')
assert.equal(textWithLog(s, true), '# Plans')
for (const fields of [{}, { log: ' \n' }, { log: 3 }]) assert.equal(textWithLog({ body: 'x', fields }, false), 'x')
console.log('ok   the log with the text, never for a player')
assert.deepEqual(musicIn([s]), [{ url: 'https://youtu.be/a', name: 'Gore' }])
console.log('ok   music in a log is known')
const f = TYPES.session.fields.find(x => x.key === 'log')
assert.ok(f?.dmOnly && f.kind === 'longtext')
console.log("ok   the log is the GM's alone")
