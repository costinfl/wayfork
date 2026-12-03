import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { C } from "./theme";

// The map-first canvas: the trip map fills the viewport (TripMap renders into
// a body-level layer) and the planning UI — timeline, options, costs, forms —
// lives in this sheet over it. Desktop: a panel docked right that collapses
// to a tab. Phones: the planner fills the screen and the map is a full-screen
// toggle ("Map" / "Plan"), so panning the map never fights scrolling the page.
//
// The sheet publishes how much of the viewport it covers so the map can keep
// fitted content out from under it (camera padding), and lets the planner
// bring the map forward on phones (e.g. "show on map").

export interface SheetInset {
  right: number; // px covered on the right (desktop panel)
  bottom: number; // px covered at the bottom (0: on phones the map is all or nothing)
}

interface SheetApi {
  inset: SheetInset;
  phone: boolean;
  showMap: () => void; // phones: bring the map forward (desktop: no-op)
}

const SheetContext = createContext<SheetApi>({ inset: { right: 0, bottom: 0 }, phone: false, showMap: () => {} });
export const useSheetInset = () => useContext(SheetContext).inset;
export const useSheet = () => useContext(SheetContext);

const DESKTOP_WIDTH = 460;
const GUTTER = 12;

function useIsDesktop(): boolean {
  const query = "(min-width: 1024px)";
  const [matches, setMatches] = useState(() =>
    typeof window !== "undefined" && typeof window.matchMedia === "function"
      ? window.matchMedia(query).matches
      : true
  );
  useEffect(() => {
    if (typeof window.matchMedia !== "function") return;
    const mql = window.matchMedia(query);
    const onChange = () => setMatches(mql.matches);
    mql.addEventListener("change", onChange);
    return () => mql.removeEventListener("change", onChange);
  }, []);
  return matches;
}

export function SideSheet({ children }: { children: ReactNode }) {
  const desktop = useIsDesktop();
  const [open, setOpen] = useState(true); // desktop: panel shown
  const [mapView, setMapView] = useState(false); // phones: the map is in front

  const inset: SheetInset = desktop
    ? { right: open ? DESKTOP_WIDTH + GUTTER * 2 : 0, bottom: 0 }
    : { right: 0, bottom: 0 }; // phones: the map is either hidden or the whole screen
  const api: SheetApi = { inset, phone: !desktop, showMap: () => !desktop && setMapView(true) };

  const surface = {
    background: C.sheet,
    color: C.ink,
    boxShadow: "0 12px 40px rgba(0,0,0,0.35)",
    backdropFilter: "blur(8px)",
  };
  const toggleStyle = {
    zIndex: 20,
    background: C.line,
    color: C.onLine,
    boxShadow: "0 6px 20px rgba(0,0,0,0.35)",
  };

  return (
    <SheetContext.Provider value={api}>
      {desktop ? (
        <>
          <aside
            aria-label="Trip planner"
            className="fixed rounded-2xl overflow-y-auto"
            style={{
              ...surface,
              zIndex: 10,
              top: GUTTER,
              bottom: GUTTER,
              right: GUTTER,
              width: DESKTOP_WIDTH,
              maxWidth: `calc(100vw - ${GUTTER * 2}px)`,
              transform: open ? "none" : `translateX(calc(100% + ${GUTTER * 2}px))`,
              transition: "transform 200ms ease",
            }}
          >
            <div className="px-4 pt-4 pb-6">{children}</div>
          </aside>
          {open && (
            // On the panel's outer edge, so it never covers the header's own buttons.
            <button
              onClick={() => setOpen(false)}
              title="Hide the planner — show the whole map"
              aria-label="Hide planner"
              className="fixed w-7 h-10 rounded-l-lg text-sm font-bold"
              style={{
                zIndex: 10,
                top: GUTTER + 16,
                right: GUTTER + Math.min(DESKTOP_WIDTH, window.innerWidth - GUTTER * 2),
                border: `1px solid ${C.border}`,
                borderRight: "none",
                background: C.card,
                color: C.sub,
              }}
            >
              ⟩
            </button>
          )}
          {!open && (
            <button
              onClick={() => setOpen(true)}
              className="fixed px-3 py-2 rounded-xl text-sm font-semibold"
              style={{ zIndex: 10, top: GUTTER, right: GUTTER, background: C.card, color: C.line, boxShadow: surface.boxShadow }}
            >
              ⟨ Planner
            </button>
          )}
        </>
      ) : (
        <>
          {/* Kept mounted while the map is in front, so the planner keeps its state. */}
          <aside
            aria-label="Trip planner"
            aria-hidden={mapView}
            className="fixed inset-0 overflow-y-auto"
            style={{ ...surface, zIndex: 10, visibility: mapView ? "hidden" : "visible" }}
          >
            <div className="px-4 pt-3 pb-24">{children}</div>
          </aside>
          <button
            onClick={() => setMapView((m) => !m)}
            className="fixed bottom-14 left-1/2 -translate-x-1/2 px-5 py-2.5 rounded-full text-sm font-bold"
            style={toggleStyle}
          >
            {mapView ? "☰ Plan" : "🗺 Map"}
          </button>
        </>
      )}
    </SheetContext.Provider>
  );
}
