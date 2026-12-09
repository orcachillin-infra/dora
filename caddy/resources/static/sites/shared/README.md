# shared

a small css library for max's projects: reset, tokens, base styles, components, and utilities.

## build

```sh
npm install
npm run build       # dist/shared.css
npm run build:min   # dist/shared.min.css
npm run watch       # rebuild on change
```

## usage

link the compiled css from any page:

```html
<link rel="stylesheet" href="/shared.css">
```

since everything is driven by css custom properties, you can retheme without touching the library:

```css
:root {
  --accent: hotpink;
  --bg: #111;
}
```

themes are set with `<html data-theme="...">`:

- (none) — black, the default
- `light`
- `solarized`
- `indigo` — dark blue/purple
- `ocean` — deep navy with aqua accents

borders are gone everywhere — components separate via background contrast instead.

## terminal renderer

a tiny xterm.js wrapper bundled with vite:

```js
import { createTerminal, applyTheme } from "/terminal.js";

const term = createTerminal({
  container: document.getElementById("term"),
  echo: true,           // local line editor: word movement, selection, editing
  smoothCursor: true,   // lerp the cursor between positions
  prompt: "❯ ",         // prefix drawn before the input (ansi ok)
  complete: (word) =>   // tab completion candidates
    ["help", "deploy", "restart"].filter((c) => c.startsWith(word)),
  onLine: (line) => term.write(`$ ${line}\r\n`),
});
```

the line editor also has arrow-key history (up/down recall, with draft restore) and tab completion.

the terminal reads its colors from the shared css vars, so it follows the active theme. call `applyTheme(term)` after switching themes.

build with `npm run build:js` (outputs `dist/terminal.js` + `dist/ui.js` + copies xterm's css to `dist/xterm.css`).

## ui helpers

tiny zero-dep js for the interactive components:

```js
import { toast, initModal, initTabs } from "/ui.js";

toast("deployed", { type: "success", title: "dora" });
initModal(document.querySelector("dialog.modal")); // backdrop-click closes
initTabs(document.querySelector(".tabs"));          // .tab click toggles .is-active
```

## layout

```
src/
  _tokens.scss      design tokens as css vars (colors, spacing, type)
  _reset.scss       modern reset
  _base.scss        element defaults
  components/       buttons, cards, nav, forms, tables, toasts, modals,
                    tabs, tooltips, breadcrumbs, pagination, sidebar,
                    skeletons, kbd, progress, spinners, status dots,
                    code, empty state, divider
  utilities/        spacing, display, text helpers
  ts/
    terminal.ts     xterm wrapper, themed from tokens
    ui.ts           toast/modal/tab helpers
  lib.scss          css entry point
dist/               compiled output (what you serve)
```