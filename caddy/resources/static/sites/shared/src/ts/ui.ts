// ui helpers — tiny js for the interactive shared components (toasts,
// modals, tabs). zero deps, styled entirely by shared.css classes.

// ---- toasts ----

let region: HTMLElement | null = null;

function getRegion(position: ToastPosition): HTMLElement {
  if (region && region.isConnected && (region.dataset.pos ?? "bottom-right") === position) {
    return region;
  }
  // reuse the element if one exists, just reposition it
  region = document.querySelector<HTMLElement>(".toast-region");
  if (!region) {
    region = document.createElement("div");
    document.body.appendChild(region);
  }
  region.className = "toast-region" +
    (position === "top-right" ? " toast-region-top" : "") +
    (position === "top-center" || position === "bottom-center" ? " toast-region-center" : "");
  region.dataset.pos = position;
  return region;
}

export type ToastPosition = "bottom-right" | "bottom-center" | "top-right" | "top-center";

export interface ToastOptions {
  /** status variant: info | success | warning | danger */
  type?: "info" | "success" | "warning" | "danger";
  /** bold title line above the body */
  title?: string;
  /** auto-dismiss after this many ms, 0 to keep until dismissed manually */
  timeout?: number;
  /** where the toast region sits */
  position?: ToastPosition;
}

export interface ToastHandle {
  el: HTMLElement;
  dismiss: () => void;
}

export function toast(message: string, options: ToastOptions = {}): ToastHandle {
  const {
    type = "info",
    title,
    timeout = 4000,
    position = "bottom-right",
  } = options;

  const el = document.createElement("div");
  el.className = `toast toast-${type}`;

  if (title) {
    const textWrap = document.createElement("div");
    if (title) {
      const t = document.createElement("div");
      t.className = "toast-title";
      t.textContent = title;
      textWrap.appendChild(t);
    }
    const b = document.createElement("div");
    b.className = "toast-body";
    b.textContent = message;
    textWrap.appendChild(b);
    el.appendChild(textWrap);
  }

  getRegion(position).appendChild(el);

  const dismiss = () => {
    el.remove();
  };
  if (timeout > 0) {
    setTimeout(dismiss, timeout);
  }
  return { el, dismiss };
}

// ---- modals ----

/**
 * Wire a native <dialog>: click on the backdrop closes it. Pass the
 * dialog element; buttons inside close it however you like
 * (dialogEl.close() / dialogEl.showModal()).
 */
export function initModal(dialog: HTMLDialogElement) {
  dialog.addEventListener("click", (ev) => {
    // only close when the click lands on the dialog itself (the backdrop),
    // not on content inside it
    if (ev.target === dialog) dialog.close();
  });
}

// ---- tabs ----

/**
 * Wire a .tabs group: clicking a .tab activates it. Optionally run a
 * callback with the activated tab.
 */
export function initTabs(tabs: HTMLElement, onSelect?: (tab: HTMLElement) => void) {
  tabs.addEventListener("click", (ev) => {
    const tab = (ev.target as HTMLElement).closest<HTMLElement>(".tab");
    if (!tab || !tabs.contains(tab)) return;
    tabs.querySelectorAll(".tab").forEach((t) => t.classList.remove("is-active"));
    tab.classList.add("is-active");
    onSelect?.(tab);
  });
}