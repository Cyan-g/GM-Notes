// The world over HTTP, as the app's HttpBackend and HttpStorage read it (src/storage): the database calls
// (POST <base>/<method>, JSON arguments in, `{ result }` or `{ error }` out) and the data folder's pictures and files
// (GET a file or a folder's listing; PUT and DELETE only where writing is allowed). One place for the rules, used by
// the dev server (vite.config.ts) and by any server of the desktop app that shows the world to a page.
const fs = require('node:fs')
const path = require('node:path')

/** A request's body. */
const bodyOf = req => new Promise((resolve, reject) => {
  const chunks = []
  req.on('data', c => chunks.push(c))
  req.on('end', () => resolve(Buffer.concat(chunks)))
  req.on('error', reject)
})

/**
 * One database call. `method`: the part of the address after the base ("load", "save", …).
 * `open(write)`: the world's database (WorldDb), opened for writing or not; null when the folder has none.
 * `root`: the data folder (where `copyTo` copies). `write`: whether this request may change anything.
 * `readOnly`: the error a change gets when it may not.
 */
async function handleDb(req, res, method, { open, root, write, readOnly = 'Nothing can be changed here.' }) {
  res.setHeader('content-type', 'application/json')
  try {
    const args = JSON.parse((await bodyOf(req)).toString() || '[]')
    const w = open(write || method === 'create')
    let result
    if (method === 'load') result = w ? { ...(write && w.allow(args[0], args[1]), w.load()) } : { empty: true }
    else if (!w) throw new Error('There is no dndesk.sqlite in the data folder.')
    else if (method === 'history') result = w.history(args[0])
    else if (method === 'deleted') result = w.deleted()
    else if (method === 'inHistory') result = w.inHistory(args[0])
    else if (!write) throw new Error(readOnly)
    else if (method === 'save') result = w.save(args[0])
    else if (method === 'create') result = w.create(args[0], args[1], args[2])
    else if (method === 'copyTo') { w.copyTo(path.resolve(root, args[1])); result = true }
    else throw new Error(`Unknown call ${method}`)
    res.end(JSON.stringify({ result }))
  } catch (e) {
    res.statusCode = 400
    res.end(JSON.stringify({ error: e.message }))
  }
}

/**
 * A picture or file of the data folder `root`. `rel`: its path there ("images/x.png"), or a folder ending in "/" for
 * its listing. `write`: PUT and DELETE are allowed.
 */
function handleData(req, res, rel, { root, write }) {
  const file = path.resolve(root, rel)
  const inside = path.relative(root, file)
  if (inside.startsWith('..') || path.isAbsolute(inside)) { res.statusCode = 403; return res.end() }
  if (req.method === 'GET') {
    if (rel.endsWith('/') || rel === '') {
      res.setHeader('content-type', 'application/json')
      return res.end(fs.existsSync(file) ? JSON.stringify(fs.readdirSync(file)) : '[]')
    }
    if (!fs.existsSync(file)) { res.statusCode = 404; return res.end() }
    // Read in one go: a stream left open by a cut-off request keeps the file locked on Windows, and then the app
    // can no longer replace it when saving.
    return res.end(fs.readFileSync(file))
  }
  if (write && req.method === 'PUT') {
    return bodyOf(req).then(data => {
      fs.mkdirSync(path.dirname(file), { recursive: true })
      fs.writeFileSync(file + '.tmp', data)
      fs.renameSync(file + '.tmp', file)
      res.end('ok')
    }).catch(e => { res.statusCode = 500; res.end(String(e.message ?? e)) })
  }
  if (write && req.method === 'DELETE') {
    if (fs.existsSync(file)) fs.unlinkSync(file)
    return res.end('ok')
  }
  res.statusCode = 405
  res.end()
}

/** The path after a mount point, decoded: "/images/a%20b.png?x" → "images/a b.png". */
const relOf = url => decodeURIComponent(String(url || '/').split('?')[0]).replace(/^\/+/, '')

module.exports = { handleDb, handleData, relOf }
