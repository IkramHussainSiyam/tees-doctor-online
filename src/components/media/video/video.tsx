import { mapInlineStyles } from "$/utils";
import type { RadiusSizes } from "$/utils/types";
import clsx from "clsx";
import type { ComponentPropsWithRef } from "react";
import "./video.css";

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

type Props = Omit<ComponentPropsWithRef<"video">, "src"> & {
  url?: string;
  variant?: Variant;
  videoFit?: "cover" | "contain";
  radius?: RadiusSizes;
  autoPlay?: boolean;
  loop?: boolean;
  muted?: boolean;

  hidden?: boolean;
};

/**
 * @props `url` `variant` `videoFit` `radius` `autoPlay` `loop` `muted` `hidden`
 */
export default function Video({
  url = "https://timothyricks.us.getafile.online/background-video",
  variant = "wide-16x9",
  videoFit = "cover",
  radius,
  autoPlay = true,
  loop = true,
  muted = true,
  hidden = false,

  className,
  style: inlineStyles,

  ...rest
}: Props) {
  const style = mapInlineStyles(
    {
      "--_radius": radius && `var(--radius-${radius})`,
    },
    inlineStyles,
  );

  if (hidden) {
    return;
  }

  return (
    <video
      className={clsx("video", className)}
      data-variant={variant !== "wide-16x9" ? variant : undefined}
      data-fit={videoFit !== "cover" ? videoFit : undefined}
      style={style}
      src={url}
      autoPlay={autoPlay || undefined}
      loop={loop || undefined}
      muted={muted || undefined}
      {...rest}
    />
  );
}
