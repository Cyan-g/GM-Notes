// Saves the world in a worker thread (main.cjs saveInWorker), with its own connection to data/dndesk.sqlite, so a
// slow drive (a USB stick) never freezes the window while a save is written: the window keeps working, and the save
// just takes as long as the drive needs. Saves come one at a time (the window queues them); each answers with the new
// revision, or the error (a conflict says so).
const { parentPort, workerData } = require('node:worker_threads')
const { WorldDb } = require('./db.cjs')

const db = new WorldDb(workerData.dir, { device: workerData.device })
parentPort.on('message', ({ id, changes }) => {
  try { parentPort.postMessage({ id, ok: true, rev: db.save(changes) }) }
  catch (e) { parentPort.postMessage({ id, ok: false, error: e.message, conflict: !!e.conflict }) }
})
