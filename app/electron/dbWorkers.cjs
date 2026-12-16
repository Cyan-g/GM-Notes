// The world's database work done in worker threads, so a slow drive (a USB stick) never freezes the window: copying
// the database (a backup) and writing saves (saveWorker.cjs). main.cjs says which folder and which device (hooks).
// Moved out of main.cjs.
const fs = require('node:fs')
const path = require('node:path')
const { Worker } = require('node:worker_threads')

/**
 * Copy the database (a backup) in a worker thread with its own read-only connection, so a slow drive (a USB stick)
 * never freezes the window while the copy is written. SQLite's VACUUM INTO makes a complete, consistent copy.
 */
const COPY_WORKER = `
  const { DatabaseSync } = require('node:sqlite')
  const { workerData: w, parentPort } = require('node:worker_threads')
  try { const db = new DatabaseSync(w.src, { readOnly: true }); db.prepare('VACUUM INTO ?').run(w.dest); db.close(); parentPort.postMessage({ ok: true }) }
  catch (e) { parentPort.postMessage({ ok: false, error: e.message }) }`

/** @param {{ dataDir: () => string, device: () => string }} hooks the open world's folder, this computer's ID */
function createDbWorkers({ dataDir, device }) {
  function copyInWorker(dest) {
    const src = path.join(dataDir(), 'dndesk.sqlite')
    fs.mkdirSync(path.dirname(dest), { recursive: true })
    if (fs.existsSync(dest)) fs.unlinkSync(dest)
    return new Promise((ok, fail) => {
      const w = new Worker(COPY_WORKER, { eval: true, workerData: { src, dest } })
      w.once('message', m => (m.ok ? ok() : fail(new Error(m.error))))
      w.once('error', fail)
    })
  }

  /**
   * Saves are written in a worker thread with its own connection (saveWorker.cjs): writing to a slow drive (a USB stick
   * can take seconds) never holds up this process, and with it the window. Started with the first save of a world,
   * stopped when the world closes; a save under way then fails rather than landing in another world.
   */
  let saver = null
  const waiting = new Map()
  let saveId = 0
  function startSaver() {
    if (saver) return saver
    const w = new Worker(path.join(__dirname, 'saveWorker.cjs'), { workerData: { dir: dataDir(), device: device() } })
    const failAll = err => { for (const p of waiting.values()) p.fail(err); waiting.clear() }
    w.on('message', m => {
      const p = waiting.get(m.id)
      if (!p) return
      waiting.delete(m.id)
      if (m.ok) p.ok(m.rev)
      else { const e = new Error(m.error); if (m.conflict) e.conflict = true; p.fail(e) }
    })
    w.on('error', e => { if (saver === w) saver = null; failAll(e) })
    w.on('exit', () => { if (saver === w) saver = null; failAll(new Error('The save was stopped before it was written (the world closed).')) })
    return (saver = w)
  }
  function stopSaver() { const w = saver; saver = null; w?.terminate() }
  const saveInWorker = changes => new Promise((ok, fail) => { const id = ++saveId; waiting.set(id, { ok, fail }); startSaver().postMessage({ id, changes }) })

  return { copyInWorker, saveInWorker, stopSaver }
}

module.exports = { createDbWorkers }
