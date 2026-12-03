import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { C } from "./theme";

// A small popover menu: a trigger button and a list of actions. Closes on
// outside click, Escape, or after an action. Used for the trip menu (☰) and
// each stop's and day's actions (⋯).

export interface MenuItem {
  label: string;
  onSelect: () => void;
  tone?: "danger";
  hint?: string; // a short second line
  disabled?: boolean;
}

export function Menu({
  label,
  trigger,
  items,
  triggerStyle,
  triggerClass = "px-3 py-1.5 rounded-lg text-sm font-semibold",
  width = "w-64",
}: {
  label: string; // the accessible name of the trigger and the menu
  trigger: ReactNode;
  items: (MenuItem | "divider")[];
  triggerStyle?: CSSProperties;
  triggerClass?: string;
  width?: string;
}) {
  const [open, setOpen] = useState(false);
  const [up, setUp] = useState(false); // open upwards when there's no room below
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && setOpen(false);
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  return (
    <div className="relative shrink-0" ref={ref}>
      <button
        onClick={(e) => {
          e.stopPropagation();
          const r = ref.current?.getBoundingClientRect();
          setUp(!!r && r.bottom + 40 * (items.length + 1) > window.innerHeight && r.top > window.innerHeight / 2);
          setOpen((o) => !o);
        }}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={label}
        title={label}
        className={triggerClass}
        style={{ border: `1px solid ${C.border}`, background: C.card, color: C.ink, ...triggerStyle }}
      >
        {trigger}
      </button>
      {open && (
        <div
          role="menu"
          aria-label={label}
          className={`absolute right-0 ${up ? "bottom-full mb-1" : "mt-1"} ${width} rounded-xl py-1 shadow-2xl`}
          style={{ background: C.card, border: `1px solid ${C.border}`, zIndex: 30 }}
        >
          {items.map((item, i) =>
            item === "divider" ? (
              <div key={`d${i}`} className="my-1" style={{ borderTop: `1px solid ${C.border}` }} />
            ) : (
              <button
                key={`${item.label}-${i}`}
                role="menuitem"
                disabled={item.disabled}
                onClick={(e) => {
                  e.stopPropagation();
                  setOpen(false);
                  item.onSelect();
                }}
                className="block w-full text-left px-3 py-2 text-sm"
                style={{ color: item.tone === "danger" ? C.red : C.ink, opacity: item.disabled ? 0.5 : 1 }}
              >
                {item.label}
                {item.hint && (
                  <span className="block text-xs" style={{ color: C.sub }}>
                    {item.hint}
                  </span>
                )}
              </button>
            )
          )}
        </div>
      )}
    </div>
  );
}
