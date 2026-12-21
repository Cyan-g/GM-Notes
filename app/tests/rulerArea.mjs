// A spell's area against a TaleSpire ruler (src/combat/rulerArea.ts): the ruler asked for, the size measured, and
// which points are in it.
import assert from 'node:assert/strict'
import { inArea, measuredSize, rulerKinds } from '../src/combat/rulerArea.ts'

assert.deepEqual(rulerKinds({ shape: 'sphere', size: 20 }), ['sphere'])
assert.deepEqual(rulerKinds({ shape: 'emanation', size: 10 }), ['sphere'])
assert.deepEqual(rulerKinds({ shape: 'cylinder', size: 10, height: 40 }), ['sphere'])
assert.deepEqual(rulerKinds({ shape: 'cone', size: 15 }), ['cone'])
assert.deepEqual(rulerKinds({ shape: 'cube', size: 15 }), ['box', 'cube'])
console.log('ok   the ruler for each area')

const o = { x: 0, y: 0, z: 0 }
const sphere = { kind: 'sphere', startPosition: o, endPosition: { x: 4, y: 0, z: 0 } }
assert.deepEqual(measuredSize(sphere), [4])
assert.equal(inArea(sphere, { x: 0, y: 0, z: 3 }), true)
assert.equal(inArea(sphere, { x: 5, y: 0, z: 0 }), false)
const cone = { kind: 'cone', startPosition: o, endPosition: { x: 3, y: 0, z: 0 }, angle: 53.13 }
assert.equal(inArea(cone, { x: 2, y: 0, z: 0.5 }), true)
assert.equal(inArea(cone, { x: 0.5, y: 0, z: 2 }), false, 'beside the cone')
assert.equal(inArea({ ...cone, angle: (53.13 * Math.PI) / 180 }, { x: 2, y: 0, z: 0.5 }), true, 'the angle in radians')
const line = { kind: 'line', positions: [o, { x: 12, y: 0, z: 0 }] }
assert.deepEqual(measuredSize(line), [12])
assert.equal(inArea(line, { x: 6, y: 0, z: 0.4 }), true)
assert.equal(inArea(line, { x: 6, y: 0, z: 2 }), false)
const box = { kind: 'box', startPosition: o, endPosition: { x: 3, y: 0, z: -3 } }
assert.deepEqual(measuredSize(box), [3, 3, 0])
assert.equal(inArea(box, { x: 1, y: 0, z: -2 }), true)
assert.equal(inArea(box, { x: 4, y: 0, z: -2 }), false)
console.log('ok   sizes and what is in a sphere, cone, line and box')

// a spell's area from its text when it has none of its own
const { areaOf } = await import('../src/spells/spells.ts')
const sp = (summary, range = '') => areaOf({ fields: { summary, range } })
assert.deepEqual(sp('Each creature in a 20-foot-radius Sphere centered on that point'), { shape: 'sphere', size: 20 })
assert.deepEqual(sp('A stroke of lightning forming a 100-foot-long, 5-foot-wide Line blasts out'), { shape: 'line', size: 100, width: 5 })
assert.deepEqual(sp('in a 10-foot-radius, 40-foothigh Cylinder'), { shape: 'cylinder', size: 10, height: 40 })
assert.deepEqual(sp('Each creature in a 15-foot Cone'), { shape: 'cone', size: 15 })
assert.deepEqual(sp('this spell disintegrates a 10-foot-Cube portion'), { shape: 'cube', size: 10 })
assert.equal(sp('within 5 feet of the sphere'), undefined)
assert.deepEqual(areaOf({ fields: { area: { shape: 'emanation', size: 45 }, summary: 'a 15-foot Cone' } }), { shape: 'emanation', size: 45 })
console.log('ok   the area from the spell or its text')
