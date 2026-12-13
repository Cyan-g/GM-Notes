// Opening a picture or attached file whole (a map, a picture in a text opened large, a PDF): on a phone's light copy
// (lightCopy.ts) it may be only a preview here, or not here at all, and comes from the paired computer first.
import { tell } from '../app/ask'
import { busy } from '../app/busy'
import { state } from '../data/store'
import { devices } from './devices'
import { desktop } from '../storage/desktop'

/** A URL of the whole picture or file. `quiet`: when the computer can't be reached, the preview does (a picture) and
 * nothing is said; otherwise it says so. */
export async function openFull(path: string, quiet = false): Promise<string | null> {
  const s = state.storage
  if (!s) return null
  // a computer has everything: as before
  if (!s.fullUrl || !desktop?.devices.fetchMissing) return s.fileUrl(path)
  let url: string | null = null
  await busy(`full:${path}`, 'Getting it from your computer', async () => { url = await s.fullUrl!(path) })
  if (url) return url
  if (quiet) return s.fileUrl(path)
  const pc = devices.status?.devices.map(d => d.name).join(' or ') || 'your computer'
  void tell("It's on your computer", `Only ${pc} has this one, and it can't be reached right now. It comes the first time it's opened while ${pc} is on the same Wi-Fi, and stays on this phone then.`)
  return null
}
