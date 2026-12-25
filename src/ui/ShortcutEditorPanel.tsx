import { useEffect, useRef, useState } from "react";
import {
  eventToShortcut,
  formatShortcut,
  parseShortcut,
  SHORTCUT_ACTIONS,
} from "../desktop/shortcuts";
import { useFocusTrap } from "./useFocusTrap";

type Props = {
  shortcuts: Record<string, string>;
  onChange: (next: Record<string, string>) => void;
  onClose: () => void;
};

export function ShortcutEditorPanel({
  shortcuts,
  onChange,
  onClose,
}: Props) {
  const [bindings, setBindings] = useState<Record<string, string>>(() => ({
    ...shortcuts,
  }));
  const [recordingId, setRecordingId] = useState<string | null>(null);
  // A rejected capture: the row being edited and the action already using the key.
  const [conflict, setConflict] = useState<{ rowId: string; actionId: string } | null>(null);
  const panelRef = useRef<HTMLElement>(null);
  useFocusTrap(panelRef);

  // Close on Escape.
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        if (recordingId) {
          setRecordingId(null);
          setConflict(null);
        } else {
          onClose();
        }
      }
    };
    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, [onClose, recordingId]);

  // Global capture while a row is in recording mode.
  useEffect(() => {
    if (!recordingId) return;
    const onKeyDown = (event: KeyboardEvent) => {
      event.preventDefault();
      event.stopPropagation();
      const next = eventToShortcut(event);
      if (!next) return;

      // Detect conflict with another action's binding.
      const conflicting = SHORTCUT_ACTIONS.find(
        (a) => a.id !== recordingId && (bindings[a.id] ?? a.default) === next,
      );
      if (conflicting) {
        setConflict({ rowId: recordingId, actionId: conflicting.id });
        return;
      }
      setConflict(null);
      setBindings((prev) => ({ ...prev, [recordingId]: next }));
      setRecordingId(null);
    };
    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, [recordingId, bindings]);

  const startRecording = (id: string) => {
    setRecordingId(id);
    setConflict(null);
  };

  const resetToDefaults = () => {
    setBindings({ ...DEFAULT_SHORTCUTS_FROM_ACTIONS() });
    setRecordingId(null);
    setConflict(null);
  };

  const save = () => {
    onChange(bindings);
    onClose();
  };

  const isConflictRow = (id: string): boolean => conflict?.rowId === id;
  const isConflictingBinding = (id: string): boolean => conflict?.actionId === id;

  return (
    <div className="dialog-backdrop" role="presentation" onMouseDown={onClose}>
      <section
        ref={panelRef}
        className="dialog shortcut-editor-panel"
        role="dialog"
        aria-modal="true"
        aria-label="Shortcut editor"
        tabIndex={-1}
        onMouseDown={(event) => event.stopPropagation()}
      >
        <h2>Shortcut editor</h2>
        <p className="shortcut-hint">
          Click a row and press a key combination to rebind it. Press Esc to
          cancel recording or close.
        </p>

        <ul className="shortcut-list">
          {SHORTCUT_ACTIONS.map((action) => {
            const current = bindings[action.id] ?? action.default;
            const isRecording = recordingId === action.id;
            return (
              <li
                key={action.id}
                className={`shortcut-entry${
                  isConflictRow(action.id) || isConflictingBinding(action.id)
                    ? " conflict"
                    : ""
                }${isRecording ? " recording" : ""}`}
              >
                <span className="shortcut-label">{action.label}</span>
                <button
                  type="button"
                  className={`shortcut-button${isRecording ? " recording" : ""}${
                    isConflictRow(action.id) ? " conflict" : ""
                  }`}
                  onClick={() => startRecording(action.id)}
                  onKeyDown={(event) => {
                    if (event.key === "Enter" || event.key === " ") {
                      event.preventDefault();
                      startRecording(action.id);
                    }
                  }}
                >
                  {isRecording ? (
                    <>
                      Press keys…
                      <span className="shortcut-capture-hint">(Esc to cancel)</span>
                    </>
                  ) : (
                    <>
                      {formatShortcut(parseShortcut(current) ?? { ctrl: false, shift: false, alt: false, meta: false, key: current })}
                      <span className="shortcut-kbd-hint">click to change</span>
                    </>
                  )}
                </button>
                {isConflictRow(action.id) && conflict ? (
                  <span className="shortcut-conflict" role="alert">
                    Already used by {findActionLabel(conflict.actionId)}
                  </span>
                ) : null}
              </li>
            );
          })}
        </ul>

        <div className="dialog-actions">
          <button type="button" onClick={resetToDefaults}>
            Reset to defaults
          </button>
          <button type="button" className="primary" onClick={save} disabled={!!conflict}>
            Done
          </button>
        </div>
      </section>
    </div>
  );
}

function DEFAULT_SHORTCUTS_FROM_ACTIONS(): Record<string, string> {
  const result: Record<string, string> = {};
  for (const action of SHORTCUT_ACTIONS) {
    result[action.id] = action.default;
  }
  return result;
}

function findActionLabel(id: string): string {
  const action = SHORTCUT_ACTIONS.find((a) => a.id === id);
  return action ? action.label : id;
}
