import { useEffect, useRef } from "react";
import { X } from "lucide-react";

// Slide-over panel from the right, used for forms and item details.
export default function Drawer({ title, subtitle, onClose, children, footer, width = 460 }) {
  const panelRef = useRef(null);

  useEffect(() => {
    const onKey = (event) => {
      if (event.key === "Escape" && !document.querySelector(".dialog")) onClose();
    };
    window.addEventListener("keydown", onKey);
    document.body.classList.add("no-scroll");
    const first = panelRef.current?.querySelector("[data-autofocus], input, select, textarea");
    first?.focus();
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.classList.remove("no-scroll");
    };
  }, [onClose]);

  return (
    <div className="overlay" onMouseDown={onClose}>
      <aside
        ref={panelRef}
        className="drawer"
        style={{ "--drawer-width": `${width}px` }}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        onMouseDown={(event) => event.stopPropagation()}
      >
        <header className="drawer-header">
          <div>
            <h2>{title}</h2>
            {subtitle && <p>{subtitle}</p>}
          </div>
          <button className="icon-btn" onClick={onClose} aria-label="Close">
            <X size={18} />
          </button>
        </header>
        <div className="drawer-body">{children}</div>
        {footer && <footer className="drawer-footer">{footer}</footer>}
      </aside>
    </div>
  );
}
