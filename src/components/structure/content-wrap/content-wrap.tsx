import { mapInlineStyles } from "$/utils";
import type { PolymorphicProps, ScreenSizes } from "$/utils/types";
import clsx from "clsx";
import type { ElementType } from "react";
import "./content-wrap.css";

type Alignment = "inherit" | "start" | "center" | "end";

type Props<T extends ElementType = "div"> = PolymorphicProps<
  T,
  {
    variant?: "primary" | "cta-primary";
    alignment?: ScreenSizes<Alignment>;
    hidden?: boolean;
  }
>;

/**
 * @props `alignment` `tag` `hidden`
 */
export default function ContentWrap<T extends ElementType = "div">({
  variant = "primary",
  alignment,
  tag,
  hidden = false,

  children,
  className,
  style: inlineStyles,

  ...rest
}: Props<T>) {
  const Tag = tag ?? "div";

  const style = mapInlineStyles(
    {
      "--_alignment-base": alignment?.base && alignment.base,
      "--_alignment-lg": alignment?.lg && alignment.lg,
      "--_alignment-md": alignment?.md && alignment.md,
      "--_alignment-sm": alignment?.sm && alignment.sm,
    },
    inlineStyles,
  );

  if (hidden) {
    return;
  }

  return (
    <Tag
      className={clsx("content-wrap", className)}
      data-variant={variant !== "primary" ? variant : undefined}
      style={style}
      {...rest}
    >
      {children}
    </Tag>
  );
}
