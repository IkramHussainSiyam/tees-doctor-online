import { mapInlineStyles } from "$/utils";
import clsx from "clsx";
import type { ComponentPropsWithRef } from "react";
import "./overlay.css";

type Variant = "default" | "gradient";

type Props = Omit<ComponentPropsWithRef<"div">, "children"> & {
  variant?: Variant;
  strength?: number;
  hidden?: boolean;
};

/**
 * @props `variant` `strength` `hidden`
 */
export default function Overlay({
  variant = "default",
  strength,
  hidden = false,

  className,
  style: inlineStyles,

  ...rest
}: Props) {
  const style = mapInlineStyles(
    {
      "--_strength": strength! > 0 && `${strength}%`,
    },
    inlineStyles,
  );

  if (hidden) {
    return;
  }

  return (
    <div
      className={clsx("overlay", className)}
      data-variant={variant !== "default" ? variant : undefined}
      style={style}
      aria-hidden="true"
      {...rest}
    />
  );
}
