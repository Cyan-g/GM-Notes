// Work in progress keeps the app running (app/backgroundWork.ts): the keeper hears of work when it starts, gets the
// newest piece's text (with how many more run), and is let go only when the last piece ends, failed ones too.
// npx jiti tests/backgroundWork.mjs
import assert from 'node:assert/strict'
import { keepWorking, setKeeper, startWork } from '../src/app/backgroundWork.ts'

const calls = []
setKeeper({ show: (text, done, total) => calls.push(['show', text, done, total]), done: () => calls.push(['done']) })
const settle = () => new Promise(r => setTimeout(r, 1100))

const a = startWork('Syncing with Desk PC')
await settle()
assert.deepEqual(calls.at(-1), ['show', 'Syncing with Desk PC', 0, 0])

const b = startWork('Downloading GM Notes 2.4.0')
await settle()
assert.deepEqual(calls.at(-1), ['show', 'Downloading GM Notes 2.4.0 (and 1 more)', 0, 0])

b.progress(40, 100)
await settle()
assert.deepEqual(calls.at(-1), ['show', 'Downloading GM Notes 2.4.0 (and 1 more)', 40, 100])

b.end()
b.end() // twice is once
await settle()
assert.deepEqual(calls.at(-1), ['show', 'Syncing with Desk PC', 0, 0])
assert.ok(!calls.some(c => c[0] === 'done'), 'not let go while work runs')

a.end()
assert.deepEqual(calls.at(-1), ['done'])

// a job that fails still ends its work
calls.length = 0
await assert.rejects(keepWorking('Copying the world', async () => { throw new Error('gone') }))
await settle()
assert.deepEqual(calls.at(-1), ['done'])
console.log('backgroundWork ok')
