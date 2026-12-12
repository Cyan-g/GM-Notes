// What shops charge and pay: npx jiti tests/shopPrices.mjs
import assert from 'node:assert'
import { buyPriceOf, hasShop, sellPriceOf, shopBudget, stockAfterBuying, validMarkup, wontBuy } from '../src/items/shopPrices.ts'

const item = (id, kind, value) => ({ id, type: 'item', name: id, fields: { kind, value } })
const shop = (fields) => ({ id: 'shop', type: 'place', name: 'The Shop', fields: { placeType: 'Shop', ...fields } })
const rope = item('rope', 'Adventuring Gear', 100), sword = item('sword', 'Weapon', 1500), junk = item('junk', 'Other', 1)

// buying: the line's own price, else value × markup (×1 without one)
assert.equal(buyPriceOf(shop({ markup: 1.5 }), { item: 'sword' }, sword), 2250)
assert.equal(buyPriceOf(shop({}), { item: 'sword' }, sword), 1500)
assert.equal(buyPriceOf(shop({ markup: 2 }), { item: 'sword', price: 10 }, sword), 10)
assert.equal(buyPriceOf(shop({ markup: 2 }), { item: 'x' }, item('x', 'Other')), undefined)

// a valid markup is a number of 1 or more
assert.equal(validMarkup(shop({ markup: 1.5 })), 1.5)
assert.equal(validMarkup(shop({ markup: 1 })), 1)
assert.equal(validMarkup(shop({ markup: 0.8 })), undefined)
assert.equal(validMarkup(shop({})), undefined)
assert.equal(validMarkup(shop({ markup: '2' })), undefined)

// selling: value ÷ markup, rounded down, only for the kinds it buys
const smith = shop({ markup: 1.5, buys: ['Weapon', 'Armor'] })
assert.equal(sellPriceOf(smith, sword), 1000)
assert.equal(sellPriceOf(smith, rope), undefined)
assert.match(wontBuy(smith, rope), /buys only Weapon, Armor/)
assert.equal(sellPriceOf(shop({ markup: 1.5 }), sword), undefined, "a shop without Buys doesn't buy")
assert.equal(sellPriceOf(shop({ buys: ['Weapon'] }), sword), undefined, 'no markup: it buys nothing')
assert.equal(sellPriceOf(shop({ markup: 0.5, buys: ['Weapon'] }), sword), undefined, 'a markup under 1 would print money')
assert.equal(sellPriceOf(shop({ markup: 1.5, buys: ['Other'] }), junk), undefined, 'worth less than a copper to it')
assert.equal(sellPriceOf(smith, undefined), undefined)
assert.equal(sellPriceOf(smith, item('plain', 'Weapon')), undefined, 'no value')

// never more than it charges for the same item: a cheap stock line can't be bought low and sold high
const cheap = shop({ markup: 2, buys: ['Weapon'], stock: [{ item: 'sword', price: 300, stock: 4 }] })
assert.equal(sellPriceOf(cheap, sword), 300)
// whatever the markup (1 or more), buying one and selling it back never gains anything
for (const m of [1, 1.1, 1.5, 2, 3.7]) for (const v of [1, 3, 7, 99, 1500]) {
  const s = shop({ markup: m, buys: ['Weapon'] }), it = item('w', 'Weapon', v)
  const sell = sellPriceOf(s, it) ?? 0, buy = buyPriceOf(s, { item: 'w' }, it)
  assert.ok(sell <= buy, `markup ${m}, value ${v}: sells for ${sell}, buys for ${buy}`)
}

// what it bought goes into its stock: one more on its line, a line of one if it didn't carry it, unlimited stays so
assert.deepEqual(stockAfterBuying([{ item: 'sword', stock: 2 }], 'sword'), [{ item: 'sword', stock: 3 }])
assert.deepEqual(stockAfterBuying([{ item: 'sword', stock: 0 }], 'sword'), [{ item: 'sword', stock: 1 }])
assert.deepEqual(stockAfterBuying([{ item: 'sword' }], 'sword'), [{ item: 'sword' }])
assert.deepEqual(stockAfterBuying(undefined, 'rope'), [{ item: 'rope', stock: 1 }])
const before = [{ item: 'sword', stock: 2 }]
stockAfterBuying(before, 'sword')
assert.deepEqual(before, [{ item: 'sword', stock: 2 }], "the shop's own list isn't changed")

// its budget: its own, never below nothing, else 1000 of the main coin
assert.equal(shopBudget(shop({})), 100000)
assert.equal(shopBudget(shop({}), 10), 10000, 'a currency whose main coin is worth 10')
assert.equal(shopBudget(shop({ budget: 2500 })), 2500)
assert.equal(shopBudget(shop({ budget: 0 })), 0, 'spent: nothing left, not the default')
assert.equal(shopBudget(shop({ budget: -40 })), 0)
assert.equal(shopBudget(shop({ budget: '5' })), 100000)

// what's a shop: added, a Shop or Tavern place (until removed), or a place with shop fields from before
const place = (fields) => ({ id: 'p', type: 'place', name: 'P', fields })
assert.ok(hasShop(place({ shop: true })))
assert.ok(hasShop(place({ placeType: 'Tavern' })))
assert.ok(!hasShop(place({ placeType: 'Tavern', shop: false })), 'removed')
assert.ok(!hasShop(place({ placeType: 'City' })))
assert.ok(hasShop(place({ stock: [{ item: 'rope' }] })))
assert.ok(hasShop({ id: 'n', type: 'npc', name: 'N', fields: { shop: true } }))
assert.ok(!hasShop({ id: 'n', type: 'npc', name: 'N', fields: { placeType: 'Shop' } }))
assert.ok(!hasShop({ id: 'i', type: 'item', name: 'I', fields: { shop: true } }))

console.log('shop prices: ok')
