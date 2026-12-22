import { describe, expect, it } from "vitest";
import { generateDemo } from "@/lib/demo/sampleData";
import { DEFAULT_SETTINGS } from "@/lib/forecast/defaults";
import { forecastPortfolio } from "@/lib/forecast/engine";

describe("generateDemo", () => {
  const asOf = "2026-12-18";

  it("is deterministic across calls for the same date", () => {
    const first = generateDemo(asOf);
    const second = generateDemo(asOf);
    expect(first).toEqual(second);
  });

  it("generates 16 SKUs across 4 categories, ~75 days, 2 events, and required risk mix", () => {
    const { rows, events } = generateDemo(asOf);
    expect(events).toHaveLength(2);
    expect(events.some((e) => e.expectedImpactMultiplier === 1.35)).toBe(true);
    expect(events.some((e) => e.expectedImpactMultiplier === 1.5 && e.affectedCategories.length === 0)).toBe(true);

    const portfolio = forecastPortfolio(rows, events, DEFAULT_SETTINGS, {}, asOf);
    expect(portfolio.skus).toHaveLength(16);
    expect(portfolio.skus[0].history.length).toBe(75);

    const categories = new Set(portfolio.skus.map((s) => s.category));
    expect([...categories].sort()).toEqual(["Beverages", "Grocery", "Household", "Snacks"]);

    const critical = portfolio.skus.filter((s) => s.risk === "critical");
    const overstock = portfolio.skus.filter((s) => s.risk === "overstock");
    const healthy = portfolio.skus.filter((s) => s.risk === "healthy");
    expect(critical.length).toBeGreaterThanOrEqual(2);
    expect(overstock.length).toBeGreaterThanOrEqual(1);
    expect(healthy.length).toBeGreaterThanOrEqual(5);
  });
});
