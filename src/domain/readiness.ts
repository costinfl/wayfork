import { exposedMinutes, RAIN_RISK_THRESHOLD, type DayWeather } from "./weather";
import { computeSchedule } from "./schedule";
import { distanceM } from "./poi";
import { fmtDur, fmtTime } from "./time";
import type { ItinerarySlot, StepType, Trip, VariantNode } from "./types";

// What is left before the trip: checks over data the app already has, most
// urgent first, each pointing at the day (and stop) to fix. Hints never count
// towards the header badge; they only appear in the list.

export type Severity = "blocker" | "warning" | "todo" | "hint";
export type ReadinessKind =
  | "checkpoint-missed"
  | "checkpoint-tight"
  | "estimated-place"
  | "no-transport"
  | "empty-day"
  | "rain-walk"
  | "invite";

export interface ReadinessItem {
  kind: ReadinessKind;
  severity: Severity;
  message: string;
  dayIdx: number | null;
  slotId?: string;
}

const ORDER: Severity[] = ["blocker", "warning", "todo", "hint"];
const MOVES: StepType[] = ["walk", "car", "shuttle", "transfer", "bus", "metro", "train", "flight"];
const NEAR_M = 200; // closer than this, nobody needs to "get there"
const LONG_WALK_MIN = 60;

// Does this option say how you get to its stop (any step that moves)?
export const movesThere = (v: VariantNode): boolean => v.microSteps.some((m) => MOVES.includes(m.type));

// A stop that is somewhere else than the one before it, whose chosen option
// only waits there — the plan doesn't say how to get there.
export function needsTransport(prev: ItinerarySlot | undefined, slot: ItinerarySlot, active: VariantNode): boolean {
  return !!prev && distanceM(prev.place, slot.place) > NEAR_M && !movesThere(active);
}

export function tripReadiness(
  trip: Trip,
  activeVariants: Record<string, string>,
  dayStarts: Record<string, number>,
  opts: { weather?: Record<string, DayWeather | null>; suggestInvite?: boolean } = {}
): ReadinessItem[] {
  const items: ReadinessItem[] = [];
  const guesses: { dayIdx: number; slotId: string }[] = [];

  trip.days.forEach((day, dayIdx) => {
    const label = `Day ${dayIdx + 1}`;
    const rows = computeSchedule({ ...day, startTimeMin: dayStarts[day.id] ?? day.startTimeMin }, activeVariants);
    rows.forEach((r, i) => {
      const cp = r.checkpoint;
      if (cp?.status === "red") {
        items.push({
          kind: "checkpoint-missed",
          severity: "blocker",
          message: `${label}: you miss “${cp.label}” at ${fmtTime(cp.timeMin)} by ${fmtDur(-cp.margin)}`,
          dayIdx,
          slotId: r.slot.id,
        });
      } else if (cp?.status === "amber") {
        items.push({
          kind: "checkpoint-tight",
          severity: "warning",
          message: `${label}: only ${fmtDur(cp.margin)} spare before “${cp.label}”`,
          dayIdx,
          slotId: r.slot.id,
        });
      }
      if (r.slot.place.estimated) guesses.push({ dayIdx, slotId: r.slot.id });
      const prev = rows[i - 1]?.slot;
      if (needsTransport(prev, r.slot, r.variant)) {
        items.push({
          kind: "no-transport",
          severity: "warning",
          message: `${label}: how do you get from ${prev!.place.name.split(",")[0]} to ${r.slot.title}?`,
          dayIdx,
          slotId: r.slot.id,
        });
      }
    });
    // Empty: at most one stop, and it doesn't take you anywhere (a travel day
    // with only its journey is not empty).
    if (day.slots.length <= 1 && !(rows[0] && movesThere(rows[0].variant))) {
      items.push({ kind: "empty-day", severity: "todo", message: `${label} has nothing planned yet`, dayIdx });
    }
    const w = opts.weather?.[day.id];
    const walking = rows.reduce((n, r) => n + exposedMinutes(r.variant), 0);
    if (w && w.precipProb >= RAIN_RISK_THRESHOLD && walking >= LONG_WALK_MIN) {
      items.push({
        kind: "rain-walk",
        severity: "hint",
        message: `${label}: rain likely (${w.precipProb}%), ${fmtDur(walking)} of walking`,
        dayIdx,
      });
    }
  });

  if (guesses.length) {
    items.push({
      kind: "estimated-place",
      severity: "warning",
      message:
        guesses.length === 1 ? "1 place is a guess — confirm it" : `${guesses.length} places are guesses — confirm them`,
      dayIdx: guesses[0].dayIdx,
      slotId: guesses[0].slotId,
    });
  }
  if (opts.suggestInvite) {
    items.push({ kind: "invite", severity: "hint", message: "Invite your companions to plan with you", dayIdx: null });
  }
  return items.sort((a, b) => ORDER.indexOf(a.severity) - ORDER.indexOf(b.severity));
}

// What the header badge counts: everything but hints.
export const openCount = (items: ReadinessItem[]): number => items.filter((i) => i.severity !== "hint").length;
