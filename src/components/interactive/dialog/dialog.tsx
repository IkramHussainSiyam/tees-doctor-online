import { Slot } from "@radix-ui/react-slot";
import clsx from "clsx";
import {
  createContext,
  useContext,
  useEffect,
  useRef,
  type ComponentProps,
  type ReactNode,
  type RefObject,
} from "react";
import "./dialog.css";

export type DialogContextType = {
  dialogRef: RefObject<HTMLDialogElement | null>;
  open: () => void;
  close: () => void;
};

export const DialogContext = createContext<DialogContextType | null>(null);

const useDialogContext = () => {
  const context = useContext(DialogContext);
  if (!context) {
    throw new Error("useContext must be within Dialog");
  }
  return context;
};

type DialogProps = ComponentProps<"div"> & {
  closeOnOutsideClick?: boolean;
  hidden?: boolean;
};

/**
 * @props `hidden`
 */
export default function Dialog({
  closeOnOutsideClick = true,
  hidden = false,

  children,
  className,

  ...rest
}: DialogProps) {
  let dialogRef = useRef<HTMLDialogElement | null>(null);

  const open = () => {
    dialogRef.current?.showModal();
  };

  const close = () => {
    dialogRef.current?.close();
  };

  useEffect(() => {
    const dialog = dialogRef.current;

    if (!closeOnOutsideClick || !dialog) {
      return;
    }

    const handleClick = (event: MouseEvent) => {
      const rect = dialog.getBoundingClientRect();

      const isInDialog =
        rect.top <= event.clientY &&
        event.clientY <= rect.bottom &&
        rect.left <= event.clientX &&
        event.clientX <= rect.right;

      if (!isInDialog) {
        dialog.close();
      }
    };

    dialog.addEventListener("click", handleClick);

    return () => {
      dialog.removeEventListener("click", handleClick);
    };
  }, [closeOnOutsideClick]);

  if (hidden) {
    return;
  }

  return (
    <DialogContext.Provider value={{ dialogRef, open, close }}>
      <div className={clsx("dialog-component", className)} {...rest}>
        {children}
      </div>
    </DialogContext.Provider>
  );
}

type DialogContentProps = Omit<ComponentProps<"dialog">, "children"> & {
  hidden?: boolean;
  children:
    | ReactNode
    | ((params: Pick<DialogContextType, "close" | "open">) => ReactNode);
};

/**
 * @props `hidden` `children | children({ close, open })`
 */
Dialog.Content = function DialogContent({
  hidden = false,

  className,
  children,

  ...rest
}: DialogContentProps) {
  const { dialogRef, close, open } = useDialogContext();

  return (
    <dialog
      ref={dialogRef}
      className={clsx("dialog-content", className)}
      {...rest}
    >
      {typeof children === "function" ? children({ close, open }) : children}
    </dialog>
  );
};

type DialogOpenProps = ComponentProps<"button"> & {
  asChild?: boolean;
  hidden?: boolean;
};

/**
 * @props `hidden` `asChild`
 */
Dialog.Open = function DialogOpen({
  asChild,
  hidden = false,
  children,
}: DialogOpenProps) {
  const Comp = asChild ? Slot : "button";

  const { open } = useDialogContext();

  if (hidden) {
    return;
  }

  return <Comp onClick={open}>{children}</Comp>;
};

type DialogCloseProps = ComponentProps<"button"> & {
  asChild?: boolean;
  hidden?: boolean;
};

/**
 * @props `hidden` `asChild`
 */
Dialog.Close = function DialogClose({
  asChild,
  hidden = false,
  children,
  className,
}: DialogCloseProps) {
  const Comp = asChild ? Slot : "button";

  const { close } = useDialogContext();

  if (hidden) {
    return;
  }

  return (
    <Comp
      className={!asChild ? clsx("dialog-close", className) : undefined}
      onClick={close}
    >
      {children}
    </Comp>
  );
};
