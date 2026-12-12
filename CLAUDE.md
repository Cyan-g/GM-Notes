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

Feature-level ones: `items/ItemRow`, `items/RecipeTable`, `spells/SpellLink`, `spells/SpellPickTable`,
`spells/CastButtons`, `world/ProgressionTable`, `combat/FighterStatblock`.

- The second time the same markup is needed, make it a component (in `ui/` if it's generic) instead of copying it.
  Change the component when a case needs more; don't fork a copy.
- Page heads are `header.list-head` (h1 with its icon) with `v-stick`, together with the page's tabs.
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
