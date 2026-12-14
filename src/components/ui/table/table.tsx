import clsx from "clsx";
import type { ComponentPropsWithRef } from "react";
import "./table.css";

type TableProps = ComponentPropsWithRef<"table"> & {
  hidden?: boolean;
};

/**
 * @props `hidden`
 */
export default function Table({
  hidden = false,
  children,
  className,
  ...rest
}: TableProps) {
  if (hidden) {
    return null;
  }

  return (
    <table className={clsx("table-component", className)} {...rest}>
      {children}
    </table>
  );
}

type TableHeaderProps = ComponentPropsWithRef<"thead"> & {
  hidden?: boolean;
};

/**
 * @props `hidden`
 */
Table.Header = function TableHeader({
  hidden = false,
  children,
  className,
  ...rest
}: TableHeaderProps) {
  if (hidden) {
    return null;
  }

  return (
    <thead className={clsx("table-header", className)} {...rest}>
      {children}
    </thead>
  );
};

type TableBodyProps = ComponentPropsWithRef<"tbody"> & {
  hidden?: boolean;
};

/**
 * @props `hidden`
 */
Table.Body = function TableBody({
  hidden = false,
  children,
  className,
  ...rest
}: TableBodyProps) {
  if (hidden) {
    return null;
  }

  return (
    <tbody className={clsx("table-body", className)} {...rest}>
      {children}
    </tbody>
  );
};

type TableFooterProps = ComponentPropsWithRef<"tfoot"> & {
  hidden?: boolean;
};

/**
 * @props `hidden`
 */
Table.Footer = function TableFooter({
  hidden = false,
  children,
  className,
  ...rest
}: TableFooterProps) {
  if (hidden) {
    return null;
  }

  return (
    <tfoot className={clsx("table-footer", className)} {...rest}>
      {children}
    </tfoot>
  );
};

type TableRowProps = ComponentPropsWithRef<"tr"> & {
  hidden?: boolean;
};

/**
 * @props `hidden`
 */
Table.Row = function TableRow({
  hidden = false,
  children,
  className,
  ...rest
}: TableRowProps) {
  if (hidden) {
    return null;
  }

  return (
    <tr className={clsx("table-row", className)} {...rest}>
      {children}
    </tr>
  );
};

type TableHeadProps = ComponentPropsWithRef<"th"> & {
  hidden?: boolean;
};

/**
 * @props `hidden`
 */
Table.Head = function TableHead({
  hidden = false,
  children,
  className,
  ...rest
}: TableHeadProps) {
  if (hidden) {
    return null;
  }

  return (
    <th className={clsx("table-head", className)} {...rest}>
      {children}
    </th>
  );
};

type TableCellProps = ComponentPropsWithRef<"td"> & {
  hidden?: boolean;
};

/**
 * @props `hidden`
 */
Table.Cell = function TableCell({
  hidden = false,
  children,
  className,
  ...rest
}: TableCellProps) {
  if (hidden) {
    return null;
  }

  return (
    <td className={clsx("table-cell", className)} {...rest}>
      {children}
    </td>
  );
};

type TableCaptionProps = ComponentPropsWithRef<"caption"> & {
  hidden?: boolean;
};

/**
 * @props `hidden`
 */
Table.Caption = function TableCaption({
  hidden = false,
  children,
  className,
  ...rest
}: TableCaptionProps) {
  if (hidden) {
    return null;
  }

  return (
    <caption className={clsx("table-caption", className)} {...rest}>
      {children}
    </caption>
  );
};
