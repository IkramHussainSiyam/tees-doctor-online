import type { ImgProps } from "$/components/media/img/img";
import Img from "$/components/media/img/img";
import Text from "$/components/typography/text/text";
import type { PolymorphicProps } from "$/utils/types";
import clsx from "clsx";
import type { ComponentPropsWithRef, ElementType, ReactNode } from "react";
import "./avatar.css";

type Props = ComponentPropsWithRef<"div"> & {
  /** `header` and `profile`: a round photo or initials, for the signed-in patient. */
  variant?: "default" | "small" | "small-align-center" | "header" | "profile";

  hidden?: boolean;
};

/**
 * @props `variant` `hidden`
 */
export default function Avatar({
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
      className={clsx("avatar-component", className)}
      data-variant={variant !== "default" ? variant : undefined}
      {...rest}
    >
      {children}
    </div>
  );
}

// -----------------------------
//  Image
// -----------------------------

type AvatarImageProps = Partial<ImgProps> & {};

Avatar.Image = function AvatarImage({
  className,
  src,
  alt,
  ...rest
}: AvatarImageProps) {
  return (
    <Img
      src={src}
      alt={alt}
      className={clsx("avatar-image", className)}
      {...rest}
    />
  );
};

// -----------------------------
//  Initials (when there is no photo)
// -----------------------------

type AvatarInitialsProps = ComponentPropsWithRef<"span"> & {
  children: ReactNode;
};

Avatar.Initials = function AvatarInitials({
  children,
  className,
  ...rest
}: AvatarInitialsProps) {
  return (
    <span
      className={clsx("avatar-initials", className)}
      aria-hidden="true"
      {...rest}
    >
      {children}
    </span>
  );
};

// -----------------------------
//  Content
// -----------------------------

type AvatarContentProps<T extends ElementType = "hgroup"> = PolymorphicProps<
  T,
  {
    hidden?: boolean;
  }
>;

Avatar.Content = function AvatarContent<T extends ElementType = "hgroup">({
  tag,
  hidden = false,
  children,
  className,
  ...rest
}: AvatarContentProps<T>) {
  const Tag = tag ?? "hgroup";

  if (hidden) {
    return;
  }

  return (
    <Tag className={clsx("avatar-content", className)} {...rest}>
      {children}
    </Tag>
  );
};

// -----------------------------
//  Title
// -----------------------------

type AvatarTitleProps = {
  tag?: ElementType;
  hidden?: boolean;
  children: ReactNode;
  className?: string;
};

Avatar.Title = function AvatarTitle({
  tag = "h3",
  hidden = false,

  children,
  className,
}: AvatarTitleProps) {
  if (hidden) {
    return;
  }

  return (
    <Text
      className={clsx("avatar-title", className)}
      tag={tag}
      textStyle="md"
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

type AvatarDescriptionProps = {
  tag?: ElementType;
  hidden?: boolean;
  children: ReactNode;
  className?: string;
};

Avatar.Description = function AvatarDescription({
  tag = "p",
  hidden = false,

  children,
  className,
}: AvatarDescriptionProps) {
  if (hidden) {
    return;
  }

  return (
    <Text
      className={clsx("avatar-description", className)}
      tag={tag}
      textStyle="md"
      maxWidth={0}
      margin="none"
    >
      {children}
    </Text>
  );
};
