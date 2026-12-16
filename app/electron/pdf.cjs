// Printing to PDF: the cards' print layout and any page in its print styles (⚙ → Print this page, Ctrl+P), each
// saved where the user says and opened. Needs nothing from the rest of the app. Moved out of main.cjs.
const { app, BrowserWindow, dialog, ipcMain, shell } = require('electron')
const fs = require('node:fs')
const path = require('node:path')

/** Registers the PDF handlers (cards:make-pdf, cards:pdf, page:pdf). */
module.exports = function registerPdf() {
  // ---------- cards: the page's print layout as a PDF (made first, so the window can show it working), then saved
  // where the user says and opened ----------
  let cardsPdf = null
  ipcMain.handle('cards:make-pdf', async (e, pageSize) => {
    cardsPdf = await e.sender.printToPDF({ pageSize: pageSize === 'Letter' ? 'Letter' : 'A4', printBackground: true, preferCSSPageSize: false, margins: { marginType: 'none' } })
    return cardsPdf.length
  })
  ipcMain.handle('cards:pdf', async (e, pageSize, name) => {
    const win = BrowserWindow.fromWebContents(e.sender)
    const pdf = cardsPdf ?? await e.sender.printToPDF({ pageSize: pageSize === 'Letter' ? 'Letter' : 'A4', printBackground: true, preferCSSPageSize: false, margins: { marginType: 'none' } })
    cardsPdf = null
    const safe = String(name || 'Cards').replace(/[\\/:*?"<>|]+/g, '').trim() || 'Cards'
    const r = await dialog.showSaveDialog(win, { title: 'Save the cards', defaultPath: path.join(app.getPath('documents'), `${safe}.pdf`), filters: [{ name: 'PDF', extensions: ['pdf'] }] })
    if (r.canceled || !r.filePath) return null
    fs.writeFileSync(r.filePath, pdf)
    shell.openPath(r.filePath)
    return r.filePath
  })

  // ---------- a page as a PDF (⚙ → Print this page, Ctrl+P): the page in its print styles, saved where the user says
  // and opened ----------
  ipcMain.handle('page:pdf', async (e, pageSize, name) => {
    const win = BrowserWindow.fromWebContents(e.sender)
    const pdf = await e.sender.printToPDF({ pageSize: pageSize === 'Letter' ? 'Letter' : 'A4', printBackground: true, margins: { marginType: 'custom', top: 0.55, bottom: 0.55, left: 0.55, right: 0.55 } })
    const safe = String(name || 'Page').replace(/[\\/:*?"<>|]+/g, '').trim() || 'Page'
    const r = await dialog.showSaveDialog(win, { title: 'Save the page as a PDF', defaultPath: path.join(app.getPath('documents'), `${safe}.pdf`), filters: [{ name: 'PDF', extensions: ['pdf'] }] })
    if (r.canceled || !r.filePath) return null
    fs.writeFileSync(r.filePath, pdf)
    shell.openPath(r.filePath)
    return r.filePath
  })
}
