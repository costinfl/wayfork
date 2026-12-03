import { describe, expect, it } from "vitest";
import { arrivalMin, needsTransport, openCount, tripReadiness } from "./readiness";
import { computeSchedule } from "./schedule";
import type { Day, ItinerarySlot, MicroStep, Trip } from "./types";

const P = (name: string, lat: number, lon: number, estimated = false) => ({ name, lat, lon, ...(estimated ? { estimated } : {}) });
const step = (type: MicroStep["type"], durationMin: number): MicroStep => ({ id: `${type}${durationMin}`, type, label: type, durationMin, distanceKm: null });
const slot = (id: string, place: ReturnType<typeof P>, steps: MicroStep[], checkpoint: ItinerarySlot["checkpoint"] = null): ItinerarySlot => ({
  id,
  title: id,
  place,
  checkpoint,
  defaultVariantId: `${id}v`,
  variants: [{ id: `${id}v`, name: "A", cost: { amount: 0, currency: "EUR" }, microSteps: steps }],
});
const HOTEL = P("Hotel Roma, Rome", 41.9, 12.5);
const day = (id: string, date: string, slots: ItinerarySlot[]): Day => ({ id, date, startTimeMin: 540, slots });
const trip = (days: Day[]): Trip => ({
  schemaVersion: 2,
  id: "t",
  name: "T",
  participants: [{ id: "p", name: "Ana" }],
  currencies: { home: "EUR", local: "EUR", intl: "USD" },
  days,
  expenses: [],
});

describe("trip readiness", () => {
  const t = trip([
    day("d1", "2026-05-14", [
      slot("Hotel", HOTEL, [step("wait", 75)]),
      // Reached at 10:15 (9:00 + 75 min), but boarding is at 10:00 → missed by 15 min.
      slot("Airport", P("FCO", 41.8, 12.24), [step("walk", 60)], { label: "Boarding", timeMin: 600, bufferMin: 15, opensMin: null }),
      // Elsewhere, but its option only waits: how do you get there?
      slot("Museum", P("Vatican Museums", 41.906, 12.454, true), [step("wait", 90)]),
    ]),
    day("d2", "2026-05-15", [slot("Start", HOTEL, [step("walk", 70)])]),
    day("d3", "2026-05-16", [slot("Rest", HOTEL, [step("wait", 60)])]),
  ]);

  it("finds what is left, most urgent first, each pointing at its spot", () => {
    const items = tripReadiness(t, {}, {}, {
      weather: { d2: { code: 61, tMax: 20, tMin: 12, precipProb: 80 } },
      suggestInvite: true,
    });
    expect(items.map((i) => [i.kind, i.severity, i.dayIdx, i.slotId])).toEqual([
      ["checkpoint-missed", "blocker", 0, "Airport"],
      ["no-transport", "warning", 0, "Museum"],
      ["estimated-place", "warning", 0, "Museum"],
      ["empty-day", "todo", 2, undefined],
      ["rain-walk", "hint", 1, undefined],
      ["invite", "hint", null, undefined],
    ]);
    expect(items[0].message).toBe("Day 1: you miss “Boarding” at 10:00 by 15m");
    expect(items[1].message).toBe("Day 1: how do you get from FCO to Museum?");
    expect(items[2].message).toBe("1 place is a guess — confirm it");
    expect(items[3].message).toBe("Day 3 has nothing planned yet");
    expect(items[4].message).toBe("Day 2: rain likely (80%), 1h 10m of walking");
    expect(openCount(items)).toBe(4); // hints don't count
  });

  it("a tight buffer is a warning; a clear trip has nothing left", () => {
    const tight = trip([
      day("d1", "2026-05-14", [
        slot("Hotel", HOTEL, [step("wait", 50)]),
        // Reached at 9:50; the taxi is at 10:00 and wants 15 min of buffer.
        slot("Airport", P("Hotel door", 41.9005, 12.5), [step("walk", 20)], { label: "Taxi", timeMin: 600, bufferMin: 15, opensMin: null }),
        slot("Lunch", P("Trattoria", 41.901, 12.501), [step("walk", 10)]),
      ]),
    ]);
    const items = tripReadiness(tight, {}, {});
    expect(items.map((i) => [i.kind, i.message])).toEqual([["checkpoint-tight", "Day 1: only 10m spare before “Taxi”"]]);
    expect(tripReadiness(tight, {}, { d1: 500 })).toEqual([]); // leaving earlier fixes it
  });

  it("a day whose only stop is the journey (going home) is not empty", () => {
    const t = trip([
      day("d1", "2026-05-14", [slot("Hotel", HOTEL, [step("wait", 30)]), slot("Lunch", P("Trattoria", 41.9005, 12.5), [step("walk", 5)])]),
      day("d2", "2026-05-15", [slot("Home", P("Bucharest", 44.43, 26.1), [step("transfer", 180)])]),
    ]);
    expect(tripReadiness(t, {}, {})).toEqual([]);
  });

  it("flags a visit planned while the place is closed — on arrival (warning) or before you leave (hint)", () => {
    // 2026-05-18 is a Monday. 9:00 hotel, 30-min walk → arrive 9:30, visit 2 h.
    const museum = (openingHours: string) => {
      const sl = slot("Museum", P("Museo", 41.905, 12.49), [step("walk", 30), step("wait", 120)]);
      return { ...sl, openingHours };
    };
    const t = (hours: string) =>
      trip([day("d1", "2026-05-18", [slot("Hotel", HOTEL, [step("wait", 0)]), museum(hours)])]);
    const closedMonday = tripReadiness(t("Tu-Su 09:00-19:00; Mo off"), {}, {});
    expect(closedMonday.map((i) => [i.kind, i.severity, i.message])).toEqual([
      ["closed", "warning", "Day 1: Museum is closed when you get there (09:30; open Tu-Su 09:00-19:00; Mo off)"],
    ]);
    const closesEarly = tripReadiness(t("Mo-Su 09:00-11:00"), {}, {});
    expect(closesEarly.map((i) => [i.kind, i.severity])).toEqual([["closed", "hint"]]);
    expect(openCount(closesEarly)).toBe(0);
    expect(tripReadiness(t("Mo-Su 08:00-20:00"), {}, {})).toEqual([]);
    expect(tripReadiness(t("by appointment"), {}, {})).toEqual([]); // unknown format: no warning
  });

  it("arrival is after the way there", () => {
    const d = day("d1", "2026-05-18", [slot("Hotel", HOTEL, [step("wait", 15)]), slot("M", P("M", 41.91, 12.5), [step("walk", 30), step("bus", 10), step("wait", 60)])]);
    expect(arrivalMin(computeSchedule(d, {})[1])).toBe(540 + 15 + 40);
  });

  it("a nearby stop or one with a moving step needs no transport", () => {
    const a = slot("a", HOTEL, [step("wait", 10)]);
    expect(needsTransport(a, slot("b", P("Next door", 41.9001, 12.5001), [step("wait", 5)]), slot("b", HOTEL, [step("wait", 5)]).variants[0])).toBe(false);
    const far = slot("c", P("Colosseum", 41.89, 12.49), [step("bus", 20)]);
    expect(needsTransport(a, far, far.variants[0])).toBe(false);
    expect(needsTransport(undefined, far, far.variants[0])).toBe(false);
  });
});
