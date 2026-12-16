import type { ComponentPropsWithRef, ElementType } from "react";

export type GeneralSpace =
  | "1"
  | "2"
  | "3"
  | "4"
  | "5"
  | "6"
  | "7"
  | "8"
  | "9"
  | "10";
export type SectionSpace =
  | "none"
  | "sm"
  | "md"
  | "lg"
  | "header"
  | "siteMargin";

export type ScreenSizes<T extends unknown> = {
  base?: T;
  lg?: T;
  md?: T;
  sm?: T;
};

export type RadiusSizes = "none" | "sm" | "md" | "lg" | "round";

export type Theme = "light" | "dark" | "brand";

export type PolymorphicProps<
  Tag extends ElementType,
  OwnProps extends object = Record<never, never>,
  RequireTag extends boolean = false,
> = OwnProps &
  (RequireTag extends true ? { tag: Tag } : { tag?: Tag }) &
  Omit<ComponentPropsWithRef<Tag>, keyof OwnProps | "tag">;
