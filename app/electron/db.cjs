// The world's database: one SQLite file, data/dndesk.sqlite. Used by the desktop app (main.cjs) and by the
// dev server (vite.config.ts), through Node's built-in SQLite.
//
// The rules themselves (what a save does, the history, the change log) are in shared/worldLogic.js, shared with the
// Android app. This file is the Node side: it opens the file, carries out the statements the rules ask for, and does
// what only Node can (copy the file, convert an older JSON world).
const { DatabaseSync } = require('node:sqlite')
const fs = require('node:fs')
const path = require('node:path')
const crypto = require('node:crypto')
// A module loaded with require() (Node 22.12 and up, so Electron 45 too).
const { createLogic, runSync, FILE } = require('../shared/worldLogic.js')

/** What's kept as plain settings (the play state), and the settings that belong to one copy of the world, never logged
 * for other devices: one list for the main process and the app (syncKeys.json). */
const SYNC_KEYS = require('./syncKeys.json')
const PLAY_KEYS = SYNC_KEYS.playKeys
const L = createLogic(SYNC_KEYS, () => crypto.randomUUID())

class WorldDb {
  /** Open (or create) the database in a data folder. */
  /** `device`: this computer's ID, written with each change made here (see the changes table). */
  constructor(dir, { readOnly = false, device = 'unknown' } = {}) {
    this.file = path.join(dir, FILE)
    this.readOnly = readOnly
    this.device = device
    this.ctx = { device, readOnly }
    // Saves run on a connection of their own (saveWorker.cjs): one that finds the file locked waits for it (up to 20 s)
    // instead of failing at once.
    this.db = new DatabaseSync(this.file, { readOnly, timeout: 20_000 })
    /** Prepared statements, by their text (a loop over many entries prepares each once). */
    this.prepared = new Map()
    this.run(L.init(this.ctx))
  }
  static exists(dir) { return fs.existsSync(path.join(dir, FILE)) }

  /** Carry out one of the shared rules on this file. */
  run(gen) { return runSync(gen, ([kind, sql, params]) => this.step(kind, sql, params)) }
  step(kind, sql, params) {
    if (kind === 'exec') return this.db.exec(sql)
    let st = this.prepared.get(sql)
    if (!st) this.prepared.set(sql, st = this.db.prepare(sql))
    return st[kind](...params)
  }

  /** Make sure every entry type and relation kind the app knows is allowed (new ones are added, none removed). */
  allow(types, kinds) { this.run(L.allow(this.ctx, types, kinds)) }
  tx(fn) { return this.run(L.tx(function* () { return fn() })) }
  setting(key) { return this.run(L.setting(key)) }
  setSetting(key, value) { this.run(L.setSetting(key, value)) }

  /** The whole world as the app holds it in memory, plus the revision it was saved at. */
  load() { return this.run(L.load()) }
  /** A new world, written in one go (the database must be empty). */
  create(d, types, kinds) { return this.run(L.create(this.ctx, d, types, kinds)) }
  /**
   * Apply what changed since the last save, all or nothing. `rev` must be the revision the changes are based on
   * (anything else means another copy saved in between; -1 overwrites anyway). Returns the new revision.
   */
  save(c) { return this.run(L.save(this.ctx, c)) }

  /** A picture or file in images/ or files/ was written or removed (by this device, or as `origin` says). */
  logFile(rel, op, origin) { this.run(L.logFile(this.ctx, rel, op, origin)) }
  /** The log's ID and its last sequence number. */
  logState() { return this.run(L.logState()) }
  /** What changed after sequence number `seq` (oldest first), at most `limit` lines. */
  changesSince(seq = 0, limit = 5000) { return this.run(L.changesSince(seq, limit)) }
  /** What changed after `seq`, for another device (see shared/worldLogic.js). */
  changeBatch(seq = 0, limit = 2000) { return this.run(L.changeBatch(this.ctx, seq, limit)) }
  /** This copy's latest change to each of `keys` ("entry:<id>", "setting:meta.today" …): when and on which device. */
  linesOf(keys) { return this.run(L.linesOf(keys)) }
  /** A fresh, empty log of its own (a copy just made from another device's world). */
  startOwnLog() { this.run(L.startOwnLog(this.ctx)) }
  /** A new log ID (after the database was replaced by a backup): other devices then sync everything again. */
  newLog() { this.run(L.newLog(this.ctx)) }
  /** The ids of every entry and connection (before a restore, to tell what the backup doesn't have). */
  ids() { return this.run(L.ids()) }
  /** After a backup was restored: everything logged as changed now (see shared/worldLogic.js). */
  logRestored(before) { this.run(L.logRestored(this.ctx, before)) }

  /** Earlier versions of an entry (newest first), including the last one if it was deleted. */
  history(id) { return this.run(L.history(id)) }
  /** Entries that were deleted (their last version), newest first. */
  deleted() { return this.run(L.deleted()) }
  /** Which of these pictures and files an earlier or deleted version still uses. */
  inHistory(paths) { return this.run(L.inHistory(paths)) }

  /** A complete, consistent copy of the database in another file (safe while it's in use). */
  copyTo(file) {
    fs.mkdirSync(path.dirname(file), { recursive: true })
    if (fs.existsSync(file)) fs.unlinkSync(file)
    this.db.prepare('VACUUM INTO ?').run(file)
  }
  /** SQLite's own check of the file. */
  integrity() { return this.run(L.integrity()) }
  close() { try { this.db.close() } catch {} }
}

/**
 * Create the database from the JSON files of earlier versions (eldoria.json and session.json), which stay
 * where they are. Checks afterwards that everything came through; on any difference the new file is removed.
 */
function convertFromJson(dir, types, kinds) {
  const world = JSON.parse(fs.readFileSync(path.join(dir, 'eldoria.json'), 'utf8'))
  let session = {}
  try { session = JSON.parse(fs.readFileSync(path.join(dir, 'session.json'), 'utf8')) } catch {}
  for (const k of PLAY_KEYS) if (session[k]) world[k] = session[k]
  const file = path.join(dir, FILE)
  if (fs.existsSync(file)) throw new Error(`${FILE} already exists`)
  const w = new WorldDb(dir)
  try {
    w.create(world, types, kinds)
    const back = w.load().data
    const same = (a, b) => JSON.stringify(a) === JSON.stringify(b)
    const problems = []
    for (const [id, e] of Object.entries(world.entries)) if (!same(sortKeys(e), sortKeys(back.entries[id]))) problems.push(`entry ${id}`)
    if (Object.keys(back.entries).length !== Object.keys(world.entries).length) problems.push('entry count')
    const relBack = new Map(back.relations.map(r => [r.id, r]))
    for (const r of world.relations) if (!same(sortKeys(r), sortKeys(relBack.get(r.id)))) problems.push(`relation ${r.id}`)
    if (back.relations.length !== world.relations.length) problems.push('relation count')
    if (!same(sortKeys(back.meta), sortKeys(world.meta))) problems.push('meta')
    for (const k of PLAY_KEYS) if (!same(sortKeys(back[k] ?? null), sortKeys(world[k] ?? null))) problems.push(k)
    if (problems.length) throw new Error(`The converted data didn't match: ${problems.slice(0, 5).join(', ')}`)
    return { entries: Object.keys(back.entries).length, relations: back.relations.length }
  } catch (e) {
    w.close()
    try { fs.unlinkSync(file) } catch {}
    throw e
  } finally { w.close() }
}
const sortKeys = v => (Array.isArray(v) ? v.map(sortKeys) : v && typeof v === 'object' ? Object.fromEntries(Object.keys(v).sort().map(k => [k, sortKeys(v[k])])) : v)

module.exports = { WorldDb, convertFromJson, FILE }
