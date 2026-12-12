// A COMMIT that fails must be followed by a ROLLBACK, so the connection is never left inside a transaction (shared/worldLogic.js tx).
import assert from 'node:assert/strict'
import { createLogic, runSync } from '../shared/worldLogic.js'
import keys from '../electron/syncKeys.json' with { type: 'json' }

const L = createLogic(keys, () => 'id')
const seen = []
const step = ([kind, sql]) => {
  seen.push(String(sql).trim().split(/\s+/)[0].toUpperCase())
  if (/^COMMIT/i.test(String(sql).trim())) throw new Error('disk full')
  return kind === 'get' ? undefined : kind === 'all' ? [] : undefined
}
assert.throws(() => runSync(L.allow({ device: 'd', readOnly: false }, ['npc'], ['ally']), step), /disk full/)
assert.equal(seen[0], 'BEGIN')
assert.equal(seen.at(-1), 'ROLLBACK')
// and a body that fails rolls back once, without a COMMIT
seen.length = 0
const failing = ([, sql]) => { seen.push(String(sql).trim().split(/\s+/)[0].toUpperCase()); if (/^INSERT|^DELETE|^UPDATE/i.test(String(sql).trim())) throw new Error('constraint') }
assert.throws(() => runSync(L.allow({ device: 'd', readOnly: false }, ['npc'], ['ally']), failing), /constraint/)
assert.ok(!seen.includes('COMMIT')); assert.equal(seen.at(-1), 'ROLLBACK')
console.log('ok')
