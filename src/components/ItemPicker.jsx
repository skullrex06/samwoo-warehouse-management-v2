import { useEffect, useMemo, useRef, useState } from "react";
import { ChevronDown, Search } from "lucide-react";

// Searchable picker with keyboard navigation.
// options: [{ id, title, subtitle, meta, metaSub, tone, search }]
export default function ItemPicker({ options, value, onChange, invalid, placeholder = "Search…" }) {
  const selected = options.find((option) => option.id === value) ?? null;
  const [open, setOpen] = useState(!selected);
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const inputRef = useRef(null);

  // Close the list when a value is set from outside (e.g. by a label scan).
  const selectedId = selected?.id;
  useEffect(() => {
    if (selectedId != null) setOpen(false);
  }, [selectedId]);

  const results = useMemo(() => {
    const term = query.trim().toLowerCase();
    const list = term ? options.filter((option) => option.search.toLowerCase().includes(term)) : options;
    return list.slice(0, 60);
  }, [options, query]);

  function choose(option) {
    onChange(option.id);
    setOpen(false);
    setQuery("");
  }

  function onKeyDown(event) {
    if (event.key === "ArrowDown") {
      event.preventDefault();
      setActive((index) => Math.min(index + 1, results.length - 1));
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      setActive((index) => Math.max(index - 1, 0));
    } else if (event.key === "Enter") {
      event.preventDefault();
      if (results[active]) choose(results[active]);
    } else if (event.key === "Escape" && selected) {
      event.stopPropagation();
      setOpen(false);
    }
  }

  if (selected && !open) {
    return (
      <button
        type="button"
        className="picker-selected"
        data-autofocus
        onClick={() => {
          setOpen(true);
          setActive(0);
          setTimeout(() => inputRef.current?.focus(), 0);
        }}
      >
        <span className="picker-main">
          <strong>{selected.title}</strong>
          <span>{selected.subtitle}</span>
        </span>
        <span className="picker-change">
          Change <ChevronDown size={14} />
        </span>
      </button>
    );
  }

  return (
    <div className={`picker ${invalid ? "invalid" : ""}`}>
      <div className="picker-input">
        <Search size={16} />
        <input
          ref={inputRef}
          data-autofocus
          value={query}
          placeholder={placeholder}
          onChange={(event) => {
            setQuery(event.target.value);
            setActive(0);
          }}
          onKeyDown={onKeyDown}
          onBlur={() => selected && setTimeout(() => setOpen(false), 150)}
          role="combobox"
          aria-expanded="true"
          aria-controls="picker-list"
          aria-autocomplete="list"
        />
      </div>
      <ul className="picker-list" id="picker-list" role="listbox">
        {results.length === 0 && <li className="picker-empty">No matches</li>}
        {results.map((option, index) => (
          <li
            key={option.id}
            role="option"
            aria-selected={index === active}
            className={index === active ? "active" : ""}
            onMouseEnter={() => setActive(index)}
            onMouseDown={(event) => {
              event.preventDefault();
              choose(option);
            }}
          >
            <span className="picker-main">
              <strong>{option.title}</strong>
              <span>{option.subtitle}</span>
            </span>
            <span className="picker-meta">
              {option.meta}
              {option.metaSub && <small className={option.tone ? `text-${option.tone}` : ""}>{option.metaSub}</small>}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}
