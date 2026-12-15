import type { PolymorphicProps } from "$/utils/types";
import clsx from "clsx";
import type { ElementType } from "react";
import "./eyebrow.css";

type Props<T extends ElementType = "p"> = PolymorphicProps<
  T,
  {
    variant?: "default" | "muted";
    hidden?: boolean;
  }
>;

/**
 * @props `variant` `tag`
 */
export default function Eyebrow<T extends ElementType = "p">({
  variant = "default",
  hidden = false,
  tag,

  className,
  children = "Eyebrow Text",

  ...rest
}: Props<T>) {
  const Tag = tag || "p";

  if (hidden) {
    return;
  }

  return (
    <Tag
      className={clsx("eyebrow", className)}
      data-variant={variant !== "default" ? variant : undefined}
      {...rest}
    >
      {children}
    </Tag>
  );
}
