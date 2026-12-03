import { newId, newUid } from "./mutate";
import { SCHEMA_VERSION } from "./types";
import type { Day, ItinerarySlot, Place, Trip, TripCurrencies } from "./types";

// Build a valid, editable *scaffold* trip from a small plan (starting point,
// ordered destinations, dates, return flag). The scaffold is the contract the
// generated AI prompt must respect: days, dates and locations are user-selected
// truth; every placeholder slot is marked `estimated` so it reads as unverified
// until enriched. Pure and framework-free — no fetch, no React.

// Re-exported for the many call sites that import Place alongside PlanInput /
// scaffoldTrip; the canonical definition now lives in types.ts (so ItinerarySlot
// can reference it without a circular import).
export type { Place } from "./types";

export interface PlanInput {
  startPoint: Place;
  destinations: Place[];
  startDate: string; // ISO date anchor for day 1
  numDays: number;
  returnToStart: boolean;
  // Optional, from the New trip wizard: days at each destination (overrides
  // spreading numDays evenly), who travels, the currencies, and a name.
  daysPer?: number[];
  travellers?: string[];
  currencies?: TripCurrencies;
  name?: string;
}

const MONTHS = [
  "Jan", "Feb", "Mar", "Apr", "May", "Jun",
  "Jul", "Aug", "Sep", "Oct", "Nov", "Dec",
];

// startDate + n calendar days, in UTC, as an ISO date.
const addDays = (isoDate: string, n: number): string => {
  const d = new Date(`${isoDate}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};

// Spread `total` days across `buckets` destinations: floor base for all, the
// remainder handed to the earliest destinations (in order).
const distribute = (total: number, buckets: number): number[] => {
  const base = Math.floor(total / buckets);
  const rem = total % buckets;
  return Array.from({ length: buckets }, (_, i) => base + (i < rem ? 1 : 0));
};

type StepSpec = { type: "transfer" | "wait"; label: string; durationMin: number };

// A single-variant placeholder slot whose one variant is flagged `estimated`,
// carrying wait/transfer micro-steps of realistic durations so the pacing
// conventions still hold before the AI (or the user) fills in real data.
const placeholderSlot = (
  title: string,
  place: Place,
  variantName: string,
  steps: StepSpec[]
): ItinerarySlot => {
  const vid = newId("v");
  return {
    id: newId("slot"),
    title,
    place: { name: place.name, lat: place.lat, lon: place.lon },
    checkpoint: null,
    defaultVariantId: vid,
    variants: [
      {
        id: vid,
        name: variantName,
        estimated: true,
        cost: { amount: 0, currency: "EUR" },
        microSteps: steps.map((s) => ({
          id: newId("ms"),
          type: s.type,
          label: s.label,
          durationMin: s.durationMin,
          distanceKm: null,
        })),
      },
    ],
  };
};

const travelSlot = (from: Place, to: Place): ItinerarySlot =>
  placeholderSlot(`${from.name} → ${to.name}`, to, "Transfer", [
    { type: "transfer", label: `Travel to ${to.name}`, durationMin: 180 },
    { type: "wait", label: "Check in & settle", durationMin: 45 },
  ]);

const arrivalFreeTimeSlot = (dest: Place): ItinerarySlot =>
  placeholderSlot(`Free time in ${dest.name}`, dest, "Free time", [
    { type: "wait", label: `Get your bearings in ${dest.name}`, durationMin: 120 },
  ]);

const exploreSlot = (dest: Place): ItinerarySlot =>
  placeholderSlot(`Explore ${dest.name}`, dest, "Free time", [
    { type: "wait", label: `A day in ${dest.name}`, durationMin: 240 },
  ]);

const returnSlot = (from: Place, startPoint: Place): ItinerarySlot =>
  placeholderSlot(`Return to ${startPoint.name}`, startPoint, "Transfer", [
    { type: "transfer", label: `Travel from ${from.name} to ${startPoint.name}`, durationMin: 180 },
    { type: "wait", label: "Buffer at the gate", durationMin: 45 },
  ]);

export const tripName = (destinations: Place[], startDate: string): string => {
  const d = new Date(`${startDate}T00:00:00Z`);
  const stamp = `${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}`;
  // "Rome, Lazio, Italy" → "Rome": the full name stays on the places themselves.
  const short = (p: Place) => p.name.split(",")[0].trim();
  const first = short(destinations[0]);
  if (destinations.length === 1) return `${first} · ${stamp}`;
  return `${first} – ${short(destinations[destinations.length - 1])} · ${stamp}`;
};

// Build the scaffold trip. Throws a descriptive error when the plan is
// under-specified (no destinations, or too few days to cover them + return).
export function scaffoldTrip(input: PlanInput): Trip {
  const { startPoint, destinations, startDate, returnToStart } = input;
  const daysPer = input.daysPer && input.daysPer.length === destinations.length ? input.daysPer : null;
  if (daysPer && daysPer.some((n) => !Number.isInteger(n) || n < 1)) {
    throw new Error("Every destination needs at least one day.");
  }
  const numDays = daysPer ? daysPer.reduce((a, b) => a + b, 0) + (returnToStart ? 1 : 0) : input.numDays;

  if (destinations.length === 0) {
    throw new Error("A trip needs at least one destination.");
  }
  const returnDays = returnToStart ? 1 : 0;
  const minDays = destinations.length + returnDays;
  if (numDays < minDays) {
    throw new Error(
      `${numDays} day(s) is not enough for ${destinations.length} destination(s)` +
        `${returnToStart ? " plus a return day" : ""} — need at least ${minDays}.`
    );
  }

  const perDest = daysPer ?? distribute(numDays - returnDays, destinations.length);

  const days: Day[] = [];
  let dayIdx = 0;
  let prevPlace: Place = startPoint;

  destinations.forEach((dest, di) => {
    const count = perDest[di];
    for (let k = 0; k < count; k++) {
      const first = dayIdx === 0;
      const slots =
        k === 0
          ? [travelSlot(prevPlace, dest), arrivalFreeTimeSlot(dest)]
          : [exploreSlot(dest)];
      days.push({
        id: newId("day"),
        date: addDays(startDate, dayIdx),
        startTimeMin: first ? 360 : 540,
        location: { name: dest.name, lat: dest.lat, lon: dest.lon },
        slots,
      });
      dayIdx++;
    }
    prevPlace = dest;
  });

  if (returnToStart) {
    days.push({
      id: newId("day"),
      date: addDays(startDate, dayIdx),
      startTimeMin: 360,
      location: { name: startPoint.name, lat: startPoint.lat, lon: startPoint.lon },
      slots: [returnSlot(prevPlace, startPoint)],
    });
    dayIdx++;
  }

  return {
    schemaVersion: SCHEMA_VERSION,
    uid: newUid(),
    id: newId("trip"),
    name: input.name?.trim() || tripName(destinations, startDate),
    participants: (input.travellers?.map((n) => n.trim()).filter(Boolean).length
      ? input.travellers.map((n) => n.trim()).filter(Boolean)
      : ["Traveller 1"]
    ).map((name) => ({ id: newId("p"), name })),
    currencies: input.currencies ?? { home: "RON", local: "EUR", intl: "USD" },
    days,
    expenses: [],
  };
}

// Soft comparison used when an AI-enriched trip replaces its scaffold: the days,
// dates and locations are supposed to be copied verbatim, so any drift is worth
// flagging (but not blocking — the user chose to replace). Returns human-readable
// warnings; empty = the enrichment kept the scaffold's contract.
export function scaffoldMismatches(prev: Trip, next: Trip): string[] {
  const warns: string[] = [];
  if (prev.days.length !== next.days.length) {
    warns.push(
      `Day count changed: the scaffold had ${prev.days.length}, the pasted trip has ${next.days.length}.`
    );
  }
  const n = Math.min(prev.days.length, next.days.length);
  for (let i = 0; i < n; i++) {
    const a = prev.days[i];
    const b = next.days[i];
    if (a.date !== b.date) warns.push(`Day ${i + 1}: date changed (${a.date} → ${b.date}).`);
    const la = a.location;
    const lb = b.location;
    if (!!la !== !!lb) {
      warns.push(`Day ${i + 1}: location was ${la ? "removed" : "added"} versus the scaffold.`);
    } else if (la && lb) {
      if (la.name !== lb.name) {
        warns.push(`Day ${i + 1}: location name changed (${la.name} → ${lb.name}).`);
      }
      if (Math.abs(la.lat - lb.lat) > 1e-4 || Math.abs(la.lon - lb.lon) > 1e-4) {
        warns.push(`Day ${i + 1}: coordinates for ${lb.name} differ from the scaffold.`);
      }
    }
  }
  return warns;
}
