// Small helpers for reading the page's form controls in event handlers.

/** The value of the input, select or textarea an event came from. */
export const inputValue = (ev: Event) => (ev.target as HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement).value
/** The number typed in the input an event came from: 0 when it's empty or not a number. */
export const inputNumber = (ev: Event) => Number(inputValue(ev)) || 0
/** The number in a typed text ("+5" too): undefined when it's empty (or only spaces) or not a number. */
export const numberOrNone = (raw: string) => { const n = raw.trim() === '' ? NaN : Number(raw.trim()); return Number.isFinite(n) ? n : undefined }
/** The number typed in the input an event came from: undefined when it's empty. */
export const inputNumberOrNone = (ev: Event) => numberOrNone(inputValue(ev))
