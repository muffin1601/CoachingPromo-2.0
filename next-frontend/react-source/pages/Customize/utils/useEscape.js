import { useEffect, useRef } from "react";

const open = [];
const FOCUSABLE = "a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled])";

// Keyboard behaviour of a dialog: Escape runs `onEscape`, Tab stays inside the
// element holding the returned ref, and focus goes back to where it was when it
// closes. With stacked dialogs only the top one reacts. Pass `active` when the
// component stays mounted while its dialog is closed.
export default function useEscape(onEscape, active = true) {
  const dialogRef = useRef(null);
  const handler = useRef(onEscape);
  useEffect(() => { handler.current = onEscape; });
  useEffect(() => {
    if (!active) return undefined;
    const id = {};
    const dialog = dialogRef.current;
    // `autoFocus` has already moved the focus inside by now.
    const opener = dialog?.contains(focused) ? cameFrom : focused;
    const onKey = (e) => {
      if (open[open.length - 1] !== id) return;
      if (e.key === "Escape") handler.current();
      if (e.key !== "Tab" || !dialog) return;
      const items = [...dialog.querySelectorAll(FOCUSABLE)].filter((item) => item.offsetParent);
      const edge = e.shiftKey ? items[0] : items[items.length - 1];
      if (!items.length || (dialog.contains(document.activeElement) && document.activeElement !== edge && document.activeElement !== dialog)) return;
      e.preventDefault();
      (e.shiftKey ? items[items.length - 1] : items[0]).focus();
    };
    open.push(id);
    document.addEventListener("keydown", onKey);
    return () => {
      open.splice(open.indexOf(id), 1);
      document.removeEventListener("keydown", onKey);
      if (opener && document.contains(opener)) opener.focus();
    };
  }, [active]);
  return dialogRef;
}

// The focused control, and the last one before the focus entered this dialog.
const dialogOf = (element) => element?.closest?.("[aria-modal=true]");
let focused = typeof document === "undefined" ? null : document.activeElement;
let cameFrom = null;
if (typeof document !== "undefined") {
  document.addEventListener("focusin", ({ target }) => {
    if (dialogOf(target) !== dialogOf(focused)) cameFrom = focused;
    focused = target;
  });
}
