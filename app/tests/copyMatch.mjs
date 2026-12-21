// Copy to another world (src/data/copyToWorld.ts) says what that world lacks the way its import (src/data/transfer.ts)
// will match: the same id, else the same type, rule presets and name or alias (both use src/data/entryMatch.ts). A
// Shadowdark Wizard copied into a world with only the 5e Wizard is missing there, and comes in as a new entry.
// npx jiti tests/copyMatch.mjs
import assert from 'node:assert/strict'
import { findByName, hasIn, matchOf } from '../src/data/entryMatch.ts'

const entry = (id, type, name, fields = {}, aliases = []) => ({ id, type, name, aliases, tags: [], fields, body: '', visibility: 'known' })
const sdWizard = entry('wizard-sd', 'class', 'Wizard', { presets: ['shadowdark'] })
const fiveWizard = entry('wizard', 'class', 'Wizard', { presets: ['5e'] })
const their = e => ({ id: e.id, type: e.type, name: e.name, aliases: e.aliases, presets: e.fields.presets ?? [] })

// other presets: not the same entry, in the preview and on import alike
assert.equal(hasIn(sdWizard, [their(fiveWizard)]), false)
assert.equal(findByName([fiveWizard], matchOf, matchOf(sdWizard)), undefined)
// the same presets (in any order), by name or alias, any case and spacing: the same entry
const both = entry('w2', 'class', ' wizard ', { presets: ['shadowdark', '5e'] })
assert.equal(hasIn(entry('x', 'class', 'Wizard', { presets: ['5e', 'shadowdark'] }), [their(both)]), true)
assert.equal(hasIn(entry('x', 'class', 'Mage', { presets: ['shadowdark'] }), [their(entry('w', 'class', 'Wizard', { presets: ['shadowdark'] }, ['MAGE']))]), true)
// no presets on either side, other type, same id
assert.equal(hasIn(entry('a', 'npc', 'Brakka'), [their(entry('b', 'npc', 'brakka'))]), true)
assert.equal(hasIn(entry('a', 'npc', 'Brakka'), [their(entry('b', 'place', 'Brakka'))]), false)
assert.equal(hasIn(sdWizard, [their(entry('wizard-sd', 'class', 'Old name', { presets: ['5e'] }))]), true)
// an older app's list (no presets given) counts as none
assert.equal(hasIn(entry('a', 'npc', 'Brakka'), [{ id: 'b', type: 'npc', name: 'Brakka', aliases: [] }]), true)
// the name before an alias, as import picks
const byAlias = entry('p', 'npc', 'Pell', {}, ['Brakka']), byName = entry('q', 'npc', 'Brakka')
assert.equal(findByName([byAlias, byName], matchOf, matchOf(entry('n', 'npc', 'brakka'))), byName)

console.log('ok   copyMatch')
