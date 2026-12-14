import clsx from "clsx";
import { ChevronRight } from "lucide-react";
import type { ComponentPropsWithRef } from "react";
import "./breadcrumb.css";

type Props = ComponentPropsWithRef<"ul"> & {
  hidden?: boolean;
};

/**
 * @props `hidden`
 */
export default function Breadcrumb({
  hidden = false,

  children,
  className,

  ...rest
}: Props) {
  if (hidden) {
    return;
  }

  return (
    <ul className={clsx("breadcrumb-component", className)} {...rest}>
      {children}
    </ul>
  );
}

type BreadcrumbItemProps = ComponentPropsWithRef<"li"> & {
  link?: string;
  isCurrent?: boolean;

  hidden?: boolean;
};

/**
 * @props `link` `isCurrent` `hidden`
 */
Breadcrumb.Item = function BreadcrumbItem({
  link,
  isCurrent = false,
  hidden = false,

  className,
  children,

  ...rest
}: BreadcrumbItemProps) {
  if (hidden) {
    return;
  }

  return (
    <li
      className={clsx("breadcrumb-item", className)}
      {...rest}
      data-current={isCurrent ? "" : undefined}
    >
      {isCurrent ? children : <a href={link}>{children}</a>}

      {!isCurrent && (
        <div className="breadcrumb-icon | icon">
          <ChevronRight />
        </div>
      )}
    </li>
  );
};
