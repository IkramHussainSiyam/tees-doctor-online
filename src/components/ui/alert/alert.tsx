import Text from "$/components/typography/text/text";
import clsx from "clsx";
import type { ComponentPropsWithRef, ElementType, ReactNode } from "react";
import "./alert.css";

type Props = ComponentPropsWithRef<"div"> & {
  variant?: "default" | "success" | "error" | "warning" | "info";
  hidden?: boolean;
};

/**
 * @props `variant` `hidden`
 */
export default function Alert({
  variant = "default",
  hidden = false,

  children,
  className,

  ...rest
}: Props) {
  if (hidden) {
    return;
  }

  return (
    <div
      role="alert"
      className={clsx("alert-component", className)}
      data-variant={variant !== "default" ? variant : undefined}
      {...rest}
    >
      {children}
    </div>
  );
}

// -----------------------------
//  Title
// -----------------------------

type AlertTitleProps = {
  tag?: ElementType;
  hidden?: boolean;
  children: ReactNode;
  className?: string;
};

Alert.Title = function AlertTitle({
  className,
  children,
  tag = "h3",
  hidden,
}: AlertTitleProps) {
  if (hidden) {
    return;
  }

  return (
    <Text
      className={clsx("alert-title", className)}
      tag={tag}
      textStyle="lg"
      maxWidth={0}
      margin="none"
    >
      {children}
    </Text>
  );
};

// -----------------------------
//  Description
// -----------------------------

type AlertDescriptionProps = {
  tag?: ElementType;
  hidden?: boolean;
  children: ReactNode;
  className?: string;
};

Alert.Description = function AlertDescription({
  className,
  children,
  tag = "p",
  hidden,
}: AlertDescriptionProps) {
  if (hidden) {
    return;
  }

  return (
    <Text
      className={clsx("alert-description", className)}
      tag={tag}
      textStyle="md"
      maxWidth={0}
      margin="none"
    >
      {children}
    </Text>
  );
};
