/**
 * @vitest-environment jsdom
 */
import { TEST_PLACE } from "../test/places";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import "../test/setup-dom";

// Stub the Transitous adapter — network/parsing is exercised in transit.test.ts.
const { fetchTransitPlanMock } = vi.hoisted(() => ({ fetchTransitPlanMock: vi.fn() }));
vi.mock("../domain/transit", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../domain/transit")>()),
  fetchTransitPlans: fetchTransitPlanMock,
}));

// Time zones and reachable stops come from the network — stubbed here
// (departure.test.ts / reach.test.ts cover them).
const { fetchTimeZoneMock, fetchReachableStopsMock } = vi.hoisted(() => ({
  fetchTimeZoneMock: vi.fn(async (_p: unknown): Promise<string | null> => "Europe/Rome"),
  fetchReachableStopsMock: vi.fn(async (..._a: unknown[]): Promise<unknown[] | null> => []),
}));
vi.mock("../domain/departure", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../domain/departure")>()),
  fetchTimeZone: fetchTimeZoneMock,
}));
vi.mock("../domain/reach", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../domain/reach")>()),
  fetchReachableStops: fetchReachableStopsMock,
}));

vi.mock("./map/snapshot", () => ({ snapshotMap: vi.fn(async () => "data:image/jpeg;base64,AAAA"), setSnapshotter: vi.fn() }));

// Explore opens on Ideas, which reads Wikivoyage — stubbed (wikivoyage.test.ts covers it).
vi.mock("../domain/wikivoyage", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../domain/wikivoyage")>()),
  fetchIdeas: vi.fn(async () => null),
}));

// Walk-or-drive estimates go to OSRM — stubbed with a fixed 5-minute drive.
vi.mock("../domain/route", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../domain/route")>()),
  estimateLeg: vi.fn(async () => ({ type: "car", durationMin: 5, distanceKm: 3.4 })),
}));

// The map is WebGL-bound (its own wiring is covered in map/TripMap.test.tsx);
// here a stub records the props TripView hands it.
const { mapProps } = vi.hoisted(() => ({ mapProps: { current: null as any } }));
vi.mock("./map/TripMap", () => ({
  default: (props: unknown) => {
    mapProps.current = props;
    return null;
  },
}));

import { TripView } from "./WayforkApp";
import { RATES_EUR } from "../domain/currency";
import { parseTripDetails } from "../domain/liveTransit";
import nycTrip from "../domain/__fixtures__/motis-trip-nyc-qm32.json";
import { newTrip } from "../domain/mutate";
import type { TransitItinerary } from "../domain/transit";
import type { Checkpoint, Trip, VariantNode } from "../domain/types";

// Wiring-level fixtures: schedule math itself is covered in domain tests —
// here we assert the RENDERED ripple, banner states, and role gating.

const variant = (id: string, name: string, durationMin: number): VariantNode => ({
  id,
  name,
  cost: { amount: 0, currency: "EUR" },
  microSteps: [{ id: `ms-${id}`, type: "walk", label: `${name} leg`, durationMin, distanceKm: null }],
});

// Day 1 (09:00): Transfer (Fast 30m ACTIVE / Slow 60m) → Museum (15m, optional
// checkpoint); Day 2 exists only for the tab test.
const fixture = (checkpoint: Checkpoint | null = null): Trip => {
  const t = newTrip("Fixture", "2026-08-01", [{ id: "p1", name: "Ana" }], {
    home: "RON",
    local: "EUR",
    intl: "USD",
  }, TEST_PLACE);
  t.days[0].startTimeMin = 540;
  t.days[0].slots = [
    {
      id: "s1",
      title: "Transfer",
      defaultVariantId: "fast",
      checkpoint: null,
      place: TEST_PLACE,
      variants: [variant("fast", "Fast", 30), variant("slow", "Slow", 60)],
    },
    {
      id: "s2",
      title: "Museum",
      defaultVariantId: "walk2",
      checkpoint,
      place: TEST_PLACE,
      variants: [variant("walk2", "Walk", 15)],
    },
  ];
  t.days.push({
    id: "d2",
    date: "2026-08-02",
    startTimeMin: 600,
    slots: [
      {
        id: "s3",
        title: "Beach day",
        defaultVariantId: "w3",
        checkpoint: null,
        place: TEST_PLACE,
        variants: [variant("w3", "Stroll", 10)],
      },
    ],
  });
  t.expenses = [
    {
      id: "e1",
      phase: "mid-trip",
      label: "Coffee",
      payerId: "p1",
      amount: 4,
      currency: "EUR",
      split: { type: "equal" },
    },
  ];
  return t;
};

const renderView = (trip: Trip, canEdit = true) =>
  render(
    <TripView
      trip={trip}
      rates={RATES_EUR}
      ratesLabel="built-in snapshot"
      storeLabel="local browser"
      canEdit={canEdit}
      onTripChange={vi.fn()}
    />
  );

describe("TripView", () => {
  it("ripples a variant switch into the downstream slot's rendered times", () => {
    renderView(fixture());
    // Fast (30m) active: Museum runs 09:30–09:45.
    expect(screen.getByText("09:30–09:45")).toBeInTheDocument();

    fireEvent.click(screen.getByText("Slow")); // activate the 60m alternative
    expect(screen.getByText("10:00–10:15")).toBeInTheDocument();
    expect(screen.queryByText("09:30–09:45")).toBeNull();
  });

  it.each([
    [700, 15, /on track/],
    [590, 60, /below 1h safety buffer/],
    [550, 15, /LATE — checkpoint breached/],
  ])("renders the checkpoint banner for timeMin=%i buffer=%i", (timeMin, bufferMin, expected) => {
    renderView(fixture({ label: "Timed entry", timeMin, bufferMin, opensMin: null }));
    expect(screen.getByText(expected)).toBeInTheDocument();
  });

  it("switches days via the tabs", () => {
    renderView(fixture());
    expect(screen.getByText("Museum")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /^Day 2/ }));
    expect(screen.getByText("Beach day")).toBeInTheDocument();
    expect(screen.queryByText("Museum")).toBeNull();
  });

  it("hides every edit affordance for viewers and shows them for editors", () => {
    const { unmount } = renderView(fixture(), false);
    // No Edit mode any more: editors see the tools in place, viewers never do.
    expect(screen.queryByRole("button", { name: /^\+ Add stop/ })).toBeNull();
    expect(screen.queryByRole("button", { name: /^\+ Day/ })).toBeNull();
    expect(screen.queryByRole("button", { name: "Day 1 actions" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Museum actions" }));
    expect(screen.getAllByRole("menuitem").map((m) => m.firstChild?.textContent)).toEqual(["Show what's reachable", "Directions in Maps"]);
    fireEvent.click(screen.getByRole("tab", { name: "Costs" }));
    expect(screen.queryByText("+ Add expense")).toBeNull();
    expect(screen.queryByTitle("Edit expense")).toBeNull();
    expect(screen.queryByTitle("Delete expense")).toBeNull();
    unmount();

    renderView(fixture(), true);
    expect(screen.getAllByRole("button", { name: /^\+ Add stop/ }).length).toBeGreaterThan(0);
    expect(screen.getByRole("button", { name: "+ Day" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Museum actions" }));
    expect(screen.getByRole("menuitem", { name: /^Edit stop/ })).toBeInTheDocument();
    expect(screen.getByRole("menuitem", { name: "Delete stop" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("tab", { name: "Costs" })); // the ledger lives on Costs
    expect(screen.getByText("+ Add expense")).toBeInTheDocument();
    expect(screen.getByTitle("Edit expense")).toBeInTheDocument();
    expect(screen.getByTitle("Delete expense")).toBeInTheDocument();
  });
});

describe("TripView — 🚆 Transit option", () => {
  const placedSlot = (id: string, title: string, place: { name: string; lat: number; lon: number }) => ({
    id,
    title,
    defaultVariantId: `${id}v`,
    checkpoint: null,
    place,
    variants: [variant(`${id}v`, "Option A", 10)],
  });

  const placedTrip = (): Trip => {
    const t = newTrip("Fixture", "2026-08-01", [{ id: "p1", name: "Ana" }], {
      home: "RON",
      local: "EUR",
      intl: "USD",
    }, TEST_PLACE);
    t.days[0].slots = [
      // First slot: no earlier slot -> button absent.
      placedSlot("s1", "Start", { name: "A", lat: 1, lon: 1 }),
      // Has an earlier slot (s1) -> shown, from s1's place to this one.
      placedSlot("s3", "Destination", { name: "B", lat: 2, lon: 2 }),
    ];
    return t;
  };

  // "Find transit routes" lives in the destination stop's ⋯ menu.
  const findTransit = () => {
    fireEvent.click(screen.getByRole("button", { name: "Destination actions" }));
    fireEvent.click(screen.getByRole("menuitem", { name: /^Find transit routes/ }));
  };

  beforeEach(() => {
    fetchTransitPlanMock.mockReset();
  });

  it("only offers the button on a slot that has an earlier slot", () => {
    renderView(placedTrip());
    fireEvent.click(screen.getByRole("button", { name: "Start actions" }));
    expect(screen.queryByRole("menuitem", { name: /^Find transit routes/ })).toBeNull(); // s1: nothing before it
    fireEvent.click(screen.getByRole("button", { name: "Destination actions" }));
    expect(screen.getByRole("menuitem", { name: /^Find transit routes/ })).toBeInTheDocument();
  });

  it("fetches from the nearest earlier place to this slot's place, then saves the itinerary as a variant", async () => {
    const itinerary: TransitItinerary = {
      durationMin: 20,
      legs: [{ type: "metro", label: "M2 → B", durationMin: 20, distanceKm: 5, line: null, from: null, to: null }],
    };
    fetchTransitPlanMock.mockResolvedValue([itinerary]);
    // A week before the trip, so its own date's timetable is used.
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-07-25T08:00:00Z"));
    const onTripChange = vi.fn();
    render(
      <TripView
        trip={placedTrip()}
        rates={RATES_EUR}
        ratesLabel="built-in snapshot"
        storeLabel="local browser"
        canEdit={true}
        onTripChange={onTripChange}
      />
    );
    findTransit();

    // Departs when the plan starts s3 — 09:10 Rome time (s1 takes 10 min).
    await waitFor(() =>
      expect(fetchTransitPlanMock).toHaveBeenCalledWith(
        { name: "A", lat: 1, lon: 1 },
        { name: "B", lat: 2, lon: 2 },
        expect.any(Function),
        { time: new Date("2026-08-01T07:10:00Z") }
      )
    );
    expect(fetchTimeZoneMock).toHaveBeenCalledWith({ name: "A", lat: 1, lon: 1 });
    vi.useRealTimers();
    await waitFor(() => expect(onTripChange).toHaveBeenCalled());
    const saved: Trip = onTripChange.mock.calls[0][0];
    const destination = saved.days[0].slots.find((s) => s.id === "s3")!;
    const added = destination.variants.find((v: VariantNode) => v.name === "Public transit");
    expect(added).toMatchObject({ estimated: true });
    expect(added!.microSteps[0]).toMatchObject({ type: "metro", label: "M2 → B", durationMin: 20 });
  });

  it("offers a choice when there are several itineraries, each addable as an option", async () => {
    const leg = (label: string, line: string) => ({
      type: "metro" as const, label, durationMin: 20, distanceKm: 5, line: null, from: null, to: null, ride: { line },
    });
    fetchTransitPlanMock.mockResolvedValue([
      { durationMin: 20, legs: [leg("M2 → B", "M2")] },
      { durationMin: 28, legs: [leg("Bus 100", "100")] },
    ]);
    const onTripChange = vi.fn();
    render(<TripView trip={placedTrip()} rates={RATES_EUR} ratesLabel="x" storeLabel="local browser" canEdit={true} onTripChange={onTripChange} />);
    findTransit();
    const group = await screen.findByRole("group", { name: "Transit itineraries" });
    expect(group).toHaveTextContent("2 ways to get here");
    expect(group).toHaveTextContent("🚇 M2");
    expect(group).toHaveTextContent("🚇 100");
    expect(onTripChange).not.toHaveBeenCalled();
    fireEvent.click(screen.getAllByRole("button", { name: "+ Add" })[1]);
    const saved: Trip = onTripChange.mock.calls[0][0];
    const added = saved.days[0].slots.find((s) => s.id === "s3")!.variants.find((v) => v.name === "Transit: 🚇 100");
    expect(added?.microSteps[0].ride).toEqual({ line: "100" });
    expect(screen.getByText("Added ✓")).toBeInTheDocument();
  });

  it("shows an inline message on the destination slot when no itinerary is found", async () => {
    fetchTransitPlanMock.mockResolvedValue([]);
    renderView(placedTrip());
    findTransit();
    expect(await screen.findByText(/No transit options found/)).toBeInTheDocument();
  });
});

describe("TripView — trip map wiring", () => {
  it("hands the map the trip, selected day and active variants", async () => {
    renderView(fixture());
    await waitFor(() => expect(mapProps.current).not.toBeNull());
    expect(mapProps.current).toMatchObject({ dayIdx: 0, ccy: "EUR", activeVariants: { s1: "fast", s2: "walk2" } });
  });

  it("a stop clicked on the map selects its day", async () => {
    renderView(fixture());
    await waitFor(() => expect(mapProps.current).not.toBeNull());
    expect(screen.queryByText("Beach day")).toBeNull();
    act(() => mapProps.current.onSelectSlot("s3", 1));
    expect(await screen.findByText("Beach day")).toBeInTheDocument();
    expect(mapProps.current.dayIdx).toBe(1);
    expect(mapProps.current.focus).toMatchObject({ slotId: "s3" });
  });

  it("◎ reach shows walking rings from the slot, switchable and closable", async () => {
    renderView(fixture());
    fireEvent.click(screen.getByRole("button", { name: "Museum actions" }));
    fireEvent.click(screen.getByRole("menuitem", { name: /^Show what's reachable/ }));
    await waitFor(() => expect(mapProps.current.reach?.bands).toBeTruthy());
    expect(mapProps.current.reach).toMatchObject({ originName: TEST_PLACE.name, mode: "walk" });
    // The row shows the rings are on, and turns them off.
    fireEvent.click(screen.getByRole("button", { name: /◎ on map/ }));
    expect(mapProps.current.reach).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Museum actions" }));
    fireEvent.click(screen.getByRole("menuitem", { name: /^Show what's reachable/ }));
    await waitFor(() => expect(mapProps.current.reach?.bands).toBeTruthy());
    expect(mapProps.current.reach.bands.map((b: { maxMin: number }) => b.maxMin)).toEqual([15, 30, 45]);
    act(() => mapProps.current.reach.onClose());
    expect(mapProps.current.reach).toBeNull();
  });

  it("a pin dragged on the map moves the slot's place, undoably; viewers get no handler", async () => {
    const onTripChange = vi.fn();
    const { unmount } = render(
      <TripView trip={fixture()} rates={RATES_EUR} ratesLabel="x" storeLabel="local browser" canEdit={true} onTripChange={onTripChange} />
    );
    act(() => mapProps.current.onMoveStop("s2", { lat: 45.5, lon: 25.5 }));
    const saved: Trip = onTripChange.mock.calls[0][0];
    expect(saved.days[0].slots[1].place).toEqual({ name: TEST_PLACE.name, lat: 45.5, lon: 25.5 });
    expect(screen.getByRole("status")).toHaveTextContent("Moved “Museum”");
    fireEvent.click(screen.getByRole("button", { name: "Undo" }));
    expect(onTripChange.mock.calls[1][0].days[0].slots[1].place).toEqual(TEST_PLACE);
    expect(screen.queryByRole("status")).toBeNull();
    unmount();
    render(<TripView trip={fixture()} rates={RATES_EUR} ratesLabel="x" storeLabel="local browser" canEdit={false} onTripChange={vi.fn()} />);
    expect(mapProps.current.onMoveStop).toBeUndefined();
  });

  it("an estimated place can be confirmed where it is", () => {
    const t = fixture();
    t.days[0].slots[1].place = { ...TEST_PLACE, estimated: true };
    const onTripChange = vi.fn();
    render(<TripView trip={t} rates={RATES_EUR} ratesLabel="x" storeLabel="local browser" canEdit={true} onTripChange={onTripChange} />);
    fireEvent.click(screen.getByRole("button", { name: "Confirm the location of Museum" }));
    expect(onTripChange.mock.calls[0][0].days[0].slots[1].place).toEqual(TEST_PLACE);
    expect(screen.queryByRole("status")).toBeNull(); // nothing moved
  });

  it("◎ transit rings depart at the slot's scheduled end, not now", async () => {
    fetchReachableStopsMock.mockClear();
    // The trip (Sat 1 Aug) is past: the next Saturday's timetable stands in.
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-10-21T08:00:00Z"));
    renderView(fixture());
    fireEvent.click(screen.getByRole("button", { name: "Museum actions" }));
    fireEvent.click(screen.getByRole("menuitem", { name: /^Show what's reachable/ }));
    await waitFor(() => expect(mapProps.current.reach?.bands).toBeTruthy());
    act(() => mapProps.current.reach.onMode("transit"));
    // Museum ends at 09:45 (9:00 + 30 + 15), Rome time.
    await waitFor(() =>
      expect(mapProps.current.reach?.note).toBe("departing Sat 09:45 (timetable of 24 Oct) · Transitous")
    );
    expect(fetchReachableStopsMock).toHaveBeenCalledWith(TEST_PLACE, 45, new Date("2026-10-24T07:45:00Z"));
    vi.useRealTimers();
  });
});

describe("TripView — use a live trip in the plan", () => {
  const nyc = () => parseTripDetails("qm32", nycTrip)!;
  const renderWithSpy = (canEdit = true) => {
    const onTripChange = vi.fn();
    render(
      <TripView
        trip={fixture()}
        rates={RATES_EUR}
        ratesLabel="built-in snapshot"
        storeLabel="local browser"
        canEdit={canEdit}
        onTripChange={onTripChange}
      />
    );
    return onTripChange;
  };

  it("adds the ride as a new slot right after the chosen one", async () => {
    const onTripChange = renderWithSpy();
    await waitFor(() => expect(mapProps.current?.onUseTrip).toBeTypeOf("function"));
    let errors: string[] = [];
    act(() => {
      errors = mapProps.current.onUseTrip({ details: nyc(), fromIdx: 1, toIdx: 3, target: { kind: "slot", afterSlotId: "s1" } });
    });
    expect(errors).toEqual([]);
    const saved: Trip = onTripChange.mock.calls[0][0];
    const slots = saved.days[0].slots;
    expect(slots.map((s) => s.title)).toEqual(["Transfer", "Bus QM32: 3 AV/E 43 ST → 3 AV/E 55 ST", "Museum"]);
    const added = slots[1];
    expect(added.place).toMatchObject({ name: "3 AV/E 55 ST" });
    expect(added.variants[0]).toMatchObject({ estimated: true, name: "Bus QM32 3 AV/E 43 ST → 3 AV/E 55 ST" });
    // The previous slot's place (Testville) is far from New York: no walk is
    // invented for that gap, just the ride.
    expect(added.variants[0].microSteps.map((m) => m.type)).toEqual(["bus"]);
  });

  it("adds the ride as an option for a slot and makes it the active one", async () => {
    const onTripChange = renderWithSpy();
    await waitFor(() => expect(mapProps.current?.onUseTrip).toBeTypeOf("function"));
    act(() => {
      mapProps.current.onUseTrip({ details: nyc(), fromIdx: 0, toIdx: 2, target: { kind: "variant", slotId: "s2" } });
    });
    const saved: Trip = onTripChange.mock.calls[0][0];
    const museum = saved.days[0].slots.find((s) => s.id === "s2")!;
    expect(museum.variants).toHaveLength(2);
    const added = museum.variants[1];
    expect(added.name).toBe("Bus QM32 3 AV/E 39 ST → 3 AV/E 48 ST");
    await waitFor(() => expect(mapProps.current.activeVariants.s2).toBe(added.id));
  });

  it("is not offered to viewers", async () => {
    renderWithSpy(false);
    await waitFor(() => expect(mapProps.current).not.toBeNull());
    expect(mapProps.current.onUseTrip).toBeUndefined();
  });
});

describe("TripView — Export PDF", () => {
  it("prints the whole trip — days, chosen options, other options, costs — with the map", async () => {
    const print = vi.fn();
    vi.stubGlobal("print", print);
    window.print = print;
    renderView(fixture());
    fireEvent.click(screen.getByRole("button", { name: "Trip menu" }));
    await act(async () => fireEvent.click(screen.getByRole("menuitem", { name: /Export PDF/ })));
    const root = document.getElementById("print-root")!;
    expect(root).not.toBeNull();
    expect(root.querySelector("img")?.getAttribute("src")).toBe("data:image/jpeg;base64,AAAA");
    expect(root).toHaveTextContent("Day 1 — 2026-08-01");
    expect(root).toHaveTextContent("Day 2 — 2026-08-02");
    expect(root).toHaveTextContent("09:00–09:30Transfer");
    expect(root).toHaveTextContent("Other options: Slow (1h");
    expect(root).toHaveTextContent("Projected total");
    await waitFor(() => expect(print).toHaveBeenCalledTimes(1));
    act(() => window.dispatchEvent(new Event("afterprint")));
    expect(document.getElementById("print-root")).toBeNull();
    vi.unstubAllGlobals();
  });
});

describe("TripView — header and sections", () => {
  it("splits the planner into Plan, Explore, Costs and Go", async () => {
    renderView(fixture());
    const tab = (name: string) => screen.getByRole("tab", { name });
    // Plan: the day's timeline, not the finding tools or the ledger.
    expect(tab("Plan")).toHaveAttribute("aria-selected", "true");
    expect(screen.getByText("Museum")).toBeInTheDocument();
    expect(screen.queryByTestId("discover-panel")).toBeNull();
    expect(screen.queryByText("Shared ledger")).toBeNull();
    // Explore: Ideas · Nearby · Search, with the day strip to say where adds go.
    fireEvent.click(tab("Explore"));
    expect(screen.getByTestId("ideas-panel")).toBeInTheDocument();
    expect(screen.queryByText("Museum")).toBeNull();
    expect(screen.getByRole("button", { name: /^Day 2/ })).toBeInTheDocument();
    fireEvent.click(tab("🧭 Nearby"));
    expect(screen.getByTestId("discover-panel")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "🧭 Discover" })).toBeInTheDocument(); // open, no collapsed header
    fireEvent.click(tab("🔍 Search"));
    expect(screen.getByRole("textbox", { name: "Search places" })).toBeInTheDocument();
    // Costs: the ledger, no day strip.
    fireEvent.click(tab("Costs"));
    expect(screen.getByText("Shared ledger")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^Day 2/ })).toBeNull();
    // Go: the travel-day card in the panel; ✕ returns to Plan.
    await act(async () => fireEvent.click(tab("▶ Go")));
    expect(screen.getByRole("region", { name: "Go mode" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Exit Go mode" }));
    expect(tab("Plan")).toHaveAttribute("aria-selected", "true");
  });

  it("shows one currency chip per currency", () => {
    const t = fixture();
    t.currencies = { home: "EUR", local: "EUR", intl: "USD" };
    renderView(t);
    const chips = within(screen.getByRole("group", { name: "Currency" })).getAllByRole("button");
    expect(chips.map((c) => c.textContent)).toEqual(["EUR", "USD"]);
    expect(chips[0]).toHaveAttribute("aria-pressed", "true"); // "local" (EUR) is the default view
  });

  it("a freshly created trip opens on Explore", () => {
    render(<TripView trip={fixture()} rates={RATES_EUR} ratesLabel="x" storeLabel="local browser" canEdit onTripChange={vi.fn()} initialTab="explore" />);
    expect(screen.getByRole("tab", { name: "Explore" })).toHaveAttribute("aria-selected", "true");
  });

  it("a stop clicked on the map brings the Plan section back", () => {
    renderView(fixture());
    fireEvent.click(screen.getByRole("tab", { name: "Costs" }));
    act(() => mapProps.current.onSelectSlot("s2", 0));
    expect(screen.getByRole("tab", { name: "Plan" })).toHaveAttribute("aria-selected", "true");
  });

  it("the header carries the trip menu (with Export PDF) and the currency", () => {
    const onSelect = vi.fn();
    render(
      <TripView
        trip={fixture()}
        rates={RATES_EUR}
        ratesLabel="x"
        storeLabel="local browser"
        canEdit
        onTripChange={vi.fn()}
        menu={[{ label: "New trip", onSelect }, "divider", { label: "Show me around", onSelect: vi.fn() }]}
      />
    );
    fireEvent.click(screen.getByRole("button", { name: "Trip menu" }));
    // Export PDF joins the trip-level items, before the first divider.
    const items = screen.getAllByRole("menuitem").map((m) => m.firstChild?.textContent);
    expect(items).toEqual(["New trip", "Export PDF", "Show me around"]);
    fireEvent.click(screen.getByRole("menuitem", { name: "New trip" }));
    expect(onSelect).toHaveBeenCalled();
    expect(screen.queryByRole("menu")).toBeNull();
    const ccy = screen.getByRole("group", { name: "Currency" });
    fireEvent.click(within(ccy).getByRole("button", { name: "USD" }));
    expect(within(ccy).getByRole("button", { name: "USD" })).toHaveAttribute("aria-pressed", "true");
  });
});

describe("TripView — editing in place", () => {
  it("adds a stop right where its line is", async () => {
    const onTripChange = vi.fn();
    render(<TripView trip={fixture()} rates={RATES_EUR} ratesLabel="x" storeLabel="local browser" canEdit onTripChange={onTripChange} />);
    // Day 1 has Transfer, Museum: the line under Transfer inserts between them.
    fireEvent.click(screen.getAllByRole("button", { name: "+ Add stop here" })[0]);
    fireEvent.change(screen.getByPlaceholderText(/Hotel → Airport/), { target: { value: "Coffee" } });
    fireEvent.click(screen.getByRole("button", { name: "Add stop" }));
    const saved: Trip = onTripChange.mock.calls[0][0];
    expect(saved.days[0].slots.map((sl) => sl.title)).toEqual(["Transfer", "Coffee", "Museum"]);
    // Pre-placed where the stop above it is, flagged as a guess to confirm.
    expect(saved.days[0].slots[1].place).toMatchObject({ lat: TEST_PLACE.lat, lon: TEST_PLACE.lon, estimated: true });
  });

  it("reorders stops by dragging and by the menu", () => {
    const onTripChange = vi.fn();
    render(<TripView trip={fixture()} rates={RATES_EUR} ratesLabel="x" storeLabel="local browser" canEdit onTripChange={onTripChange} />);
    const dataTransfer = { setData: vi.fn(), effectAllowed: "" };
    fireEvent.dragStart(screen.getByLabelText("Drag Museum to reorder"), { dataTransfer });
    fireEvent.dragOver(document.getElementById("slot-s1")!);
    fireEvent.drop(document.getElementById("slot-s1")!);
    expect(onTripChange.mock.calls[0][0].days[0].slots.map((sl: { title: string }) => sl.title)).toEqual(["Museum", "Transfer"]);
    fireEvent.click(screen.getByRole("button", { name: "Transfer actions" }));
    expect(screen.queryByRole("menuitem", { name: "Move up" })).toBeNull(); // already first
    fireEvent.click(screen.getByRole("menuitem", { name: "Move down" }));
    expect(onTripChange.mock.calls[1][0].days[0].slots.map((sl: { title: string }) => sl.title)).toEqual(["Museum", "Transfer"]);
  });

  it("the day's ⋯ menu edits or deletes the day; + Day adds one", () => {
    const onTripChange = vi.fn();
    render(<TripView trip={fixture()} rates={RATES_EUR} ratesLabel="x" storeLabel="local browser" canEdit onTripChange={onTripChange} />);
    fireEvent.click(screen.getByRole("button", { name: "Day 1 actions" }));
    fireEvent.click(screen.getByRole("menuitem", { name: /^Edit day/ }));
    expect(screen.getByRole("button", { name: /Save day/ })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Day 1 actions" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "Delete this day" }));
    expect(onTripChange.mock.calls[0][0].days).toHaveLength(1);
    fireEvent.click(screen.getByRole("button", { name: "+ Day" }));
    expect(screen.getByRole("button", { name: /Add day/ })).toBeInTheDocument();
  });

  it("empty states say what to do next", () => {
    const t = fixture();
    t.days[0].slots = t.days[0].slots.slice(0, 1);
    t.expenses = [];
    renderView(t, true);
    expect(screen.getByText(/Only your starting point so far/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Explore" }));
    expect(screen.getByRole("tab", { name: "Explore" })).toHaveAttribute("aria-selected", "true");
    fireEvent.click(screen.getByRole("tab", { name: "Costs" }));
    expect(screen.getByText(/No expenses yet/)).toHaveTextContent("works out who owes whom");
  });
});

describe("TripView — readiness", () => {
  // Museum moves 3 km away and its only option just waits there: the plan
  // doesn't say how to get there.
  const farMuseum = (): Trip => {
    const t = fixture();
    t.days[0].slots[1].place = { name: "Far museum", lat: TEST_PLACE.lat + 0.03, lon: TEST_PLACE.lon };
    t.days[0].slots[1].variants[0].microSteps = [{ id: "w", type: "wait", label: "Visit", durationMin: 60, distanceKm: null }];
    return t;
  };

  it("the header badge counts what's left; the checklist takes you there", () => {
    renderView(farMuseum());
    fireEvent.click(screen.getByRole("tab", { name: "Costs" }));
    fireEvent.click(screen.getByRole("button", { name: "1 left" })); // the missing way to the museum
    const list = screen.getByRole("region", { name: "What's left" });
    expect(list).toHaveTextContent("Day 1: how do you get from Testville to Museum?");
    fireEvent.click(within(list).getByRole("button", { name: /how do you get/ }));
    expect(screen.getByRole("tab", { name: "Plan" })).toHaveAttribute("aria-selected", "true");
    expect(mapProps.current.focus).toMatchObject({ slotId: "s2" });
  });

  it("an empty day's item opens Explore on that day", () => {
    const t = fixture();
    t.days[1].slots[0].variants[0].microSteps = [{ id: "w", type: "wait", label: "Rest", durationMin: 60, distanceKm: null }];
    renderView(t);
    fireEvent.click(screen.getByRole("button", { name: "1 left" }));
    fireEvent.click(within(screen.getByRole("region", { name: "What's left" })).getByRole("button", { name: /Day 2 has nothing planned/ }));
    expect(screen.getByRole("tab", { name: "Explore" })).toHaveAttribute("aria-selected", "true");
    expect(mapProps.current.dayIdx).toBe(1);
  });

  it("a stop closed when you get there: its hours turn amber and the checklist says so", () => {
    const t = fixture();
    t.days[0].date = "2026-08-03"; // a Monday
    t.days[0].slots[1].openingHours = "Tu-Su 09:00-19:00; Mo off";
    renderView(t);
    expect(screen.getByText(/🕒 Tu-Su 09:00-19:00; Mo off/)).toHaveTextContent("closed then");
    fireEvent.click(screen.getByRole("button", { name: "1 left" }));
    expect(screen.getByRole("region", { name: "What's left" })).toHaveTextContent(
      "Day 1: Museum is closed when you get there (09:45; open Tu-Su 09:00-19:00; Mo off)"
    );
  });

  it("a ready trip says so", () => {
    const t = fixture();
    renderView(t);
    fireEvent.click(screen.getByRole("button", { name: "✓ Ready" }));
    expect(screen.getByRole("region", { name: "What's left" })).toHaveTextContent("Ready to go ✓");
  });

  it("“How do you get here?” adds the walk or drive to the chosen option", async () => {
    const onTripChange = vi.fn();
    render(<TripView trip={farMuseum()} rates={RATES_EUR} ratesLabel="x" storeLabel="local browser" canEdit onTripChange={onTripChange} />);
    const ask = screen.getByRole("group", { name: "How do you get to Museum?" });
    await act(async () => fireEvent.click(within(ask).getByRole("button", { name: "Walk or drive" })));
    const museum = onTripChange.mock.calls[0][0].days[0].slots[1];
    expect(museum.variants[0].microSteps[0]).toMatchObject({ type: "car", label: "Drive from Transfer", durationMin: 5 });
    expect(museum.variants[0].estimated).toBe(true);
    // Viewers aren't asked.
    render(<TripView trip={farMuseum()} rates={RATES_EUR} ratesLabel="x" storeLabel="local browser" canEdit={false} onTripChange={vi.fn()} />);
    expect(screen.getAllByRole("group", { name: "How do you get to Museum?" })).toHaveLength(1);
  });

  it("on the trip's own dates it opens on Go, at today's day", async () => {
    const t = fixture();
    t.days[1].date = new Date().toLocaleDateString("en-CA");
    await act(async () => {
      renderView(t);
    });
    expect(screen.getByRole("tab", { name: "▶ Go" })).toHaveAttribute("aria-selected", "true");
    expect(screen.getByRole("region", { name: "Go mode" })).toHaveTextContent("Day 2");
  });
});
