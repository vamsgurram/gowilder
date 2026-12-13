import { useEffect, useRef, useState } from "react";

/** A dropdown that looks and behaves like the airport pickers (the native <select> pops up in odd places on phones). */
export function SortMenu<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: T;
  options: Array<{ value: T; label: string }>;
  onChange: (v: T) => void;
}) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const current = options.find((o) => o.value === value);

  useEffect(() => {
    const onDoc = (e: Event) => {
      if (!rootRef.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", onDoc);
    document.addEventListener("touchstart", onDoc);
    return () => {
      document.removeEventListener("mousedown", onDoc);
      document.removeEventListener("touchstart", onDoc);
    };
  }, []);

  return (
    <div ref={rootRef} className="relative flex items-center gap-2 text-sm text-slate-600">
      <span>{label}</span>
      <button
        type="button"
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
        onKeyDown={(e) => e.key === "Escape" && setOpen(false)}
        className="flex min-w-40 items-center justify-between gap-3 rounded-xl border border-slate-300 bg-slate-100 px-3 py-2 text-sm text-slate-900 focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-100"
      >
        {current?.label}
        <span className={`text-xs text-slate-500 transition ${open ? "rotate-180" : ""}`}>▾</span>
      </button>
      {open && (
        <ul
          role="listbox"
          className="absolute right-0 top-full z-20 mt-1 w-56 max-w-[80vw] overflow-auto rounded-xl border border-slate-200 bg-surface py-1 shadow-lg shadow-black/50"
        >
          {options.map((o) => (
            <li
              key={o.value}
              role="option"
              aria-selected={o.value === value}
              className={`flex cursor-pointer items-center justify-between px-3 py-2.5 text-sm hover:bg-brand-50 ${
                o.value === value ? "text-brand-700" : "text-slate-800"
              }`}
              onClick={() => {
                onChange(o.value);
                setOpen(false);
              }}
            >
              {o.label}
              {o.value === value && <span>✓</span>}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
