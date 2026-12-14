import clsx from "clsx";
import type { ComponentPropsWithRef } from "react";
import "./bg-slot.css";

type Props = ComponentPropsWithRef<"div"> & {
  hidden?: boolean;
};

/**
 * @props `hidden`
 */
export default function BGSlot({
  hidden = false,

  children,
  className,

  ...rest
}: Props) {
  if (hidden) {
    return;
  }

  return (
    <div className={clsx("bg-slot", className)} {...rest}>
      {children}
    </div>
  );
}
