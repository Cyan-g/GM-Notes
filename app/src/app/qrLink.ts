// What a QR code on the computer's screen holds, so a phone can scan it instead of typing an address and a code: joining
// the GM's live session (PublishDialog → QR, LiveJoin scans it) or pairing the user's own phone (DevicesDialog → QR,
// AddDevice scans it). A short link,
//   gmnotes://join?c=K7QM-4XPT&a=192.168.1.20,10.0.0.5&p=47100
// with the code, the computer's addresses on the network (the phone tries them in turn) and its port.

export interface QrLink {
  /** join: a GM's live session; pair: the user's own computer showing a pairing code. */
  kind: 'join' | 'pair'
  code: string
  addresses: string[]
  port?: number
}

const CODE = /^[A-Z0-9]{4}-?[A-Z0-9]{4}$/i
// an IPv4 address or a host name (Tailscale's, a .local one): no paths, no spaces, no user info
const HOST = /^[a-z0-9]([a-z0-9.-]{0,251}[a-z0-9])?$/i

/** The text of the QR code. */
export function qrLink(l: QrLink): string {
  const q = [`c=${encodeURIComponent(l.code)}`, `a=${l.addresses.map(encodeURIComponent).join(',')}`]
  if (l.port) q.push(`p=${l.port}`)
  return `gmnotes://${l.kind}?${q.join('&')}`
}

/** A scanned text read back; null for anything else (another QR code, a web link, a damaged one). */
export function readQrLink(text: string): QrLink | null {
  const m = /^gmnotes:\/\/(join|pair)\?(.*)$/i.exec(text.trim())
  if (!m) return null
  const q = new URLSearchParams(m[2])
  const code = (q.get('c') ?? '').toUpperCase()
  const addresses = (q.get('a') ?? '').split(',').map(s => s.trim()).filter(s => HOST.test(s)).slice(0, 8)
  const port = q.has('p') ? Number(q.get('p')) : undefined
  if (!CODE.test(code) || !addresses.length) return null
  if (port !== undefined && !(Number.isInteger(port) && port > 0 && port < 65536)) return null
  return { kind: m[1].toLowerCase() as QrLink['kind'], code, addresses, ...(port ? { port } : {}) }
}

/** Where to try, in order: "host", or "host:port" when it isn't the usual port. */
export function targetsOf(l: QrLink, usualPort: number): string[] {
  return l.addresses.map(a => (l.port && l.port !== usualPort ? `${a}:${l.port}` : a))
}
