// The phone's keeper for work in progress (app/backgroundWork.ts): WorkService.java, through the app's own plugin,
// keeps the app running with a notification while there's work, and lets it go when there's none.
import { setKeeper } from '../app/backgroundWork'
import { system } from './systemPlugin'

export function keepWorkGoing() {
  setKeeper({
    show: (text, done, total) => { void system.keepWorking({ text, done, total }).catch(() => undefined) },
    done: () => { void system.doneWorking().catch(() => undefined) },
  })
}
