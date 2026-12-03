import { useEffect, useRef, useState, type ReactNode } from "react";
import type { CurrencyView, Trip } from "../domain/types";
import { C } from "./theme";

// The trip header, always at the top of the planner: which trip, when and
// with whom, the currency it shows amounts in, Share, and a ☰ menu for
// everything about the trip as a whole (new, import, settings, export, the
// tour, account). Planning itself happens in the tabs below it.

export interface MenuItem {
  label: string;
  onSelect: () => void;
  tone?: "danger";
  hint?: string; // a short second line
}

const CCY_VIEWS: CurrencyView[] = ["home", "local", "intl"];

export function TripHeader({
  trip,
  dateRange,
  switcher,
  ccyView,
  onCcyView,
  onShare,
  shareActive,
  menu,
  note,
}: {
  trip: Trip;
  dateRange: string;
  switcher?: ReactNode; // the trip picker, when there is more than one trip
  ccyView: CurrencyView;
  onCcyView: (v: CurrencyView) => void;
  onShare?: () => void;
  shareActive?: boolean;
  menu: (MenuItem | "divider")[];
  note?: ReactNode; // a quiet line under the title (e.g. "Sign in to sync")
}) {
  const [open, setOpen] = useState(false);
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

  const btn = { border: `1px solid ${C.border}`, background: C.card, color: C.line };
  return (
    <header className="mb-4">
      <div className="flex items-start gap-2">
        <div className="flex-1 min-w-0">
          {switcher ?? (
            <div className="text-xs font-bold tracking-widest uppercase" style={{ color: C.line }}>
              Wayfork
            </div>
          )}
          <h1 className="text-2xl font-bold tracking-tight leading-tight">{trip.name}</h1>
          <div className="text-sm" style={{ color: C.sub }}>
            {trip.participants.map((p) => p.name).join(" · ")} — {dateRange}
          </div>
          {note && (
            <div className="text-xs mt-0.5" style={{ color: C.sub }}>
              {note}
            </div>
          )}
        </div>
        {onShare && (
          <button
            onClick={onShare}
            title="Invite people to plan this trip with you"
            className="px-3 py-1.5 rounded-lg text-sm font-semibold shrink-0"
            style={{ ...btn, ...(shareActive ? { borderColor: C.line, background: C.lineSoft } : {}) }}
          >
            Share
          </button>
        )}
        <div className="relative shrink-0" ref={ref}>
          <button
            onClick={() => setOpen((o) => !o)}
            aria-haspopup="menu"
            aria-expanded={open}
            aria-label="Trip menu"
            className="px-3 py-1.5 rounded-lg text-sm font-semibold"
            style={{ ...btn, color: C.ink }}
          >
            ☰
          </button>
          {open && (
            <div
              role="menu"
              aria-label="Trip menu"
              className="absolute right-0 mt-1 w-64 rounded-xl py-1 shadow-2xl"
              style={{ background: C.card, border: `1px solid ${C.border}`, zIndex: 30 }}
            >
              {menu.map((item, i) =>
                item === "divider" ? (
                  <div key={`d${i}`} className="my-1" style={{ borderTop: `1px solid ${C.border}` }} />
                ) : (
                  <button
                    key={item.label}
                    role="menuitem"
                    onClick={() => {
                      setOpen(false);
                      item.onSelect();
                    }}
                    className="block w-full text-left px-3 py-2 text-sm"
                    style={{ color: item.tone === "danger" ? C.red : C.ink }}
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
      </div>
      <div className="mt-2 flex items-center gap-2 text-xs" style={{ color: C.sub }}>
        Amounts in
        <div className="flex rounded-lg overflow-hidden" style={{ border: `1px solid ${C.border}` }} role="group" aria-label="Currency">
          {CCY_VIEWS.map((k) => (
            <button
              key={k}
              onClick={() => onCcyView(k)}
              aria-pressed={ccyView === k}
              className="px-2.5 py-1 text-xs font-semibold"
              style={{ background: ccyView === k ? C.ink : C.card, color: ccyView === k ? C.card : C.sub }}
            >
              {trip.currencies[k]}
            </button>
          ))}
        </div>
      </div>
    </header>
  );
}

export type PlannerTab = "plan" | "explore" | "costs" | "go";
const TABS: { id: PlannerTab; label: string }[] = [
  { id: "plan", label: "Plan" },
  { id: "explore", label: "Explore" },
  { id: "costs", label: "Costs" },
  { id: "go", label: "Go" },
];

// The four planner sections. Plan: the days. Explore: finding places.
// Costs: what it costs and who owes whom. Go: the travel day.
export function PlannerTabs({ tab, onTab }: { tab: PlannerTab; onTab: (t: PlannerTab) => void }) {
  return (
    <div role="tablist" aria-label="Planner sections" data-tour="tabs" className="flex rounded-xl p-1 mb-4" style={{ background: C.chip }}>
      {TABS.map((t) => (
        <button
          key={t.id}
          role="tab"
          aria-selected={tab === t.id}
          onClick={() => onTab(t.id)}
          className="flex-1 px-2 py-1.5 rounded-lg text-sm font-semibold"
          style={{ background: tab === t.id ? C.card : "transparent", color: tab === t.id ? C.line : C.sub }}
        >
          {t.id === "go" ? "▶ Go" : t.label}
        </button>
      ))}
    </div>
  );
}
