import { useEffect, useRef, useState } from "react";
import type { ExcalidrawImperativeAPI } from "@excalidraw/excalidraw/types";

// Use a simpler frame type to avoid complex type issues
type FrameElement = {
  id: string;
  type: "frame";
  x: number;
  y: number;
  width: number;
  height: number;
  name?: string | null;
  [key: string]: unknown;
};

type Props = {
  api: () => ExcalidrawImperativeAPI;
  frames: FrameElement[];
  activeFrameIndex: number;
  onSelectFrame: (index: number) => void;
  onReorderFrames: (frames: FrameElement[]) => void;
  onAddFrame: () => void;
  onDeleteFrame: (index: number) => void;
  onDuplicateFrame: (index: number) => void;
  onRenameFrame: (index: number, name: string) => void;
  isCollapsed: boolean;
  onToggleCollapse: () => void;
  thumbnailCache: Map<string, string>; // frameId -> dataUrl
  onGenerateThumbnail: (frame: FrameElement) => Promise<string>;
};

export function FrameThumbnailsSidebar({
  api,
  frames,
  activeFrameIndex,
  onSelectFrame,
  onReorderFrames,
  onAddFrame,
  onDeleteFrame,
  onDuplicateFrame,
  onRenameFrame,
  isCollapsed,
  onToggleCollapse,
  thumbnailCache,
  onGenerateThumbnail,
}: Props) {
  const sidebarRef = useRef<HTMLDivElement>(null);
  const dragStateRef = useRef<{ fromIndex: number; toIndex: number } | null>(null);
  const [renamingIndex, setRenamingIndex] = useState<number | null>(null);
  const [renameValue, setRenameValue] = useState("");
  const renameInputRef = useRef<HTMLInputElement>(null);

  // Generate thumbnails for frames that don't have them
  useEffect(() => {
    const instance = api();
    if (!instance) return;

    const generateMissing = async () => {
      for (const frame of frames) {
        if (!thumbnailCache.has(frame.id)) {
          try {
            await onGenerateThumbnail(frame);
            // The parent will update the cache via callback
          } catch {
            // Ignore thumbnail generation errors
          }
        }
      }
    };
    generateMissing();
  }, [api, frames, thumbnailCache, onGenerateThumbnail]);

  const handleDragStart = (e: React.DragEvent, index: number) => {
    dragStateRef.current = { fromIndex: index, toIndex: index };
    e.dataTransfer.effectAllowed = "move";
    e.currentTarget.classList.add("dragging");
  };

  const handleDragOver = (e: React.DragEvent, index: number) => {
    e.preventDefault();
    e.dataTransfer.dropEffect = "move";
    if (dragStateRef.current) {
      dragStateRef.current.toIndex = index;
    }
  };

  const handleDrop = (e: React.DragEvent, index: number) => {
    e.preventDefault();
    if (!dragStateRef.current) return;
    const { fromIndex } = dragStateRef.current;
    if (fromIndex !== index) {
      const newFrames = [...frames];
      const [moved] = newFrames.splice(fromIndex, 1);
      newFrames.splice(index, 0, moved);
      onReorderFrames(newFrames);
    }
    dragStateRef.current = null;
  };

  const handleDragEnd = (e: React.DragEvent) => {
    e.currentTarget.classList.remove("dragging");
    dragStateRef.current = null;
  };

  const startRename = (index: number, currentName: string) => {
    setRenamingIndex(index);
    setRenameValue(currentName);
    setTimeout(() => renameInputRef.current?.focus(), 0);
  };

  const commitRename = (index: number) => {
    if (renameValue.trim()) {
      onRenameFrame(index, renameValue.trim());
    }
    setRenamingIndex(null);
    setRenameValue("");
  };

  const cancelRename = () => {
    setRenamingIndex(null);
    setRenameValue("");
  };

  const handleKeyDown = (e: React.KeyboardEvent, index: number) => {
    if (renamingIndex === index) {
      if (e.key === "Enter") {
        e.preventDefault();
        commitRename(index);
      } else if (e.key === "Escape") {
        e.preventDefault();
        cancelRename();
      }
      return;
    }
    switch (e.key) {
      case "Enter":
        onSelectFrame(index);
        break;
      case "Delete":
        e.preventDefault();
        onDeleteFrame(index);
        break;
      case "d":
        if (e.ctrlKey || e.metaKey) {
          e.preventDefault();
          onDuplicateFrame(index);
        }
        break;
      case "r":
        if (e.ctrlKey || e.metaKey) {
          e.preventDefault();
          const frame = frames[index];
          startRename(index, frame.name || `Slide ${index + 1}`);
        }
        break;
    }
  };

  if (isCollapsed) {
    return (
      <button
        type="button"
        className="frame-thumbnails-toggle"
        onClick={onToggleCollapse}
        aria-label="Show frame thumbnails"
        title="Frames"
      >
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
          <rect x="3" y="3" width="7" height="7" rx="1" />
          <rect x="14" y="3" width="7" height="7" rx="1" />
          <rect x="3" y="14" width="7" height="7" rx="1" />
          <rect x="14" y="14" width="7" height="7" rx="1" />
        </svg>
        <span className="frame-count">{frames.length}</span>
      </button>
    );
  }

  return (
    <aside className="frame-thumbnails-sidebar" ref={sidebarRef} role="complementary" aria-label="Frame thumbnails">
      <header className="frame-thumbnails-header">
        <h3>Frames ({frames.length})</h3>
        <div className="frame-thumbnails-actions">
          <button
            type="button"
            className="frame-thumbnails-btn"
            title="Add Frame"
            onClick={onAddFrame}
          >
            ➕
          </button>
          <button
            type="button"
            className="frame-thumbnails-btn"
            title="Collapse Sidebar"
            onClick={onToggleCollapse}
          >
            ◀
          </button>
        </div>
      </header>

      <div className="frame-thumbnails-list" role="list" aria-label="Frames">
        {frames.length === 0 ? (
          <div className="frame-thumbnails-empty">
            <p>No frames yet</p>
            <button type="button" className="primary" onClick={onAddFrame}>
              Create First Frame
            </button>
          </div>
        ) : (
          frames.map((frame, index) => (
            <div
              key={frame.id}
              className={`frame-thumbnail-item ${index === activeFrameIndex ? "active" : ""}`}
              draggable={true}
              onDragStart={(e) => handleDragStart(e, index)}
              onDragOver={(e) => handleDragOver(e, index)}
              onDrop={(e) => handleDrop(e, index)}
              onDragEnd={handleDragEnd}
              onClick={() => onSelectFrame(index)}
              onKeyDown={(e) => handleKeyDown(e, index)}
              tabIndex={0}
              role="listitem"
              aria-selected={index === activeFrameIndex}
              aria-label={frame.name || `Slide ${index + 1}`}
            >
              <div className="frame-thumbnail-preview">
                {(() => {
                  const thumbnail = thumbnailCache.get(frame.id);
                  if (thumbnail) {
                    return <img src={thumbnail} alt="" loading="lazy" />;
                  }
                  return (
                    <div className="frame-thumbnail-placeholder">
                      <svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5">
                        <rect x="3" y="3" width="18" height="18" rx="2" />
                      </svg>
                    </div>
                  );
                })()}
                {index === activeFrameIndex && <div className="frame-thumbnail-active-indicator" />}
              </div>

              <div className="frame-thumbnail-info">
                {renamingIndex === index ? (
                  <input
                    ref={renameInputRef}
                    type="text"
                    className="frame-thumbnail-rename-input"
                    value={renameValue}
                    onChange={(e) => setRenameValue(e.target.value)}
                    onBlur={() => commitRename(index)}
                    onKeyDown={(e) => handleKeyDown(e, index)}
                    autoFocus
                  />
                ) : (
                  <span
                    className="frame-thumbnail-name"
                    onDoubleClick={() => startRename(index, frame.name || `Slide ${index + 1}`)}
                  >
                    {frame.name || `Slide ${index + 1}`}
                  </span>
                )}
                <span className="frame-thumbnail-number">{index + 1}</span>
              </div>

              <div className="frame-thumbnail-menu">
                <button
                  type="button"
                  className="frame-thumbnail-menu-btn"
                  onClick={(e) => { e.stopPropagation(); onDuplicateFrame(index); }}
                  title="Duplicate (Ctrl+D)"
                >
                  📋
                </button>
                <button
                  type="button"
                  className="frame-thumbnail-menu-btn danger"
                  onClick={(e) => { e.stopPropagation(); onDeleteFrame(index); }}
                  title="Delete"
                  disabled={frames.length === 1}
                >
                  🗑
                </button>
              </div>
            </div>
          ))
        )}
      </div>
    </aside>
  );
}