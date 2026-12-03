import { useCallback, useState } from "react";
import { searchPhoton, searchPlaces } from "../domain/geocode";
import { starterSlot } from "../domain/mutate";
import { fmtTime } from "../domain/time";
import type { Checkpoint, ItinerarySlot, Place, Trip } from "../domain/types";
import { PlaceInput } from "./PlaceInput";
import { C, mono } from "./theme";

const inputStyle = { border: `1px solid ${C.border}`, background: C.card, color: C.ink };

// Add/edit form for a slot's title and checkpoint. New slots are created with
// one starter variant so the schema invariant (>= 1 variant) always holds.
export function SlotForm({
  trip,
  initial,
  suggestedPlace = null,
  onSave,
  onCancel,
}: {
  trip: Trip;
  initial: ItinerarySlot | null;
  // Pre-filled place for a new slot (an `estimated` guess, e.g. guessPlace).
  suggestedPlace?: Place | null;
  onSave: (slot: ItinerarySlot) => string[];
  onCancel: () => void;
}) {
  const cp = initial?.checkpoint ?? null;
  const [title, setTitle] = useState(initial?.title ?? "");
  const [hasCheckpoint, setHasCheckpoint] = useState(cp !== null);
  const [cpLabel, setCpLabel] = useState(cp?.label ?? "");
  const [cpTime, setCpTime] = useState(cp ? fmtTime(cp.timeMin) : "12:00");
  const [cpBuffer, setCpBuffer] = useState(cp ? String(cp.bufferMin) : "15");
  const [cpOpens, setCpOpens] = useState(cp?.opensMin != null ? fmtTime(cp.opensMin) : "");
  const [place, setPlace] = useState<Place | null>(initial?.place ?? suggestedPlace);
  const [errors, setErrors] = useState<string[]>([]);
  const [hours, setHours] = useState(initial?.openingHours ?? "");
  // Find POIs ("Colosseum"), streets and towns near the trip (Photon); fall
  // back to the city-level search when Photon has nothing or is down.
  const near = initial?.place ?? suggestedPlace ?? trip.days[0]?.slots[0]?.place ?? null;
  const search = useCallback(
    async (q: string) => {
      const hits = await searchPhoton(q, near);
      return hits.length ? hits.map((h) => h.place) : searchPlaces(q);
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [near?.lat, near?.lon]
  );

  const submit = () => {
    const pre: string[] = [];
    if (!title.trim()) pre.push("title must not be empty");
    let checkpoint: Checkpoint | null = null;
    if (hasCheckpoint) {
      const [h, m] = cpTime.split(":").map(Number);
      const bufferMin = parseInt(cpBuffer, 10);
      if (!cpLabel.trim()) pre.push("checkpoint label must not be empty");
      if (Number.isNaN(h) || Number.isNaN(m)) pre.push("checkpoint time is invalid");
      if (!Number.isFinite(bufferMin) || bufferMin < 0)
        pre.push("checkpoint buffer must be a non-negative number of minutes");
      let opensMin: number | null = null;
      if (cpOpens.trim()) {
        const [oh, om] = cpOpens.split(":").map(Number);
        if (Number.isNaN(oh) || Number.isNaN(om)) pre.push("opening time is invalid");
        else opensMin = oh * 60 + om;
      }
      checkpoint = { label: cpLabel.trim(), timeMin: (h || 0) * 60 + (m || 0), bufferMin, opensMin };
    }
    if (!place) pre.push("pick a place — every stop is on the map");
    if (pre.length || !place) {
      setErrors(pre);
      return;
    }
    const base: ItinerarySlot = initial
      ? { ...initial, title: title.trim(), checkpoint }
      : { ...starterSlot(trip.currencies.local, place, title.trim()), checkpoint };
    const slot: ItinerarySlot = { ...base, place, openingHours: hours.trim() || undefined };
    setErrors(onSave(slot));
  };

  return (
    <div className="rounded-lg p-3 my-2" style={{ background: C.panel }}>
      <label className="text-xs block mb-2" style={{ color: C.sub }}>
        Stop title
        <input
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="e.g. Hotel → Airport"
          className="w-full rounded px-2 py-1.5 text-sm mt-0.5"
          style={inputStyle}
        />
      </label>
      <div className="mb-2">
        <PlaceInput
          label={place?.estimated ? "Location on map (estimated — confirm)" : "Location on map"}
          placeholder="search a place, sight or address…"
          value={place}
          onChange={setPlace}
          search={search}
        />
      </div>
      <label className="text-xs block mb-2" style={{ color: C.sub }}>
        Opening hours <span style={{ color: C.ghost }}>(optional, e.g. Mo-Sa 09:00-19:00; Su off)</span>
        <input
          value={hours}
          onChange={(e) => setHours(e.target.value)}
          placeholder="Mo-Su 09:00-18:00"
          className="w-full rounded px-2 py-1.5 text-sm mt-0.5"
          style={inputStyle}
        />
      </label>
      <label className="text-xs flex items-center gap-2 mb-2" style={{ color: C.sub }}>
        <input
          type="checkbox"
          checked={hasCheckpoint}
          onChange={(e) => setHasCheckpoint(e.target.checked)}
        />
        Hard checkpoint (boarding, timed entry, departure…)
      </label>
      {hasCheckpoint && (
        <div className="flex gap-2 flex-wrap mb-2">
          <label className="text-xs flex-1 min-w-40" style={{ color: C.sub }}>
            Label
            <input
              value={cpLabel}
              onChange={(e) => setCpLabel(e.target.value)}
              placeholder="e.g. Boarding starts 10:00"
              className="w-full rounded px-2 py-1.5 text-sm mt-0.5"
              style={inputStyle}
            />
          </label>
          <label className="text-xs" style={{ color: C.sub }}>
            Opens <span style={{ opacity: 0.6 }}>(optional)</span>
            <input
              type="time"
              value={cpOpens}
              onChange={(e) => setCpOpens(e.target.value)}
              className="block rounded px-2 py-1.5 text-sm mt-0.5"
              style={{ ...inputStyle, ...mono }}
            />
          </label>
          <label className="text-xs" style={{ color: C.sub }}>
            {cpOpens.trim() ? "Closes" : "By"}
            <input
              type="time"
              value={cpTime}
              onChange={(e) => setCpTime(e.target.value)}
              className="block rounded px-2 py-1.5 text-sm mt-0.5"
              style={{ ...inputStyle, ...mono }}
            />
          </label>
          <label className="text-xs" style={{ color: C.sub }}>
            Buffer (min)
            <input
              value={cpBuffer}
              onChange={(e) => setCpBuffer(e.target.value)}
              inputMode="numeric"
              className="w-20 block rounded px-2 py-1.5 text-sm mt-0.5"
              style={{ ...inputStyle, ...mono }}
            />
          </label>
        </div>
      )}
      {errors.length > 0 && (
        <div className="rounded-md px-3 py-2 mb-2 text-xs" style={{ background: C.redBg, color: C.red }}>
          {errors.map((e, i) => (
            <div key={i}>• {e}</div>
          ))}
        </div>
      )}
      <div className="flex gap-2">
        <button
          onClick={submit}
          className="px-3 py-1.5 rounded-lg text-sm font-semibold"
          style={{ background: C.line, color: C.onLine }}
        >
          {initial ? "Save stop" : "Add stop"}
        </button>
        <button
          onClick={onCancel}
          className="px-3 py-1.5 rounded-lg text-sm font-semibold"
          style={{ border: `1px solid ${C.border}`, background: C.card, color: C.sub }}
        >
          Cancel
        </button>
      </div>
    </div>
  );
}
