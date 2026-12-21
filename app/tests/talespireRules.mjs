// The tracker and TaleSpire as rules (src/combat/talespireRules.ts): the panel's news adding up to the board, which
// fighter a mini is (linked, else the only one of its name), the minis offered for a link (named alike first, taken
// ones marked), an enemy's HP offered only when it differs and wasn't set aside, and the shorter way round to a turn.
// npx jiti tests/talespireRules.mjs
import assert from 'node:assert'
import { applyNews, emptyBoard, fighterOf, hpOffer, miniChoices, miniLabel, turnSteps } from '../src/combat/talespireRules.ts'

// ---- news ----
let b = emptyBoard()
b = applyNews(b, { kind: 'minis', minis: [{ id: 'g1', name: 'Goblin', hp: 7, max: 7 }, { id: 'g2', name: 'Goblin', hp: 7, max: 7 }, { id: 'm', name: 'Mara' }] })
b = applyNews(b, { kind: 'queue', order: ['m', 'g1', 'g2'], active: 'g1' })
b = applyNews(b, { kind: 'hp', id: 'g1', hp: 3, max: 7 })
b = applyNews(b, { kind: 'name', id: 'g2', name: 'Goblin 2' })
assert.deepEqual(b.minis.g1, { id: 'g1', name: 'Goblin', hp: 3, max: 7 })
assert.equal(b.minis.g2.name, 'Goblin 2')
assert.equal(b.active, 'g1')
assert.equal(applyNews(b, { kind: 'hp', id: 'g1', hp: 2, max: { x: 1 } }).minis.g1.max, undefined, 'a max that is no number is dropped')
b = applyNews(b, { kind: 'minis', minis: [{ id: 'g1', name: 'Goblin' }] })
assert.equal(b.minis.g1.hp, 3, 'a look-up without HP keeps the HP known')
assert.equal(applyNews(b, { kind: 'nonsense' }), b, 'news not understood changes nothing')
assert.equal(applyNews(b, null), b)
const gone = applyNews(b, { kind: 'removed', id: 'g1' })
assert.ok(!gone.minis.g1 && !gone.order.includes('g1') && gone.active === null, 'a removed mini goes, and with it the turn')
console.log('ok   news: minis, order, HP, names and removals add up; anything else changes nothing')

// ---- which fighter a mini is ----
const fighters = [{ id: 'a', name: 'Mara' }, { id: 'b', name: 'Goblin 1', tsMini: 'g1' }, { id: 'c', name: 'Goblin 2' }, { id: 'd', name: 'Goblin 2' }]
assert.equal(fighterOf('g1', b.minis.g1, fighters)?.id, 'b', 'linked')
assert.equal(fighterOf('m', b.minis.m, fighters)?.id, 'a', 'the only one of its name (any case)')
assert.equal(fighterOf('g2', b.minis.g2, fighters), undefined, 'two of the name: none')
assert.equal(fighterOf('x', undefined, fighters), undefined)
console.log('ok   a mini is its linked fighter, else the only unlinked fighter of its name')

// ---- the link menu ----
const choices = miniChoices({ id: 'c', name: 'Goblin 2' }, b, fighters)
assert.deepEqual(choices.map(x => x.mini.id), ['g2', 'g1', 'm'], 'the same name, then the same name without its number, then the rest')
assert.equal(choices.find(x => x.mini.id === 'g1')?.takenBy, 'Goblin 1', 'one linked to another fighter says so')
assert.equal(choices.find(x => x.mini.id === 'g2')?.takenBy, undefined)
assert.equal(miniLabel(b.minis.g1, b), "Goblin · 3 / 7 HP · 2nd in TaleSpire's order", 'two goblins told apart')
assert.equal(miniLabel({ id: 'z', name: '' }, b), 'A mini without a name · selected')
console.log('ok   the link menu: named alike first, in TaleSpire\'s order; taken ones marked; two of a name told apart')

// ---- an enemy's HP offered ----
assert.deepEqual(hpOffer(7, { id: 'g', name: 'G', hp: 3, max: 7 }), { hp: 3, max: 7 })
assert.equal(hpOffer(3, { id: 'g', name: 'G', hp: 3, max: 7 }), undefined, 'the same: nothing')
assert.equal(hpOffer(7, { id: 'g', name: 'G', hp: 3, max: 7 }, 3), undefined, 'set aside: nothing')
assert.deepEqual(hpOffer(7, { id: 'g', name: 'G', hp: 2, max: 7 }, 3), { hp: 2, max: 7 }, 'changed again: offered again')
assert.equal(hpOffer(7, { id: 'g', name: 'G' }), undefined, 'HP not known: nothing')
assert.equal(hpOffer(7, undefined), undefined)
assert.deepEqual(hpOffer(undefined, { id: 'g', name: 'G', hp: 0, max: 0 }), { hp: 0, max: undefined }, 'down at 0, no max')
console.log('ok   HP: offered only when it differs, once per change')

// ---- the turn ----
assert.equal(turnSteps(1, 2, 5), 1)
assert.equal(turnSteps(1, 3, 5), 2)
assert.equal(turnSteps(1, 0, 5), -1, 'one back')
assert.equal(turnSteps(4, 0, 5), 1, 'over the round: forwards')
assert.equal(turnSteps(2, 2, 5), 0)
assert.equal(turnSteps(-1, 3, 5), 1, 'not started: Next first')
assert.equal(turnSteps(0, 7, 5), 0, 'no such fighter')
console.log('ok   the turn: the shorter way round, by Next or Previous')
