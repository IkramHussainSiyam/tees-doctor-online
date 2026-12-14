import clsx from "clsx";
import { ChevronLeft, ChevronRight } from "lucide-react";
import {
  Children,
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ComponentPropsWithRef,
  type KeyboardEvent,
  type PointerEvent,
  type ReactNode,
} from "react";
import "./slider.css";

type SlidesPerViewConfig =
  | number
  | {
      base: number;
      lg?: number;
      md?: number;
      sm?: number;
    };

// Adjust these to match your site's exact breakpoint values (desktop-first)
const BREAKPOINTS = {
  lg: "(width <= 64em)",
  md: "(width <= 48em)",
  sm: "(width <= 30em)",
} as const;

function resolveSlidesPerView(config: SlidesPerViewConfig): number {
  if (typeof config === "number") return Math.max(1, config);
  if (typeof window === "undefined") return Math.max(1, config.base);

  if (config.sm !== undefined && window.matchMedia(BREAKPOINTS.sm).matches) {
    return Math.max(1, config.sm);
  }
  if (config.md !== undefined && window.matchMedia(BREAKPOINTS.md).matches) {
    return Math.max(1, config.md);
  }
  if (config.lg !== undefined && window.matchMedia(BREAKPOINTS.lg).matches) {
    return Math.max(1, config.lg);
  }

  return Math.max(1, config.base);
}

type SliderContextValue = {
  currentIndex: number;
  maxIndex: number;
  slidesPerView: number;
  canPrev: boolean;
  canNext: boolean;
  goTo: (index: number) => void;
  prev: () => void;
  next: () => void;
  setTotalSlides: (count: number) => void;
};

const SliderContext = createContext<SliderContextValue | null>(null);

function useSliderContext() {
  const ctx = useContext(SliderContext);
  if (!ctx) {
    throw new Error("Slider sub-components must be used inside <Slider>");
  }
  return ctx;
}

type Props = ComponentPropsWithRef<"div"> & {
  hidden?: boolean;
  loop?: boolean;
  slidesPerView?: SlidesPerViewConfig;
  defaultIndex?: number;
};

/**
 * @props `hidden` `loop` `slidesPerView` `defaultIndex`
 */
export default function Slider({
  hidden = false,
  loop = false,
  slidesPerView = 1,
  defaultIndex = 0,

  children,
  className,
  onKeyDown,

  ...rest
}: Props) {
  const [totalSlides, setTotalSlides] = useState(0);
  const [activeSlidesPerView, setActiveSlidesPerView] = useState(() =>
    resolveSlidesPerView(slidesPerView),
  );
  const [currentIndex, setCurrentIndex] = useState(defaultIndex);

  useEffect(() => {
    const update = () => {
      setActiveSlidesPerView(resolveSlidesPerView(slidesPerView));
    };

    update();

    const queries = Object.values(BREAKPOINTS).map((q) => window.matchMedia(q));
    queries.forEach((mql) => mql.addEventListener("change", update));
    return () => {
      queries.forEach((mql) => mql.removeEventListener("change", update));
    };
  }, [slidesPerView]);

  const maxIndex = Math.max(0, totalSlides - activeSlidesPerView);
  const safeIndex = Math.min(currentIndex, maxIndex);

  useEffect(() => {
    if (currentIndex > maxIndex) {
      setCurrentIndex(maxIndex);
    }
  }, [currentIndex, maxIndex]);

  const goTo = useCallback(
    (index: number) => {
      if (maxIndex === 0) {
        setCurrentIndex(0);
        return;
      }

      if (loop) {
        const wrapped =
          ((index % (maxIndex + 1)) + (maxIndex + 1)) % (maxIndex + 1);
        setCurrentIndex(wrapped);
      } else {
        setCurrentIndex(Math.max(0, Math.min(index, maxIndex)));
      }
    },
    [loop, maxIndex],
  );

  const prev = useCallback(() => goTo(safeIndex - 1), [goTo, safeIndex]);
  const next = useCallback(() => goTo(safeIndex + 1), [goTo, safeIndex]);

  const handleKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    onKeyDown?.(e);
    if (e.defaultPrevented) return;

    if (e.key === "ArrowLeft") {
      e.preventDefault();
      prev();
    } else if (e.key === "ArrowRight") {
      e.preventDefault();
      next();
    }
  };

  if (hidden) {
    return;
  }

  const canPrev = loop ? maxIndex > 0 : safeIndex > 0;
  const canNext = loop ? maxIndex > 0 : safeIndex < maxIndex;

  return (
    <SliderContext.Provider
      value={{
        currentIndex: safeIndex,
        maxIndex,
        slidesPerView: activeSlidesPerView,
        canPrev,
        canNext,
        goTo,
        prev,
        next,
        setTotalSlides,
      }}
    >
      <div
        role="region"
        aria-roledescription="carousel"
        tabIndex={0}
        className={clsx("slider-component", className)}
        onKeyDown={handleKeyDown}
        {...rest}
      >
        {children}
      </div>
    </SliderContext.Provider>
  );
}

type SliderTrackProps = ComponentPropsWithRef<"div"> & {
  hidden?: boolean;
  children: ReactNode;
};

/**
 * @props `hidden`
 */
Slider.Track = function SliderTrack({
  hidden = false,

  className,
  children,

  ...rest
}: SliderTrackProps) {
  const { currentIndex, slidesPerView, prev, next, setTotalSlides } =
    useSliderContext();

  const [dragOffset, setDragOffset] = useState(0);
  const [isDragging, setIsDragging] = useState(false);

  const startXRef = useRef(0);
  const pointerIdRef = useRef<number | null>(null);
  const didDragRef = useRef(false);

  const slideCount = Children.toArray(children).filter(Boolean).length;

  useEffect(() => {
    setTotalSlides(slideCount);
  }, [slideCount, setTotalSlides]);

  const handlePointerDown = (e: PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;

    startXRef.current = e.clientX;
    pointerIdRef.current = e.pointerId;
    didDragRef.current = false;
    setIsDragging(true);
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const handlePointerMove = (e: PointerEvent<HTMLDivElement>) => {
    if (!isDragging || pointerIdRef.current !== e.pointerId) return;

    const delta = e.clientX - startXRef.current;
    if (Math.abs(delta) > 5) {
      didDragRef.current = true;
    }
    setDragOffset(delta);
  };

  const endDrag = (e: PointerEvent<HTMLDivElement>) => {
    if (!isDragging || pointerIdRef.current !== e.pointerId) return;

    const threshold = 50;
    if (dragOffset < -threshold) {
      next();
    } else if (dragOffset > threshold) {
      prev();
    }

    setIsDragging(false);
    setDragOffset(0);
    pointerIdRef.current = null;

    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
  };

  if (hidden) {
    return;
  }

  return (
    <div className={clsx("slider-viewport", className)} {...rest}>
      <div
        className="slider-track"
        data-dragging={isDragging || undefined}
        style={
          {
            "--slides-per-view": slidesPerView,
            "--slide-index": currentIndex,
            "--drag-offset": `${dragOffset}px`,
          } as React.CSSProperties
        }
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={endDrag}
        onPointerCancel={endDrag}
        onClickCapture={(e) => {
          if (didDragRef.current) {
            e.preventDefault();
            e.stopPropagation();
            didDragRef.current = false;
          }
        }}
      >
        {children}
      </div>
    </div>
  );
};

type SliderSlideProps = ComponentPropsWithRef<"div"> & {
  hidden?: boolean;
};

/**
 * @props `hidden`
 */
Slider.Slide = function SliderSlide({
  hidden = false,

  className,
  children,

  ...rest
}: SliderSlideProps) {
  if (hidden) {
    return;
  }

  return (
    <div
      role="group"
      aria-roledescription="slide"
      className={clsx("slider-slide", className)}
      {...rest}
    >
      {children}
    </div>
  );
};

type SliderButtonProps = ComponentPropsWithRef<"button"> & {
  hidden?: boolean;
};

/**
 * @props `hidden`
 */
Slider.Prev = function SliderPrev({
  hidden = false,

  className,
  children,
  onClick,
  disabled,

  ...rest
}: SliderButtonProps) {
  const { prev, canPrev } = useSliderContext();

  if (hidden) {
    return;
  }

  return (
    <button
      type="button"
      aria-label="Previous slide"
      disabled={disabled ?? !canPrev}
      className={clsx("slider-btn slider-prev", className)}
      onClick={(e) => {
        onClick?.(e);
        prev();
      }}
      {...rest}
    >
      {children ?? (
        <div className="slider-icon | icon">
          <ChevronLeft />
        </div>
      )}
    </button>
  );
};

/**
 * @props `hidden`
 */
Slider.Next = function SliderNext({
  hidden = false,

  className,
  children,
  onClick,
  disabled,

  ...rest
}: SliderButtonProps) {
  const { next, canNext } = useSliderContext();

  if (hidden) {
    return;
  }

  return (
    <button
      type="button"
      aria-label="Next slide"
      disabled={disabled ?? !canNext}
      className={clsx("slider-btn slider-next", className)}
      onClick={(e) => {
        onClick?.(e);
        next();
      }}
      {...rest}
    >
      {children ?? (
        <div className="slider-icon | icon">
          <ChevronRight />
        </div>
      )}
    </button>
  );
};

type SliderDotsProps = ComponentPropsWithRef<"div"> & {
  hidden?: boolean;
};

/**
 * @props `hidden`
 */
Slider.Dots = function SliderDots({
  hidden = false,

  className,

  ...rest
}: SliderDotsProps) {
  const { currentIndex, maxIndex, goTo } = useSliderContext();

  if (hidden || maxIndex <= 0) {
    return;
  }

  return (
    <div
      role="tablist"
      aria-label="Slide navigation"
      className={clsx("slider-dots", className)}
      {...rest}
    >
      {Array.from({ length: maxIndex + 1 }, (_, i) => (
        <button
          key={i}
          type="button"
          role="tab"
          aria-label={`Go to slide ${i + 1}`}
          aria-selected={currentIndex === i}
          data-active={currentIndex === i || undefined}
          className="slider-dot"
          onClick={() => goTo(i)}
        />
      ))}
    </div>
  );
};
