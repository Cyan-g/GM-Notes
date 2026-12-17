// The action icons on buttons (edit, done, close, swap, …): simple line drawings of our own on a 24 x 24 grid, drawn by
// <Ico n="…"> (components/ui/Ico.vue) in the text colour, the same in every font. Stroked parts are drawn by the icon's
// line (styles/app/base.css .ai); parts with class "f" are filled. The page and table icons are game-icons.net (ui.ts).

const f = (d: string) => `<path class="f" d="${d}"/>`
const p = (d: string) => `<path d="${d}"/>`

export const ACTION_ICONS = {
  edit: p('M4 20h4L19 9l-4-4L4 16z') + p('M13.5 6.5l4 4'),
  done: p('M5 12.5l4.5 4.5L19 7'),
  close: p('M6.5 6.5l11 11M17.5 6.5l-11 11'),
  plus: p('M12 5v14M5 12h14'),
  minus: p('M5 12h14'),
  swap: p('M4 8.5h15M15 5l3.5 3.5L15 12') + p('M20 15.5H5M9 12l-3.5 3.5L9 19'),
  flag: p('M6 21V3.5') + p('M6 4.5h12l-3 4 3 4H6'),
  attack: p('M4 4l11.5 11.5M14 18l4-4M16 16l4 4') + p('M20 4L8.5 15.5M6 14l4 4M8 16l-4 4'),
  settings: p('M12 3v2.5M12 18.5V21M3 12h2.5M18.5 12H21M5.6 5.6l1.8 1.8M16.6 16.6l1.8 1.8M5.6 18.4l1.8-1.8M16.6 7.4l1.8-1.8') + p('M16.5 12a4.5 4.5 0 1 1-9 0a4.5 4.5 0 1 1 9 0z'),
  star: f('M12 3l2.7 5.6 6.1.8-4.5 4.2 1.1 6.1L12 16.8l-5.4 2.9 1.1-6.1-4.5-4.2 6.1-.8z'),
  starOff: p('M12 3.5l2.6 5.3 5.8.8-4.2 4 1 5.8L12 16.6l-5.2 2.8 1-5.8-4.2-4 5.8-.8z'),
  undo: p('M4 4.5V10h5.5') + p('M4.6 10A8 8 0 1 1 6 16.8'),
  round: p('M20 4.5V10h-5.5') + p('M19.4 10A8 8 0 1 0 18 16.8'),
  play: f('M7 4.5l12.5 7.5L7 19.5z'),
  back: f('M17 4.5L4.5 12 17 19.5z'),
  first: p('M5.5 4.5v15') + f('M19 4.5L8 12 19 19.5z'),
  last: f('M5 4.5L16 12 5 19.5z') + p('M18.5 4.5v15'),
  // going back and forward through the pages (the top bar)
  arrowLeft: p('M19.5 12H4.5M10.5 6l-6 6 6 6'),
  arrowRight: p('M4.5 12h15M13.5 6l6 6-6 6'),
  up: p('M6 15l6-6 6 6'),
  down: p('M6 9l6 6 6-6'),
  /** the one caret: a list opens below (dropdowns, split buttons, open groups) */
  caret: f('M5.5 9h13L12 16.5z'),
  /** a closed group */
  caretRight: f('M9 5.5v13l7.5-6.5z'),
  sortUp: f('M5.5 15h13L12 7.5z'),
  more: f('M4 12a2 2 0 1 0 4 0a2 2 0 1 0-4 0zM10 12a2 2 0 1 0 4 0a2 2 0 1 0-4 0zM16 12a2 2 0 1 0 4 0a2 2 0 1 0-4 0z'),
  copy: p('M9 9h11v11H9z') + p('M5 15H4V4h11v1'),
} as const

export type ActionIcon = keyof typeof ACTION_ICONS
