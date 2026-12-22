import { describe, expect, it } from "vitest";
import { portfolioDigest, sanitizeSkuSummary, summarizeSku } from "@/lib/ai/payload";
import { generateDemo } from "@/lib/demo/sampleData";
import { DEFAULT_SETTINGS } from "@/lib/forecast/defaults";
import { forecastPortfolio } from "@/lib/forecast/engine";

describe("AI payload builders", () => {
  const asOf = "2026-12-18";
  const { rows, events } = generateDemo(asOf);
  const portfolio = forecastPortfolio(rows, events, DEFAULT_SETTINGS, {}, asOf);

  it("summarizeSku omits raw sales history and dailyForecast arrays while preserving velocity", () => {
    const summary = summarizeSku(portfolio.skus[0]);
    expect(summary.skuId).toBeTruthy();
    expect(typeof summary.avg7).toBe("number");
    expect(typeof summary.avg30).toBe("number");
    expect("history" in summary).toBe(false);
    expect("dailyForecast" in summary).toBe(false);
  });

  it("sanitizeSkuSummary strips injected raw fields and rejects invalid entries", () => {
    const clean = sanitizeSkuSummary({
      skuId: "SKU-104",
      productName: "Cold Brew Coffee",
      category: "Beverages",
      currentStock: 45,
      leadTimeDays: 5,
      daysOfCover: 3.12,
      suggestedReorderQty: 140,
      risk: "critical",
      projectedDailyDemand: 14.5,
      avg7: 15,
      avg30: 12,
      nextEvent: null,
      history: [{ date: "2026-12-01", unitsSold: 12 }],
    });
    expect(clean).not.toBeNull();
    expect(clean?.daysOfCover).toBe(3.1);
    expect("history" in (clean as Record<string, unknown>)).toBe(false);
    expect(sanitizeSkuSummary({ productName: "Missing ID" })).toBeNull();
  });

  it("portfolioDigest prioritizes critical SKUs, caps at 25, and omits raw rows", () => {
    const reversed = [...portfolio.skus].reverse();
    const digest = portfolioDigest(portfolio.kpis, reversed, events);
    expect(digest.atRisk.length).toBeLessThanOrEqual(25);
    expect(digest.atRisk[0]?.risk).toBe("critical");
    expect(digest.events).toHaveLength(2);
    expect(JSON.stringify(digest)).not.toContain('"history"');
    expect(JSON.stringify(digest)).not.toContain('"dailyForecast"');
  });
});
