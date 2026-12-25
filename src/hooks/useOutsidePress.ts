import { type RefObject, useEffect, useRef } from "react";

/** While `active`, a press anywhere but in `ref` calls `onPress`: how a menu
 *  closes. Presses on `trigger`, the button that opened it, are left to that
 *  button, or it would close and open again in one click.
 *
 *  `pointerdown`, not `mousedown`: a finger only gets there as a synthesised
 *  event after the touch ends, and not at all if the page took the touch for
 *  a gesture. */
export function useOutsidePress(
  active: boolean,
  ref: RefObject<HTMLElement | null>,
  onPress: () => void,
  trigger?: RefObject<HTMLElement | null>,
): void {
  const onPressRef = useRef(onPress);
  onPressRef.current = onPress;
  useEffect(() => {
    if (!active) return;
    const onDown = (e: PointerEvent) => {
      const target = e.target as Node;
      if (ref.current?.contains(target)) return;
      if (trigger?.current?.contains(target)) return;
      onPressRef.current();
    };
    document.addEventListener("pointerdown", onDown);
    return () => document.removeEventListener("pointerdown", onDown);
  }, [active, ref, trigger]);
}
