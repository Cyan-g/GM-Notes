// The world database's rules, written once and shared by the desktop app (electron/db.cjs, Node's SQLite, synchronous)
// and the Android app (src/android/worldDb.ts, the native SQLite plugin, asynchronous).
//
// Each operation is a generator: it yields one statement at a time ([kind, sql, params]) and gets the answer back,
// so it never touches a database itself. runSync() carries the statements out one after the other and returns the
// result at once; runAsync() does the same awaiting each answer. The logic, the history, the change log and the
// transaction around a save are the same code on both sides. Plain JavaScript (no Node modules) so the app's build
// can bundle it for the phone.
//
// The file itself enforces what must always hold: every entry has a known type, an id and a name, its fields are a
// JSON object; relations only connect entries that exist and are of a known kind (deleting an entry deletes its
// relations). Saves are one transaction each: they apply completely or not at all. Earlier versions of changed and
// deleted entries are kept in `history`.

export const FILE = 'dndesk.sqlite'
/** A changed entry's previous version is kept at most this often, so typing doesn't store every keystroke. */
const HISTORY_EVERY_MS = 10 * 60 * 1000
/** And at most this many versions per entry. */
const HISTORY_KEEP = 40
/** Pictures and attached files are logged; backups and anything else in the folder are not. */
export const LOGGED_FILE = /^(images|files)\/[^/\\]+$/
const same = (a, b) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null)

export const SCHEMA = `
CREATE TABLE IF NOT EXISTS settings (
  key   TEXT PRIMARY KEY,
  value TEXT NOT NULL CHECK (json_valid(value))
);
CREATE TABLE IF NOT EXISTS entry_types (type TEXT PRIMARY KEY);
CREATE TABLE IF NOT EXISTS relation_kinds (kind TEXT PRIMARY KEY);
CREATE TABLE IF NOT EXISTS entries (
  id         TEXT PRIMARY KEY CHECK (length(id) > 0),
  type       TEXT NOT NULL REFERENCES entry_types(type),
  name       TEXT NOT NULL CHECK (length(trim(name)) > 0),
  aliases    TEXT NOT NULL DEFAULT '[]' CHECK (json_valid(aliases) AND json_type(aliases) = 'array'),
  tags       TEXT NOT NULL DEFAULT '[]' CHECK (json_valid(tags) AND json_type(tags) = 'array'),
  fields     TEXT NOT NULL DEFAULT '{}' CHECK (json_valid(fields) AND json_type(fields) = 'object'),
  body       TEXT NOT NULL DEFAULT '',
  visibility TEXT NOT NULL CHECK (visibility IN ('secret', 'known')),
  image      TEXT,
  files      TEXT CHECK (files IS NULL OR (json_valid(files) AND json_type(files) = 'array')),
  created    TEXT NOT NULL,
  updated    TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS entries_type ON entries(type);
CREATE TABLE IF NOT EXISTS relations (
  id         TEXT PRIMARY KEY,
  a          TEXT NOT NULL REFERENCES entries(id) ON DELETE CASCADE,
  b          TEXT NOT NULL REFERENCES entries(id) ON DELETE CASCADE,
  kind       TEXT NOT NULL REFERENCES relation_kinds(kind),
  role       TEXT,
  date_from  TEXT CHECK (date_from IS NULL OR json_valid(date_from)),
  date_to    TEXT CHECK (date_to IS NULL OR json_valid(date_to)),
  note       TEXT,
  visibility TEXT NOT NULL CHECK (visibility IN ('secret', 'known')),
  CHECK (a <> b)
);
CREATE INDEX IF NOT EXISTS relations_a ON relations(a);
CREATE INDEX IF NOT EXISTS relations_b ON relations(b);
CREATE TABLE IF NOT EXISTS history (
  entry   TEXT NOT NULL,
  saved   TEXT NOT NULL,
  deleted INTEGER NOT NULL DEFAULT 0,
  data    TEXT NOT NULL CHECK (json_valid(data))
);
CREATE INDEX IF NOT EXISTS history_entry ON history(entry, saved);
-- What changed, for syncing with the user's other devices: one row per thing (an entry, a relation, a setting, a picture
-- or file), its latest change only. The sequence number only grows, so a device asks "everything after N".
CREATE TABLE IF NOT EXISTS changes (
  seq    INTEGER PRIMARY KEY AUTOINCREMENT,
  kind   TEXT NOT NULL CHECK (kind IN ('entry', 'relation', 'setting', 'file')),
  key    TEXT NOT NULL,
  op     TEXT NOT NULL CHECK (op IN ('put', 'delete')),
  at     TEXT NOT NULL,
  device TEXT NOT NULL,
  UNIQUE (kind, key)
);
`

const j = v => (v == null ? null : JSON.stringify(v))
const p = s => (s == null ? undefined : JSON.parse(s))

export function rowToEntry(r) {
  const e = { id: r.id, type: r.type, name: r.name, aliases: p(r.aliases), tags: p(r.tags), fields: p(r.fields), body: r.body, visibility: r.visibility, created: r.created, updated: r.updated }
  if (r.image != null) e.image = r.image
  if (r.files != null) e.files = p(r.files)
  return e
}
export function rowToRelation(r) {
  const x = { id: r.id, a: r.a, b: r.b, kind: r.kind, visibility: r.visibility }
  if (r.role != null) x.role = r.role
  if (r.date_from != null) x.from = p(r.date_from)
  if (r.date_to != null) x.to = p(r.date_to)
  if (r.note != null) x.note = r.note
  return x
}

// ---- the statements a generator can ask for ----
const exec = sql => ['exec', sql, []]
const run = (sql, ...params) => ['run', sql, params]
const get = (sql, ...params) => ['get', sql, params]
const all = (sql, ...params) => ['all', sql, params]

/** Carry out a generator's statements one by one with `step` (a function: statement → answer); returns its result. */
export function runSync(gen, step) {
  let r = gen.next()
  while (!r.done) {
    let v, err, failed = false
    try { v = step(r.value) } catch (e) { err = e; failed = true }
    r = failed ? gen.throw(err) : gen.next(v)
  }
  return r.value
}
/** The same, awaiting each answer. */
export async function runAsync(gen, step) {
  let r = gen.next()
  while (!r.done) {
    let v, err, failed = false
    try { v = await step(r.value) } catch (e) { err = e; failed = true }
    r = failed ? gen.throw(err) : gen.next(v)
  }
  return r.value
}

/**
 * @param {{ playKeys: string[], localPlay: string[], localMeta: string[] }} keys what's kept as plain settings (the
 *   play state), and the settings that belong to one copy of the world, never logged for other devices (syncKeys.json)
 * @param {() => string} newId a new random ID (crypto.randomUUID)
 */
export function createLogic(keys, newId) {
  const PLAY_KEYS = keys.playKeys
  const LOCAL_PLAY = new Set(keys.localPlay)
  const LOCAL_META = new Set(keys.localMeta)
  /** ctx: { device, readOnly } */

  function* init(ctx) {
    if (!ctx.readOnly) {
      // A rollback journal (not WAL): at rest the database is this one file, safe to copy or carry on a stick.
      yield exec('PRAGMA journal_mode = DELETE; PRAGMA synchronous = FULL;')
      yield exec(SCHEMA)
      // The log's own ID: a device that synced with an earlier log (before a restore, say) starts over from the top.
      if (!(yield* setting('changeLog'))) yield* setSetting('changeLog', newId())
    }
    yield exec('PRAGMA foreign_keys = ON;')
  }

  /** All or nothing: the statements of `body` run in one transaction. */
  function* tx(body) {
    yield exec('BEGIN IMMEDIATE')
    let r
    // (a failed COMMIT rolls back too, so the connection is never left inside a transaction)
    try { r = yield* body(); yield exec('COMMIT') } catch (e) { yield exec('ROLLBACK'); throw e }
    return r
  }

  function* setting(key) {
    const r = yield get('SELECT value FROM settings WHERE key = ?', key)
    return r ? JSON.parse(r.value) : undefined
  }
  function* setSetting(key, value) {
    if (value === undefined || value === null) yield run('DELETE FROM settings WHERE key = ?', key)
    else yield run('INSERT INTO settings(key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value', key, JSON.stringify(value))
  }

  /** Make sure every entry type and relation kind the app knows is allowed (new ones are added, none removed). */
  function* allow(ctx, types, kinds) {
    if (ctx.readOnly) return
    yield* tx(function* () {
      for (const x of types) yield run('INSERT OR IGNORE INTO entry_types(type) VALUES (?)', x)
      for (const x of kinds) yield run('INSERT OR IGNORE INTO relation_kinds(kind) VALUES (?)', x)
    })
  }

  /** The whole world as the app holds it in memory, plus the revision it was saved at. */
  function* load() {
    const entries = {}
    for (const r of yield all('SELECT * FROM entries')) entries[r.id] = rowToEntry(r)
    const d = {
      version: (yield* setting('version')) ?? 1,
      meta: (yield* setting('meta')) ?? {},
      entries,
      relations: (yield all('SELECT * FROM relations ORDER BY rowid')).map(rowToRelation),
    }
    for (const k of PLAY_KEYS) { const v = yield* setting(k); if (v != null) d[k] = v }
    return { data: d, rev: (yield* setting('rev')) ?? 0 }
  }

  /** A new world, written in one go (the database must be empty). */
  function* create(ctx, d, types, kinds) {
    yield* allow(ctx, types, kinds)
    if ((yield get('SELECT count(*) AS n FROM entries')).n) throw new Error('There already is a world here.')
    return yield* save(ctx, { rev: (yield* setting('rev')) ?? 0, version: d.version, meta: d.meta, play: Object.fromEntries(PLAY_KEYS.map(k => [k, d[k] ?? null])), upsert: Object.values(d.entries), remove: [], relUpsert: d.relations, relRemove: [] })
  }

  /**
   * Apply what changed since the last save, all or nothing. `rev` must be the revision the changes are based on
   * (anything else means another copy saved in between; -1 overwrites anyway). Returns the new revision.
   */
  function* save(ctx, c) {
    if (ctx.readOnly) throw new Error('This copy of the data is read-only.')
    return yield* tx(function* () {
      const rev = (yield* setting('rev')) ?? 0
      if (c.rev !== -1 && c.rev !== rev) { const e = new Error('The data was saved by another copy of the app in the meantime.'); e.conflict = true; throw e }
      const now = new Date().toISOString()
      // One line per changed thing in the changes table (its earlier line goes). `c.origin` says, for changes that came
      // from another device, which one and when ("entry:<id>" → { device, at }); everything else is this device's, now.
      function* log(kind, key, op) {
        const o = c.origin?.[`${kind}:${key}`]
        yield run('INSERT OR REPLACE INTO changes(kind, key, op, at, device) VALUES (?, ?, ?, ?, ?)', kind, key, op, o?.at ?? now, o?.device ?? ctx.device)
      }
      function* keep(id) {
        // Only the newest HISTORY_KEEP versions of an entry are kept.
        yield run('DELETE FROM history WHERE entry = ? AND rowid NOT IN (SELECT rowid FROM history WHERE entry = ? ORDER BY saved DESC LIMIT ?)', id, id, HISTORY_KEEP)
      }
      for (const id of c.relRemove ?? []) { yield run('DELETE FROM relations WHERE id = ?', id); yield* log('relation', id, 'delete') }
      for (const id of c.remove ?? []) {
        const r = yield get('SELECT * FROM entries WHERE id = ?', id)
        if (!r) continue
        yield run('INSERT INTO history(entry, saved, deleted, data) VALUES (?, ?, ?, ?)', id, now, 1, JSON.stringify(rowToEntry(r)))
        yield* keep(id)
        yield run('DELETE FROM entries WHERE id = ?', id)
        yield* log('entry', id, 'delete')
      }
      // `keep`: entries whose replaced version is kept whatever its age (going back to an earlier version).
      const force = new Set(c.keep ?? [])
      for (const e of c.upsert ?? []) {
        const r = yield get('SELECT * FROM entries WHERE id = ?', e.id)
        if (r) {
          const t = (yield get('SELECT max(saved) AS t FROM history WHERE entry = ?', e.id)).t
          if (force.has(e.id) || !t || Date.parse(now) - Date.parse(t) > HISTORY_EVERY_MS) {
            yield run('INSERT INTO history(entry, saved, deleted, data) VALUES (?, ?, ?, ?)', e.id, now, 0, JSON.stringify(rowToEntry(r)))
            yield* keep(e.id)
          }
        }
        yield run(`INSERT INTO entries(id, type, name, aliases, tags, fields, body, visibility, image, files, created, updated)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(id) DO UPDATE SET type = excluded.type, name = excluded.name, aliases = excluded.aliases, tags = excluded.tags,
          fields = excluded.fields, body = excluded.body, visibility = excluded.visibility, image = excluded.image, files = excluded.files,
          created = excluded.created, updated = excluded.updated`,
        e.id, e.type, e.name, j(e.aliases ?? []), j(e.tags ?? []), j(e.fields ?? {}), e.body ?? '', e.visibility, e.image ?? null, j(e.files), e.created, e.updated)
        yield* log('entry', e.id, 'put')
      }
      for (const r of c.relUpsert ?? []) {
        yield run(`INSERT INTO relations(id, a, b, kind, role, date_from, date_to, note, visibility) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(id) DO UPDATE SET a = excluded.a, b = excluded.b, kind = excluded.kind, role = excluded.role, date_from = excluded.date_from,
          date_to = excluded.date_to, note = excluded.note, visibility = excluded.visibility`,
        r.id, r.a, r.b, r.kind, r.role ?? null, j(r.from), j(r.to), r.note ?? null, r.visibility)
        yield* log('relation', r.id, 'put')
      }
      if (c.version != null) yield* setSetting('version', c.version)
      // the world's settings: each top-level part of meta that changed, and each play setting that changed
      if (c.meta) {
        const was = (yield* setting('meta')) ?? {}
        for (const k of new Set([...Object.keys(was), ...Object.keys(c.meta)])) {
          if (!LOCAL_META.has(k) && !same(was[k], c.meta[k])) yield* log('setting', `meta.${k}`, c.meta[k] == null ? 'delete' : 'put')
        }
        yield* setSetting('meta', c.meta)
      }
      for (const [k, v] of Object.entries(c.play ?? {})) {
        if (!PLAY_KEYS.includes(k)) continue
        if (!LOCAL_PLAY.has(k) && !same(yield* setting(k), v)) yield* log('setting', k, v == null ? 'delete' : 'put')
        yield* setSetting(k, v)
      }
      yield* setSetting('rev', rev + 1)
      return rev + 1
    })
  }

  /** A picture or file in images/ or files/ was written or removed (by this device, or as `origin` says). */
  function* logFile(ctx, rel, op, origin) {
    if (ctx.readOnly || !LOGGED_FILE.test(rel)) return
    yield run('INSERT OR REPLACE INTO changes(kind, key, op, at, device) VALUES (?, ?, ?, ?, ?)', 'file', rel, op, origin?.at ?? new Date().toISOString(), origin?.device ?? ctx.device)
  }
  /** The log's ID and its last sequence number. */
  function* logState() {
    return { log: yield* setting('changeLog'), seq: (yield get('SELECT max(seq) AS n FROM changes')).n ?? 0 }
  }
  /** What changed after sequence number `seq` (oldest first), at most `limit` lines. */
  function* changesSince(seq = 0, limit = 5000) {
    return yield all('SELECT seq, kind, key, op, at, device FROM changes WHERE seq > ? ORDER BY seq LIMIT ?', seq, limit)
  }
  /**
   * What changed after `seq`, for another device: each thing as it is now (an entry, a relation, a setting's value; a
   * picture or file by its path only), at most `limit` lines. An entry a relation in the batch points to comes along
   * when it changed again later (so the relation never arrives before its entry). `upTo` is the next `seq` to ask from.
   */
  function* changeBatch(ctx, seq = 0, limit = 2000) {
    const rows = yield* changesSince(seq, limit)
    const upTo = rows.length ? rows[rows.length - 1].seq : seq
    const more = !!(yield get('SELECT 1 FROM changes WHERE seq > ? LIMIT 1', upTo))
    const have = new Set(rows.map(r => `${r.kind}:${r.key}`))
    for (const r of rows.slice()) {
      if (r.kind !== 'relation' || r.op !== 'put') continue
      const x = yield get('SELECT * FROM relations WHERE id = ?', r.key)
      for (const id of x ? [x.a, x.b] : []) {
        const l = yield get("SELECT seq, kind, key, op, at, device FROM changes WHERE kind = 'entry' AND key = ?", id)
        if (l && l.seq > upTo && !have.has(`entry:${id}`)) { rows.push(l); have.add(`entry:${id}`) }
      }
    }
    const meta = (yield* setting('meta')) ?? {}
    const items = []
    for (const r of rows) {
      const item = { kind: r.kind, key: r.key, op: r.op, at: r.at, device: r.device }
      items.push(item)
      if (r.op !== 'put') continue
      if (r.kind === 'entry') { const x = yield get('SELECT * FROM entries WHERE id = ?', r.key); if (x) item.value = rowToEntry(x); else item.op = 'delete' }
      else if (r.kind === 'relation') { const x = yield get('SELECT * FROM relations WHERE id = ?', r.key); if (x) item.value = rowToRelation(x); else item.op = 'delete' }
      else if (r.kind === 'setting') item.value = r.key.startsWith('meta.') ? meta[r.key.slice(5)] ?? null : (yield* setting(r.key)) ?? null
    }
    // the world's data version: a device keeping its world at another one takes nothing from this (devicesync/devices.ts)
    return { log: yield* setting('changeLog'), device: ctx.device, version: (yield* setting('version')) ?? 1, upTo, more, items }
  }
  /** This copy's latest change to each of `ks` ("entry:<id>", "setting:meta.today" …): when and on which device. */
  function* linesOf(ks) {
    const out = {}
    for (const k of ks) {
      const i = k.indexOf(':')
      const r = yield get('SELECT at, device FROM changes WHERE kind = ? AND key = ?', k.slice(0, i), k.slice(i + 1))
      if (r) out[k] = { at: r.at, device: r.device }
    }
    return out
  }
  /** A new log ID (after the database was replaced by a backup): other devices then sync everything again. */
  function* newLog(ctx) { if (!ctx.readOnly) yield* setSetting('changeLog', newId()) }
  /** A fresh, empty log of its own (a copy just made from another device's world). */
  function* startOwnLog(ctx) { if (!ctx.readOnly) { yield run('DELETE FROM changes'); yield* newLog(ctx) } }
  /** The ids of every entry and connection (before a restore, to tell what the backup doesn't have). */
  function* ids() {
    return { entries: (yield all('SELECT id FROM entries')).map(r => r.id), relations: (yield all('SELECT id FROM relations')).map(r => r.id) }
  }
  /**
   * After a backup was restored: every entry, connection and setting is logged as changed now on this device, and what
   * was here before but isn't in the backup as deleted, so the restore spreads to the other devices (their newer
   * versions give way to it; History keeps them there).
   */
  function* logRestored(ctx, before) {
    if (ctx.readOnly) return
    const now = new Date().toISOString()
    const ins = (kind, key, op) => run('INSERT OR REPLACE INTO changes(kind, key, op, at, device) VALUES (?, ?, ?, ?, ?)', kind, key, op, now, ctx.device)
    const { entries, relations } = yield* ids(), es = new Set(entries), rs = new Set(relations)
    yield* tx(function* () {
      for (const id of entries) yield ins('entry', id, 'put')
      for (const id of before?.entries ?? []) if (!es.has(id)) yield ins('entry', id, 'delete')
      for (const id of relations) yield ins('relation', id, 'put')
      for (const id of before?.relations ?? []) if (!rs.has(id)) yield ins('relation', id, 'delete')
      const meta = (yield* setting('meta')) ?? {}
      for (const k of Object.keys(meta)) if (!LOCAL_META.has(k)) yield ins('setting', `meta.${k}`, 'put')
      for (const k of PLAY_KEYS) if (!LOCAL_PLAY.has(k) && (yield* setting(k)) != null) yield ins('setting', k, 'put')
    })
  }

  /** Earlier versions of an entry (newest first), including the last one if it was deleted. */
  function* history(id) {
    return (yield all('SELECT saved, deleted, data FROM history WHERE entry = ? ORDER BY saved DESC', id))
      .map(r => ({ saved: r.saved, deleted: !!r.deleted, entry: JSON.parse(r.data) }))
  }
  /** Entries that were deleted (their last version), newest first. */
  function* deleted() {
    return (yield all(`SELECT h.entry, h.saved, h.data FROM history h WHERE h.deleted = 1
      AND NOT EXISTS (SELECT 1 FROM entries e WHERE e.id = h.entry) ORDER BY h.saved DESC`))
      .map(r => ({ saved: r.saved, entry: JSON.parse(r.data) }))
  }
  /** Which of `paths` an earlier or deleted version still mentions (as it's written, or as a link in the text; in any
   * letter case, as Windows finds the file either way). */
  function* inHistory(paths) {
    const out = []
    for (const p of paths) if (yield get('SELECT 1 AS x FROM history WHERE instr(lower(data), lower(?)) > 0 OR instr(lower(data), lower(?)) > 0 LIMIT 1', p, encodeURI(p))) out.push(p)
    return out
  }
  /** SQLite's own check of the file. */
  function* integrity() { return (yield get('PRAGMA integrity_check')).integrity_check }

  return { init, tx, setting, setSetting, allow, load, create, save, logFile, logState, changesSince, changeBatch, linesOf, newLog, startOwnLog, ids, logRestored, history, deleted, inHistory, integrity }
}
