import { useEffect, useRef } from "react";
import { useFocusTrap } from "./useFocusTrap";

export type DialogAction = {
  id: string;
  label: string;
  primary?: boolean;
};

export type DialogRequest = {
  title: string;
  body: string;
  actions: DialogAction[];
  cancelId?: string;
};

type Props = {
  request: DialogRequest;
  onClose: (id: string) => void;
};

export function Dialog({ request, onClose }: Props) {
  const primaryRef = useRef<HTMLButtonElement | null>(null);
  const dialogRef = useRef<HTMLDivElement>(null);
  useFocusTrap(dialogRef);

  useEffect(() => {
    primaryRef.current?.focus();
  }, [request]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && request.cancelId) {
        event.preventDefault();
        onClose(request.cancelId);
      }
    };
    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, [onClose, request.cancelId]);

  return (
    <div className="dialog-backdrop" role="presentation">
      <div
        ref={dialogRef}
        className="dialog"
        role="dialog"
        aria-modal="true"
        aria-label={request.title}
        tabIndex={-1}
      >
        <h2>{request.title}</h2>
        <p>{request.body}</p>
        <div className="dialog-actions">
          {request.actions.map((action) => (
            <button
              key={action.id}
              ref={action.primary ? primaryRef : undefined}
              type="button"
              className={action.primary ? "primary" : undefined}
              onClick={() => onClose(action.id)}
            >
              {action.label}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
