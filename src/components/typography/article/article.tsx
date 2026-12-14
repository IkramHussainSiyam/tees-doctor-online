import type { PolymorphicProps } from "$/utils/types";
import clsx from "clsx";
import "./article.css";

type AllowedTags = "article" | "div";
type Props<T extends AllowedTags = "article"> = PolymorphicProps<
  T,
  {
    hidden?: boolean;
  }
>;

/**
 * @props `tag` `hidden`
 */
export default function Article({
  tag,
  hidden = false,

  className,
  children,

  ...rest
}: Props) {
  const Tag = tag ?? "article";

  return (
    <Tag className={clsx("article", className)} {...rest}>
      {children}
    </Tag>
  );
}
