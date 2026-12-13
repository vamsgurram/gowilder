import { useEffect, useId, useMemo, useRef, useState } from "react";
import type { Airport } from "@gowilder/shared";
import { airportLabel, groupOf, rankAirports } from "../airports";

export const ANYWHERE = "*";

interface BaseProps {
  label: string;
  placeholder: string;
  options: Airport[];
  /** Optional right-hand hint per option, e.g. "from 2 of 3 origins". */
  hint?: (a: Airport) => string | undefined;
}

type Props =
  | (BaseProps & { multiple: true; value: string[]; onChange: (v: string[]) => void; allowAnywhere?: false; max?: number })
  | (BaseProps & { multiple?: false; value: string; onChange: (v: string) => void; allowAnywhere?: boolean });

/** Searchable airport dropdown. Multi-select shows chips; single-select can offer "Anywhere". */
export function AirportPicker(props: Props) {
  const { label, placeholder, options, hint } = props;
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const rootRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const listId = useId();

  const selected = props.multiple ? props.value : props.value ? [props.value] : [];
  const full = props.multiple && props.max !== undefined && props.value.length >= props.max;
  const byCode = useMemo(() => new Map(options.map((a) => [a.code, a])), [options]);

  const visible = useMemo(() => {
    const ranked = rankAirports(options, query);
    return props.multiple ? ranked.filter((a) => !selected.includes(a.code)) : ranked;
  }, [options, query, props.multiple, selected]);

  const showAnywhere = !props.multiple && props.allowAnywhere && !query;
  const rows: Array<{ kind: "anywhere" } | { kind: "airport"; a: Airport }> = [
    ...(showAnywhere ? [{ kind: "anywhere" as const }] : []),
    ...visible.map((a) => ({ kind: "airport" as const, a })),
  ];

  useEffect(() => setActive(0), [query, open]);

  useEffect(() => {
    const onDoc = (e: MouseEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", onDoc);
    return () => document.removeEventListener("mousedown", onDoc);
  }, []);

  function choose(code: string) {
    if (props.multiple) {
      if (full) return;
      props.onChange([...props.value, code]);
      setQuery("");
      inputRef.current?.focus();
    } else {
      props.onChange(code);
      setQuery("");
      setOpen(false);
    }
  }

  function remove(code: string) {
    if (props.multiple) props.onChange(props.value.filter((c) => c !== code));
  }

  function onKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setOpen(true);
      setActive((i) => Math.min(i + 1, rows.length - 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActive((i) => Math.max(i - 1, 0));
    } else if (e.key === "Enter") {
      e.preventDefault();
      const row = rows[active];
      if (row) choose(row.kind === "anywhere" ? ANYWHERE : row.a.code);
    } else if (e.key === "Escape") {
      setOpen(false);
    } else if (e.key === "Backspace" && !query && props.multiple && props.value.length) {
      remove(props.value[props.value.length - 1]);
    }
  }

  const singleDisplay =
    !props.multiple && props.value
      ? props.value === ANYWHERE
        ? "Anywhere"
        : byCode.get(props.value)
          ? `${airportLabel(byCode.get(props.value)!)} (${props.value})`
          : props.value
      : "";

  let lastGroup = "";

  return (
    <div ref={rootRef} className="relative">
      <label className="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-500">{label}</label>
      <div
        className="flex min-h-12 flex-wrap items-center gap-1.5 rounded-xl border border-slate-300 bg-surface px-2 py-1.5 shadow-sm focus-within:border-brand-500 focus-within:ring-2 focus-within:ring-brand-100"
        onClick={() => {
          setOpen(true);
          inputRef.current?.focus();
        }}
      >
        {props.multiple &&
          props.value.map((code) => (
            <span
              key={code}
              className="inline-flex items-center gap-1 rounded-lg bg-brand-50 px-2 py-1 text-sm font-medium text-brand-700"
            >
              <span className="font-mono font-bold">{code}</span>
              <span className="hidden text-brand-600 sm:inline">{byCode.get(code)?.city}</span>
              <button
                type="button"
                aria-label={`Remove ${code}`}
                className="ml-0.5 rounded px-1 text-brand-600 hover:bg-brand-100"
                onClick={(e) => {
                  e.stopPropagation();
                  remove(code);
                }}
              >
                ×
              </button>
            </span>
          ))}
        {full && props.multiple && (
          <span className="px-1 text-xs text-slate-400">Max {props.max} origins</span>
        )}
        <input
          hidden={full}
          ref={inputRef}
          role="combobox"
          aria-expanded={open}
          aria-controls={listId}
          className={`min-w-24 flex-1 bg-transparent px-1 py-1 text-sm outline-none ${singleDisplay ? "placeholder:text-slate-900" : "placeholder:text-slate-400"}`}
          placeholder={selected.length && props.multiple ? "Add another…" : singleDisplay || placeholder}
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setOpen(true);
          }}
          onFocus={() => setOpen(true)}
          onKeyDown={onKeyDown}
        />
      </div>

      {open && !full && (
        <ul
          id={listId}
          role="listbox"
          className="absolute z-20 mt-1 max-h-80 w-full overflow-auto rounded-xl border border-slate-200 bg-surface py-1 shadow-lg"
        >
          {rows.length === 0 && <li className="px-3 py-2 text-sm text-slate-500">No matching airports</li>}
          {rows.map((row, i) => {
            if (row.kind === "anywhere") {
              return (
                <li
                  key="anywhere"
                  role="option"
                  aria-selected={i === active}
                  className={`cursor-pointer px-3 py-2 text-sm font-semibold ${i === active ? "bg-brand-50" : ""}`}
                  onMouseEnter={() => setActive(i)}
                  onMouseDown={(e) => {
                    e.preventDefault();
                    choose(ANYWHERE);
                  }}
                >
                  🌎 Anywhere Frontier flies
                </li>
              );
            }
            const a = row.a;
            const group = groupOf(a);
            const header = group !== lastGroup && !query;
            lastGroup = group;
            const h = hint?.(a);
            return (
              <li key={a.code} role="presentation">
                {header && (
                  <div className="sticky top-0 bg-slate-50 px-3 py-1 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                    {group}
                  </div>
                )}
                <div
                  role="option"
                  aria-selected={i === active}
                  className={`flex cursor-pointer items-center gap-3 px-3 py-2 text-sm ${i === active ? "bg-brand-50" : ""}`}
                  onMouseEnter={() => setActive(i)}
                  onMouseDown={(e) => {
                    e.preventDefault();
                    choose(a.code);
                  }}
                >
                  <span className="w-10 font-mono font-bold text-slate-700">{a.code}</span>
                  <span className="flex-1 truncate">{airportLabel(a)}</span>
                  {h && <span className="text-xs text-slate-400">{h}</span>}
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
