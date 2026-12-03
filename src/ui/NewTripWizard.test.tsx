/**
 * @vitest-environment jsdom
 */
import { describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen } from "@testing-library/react";
import "../test/setup-dom";
import { NewTripWizard } from "./NewTripWizard";
import type { Place, Trip } from "../domain/types";
import { validateTrip } from "../domain/validate";

const PLACES: Record<string, Place> = {
  buc: { name: "Bucharest, Romania", lat: 44.43, lon: 26.1 },
  rom: { name: "Rome, Lazio, Italy", lat: 41.9, lon: 12.5 },
  flo: { name: "Florence, Tuscany, Italy", lat: 43.77, lon: 11.26 },
};
const search = vi.fn(async (q: string) => Object.values(PLACES).filter((p) => p.name.toLowerCase().startsWith(q.toLowerCase())));

// Type into a place field and pick the (only) suggestion.
const pick = async (label: string, q: string) => {
  fireEvent.change(screen.getByRole("combobox", { name: label }), { target: { value: q } });
  await act(async () => {
    await new Promise((r) => setTimeout(r, 350));
  });
  fireEvent.mouseDown(screen.getByRole("option").querySelector("button")!);
};

const setup = () => {
  const onCreate = vi.fn();
  const onDone = vi.fn();
  const onAiTrip = vi.fn(() => ({}));
  render(<NewTripWizard onCreate={onCreate} onAiTrip={onAiTrip} onDone={onDone} onCancel={vi.fn()} search={search} />);
  return { onCreate, onDone, onAiTrip };
};

describe("NewTripWizard", () => {
  it("where → when & who → a trip with days per destination, travellers and a name", async () => {
    const { onCreate, onDone } = setup();
    fireEvent.click(screen.getByRole("button", { name: "Next" }));
    expect(screen.getByText("Choose where the trip starts.")).toBeInTheDocument();
    await pick("Starting from", "buc");
    await pick("Destination 1", "rom");
    fireEvent.click(screen.getByRole("button", { name: "+ Add a destination" }));
    await pick("Destination 2", "flo");
    // Rome 2 → 3 days, Florence 2 → 1 day; plus the day back = 5.
    fireEvent.click(screen.getAllByRole("button", { name: "More days" })[0]);
    fireEvent.click(screen.getAllByRole("button", { name: "Fewer days" })[1]);
    expect(screen.getByText("5 days in all")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Next" }));

    fireEvent.change(screen.getByLabelText("First day"), { target: { value: "2027-05-01" } });
    fireEvent.change(screen.getByLabelText("Traveller 1"), { target: { value: "Ana" } });
    fireEvent.click(screen.getByRole("button", { name: "+ Add a traveller" }));
    fireEvent.change(screen.getByLabelText("Traveller 2"), { target: { value: "Ioana" } });
    fireEvent.change(screen.getByLabelText("Your currency"), { target: { value: "RON" } });
    expect(screen.getByLabelText("Trip name")).toHaveAttribute("placeholder", "Rome – Florence · May 2027");
    fireEvent.click(screen.getByRole("button", { name: "Create trip" }));

    const trip: Trip = onCreate.mock.calls[0][0];
    expect(trip.days.map((d) => d.date)).toEqual(["2027-05-01", "2027-05-02", "2027-05-03", "2027-05-04", "2027-05-05"]);
    expect(trip.days.map((d) => d.location?.name.split(",")[0])).toEqual(["Rome", "Rome", "Rome", "Florence", "Bucharest"]);
    expect(trip.participants.map((p) => p.name)).toEqual(["Ana", "Ioana"]);
    expect(trip.currencies.home).toBe("RON");
    expect(validateTrip(trip)).toEqual([]);
    expect(onDone).toHaveBeenCalled(); // no AI: straight to the trip
  });

  it("the optional AI step shows the prompt to copy and a box for the answer", async () => {
    const { onCreate, onDone } = setup();
    await pick("Starting from", "buc");
    await pick("Destination 1", "rom");
    fireEvent.click(screen.getByRole("button", { name: "Next" }));
    fireEvent.click(screen.getByRole("checkbox", { name: /Let an AI draft the days/ }));
    expect(screen.getByRole("list", { name: "Steps" })).toHaveTextContent("3. AI draft");
    fireEvent.click(screen.getByRole("button", { name: "Create trip" }));
    expect(onCreate).toHaveBeenCalled(); // the trip exists before the AI
    expect(onDone).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "Copy prompt" })).toBeInTheDocument();
    expect(screen.getByText("Show the prompt").closest("details")).toHaveTextContent("Rome");
    expect(document.getElementById("upload-trip")).not.toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Go to my trip" }));
    expect(onDone).toHaveBeenCalled();
  });
});
