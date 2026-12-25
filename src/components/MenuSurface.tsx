import {
  type HTMLAttributes,
  type Ref,
  useImperativeHandle,
  useRef,
} from "react";
import { usePop } from "../styles/pop";
import { menuBox } from "../styles/surfaces";
import type { Theme } from "../styles/tokens";

/** The box of a popup menu, with its look and the pop. The caller
 *  places it, and renders it only while the menu is open. */
export function MenuSurface({
  theme,
  ref,
  style,
  ...rest
}: HTMLAttributes<HTMLDivElement> & {
  theme: Theme;
  ref?: Ref<HTMLDivElement>;
}) {
  const box = useRef<HTMLDivElement>(null);
  useImperativeHandle(ref, () => box.current as HTMLDivElement, []);
  usePop(box, "menu");
  return (
    <div
      role="menu"
      {...rest}
      ref={box}
      style={{ ...menuBox(theme), ...style }}
    />
  );
}
