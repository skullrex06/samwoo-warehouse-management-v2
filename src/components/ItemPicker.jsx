import { useMemo, useRef, useState } from "react";
import { ChevronDown, Search } from "lucide-react";
import { availableQuantity, formatNumber } from "../format.js";

// Searchable stock item picker with keyboard navigation.
export default function ItemPicker({ stock, value, onChange, invalid }) {
  const selected = stock.find((item) => item.id === value) ?? null;
  const [open, setOpen] = useState(!selected);
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const inputRef = useRef(null);

  const results = useMemo(() => {
    const term = query.trim().toLowerCase();
    const list = term
      ? stock.filter((item) =>
          [item.item_code, item.item_name, item.location, item.description].some(
            (field) => field && String(field).toLowerCase().includes(term)
          )
        )
      : stock;
    return list.slice(0, 50);
  }, [stock, query]);

  function choose(item) {
    onChange(item.id);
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
          <strong>{selected.item_code}</strong>
          <span>{selected.item_name}</span>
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
          placeholder="Search by code, name or location…"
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
        {results.length === 0 && <li className="picker-empty">No matching items</li>}
        {results.map((item, index) => (
          <li
            key={item.id}
            role="option"
            aria-selected={index === active}
            className={index === active ? "active" : ""}
            onMouseEnter={() => setActive(index)}
            onMouseDown={(event) => {
              event.preventDefault();
              choose(item);
            }}
          >
            <span className="picker-main">
              <strong>{item.item_code}</strong>
              <span>{item.item_name}</span>
            </span>
            <span className="picker-meta">
              {formatNumber(availableQuantity(item))} {item.unit}
              {item.location && <small>{item.location}</small>}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}
