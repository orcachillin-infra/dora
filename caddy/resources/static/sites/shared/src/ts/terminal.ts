import { Terminal } from "@xterm/xterm";
import { FitAddon } from "@xterm/addon-fit";

export interface TerminalOptions {
  /** element to render into */
  container: HTMLElement;
  /** rows x cols before the first fit */
  rows?: number;
  cols?: number;
  /** font family override, defaults to whatever --font-sans resolves to */
  fontFamily?: string;
  /** local line editor: echo, word/char cursor movement, selection highlighting */
  echo?: boolean;
  /** animate the cursor between positions (requires echo: true) */
  smoothCursor?: boolean;
  /** called when the user submits a line */
  onLine?: (line: string) => void;
  /** prefix drawn before the input, e.g. "❯" or "user@host $". ansi ok. */
  prompt?: string;
  /** tab completion: given the word at the cursor, return candidates */
  complete?: (word: string) => string[] | Promise<string[]>;
  /** max history entries kept, defaults to 100 */
  historySize?: number;
}

// pull a css custom property off :root at runtime so the terminal
// follows whichever shared theme is active
function cssVar(name: string, fallback: string): string {
  const value = getComputedStyle(document.documentElement)
    .getPropertyValue(name)
    .trim();
  return value || fallback;
}

export function terminalTheme() {
  const bg = cssVar("--bg", "#000000");
  const fg = cssVar("--fg", "#e9ecef");
  return {
    background: bg,
    foreground: fg,
    cursor: cssVar("--accent", "#4dabf7"),
    cursorAccent: bg,
    // visible selection in case xterm's own selection ever shows
    selectionBackground: cssVar("--accent", "#4dabf7"),
    selectionForeground: cssVar("--bg", "#000000"),
    // map the shared accent/semantic colors into xterm's 16-color palette
    black: cssVar("--c-gray-900", "#212529"),
    red: cssVar("--danger", "#ff6b6b"),
    green: cssVar("--success", "#69db7c"),
    yellow: cssVar("--warning", "#ffd43b"),
    blue: cssVar("--accent", "#4dabf7"),
    magenta: cssVar("--link", "#1c7ed6"),
    cyan: cssVar("--link", "#1c7ed6"),
    white: cssVar("--fg", "#e9ecef"),
    brightBlack: cssVar("--fg-muted", "#868e96"),
    brightRed: cssVar("--danger", "#ff6b6b"),
    brightGreen: cssVar("--success", "#69db7c"),
    brightYellow: cssVar("--warning", "#ffd43b"),
    brightBlue: cssVar("--link-hover", "#74c0fc"),
    brightMagenta: cssVar("--link-hover", "#74c0fc"),
    brightCyan: cssVar("--link-hover", "#74c0fc"),
    brightWhite: cssVar("--fg", "#f8f9fa"),
  };
}

// re-apply the current shared theme to a live terminal,
// call this after switching themes
export function applyTheme(term: Terminal) {
  term.options.theme = terminalTheme();
}

// ---- line editor ----

type EditKey =
  | "left" | "right" | "home" | "end"
  | "ctrlLeft" | "ctrlRight"
  | "shiftLeft" | "shiftRight"
  | "ctrlShiftLeft" | "ctrlShiftRight"
  | "shiftHome" | "shiftEnd"
  | "backspace" | "ctrlBackspace"
  | "histUp" | "histDown"
  | "enter";

type ParsedKey = EditKey | { ch: string };

// escape sequences that arrive through onData. plain \x7f and \r are
// handled separately in parseKeys since they aren't escape sequences.
const KEY_SEQUENCES: Array<[string, EditKey]> = [
  ["\x1b[1;6D", "ctrlShiftLeft"],
  ["\x1b[1;6C", "ctrlShiftRight"],
  ["\x1b[1;5D", "ctrlLeft"],
  ["\x1b[1;5C", "ctrlRight"],
  ["\x1b[1;2D", "shiftLeft"],
  ["\x1b[1;2C", "shiftRight"],
  ["\x1b[1;2H", "shiftHome"],
  ["\x1b[1;2F", "shiftEnd"],
  ["\x1b[3;5~", "ctrlBackspace"],
  ["\x1b\x7f", "ctrlBackspace"],
  ["\x1b\x08", "ctrlBackspace"],
  ["\x1b[D", "left"],
  ["\x1b[C", "right"],
  ["\x1b[A", "histUp"],
  ["\x1b[B", "histDown"],
  ["\x1bOA", "histUp"],
  ["\x1bOB", "histDown"],
  ["\x1b[H", "home"],
  ["\x1b[F", "end"],
  ["\x1bOH", "home"],
  ["\x1bOF", "end"],
];

function parseKeys(data: string): ParsedKey[] {
  const keys: ParsedKey[] = [];
  let i = 0;
  while (i < data.length) {
    const c = data[i];
    if (c === "\x1b") {
      let matched = false;
      for (const [seq, key] of KEY_SEQUENCES) {
        if (data.startsWith(seq, i)) {
          keys.push(key);
          i += seq.length;
          matched = true;
          break;
        }
      }
      // unknown escape sequences get dropped
      if (!matched) i++;
    } else if (c === "\r" || c === "\n") {
      keys.push("enter");
      i++;
    } else if (c === "\x7f") {
      keys.push("backspace");
      i++;
    } else if (c >= " ") {
      keys.push({ ch: c });
      i++;
    } else {
      // other control characters: ignore
      i++;
    }
  }
  return keys;
}

const isWordChar = (c: string) => /[a-z0-9_]/i.test(c);

interface LineEditorOptions {
  onLine?: (line: string) => void;
  prompt?: string;
  complete?: (word: string) => string[] | Promise<string[]>;
  historySize?: number;
}

function createLineEditor(term: Terminal, container: HTMLElement, opts: LineEditorOptions = {}) {
  const { onLine, prompt = "", complete, historySize = 100 } = opts;
  // prompts may contain ansi codes; the cursor math needs the *visible* width
  const promptWidth = prompt.replace(/\x1b\[[0-9;]*[A-Za-z]/g, "").length;
  let buf = "";
  let cursor = 0;
  // anchor is where the selection started; anchor === cursor means no selection
  let anchor = 0;

  // ---- history ----
  const history: string[] = [];
  let histIdx = -1; // -1 = typing a fresh line
  let draft = ""; // the line being typed when history recall started
  const pushHistory = (line: string) => {
    if (line === "") return;
    history.push(line);
    if (history.length > historySize) history.shift();
  };
  const setBuf = (text: string) => {
    buf = text;
    cursor = buf.length;
    anchor = cursor;
    redraw();
  };

  const wordStart = (pos: number) => {
    let p = pos;
    while (p > 0 && !isWordChar(buf[p - 1])) p--;
    while (p > 0 && isWordChar(buf[p - 1])) p--;
    return p;
  };
  const wordEnd = (pos: number) => {
    let p = pos;
    while (p < buf.length && !isWordChar(buf[p])) p++;
    while (p < buf.length && isWordChar(buf[p])) p++;
    return p;
  };
  const selection = (): [number, number] | null =>
    anchor === cursor ? null : [Math.min(anchor, cursor), Math.max(anchor, cursor)];

  // full redraw: clear the line, render the prompt + buffer with the
  // selection reversed out, park the cursor. \x1b[2K clears the whole line
  // even if xterm's own cursor moved somewhere else first.
  function redraw() {
    const sel = selection();
    let out = "\x1b[2K\r" + prompt;
    if (sel) {
      out +=
        buf.slice(0, sel[0]) +
        "\x1b[7m" + buf.slice(sel[0], sel[1]) + "\x1b[27m" +
        buf.slice(sel[1]);
    } else {
      out += buf;
    }
    out += "\x1b[" + (promptWidth + cursor + 1) + "G";
    term.write(out);
  }

  function deleteSelection(): boolean {
    const sel = selection();
    if (!sel) return false;
    buf = buf.slice(0, sel[0]) + buf.slice(sel[1]);
    cursor = sel[0];
    anchor = cursor;
    return true;
  }

  function applyKey(key: ParsedKey) {
    if (typeof key !== "string") {
      // typing replaces any selection, then inserts at the cursor
      deleteSelection();
      buf = buf.slice(0, cursor) + key.ch + buf.slice(cursor);
      cursor++;
      anchor = cursor;
      redraw();
      return;
    }

    if (key === "enter") {
      const line = buf;
      pushHistory(line);
      histIdx = -1;
      draft = "";
      buf = "";
      cursor = 0;
      anchor = 0;
      term.write("\x1b[2K\r");
      onLine?.(line);
      // park the prompt at the start of the fresh line
      if (prompt) term.write(prompt);
      return;
    }

    switch (key) {
      case "backspace":
        if (deleteSelection()) break;
        if (cursor > 0) {
          buf = buf.slice(0, cursor - 1) + buf.slice(cursor);
          cursor--;
          anchor = cursor;
        }
        break;
      case "ctrlBackspace":
        if (deleteSelection()) break;
        {
          const p = wordStart(cursor);
          buf = buf.slice(0, p) + buf.slice(cursor);
          cursor = p;
          anchor = cursor;
        }
        break;
      case "left":
        if (cursor > 0) cursor--;
        anchor = cursor;
        break;
      case "right":
        if (cursor < buf.length) cursor++;
        anchor = cursor;
        break;
      case "ctrlLeft":
        cursor = wordStart(cursor);
        anchor = cursor;
        break;
      case "ctrlRight":
        cursor = wordEnd(cursor);
        anchor = cursor;
        break;
      case "home":
        cursor = 0;
        anchor = cursor;
        break;
      case "end":
        cursor = buf.length;
        anchor = cursor;
        break;
      // shift variants just move the cursor and leave the anchor
      // alone, which extends (or shrinks) the selection. when there
      // was no selection, anchor sits at the old cursor spot, so the
      // first shift-press grabs exactly one char/word.
      case "shiftLeft":
        if (cursor > 0) cursor--;
        break;
      case "shiftRight":
        if (cursor < buf.length) cursor++;
        break;
      case "ctrlShiftLeft":
        cursor = wordStart(cursor);
        break;
      case "ctrlShiftRight":
        cursor = wordEnd(cursor);
        break;
      case "shiftHome":
        cursor = 0;
        break;
      case "shiftEnd":
        cursor = buf.length;
        break;
      case "histUp": {
        if (history.length === 0) break;
        if (histIdx === -1) {
          // first recall: remember what was being typed
          draft = buf;
          histIdx = history.length;
        }
        if (histIdx === 0) break; // already at the oldest
        histIdx--;
        setBuf(history[histIdx]);
        return;
      }
      case "histDown": {
        if (histIdx === -1) break; // nothing recalled
        histIdx++;
        if (histIdx >= history.length) {
          // walked past the newest: back to the draft
          histIdx = -1;
          setBuf(draft);
        } else {
          setBuf(history[histIdx]);
        }
        return;
      }
    }
    redraw();
  }

  // ---- tab completion ----
  async function completeWord() {
    if (!complete) return;
    const start = wordStart(cursor);
    const word = buf.slice(start, cursor);
    const candidates = (await complete(word)).filter(
      (c) => c !== word && c.startsWith(word)
    );
    if (candidates.length === 0) return;

    let replacement: string;
    if (candidates.length === 1) {
      replacement = candidates[0];
    } else {
      // longest common prefix across all candidates
      let prefix = candidates[0];
      for (const c of candidates) {
        let i = 0;
        while (i < prefix.length && i < c.length && prefix[i] === c[i]) i++;
        prefix = prefix.slice(0, i);
      }
      if (prefix.length <= word.length) {
        // no progress possible: list the candidates above a fresh prompt
        // line (redraw() then clears that line and rewrites prompt+buf,
        // so don't draw the prompt here or it'd double up)
        term.write("\r\n" + candidates.join("  ") + "\r\n");
        cursor = start + word.length;
        anchor = cursor;
        redraw();
        return;
      }
      replacement = prefix;
    }

    buf = buf.slice(0, start) + replacement + buf.slice(cursor);
    cursor = start + replacement.length;
    anchor = cursor;
    redraw();
  }

  term.onData((data) => {
    for (const key of parseKeys(data)) applyKey(key);
  });

  // Paste goes through a separate event, not the key pipeline. Catch it
  // in the capture phase (before xterm's handlers) and fold the clipboard
  // text straight into the buffer — otherwise every pasted newline looks
  // like an enter and submits half your clipboard.
  // capture is required: xterm's textarea handler calls stopPropagation(),
  // so a bubble-phase listener on the container never sees the event
  // capture is required: xterm's own textarea handler calls
  // stopPropagation(), so a bubble-phase listener on the container never
  // sees the event
  container.addEventListener("paste", (ev) => {
    const text = ev.clipboardData?.getData("text/plain");
    if (text == null) return;
    // preventDefault also keeps chrome from inserting the text into
    // xterm's hidden textarea, which would leave it hanging around
    ev.preventDefault();
    ev.stopPropagation();
    // single-line editor: newlines fold to spaces, other control chars drop
    const clean = text.replace(/\r\n?/g, " ").replace(/[\x00-\x08\x0b-\x1f\x7f]/g, "");
    deleteSelection();
    buf = buf.slice(0, cursor) + clean + buf.slice(cursor);
    cursor += clean.length;
    anchor = cursor;
    redraw();
  }, { capture: true });

  // xterm eats modified arrows itself (shift+arrow drives its own text
  // selection and never reaches onData), so intercept them here before
  // it can. returning false stops xterm's handling entirely.
  term.attachCustomKeyEventHandler((ev) => {
    // xterm runs this handler for keydown, keyup AND keypress. only
    // act on keydown, otherwise every press applies the action twice.
    if (ev.type !== "keydown") return true;

    // plain tab: completion, not xterm's default tab behavior.
    // preventDefault is required — returning false only stops xterm's
    // handling, the browser would still move focus off the textarea.
    if (ev.key === "Tab" && !ev.shiftKey && !ev.ctrlKey && !ev.altKey) {
      ev.preventDefault();
      completeWord();
      return false;
    }

    if (!ev.shiftKey && !ev.ctrlKey && !ev.altKey) return true;

    // chrome sends a plain \x7f for ctrl+backspace, so the escape
    // sequences below never arrive — catch it on the event instead
    if (ev.key === "Backspace" && (ev.ctrlKey || ev.metaKey)) {
      applyKey("ctrlBackspace");
      return false;
    }

    const nav: Record<string, EditKey> = {
      ArrowLeft: ev.ctrlKey && ev.shiftKey ? "ctrlShiftLeft"
        : ev.shiftKey ? "shiftLeft"
        : ev.ctrlKey || ev.altKey ? "ctrlLeft"
        : "left",
      ArrowRight: ev.ctrlKey && ev.shiftKey ? "ctrlShiftRight"
        : ev.shiftKey ? "shiftRight"
        : ev.ctrlKey || ev.altKey ? "ctrlRight"
        : "right",
      Home: ev.shiftKey ? "shiftHome" : "home",
      End: ev.shiftKey ? "shiftEnd" : "end",
    };

    const key = nav[ev.key];
    if (!key) return true;
    applyKey(key);
    return false;
  });

  // draw the prompt up front so there's something to type into. deferred
  // a microtask so anything the caller writes synchronously after
  // createTerminal() (banners, etc) lands on the line above instead.
  if (prompt) queueMicrotask(() => term.write(prompt));
}

// ---- smooth cursor ----

// xterm renders the cursor as a class on the cell span and rebuilds row
// children on every render, so there's nothing to transition. instead we
// hide the native block cursor and lerp an overlay div toward the live
// buffer cursor position each frame.
function createSmoothCursor(term: Terminal) {
  const styleId = "shared-smooth-cursor";
  if (!document.getElementById(styleId)) {
    const style = document.createElement("style");
    style.id = styleId;
    style.textContent =
      // rows stack above the overlay so the char under it stays readable
      ".xterm-shared-cursor .xterm-rows { position: relative; z-index: 1; }" +
      // hide the native block background (the blink keyframes need
      // !important to beat). keep xterm's color rule so the char under
      // the cursor renders in cursorAccent, like a real block cursor.
      ".xterm-shared-cursor .xterm-rows .xterm-cursor.xterm-cursor-block {" +
      " background-color: transparent !important; }" +
      ".xterm-shared-cursor .xterm-rows .xterm-cursor.xterm-cursor-blink {" +
      " animation: none !important; }";
    document.head.appendChild(style);
  }

  term.element?.classList.add("xterm-shared-cursor");
  const screen = term.element?.querySelector<HTMLElement>(".xterm-screen");
  if (!screen) return;

  const block = document.createElement("div");
  block.className = "shared-cursor-block";
  block.style.cssText =
    "position:absolute;top:0;left:0;z-index:0;pointer-events:none;" +
    "background:var(--accent);will-change:transform;";
  // first child, but rows get z-index:1 above so text paints over it
  screen.prepend(block);

  let curX = -1;
  let curY = -1;
  let raf = 0;

  const tick = () => {
    // stop once the terminal is torn down and our block left the DOM
    if (!block.isConnected) {
      cancelAnimationFrame(raf);
      return;
    }

    const buf = term.buffer.active;
    // viewport-relative; xterm clamps the drawn cursor to the last column
    const tx = Math.min(buf.cursorX, term.cols - 1);
    const ty = buf.cursorY;

    if (curX < 0) {
      curX = tx;
      curY = ty;
    } else if (Math.abs(ty - curY) > 3 || Math.abs(tx - curX) > term.cols) {
      // big jump (scrolled or new screen): snap instead of flying across
      curX = tx;
      curY = ty;
    } else {
      // exponential approach — fast, no overshoot, ~80ms to settle
      curX += (tx - curX) * 0.35;
      curY += (ty - curY) * 0.35;
      if (Math.abs(tx - curX) < 0.05) curX = tx;
      if (Math.abs(ty - curY) < 0.05) curY = ty;
    }

    // xterm shows its own inactive cursor on blur; don't double up
    const focused = !!term.element?.classList.contains("focus");
    block.style.visibility = focused ? "visible" : "hidden";

    if (focused) {
      const cellW = screen.clientWidth / term.cols;
      const cellH = screen.clientHeight / term.rows;
      block.style.width = `${cellW}px`;
      block.style.height = `${cellH}px`;
      block.style.transform = `translate(${curX * cellW}px, ${curY * cellH}px)`;
    }
    raf = requestAnimationFrame(tick);
  };
  raf = requestAnimationFrame(tick);
}

export function createTerminal(options: TerminalOptions): Terminal {
  const { container, rows = 24, cols = 80, fontFamily, echo = false, smoothCursor = false, onLine, prompt, complete, historySize } = options;

  const term = new Terminal({
    rows,
    cols,
    fontFamily: fontFamily ?? cssVar("--font-sans", "monospace"),
    fontSize: 14,
    cursorBlink: true,
    theme: terminalTheme(),
  });

  const fit = new FitAddon();
  term.loadAddon(fit);
  term.open(container);
  fit.fit();

  // keep the grid matched to the container on resize
  const observer = new ResizeObserver(() => fit.fit());
  observer.observe(container);

  if (echo) {
    createLineEditor(term, container, { onLine, prompt, complete, historySize });
    if (smoothCursor) createSmoothCursor(term);
  } else {
    // passthrough mode: no local editing, the caller (or a pty) owns echo
    let buffer = "";
    term.onData((data) => {
      for (const ch of data) {
        if (ch === "\r") {
          onLine?.(buffer);
          buffer = "";
        } else if (ch === "\u007f") {
          buffer = buffer.slice(0, -1);
        } else {
          buffer += ch;
        }
      }
    });
  }

  return term;
}

export { Terminal, FitAddon };