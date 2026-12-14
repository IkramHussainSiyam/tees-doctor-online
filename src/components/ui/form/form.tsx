import type { PolymorphicProps } from "$/utils/types";
import clsx from "clsx";
import type { ComponentPropsWithRef, ElementType } from "react";
import "./form.css";

type FormProps = ComponentPropsWithRef<"form"> & {
  hidden?: boolean;
};

/**
 * @props `hidden`
 */
export default function Form({
  hidden = false,
  children,
  className,
  ...rest
}: FormProps) {
  if (hidden) {
    return;
  }

  return (
    <form className={clsx("form-component", className)} {...rest}>
      {children}
    </form>
  );
}

type FieldSetProps = ComponentPropsWithRef<"fieldset"> & {
  hidden?: boolean;
};
/**
 * @props `hidden`
 */
Form.FieldSet = function FieldSet({
  hidden = false,
  children,
  className,
  ...rest
}: FieldSetProps) {
  if (hidden) {
    return;
  }

  return (
    <fieldset className={clsx("form-fieldset", className)} {...rest}>
      {children}
    </fieldset>
  );
};

type FieldLegendProps = ComponentPropsWithRef<"legend"> & {
  variant?: "legend" | "label";
  hidden?: boolean;
};
/**
 * @props `variant` `hidden`
 */
Form.FieldLegend = function FieldLegend({
  variant = "legend",
  hidden = false,
  children,
  className,
  ...rest
}: FieldLegendProps) {
  if (hidden) {
    return;
  }

  return (
    <legend
      className={clsx("form-field-legend", className)}
      data-variant={variant}
      {...rest}
    >
      {children}
    </legend>
  );
};

type FieldGroupProps = ComponentPropsWithRef<"div"> & {
  hidden?: boolean;
};

/**
 * @props `hidden`
 */
Form.FieldGroup = function FieldGroup({
  hidden = false,
  children,
  className,
  ...rest
}: FieldGroupProps) {
  if (hidden) {
    return;
  }

  return (
    <div
      className={clsx("form-field-group", className)}
      data-slot="field-group"
      {...rest}
    >
      {children}
    </div>
  );
};

type FieldOrientation = "vertical" | "horizontal";

type FieldProps = ComponentPropsWithRef<"div"> & {
  orientation?: FieldOrientation;
  hidden?: boolean;
};

/**
 * @props `orientation` `hidden`
 */
Form.Field = function Field({
  orientation = "vertical",
  hidden = false,
  children,
  className,
  ...rest
}: FieldProps) {
  if (hidden) {
    return;
  }

  return (
    <div
      className={clsx("form-field", className)}
      data-slot="field"
      data-orientation={orientation}
      role="group"
      {...rest}
    >
      {children}
    </div>
  );
};

type FieldContentProps = ComponentPropsWithRef<"div"> & {
  hidden?: boolean;
};

/**
 * @props `hidden`
 */
Form.FieldContent = function FieldContent({
  hidden = false,
  children,
  className,
  ...rest
}: FieldContentProps) {
  if (hidden) {
    return;
  }

  return (
    <div
      className={clsx("form-field-content", className)}
      data-slot="field-content"
      {...rest}
    >
      {children}
    </div>
  );
};

type FieldLabelProps = ComponentPropsWithRef<"label"> & {
  hidden?: boolean;
};

/**
 * @props `hidden`
 */
Form.FieldLabel = function FieldLabel({
  hidden = false,
  children,
  className,
  ...rest
}: FieldLabelProps) {
  if (hidden) {
    return;
  }

  return (
    <label className={clsx("form-field-label", className)} {...rest}>
      {children}
    </label>
  );
};

type FieldTitleProps<T extends ElementType = "h3"> = PolymorphicProps<
  T,
  {
    hidden?: boolean;
  }
>;

/**
 * @props `hidden`
 */
Form.FieldTitle = function FieldTitle<T extends ElementType = "h3">({
  tag,
  hidden = false,
  children,
  className,
  ...rest
}: FieldTitleProps<T>) {
  const Tag = tag ?? "h3";

  if (hidden) {
    return;
  }

  return (
    <Tag className={clsx("form-field-title", className)} {...rest}>
      {children}
    </Tag>
  );
};

type FieldDescriptionProps = ComponentPropsWithRef<"p"> & {
  hidden?: boolean;
};

/**
 * @props `hidden`
 */
Form.FieldDescription = function FieldDescription({
  hidden = false,
  children,
  className,
  ...rest
}: FieldDescriptionProps) {
  if (hidden) {
    return;
  }

  return (
    <p className={clsx("form-field-description", className)} {...rest}>
      {children}
    </p>
  );
};
