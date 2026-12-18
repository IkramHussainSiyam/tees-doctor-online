import type { PolymorphicProps } from "$/utils/types";
import clsx from "clsx";
import type { ElementType } from "react";
import "./separator.css";

type Props<T extends ElementType = "hr"> = PolymorphicProps<
  T,
  {
    variant?: "default" | "lg" | "sm" | "md";
    direction?: "x" | "y";
    hidden?: boolean;
  }
>;

/**
 * @props `variant` `hidden` `tag`
 */
export default function Separator<T extends ElementType = "hr">({
  variant = "default",
  direction = "x",
  hidden = false,
  tag,

  className,
  ...rest
}: Props<T>) {
  const Tag = tag ?? "hr";

  if (hidden) {
    return;
  }

  return (
    <Tag
      className={clsx("separator-component", className)}
      data-variant={variant !== "default" ? variant : undefined}
      data-direction={direction !== "x" ? direction : undefined}
      {...rest}
    />
  );
}
