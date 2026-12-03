/**
 * @vitest-environment jsdom
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import "../test/setup-dom";

const { fetchTimeZoneMock, fetchDeparturesMock } = vi.hoisted(() => ({
  fetchTimeZoneMock: vi.fn(async (..._a: unknown[]) => "Europe/Rome" as string | null),
  fetchDeparturesMock: vi.fn(async (..._a: unknown[]): Promise<unknown[] | null> => []),
}));
vi.mock("../domain/departure", async (orig) => ({ ...(await orig<typeof import("../domain/departure")>()), fetchTimeZone: fetchTimeZoneMock }));
vi.mock("../domain/liveTransit", async (orig) => ({ ...(await orig<typeof import("../domain/liveTransit")>()), fetchDepartures: fetchDeparturesMock }));

const { fetchPoisMock } = vi.hoisted(() => ({ fetchPoisMock: vi.fn(async (..._a: unknown[]): Promise<unknown[] | null> => []) }));
vi.mock("../domain/poi", async (orig) => ({ ...(await orig<typeof import("../domain/poi")>()), fetchPois: fetchPoisMock }));

import { GoPanel } from "./GoPanel";
import { computeSchedule } from "../domain/schedule";
import type { Day } from "../domain/types";

const P = (name: string, lat: number, lon: number) => ({ name, lat, lon });
const day: Day = {
  id: "d",
  date: "2026-05-14",
  startTimeMin: 10 * 60,
  slots: [
    {
      id: "s1", title: "Hotel", place: P("Termini", 41.901, 12.501), checkpoint: null, defaultVariantId: "v",
      variants: [{ id: "v", name: "Check out", cost: { amount: 0, currency: "EUR" }, microSteps: [{ id: "w", type: "wait", label: "Check out", durationMin: 20, distanceKm: null }] }],
    },
    {
      id: "s2", title: "Colosseum", place: P("Colosseo", 41.8902, 12.4922), checkpoint: null, defaultVariantId: "m",
      variants: [{ id: "m", name: "Metro", cost: { amount: 0, currency: "EUR" }, microSteps: [
        { id: "r", type: "metro", label: "B → Laurentina", durationMin: 6, distanceKm: 2, from: P("Termini", 41.901, 12.501), to: P("Colosseo", 41.8902, 12.4922),
          ride: { line: "B", board: "Termini", alight: "Colosseo", track: "2", boardStopId: "it-roma_T1", tz: "Europe/Rome" } },
      ] }],
    },
  ],
};
const rows = computeSchedule(day, {});
const at = (iso: string) => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(iso));
};
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("GoPanel", () => {
  it("shows what's now and next on the day's local clock, with live departures for the next ride", async () => {
    at("2026-05-14T08:10:00Z"); // 10:10 in Rome
    fetchDeparturesMock.mockResolvedValueOnce([
      { tripId: "t1", name: "B", departure: Date.parse("2026-05-14T08:21:00Z"), delayMin: 2, cancelled: false, realTime: true, mode: "metro", color: "#00f", tz: "Europe/Rome" },
      { tripId: "t2", name: "B1", departure: Date.parse("2026-05-14T08:22:00Z"), delayMin: null, cancelled: false, realTime: false, mode: "metro", color: "#00f" },
      { tripId: "t3", name: "B", departure: Date.parse("2026-05-14T08:27:00Z"), delayMin: null, cancelled: true, realTime: true, mode: "metro", color: "#00f" },
    ]);
    await act(async () => {
      render(<GoPanel day={day} dayLabel="Day 1" rows={rows} onPosition={vi.fn()} onClose={vi.fn()} />);
    });
    const panel = screen.getByRole("dialog", { name: "Go mode" });
    expect(panel).toHaveTextContent("10:10 local");
    expect(panel).not.toHaveTextContent("Preview");
    expect(panel).toHaveTextContent("NOW · until 10:20");
    expect(panel).toHaveTextContent("NEXT · 10:20 (in 10 min)");
    expect(panel).toHaveTextContent("Board at Termini · platform 2 → get off at Colosseo");
    expect(fetchDeparturesMock).toHaveBeenCalledWith("it-roma_T1");
    const live = screen.getByLabelText("Live departures");
    expect(live).toHaveTextContent("Live · B: 10:21 +2 · 10:27 cancelled"); // other lines left out
  });

  it("previews another day at today's time", async () => {
    at("2026-11-10T09:00:00Z"); // 10:00 in Rome, but not the plan's day
    await act(async () => {
      render(<GoPanel day={day} dayLabel="Day 1" rows={rows} onPosition={vi.fn()} onClose={vi.fn()} />);
    });
    expect(screen.getByText(/Preview — this day is 2026-05-14/)).toBeInTheDocument();
  });

  it("asks for location only on request, shows the distance, and stops watching on exit", async () => {
    at("2026-05-14T08:10:00Z");
    let success!: PositionCallback;
    const watchPosition = vi.fn((ok: PositionCallback) => {
      success = ok;
      return 7;
    });
    const clearWatch = vi.fn();
    vi.stubGlobal("navigator", { ...navigator, geolocation: { watchPosition, clearWatch } });
    const onPosition = vi.fn();
    const { unmount } = await act(async () => render(<GoPanel day={day} dayLabel="Day 1" rows={rows} onPosition={onPosition} onClose={vi.fn()} />));
    expect(watchPosition).not.toHaveBeenCalled();
    expect(screen.getByText(/stays on this device/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "📍 Show me on the map" }));
    expect(watchPosition).toHaveBeenCalledTimes(1);
    act(() => success({ coords: { latitude: 41.9035, longitude: 12.501, accuracy: 20 } } as GeolocationPosition));
    expect(onPosition).toHaveBeenLastCalledWith({ lat: 41.9035, lon: 12.501, accuracy: 20 });
    expect(screen.getByText(/to Termini/)).toHaveTextContent("280 m to Termini");
    fireEvent.click(screen.getByRole("button", { name: "Stop sharing location" }));
    expect(clearWatch).toHaveBeenCalledWith(7);
    expect(onPosition).toHaveBeenLastCalledWith(null);
    fireEvent.click(screen.getByRole("button", { name: "📍 Show me on the map" }));
    unmount();
    expect(clearWatch).toHaveBeenCalledTimes(2);
    vi.unstubAllGlobals();
  });

  it("explains a blocked location", async () => {
    at("2026-05-14T08:10:00Z");
    const watchPosition = vi.fn((_ok: PositionCallback, fail?: PositionErrorCallback | null) => {
      fail?.({ code: 1, PERMISSION_DENIED: 1 } as GeolocationPositionError);
      return 1;
    });
    vi.stubGlobal("navigator", { ...navigator, geolocation: { watchPosition, clearWatch: vi.fn() } });
    await act(async () => {
      render(<GoPanel day={day} dayLabel="Day 1" rows={rows} onPosition={vi.fn()} onClose={vi.fn()} />);
    });
    fireEvent.click(screen.getByRole("button", { name: "📍 Show me on the map" }));
    expect(screen.getByText(/Location is blocked for this site/)).toBeInTheDocument();
    vi.unstubAllGlobals();
  });
});

describe("GoPanel — back on plan", () => {
  const TERMINI = P("Termini", 41.901, 12.501);
  const COLOSSEO = P("Colosseum", 41.8902, 12.4922);
  const AWAY = { lat: 41.9045, lon: 12.4755 };
  // 10:00 check out at the hotel (20 min); 10:20 a slow 60-min walk to the
  // Colosseum; 11:20 the visit.
  const plan: Day = {
    id: "d",
    date: "2026-05-14",
    startTimeMin: 600,
    slots: [
      { id: "hotel", title: "Hotel", place: TERMINI, checkpoint: null, defaultVariantId: "h",
        variants: [{ id: "h", name: "x", cost: { amount: 0, currency: "EUR" }, microSteps: [{ id: "co", type: "wait", label: "Check out", durationMin: 20, distanceKm: null }] }] },
      { id: "col", title: "Colosseum", place: COLOSSEO, checkpoint: null, defaultVariantId: "c",
        variants: [{ id: "c", name: "x", cost: { amount: 0, currency: "EUR" }, microSteps: [
          { id: "walk", type: "walk", label: "Walk", durationMin: 60, distanceKm: 1.5, from: TERMINI, to: COLOSSEO },
          { id: "visit", type: "wait", label: "Visit", durationMin: 90, distanceKm: null },
        ] }] },
    ],
  };
  const planRows = computeSchedule(plan, {});
  const watch = () => {
    let success!: PositionCallback;
    vi.stubGlobal("navigator", { ...navigator, geolocation: { watchPosition: vi.fn((ok: PositionCallback) => ((success = ok), 1)), clearWatch: vi.fn() } });
    return (p: { lat: number; lon: number }) => act(() => success({ coords: { latitude: p.lat, longitude: p.lon, accuracy: 15 } } as GeolocationPosition));
  };
  const clockAt = (iso: string) => {
    vi.useFakeTimers({ toFake: ["Date", "setInterval", "clearInterval"] });
    vi.setSystemTime(new Date(iso));
  };
  const tick = (iso: string) =>
    act(() => {
      vi.setSystemTime(new Date(iso));
      vi.advanceTimersByTime(20_000);
    });

  it("running late: directions back, push today (and save it), or skip the stop", async () => {
    clockAt("2026-05-14T08:06:00Z"); // 10:06 in Rome; checkout began 10:00
    const goTo = watch();
    const onShiftDay = vi.fn();
    await act(async () => {
      render(<GoPanel day={plan} dayLabel="Day 1" rows={planRows} onPosition={vi.fn()} onClose={vi.fn()} onShiftDay={onShiftDay} />);
    });
    fireEvent.click(screen.getByRole("button", { name: "📍 Show me on the map" }));
    goTo(AWAY);
    const card = screen.getByRole("region", { name: "Stick to the plan?" });
    expect(card).toHaveTextContent(/Running late — 2\.\d km from Termini/);
    expect(screen.getByRole("link", { name: "Directions back ↗" }).getAttribute("href")).toContain("destination=41.901000,12.501000");
    const push = screen.getByRole("button", { name: /^Push today by \d+ min$/ });
    const minutes = Number(push.textContent!.match(/\d+/)![0]);
    fireEvent.click(push);
    expect(screen.getByText(new RegExp(`Today pushed ${minutes} min later`))).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Save to plan" }));
    expect(onShiftDay).toHaveBeenCalledWith(minutes);
    fireEvent.click(screen.getByRole("button", { name: "Skip Hotel" }));
    expect(screen.getByText(/Skipping 1 stop today/)).toBeInTheDocument();
  });

  it("off route only after 5 minutes; with time to spare, suggests places open nearby", async () => {
    fetchPoisMock.mockResolvedValueOnce([
      { id: "n1", name: "Caffè Greco", lat: 41.905, lon: 12.476, category: "food", distanceM: 90, openingHours: "Mo-Su 08:00-21:00" },
      { id: "n2", name: "Closed museum", lat: 41.905, lon: 12.477, category: "sights", distanceM: 120, openingHours: "Mo-Su 14:00-18:00" },
    ]);
    clockAt("2026-05-14T08:25:00Z"); // 10:25, on the walk
    const goTo = watch();
    const onKeepPlace = vi.fn();
    await act(async () => {
      render(<GoPanel day={plan} dayLabel="Day 1" rows={planRows} onPosition={vi.fn()} onClose={vi.fn()} onKeepPlace={onKeepPlace} />);
    });
    fireEvent.click(screen.getByRole("button", { name: "📍 Show me on the map" }));
    goTo(AWAY);
    expect(screen.queryByRole("region", { name: "Stick to the plan?" })).toBeNull(); // a detour, so far
    tick("2026-05-14T08:31:00Z");
    await act(async () => {});
    const card = screen.getByRole("region", { name: "Stick to the plan?" });
    expect(card).toHaveTextContent(/You've left the plan — 2\.\d km from Colosseum/);
    expect(within(card).getByLabelText("Nearby now")).toHaveTextContent("49 min before Colosseum — nearby: Caffè Greco (90 m)");
    expect(card).not.toHaveTextContent("Closed museum");
    fireEvent.click(screen.getByRole("button", { name: "Keep this place" }));
    expect(onKeepPlace).toHaveBeenCalledWith(expect.objectContaining({ lat: AWAY.lat, lon: AWAY.lon }), "col");
    expect(screen.queryByRole("region", { name: "Stick to the plan?" })).toBeNull(); // quiet for 30 min
  });

  it("free time snoozes the card; back on route clears it", async () => {
    clockAt("2026-05-14T08:06:00Z");
    const goTo = watch();
    await act(async () => {
      render(<GoPanel day={plan} dayLabel="Day 1" rows={planRows} onPosition={vi.fn()} onClose={vi.fn()} />);
    });
    fireEvent.click(screen.getByRole("button", { name: "📍 Show me on the map" }));
    goTo(AWAY);
    expect(screen.queryByRole("button", { name: "Keep this place" })).toBeNull(); // viewers / no handler
    fireEvent.click(screen.getByRole("button", { name: "Free time for 15 minutes" }));
    expect(screen.queryByRole("region", { name: "Stick to the plan?" })).toBeNull();
    tick("2026-05-14T08:22:00Z"); // snooze over (10:21+)
    expect(screen.getByRole("region", { name: "Stick to the plan?" })).toBeInTheDocument();
    goTo(TERMINI);
    tick("2026-05-14T08:23:00Z");
    expect(screen.queryByRole("region", { name: "Stick to the plan?" })).toBeNull();
  });
});
