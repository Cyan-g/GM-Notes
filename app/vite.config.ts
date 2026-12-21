import { defineConfig, type Plugin } from 'vite'
import vue from '@vitejs/plugin-vue'
import path from 'node:path'
import { createRequire } from 'node:module'

const DATA = path.resolve(import.meta.dirname, '../data')
const require = createRequire(import.meta.url)
// how the world goes over HTTP (the database calls and the pictures and files): shared with the desktop app
const { handleDb, handleData, relOf } = require('./electron/dbHttp.cjs')

// Dev only: serve and save the data folder's pictures and files over HTTP, so the pages can be tested in a
// browser. The desktop app talks to the folder directly.
function devData(): Plugin {
  return {
    name: 'dev-data',
    configureServer(server) {
      server.middlewares.use('/__data', (req, res) => handleData(req, res, relOf(req.url), { root: DATA, write: true }))
    },
  }
}

// Dev only: the world's database for the app in the browser, through the same code the desktop app uses
// (electron/db.cjs). Read-only unless the page was opened with `?write` (it then sends x-dndesk-write).
function devDb(): Plugin {
  const { WorldDb } = require('./electron/db.cjs')
  let ro: any = null, rw: any = null
  const open = (write: boolean) => {
    if (!WorldDb.exists(DATA)) return null
    if (write) { ro?.close(); ro = null; return (rw ??= new WorldDb(DATA)) }
    return rw ?? (ro ??= new WorldDb(DATA, { readOnly: true }))
  }
  return {
    name: 'dev-db',
    configureServer(server) {
      server.middlewares.use('/__db', (req, res) => handleDb(req, res, relOf(req.url), {
        open, root: DATA, write: req.headers['x-dndesk-write'] === '1', readOnly: 'The dev server is read-only; add ?write to the address.',
      }))
    },
  }
}

// Built pages only (the dev server needs its own scripts): a content security policy, so even HTML that got past the
// cleaning of entry text (markdown.ts) can't run code. Scripts only from the app's own files (no inline ones, no
// onerror=…), no frames or plugins; pictures also from data: and blob: URLs (the data folder's) and the web; requests only
// to the app itself and GitHub's API (the Android app's check for a newer release, src/android/bridge.ts).
const CSP = [
  "default-src 'self'", "script-src 'self'", "style-src 'self' 'unsafe-inline'", "img-src 'self' data: blob: https:",
  "font-src 'self' data:", "media-src 'self' data: blob:", "connect-src 'self' data: blob: https://api.github.com",
  "object-src 'none'", "frame-src 'none'", "base-uri 'none'", "form-action 'none'",
].join('; ')
function csp(): Plugin {
  return {
    name: 'csp',
    apply: 'build',
    transformIndexHtml: html => html.replace('<meta charset="UTF-8" />', `<meta charset="UTF-8" />\n    <meta http-equiv="Content-Security-Policy" content="${CSP}" />`),
  }
}

export default defineConfig(({ mode }) => ({
  plugins: [vue(), devData(), devDb(), csp()],
  // The desktop app loads the built pages from files, so their links must be relative.
  base: './',
  server: { port: 5199 },
  // The TaleSpire panel (panel.html) is the desktop app's only: the Android build (`--mode android`) leaves it out.
  build: { rolldownOptions: { input: { index: path.resolve(import.meta.dirname, 'index.html'), ...(mode === 'android' ? {} : { panel: path.resolve(import.meta.dirname, 'panel.html') }) } } },
}))
