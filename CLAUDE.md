# Working agreements

## Ask before building

- Before implementing anything, ask the critical questions that are relevant: where the request leaves room for
  more than one reasonable design, scope or data shape, or where a choice is hard to undo (data model, stored
  formats, what gets deleted or overwritten, what ships to players).
- Skip questions with an obvious answer and ones the code, the README or earlier answers already settle. Don't
  ask just to confirm the plan.
- Ask them together, up front, before writing code, not one at a time mid-way.

## Suggest answers

- Every question comes with concrete answer suggestions made for this request: real options drawn from the code
  and data as they are (names, counts, what each choice would change), not generic yes/no.
- Put the recommended option first and mark it (Recommended), with a short note on its trade-off.
- Use multi-select when the options can be combined, and always leave room for the user's own answer.

# Keeping the code clean

## Where things go (`app/src`)

Every file lives in the folder of what it's about. Nothing new goes loose in `src/` (only `main.ts`, `App.vue`,
`style.css` and the `.d.ts` files are there).

- **Logic** (`.ts`):
  - `app/` (router and tabs, UI state, the ask dialog's plumbing, theme, title, sticky heads)
  - `data/` (the store, edits, migrations, the data check, backups, worlds, transfer)
  - `model/` (schema, types, lists, refs, text helpers)
  - `entries/` (descriptions, lookups, table columns, dashboards, cards)
  - `text/` (markdown and what's written in entries)
  - `world/` (calendar, family, NPCs, organizations, deities, timeline, travel, sessions, journal)
  - `rules/` (ruleset presets, conditions, money)
  - `combat/` (tracker, encounters, creatures, SRD monsters, summons)
  - `character/` (the sheet and everything that builds a character)
  - `items/` (items, gear, slots, inventory, crafting)
  - `spells/` (spells, spell slots)
  - `board/` (what the GM shows the table in a live session: the protocol, the GM's side, the players' side)
  - `panel/` (the TaleSpire panel, `panel.html`: the read-only page TaleSpire shows, and TaleSpire's API types;
    desktop only, `npm run build:android` leaves it out). The Symbiote TaleSpire opens first is in `app/symbiote/`:
    a file in each release (the workflow runs `symbiote/build.cjs`), downloaded by the app, never installed with it)
  - `sync/`, `devicesync/`, `storage/`, `composables/`, `directives/`
- **Components:**
  - `ui/` (generic building blocks that know no feature)
  - `layout/` (the app's shell: top bar, tab strip, menus, switcher, start screen)
  - `dialogs/` (dialogs that stand alone)
  - `entry/` (parts of any entry page)
  - `world/` (places, organizations, classes, species and other world views)
  - `sheet/` (the character sheet)
  - `items/`, `spells/`, `combat/`, `board/`
  - `edit/` (edit forms and inputs)
  - `journal/`, `wizard/`
  - `views/` holds one page per route. Keep it thin: a page puts components together, the logic lives in the folders above.
- A file over ~400 lines usually hides a component or two: split it when you're in there anyway.

## Reuse before writing markup

Check `components/ui` first. Use what's there instead of writing the markup again:

| For | Use |
|---|---|
| Every dialog | `ModalFrame` |
| An entry in a pop-up | `entry/EntryPopup` |
| Search or filters above a list | `FilterBar` |
| A table | `DataTable` (entries with sorting and facets) or `ScrollTable` |
| Rows to add and remove in a form | `EditTable` (with `MoveButtons` for order) |
| Pick one | `SegButtons` |
| Pick several | `ChipPicker` (`AbilityPicker` for STR…CHA) |
| A named on/off | `ToggleChip` |
| A list of entries | `entry/EntryLinkList` |
| A page's heading and its main buttons | `InTopBar` (in the top bar on a phone; `tools` for buttons) |

Feature-level ones: `items/ItemRow`, `items/RecipeTable`, `spells/SpellLink`, `spells/SpellPickTable`,
`spells/CastButtons`, `world/ProgressionTable`, `combat/FighterStatblock`.

- The second time the same markup is needed, make it a component (in `ui/` if it's generic) instead of copying it.
  Change the component when a case needs more; don't fork a copy.
- Page heads are `header.list-head` (h1 with its icon) with `v-stick`, together with the page's tabs. The h1 goes in
  `InTopBar`, and so do the head's main buttons (`InTopBar tools`; a label in `.bar-label` is left out in the bar).
- A page that is only a table gets `.table-page`, so the table scrolls inside and the page doesn't.

## Styles

- The app's CSS is one file per feature in `styles/app/`, named like the component folders. `style.css` imports them
  in order, and that order is the cascade.
- Put a rule in its feature's file, next to its kin. There is no "misc" or "later" file.
- Shared building blocks style in `ui.css`.
- The decorative styles (`styles/wax.css`, `illuminated.css`, `runecarved.css`, `styles/base.css`) load after and
  restyle the app's classes. Keep the class names a component renders, or update those files too.
- Moving CSS between files can change which rule wins. Compare computed styles before and after, not just how it looks.

## Writing code here

- Every file starts with a short comment saying what it is for. Comments say what a thing is for, in plain English;
  no noise comments.
- Keep each file's line endings (some are CRLF). Never `sed -i`: it strips the CRs.
- Before saying it's done, run these in `app/`:
  - `npx vue-tsc --noEmit`
  - `npm test`
  - `npm run check:templates`: a component used but not imported passes the other checks and only shows as a
    missing part of the page.
  - `npx vite build`
- Then open the changed pages in the running app.

# The Android app

## What it is

- The same Vue app in a Capacitor 7 WebView: `app/android/` (app ID `io.github.cyan_g.gm_notes`, Android 10 and up).
  Phones stay in landscape and hide the system bars (`MainActivity.java`, smallest width under 600dp); tablets turn
  freely and keep the desktop layout.
- `src/android/bridge.ts` answers the same `window.dndesk` calls as `electron/preload.cjs` and the main process (`main.cjs` with
  `worlds.cjs`, `sharing.cjs`, `sharedComputer.cjs`, `pdf.cjs`, `dbWorkers.cjs`, `devices.cjs`, `live.cjs`), from the
  app's private storage: each world in `files/worlds/<folder>/`, its database `w_<folder>` through
  `@capacitor-community/sqlite`, settings in Preferences.
- The database rules are shared: `app/shared/worldLogic.js` (generators that ask for one SQL statement at a time).
  `electron/db.cjs` runs them synchronously on the desktop, `src/android/worldDb.ts` asynchronously on the phone.
  Change saving, history or the change log there only; `tests/worldLogicAsync.mjs` checks that both agree.
- The phone only connects out, it never runs a server. `android/.../LanPlugin.java` does plain HTTP, event streams and
  the UDP broadcast. `src/android/liveClient.ts` joins a GM's live session (the world, the board, trades, sending
  characters); `src/android/devicesClient.ts` pairs with a computer and syncs both ways, pushing through
  `POST /changes` and `POST /file` in `electron/devices.cjs`. A phone never hosts a session or shows a pairing code.
- Work in progress keeps going when the app leaves the screen: wrap a long job in `startWork` / `keepWorking` from
  `src/app/backgroundWork.ts` (jobs under `withProgress` already are). On the phone that starts `WorkService.java`, a
  foreground service with a notification that keeps the app and its WebView from being frozen until the last piece of
  work ends; nothing new is started from the background (Android refuses it). The desktop window isn't throttled when
  hidden (`backgroundThrottling: false` in `main.cjs`).
- Not on Android: printing, folders and Explorer, the shared Drive folder, hosting, exporting or restoring a world.
  Deleting a world from the Worlds list deletes it for good; the list says so.

## When you change the desktop app

- A new call on the bridge (`Bridge` in `src/storage/desktop.ts`) needs an Android answer in `bridge.ts`; `vue-tsc`
  fails until it has one. For something a phone can't do, answer with `notHere(...)` or nothing, and hide the control
  with `android` from `src/app/shell.ts`.
- A change to the live-session or device protocol (`electron/live.cjs`, `devices.cjs`) needs the same change on the
  phone's side, in `liveClient.ts` or `devicesClient.ts`.
- Phones: `html.short` (a screen at most 500px tall, `short` in `src/app/shell.ts`) and `(pointer: coarse)`. Their rules
  are in `styles/app/touch.css`, which `style.css` imports last. New sticky bars, fixed heights or wide tables need a
  look on a short screen.
- Dragging on a touchscreen comes from `src/app/touchDrag.ts`: a press-and-hold sends the same HTML5 drag events, so
  drag handlers keep using `ev.dataTransfer?.`. Anything that can only be done by dragging also needs a button (as
  *Move to…*, *Put in*, *Store in the treasury*). A tip (`data-tip` or `title`) shows on a long press.

## Building and trying it

- On this PC: the SDK in `C:\Android\Sdk`, JDK 21 in `C:\Android\jdk21` (Gradle needs JDK 24 or older), emulators
  `phone` and `tablet` in `C:\Android\avd`. Build on `C:`, never on a FAT32 stick.
- Trying page changes live: run `npx vite --port 5173` in `app/`, then `CAP_DEV_URL=http://localhost:5173 npx cap sync
  android`, `./gradlew assembleDebug` in `app/android`, `adb install -r app/build/outputs/apk/debug/app-debug.apk` and
  `adb reverse tcp:5173 tcp:5173`. Changes to Java, the manifest or the plugins need the APK rebuilt; page changes don't.
  A plain `npx cap sync android` takes the dev address out again (the release build does that itself).

## Releasing it

- The version tag's workflow also builds the signed APK (job `android`, `GM-Notes-<version>-Android.apk` in the release) from
  four repository secrets: `ANDROID_KEYSTORE_BASE64`, `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS`,
  `ANDROID_KEY_PASSWORD`. Without them the release still goes out, without the APK and without an error.
- The user keeps the signing key offline. Every update has to be signed with it: with another key, phones can only
  install the app again from scratch, which deletes its worlds.
- The APK's versionCode comes from `package.json`: major × 10000 + minor × 100 + patch, so minor and patch stay below 100.
- Capacitor, its plugins and `@noble/hashes` stay in `devDependencies`. Vite bundles what the pages use, and Capacitor
  finds its plugins there too. As `dependencies`, electron-builder copied them into the desktop app, and the macOS
  universal build of v2.0.0 failed on that.
- Before a release, try syncing with a phone and joining a live session, on the emulator or a phone.
