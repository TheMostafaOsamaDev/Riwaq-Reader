import { useEffect, useRef } from "react";

/** What is open right now, oldest first. Esc is for the newest only, so a
 *  dialog opened from another closes without taking the first with it. */
const layers: object[] = [];

/** While `active`, Esc calls `onEscape`, unless something nearer the focus
 *  already handled it with preventDefault, as an open dropdown inside a sheet
 *  does. Listens on window, so handlers on the document run first. */
export function useEscapeKey(active: boolean, onEscape: () => void): void {
  const onEscapeRef = useRef(onEscape);
  onEscapeRef.current = onEscape;
  useEffect(() => {
    if (!active) return;
    const layer = {};
    layers.push(layer);
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || e.defaultPrevented) return;
      if (layers[layers.length - 1] !== layer) return;
      e.preventDefault();
      onEscapeRef.current();
    };
    window.addEventListener("keydown", onKey);
    return () => {
      layers.splice(layers.indexOf(layer), 1);
      window.removeEventListener("keydown", onKey);
    };
  }, [active]);
}
