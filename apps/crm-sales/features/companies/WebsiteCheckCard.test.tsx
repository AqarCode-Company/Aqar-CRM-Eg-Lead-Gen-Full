// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { I18nProvider } from "@aqar/i18n";

const callApi = vi.hoisted(() => vi.fn());
vi.mock("@aqar/api-client", () => ({ callApi }));

import { WebsiteCheckCard } from "./WebsiteCheckCard";

const show = (website: string | null, locale: "en" | "ar" = "en") =>
  render(
    <I18nProvider initialLocale={locale}>
      <WebsiteCheckCard companyId="c-1" website={website} />
    </I18nProvider>,
  );

describe("the website check card", () => {
  beforeEach(() => {
    callApi.mockReset();
  });
  afterEach(cleanup);

  it("asks for a website before it can check one", () => {
    show(null);
    expect(screen.getByText("Add the website to the record first.")).toBeTruthy();
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("checks on request, shows the score, the problems by area and the fixes in order", async () => {
    callApi.mockResolvedValue({
      url: "http://old.example/",
      finalUrl: "http://old.example/",
      checkedAt: "2026-12-29T00:00:00Z",
      reachable: true,
      status: 200,
      loadMs: 4200,
      score: 30,
      findings: [
        { key: "reachable", area: "errors", ok: true },
        { key: "https", area: "errors", ok: false },
        { key: "mobile", area: "design", ok: false },
        { key: "booking", area: "sales", ok: false },
        { key: "fresh", area: "design", ok: null },
      ],
      fixes: ["booking", "mobile", "https"],
    });
    show("old.example");
    fireEvent.click(screen.getByRole("button", { name: "Check the website" }));
    await waitFor(() => expect(screen.getByText("30 of 100")).toBeTruthy());
    expect(callApi).toHaveBeenCalledWith("website-check", { companyId: "c-1" });
    expect(screen.getByRole("progressbar", { name: "Design and safety score" })).toBeTruthy();
    expect(screen.getByText("No secure lock (https)")).toBeTruthy();
    expect(screen.getByText("Not built for phones")).toBeTruthy();
    expect(screen.queryByText("Not updated for years")).toBeNull();
    const fixes = screen.getAllByRole("listitem").map((item) => item.textContent);
    expect(fixes.slice(-3)).toEqual([
      "A booking engine, so guests book without commission",
      "A responsive design that works on any phone",
      "An SSL certificate and a redirect to https",
    ]);
    expect(screen.getByRole("button", { name: "Check again" })).toBeTruthy();
  });

  it("says a private address was not opened, in Arabic too", async () => {
    callApi.mockResolvedValue({ url: "x", finalUrl: null, checkedAt: "", reachable: false, status: null, loadMs: null, score: 0, findings: [], fixes: [], error: "not_public" });
    show("http://10.0.0.1", "ar");
    fireEvent.click(screen.getByRole("button", { name: "افحص الموقع" }));
    await waitFor(() => expect(screen.getByText("العنوان ده مش موقع عام، فمااتفتحش.")).toBeTruthy());
  });

  it("shows a failed check as an alert and keeps the button", async () => {
    callApi.mockRejectedValue(new Error("boom"));
    show("old.example");
    fireEvent.click(screen.getByRole("button", { name: "Check the website" }));
    await waitFor(() => expect(screen.getByRole("alert")).toBeTruthy());
    expect(screen.getByRole("button", { name: "Check the website" })).toBeTruthy();
  });
});
