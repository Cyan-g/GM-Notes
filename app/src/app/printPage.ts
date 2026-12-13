// Printing the open page (⚙ → Print this page, Ctrl+P): in the desktop app a PDF, saved where the user says and opened
// (as Print cards does); in a browser, its print dialog. The print styles (styles/app/print.css) set it in ink on white
// whatever the theme, without the app's menus, buttons and ornaments.
import { desktop } from '../storage/desktop'
import { finish, stage } from './progress'
import { tell } from './ask'
import { withFullLayout } from './shell'

/** US and Canadian systems print on Letter, everyone else on A4. */
const paper = (): 'A4' | 'Letter' => (/^en-(US|CA)\b/i.test(navigator.language) ? 'Letter' : 'A4')

export async function printPage() {
  if (!desktop) { window.print(); return }
  // the file is named after the page: the window's title without the world's name
  const name = document.title.split(' · ')[0] || 'GM Notes'
  try {
    await stage('Printing the page', 'Making the PDF')
    try { await withFullLayout(() => desktop!.pagePdf(paper(), name)) } finally { finish() }
  } catch (e) { void tell("The page couldn't be printed", (e as Error).message) }
}
