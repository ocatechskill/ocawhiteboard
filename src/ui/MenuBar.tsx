import { useEffect, useRef, useState } from "react";
import type { MenuItem } from "../desktop/menu";

type Props = {
  menu: MenuItem[];
  onSelect: (id: string) => void;
};

/** Value for a separator line in a menu list. */
function isSeparator(item: MenuItem): boolean {
  return item.text === "-";
}

/**
 * In-app menu bar that replaces the native window menu, so it matches the
 * borderless window and its dark theme.
 */
export function MenuBar({ menu, onSelect }: Props) {
  const [openIndex, setOpenIndex] = useState<number | null>(null);
  const [submenu, setSubmenu] = useState<string | null>(null);
  const barRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (openIndex === null) {
      setSubmenu(null);
      return;
    }
    const onPointerDown = (event: MouseEvent) => {
      if (!barRef.current?.contains(event.target as Node)) {
        setOpenIndex(null);
      }
    };
    document.addEventListener("mousedown", onPointerDown);
    return () => document.removeEventListener("mousedown", onPointerDown);
  }, [openIndex]);

  const close = (focusRoot = false) => {
    const root = openIndex;
    setOpenIndex(null);
    setSubmenu(null);
    if (focusRoot && root !== null) {
      const button = barRef.current?.querySelectorAll<HTMLButtonElement>(".menu-title")[root];
      button?.focus();
    }
  };

  const focusItem = (root: number, position: "first" | "last") => {
    window.requestAnimationFrame(() => {
      const popup = barRef.current?.querySelectorAll<HTMLElement>(".menu-root")[root];
      const items = popup?.querySelectorAll<HTMLButtonElement>(".menu-popup > .menu-entry > .menu-item");
      if (!items || items.length === 0) return;
      items[position === "first" ? 0 : items.length - 1]?.focus();
    });
  };

  const openRoot = (index: number, focus = false) => {
    setOpenIndex(index);
    setSubmenu(null);
    if (focus) focusItem(index, "first");
  };

  const focusRootButton = (index: number) => {
    const buttons = barRef.current?.querySelectorAll<HTMLButtonElement>(".menu-title");
    if (!buttons || buttons.length === 0) return;
    const clamped = ((index % buttons.length) + buttons.length) % buttons.length;
    buttons[clamped]?.focus();
  };

  const stepRoot = (delta: number) => {
    if (openIndex === null) {
      // Closed menubar: Left/Right move focus between the top-level buttons.
      const buttons = Array.from(
        barRef.current?.querySelectorAll<HTMLButtonElement>(".menu-title") ?? [],
      );
      const at = buttons.indexOf(document.activeElement as HTMLButtonElement);
      if (at >= 0) focusRootButton(at + delta);
      return;
    }
    const next = (openIndex + delta + menu.length) % menu.length;
    openRoot(next, true);
  };

  const activate = (item: MenuItem) => {
    if (item.menuItems || !item.id) return;
    setOpenIndex(null);
    setSubmenu(null);
    onSelect(item.id);
  };

  const openSubmenu = (key: string, entry: HTMLElement | null) => {
    setSubmenu(key);
    window.requestAnimationFrame(() => {
      entry
        ?.querySelector<HTMLButtonElement>(".menu-popup.submenu .menu-item:not(:disabled)")
        ?.focus();
    });
  };

  const onItemKeyDown = (event: React.KeyboardEvent<HTMLButtonElement>, item: MenuItem) => {
    const current = event.currentTarget;
    const list = current.parentElement?.parentElement;
    const items = Array.from(
      list?.querySelectorAll<HTMLButtonElement>(":scope > .menu-entry > .menu-item") ?? [],
    ).filter((element) => !element.disabled);
    const at = items.indexOf(current);

    if (event.key === "ArrowDown") {
      event.preventDefault();
      items[(at + 1) % items.length]?.focus();
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      items[(at - 1 + items.length) % items.length]?.focus();
    } else if (event.key === "Home") {
      event.preventDefault();
      items[0]?.focus();
    } else if (event.key === "End") {
      event.preventDefault();
      items[items.length - 1]?.focus();
    } else if (event.key === "ArrowRight") {
      if (item.menuItems) {
        event.preventDefault();
        openSubmenu(item.id ?? item.text, current.parentElement);
      } else {
        stepRoot(1);
      }
    } else if (event.key === "Enter" || event.key === " ") {
      if (item.menuItems) {
        event.preventDefault();
        openSubmenu(item.id ?? item.text, current.parentElement);
      }
    } else if (event.key === "ArrowLeft") {
      event.preventDefault();
      const parentEntry = current.closest(".menu-popup.submenu")?.parentElement;
      if (parentEntry) {
        setSubmenu(null);
        parentEntry.querySelector<HTMLButtonElement>(":scope > .menu-item")?.focus();
      } else {
        stepRoot(-1);
      }
    } else if (event.key === "Escape") {
      event.preventDefault();
      close(true);
    } else if (event.key === "Tab") {
      close();
    }
  };

  /** depth 0 is a top level menu, depth 1 is a submenu. */
  const renderItems = (items: MenuItem[], depth: number): React.ReactNode =>
    items.map((item, index) => {
      if (isSeparator(item)) {
        return <li key={`sep-${depth}-${index}`} className="menu-sep" role="separator" />;
      }
      const key = item.id ?? `${item.text}-${index}`;
      const hasSubmenu = Boolean(item.menuItems?.length);
      return (
        <li
          key={key}
          className="menu-entry"
          role="none"
          onMouseEnter={() => {
            // A plain entry closes the submenu of a sibling entry, but not the
            // submenu it belongs to.
            if (hasSubmenu) setSubmenu(key);
            else if (depth === 0) setSubmenu(null);
          }}
        >
          <button
            type="button"
            role={item.isChecked === undefined ? "menuitem" : "menuitemcheckbox"}
            className={`menu-item${hasSubmenu && submenu === key ? " open" : ""}`}
            disabled={item.isDisabled}
            tabIndex={-1}
            aria-haspopup={hasSubmenu ? "menu" : undefined}
            aria-expanded={hasSubmenu ? submenu === key : undefined}
            aria-checked={item.isChecked === undefined ? undefined : item.isChecked}
            onKeyDown={(event) => onItemKeyDown(event, item)}
            onClick={() => activate(item)}
          >
            <span className="menu-check" aria-hidden="true">
              {item.isChecked ? "✓" : ""}
            </span>
            <span className="menu-label">{item.text}</span>
            {item.shortcut ? <span className="menu-shortcut">{item.shortcut}</span> : null}
            {hasSubmenu ? <span className="menu-arrow" aria-hidden="true">›</span> : null}
          </button>
          {hasSubmenu && submenu === key ? (
            <ul className="menu-popup submenu" role="menu">
              {renderItems(item.menuItems ?? [], depth + 1)}
            </ul>
          ) : null}
        </li>
      );
    });

  return (
    <div className="menubar" role="menubar" aria-label="Main menu" ref={barRef}>
      {menu.map((root, index) => (
        <div key={root.id ?? root.text} className={`menu-root${openIndex === index ? " open" : ""}`}>
          <button
            type="button"
            role="menuitem"
            className="menu-title"
            aria-haspopup="menu"
            aria-expanded={openIndex === index}
            // Open on pointer down: the title bar is the window drag region, so
            // a click can be lost when the window takes focus. See TitleBar.
            onPointerDown={(event) => {
              if (event.button !== 0) return;
              event.preventDefault();
              if (openIndex === index) close();
              else openRoot(index);
            }}
            onMouseEnter={() => {
              if (openIndex !== null && openIndex !== index) openRoot(index);
            }}
            onKeyDown={(event) => {
              if (event.key === "ArrowDown" || event.key === "Enter" || event.key === " ") {
                event.preventDefault();
                openRoot(index, true);
              } else if (event.key === "Escape") {
                event.preventDefault();
                close(true);
              } else if (event.key === "ArrowRight") {
                event.preventDefault();
                stepRoot(1);
              } else if (event.key === "ArrowLeft") {
                event.preventDefault();
                stepRoot(-1);
              }
            }}
          >
            {root.text}
          </button>
          {openIndex === index && root.menuItems ? (
            <ul className="menu-popup" role="menu" aria-label={root.text}>
              {renderItems(root.menuItems, 0)}
            </ul>
          ) : null}
        </div>
      ))}
    </div>
  );
}
