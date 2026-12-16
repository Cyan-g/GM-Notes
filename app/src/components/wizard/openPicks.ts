// The creator's open picks (marked .wz-todo by the steps): going to the first one, as "Next open pick", the phone row's
// "N to choose", the creator's first Next press (CharacterWizard) and a list's page (WzChooser) do. On a phone a picked
// species', background's or feat's own choices are only on its page: the creator asks the step's list to open it.

/** Scroll to the first open pick shown in `root` (a phone's list keeps the computer's details hidden), focus it and
 * flash it; false when nothing shown there is open. */
export function goToOpen(root: ParentNode | null | undefined): boolean {
  const el = [...(root?.querySelectorAll<HTMLElement>('.wz-todo') ?? [])].find(x => x.getClientRects().length > 0)
  if (!el) return false
  el.scrollIntoView({ block: 'center', behavior: 'smooth' })
  const f = el.matches('input, select, button, textarea, [tabindex]') ? el : el.querySelector<HTMLElement>('input, select, button, textarea, [tabindex]')
  f?.focus({ preventScroll: true })
  el.classList.remove('wz-flash'); void el.offsetWidth; el.classList.add('wz-flash')
  return true
}

/** Sent by the creator when the step's open picks aren't on the screen: a list (WzChooser) on a phone opens its
 * picked one's page and sets `detail.handled`. */
export const OPEN_PICKED = 'wz-open-picked'
/** Ask the step's list to open its picked one's page; whether one did. */
export function openPicked(): boolean {
  const ev = new CustomEvent<{ handled: boolean }>(OPEN_PICKED, { detail: { handled: false } })
  document.dispatchEvent(ev)
  return ev.detail.handled
}
