import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { AlertTriangle, CheckCircle2, X, XCircle } from "lucide-react";

const FeedbackContext = createContext(null);

// Provides toast notifications and a promise-based confirm dialog.
export function FeedbackProvider({ children }) {
  const [toasts, setToasts] = useState([]);
  const [dialog, setDialog] = useState(null);
  const nextId = useRef(1);

  const dismiss = useCallback((id) => {
    setToasts((current) => current.filter((toast) => toast.id !== id));
  }, []);

  const notify = useCallback(
    (message, tone = "success") => {
      const id = nextId.current++;
      setToasts((current) => [...current.slice(-3), { id, message, tone }]);
      setTimeout(() => dismiss(id), tone === "error" ? 6000 : 4000);
    },
    [dismiss]
  );

  const confirm = useCallback(
    (options) =>
      new Promise((resolve) => {
        setDialog({ ...options, resolve });
      }),
    []
  );

  function closeDialog(result) {
    dialog?.resolve(result);
    setDialog(null);
  }

  return (
    <FeedbackContext.Provider value={{ notify, confirm }}>
      {children}

      <div className="toast-stack" role="status" aria-live="polite">
        {toasts.map((toast) => (
          <div key={toast.id} className={`toast toast-${toast.tone}`}>
            {toast.tone === "error" ? <XCircle size={18} /> : <CheckCircle2 size={18} />}
            <span>{toast.message}</span>
            <button aria-label="Dismiss" onClick={() => dismiss(toast.id)}>
              <X size={14} />
            </button>
          </div>
        ))}
      </div>

      {dialog && <ConfirmDialog {...dialog} onClose={closeDialog} />}
    </FeedbackContext.Provider>
  );
}

function ConfirmDialog({ title, message, confirmLabel = "Confirm", tone = "primary", requireText, onClose }) {
  const confirmRef = useRef(null);
  const inputRef = useRef(null);
  const [typed, setTyped] = useState("");
  const ready = !requireText || typed.trim().toUpperCase() === requireText.toUpperCase();

  useEffect(() => {
    (requireText ? inputRef : confirmRef).current?.focus();
    const onKey = (event) => event.key === "Escape" && onClose(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <div className="overlay overlay-center" onMouseDown={() => onClose(false)}>
      <div
        className="dialog"
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="dialog-title"
        onMouseDown={(event) => event.stopPropagation()}
      >
        <div className={`dialog-icon dialog-icon-${tone}`}>
          <AlertTriangle size={20} />
        </div>
        <h2 id="dialog-title">{title}</h2>
        {message && <p>{message}</p>}
        {requireText && (
          <label className="field dialog-confirm-field">
            <span className="field-label">
              Type <strong>{requireText}</strong> to confirm
            </span>
            <input
              ref={inputRef}
              value={typed}
              onChange={(e) => setTyped(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && ready && onClose(true)}
              autoCapitalize="characters"
              autoComplete="off"
              spellCheck="false"
            />
          </label>
        )}
        <div className="dialog-actions">
          <button className="btn btn-secondary" onClick={() => onClose(false)}>
            Back
          </button>
          <button
            ref={confirmRef}
            className={`btn ${tone === "danger" ? "btn-danger" : "btn-primary"}`}
            onClick={() => onClose(true)}
            disabled={!ready}
          >
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}

export function useFeedback() {
  return useContext(FeedbackContext);
}
