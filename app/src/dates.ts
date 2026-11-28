// Real-world dates and times, one way everywhere: "28 Nov 2026", "28 Nov 2026, 11:54", "11:54" (24-hour), and
// "2 h ago" for recent things (devices, sync) with the full date beside it on hover. In-world dates are store.ts formatDate.

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const two = (n: number) => String(n).padStart(2, '0')
const toDate = (t: string | number | Date | null | undefined) => {
  if (t == null || t === '') return null
  const d = t instanceof Date ? t : new Date(t)
  return isNaN(+d) ? null : d
}

/** "28 Nov 2026"; '' for nothing or a date that can't be read. */
export function dayText(t: string | number | Date | null | undefined): string {
  const d = toDate(t)
  return d ? `${d.getDate()} ${MONTHS[d.getMonth()]} ${d.getFullYear()}` : ''
}

/** "11:54" */
export function timeText(t: string | number | Date | null | undefined): string {
  const d = toDate(t)
  return d ? `${two(d.getHours())}:${two(d.getMinutes())}` : ''
}

/** "28 Nov 2026, 11:54" */
export function dateTimeText(t: string | number | Date | null | undefined): string {
  const d = toDate(t)
  return d ? `${dayText(d)}, ${timeText(d)}` : ''
}

/** "just now", "5 min ago", "2 h ago" up to two days, then "28 Nov 2026". */
export function agoText(t: string | number | Date | null | undefined, now = Date.now()): string {
  const d = toDate(t)
  if (!d) return ''
  const m = Math.round((now - +d) / 60000)
  return m < 1 ? 'just now' : m < 60 ? `${m} min ago` : m < 48 * 60 ? `${Math.round(m / 60)} h ago` : dayText(d)
}
