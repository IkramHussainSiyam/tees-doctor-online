import { mapInlineStyles } from "$/utils";
import type { GeneralSpace, PolymorphicProps } from "$/utils/types";
import clsx from "clsx";
import type { ElementType } from "react";
import "./text.css";

type TextStyle =
  | "inherit"
  | "xl"
  | "lg"
  | "md"
  | "sm"
  | "display"
  | "h1"
  | "h2"
  | "h3"
  | "h4"
  | "h5"
  | "h6";

type Props<T extends ElementType = "p"> = PolymorphicProps<
  T,
  {
    textStyle: TextStyle;
    maxWidth: number;
    margin?: "none" | GeneralSpace;
    highlightBold?: boolean;
    hidden?: boolean;
  },
  true
>;

/**
 * @props `tag` `textStyle` `maxWidth` `margin` `highlightBold` `hidden`
 */
export default function Text<T extends ElementType = "p">({
  tag,
  textStyle,
  maxWidth,
  margin,
  highlightBold = false,
  hidden = false,

  className,
  children,
  style: inlineStyle,

  ...rest
}: Props<T>) {
  const Tag: ElementType = tag;

  const style = mapInlineStyles(
    {
      "--_mw": maxWidth > 0 && `${maxWidth}ch`,
      "--_margin": margin && (margin === "none" ? "0" : `var(--sp-${margin})`),
    },
    inlineStyle,
  );

  if (hidden) {
    return;
  }

  return (
    <Tag
      className={clsx("text", className)}
      data-text-style={textStyle !== "inherit" ? textStyle : undefined}
      data-highlight-bold={highlightBold ? "" : undefined}
      style={style}
      {...rest}
    >
      {children}
    </Tag>
  );
}
