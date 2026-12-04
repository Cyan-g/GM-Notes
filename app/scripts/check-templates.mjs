// npm run check:templates — components used in a .vue template but neither imported nor defined in that file.
// vue-tsc and the build both let these through: Vue draws them as unknown elements, so a missing import only shows as a
// part of the page that's gone. A file naming itself (a tree drawing its branches) is fine.
import fs from 'node:fs'
import path from 'node:path'

const SRC = path.resolve(import.meta.dirname, '../src')
const GLOBAL = new Set(['Ico', 'Teleport', 'Transition', 'TransitionGroup', 'KeepAlive', 'Suspense', 'Component'])
const files = fs.readdirSync(SRC, { recursive: true }).filter(f => f.endsWith('.vue'))
let bad = 0
for (const f of files) {
  const s = fs.readFileSync(path.join(SRC, f), 'utf8')
  const at = s.indexOf('<template')
  if (at < 0) continue
  const known = new Set([...s.slice(0, at).matchAll(/\b([A-Z][A-Za-z0-9]+)\b/g)].map(m => m[1]))
  const self = path.basename(f, '.vue')
  const tags = new Set([...s.slice(at).matchAll(/<([A-Z][A-Za-z0-9]+)[\s/>]/g)].map(m => m[1]))
  for (const t of tags) {
    if (known.has(t) || GLOBAL.has(t) || t === self) continue
    console.log(`${f}: <${t}> is not imported`)
    bad++
  }
}
if (bad) { console.log(`${bad} component(s) used without an import`); process.exit(1) }
console.log('Every component in the templates is imported.')
