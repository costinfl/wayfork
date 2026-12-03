/**
 * @vitest-environment jsdom
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import "../test/setup-dom";
import { SideSheet, useSheet } from "./SideSheet";

const setWidth = (desktop: boolean) =>
  vi.stubGlobal("matchMedia", (q: string) => ({
    matches: desktop,
    media: q,
    addEventListener: () => {},
    removeEventListener: () => {},
  }));
afterEach(() => vi.unstubAllGlobals());

const Probe = () => {
  const { phone, showMap, inset } = useSheet();
  return (
    <div>
      <span>{phone ? "phone" : "desktop"}</span>
      <span data-testid="inset">{inset.bottom}</span>
      <button onClick={showMap}>show on map</button>
    </div>
  );
};

describe("SideSheet", () => {
  it("phones: the planner fills the screen and the map is a full-screen toggle", () => {
    setWidth(false);
    render(
      <SideSheet>
        <Probe />
      </SideSheet>
    );
    const planner = screen.getByRole("complementary", { name: "Trip planner", hidden: true });
    expect(screen.getByText("phone")).toBeInTheDocument();
    expect(planner).toHaveAttribute("aria-hidden", "false");
    expect(screen.getByTestId("inset")).toHaveTextContent("0"); // the map is all or nothing: fit for the full screen
    fireEvent.click(screen.getByRole("button", { name: "🗺 Map" }));
    expect(planner).toHaveAttribute("aria-hidden", "true");
    fireEvent.click(screen.getByRole("button", { name: "☰ Plan" }));
    expect(planner).toHaveAttribute("aria-hidden", "false");
    // The planner can bring the map forward itself ("show on map").
    fireEvent.click(screen.getByRole("button", { name: "show on map" }));
    expect(planner).toHaveAttribute("aria-hidden", "true");
  });

  it("desktop: a side panel that collapses; no map toggle", () => {
    setWidth(true);
    render(
      <SideSheet>
        <Probe />
      </SideSheet>
    );
    expect(screen.getByText("desktop")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "🗺 Map" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Hide planner" }));
    expect(screen.getByRole("button", { name: "⟨ Planner" })).toBeInTheDocument();
  });
});
