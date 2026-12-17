import type { PolymorphicProps } from "$/utils/types";
import clsx from "clsx";
import type { ComponentPropsWithRef, ElementType } from "react";
import "./layout.css";

type LayoutProps = {
  variant?:
  | "stacked"
  | "stacked-center"
  | "columns"
  | "columns-5x7"
  | "columns-reverse"
  | "columns-center"
  | "columns-reverse-center"
  | "content-apart"
  | "legal"
  | "treatment-columns";
  hidden?: boolean;
} & ComponentPropsWithRef<"div">;

/**
 * @props `variant` `hidden`
 */
export default function Layout({
  variant = "stacked",
  hidden = false,

  className,
  children,
  style: inlineStyles,

  ...rest
}: LayoutProps) {
  if (hidden) {
    return;
  }

  return (
    <div
      className={clsx("layout", className)}
      data-variant={variant !== "stacked" ? variant : undefined}
      {...rest}
    >
      {children}
    </div>
  );
}

type LayoutCol1Props<T extends ElementType = "div"> = PolymorphicProps<
  T,
  {
    hidden?: boolean;
  }
>;

/**
 * @props `variant` `tag`
 */
Layout.Column1 = function LayoutColumn1<T extends ElementType = "div">({
  hidden,
  tag,

  className,
  children,

  ...rest
}: LayoutCol1Props<T>) {
  const Tag = tag ?? "div";

  if (hidden) {
    return;
  }

  return (
    <Tag className={clsx("column-1", className)} {...rest}>
      {children}
    </Tag>
  );
};

type LayoutCol2Props = {
  hidden?: boolean;
} & ComponentPropsWithRef<"div">;

/**
 * @props `variant` `tag`
 */
Layout.Column2 = function LayoutColumn2({
  hidden,

  className,
  children,

  ...rest
}: LayoutCol2Props) {
  if (hidden) {
    return;
  }

  return (
    <div className={clsx("column-2", className)} {...rest}>
      {children}
    </div>
  );
};
