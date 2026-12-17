import { mapInlineStyles } from "$/utils";
import type { GeneralSpace, PolymorphicProps } from "$/utils/types";
import clsx from "clsx";
import type { ElementType } from "react";
import "./container.css";

type Props<T extends ElementType = "div"> = PolymorphicProps<
  T,
  {
    type?: "main" | "full" | "article" | "card-group" | "card-group-dark";
    rowGap?: "inherit" | "none" | GeneralSpace;
    hidden?: boolean;
  }
>;

/**
 * @props `type` `rowGap` `tag` `hidden`
 */
export default function Container<T extends ElementType = "div">({
  type = "main",
  rowGap,
  tag,
  hidden = false,

  className,
  children,
  style: inlineStyles,

  ...rest
}: Props<T>) {
  const Tag = tag ?? "div";

  const style = mapInlineStyles(
    {
      "--_row-gap":
        rowGap &&
        (rowGap === "none"
          ? "0"
          : rowGap === "inherit"
            ? "inherit"
            : `var(--sp-${rowGap})`),
    },
    inlineStyles,
  );

  if (hidden) {
    return;
  }

  return (
    <Tag
      className={clsx("container", className)}
      data-type={type !== "main" ? type : undefined}
      style={style}
      {...rest}
    >
      {children}
    </Tag>
  );
}
