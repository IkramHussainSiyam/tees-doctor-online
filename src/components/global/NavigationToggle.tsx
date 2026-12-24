/**
 * The menu button in the site header. Opens and closes the drawer that
 * Navigation.astro renders on the server: it sets `data-open` on the header
 * (the CSS shows the drawer and backdrop from that) and makes the drawer
 * inert while it's closed, so its links can't be tabbed to.
 *
 * Closes on Escape, on a click outside the header, on the backdrop, and when
 * a link in the drawer is followed.
 */
import { Menu, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";

type Props = { drawerId: string };

export default function NavigationToggle({ drawerId }: Props) {
  const [open, setOpen] = useState(false);
  const buttonRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const header = buttonRef.current?.closest<HTMLElement>(
      ".navigation-component",
    );
    const drawer = document.getElementById(drawerId);
    header?.toggleAttribute("data-open", open);
    drawer?.toggleAttribute("inert", !open);
    // Stop the page scrolling behind the open drawer.
    document.documentElement.classList.toggle("navigation-locked", open);
  }, [open, drawerId]);

  useEffect(() => {
    if (!open) return;
    const header = buttonRef.current?.closest(".navigation-component");

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      setOpen(false);
      buttonRef.current?.focus();
    };
    const onClick = (event: MouseEvent) => {
      const target = event.target as Element | null;
      if (
        !header?.contains(target) ||
        target?.closest(".navigation-backdrop, .navigation-drawer a")
      ) {
        setOpen(false);
      }
    };

    document.addEventListener("keydown", onKeyDown);
    document.addEventListener("click", onClick);
    return () => {
      document.removeEventListener("keydown", onKeyDown);
      document.removeEventListener("click", onClick);
    };
  }, [open]);

  // Coming back with the browser's back button can restore an open menu.
  useEffect(() => {
    const onPageShow = () => setOpen(false);
    window.addEventListener("pageshow", onPageShow);
    return () => window.removeEventListener("pageshow", onPageShow);
  }, []);

  return (
    <button
      ref={buttonRef}
      className="navigation-toggle"
      type="button"
      onClick={() => setOpen((value) => !value)}
      aria-controls={drawerId}
      aria-expanded={open}
      aria-label={open ? "Close menu" : "Open menu"}
    >
      {open ? <X aria-hidden="true" /> : <Menu aria-hidden="true" />}
    </button>
  );
}
