import type { ScheduleRow } from "./schedule";
import { distanceM } from "./poi";
import type { MicroStep, Place } from "./types";

// "Go" mode: where the plan says you should be right now, and what's next.
// Each step gets its wall-clock window as planned (local minutes since the
// day's midnight, possibly past 1440, clock changes applied where they
// happen) and the same window on the day-start zone's clock, which is what
// "now" is compared against — so a flight that turns the clocks back an hour
// doesn't put the rest of the day an hour off.

export interface GoStep {
  slotId: string;
  slotTitle: string;
  step: MicroStep;
  start: number; // local (as planned)
  end: number;
  shift: number; // clock change before this step, relative to the day's start zone
  // Where this step happens / ends: its own endpoints, else the stop's place.
  from: Place | null;
  to: Place;
}

export function dayTimeline(rows: ScheduleRow[]): GoStep[] {
  const out: GoStep[] = [];
  let prevPlace: Place | null = null;
  for (const r of rows) {
    let cursor = r.start;
    let shift = r.tzOffsetMin;
    for (const step of r.variant.microSteps) {
      const end = cursor + step.durationMin + (step.tzShiftMin ?? 0);
      out.push({
        slotId: r.slot.id,
        slotTitle: r.slot.title,
        step,
        start: cursor,
        end,
        shift,
        from: step.from ?? prevPlace,
        to: step.to ?? r.slot.place,
      });
      prevPlace = step.to ?? prevPlace;
      cursor = end;
      shift += step.tzShiftMin ?? 0;
    }
    prevPlace = r.slot.place;
  }
  return out;
}

export interface GoStatus {
  current: GoStep | null; // the step under way now
  next: GoStep | null; // the one after it (or the first, before the day starts)
  minutesToNext: number | null;
  done: boolean; // the whole day is behind us
}

// The window on the day-start zone's clock (a step's own shift is spread
// over it: it ends where the next one starts).
export const absStart = (s: GoStep) => s.start - s.shift;
const absEnd = (s: GoStep) => s.end - s.shift - (s.step.tzShiftMin ?? 0);

// `now`: minutes on the day-start zone's clock.
export function goStatus(timeline: GoStep[], now: number): GoStatus {
  const i = timeline.findIndex((s) => now >= absStart(s) && now < absEnd(s));
  const current = i >= 0 ? timeline[i] : null;
  const next = i >= 0 ? timeline[i + 1] ?? null : timeline.find((s) => absStart(s) > now) ?? null;
  return {
    current,
    next,
    minutesToNext: next ? absStart(next) - now : null,
    done: !current && !next && timeline.length > 0,
  };
}

// The local date and minutes-since-midnight at `now` in `tz` (else estimated
// from the longitude, 15° per hour).
export function localNow(now: Date, tz: string | null, lon: number): { date: string; minutes: number } {
  if (tz) {
    try {
      const parts = new Intl.DateTimeFormat("en-CA", {
        timeZone: tz,
        hourCycle: "h23",
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
        hour: "2-digit",
        minute: "2-digit",
      }).formatToParts(now);
      const v = (t: string) => parts.find((p) => p.type === t)?.value ?? "00";
      return { date: `${v("year")}-${v("month")}-${v("day")}`, minutes: Number(v("hour")) * 60 + Number(v("minute")) };
    } catch {
      /* unknown zone: fall through */
    }
  }
  const t = new Date(now.getTime() + Math.round(lon / 15) * 3_600_000);
  return { date: t.toISOString().slice(0, 10), minutes: t.getUTCHours() * 60 + t.getUTCMinutes() };
}

// Minutes on the day's own clock: the local time, plus 1440 when it is already
// the day after (a plan running past midnight). `preview` when today is not
// the plan's day — the timeline is then followed at today's time of day.
export function dayClock(dayDate: string, local: { date: string; minutes: number }): { minutes: number; preview: boolean } {
  const days = Math.round((Date.parse(`${local.date}T00:00:00Z`) - Date.parse(`${dayDate}T00:00:00Z`)) / 86_400_000);
  if (days === 0) return { minutes: local.minutes, preview: false };
  if (days === 1 && local.minutes < 360) return { minutes: local.minutes + 1440, preview: false };
  return { minutes: local.minutes, preview: true };
}

// ---- Back on plan --------------------------------------------------------
// With the traveller's position (opt-in) Go notices when they have left the
// plan. Thresholds are first guesses, to tune on a real phone.

export const OFF_ROUTE_M = 500; // this far from where the plan has them…
export const OFF_ROUTE_MIN = 5; // …for this long = off route
export const LATE_MIN = 5; // this long past the next step's start…
export const LATE_M = 200; // …and still this far from it = late
export const EARLY_MIN = 15; // at the next stop this early = ahead (a hint)
const AT_M = 150;
const WALK_M_PER_MIN = 80; // ~4.8 km/h
const MOVES = ["walk", "car", "shuttle", "transfer", "bus", "metro", "train", "flight"];

type LatLon = { lat: number; lon: number };

// Metres from p to the segment a–b (flat-earth: fine at city scale).
function toSegment(p: LatLon, a: LatLon, b: LatLon): number {
  const k = Math.cos((p.lat * Math.PI) / 180);
  const [ax, ay, bx, by, px, py] = [a.lon * k, a.lat, b.lon * k, b.lat, p.lon * k, p.lat];
  const dx = bx - ax;
  const dy = by - ay;
  const t = dx || dy ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy))) : 0;
  return distanceM(p, { lat: ay + t * dy, lon: (ax + t * dx) / k });
}

// How far the traveller is from where a step happens: its drawn route, else
// the straight line between its ends, else its destination.
export function distanceToStep(me: LatLon, s: GoStep): number {
  const line = s.step.geometry && s.step.geometry.length >= 2 ? s.step.geometry.map(([lat, lon]) => ({ lat, lon })) : s.from ? [s.from, s.to] : [s.to];
  if (line.length === 1) return distanceM(me, line[0]);
  let best = Infinity;
  for (let i = 1; i < line.length; i++) best = Math.min(best, toSegment(me, line[i - 1], line[i]));
  return best;
}

// Where the next step starts (or, with none, where the current one ends).
export const nextPlace = (status: GoStatus): Place | null => status.next?.from ?? status.next?.to ?? status.current?.to ?? null;

// Away from the plan right now: far from the step under way and from where
// the next one starts.
export function isOffRoute(me: LatLon, status: GoStatus): boolean {
  if (!status.current && !status.next) return false;
  const fromCurrent = status.current ? distanceToStep(me, status.current) : Infinity;
  const target = nextPlace(status);
  const fromNext = target ? distanceM(me, target) : Infinity;
  return fromCurrent > OFF_ROUTE_M && fromNext > OFF_ROUTE_M;
}

// Minutes to get back from `m` metres away: on foot up to 2 km, beyond that
// by taxi or transit (~25 km/h door to door, plus 10 minutes to get going).
export const travelMinutes = (m: number): number =>
  m <= 2000 ? Math.ceil((m * 1.3) / WALK_M_PER_MIN) : Math.ceil(10 + (m * 1.3) / 416);

export type Deviation =
  | { kind: "off-route" | "late"; target: Place; awayM: number; delayMin: number }
  | { kind: "ahead"; target: Place; earlyMin: number };

// What Go should say about the plan. `now` is on the day-start clock (as
// goStatus takes it); `offSince` = when the traveller was first seen off
// route (null = on route), so a short detour doesn't raise the card.
export function planDeviation(status: GoStatus, me: LatLon, now: number, offSince: number | null): Deviation | null {
  // Where the plan wants them, and from when: the place of a stay under way
  // (waiting, visiting), else where the next step starts.
  const staying = status.current && !MOVES.includes(status.current.step.type) ? status.current : null;
  const target = staying ? staying.to : nextPlace(status);
  const dueAt = staying ? absStart(staying) : status.next ? absStart(status.next) : null;
  if (!target) return null;
  const awayM = Math.round(distanceM(me, target));
  const delayMin = dueAt === null ? 0 : Math.max(0, now + travelMinutes(awayM) - dueAt);
  if (dueAt !== null && now >= dueAt + LATE_MIN && awayM > LATE_M) return { kind: "late", target, awayM, delayMin };
  if (offSince !== null && now - offSince >= OFF_ROUTE_MIN && isOffRoute(me, status)) {
    return { kind: "off-route", target, awayM, delayMin };
  }
  if (!status.current && dueAt !== null && awayM <= AT_M && dueAt - now > EARLY_MIN) {
    return { kind: "ahead", target, earlyMin: dueAt - now };
  }
  return null;
}
