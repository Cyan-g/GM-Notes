// The names of the app's automatic database backups (data/backups/dndesk-<date and time>.sqlite), which of them to
// thin out as they age, and which go when they take up more room than BACKUP_CAP.

/** The folder in the data folder the automatic backups go to. */
export const BACKUP_DIR = 'backups'
/** An automatic backup's date and time in its file name: "2026-11-21-14-05-09". */
export const stampOf = (t: Date) => { const p = (n: number) => String(n).padStart(2, '0'); return `${t.getFullYear()}-${p(t.getMonth() + 1)}-${p(t.getDate())}-${p(t.getHours())}-${p(t.getMinutes())}-${p(t.getSeconds())}` }
/** An automatic backup's file name, with the parts of its date and time. */
export const BACKUP_NAME = /^dndesk-(\d{4})-(\d\d)-(\d\d)-(\d\d)-(\d\d)-(\d\d)\.sqlite$/
/** The backup the app makes just before a data upgrade: kept out of the thinning, but counted toward the cap. */
export const UPGRADE_NAME = /^dndesk-(\d{4})-(\d\d)-(\d\d)-(\d\d)-(\d\d)-(\d\d)-before-upgrade-from-v\d+\.sqlite$/
/** At most this much room for a world's automatic backups (about 55 copies of a 9 MB world). */
export const BACKUP_CAP = 500 * 1024 * 1024
/** Backups from the last 2 days are never deleted for room, however big they are. */
const CAP_SPARES_MS = 2 * 24 * 3600e3
const timeOf = (m: RegExpMatchArray) => new Date(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +m[6]).getTime()

/**
 * Which automatic backups to keep: everything from the last 2 hours, then the newest of each hour for 2 days,
 * of each day for 2 months, and of each month for good. `light` (a phone paired with a computer, which has the backups
 * that count): the newest of each day for 7 days only, nothing older. Files the app didn't name itself are never touched.
 */
export function backupsToDelete(names: string[], now = Date.now(), light = false): string[] {
  const dated = names.flatMap(n => {
    const m = n.match(BACKUP_NAME)
    return m ? [{ n, t: timeOf(m) }] : []
  }).sort((a, b) => b.t - a.t)
  const H = 3600e3, D = 24 * H
  const seen = new Set<string>()
  const drop: string[] = []
  for (const { n, t } of dated) {
    const age = now - t, at = new Date(t)
    if (age < 2 * H) continue
    if (light && age >= 7 * D) { drop.push(n); continue }
    const bucket = age < 2 * D ? `h${at.getFullYear()}-${at.getMonth()}-${at.getDate()}-${at.getHours()}`
      : age < 60 * D ? `d${at.getFullYear()}-${at.getMonth()}-${at.getDate()}`
      : `m${at.getFullYear()}-${at.getMonth()}`
    if (seen.has(bucket)) drop.push(n)
    else seen.add(bucket)
  }
  return drop
}

/**
 * Which backups to delete for room, after the thinning: while the app's backups (the automatic ones and those before an
 * upgrade) take up more than `cap` together, the oldest goes, but none from the last 2 days. Files the app didn't name
 * are neither counted nor touched.
 */
export function backupsOverCap(files: { name: string; size: number }[], now = Date.now(), cap = BACKUP_CAP): string[] {
  const ours = files.flatMap(f => {
    const m = f.name.match(BACKUP_NAME) ?? f.name.match(UPGRADE_NAME)
    return m ? [{ ...f, t: timeOf(m) }] : []
  }).sort((a, b) => a.t - b.t)
  let total = ours.reduce((s, f) => s + f.size, 0)
  const drop: string[] = []
  for (const f of ours) {
    if (total <= cap || now - f.t < CAP_SPARES_MS) break
    drop.push(f.name)
    total -= f.size
  }
  return drop
}
