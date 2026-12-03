import { useRef, useState } from "react";
import { RATES_EUR } from "../domain/currency";
import { buildTripPrompt } from "../domain/prompt";
import { scaffoldTrip, tripName, type Place, type PlanInput } from "../domain/scaffold";
import type { Trip } from "../domain/types";
import { PlaceInput, type SearchFn } from "./PlaceInput";
import { C, mono } from "./theme";
import { UploadTrip, type AddTripResult } from "./UploadTrip";

// The one way to start a trip: where (a start and destinations, days at
// each), when and who, then — optionally — let an AI draft the days by
// copying a tailored prompt and pasting its answer back. Creating the trip
// never waits on the AI: it exists, with placeholder days, from step 2 on.

const inputStyle = { border: `1px solid ${C.border}`, background: C.card, color: C.ink };
const CURRENCIES = Object.keys(RATES_EUR);

let rowSeq = 0;
interface DestRow {
  key: string;
  place: Place | null;
  days: number;
}
const newRow = (): DestRow => ({ key: `dest-${rowSeq++}`, place: null, days: 2 });

type Step = "where" | "who" | "ai";

export function NewTripWizard({
  onCreate,
  onAiTrip,
  onDone,
  onCancel,
  search,
}: {
  onCreate: (trip: Trip) => void; // the scaffold is saved and opened
  onAiTrip: (trip: Trip) => AddTripResult; // the AI's version replaces it
  onDone: () => void; // go to the trip (Day 1, Explore)
  onCancel: () => void;
  search?: SearchFn;
}) {
  const [step, setStep] = useState<Step>("where");
  const [start, setStart] = useState<Place | null>(null);
  const [rows, setRows] = useState<DestRow[]>(() => [newRow()]);
  const [returnHome, setReturnHome] = useState(true);
  const [startDate, setStartDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [travellers, setTravellers] = useState<string[]>(["Me"]);
  const [home, setHome] = useState("EUR");
  const [name, setName] = useState("");
  const [wantAi, setWantAi] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [prompt, setPrompt] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const topRef = useRef<HTMLDivElement>(null);

  const dests = rows.map((r) => r.place).filter((p): p is Place => p !== null);
  const totalDays = rows.filter((r) => r.place).reduce((n, r) => n + r.days, 0) + (returnHome ? 1 : 0);
  const autoName = dests.length && startDate ? tripName(dests, startDate) : "";

  const setRow = (key: string, patch: Partial<DestRow>) =>
    setRows((rs) => rs.map((r) => (r.key === key ? { ...r, ...patch } : r)));
  const move = (i: number, dir: -1 | 1) =>
    setRows((rs) => {
      const j = i + dir;
      if (j < 0 || j >= rs.length) return rs;
      const next = [...rs];
      [next[i], next[j]] = [next[j], next[i]];
      return next;
    });

  const toWho = () => {
    setError(null);
    if (!start) return setError("Choose where the trip starts.");
    if (!dests.length) return setError("Add at least one destination.");
    setStep("who");
  };

  const create = () => {
    setError(null);
    if (!startDate) return setError("Choose a start date.");
    const names = travellers.map((t) => t.trim()).filter(Boolean);
    if (!names.length) return setError("Add at least one traveller.");
    const placed = rows.filter((r) => r.place);
    const input: PlanInput = {
      startPoint: start!,
      destinations: placed.map((r) => r.place!),
      daysPer: placed.map((r) => r.days),
      numDays: totalDays,
      returnToStart: returnHome,
      startDate,
      travellers: names,
      currencies: { home, local: "EUR", intl: home === "USD" ? "EUR" : "USD" },
      name,
    };
    try {
      const trip = scaffoldTrip(input);
      onCreate(trip);
      if (wantAi) {
        setPrompt(buildTripPrompt(input, trip));
        setStep("ai");
        topRef.current?.scrollIntoView?.({ behavior: "smooth", block: "start" });
      } else onDone();
    } catch (e) {
      setError((e as Error).message);
    }
  };

  const copy = async () => {
    if (!prompt) return;
    try {
      await navigator.clipboard.writeText(prompt);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      setCopied(false);
    }
  };

  const primary = { background: C.line, color: C.onLine };
  const quiet = { border: `1px solid ${C.border}`, background: C.card, color: C.sub };
  const steps: [Step, string][] = [
    ["where", "Where"],
    ["who", "When & who"],
    ...(wantAi || step === "ai" ? [["ai", "AI draft"] as [Step, string]] : []),
  ];

  return (
    <section
      ref={topRef}
      className="rounded-xl p-4 mb-4"
      style={{ background: C.card, border: `1px solid ${C.line}` }}
      aria-label="New trip"
    >
      <div className="flex items-center gap-2 mb-3">
        <h2 className="font-bold flex-1">New trip</h2>
        <button onClick={onCancel} aria-label="Close new trip" style={{ color: C.sub }}>
          ✕
        </button>
      </div>
      <ol className="flex gap-3 text-xs mb-3" aria-label="Steps">
        {steps.map(([id, label], i) => (
          <li key={id} aria-current={step === id ? "step" : undefined} style={{ color: step === id ? C.line : C.sub, fontWeight: step === id ? 700 : 400 }}>
            {i + 1}. {label}
          </li>
        ))}
      </ol>

      {step === "where" && (
        <>
          <div className="mb-3">
            <PlaceInput label="Starting from" placeholder="e.g. Bucharest" value={start} onChange={setStart} search={search} />
          </div>
          <div className="text-xs font-bold uppercase tracking-wide mb-1" style={{ color: C.sub }}>
            Going to
          </div>
          {rows.map((r, i) => (
            <div key={r.key} className="flex gap-1.5 items-end mb-2 flex-wrap">
              <div className="flex-1 min-w-40">
                <PlaceInput
                  label={`Destination ${i + 1}`}
                  placeholder="e.g. Rome"
                  value={r.place}
                  onChange={(p) => setRow(r.key, { place: p })}
                  search={search}
                />
              </div>
              <div className="flex items-center gap-1 text-xs" style={{ color: C.sub }} role="group" aria-label={`Days in destination ${i + 1}`}>
                <button
                  type="button"
                  onClick={() => setRow(r.key, { days: Math.max(1, r.days - 1) })}
                  aria-label="Fewer days"
                  className="w-7 h-7 rounded"
                  style={quiet}
                >
                  −
                </button>
                <span className="w-14 text-center" style={{ ...mono, color: C.ink }}>
                  {r.days} {r.days === 1 ? "day" : "days"}
                </span>
                <button
                  type="button"
                  onClick={() => setRow(r.key, { days: Math.min(30, r.days + 1) })}
                  aria-label="More days"
                  className="w-7 h-7 rounded"
                  style={quiet}
                >
                  +
                </button>
              </div>
              <div className="flex gap-1">
                <button type="button" onClick={() => move(i, -1)} disabled={i === 0} title="Move up" className="text-xs px-1.5 py-1 rounded" style={{ ...quiet, opacity: i === 0 ? 0.4 : 1 }}>
                  ↑
                </button>
                <button
                  type="button"
                  onClick={() => setRows((rs) => (rs.length > 1 ? rs.filter((x) => x.key !== r.key) : rs))}
                  disabled={rows.length === 1}
                  title="Remove destination"
                  className="text-xs px-1.5 py-1 rounded"
                  style={{ ...quiet, color: C.red, opacity: rows.length === 1 ? 0.4 : 1 }}
                >
                  ✕
                </button>
              </div>
            </div>
          ))}
          <button type="button" onClick={() => setRows((rs) => [...rs, newRow()])} className="text-xs px-2 py-1 rounded mb-3" style={{ ...quiet, color: C.line }}>
            + Add a destination
          </button>
          <label className="text-xs flex items-center gap-1.5 mb-3" style={{ color: C.sub }}>
            <input type="checkbox" checked={returnHome} onChange={(e) => setReturnHome(e.target.checked)} />
            Travel back to {start?.name ?? "the start"} on the last day
          </label>
          <div className="flex items-center gap-2">
            <button type="button" onClick={toWho} className="px-3 py-1.5 rounded-lg text-sm font-semibold" style={primary}>
              Next
            </button>
            {dests.length > 0 && (
              <span className="text-xs" style={{ color: C.sub }}>
                {totalDays} {totalDays === 1 ? "day" : "days"} in all
              </span>
            )}
          </div>
        </>
      )}

      {step === "who" && (
        <>
          <div className="flex gap-2 flex-wrap mb-3">
            <label className="text-xs" style={{ color: C.sub }}>
              First day
              <input type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} className="block rounded px-2 py-1.5 text-sm mt-0.5" style={inputStyle} />
            </label>
            <label className="text-xs" style={{ color: C.sub }}>
              Your currency
              <select value={home} onChange={(e) => setHome(e.target.value)} className="block rounded px-2 py-1.5 text-sm mt-0.5" style={inputStyle}>
                {CURRENCIES.map((c) => (
                  <option key={c}>{c}</option>
                ))}
              </select>
            </label>
          </div>
          <div className="text-xs font-bold uppercase tracking-wide mb-1" style={{ color: C.sub }}>
            Who's travelling
          </div>
          {travellers.map((t, i) => (
            <div key={i} className="flex gap-1.5 mb-1.5">
              <input
                value={t}
                onChange={(e) => setTravellers((ts) => ts.map((x, j) => (j === i ? e.target.value : x)))}
                aria-label={`Traveller ${i + 1}`}
                placeholder="Name"
                className="flex-1 rounded px-2 py-1.5 text-sm"
                style={inputStyle}
              />
              {travellers.length > 1 && (
                <button type="button" onClick={() => setTravellers((ts) => ts.filter((_, j) => j !== i))} title="Remove traveller" className="text-xs px-2 rounded" style={{ ...quiet, color: C.red }}>
                  ✕
                </button>
              )}
            </div>
          ))}
          <button type="button" onClick={() => setTravellers((ts) => [...ts, ""])} className="text-xs px-2 py-1 rounded mb-3" style={{ ...quiet, color: C.line }}>
            + Add a traveller
          </button>
          <label className="text-xs block mb-3" style={{ color: C.sub }}>
            Trip name
            <input value={name} onChange={(e) => setName(e.target.value)} placeholder={autoName} className="w-full rounded px-2 py-1.5 text-sm mt-0.5" style={inputStyle} />
          </label>
          <label className="text-xs flex items-start gap-1.5 mb-3" style={{ color: C.sub }}>
            <input type="checkbox" checked={wantAi} onChange={(e) => setWantAi(e.target.checked)} className="mt-0.5" />
            <span>
              <b style={{ color: C.ink }}>Let an AI draft the days</b> — you'll get a prompt to paste into any AI assistant
              (ChatGPT, Claude…), then paste its answer back here. You can also skip this and add places yourself.
            </span>
          </label>
          <div className="flex gap-2">
            <button type="button" onClick={() => setStep("where")} className="px-3 py-1.5 rounded-lg text-sm font-semibold" style={quiet}>
              Back
            </button>
            <button type="button" onClick={create} className="px-3 py-1.5 rounded-lg text-sm font-semibold" style={primary}>
              Create trip
            </button>
          </div>
        </>
      )}

      {step === "ai" && prompt && (
        <>
          <p className="text-sm mb-2">
            Your trip is created with placeholder days. To have an AI fill them with real flights, stations and places:
          </p>
          <ol className="list-decimal pl-5 text-sm mb-2 space-y-0.5">
            <li>Copy the prompt and paste it into any AI assistant.</li>
            <li>Paste the AI's whole answer in the box below.</li>
          </ol>
          <button
            type="button"
            onClick={copy}
            className="px-3 py-1 rounded-lg text-sm font-semibold mb-2"
            style={{ border: `1px solid ${C.line}`, background: copied ? C.line : C.lineSoft, color: copied ? C.onLine : C.line }}
          >
            {copied ? "Copied ✓" : "Copy prompt"}
          </button>
          <details className="mb-3">
            <summary className="text-xs cursor-pointer" style={{ color: C.sub }}>
              Show the prompt
            </summary>
            <pre className="text-xs rounded-md p-2 overflow-auto mt-1" style={{ background: C.panel, color: C.ink, maxHeight: 220, ...mono, whiteSpace: "pre-wrap" }}>
              {prompt}
            </pre>
          </details>
          <UploadTrip onLoaded={onAiTrip} />
          <button type="button" onClick={onDone} className="px-3 py-1.5 rounded-lg text-sm font-semibold" style={primary}>
            Go to my trip
          </button>
        </>
      )}

      {error && (
        <div className="rounded-md px-3 py-2 mt-3 text-xs" style={{ background: C.redBg, color: C.red }}>
          {error}
        </div>
      )}
    </section>
  );
}
