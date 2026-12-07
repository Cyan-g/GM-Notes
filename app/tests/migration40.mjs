// Data version 40: a preset's own conditions keep what a long rest did before (Unconscious and Concentrating end).
// npx jiti tests/migration40.mjs
import assert from 'node:assert/strict'
import { upgrade } from '../src/data/migrations.ts'

const conditions = JSON.stringify([
  { id: 'Unconscious', name: 'Out cold', text: '' },
  { id: 'Concentrating', name: 'Concentrating', text: '' },
  { id: 'Burning', name: 'Burning', text: 'Takes fire damage each turn.' },
])
const d = {
  version: 39, relations: [], entries: {},
  meta: { rules: { active: 'standard', presets: [{ id: 'standard', name: '5e', values: { conditions } }, { id: 'sd', name: 'Shadowdark', values: {} }, { id: 'bad', name: 'Bad', values: { conditions: 'not json' } }] } },
}
assert.equal(upgrade(d), true)
assert.ok(d.version >= 40)
const list = JSON.parse(d.meta.rules.presets[0].values.conditions)
assert.equal(list.find(c => c.id === 'Unconscious').longRest, true)
assert.equal(list.find(c => c.id === 'Concentrating').longRest, true)
assert.equal(list.find(c => c.id === 'Burning').longRest, undefined)
assert.deepEqual(d.meta.rules.presets[1].values, {})
assert.equal(d.meta.rules.presets[2].values.conditions, 'not json')
console.log('migration 40: ok')
