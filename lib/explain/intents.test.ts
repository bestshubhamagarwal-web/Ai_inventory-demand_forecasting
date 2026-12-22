import { describe, expect, it } from "vitest";
import { generateDemo } from "@/lib/demo/sampleData";
import { answerLocally } from "@/lib/explain/intents";
import { DEFAULT_SETTINGS } from "@/lib/forecast/defaults";
import { forecastPortfolio } from "@/lib/forecast/engine";

describe("answerLocally copilot intents", () => {
  const asOf = "2026-12-18";
  const { rows, events } = generateDemo(asOf);
  const portfolio = forecastPortfolio(rows, events, DEFAULT_SETTINGS, {}, asOf);

  it("answers lead-time what-if by re-running the engine without mutating live rows", () => {
    const beforeLeadTimes = rows.map((r) => r.leadTimeDays);
    const result = answerLocally(
      "What happens if supplier lead time increases by 2 days?",
      {
        rows,
        events,
        settings: DEFAULT_SETTINGS,
        approvals: {},
        asOf,
        skus: portfolio.skus,
      },
    );

    expect(result).not.toBeNull();
    expect(result!.text).toContain("increases by 2 days");
    expect(result!.text).toContain("live plan has not been changed");
    expect(result!.action?.type).toBe("leadTimeDelta");
    expect(result!.action?.extraDays).toBe(2);
    // Live input rows must remain completely untouched
    expect(rows.map((r) => r.leadTimeDays)).toEqual(beforeLeadTimes);
  });

  it("answers category risk questions ordered by days of cover", () => {
    const result = answerLocally("Which snacks are most at risk next week?", {
      rows,
      events,
      settings: DEFAULT_SETTINGS,
      approvals: {},
      asOf,
      skus: portfolio.skus,
    });

    expect(result).not.toBeNull();
    expect(result!.text).toContain("snacks");
    expect(result!.text).toContain("Tortilla Chips");
  });

  it("resolves single-SKU status questions against a named SKU or open detail drawer SKU", () => {
    const named = answerLocally("Why should I reorder Cold Brew Coffee?", {
      rows,
      events,
      settings: DEFAULT_SETTINGS,
      approvals: {},
      asOf,
      skus: portfolio.skus,
    });
    expect(named?.text).toContain("Cold Brew Coffee");

    const openRow = answerLocally("Why reorder this item?", {
      rows,
      events,
      settings: DEFAULT_SETTINGS,
      approvals: {},
      asOf,
      skus: portfolio.skus,
      activeSkuId: "SKU-104",
    });
    expect(openRow?.text).toContain("Cold Brew Coffee");
  });

  it("supports single-SKU lead-time what-if and lead-time decreases without mutating live rows", () => {
    const beforeLeadTimes = rows.map((r) => r.leadTimeDays);
    const single = answerLocally("What if Cold Brew Coffee lead time increases by 2 days?", {
      rows,
      events,
      settings: DEFAULT_SETTINGS,
      approvals: {},
      asOf,
      skus: portfolio.skus,
    });
    expect(single).not.toBeNull();
    expect(single!.text).toContain("Cold Brew Coffee");
    expect(single!.action?.skuId).toBe("SKU-104");
    expect(single!.action?.extraDays).toBe(2);

    const decreased = answerLocally("What if supplier lead time decreases by 2 days?", {
      rows,
      events,
      settings: DEFAULT_SETTINGS,
      approvals: {},
      asOf,
      skus: portfolio.skus,
    });
    expect(decreased).not.toBeNull();
    expect(decreased!.text).toContain("decreases by 2 days");
    expect(decreased!.action?.extraDays).toBe(-2);
    expect(rows.map((r) => r.leadTimeDays)).toEqual(beforeLeadTimes);
  });

  it("resolves named SKU risk questions to that SKU rather than the store-wide list", () => {
    const result = answerLocally("Is Cold Brew Coffee at risk?", {
      rows,
      events,
      settings: DEFAULT_SETTINGS,
      approvals: {},
      asOf,
      skus: portfolio.skus,
    });
    expect(result).not.toBeNull();
    expect(result!.text).toContain("Cold Brew Coffee");
    expect(result!.text).toContain("SKU-104");
  });

  it("returns null for unmatched free-form questions so they can route to /api/chat", () => {
    const result = answerLocally("Write a short email to our distributor about Friday delivery", {
      rows,
      events,
      settings: DEFAULT_SETTINGS,
      approvals: {},
      asOf,
      skus: portfolio.skus,
    });
    expect(result).toBeNull();

    const emailWithSku = answerLocally("Write an email to our supplier about Cold Brew Coffee", {
      rows,
      events,
      settings: DEFAULT_SETTINGS,
      approvals: {},
      asOf,
      skus: portfolio.skus,
    });
    expect(emailWithSku).toBeNull();
  });
});
