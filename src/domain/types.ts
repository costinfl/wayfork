/* =====================================================================
   WAYFORK domain model
   TRIP > DAY > ITINERARY_SLOT > VARIANT_NODE > MICRO_STEP
   EXPENSE_ITEM hangs off TRIP.
   ===================================================================== */

export const STEP_TYPES = [
  "walk",
  "metro",
  "bus",
  "train",
  "car",
  "shuttle",
  "flight",
  "wait",
  "transfer",
] as const;

export type StepType = (typeof STEP_TYPES)[number];

export type CurrencyCode = string; // ISO 4217, e.g. "EUR"

export interface Money {
  amount: number;
  currency: CurrencyCode;
}

export interface MicroStep {
  id: string;
  type: StepType;
  label: string;
  durationMin: number;
  distanceKm: number | null;
  // Change in local-clock offset that occurs during this step, in minutes
  // (e.g. a flight Bucharest→Rome loses an hour: -60). Absent/0 = no change.
  tzShiftMin?: number;
  // v2: where the step starts / ends, and the exact path travelled (e.g. a
  // transit leg's shape). All optional — a step with none draws as part of its
  // variant's routed/schematic line. [lat, lon] pairs, like every app geometry.
  from?: Place | null;
  to?: Place | null;
  geometry?: [number, number][] | null;
  // A public-transport ride, as looked up (Transitous): what to board and
  // where to get off. Times are those of the lookup — a reference, not a booking.
  ride?: RideInfo | null;
}

export interface RideInfo {
  line?: string; // "M2", "205"
  headsign?: string; // direction: "Pipera"
  color?: string; // "#rrggbb"
  agency?: string;
  board?: string; // boarding stop
  alight?: string; // stop to get off at
  track?: string; // platform / track at the boarding stop
  stops?: number; // stops ridden (intermediate stops + 1)
  departs?: string; // ISO time, as looked up
  arrives?: string;
  tz?: string; // the boarding stop's IANA zone, for showing those times
  boardStopId?: string; // Transitous stop id, for live departures (Go mode)
}

export interface VariantNode {
  id: string;
  name: string;
  microSteps: MicroStep[]; // ordered — durations sum to variant duration
  cost: Money; // estimated, injected into projection
  // Provenance: true marks data that is a placeholder or approximation (e.g. a
  // scaffold slot the user has not yet verified). Absent = not claimed either
  // way, so this stays backward compatible with existing trips.
  estimated?: boolean;
  // v1 kept a precomputed route line here; v2 moved it onto the micro-steps
  // (MicroStep.geometry — the variant's line is their concatenation, see
  // variantGeometry in geometry.ts). migrateTrip moves old values across.
}

// Hard guardrail: absolute time milestone the active chain must respect.
// timeMin is the deadline (boarding time / closing time). opensMin, when set,
// makes it a window [opensMin, timeMin] — e.g. a museum's opening hours — so
// arriving before it opens means waiting rather than being on time.
export interface Checkpoint {
  label: string;
  timeMin: number;
  bufferMin: number;
  opensMin?: number | null;
}

// A named geographic point (city, landmark, station). The canonical shape used
// by geocoding, the plan-a-trip scaffold, and per-slot map coordinates.
export interface Place {
  name: string;
  lat: number;
  lon: number;
  country?: string;
  // True when the coordinates are a guess (backfilled by the v1→v2 migration,
  // or a placeholder) that the user has not yet confirmed. Absent = confirmed.
  estimated?: boolean;
}

export interface ItinerarySlot {
  id: string;
  title: string;
  variants: VariantNode[]; // >= 1; active one tracked in UI state
  defaultVariantId: string;
  checkpoint: Checkpoint | null;
  // Where the slot ends / takes place. Required since schema v2 — the map-first
  // canvas needs every slot on the map (v1 trips are migrated on load, see
  // migrate.ts; a guessed place carries `estimated: true`).
  place: Place;
  // When the place is open, in OpenStreetMap's opening_hours format
  // ("Mo-Sa 09:00-19:00; Su off") — from Discover / Ideas, or typed. Readiness
  // flags a visit planned while it's closed; other formats are kept but unchecked.
  openingHours?: string;
}

// Where the day happens, for weather lookups. Optional — days without a
// location simply show no forecast.
export interface DayLocation {
  name: string; // e.g. "Rome"
  lat: number;
  lon: number;
}

export interface Day {
  id: string;
  date: string; // ISO date anchor
  startTimeMin: number; // minutes since midnight, in the day's starting local zone
  slots: ItinerarySlot[];
  location?: DayLocation | null;
  tz?: string | null; // optional label for the starting local zone, e.g. "Bucharest"
}

export interface Participant {
  id: string;
  name: string;
}

export type ExpensePhase = "pre-trip" | "mid-trip";

export type SplitDef =
  | { type: "equal" }
  | { type: "percent"; shares: Record<string, number> } // participantId -> fraction
  | { type: "fixed"; shares: Record<string, number> }; // participantId -> amount

export interface ExpenseItem {
  id: string;
  phase: ExpensePhase;
  label: string;
  payerId: string;
  amount: number;
  currency: CurrencyCode; // stored natively in input currency
  split: SplitDef;
  // Provenance: true marks an approximated/placeholder amount the user has not
  // yet verified. Absent = not claimed either way (backward compatible).
  estimated?: boolean;
}

export interface TripCurrencies {
  home: CurrencyCode;
  local: CurrencyCode;
  intl: CurrencyCode;
}

export type CurrencyView = keyof TripCurrencies;

// Current trip document schema. v1 (absent) = slot places optional and route
// geometry on variants; v2 = every slot placed, geometry on micro-steps.
export const SCHEMA_VERSION = 2;

export interface Trip {
  schemaVersion: typeof SCHEMA_VERSION;
  // Globally-unique surrogate identity, threaded through the client so trips
  // never collide even when shared across accounts (a shared trip belongs to
  // another owner and may reuse a logical `id`). Ensured by parseTrip/newTrip;
  // `id` stays a human/slug label. Optional in the type only so hand-built test
  // fixtures need not set it — every trip that reaches the app carries one.
  uid?: string;
  // The account that owns this trip's row (auth user id), injected by the
  // remote store on read. Absent for local/built-in trips and for a brand-new
  // trip until first saved. Writes route to this owner so a member editing a
  // shared trip updates the owner's row rather than forking a copy of their own.
  owner?: string;
  // Optimistic-concurrency token: the row's monotonic version, injected by the
  // store on read and echoed back on write so a stale save (one whose expected
  // version has moved under it, e.g. a co-editor saved first) is rejected rather
  // than silently clobbering. The server increments it on every update. Absent
  // for a brand-new trip until first saved (its first save creates version 0).
  version?: number;
  id: string;
  name: string;
  participants: Participant[];
  currencies: TripCurrencies;
  days: Day[];
  expenses: ExpenseItem[];
}
