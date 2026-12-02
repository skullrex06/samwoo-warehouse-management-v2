import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { MoreHorizontal, Search } from "lucide-react";

export function Card({ title, subtitle, actions, children, className = "", padded = true }) {
  return (
    <section className={`card ${className}`}>
      {(title || actions) && (
        <header className="card-header">
          <div>
            {title && <h3>{title}</h3>}
            {subtitle && <p>{subtitle}</p>}
          </div>
          {actions && <div className="card-actions">{actions}</div>}
        </header>
      )}
      <div className={padded ? "card-body" : ""}>{children}</div>
    </section>
  );
}

export function StatCard({ icon: Icon, label, value, hint, tone = "blue", onClick }) {
  const Tag = onClick ? "button" : "div";
  return (
    <Tag className={`stat ${onClick ? "stat-link" : ""}`} onClick={onClick}>
      <span className={`stat-icon tone-${tone}`}>
        <Icon size={20} />
      </span>
      <span className="stat-text">
        <span className="stat-label">{label}</span>
        <strong className="stat-value">{value}</strong>
        {hint && <span className="stat-hint">{hint}</span>}
      </span>
    </Tag>
  );
}

export function EmptyState({ icon: Icon, title, message, action }) {
  return (
    <div className="empty">
      {Icon && (
        <span className="empty-icon">
          <Icon size={22} />
        </span>
      )}
      <strong>{title}</strong>
      {message && <p>{message}</p>}
      {action}
    </div>
  );
}

export function SearchInput({ value, onChange, placeholder = "Search…" }) {
  return (
    <label className="search">
      <Search size={16} />
      <input
        type="search"
        value={value}
        placeholder={placeholder}
        onChange={(event) => onChange(event.target.value)}
      />
    </label>
  );
}

export function Segmented({ options, value, onChange }) {
  return (
    <div className="segmented" role="tablist">
      {options.map((option) => (
        <button
          key={option.value}
          role="tab"
          aria-selected={value === option.value}
          className={value === option.value ? "active" : ""}
          onClick={() => onChange(option.value)}
        >
          {option.label}
          {option.count != null && <span className="count">{option.count}</span>}
        </button>
      ))}
    </div>
  );
}

export function Toolbar({ children }) {
  return <div className="toolbar">{children}</div>;
}

export function Spinner() {
  return <span className="spinner" aria-hidden="true" />;
}

// Overflow menu rendered in a portal so table scrolling doesn't clip it.
export function RowMenu({ items, label = "More actions" }) {
  const [position, setPosition] = useState(null);
  const buttonRef = useRef(null);
  const empty = !items.length;

  useEffect(() => {
    if (!position) return;
    const close = () => setPosition(null);
    window.addEventListener("mousedown", close);
    window.addEventListener("scroll", close, true);
    window.addEventListener("resize", close);
    return () => {
      window.removeEventListener("mousedown", close);
      window.removeEventListener("scroll", close, true);
      window.removeEventListener("resize", close);
    };
  }, [position]);

  function toggle(event) {
    event.stopPropagation();
    if (position) return setPosition(null);
    const rect = buttonRef.current.getBoundingClientRect();
    const menuHeight = items.length * 38 + 12;
    const below = rect.bottom + menuHeight < window.innerHeight;
    setPosition({
      top: below ? rect.bottom + 4 : rect.top - menuHeight - 4,
      right: Math.max(window.innerWidth - rect.right, 8),
    });
  }

  if (empty) return null;

  return (
    <>
      <button
        ref={buttonRef}
        className="icon-btn"
        aria-label={label}
        aria-haspopup="menu"
        aria-expanded={Boolean(position)}
        onClick={toggle}
      >
        <MoreHorizontal size={16} />
      </button>
      {position &&
        createPortal(
          <div
            className="menu"
            role="menu"
            style={{ top: position.top, right: position.right }}
            onMouseDown={(event) => event.stopPropagation()}
          >
            {items.map(({ label: itemLabel, icon: Icon, onSelect, danger }) => (
              <button
                key={itemLabel}
                role="menuitem"
                className={danger ? "danger" : ""}
                onClick={(event) => {
                  event.stopPropagation();
                  setPosition(null);
                  onSelect();
                }}
              >
                {Icon && <Icon size={15} />}
                {itemLabel}
              </button>
            ))}
          </div>,
          document.body
        )}
    </>
  );
}
