// What went wrong, said for people: a message from the desktop side loses its "Error invoking remote method 'fs:read':
// Error:" wrapping, and the system's file errors (ENOENT, EACCES…) become a sentence. The full text stays available as
// the details (errorDetail), shown behind a "Details" toggle where an error has room for it.

const IPC = /^Error invoking remote method '[^']+': (Error: )?/

/** The message without the desktop wrapping: what the error itself says. */
export function errorDetail(e: unknown): string {
  const m = e instanceof Error ? e.message : String(e ?? '')
  return m.replace(IPC, '').trim()
}

const pathIn = (m: string) => /'([^']+)'/.exec(m)?.[1]
const named = (p?: string) => (p ? ` (${p.split(/[\\/]/).pop()})` : '')

/** A sentence for people: the file errors in words, anything else as it says itself. */
export function errorText(e: unknown): string {
  const m = errorDetail(e)
  const code = /^(E[A-Z]+)\b/.exec(m)?.[1] ?? (e as { code?: string } | null)?.code
  const p = pathIn(m)
  switch (code) {
    case 'ENOENT': return `A file it needs isn't there${named(p)}: it may have been moved or deleted.`
    case 'EACCES': case 'EPERM': return `Windows didn't allow access to a file${named(p)}. It may be read-only, or open in another program.`
    case 'EBUSY': return `A file${named(p)} is in use by another program. Close it there and try again.`
    case 'ENOSPC': return 'The disk is full. Make some room and try again.'
    case 'EROFS': return 'The drive is read-only, so nothing can be saved there.'
  }
  return m || 'Something went wrong.'
}
