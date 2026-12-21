// The TaleSpire panel's change merged into the window's character (src/data/mergeChanges.ts): only what the panel
// changed is taken, and a change that reached the window meanwhile stays.
import assert from 'node:assert/strict'
import { mergeChanges } from '../src/data/mergeChanges.ts'

const DEEPER = { fields: { sheet: {} } }
const base = { id: 'p', name: 'Hero', fields: { level: 3, sheet: { hp: 20, conditions: [], spellbook: { slots: [{ max: 2, used: 0 }] } } } }
// the GM's damage arrived in the window; the player spent a slot in the panel meanwhile
const now = { ...base, fields: { ...base.fields, sheet: { ...base.fields.sheet, hp: 8 } } }
const next = { ...base, fields: { ...base.fields, sheet: { ...base.fields.sheet, spellbook: { slots: [{ max: 2, used: 1 }] } } } }
const out = mergeChanges(now, base, next, DEEPER)
assert.equal(out.fields.sheet.hp, 8, "the GM's damage stays")
assert.equal(out.fields.sheet.spellbook.slots[0].used, 1, "the player's slot is taken")
assert.equal(out.fields.level, 3)
console.log('ok   two changes to different parts of the sheet both stay')

// the same part changed on both sides: the panel's (the later) wins
const both = mergeChanges(now, base, { ...base, fields: { ...base.fields, sheet: { ...base.fields.sheet, hp: 25 } } }, DEEPER)
assert.equal(both.fields.sheet.hp, 25)
// a part the panel removed goes; one it added comes
const less = mergeChanges(now, { ...base, body: 'x' }, { ...base, fields: { ...base.fields, sheet: { ...base.fields.sheet, inspiration: true } } }, DEEPER)
assert.equal('body' in less, false)
assert.equal(less.fields.sheet.inspiration, true)
assert.equal(less.fields.sheet.hp, 8)
// nothing changed in the panel: the window's version as it is
assert.deepEqual(mergeChanges(now, base, base, DEEPER), now)
// the result is a copy: changing it leaves the panel's version alone
const copy = mergeChanges(now, base, next, DEEPER); copy.fields.sheet.spellbook.slots[0].used = 2
assert.equal(next.fields.sheet.spellbook.slots[0].used, 1)
console.log('ok   the same part: the panel wins; removed and added parts; no change; a copy')
