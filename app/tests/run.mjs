// npm test: runs every test in this folder, each in its own process through jiti (TypeScript, imports without
// extensions and JSON work as in the app, so app modules need no build), several at a time. Prints one line per test
// (and the output of any that fails) and exits with 1 if one failed. `npm test -- money sync` runs only the tests whose
// file name contains one of the words; one test alone: npx jiti tests/<file>.
import { spawn } from 'node:child_process'
import { readdirSync } from 'node:fs'
import { availableParallelism } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url)), app = join(here, '..')
const jiti = join(app, 'node_modules', 'jiti', 'lib', 'jiti-cli.mjs')
/** Files here that aren't tests themselves. */
const HELPERS = new Set(['run.mjs', 'fixtureWorld.cjs'])
const words = process.argv.slice(2)
const tests = readdirSync(here).filter(f => /\.[cm]js$/.test(f) && !HELPERS.has(f) && (!words.length || words.some(w => f.includes(w)))).sort()
if (!tests.length) { console.error(`No test matches ${words.join(', ')}.`); process.exit(1) }

function run(file) {
  return new Promise(resolve => {
    const t = Date.now(), p = spawn(process.execPath, [jiti, join('tests', file)], { cwd: app, env: { ...process.env, NODE_NO_WARNINGS: '1' } })
    let out = ''
    p.stdout.on('data', b => { out += b }); p.stderr.on('data', b => { out += b })
    p.on('error', e => resolve({ file, ok: false, out: String(e), ms: Date.now() - t }))
    p.on('close', code => resolve({ file, ok: code === 0, out, ms: Date.now() - t }))
  })
}

// several at a time, each reported in name order as soon as it and those before it are done
const results = new Array(tests.length)
let next = 0, shown = 0
const show = () => {
  while (shown < tests.length && results[shown]) {
    const r = results[shown++]
    console.log(`${r.ok ? 'pass' : 'FAIL'}  ${r.file}  (${(r.ms / 1000).toFixed(1)} s)`)
    if (!r.ok) console.log(r.out.trimEnd().replace(/^/gm, '      '))
  }
}
const worker = async () => { while (next < tests.length) { const i = next++; results[i] = await run(tests[i]); show() } }
const t = Date.now()
await Promise.all(Array.from({ length: Math.min(availableParallelism(), 4, tests.length) }, worker))
const failed = results.filter(r => !r.ok).length
console.log(failed ? `\n${failed} of ${tests.length} failed.` : `\nAll ${tests.length} passed (${((Date.now() - t) / 1000).toFixed(1)} s).`)
process.exit(failed ? 1 : 0)
