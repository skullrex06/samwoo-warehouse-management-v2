import { RefreshCw, Search } from "lucide-react";

// Shared layout for movement modules: heading, actions, search and content.
export default function ModulePanel({
  title,
  subtitle,
  actionLabel,
  onAction,
  onRefresh,
  loading,
  search,
  onSearch,
  filters,
  children,
}) {
  return (
    <article className="panel">
      <div className="stock-heading">
        <div>
          <h2>{title}</h2>
          {subtitle && <p className="empty-state">{subtitle}</p>}
        </div>
        <div className="stock-actions">
          {actionLabel && (
            <button className="refresh-button" onClick={onAction}>
              {actionLabel}
            </button>
          )}
          <button className="refresh-button" onClick={onRefresh} disabled={loading}>
            <RefreshCw size={16} />
            {loading ? "Loading…" : "Refresh"}
          </button>
        </div>
      </div>

      {onSearch && (
        <div className="toolbar">
          <label className="search-box">
            <Search size={16} />
            <input
              type="search"
              placeholder="Cari item, rujukan, pihak…"
              value={search}
              onChange={(event) => onSearch(event.target.value)}
            />
          </label>
          {filters}
        </div>
      )}

      {children}
    </article>
  );
}
