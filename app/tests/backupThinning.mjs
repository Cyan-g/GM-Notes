// Which automatic backups are thinned out: the full schedule (a computer, an unpaired phone) and the light one (a
// phone paired with a computer: 2 days hourly, 7 days daily, nothing older). data/backupNames.ts.
import assert from 'node:assert/strict'
import { backupsToDelete, stampOf } from '../src/data/backupNames'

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
console.log('ok')
