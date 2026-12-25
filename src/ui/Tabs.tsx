import { useEffect, useRef, useState } from "react";

type TabData = { id: string; name: string; dirty: boolean };

type Props = {
  tabs: TabData[];
  activeId: string;
  onSelect: (id: string) => void;
  onClose: (id: string) => void;
  onNew: () => void;
  renamingId?: string | null;
  onRename?: (id: string) => void;
  onRenameCommit?: (id: string, name: string) => void;
  onRenameCancel?: () => void;
  onMove?: (id: string, toIndex: number) => void;
  onCloseOther?: (id: string) => void;
  onCloseAll?: () => void;
};

type MenuState = { tabId: string; x: number; y: number } | null;

/**
 * Row of open drawings.
 * Click to switch. Middle-click or x closes. Double-click renames.
 * Right-click opens the tab menu. Drag a tab to reorder it.
 */
export function Tabs({
  tabs,
  activeId,
  onSelect,
  onClose,
  onNew,
  renamingId = null,
  onRename,
  onRenameCommit,
  onRenameCancel,
  onMove,
  onCloseOther,
  onCloseAll,
}: Props) {
  const [menu, setMenu] = useState<MenuState>(null);
  const [dragId, setDragId] = useState<string | null>(null);
  const [dragOverId, setDragOverId] = useState<string | null>(null);
  const renameInputRef = useRef<HTMLInputElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const tabRefs = useRef(new Map<string, HTMLDivElement>());

  useEffect(() => {
    if (renamingId && renameInputRef.current) {
      renameInputRef.current.focus();
      renameInputRef.current.select();
    }
  }, [renamingId]);

  useEffect(() => {
    if (!menu) return;
    const close = (event: MouseEvent) => {
      // Ignore presses inside the menu so menu item clicks can complete.
      if (menuRef.current?.contains(event.target as Node)) return;
      setMenu(null);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setMenu(null);
    };
    window.addEventListener("mousedown", close, true);
    window.addEventListener("keydown", onKey, true);
    return () => {
      window.removeEventListener("mousedown", close, true);
      window.removeEventListener("keydown", onKey, true);
    };
  }, [menu]);

  useEffect(() => {
    if (!menu) return;
    // Move focus into the menu so keyboard users can operate it.
    const first = menuRef.current?.querySelector<HTMLButtonElement>(
      '[role="menuitem"]:not(:disabled)',
    );
    first?.focus();
  }, [menu]);

  const openMenu = (event: React.MouseEvent, tabId: string) => {
    event.preventDefault();
    event.stopPropagation();
    setMenu({ tabId, x: event.clientX, y: event.clientY });
  };

  const closeMenu = (restoreFocus = false) => {
    const tabId = menu?.tabId;
    setMenu(null);
    if (restoreFocus && tabId) {
      tabRefs.current.get(tabId)?.focus();
    }
  };

  const onMenuKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    const items = Array.from(
      menuRef.current?.querySelectorAll<HTMLButtonElement>(
        '[role="menuitem"]:not(:disabled)',
      ) ?? [],
    );
    if (items.length === 0) return;
    const current = items.indexOf(document.activeElement as HTMLButtonElement);
    let next = current;
    switch (event.key) {
      case "ArrowDown":
        next = current < 0 ? 0 : (current + 1) % items.length;
        break;
      case "ArrowUp":
        next = current <= 0 ? items.length - 1 : current - 1;
        break;
      case "Home":
        next = 0;
        break;
      case "End":
        next = items.length - 1;
        break;
      case "Escape":
        event.preventDefault();
        event.stopPropagation();
        closeMenu(true);
        return;
      case "Tab":
        closeMenu();
        return;
      default:
        return;
    }
    event.preventDefault();
    items[next]?.focus();
  };

  const focusAndSelectTab = (index: number) => {
    if (tabs.length === 0) return;
    const target = tabs[(index + tabs.length) % tabs.length];
    if (!target) return;
    tabRefs.current.get(target.id)?.focus();
    onSelect(target.id);
  };

  const menuTab = menu ? tabs.find((tab) => tab.id === menu.tabId) : undefined;

  return (
    <div className="tabbar">
      <div className="tabs" role="tablist" aria-label="Open drawings">
        {tabs.map((tab, index) => {
          const isActive = tab.id === activeId;
          const isRenaming = renamingId === tab.id;
          const cls = [
            "tab",
            isActive ? "active" : "",
            dragId === tab.id ? "dragging" : "",
            dragOverId === tab.id && dragId !== tab.id ? "drag-over" : "",
          ]
            .filter(Boolean)
            .join(" ");
          return (
            <div
              key={tab.id}
              ref={(node) => {
                if (node) tabRefs.current.set(tab.id, node);
                else tabRefs.current.delete(tab.id);
              }}
              role="tab"
              aria-selected={isActive}
              tabIndex={isActive ? 0 : -1}
              className={cls}
              title={tab.name}
              draggable={!isRenaming}
              onClick={() => {
                if (!isRenaming) onSelect(tab.id);
              }}
              onDoubleClick={(event) => {
                event.stopPropagation();
                onRename?.(tab.id);
              }}
              onContextMenu={(event) => openMenu(event, tab.id)}
              onKeyDown={(event) => {
                if (isRenaming) return;
                if ((event.target as HTMLElement).closest(".tab-close")) return;
                if (event.key === "Enter" || event.key === " ") {
                  event.preventDefault();
                  onSelect(tab.id);
                  return;
                }
                if (event.key === "ArrowRight") {
                  event.preventDefault();
                  focusAndSelectTab(index + 1);
                  return;
                }
                if (event.key === "ArrowLeft") {
                  event.preventDefault();
                  focusAndSelectTab(index - 1);
                  return;
                }
                if (event.key === "Home") {
                  event.preventDefault();
                  focusAndSelectTab(0);
                  return;
                }
                if (event.key === "End") {
                  event.preventDefault();
                  focusAndSelectTab(tabs.length - 1);
                  return;
                }
                if (event.key === "ContextMenu" || (event.shiftKey && event.key === "F10")) {
                  event.preventDefault();
                  event.stopPropagation();
                  const rect = event.currentTarget.getBoundingClientRect();
                  setMenu({ tabId: tab.id, x: rect.left, y: rect.bottom });
                }
              }}
              onAuxClick={(event) => {
                if (event.button === 1) {
                  event.preventDefault();
                  onClose(tab.id);
                }
              }}
              onDragStart={(event) => {
                setDragId(tab.id);
                event.dataTransfer.effectAllowed = "move";
                event.dataTransfer.setData("text/plain", tab.id);
              }}
              onDragEnd={() => {
                setDragId(null);
                setDragOverId(null);
              }}
              onDragOver={(event) => {
                if (!dragId || dragId === tab.id) return;
                event.preventDefault();
                event.dataTransfer.dropEffect = "move";
                setDragOverId(tab.id);
              }}
              onDragLeave={() => {
                if (dragOverId === tab.id) setDragOverId(null);
              }}
              onDrop={(event) => {
                event.preventDefault();
                if (dragId && dragId !== tab.id) {
                  onMove?.(dragId, index);
                }
                setDragId(null);
                setDragOverId(null);
              }}
            >
              {isRenaming ? (
                <RenameInput
                  inputRef={renameInputRef}
                  initial={tab.name}
                  onCommit={(name) => onRenameCommit?.(tab.id, name)}
                  onCancel={() => onRenameCancel?.()}
                />
              ) : (
                <>
                  <span className="tab-name">{tab.name}</span>
                  {tab.dirty ? <span className="tab-dot" aria-label="Unsaved changes" /> : null}
                </>
              )}
              <button
                type="button"
                className="tab-close"
                title="Close tab"
                aria-label={`Close ${tab.name}`}
                onClick={(event) => {
                  event.stopPropagation();
                  onClose(tab.id);
                }}
              >
                <svg width="8" height="8" viewBox="0 0 8 8" aria-hidden="true">
                  <path d="M0 0l8 8M8 0L0 8" stroke="currentColor" strokeWidth="1.2" />
                </svg>
              </button>
            </div>
          );
        })}
      </div>
      <button
        type="button"
        className="tab-new"
        title="New drawing"
        aria-label="New drawing"
        onClick={onNew}
      >
        +
      </button>

      {menu && menuTab ? (
        <div
          ref={menuRef}
          className="tab-menu"
          role="menu"
          aria-label="Tab actions"
          style={{ left: menu.x, top: menu.y }}
          onMouseDown={(event) => event.stopPropagation()}
          onKeyDown={onMenuKeyDown}
        >
          <button
            type="button"
            role="menuitem"
            className="tab-menu-item"
            onClick={() => {
              setMenu(null);
              onRename?.(menu.tabId);
            }}
          >
            Rename tab...
          </button>
          <button
            type="button"
            role="menuitem"
            className="tab-menu-item"
            onClick={() => {
              setMenu(null);
              onClose(menu.tabId);
            }}
          >
            Close tab
          </button>
          <button
            type="button"
            role="menuitem"
            className="tab-menu-item"
            disabled={tabs.length <= 1}
            onClick={() => {
              const keep = menu.tabId;
              setMenu(null);
              onCloseOther?.(keep);
            }}
          >
            Close other tabs
          </button>
          <button
            type="button"
            role="menuitem"
            className="tab-menu-item"
            onClick={() => {
              setMenu(null);
              onCloseAll?.();
            }}
          >
            Close all tabs
          </button>
        </div>
      ) : null}
    </div>
  );
}

type RenameProps = {
  inputRef: React.RefObject<HTMLInputElement | null>;
  initial: string;
  onCommit: (name: string) => void;
  onCancel: () => void;
};

function RenameInput({ inputRef, initial, onCommit, onCancel }: RenameProps) {
  const [value, setValue] = useState(initial);
  const doneRef = useRef(false);

  const commit = () => {
    if (doneRef.current) return;
    doneRef.current = true;
    onCommit(value);
  };

  const cancel = () => {
    if (doneRef.current) return;
    doneRef.current = true;
    onCancel();
  };

  return (
    <input
      ref={inputRef}
      className="tab-rename-input"
      type="text"
      value={value}
      aria-label="Tab name"
      onClick={(event) => event.stopPropagation()}
      onDoubleClick={(event) => event.stopPropagation()}
      onChange={(event) => setValue(event.target.value)}
      onBlur={commit}
      onKeyDown={(event) => {
        if (event.key === "Enter") {
          event.preventDefault();
          commit();
        } else if (event.key === "Escape") {
          event.preventDefault();
          cancel();
        }
        event.stopPropagation();
      }}
    />
  );
}
