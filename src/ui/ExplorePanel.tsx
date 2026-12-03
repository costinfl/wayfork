import { useEffect, useState, type ReactNode } from "react";
import { searchPhoton, type PlaceHit } from "../domain/geocode";
import type { Place } from "../domain/types";
import { C } from "./theme";

// Explore: one place to find things to add to the day — Ideas (the city's
// guide), Nearby (by category, around a stop) and Search (any sight, street
// or town). Every result adds to the day shown in the day strip.

export type ExploreView = "ideas" | "nearby" | "search";
const VIEWS: { id: ExploreView; label: string }[] = [
  { id: "ideas", label: "💡 Ideas" },
  { id: "nearby", label: "🧭 Nearby" },
  { id: "search", label: "🔍 Search" },
];

export function ExplorePanel({ ideas, nearby, search }: { ideas: ReactNode; nearby: ReactNode; search: ReactNode }) {
  const [view, setView] = useState<ExploreView>("ideas");
  return (
    <div className="mb-6">
      <div role="tablist" aria-label="Explore views" className="flex gap-1.5 mb-1">
        {VIEWS.map((v) => (
          <button
            key={v.id}
            role="tab"
            aria-selected={view === v.id}
            onClick={() => setView(v.id)}
            className="px-3 py-1 rounded-full text-sm font-semibold"
            style={{
              border: `1px solid ${view === v.id ? C.line : C.border}`,
              background: view === v.id ? C.lineSoft : C.card,
              color: view === v.id ? C.line : C.sub,
            }}
          >
            {v.label}
          </button>
        ))}
      </div>
      {view === "ideas" && ideas}
      {view === "nearby" && nearby}
      {view === "search" && search}
    </div>
  );
}

// Search any sight, street or town near the day (Photon), and add it.
export function SearchView({
  near,
  canEdit,
  dayLabel,
  onAdd,
}: {
  near: Place | null;
  canEdit: boolean;
  dayLabel: string;
  onAdd: (p: { name: string; lat: number; lon: number; title: string }) => Promise<string[]>;
}) {
  const [q, setQ] = useState("");
  const [hits, setHits] = useState<PlaceHit[] | null>(null);
  const [added, setAdded] = useState<Record<string, string>>({});

  useEffect(() => {
    const query = q.trim();
    if (query.length < 3) {
      setHits(null);
      return;
    }
    const ctrl = new AbortController();
    const t = setTimeout(() => {
      void searchPhoton(query, near, fetch, ctrl.signal).then((r) => !ctrl.signal.aborted && setHits(r));
    }, 350);
    return () => {
      clearTimeout(t);
      ctrl.abort();
    };
  }, [q, near?.lat, near?.lon]); // eslint-disable-line react-hooks/exhaustive-deps

  const key = (h: PlaceHit) => `${h.title}@${h.place.lat},${h.place.lon}`;
  const add = async (h: PlaceHit) => {
    const errors = await onAdd({ ...h.place, title: h.title });
    setAdded((a) => ({ ...a, [key(h)]: errors.length ? errors.join("; ") : "ok" }));
  };

  return (
    <div className="rounded-xl mt-3 p-4 text-sm" style={{ background: C.card, border: `1px solid ${C.border}` }}>
      <input
        value={q}
        onChange={(e) => setQ(e.target.value)}
        aria-label="Search places"
        placeholder={`Search a sight, street or town${near ? ` near ${near.name.split(",")[0]}` : ""}`}
        className="w-full rounded-lg px-3 py-2 text-sm"
        style={{ border: `1px solid ${C.border}`, background: C.card, color: C.ink }}
      />
      {hits === null && (
        <p className="text-xs mt-2" style={{ color: C.sub }}>
          Type at least 3 letters. Results nearest the day's places come first.
        </p>
      )}
      {hits?.length === 0 && (
        <p className="text-xs mt-2" style={{ color: C.sub }}>
          Nothing found — try another spelling or a nearby town.
        </p>
      )}
      {hits && hits.length > 0 && (
        <ul className="mt-2 space-y-1.5" aria-label="Search results">
          {hits.map((h) => (
            <li key={key(h)} className="rounded-lg px-3 py-2 flex items-start gap-2" style={{ border: `1px solid ${C.border}` }}>
              <div className="flex-1 min-w-0">
                <div className="font-semibold" style={{ color: C.ink }}>
                  {h.title}
                </div>
                {h.detail && (
                  <div className="text-xs" style={{ color: C.sub }}>
                    {h.detail}
                  </div>
                )}
                {added[key(h)] && added[key(h)] !== "ok" && (
                  <div className="text-xs mt-0.5" style={{ color: C.amber }}>
                    {added[key(h)]}
                  </div>
                )}
              </div>
              {canEdit &&
                (added[key(h)] === "ok" ? (
                  <span className="text-xs font-semibold shrink-0" style={{ color: C.ok }}>
                    Added ✓
                  </span>
                ) : (
                  <button
                    onClick={() => void add(h)}
                    className="px-2 py-0.5 rounded-lg text-xs font-semibold shrink-0"
                    style={{ border: `1px solid ${C.line}`, background: C.lineSoft, color: C.line }}
                  >
                    + Add to {dayLabel}
                  </button>
                ))}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
