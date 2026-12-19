// Data version 44, items and fields: an item's Used as (rations, ammunition of a kind, a light, a component pouch) is
// filled in from the name rules of before, once; stored fields empty by the one isEmpty rule go (false stays); and the
// app reads the field, not names. Also: ids a migration makes are the app's slugs. npx jiti tests/migration44items.mjs
import assert from 'node:assert/strict'
import { upgrade } from '../src/data/migrations.ts'
import { isEmpty } from '../src/model/schema.ts'

const item = (id, name, fields) => ({ id, type: 'item', name, fields, aliases: [], tags: [], body: '', visibility: 'known', created: '', updated: '' })
const d = {
  version: 43, meta: {}, relations: [],
  entries: {
    rations: item('rations', 'Rations (1 day)', { kind: 'Adventuring Gear' }),
    iron: item('iron', 'Iron Rations', {}),
    arrows: item('arrows', 'Arrows', { kind: 'Adventuring Gear', subtype: 'Ammunition' }),
    slaying: item('slaying', 'Arrow of Slaying', { kind: 'Weapon', magical: true }),
    bolts: item('bolts', 'Crossbow Bolts', { kind: 'Adventuring Gear' }),
    stones: item('stones', 'Sling Stones', { kind: 'Adventuring Gear' }),
    needles: item('needles', 'Blowgun Needles', { kind: 'Adventuring Gear' }),
    torch: item('torch', 'Torch', { kind: 'Adventuring Gear' }),
    lantern: item('lantern', 'Hooded Lantern', { kind: 'Adventuring Gear' }),
    pouch: item('pouch', 'Component Pouch', { kind: 'Adventuring Gear' }),
    // not ammunition: a shield, a whetstone, a bow (it shoots), a scroll, an Ioun stone
    shield: item('shield', 'Arrow-Catching Shield', { kind: 'Armor', armorType: 'Shield' }),
    whet: item('whet', 'Whetstone', { kind: 'Adventuring Gear' }),
    bow: item('bow', 'Longbow', { kind: 'Weapon', properties: ['Ammunition', 'Heavy', 'Two-Handed'] }),
    scroll: item('scroll', 'Scroll of Lightning Bolt', { kind: 'Scroll' }),
    ioun: item('ioun', 'Ioun Stone', { kind: 'Other' }),
    wand: item('wand', 'Wand of Lightning Bolts', { kind: 'Other', magical: true }),
    // a Used as of its own stays
    own: item('own', 'Torch of the Dead', { kind: 'Other', usedAs: 'Ammunition', ammoKind: 'Needles' }),
    // empty fields
    junk: item('junk', 'Rope', { kind: 'Adventuring Gear', summary: '', properties: [], regain: {}, requirements: { scores: [] }, weight: NaN, value: null, magical: false, slots: 0,
      presetStats: { sd: { properties: [] } } }),
    npc: { id: 'npc', type: 'npc', name: 'N', fields: { occupation: '', status: 'Alive', aliases: undefined }, aliases: [], tags: [], body: '', visibility: 'known', created: '', updated: '' },
  },
}
assert.equal(upgrade(d), true)
assert.ok(d.version >= 44)
const f = id => d.entries[id].fields
assert.equal(f('rations').usedAs, 'Rations')
assert.equal(f('iron').usedAs, 'Rations')
assert.equal(f('wand').usedAs, undefined, 'a wand of bolts is no ammunition')
for (const [id, kind] of [['arrows', 'Arrows'], ['slaying', 'Arrows'], ['bolts', 'Bolts'], ['stones', 'Bullets'], ['needles', 'Needles']]) {
  assert.equal(f(id).usedAs, 'Ammunition', id)
  assert.equal(f(id).ammoKind, kind, id)
}
assert.equal(f('torch').usedAs, 'Light')
assert.equal(f('torch').burnMinutes, undefined, 'a light burns its hour without a number of its own')
assert.equal(f('lantern').usedAs, 'Light')
assert.equal(f('pouch').usedAs, 'Component pouch')
for (const id of ['shield', 'whet', 'bow', 'scroll', 'ioun']) assert.equal(f(id).usedAs, undefined, id)
assert.deepEqual([f('own').usedAs, f('own').ammoKind], ['Ammunition', 'Needles'])
// empty fields went; false, 0 and a preset's "no properties" stayed
assert.deepEqual(f('junk'), { kind: 'Adventuring Gear', magical: false, slots: 0, presetStats: { sd: { properties: [] } } })
assert.deepEqual(f('npc'), { status: 'Alive' })
console.log('migration 44 (items): ok')

// the one isEmpty
for (const v of [undefined, null, '', NaN, [], {}, { a: undefined, b: '' }, { a: { b: [] } }]) assert.equal(isEmpty(v), true, JSON.stringify(v))
for (const v of [false, 0, 'x', [0], { a: false }, { a: 0 }]) assert.equal(isEmpty(v), false, JSON.stringify(v))

// ids a migration makes: the app's slug ("Smith's Tools" is smiths-tools, as a new entry's id)
const old = { version: 21, meta: {}, relations: [], entries: { sword: item('sword', 'Sword', { kind: 'Potion', craftingType: "Smith's Tools" }) } }
upgrade(old)
assert.ok(old.entries['smiths-tools'], Object.keys(old.entries).join())
assert.equal(old.entries.sword.fields.craftingType, 'smiths-tools')

// the app reads the field: rations, ammunition by its kind, a light's minutes, the component pouch
const { state } = await import('../src/data/store.ts')
const { ammoFor, burnMinutesOf, isComponentPouch, isRations, lightItems, usedAsText } = await import('../src/items/items.ts')
state.db = d
const weapon = (name, fields) => item(name, name, { kind: 'Weapon', properties: ['Ammunition'], ...fields })
const s = { inventory: [{ id: 'a', item: 'torch', qty: 1 }, { id: 'b', item: 'bolts', qty: 20 }, { id: 'c', item: 'slaying', qty: 2 }, { id: 'e', name: 'Arrows', qty: 9 }] }
assert.equal(ammoFor(s, weapon('Longbow'))?.i, 2, 'a bow: the first arrows (a line without an item is no ammunition)')
assert.equal(ammoFor(s, weapon('Light Crossbow'))?.qty, 20)
assert.equal(ammoFor(s, weapon('Sling')), undefined)
assert.equal(isRations(d.entries.rations), true)
assert.equal(isRations(item('x', 'Rations', {})), false, 'a name alone is nothing')
assert.equal(isComponentPouch(d.entries.pouch), true)
assert.equal(burnMinutesOf(d.entries.torch), 60)
assert.equal(burnMinutesOf(item('c', 'Candle', { usedAs: 'Light', burnMinutes: 30 })), 30)
assert.deepEqual(lightItems().map(e => e.id), ['lantern', 'torch'])
assert.equal(usedAsText(d.entries.bolts), 'Ammunition (bolts)')
assert.equal(usedAsText(d.entries.torch), 'Light (burns 60 minutes)')
console.log('items by Used as: ok')
