import type { ReactNode } from "react";
import { Menu, type MenuItem } from "./Menu";
import type { CurrencyView, Trip } from "../domain/types";
import { C } from "./theme";

// The trip header, always at the top of the planner: which trip, when and
// with whom, the currency it shows amounts in, Share, and a ☰ menu for
// everything about the trip as a whole (new, import, settings, export, the
// tour, account). Planning itself happens in the tabs below it.

export type { MenuItem } from "./Menu";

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
  readiness,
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
  // What's left before the trip (badge → checklist).
  readiness?: { open: number; onOpen: () => void; active: boolean };
}) {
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
        {readiness && (
          <button
            onClick={readiness.onOpen}
            aria-pressed={readiness.active}
            title="What's left before the trip"
            className="px-2.5 py-1.5 rounded-lg text-sm font-semibold shrink-0"
            style={
              readiness.open
                ? { border: `1px solid ${C.amber}`, backgroundColor: C.amberBg, color: C.amber }
                : { border: `1px solid ${C.ok}`, backgroundColor: C.okBg, color: C.ok }
            }
          >
            {readiness.open ? `${readiness.open} left` : "✓ Ready"}
          </button>
        )}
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
        <Menu label="Trip menu" trigger="☰" items={menu} />
      </div>
      <div className="mt-2 flex items-center gap-2 text-xs" style={{ color: C.sub }}>
        Amounts in
        <div className="flex rounded-lg overflow-hidden" style={{ border: `1px solid ${C.border}` }} role="group" aria-label="Currency">
          {/* One chip per currency (a trip's home and local can be the same). */}
          {CCY_VIEWS.filter((k, i) => CCY_VIEWS.findIndex((j) => trip.currencies[j] === trip.currencies[k]) === i).map((k) => (
            <button
              key={k}
              onClick={() => onCcyView(k)}
              aria-pressed={trip.currencies[ccyView] === trip.currencies[k]}
              className="px-2.5 py-1 text-xs font-semibold"
              style={
                trip.currencies[ccyView] === trip.currencies[k]
                  ? { background: C.ink, color: C.card }
                  : { background: C.card, color: C.sub }
              }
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
