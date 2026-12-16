import { mapInlineStyles } from "$/utils";
import type { RadiusSizes } from "$/utils/types";
import clsx from "clsx";
import type { ComponentPropsWithRef } from "react";
import "./img.css";

type Variant =
  | "wide-2_39x1"
  | "wide-2x1"
  | "wide-16x9"
  | "wide-3x2"
  | "wide-5x4"
  | "square-1x1"
  | "tall-4x5"
  | "tall-2x3"
  | "auto"
  | "cover";

export type ImgProps = Omit<ComponentPropsWithRef<"img">, "src" | "alt"> & {
  src: ComponentPropsWithRef<"img">["src"];
  alt: ComponentPropsWithRef<"img">["alt"];
  variant?: Variant;

  imageFit?: "cover" | "contain" | "cover-transparent";
  imagePosition?: {
    x?: number;
    y?: number;
  };
  radius?: RadiusSizes;

  hidden?: boolean;
};

/**
 * @props `src` `alt` `variant` `imageFit` `imagePosition` `radius` `hidden`
 */
export default function Img({
  src = "/placeholder.svg",
  alt = "Placeholder Image",
  variant = "wide-16x9",
  imageFit = "cover",
  imagePosition,
  radius,
  hidden = false,

  className,
  style: inlineStyles,

  ...rest
}: ImgProps) {
  const style = mapInlineStyles(
    {
      "--_radius":
        radius && `${radius === "none" ? "0" : `var(--radius-${radius})`}`,
      "--_pos-x": imagePosition?.x && `${imagePosition.x}%`,
      "--_pos-y": imagePosition?.y && `${imagePosition.y}%`,
    },
    inlineStyles,
  );

  if (hidden) {
    return;
  }

  return (
    <figure
      className={clsx("image-wrap", className)}
      data-variant={variant !== "wide-16x9" ? variant : undefined}
      data-fit={imageFit !== "cover" ? imageFit : undefined}
      style={style}
    >
      <img className="image" src={src} alt={alt} {...rest} />
    </figure>
  );
}
