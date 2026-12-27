// @vitest-environment jsdom
import {
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { I18nProvider } from "@aqar/i18n";

const callApi = vi.hoisted(() => vi.fn());
vi.mock("@aqar/api-client", () => ({ callApi, fetchScopeOptions: vi.fn() }));

import { setScope } from "@aqar/ui/shell/scope";
import { SystemsMapView } from "./SystemsMapView";

const map = {
  systems: [
    {
      id: "s-site",
      code: "site",
      nameAr: "موقع الفندق",
      nameEn: "Hotel website",
      category: "direct_sales",
      summary: "Rooms and prices",
      stance: "build",
      service: {
        kind: "plan",
        id: "start",
        nameAr: "بداية",
        nameEn: "Start",
        priceEgp: 12900,
        unit: null,
      },
      competitors: 10,
    },
    {
      id: "s-file",
      code: "file",
      nameAr: "ملف النزلاء",
      nameEn: "Guest file",
      category: "compliance",
      summary: "",
      stance: "later",
      service: null,
      competitors: null,
    },
  ],
  pains: [
    {
      id: "p-1",
      systemId: "s-site",
      pain: "No website of its own",
      impact: 5,
      spread: 4,
      size: 20,
      cost: null,
      answer: "A site in two languages",
      howToSpot: "Its website status",
      clients: 627,
      confirmed: 2,
      denied: 1,
      answeredSpread: 4,
      answeredSize: 20,
      ideaId: null,
    },
    {
      id: "p-2",
      systemId: null,
      pain: "Nobody trusts local sites",
      impact: 3,
      spread: 2,
      size: 6,
      cost: null,
      answer: null,
      howToSpot: null,
      clients: null,
      confirmed: 0,
      denied: 0,
      answeredSpread: null,
      answeredSize: null,
      ideaId: null,
    },
  ],
  needs: [{ id: "n-1", systemId: "s-site", need: "Arabic first", gap: null }],
  updates: [
    {
      id: "u-1",
      systemId: null,
      kind: "law",
      title: "Holiday homes need a licence",
      effect: "Ask first",
      effectiveOn: null,
      deadlineOn: "2027-07-01",
      sourceUrl: "https://example.com/law",
      sourceName: "Ministry",
    },
  ],
  clients: 1114,
  competitorsReviewed: 17,
};

beforeEach(() => {
  callApi.mockReset().mockResolvedValue(map);
});
afterEach(() => {
  cleanup();
  setScope({ market: "", place: "" });
});
const open = () =>
  render(
    <I18nProvider initialLocale="en">
      <SystemsMapView />
    </I18nProvider>,
  );

describe("the systems map", () => {
  it("asks for a market before it reads anything", () => {
    open();
    expect(
      screen.getByText("Choose a market in the header to see its systems."),
    ).toBeTruthy();
    expect(callApi).not.toHaveBeenCalled();
  });

  it("shows each system with its service, its competitors and the pains it answers", async () => {
    setScope({ market: "hotels", place: "eg" });
    open();
    const site = (
      await screen.findByRole("heading", { name: "Hotel website" })
    ).closest("section") as HTMLElement;
    expect(callApi).toHaveBeenCalledWith("market-systems-map", {
      market: "hotels",
      place: "eg",
    });
    expect(
      within(site).getByText(/Our service: Start · 12,900 EGP/),
    ).toBeTruthy();
    expect(
      within(site).getByText(/Offered by 10 of 17 competitors reviewed/),
    ).toBeTruthy();
    expect(within(site).getByText("Size 20 of 25")).toBeTruthy();
    expect(
      within(site)
        .getByRole("link", { name: "627 clients show it" })
        .getAttribute("href"),
    ).toMatch(/\/prospects\?market=hotels&place=eg$/);
    expect(within(site).getByText("Confirmed by 2, denied by 1")).toBeTruthy();
    expect(within(site).getByText("Clients say 20 of 25")).toBeTruthy();
    // A pain we already sell for does not become an idea.
    expect(
      within(site).queryByRole("button", { name: "Turn into an idea" }),
    ).toBeNull();
    expect(
      screen.getByText(/Not sold yet · No competitor capability matches it/),
    ).toBeTruthy();
    expect(screen.getByText("Nobody trusts local sites")).toBeTruthy();
    expect(
      screen.getByRole("link", { name: "Ministry" }).getAttribute("href"),
    ).toBe("https://example.com/law");
    expect(screen.getByText(/Deadline/).textContent).toBe(
      "Deadline: 1 Jul 2027",
    );
  });

  it("narrows the systems to the decision chosen", async () => {
    setScope({ market: "hotels", place: "" });
    open();
    await screen.findByRole("heading", { name: "Hotel website" });
    fireEvent.click(screen.getByRole("combobox", { name: "Our decision" }));
    fireEvent.click(await screen.findByRole("option", { name: "Later" }));
    expect(screen.queryByRole("heading", { name: "Hotel website" })).toBeNull();
    expect(screen.getByRole("heading", { name: "Guest file" })).toBeTruthy();
  });

  it("turns a pain nothing of ours answers into one idea and links to it", async () => {
    setScope({ market: "hotels", place: "" });
    callApi.mockImplementation(async (action: string) =>
      action === "pain-idea" ? { ideaId: "idea-9", created: true } : map,
    );
    open();
    const make = await screen.findByRole("button", {
      name: "Turn into an idea",
    });
    fireEvent.click(make);
    const link = await screen.findByRole("link", { name: "Open its idea" });
    expect(callApi).toHaveBeenCalledWith("pain-idea", { painId: "p-2" });
    expect(link.getAttribute("href")).toMatch(/\/ideas\/idea-9$/);
    expect(
      screen.queryByRole("button", { name: "Turn into an idea" }),
    ).toBeNull();
  });

  it("says so when the idea could not be made", async () => {
    setScope({ market: "hotels", place: "" });
    callApi.mockImplementation(async (action: string) => {
      if (action === "pain-idea") throw new Error("down");
      return map;
    });
    open();
    fireEvent.click(
      await screen.findByRole("button", { name: "Turn into an idea" }),
    );
    expect((await screen.findByRole("alert")).textContent).toBe(
      "The idea was not made. Try again.",
    );
  });
});
