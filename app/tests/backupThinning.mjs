// Which automatic backups are thinned out: the full schedule (a computer, an unpaired phone) and the light one (a
// phone paired with a computer: 2 days hourly, 7 days daily, nothing older); then which go for room (the cap).
// data/backupNames.ts.
import assert from 'node:assert/strict'
import { backupsOverCap, backupsToDelete, stampOf } from '../src/data/backupNames'

const now = new Date(2026, 11, 13, 12, 0, 0).getTime(), H = 3600e3, D = 24 * H
const name = (ago) => `dndesk-${stampOf(new Date(now - ago))}.sqlite`
// every 30 minutes for 90 days, and a file the app didn't name
const names = [...Array(90 * 48).keys()].map(i => name(i * H / 2 + 60e3))
names.push('dndesk-2026-01-01-00-00-00-before-upgrade-from-v40.sqlite')
const keptOf = (light) => { const drop = new Set(backupsToDelete(names, now, light)); return names.filter(n => !drop.has(n)) }

const full = keptOf(false), light = keptOf(true)
const ageOf = n => names.indexOf(n) * H / 2 + 60e3
assert.ok(full.some(n => n.startsWith('dndesk-') && !n.includes('before') && ageOf(n) > 60 * D), 'the full schedule keeps one from each month')
assert.ok(light.length < full.length, 'the light schedule keeps fewer')
const ages = light.filter(n => n.startsWith('dndesk-') && !n.includes('before')).map(ageOf)
assert.ok(ages.every(a => a < 7 * D), 'nothing older than 7 days on a paired phone')
assert.ok(light.length <= 4 + 48 + 7 + 1, `about 2 h + 2 days hourly + 7 daily (${light.length})`)
assert.ok(light.includes('dndesk-2026-01-01-00-00-00-before-upgrade-from-v40.sqlite'), 'a backup the app did not name is never touched')

// the cap: the oldest go (upgrade backups too) until under it; the last 2 days and files the app didn't name stay
const MB = 1024 * 1024
const files = [...full.map(n => ({ name: n, size: 9 * MB })), { name: 'kirandreth-before-v30.sqlite', size: 900 * MB }]
const over = backupsOverCap(files, now)
const after = files.filter(f => !over.includes(f.name) && f.name.startsWith('dndesk-')).reduce((s, f) => s + f.size, 0)
assert.ok(full.length * 9 * MB > 500 * MB && after <= 500 * MB, `under the cap after (${after / MB} MB of ${full.length * 9} MB)`)
assert.ok(!over.includes('kirandreth-before-v30.sqlite'), 'a file the app did not name is neither counted nor deleted')
assert.ok(over.includes('dndesk-2026-01-01-00-00-00-before-upgrade-from-v40.sqlite'), 'an old upgrade backup counts and goes first')
const regular = n => names.includes(n) && !n.includes('before')
const keptOld = full.filter(n => regular(n) && !over.includes(n)).map(ageOf).filter(a => a >= 2 * D)
assert.ok(over.filter(regular).map(ageOf).every(a => a > Math.max(...keptOld)), 'the oldest go first')
const huge = full.map(n => ({ name: n, size: 400 * MB }))
assert.ok(backupsOverCap(huge, now).every(n => ageOf(n) >= 2 * D), 'nothing from the last 2 days goes, even over the cap')
assert.deepEqual(backupsOverCap(files.slice(0, 5), now), [], 'nothing goes under the cap')
console.log('ok')
