// @vitest-environment jsdom
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { I18nProvider } from "@aqar/i18n";

const callApi = vi.hoisted(() => vi.fn());
vi.mock("@aqar/api-client", () => ({ callApi }));

import { CompanyPainsCard } from "./CompanyPainsCard";

const pains = [
  {
    id: "p-1",
    pain: "No website of its own",
    size: 20,
    answer: null,
    howToSpot: "Its website status",
    systemAr: null,
    systemEn: "Site",
    service: { nameAr: "بداية", nameEn: "Start", priceEgp: 12900, unit: null },
    likely: true,
    state: null,
    note: "",
  },
  {
    id: "p-2",
    pain: "Late WhatsApp replies",
    size: 15,
    answer: null,
    howToSpot: "Message at night",
    systemAr: null,
    systemEn: "WhatsApp",
    service: null,
    likely: false,
    state: "confirmed",
    note: "said so",
  },
];

beforeEach(() => {
  callApi
    .mockReset()
    .mockImplementation(async (action: string) =>
      action === "company-pains-get" ? { pains } : {},
    );
});
afterEach(cleanup);

describe("the likely pains of a client", () => {
  it("lists what its record points to and the service to offer, and records the answer", async () => {
    render(
      <I18nProvider initialLocale="en">
        <CompanyPainsCard companyId="c-1" sectorId="hotels" />
      </I18nProvider>,
    );
    expect(await screen.findByText("No website of its own")).toBeTruthy();
    expect(screen.getByText("Its record shows it")).toBeTruthy();
    expect(screen.getByText("Offer: Start · 12,900 EGP")).toBeTruthy();
    expect(screen.getByText("Message at night")).toBeTruthy();
    expect(
      screen.getByRole("link", { name: "Likely pains" }).getAttribute("href"),
    ).toMatch(/\/systems\?market=hotels$/);
    // A confirmed pain with nothing to sell for it does not start a proposal.
    expect(
      screen.queryByRole("link", {
        name: "Make a proposal from the confirmed pains",
      }),
    ).toBeNull();

    fireEvent.click(
      screen.getByRole("combobox", {
        name: "What the client said: No website of its own",
      }),
    );
    fireEvent.click(await screen.findByRole("option", { name: "Confirmed" }));
    await waitFor(() =>
      expect(callApi).toHaveBeenCalledWith("company-pain-set", {
        companyId: "c-1",
        painId: "p-1",
        state: "confirmed",
        note: "",
      }),
    );
    await waitFor(() =>
      expect(screen.queryByText("Its record shows it")).toBeNull(),
    );
    // Once the client confirms a pain we have a service for, the proposal can start from it.
    expect(
      screen
        .getByRole("link", { name: "Make a proposal from the confirmed pains" })
        .getAttribute("href"),
    ).toMatch(/\/proposals\?company=c-1$/);
  });
});
