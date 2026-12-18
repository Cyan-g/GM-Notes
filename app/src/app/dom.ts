// Small helpers for reading the page's form controls in event handlers.

/** The value of the input, select or textarea an event came from. */
export const inputValue = (ev: Event) => (ev.target as HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement).value
/** The number typed in the input an event came from: 0 when it's empty or not a number. */
export const inputNumber = (ev: Event) => Number(inputValue(ev)) || 0
/** The number in a typed text ("+5", and "−1" with a printed minus or dash, too): undefined when it's empty (or only
 * spaces) or not a number. */
export const numberOrNone = (raw: string) => { const t = raw.trim().replace(/^[\u2212\u2013]/, '-'); const n = t === '' ? NaN : Number(t); return Number.isFinite(n) ? n : undefined }
/** A typed bonus: null when it's emptied, undefined when what's typed isn't a number (the old value stays). */
export const bonusOrNone = (raw: string) => (raw.trim() === '' ? null : numberOrNone(raw))
/** The number typed in the input an event came from: undefined when it's empty. */
export const inputNumberOrNone = (ev: Event) => numberOrNone(inputValue(ev))
