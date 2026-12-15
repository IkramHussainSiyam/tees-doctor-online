import type { PolymorphicProps } from "$/utils/types";
import clsx from "clsx";
import type { ElementType } from "react";
import "./badge.css";

type Props<T extends ElementType = "span"> = PolymorphicProps<
  T,
  {
    hidden?: boolean;
    variant?: "primary" | "secondary";
  }
>;

/**
 * @props `variant` `hidden` `tag`
 */
export default function Badge<T extends ElementType = "span">({
  variant = "primary",
  hidden = false,
  tag,

  children,
  className,

  ...rest
}: Props<T>) {
  const Tag = tag ?? "span";

  if (hidden) {
    return;
  }

  return (
    <Tag
      className={clsx("badge-component", className)}
      data-variant={variant !== "primary" ? variant : undefined}
      {...rest}
    >
      {children}
    </Tag>
  );
}
