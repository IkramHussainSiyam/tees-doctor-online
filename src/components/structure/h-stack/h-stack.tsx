import type { PolymorphicProps } from "$/utils/types";
import clsx from "clsx";
import type { ElementType } from "react";
import "./h-stack.css";

type Props<T extends ElementType = "div"> = PolymorphicProps<
  T,
  {
    variant?:
      | "default"
      | "button-wrap"
      | "button-wrap-full-sm"
      | "list-card"
      | "footer-columns"
      | "footer-spread";
    hidden?: boolean;
  }
>;

/**
 * @props `variant` `tag` `hidden`
 */
export default function HStack<T extends ElementType = "div">({
  variant = "default",
  tag,
  hidden = false,

  children,
  className,

  ...rest
}: Props<T>) {
  const Tag = tag ?? "div";

  if (hidden) {
    return;
  }

  return (
    <Tag
      className={clsx("h-stack", className)}
      data-variant={variant !== "default" ? variant : undefined}
      {...rest}
    >
      {children}
    </Tag>
  );
}
