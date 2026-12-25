import { useEffect, useRef, useState } from "react";
import type { RecentEntry } from "../desktop/session";
import { thumbnailUrl } from "../desktop/thumbs";
import { useFocusTrap } from "./useFocusTrap";

type Props = {
  entries: RecentEntry[];
  onOpen: (path: string) => void;
  onRemove: (path: string) => void;
  onClose: () => void;
};

type Thumbs = Record<string, string | null>;

export function RecentPanel({ entries, onOpen, onRemove, onClose }: Props) {
  const [thumbs, setThumbs] = useState<Thumbs>({});
  const panelRef = useRef<HTMLElement>(null);
  useFocusTrap(panelRef);

  useEffect(() => {
    let live = true;
    for (const entry of entries) {
      if (entry.path in thumbs) continue;
      void thumbnailUrl(entry).then((url) => {
        if (!live) return;
        setThumbs((prev) => ({ ...prev, [entry.path]: url }));
      });
    }
    return () => {
      live = false;
    };
  }, [entries, thumbs]);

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

  return (
    <div className="recents-backdrop" role="presentation" onMouseDown={onClose}>
      <section
        ref={panelRef}
        className="recents"
        role="dialog"
        aria-modal="true"
        aria-label="Recent drawings"
        tabIndex={-1}
        onMouseDown={(event) => event.stopPropagation()}
      >
        <header>
          <h2>Recent drawings</h2>
          <button type="button" className="recents-close" onClick={onClose} aria-label="Close">
            ×
          </button>
        </header>

        {entries.length === 0 ? (
          <p className="recents-empty">No recent drawings yet.</p>
        ) : (
          <div className="recent-grid">
            {entries.map((entry) => {
              const thumb = thumbs[entry.path];
              return (
                <div className="recent-card" key={entry.path}>
                  <button
                    type="button"
                    className="recent-open"
                    onClick={() => onOpen(entry.path)}
                    title={entry.path}
                  >
                    <span className="recent-thumb">
                      {thumb ? (
                        <img src={thumb} alt="" />
                      ) : (
                        <span className="recent-thumb-empty">
                          {thumb === null ? "No preview" : ""}
                        </span>
                      )}
                    </span>
                    <span className="recent-name">{entry.name}</span>
                  </button>
                  <button
                    type="button"
                    className="recent-remove"
                    title="Remove from list"
                    aria-label={`Remove ${entry.name} from the list`}
                    onClick={() => onRemove(entry.path)}
                  >
                    ×
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
