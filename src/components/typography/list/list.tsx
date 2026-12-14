import type { PolymorphicProps } from "$/utils/types";
import clsx from "clsx";
import { Check } from "lucide-react";
import type { ComponentPropsWithRef, ElementType } from "react";
import "./list.css";

type ListProps<T extends ElementType = "ul"> = PolymorphicProps<
  T,
  {
    hidden?: boolean;
  }
>;

/**
 * @props `tag` `hidden`
 */
export default function List<T extends ElementType = "ul">({
  tag,
  hidden = false,

  className,
  children,
  ...rest
}: ListProps<T>) {
  const Tag = tag || "ul";

  if (hidden) {
    return;
  }

  return (
    <Tag className={clsx("list-component", className)} {...rest}>
      {children}
    </Tag>
  );
}

type ListItemProps = ComponentPropsWithRef<"li"> & {
  hidden?: boolean;
};

List.Item = function ListItem({
  hidden = false,
  className,
  children,
  ...rest
}: ListItemProps) {
  return (
    <li className={clsx("list-item", className)} {...rest}>
      {children}
    </li>
  );
};

type ListItemIconProps = ComponentPropsWithRef<"div"> & {
  hidden?: boolean;
};

List.Icon = function ListIcon({
  hidden = false,
  className,
  children,
  ...rest
}: ListItemIconProps) {
  return (
    <div className={clsx("list-icon | icon", className)} {...rest}>
      {children || <Check />}
    </div>
  );
};
