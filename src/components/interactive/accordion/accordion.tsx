import clsx from "clsx";
import { ChevronDown } from "lucide-react";
import type { ComponentPropsWithRef, ReactNode } from "react";
import "./accordion.css";

type Props = ComponentPropsWithRef<"div"> & {
  hidden?: boolean;
  // variant?: "primary" | "secondary";
};

/**
 * @props `hidden`
 */
export default function Accordion({
  hidden = false,

  children,
  className,

  ...rest
}: Props) {
  if (hidden) {
    return;
  }

  return (
    <div className={clsx("accordion-component", className)} {...rest}>
      {children}
    </div>
  );
}

type AccordionItemProps = Omit<ComponentPropsWithRef<"details">, "children"> & {
  title: string;
  hidden?: boolean;
  children: ReactNode;
};

/**
 * @props `title` `hidden`
 */
Accordion.Item = function AccordionItem({
  title,
  hidden,

  className,
  children,

  ...rest
}: AccordionItemProps) {
  if (hidden) {
    return;
  }

  return (
    <details className={clsx("accordion-item", className)} {...rest}>
      <summary className="accordion-trigger">
        {title}

        <div className="accordion-icon | icon">
          <ChevronDown />
        </div>
      </summary>

      <div className="accordion-content">
        <div className="accordion-content-inner">{children}</div>
      </div>
    </details>
  );
};
