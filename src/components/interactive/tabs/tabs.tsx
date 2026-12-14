import clsx from "clsx";
import {
  createContext,
  useContext,
  useId,
  useState,
  type ComponentPropsWithRef,
  type KeyboardEvent,
  type MouseEvent,
} from "react";
import "./tabs.css";

type TabsContextValue = {
  id: string;
  orientation: "horizontal" | "vertical";
  selectedValue: string | undefined;
  select: (value: string) => void;
};

const TabsContext = createContext<TabsContextValue | null>(null);

const useTabsContext = () => {
  const context = useContext(TabsContext);

  if (!context) {
    throw new Error("Tabs components must be used within Tabs");
  }

  return context;
};

type TabsProps = ComponentPropsWithRef<"div"> & {
  defaultValue?: string;
  value?: string;
  onValueChange?: (value: string) => void;
  orientation?: "horizontal" | "vertical";
  hidden?: boolean;
};

/**
 * @props `defaultValue` `value` `onValueChange` `orientation` `hidden`
 */
export default function Tabs({
  defaultValue,
  value,
  onValueChange,
  orientation = "horizontal",
  hidden = false,
  children,
  className,
  ...rest
}: TabsProps) {
  const id = useId();
  const [uncontrolledValue, setUncontrolledValue] = useState(defaultValue);
  const selectedValue = value ?? uncontrolledValue;

  const select = (nextValue: string) => {
    if (value === undefined) {
      setUncontrolledValue(nextValue);
    }

    onValueChange?.(nextValue);
  };

  if (hidden) {
    return;
  }

  return (
    <TabsContext.Provider value={{ id, orientation, selectedValue, select }}>
      <div
        {...rest}
        className={clsx("tabs-component", className)}
        data-orientation={orientation}
      >
        {children}
      </div>
    </TabsContext.Provider>
  );
}

type TabsListProps = ComponentPropsWithRef<"div"> & {
  hidden?: boolean;
};

/**
 * @props `hidden`
 */
Tabs.List = function TabsList({
  hidden = false,
  children,
  className,
  ...rest
}: TabsListProps) {
  const { orientation } = useTabsContext();

  if (hidden) {
    return;
  }

  return (
    <div
      {...rest}
      role="tablist"
      aria-orientation={orientation}
      className={clsx("tabs-list", className)}
    >
      {children}
    </div>
  );
};

type TabsTriggerProps = ComponentPropsWithRef<"button"> & {
  value: string;
  hidden?: boolean;
};

/**
 * @props `value` `disabled` `hidden`
 */
Tabs.Trigger = function TabsTrigger({
  value,
  disabled = false,
  hidden = false,
  children,
  className,
  onClick,
  onKeyDown,
  ...rest
}: TabsTriggerProps) {
  const { id, orientation, selectedValue, select } = useTabsContext();
  const isSelected = selectedValue === value;
  const tabId = `${id}-tab-${encodeURIComponent(value)}`;
  const panelId = `${id}-panel-${encodeURIComponent(value)}`;

  const handleClick = (event: MouseEvent<HTMLButtonElement>) => {
    onClick?.(event);

    if (!event.defaultPrevented) {
      select(value);
    }
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLButtonElement>) => {
    onKeyDown?.(event);

    if (event.defaultPrevented) {
      return;
    }

    const previousKey =
      orientation === "horizontal" ? "ArrowLeft" : "ArrowUp";
    const nextKey = orientation === "horizontal" ? "ArrowRight" : "ArrowDown";

    if (
      event.key !== previousKey &&
      event.key !== nextKey &&
      event.key !== "Home" &&
      event.key !== "End"
    ) {
      return;
    }

    const tabs = Array.from(
      event.currentTarget
        .closest('[role="tablist"]')
        ?.querySelectorAll<HTMLButtonElement>('[role="tab"]:not(:disabled)') ??
        [],
    );
    const currentIndex = tabs.indexOf(event.currentTarget);

    if (currentIndex === -1 || tabs.length === 0) {
      return;
    }

    event.preventDefault();

    let nextIndex: number;
    if (event.key === "Home") {
      nextIndex = 0;
    } else if (event.key === "End") {
      nextIndex = tabs.length - 1;
    } else if (event.key === previousKey) {
      nextIndex = (currentIndex - 1 + tabs.length) % tabs.length;
    } else {
      nextIndex = (currentIndex + 1) % tabs.length;
    }

    const nextTab = tabs[nextIndex];
    const nextValue = nextTab?.getAttribute("data-tab-value");

    if (nextTab && nextValue !== null) {
      nextTab.focus();
      select(nextValue);
    }
  };

  if (hidden) {
    return;
  }

  return (
    <button
      {...rest}
      type="button"
      role="tab"
      id={tabId}
      aria-selected={isSelected}
      aria-controls={panelId}
      tabIndex={isSelected ? 0 : -1}
      disabled={disabled}
      data-tab-value={value}
      className={clsx("tabs-trigger", className)}
      onClick={handleClick}
      onKeyDown={handleKeyDown}
    >
      {children}
    </button>
  );
};

type TabsContentProps = ComponentPropsWithRef<"div"> & {
  value: string;
  hidden?: boolean;
};

/**
 * @props `value` `hidden`
 */
Tabs.Content = function TabsContent({
  value,
  hidden = false,
  children,
  className,
  ...rest
}: TabsContentProps) {
  const { id, selectedValue } = useTabsContext();
  const tabId = `${id}-tab-${encodeURIComponent(value)}`;
  const panelId = `${id}-panel-${encodeURIComponent(value)}`;
  const isSelected = selectedValue === value;

  if (hidden) {
    return;
  }

  return (
    <div
      {...rest}
      role="tabpanel"
      id={panelId}
      aria-labelledby={tabId}
      tabIndex={0}
      hidden={!isSelected}
      className={clsx("tabs-content", className)}
    >
      {children}
    </div>
  );
};
