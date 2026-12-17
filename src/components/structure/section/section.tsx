import { mapInlineStyles } from "$/utils";
import {
  type GeneralSpace,
  type SectionSpace,
  type Theme,
} from "$/utils/types";
import clsx from "clsx";
import type { ComponentPropsWithRef } from "react";
import "./section.css";

export type SectionProps = ComponentPropsWithRef<"section"> & {
  variant?: "white" | "gray" | "clipped" | "gradient-green" | "gradient-gray";
  theme?: Theme;
  spaceTop?: SectionSpace;
  spaceBottom?: SectionSpace;
  fullHeight?: boolean;
  rowGap?: "inherit" | "none" | GeneralSpace;
  hidden?: boolean;
};

/**
 * @props `theme` `spaceTop` `spaceBottom` `fullHeight` `rowGap` `hidden`
 */
export default function Section({
  variant = "white",
  theme,
  spaceTop,
  spaceBottom,
  fullHeight = false,
  rowGap,
  hidden = false,

  className,
  style: inlineStyles,
  children,

  ...rest
}: SectionProps) {
  const style = mapInlineStyles(
    {
      "--_space-top":
        spaceTop && (spaceTop === "none" ? "0" : `var(--sp-sec-${spaceTop})`),
      "--_space-bottom":
        spaceBottom &&
        (spaceBottom === "none" ? "0" : `var(--sp-sec-${spaceBottom})`),
      "--_row-gap":
        rowGap &&
        (rowGap === "none"
          ? "0"
          : rowGap === "inherit"
            ? "inherit"
            : `var(--sp-${rowGap})`),
      "--_height": fullHeight && "100svh",
    },
    inlineStyles,
  );

  if (hidden) {
    return;
  }

  return (
    <section
      className={clsx("section", className)}
      data-theme={theme}
      data-variant={variant !== "white" ? variant : undefined}
      style={style}
      {...rest}
    >
      {children}
    </section>
  );
}
