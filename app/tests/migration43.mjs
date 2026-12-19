// Data version 43: a pack a character got whole since 41 (bought, given, added) is unpacked into the Backpack among its
// contents; and every way of adding an item (items/packs.ts, stackItem) unpacks a pack. npx jiti tests/migration43.mjs
import assert from 'node:assert/strict'
import { upgrade } from '../src/data/migrations.ts'

const item = (id, name, fields) => ({ id, type: 'item', name, fields, aliases: [], tags: [], body: '', visibility: 'known', created: '', updated: '' })
const pc = (id, inventory) => ({ id, type: 'pc', name: id, fields: { sheet: { inventory } }, aliases: [], tags: [], body: '', visibility: 'known', created: '', updated: '' })
const PACK = [{ item: 'backpack' }, { item: 'torch', amount: 10 }, { name: 'Waterskin' }, { item: 'gone' }]
const entries = () => ({
  pack: item('pack', "Explorer's Pack", { kind: 'Adventuring Gear', subtype: 'Pack', contents: { items: PACK } }),
  kit: item('kit', 'Crawling Kit', { kind: 'Adventuring Gear', contents: { items: [{ item: 'torch', amount: 2 }, { item: 'rope' }] } }),
  backpack: item('backpack', 'Backpack', { kind: 'Container', holdsLb: 30 }),
  sack: item('sack', 'Sack', { kind: 'Container', holdsLb: 30, contents: { items: [{ item: 'torch', amount: 3 }] } }),
  torch: item('torch', 'Torch', { kind: 'Adventuring Gear' }),
  rope: item('rope', 'Rope', { kind: 'Adventuring Gear' }),
})

const d = {
  version: 42, meta: {}, relations: [],
  entries: {
    ...entries(),
    a: pc('a', [
      { id: 'l1', item: 'pack', qty: 2, inside: 'bag' }, { id: 'bag', item: 'sack', qty: 1 }, { id: 't', item: 'torch', qty: 1, inside: 'bag' },
      { id: 'k', item: 'kit', qty: 1, equipped: true },
    ]),
    b: pc('b', [{ id: 'x', item: 'torch', qty: 4 }]),
  },
}
assert.equal(upgrade(d), true)
assert.equal(d.version, 43)
const inv = d.entries.a.fields.sheet.inventory
assert.equal(inv.some(l => l.item === 'pack' || l.item === 'kit'), false, 'no pack is left whole')
// two packs: two Backpacks where the pack was, each with its own contents (a gone item is left out)
const boxes = inv.filter(l => l.item === 'backpack')
assert.equal(boxes.length, 2)
for (const b of boxes) {
  assert.equal(b.inside, 'bag')
  assert.equal(b.equipped, undefined)
  assert.deepEqual(inv.filter(l => l.inside === b.id).map(l => [l.item ?? l.name, l.qty]), [['torch', 10], ['Waterskin', 1]])
}
// a container that is a pack keeps what's in it; a kit without a Backpack spills where it was (not equipped)
assert.deepEqual(inv.filter(l => l.inside === 'bag').map(l => l.id).filter(id => id === 't'), ['t'])
assert.deepEqual(inv.filter(l => !l.inside && l.item !== 'sack').map(l => [l.item, l.qty, !!l.equipped]), [['torch', 2, false], ['rope', 1, false]])
assert.deepEqual(d.entries.b.fields.sheet.inventory, [{ id: 'x', item: 'torch', qty: 4 }])
console.log('migration 43: ok')

// the app: the shop, Give and the inventory's add (stackItem) unpack a pack; taking one off still works
const { state } = await import('../src/data/store.ts')
const { stackItem } = await import('../src/character/sheetData.ts')
state.db = { version: 43, meta: { title: 't' }, entries: entries(), relations: [] }
const s = { inventory: [{ id: 'own', item: 'torch', qty: 1, label: 'Grandpa\'s torch' }, { id: 'p', item: 'torch', qty: 1 }] }
stackItem(s, 'pack', 1)
const box = s.inventory.find(l => l.item === 'backpack')
assert.ok(box?.id && !box.inside)
assert.deepEqual(s.inventory.filter(l => l.inside === box.id).map(l => [l.item ?? l.name, l.qty]), [['torch', 10], ['Waterskin', 1]])
stackItem(s, 'kit', 1)
assert.equal(s.inventory.find(l => l.id === 'p').qty, 3, 'loose contents stack onto a plain line in the pack')
assert.equal(s.inventory.find(l => l.id === 'own').qty, 1, 'a named line stays as it is')
stackItem(s, 'backpack', 1)
assert.equal(s.inventory.filter(l => l.item === 'backpack').length, 2, 'a container is a line of its own')
stackItem(s, 'torch', -2)
assert.equal(s.inventory.find(l => l.id === 'p').qty, 1, 'taking some off takes them off the plain line')
assert.equal(s.inventory.find(l => l.id === 'own').qty, 1)
assert.equal(s.inventory.some(l => l.item === 'pack' || l.item === 'kit'), false)
// a pack that is itself a container comes with its contents inside it
stackItem(s, 'sack', 1)
const sack = s.inventory.find(l => l.item === 'sack')
assert.deepEqual(s.inventory.filter(l => l.inside === sack.id).map(l => [l.item, l.qty]), [['torch', 3]])
console.log('packs unpacked when added: ok')
