import type { PolymorphicProps } from "$/utils/types";
import clsx from "clsx";
import { ArrowUpRight } from "lucide-react";
import type { ComponentPropsWithRef, ElementType } from "react";
import "./button.css";

type Props<T extends ElementType = "a"> = PolymorphicProps<
  T,
  {
    hidden?: boolean;
    variant?: "primary" | "secondary" | "link" | "no-icon";
  }
>;

/**
 * @props `variant` `hidden` `tag`
 */
export default function Button<T extends ElementType = "a">({
  variant = "primary",
  hidden = false,
  tag,

  children,
  className,

  ...rest
}: Props<T>) {
  const Tag = tag ?? "a";

  if (hidden) {
    return;
  }

  return (
    <Tag
      className={clsx("button-component", className)}
      data-variant={variant}
      {...rest}
    >
      {children}
    </Tag>
  );
}

Button.Icon = function ButtonIcon({
  hidden = false,
  className,
  children,
  ...rest
}: ButtonIconProps) {
  return (
    <div className={clsx("button-icon-wrap", className)} {...rest}>
      {children || <ArrowUpRight className="button-icon | icon" />}
    </div>
  );
};

type ButtonIconProps = ComponentPropsWithRef<"div"> & {
  hidden?: boolean;
};
