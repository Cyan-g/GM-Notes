// What tells two copies of a world apart (the "Which is this?" comparison, src/components/dialogs/WhichCopy.vue): how
// many entries, when one last changed, how many players send their characters, and the GM world it follows. Shared by
// the desktop (electron/main.cjs), the Android app (src/android/bridge.ts) and the page (for the open world).

/** `data`: a world's loaded database (entries, meta, follow). */
export function summarizeWorld(data) {
  const entries = Object.values(data?.entries ?? {})
  let lastChange = ''
  for (const e of entries) if (typeof e?.updated === 'string' && e.updated > lastChange) lastChange = e.updated
  return {
    entries: entries.length,
    lastChange: lastChange || null,
    players: Object.keys(data?.meta?.fromPlayers ?? {}).length,
    follows: data?.follow ? String(data.follow.title ?? '') || 'a GM world' : null,
  }
}
