/**
 * @vitest-environment jsdom
 */
import { describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen } from "@testing-library/react";
import "../test/setup-dom";

const { searchPhotonMock } = vi.hoisted(() => ({ searchPhotonMock: vi.fn() }));
vi.mock("../domain/geocode", async (orig) => ({ ...(await orig<typeof import("../domain/geocode")>()), searchPhoton: searchPhotonMock }));

import { SearchView } from "./ExplorePanel";

const near = { name: "Termini, Rome", lat: 41.9, lon: 12.5 };
const hit = { place: { name: "Colosseum, Rome", lat: 41.89, lon: 12.49 }, title: "Colosseum", detail: "archaeological site · Rome, Italy" };

describe("Explore › Search", () => {
  it("searches near the day and adds a result to it", async () => {
    searchPhotonMock.mockResolvedValue([hit]);
    const onAdd = vi.fn(async () => [] as string[]);
    render(<SearchView near={near} canEdit dayLabel="Day 2" onAdd={onAdd} />);
    expect(screen.getByRole("textbox", { name: "Search places" })).toHaveAttribute("placeholder", expect.stringContaining("near Termini"));
    fireEvent.change(screen.getByRole("textbox", { name: "Search places" }), { target: { value: "colos" } });
    await act(async () => {
      await new Promise((r) => setTimeout(r, 400));
    });
    expect(searchPhotonMock.mock.calls[0].slice(0, 2)).toEqual(["colos", near]);
    expect(screen.getByRole("list", { name: "Search results" })).toHaveTextContent("archaeological site");
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "+ Add to Day 2" })));
    expect(onAdd).toHaveBeenCalledWith({ name: "Colosseum, Rome", lat: 41.89, lon: 12.49, title: "Colosseum" });
    expect(screen.getByText("Added ✓")).toBeInTheDocument();
  });

  it("says when nothing is found; viewers can't add", async () => {
    searchPhotonMock.mockResolvedValue([]);
    render(<SearchView near={null} canEdit={false} dayLabel="Day 1" onAdd={vi.fn()} />);
    fireEvent.change(screen.getByRole("textbox", { name: "Search places" }), { target: { value: "zzzz" } });
    await act(async () => {
      await new Promise((r) => setTimeout(r, 400));
    });
    expect(screen.getByText(/Nothing found/)).toBeInTheDocument();
    searchPhotonMock.mockResolvedValue([hit]);
    fireEvent.change(screen.getByRole("textbox", { name: "Search places" }), { target: { value: "colos" } });
    await act(async () => {
      await new Promise((r) => setTimeout(r, 400));
    });
    expect(screen.queryByRole("button", { name: /Add to/ })).toBeNull();
  });
});
