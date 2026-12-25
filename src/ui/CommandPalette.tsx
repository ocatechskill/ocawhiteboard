import { useEffect, useMemo, useRef, useState } from "react";
import { useFocusTrap } from "./useFocusTrap";

export type PaletteItem = {
  id: string;
  label: string;
  hint?: string;
  shortcut?: string;
  keywords?: string;
};

/**
 * Filter and rank palette items by the text the user typed.
 * Matches are case-insensitive. A match at the start ranks higher.
 * Word matches rank higher than scattered single-letter matches.
 */
export function filterPaletteItems(items: PaletteItem[], query: string): PaletteItem[] {
  const q = query.trim().toLowerCase();
  if (!q) return items;
  const scored: { item: PaletteItem; score: number }[] = [];
  for (const item of items) {
    const text = `${item.label} ${item.keywords ?? ""} ${item.hint ?? ""}`.toLowerCase();
    const score = scoreMatch(text, q);
    if (score !== null) scored.push({ item, score });
  }
  scored.sort((a, b) => b.score - a.score);
  return scored.map((entry) => entry.item);
}

function scoreMatch(text: string, query: string): number | null {
  if (text.startsWith(query)) return 100;
  if (text.includes(query)) {
    // A word-start match ranks above a match inside a word.
    const words = text.split(/\W+/);
    for (const word of words) {
      if (word.startsWith(query)) return 80;
    }
    return 50;
  }
  // Fallback: every query letter appears in order (subsequence match).
  let index = 0;
  for (const ch of text) {
    if (ch === query[index]) index += 1;
    if (index === query.length) return 10;
  }
  return null;
}

type Props = {
  items: PaletteItem[];
  placeholder?: string;
  onSelect: (id: string) => void;
  onClose: () => void;
};

export function CommandPalette({ items, placeholder, onSelect, onClose }: Props) {
  const [query, setQuery] = useState("");
  const [activeIndex, setActiveIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLUListElement>(null);
  const dialogRef = useRef<HTMLElement>(null);
  useFocusTrap(dialogRef);

  const filtered = useMemo(() => filterPaletteItems(items, query), [items, query]);

  useEffect(() => {
    setActiveIndex(0);
  }, [query]);

  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        onClose();
      }
    };
    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, [onClose]);

  const activate = (index: number) => {
    const clamped = Math.max(0, Math.min(index, filtered.length - 1));
    setActiveIndex(clamped);
    listRef.current
      ?.querySelectorAll<HTMLElement>("[data-index]")
      [clamped]?.scrollIntoView({ block: "nearest" });
  };

  const commit = (index: number) => {
    const item = filtered[index];
    if (!item) return;
    onClose();
    onSelect(item.id);
  };

  const onInputKeyDown = (event: React.KeyboardEvent) => {
    if (event.key === "ArrowDown") {
      event.preventDefault();
      if (filtered.length > 0) activate(Math.min(activeIndex + 1, filtered.length - 1));
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      activate(Math.max(activeIndex - 1, 0));
    } else if (event.key === "Home") {
      event.preventDefault();
      activate(0);
    } else if (event.key === "End") {
      event.preventDefault();
      activate(filtered.length - 1);
    } else if (event.key === "Enter") {
      event.preventDefault();
      commit(activeIndex);
    }
  };

  return (
    <div className="palette-backdrop" role="presentation" onMouseDown={onClose}>
      <section
        ref={dialogRef}
        className="palette"
        role="dialog"
        aria-modal="true"
        aria-label="Commands"
        tabIndex={-1}
        onMouseDown={(event) => event.stopPropagation()}
      >
        <div className="palette-input-row">
          <span className="palette-prompt" aria-hidden="true">
            &gt;
          </span>
          <input
            ref={inputRef}
            className="palette-input"
            type="text"
            value={query}
            placeholder={placeholder ?? "Type a command or search"}
            aria-label="Search commands"
            onChange={(event) => setQuery(event.target.value)}
            onKeyDown={onInputKeyDown}
          />
          <kbd className="palette-esc">Esc</kbd>
        </div>
        {filtered.length === 0 ? (
          <p className="palette-empty">No matching commands.</p>
        ) : (
          <ul className="palette-list" ref={listRef} role="listbox" aria-label="Commands">
            {filtered.map((item, index) => (
              <li key={item.id}>
                <button
                  type="button"
                  data-index={index}
                  role="option"
                  aria-selected={index === activeIndex}
                  className={`palette-item${index === activeIndex ? " active" : ""}`}
                  onMouseEnter={() => setActiveIndex(index)}
                  onClick={() => commit(index)}
                >
                  <span className="palette-label">{item.label}</span>
                  {item.hint ? <span className="palette-hint">{item.hint}</span> : null}
                  {item.shortcut ? (
                    <span className="palette-shortcut">{item.shortcut}</span>
                  ) : null}
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
