import { describe, expect, it } from "vitest";
import { addDays } from "@/lib/forecast/dates";
import { DEFAULT_SETTINGS } from "@/lib/forecast/defaults";
import { forecastPortfolio } from "@/lib/forecast/engine";
import type { DemandEvent, SalesRow } from "@/lib/types";

function makeSeries(
  skuId: string,
  productName: string,
  category: string,
  unitsPerDay: number,
  currentStock: number,
  leadTimeDays: number,
  unitCost: number | null,
  asOf: string,
  days = 30,
): SalesRow[] {
  const rows: SalesRow[] = [];
  for (let i = days; i >= 1; i -= 1) {
    rows.push({
      date: addDays(asOf, -i),
      skuId,
      productName,
      category,
      unitsSold: unitsPerDay,
      currentStock,
      leadTimeDays,
      unitCost,
    });
  }
  return rows;
}

describe("forecastPortfolio", () => {
  const asOf = "2026-12-18";

  it("pins the Cold Brew acceptance fixture (stock 45, lead time 5, exam multiplier -> critical + non-zero reorder)", () => {
    const rows = makeSeries("SKU-104", "Cold Brew Coffee", "Beverages", 12, 45, 5, 2.4, asOf, 60);
    const events: DemandEvent[] = [
      {
        id: "exam",
        startDate: addDays(asOf, 2),
        endDate: addDays(asOf, 8),
        eventName: "Local University Exam Cycle",
        eventType: "exam",
        expectedImpactMultiplier: 1.35,
        affectedCategories: ["Beverages", "Snacks"],
      },
    ];

    const result = forecastPortfolio(rows, events, DEFAULT_SETTINGS, {}, asOf);
    const sku = result.skus[0];
    expect(sku.risk).toBe("critical");
    expect(sku.daysOfCover).toBeLessThanOrEqual(5);
    expect(sku.suggestedReorderQty).toBeGreaterThan(0);
    expect(sku.stockoutDate).not.toBeNull();
    expect(sku.dailyForecast).toHaveLength(14);
    expect(sku.dailyForecast.some((d) => d.events.includes("Local University Exam Cycle"))).toBe(true);
  });

  it("classifies critical, warning, healthy, overstock, and zero-demand SKUs in precedence order", () => {
    const rows: SalesRow[] = [
      // Critical: 10/day, stock 30 -> 3 days cover <= lead time 5
      ...makeSeries("CRIT", "Critical Item", "Grocery", 10, 30, 5, 2, asOf),
      // Warning: 10/day, stock 70 -> 7 days cover <= lead time 5 + 3
      ...makeSeries("WARN", "Warning Item", "Grocery", 10, 70, 5, null, asOf),
      // Healthy: 10/day, stock 200 -> 20 days cover
      ...makeSeries("HLTH", "Healthy Item", "Grocery", 10, 200, 5, 3, asOf),
      // Overstock by high cover: 10/day, stock 650 -> 65 days cover >= 60
      ...makeSeries("OVER", "Overstock Item", "Grocery", 10, 650, 5, 4, asOf),
      // Overstock by zero demand + positive stock
      ...makeSeries("ZERO-STK", "Dead Stock", "Household", 0, 15, 5, 5, asOf),
      // Healthy by zero demand + zero stock
      ...makeSeries("ZERO-ALL", "Inactive SKU", "Household", 0, 0, 5, 5, asOf),
    ];

    const result = forecastPortfolio(rows, [], DEFAULT_SETTINGS, {}, asOf);
    const byId = Object.fromEntries(result.skus.map((s) => [s.skuId, s]));

    expect(byId["CRIT"].risk).toBe("critical");
    expect(byId["WARN"].risk).toBe("warning");
    expect(byId["HLTH"].risk).toBe("healthy");
    expect(byId["OVER"].risk).toBe("overstock");
    expect(byId["ZERO-STK"].risk).toBe("overstock");
    expect(byId["ZERO-STK"].daysOfCover).toBe(Number.POSITIVE_INFINITY);
    expect(byId["ZERO-STK"].stockoutDate).toBeNull();
    expect(byId["ZERO-STK"].suggestedReorderQty).toBe(0);
    expect(byId["ZERO-ALL"].risk).toBe("healthy");

    // Default sort puts critical first, then warning, then healthy, then overstock
    expect(result.skus.map((s) => s.skuId).slice(0, 2)).toEqual(["CRIT", "WARN"]);

    // KPI rollups: 2 at-risk SKUs, 1 missing cost for lost revenue (WARN)
    expect(result.kpis.skusAtRisk).toBe(2);
    expect(result.kpis.lostRevenueMissingCost).toBe(1);
    // CRIT unitsAtRisk = max(0, 10*5 - 30) = 20 * $2 = $40
    expect(result.kpis.lostRevenueAtCost).toBeCloseTo(40, 2);
  });

  it("computes safety stock, ceils fractional reorder need once, floors at 0, and preserves approvals", () => {
    // 1.5 units/day average over 30 days (alternating 1 and 2)
    const rows: SalesRow[] = [];
    for (let i = 30; i >= 1; i -= 1) {
      rows.push({
        date: addDays(asOf, -i),
        skuId: "FRAC",
        productName: "Fractional SKU",
        category: "Snacks",
        unitsSold: i % 2 === 0 ? 2 : 1,
        currentStock: 10,
        leadTimeDays: 4,
        unitCost: 10,
      });
    }

    const result = forecastPortfolio(rows, [], DEFAULT_SETTINGS, { FRAC: 0 }, asOf);
    const sku = result.skus[0];
    // projected = 1.5, safetyStock = ceil(1.5 * 3) = 5
    // grossNeed = 1.5 * (4 + 14) + 5 = 27 + 5 = 32; reorder = max(0, ceil(32 - 10)) = 22
    expect(sku.safetyStock).toBe(5);
    expect(sku.suggestedReorderQty).toBe(22);
    // Explicit 0 approval preserved and drives capitalRequired to 0
    expect(sku.approvedReorderQty).toBe(0);
    expect(result.kpis.capitalRequired).toBe(0);
  });

  it("dilutes short event spikes over planning horizon and lowers demand on post-event drop (<1)", () => {
    const rows = makeSeries("DROP", "Seasonal Drink", "Beverages", 10, 50, 4, 2, asOf);
    const baseline = forecastPortfolio(rows, [], DEFAULT_SETTINGS, {}, asOf).skus[0];
    const dropEvent: DemandEvent[] = [
      {
        id: "lull",
        startDate: addDays(asOf, 1),
        endDate: addDays(asOf, 10),
        eventName: "Post-Exam Lull",
        eventType: "seasonal",
        expectedImpactMultiplier: 0.6,
        affectedCategories: ["Beverages"],
      },
    ];
    const lowered = forecastPortfolio(rows, dropEvent, DEFAULT_SETTINGS, {}, asOf).skus[0];
    expect(lowered.projectedDailyDemand).toBeLessThan(baseline.projectedDailyDemand);
    expect(lowered.suggestedReorderQty).toBeLessThan(baseline.suggestedReorderQty);
  });

  it("handles single-day history, zero stock with positive demand, zero safety stock, and stale last-sale dates", () => {
    const staleSingleDay: SalesRow[] = [
      {
        date: "2026-12-05", // 13 days before asOf; must NOT back-fill Dec 6..17 as zeros
        skuId: "SINGLE",
        productName: "New Launch Soda",
        category: "Beverages",
        unitsSold: 10,
        currentStock: 0,
        leadTimeDays: 4,
        unitCost: 1.5,
      },
    ];

    const settingsNoSafety = { ...DEFAULT_SETTINGS, safetyStockDays: 0 };
    const [sku] = forecastPortfolio(staleSingleDay, [], settingsNoSafety, {}, asOf).skus;

    expect(sku.history).toEqual([{ date: "2026-12-05", unitsSold: 10 }]);
    expect(sku.avg7).toBe(10);
    expect(sku.avg30).toBe(10);
    expect(sku.projectedDailyDemand).toBe(10);
    expect(sku.daysOfCover).toBe(0);
    expect(sku.stockoutDate).toBe(asOf);
    expect(sku.risk).toBe("critical");
    expect(sku.safetyStock).toBe(0);
    // grossNeed = 10 * (4 + 14) + 0 = 180
    expect(sku.suggestedReorderQty).toBe(180);
  });

  it("compares unrounded daysOfCover at boundaries and gives critical/warning precedence over overstock", () => {
    const rows: SalesRow[] = [
      // 10/day, stock 50.4 -> 5.04 days cover > leadTime 5 -> warning (not critical)
      ...makeSeries("BOUNDARY", "Boundary Item", "Grocery", 10, 50.4, 5, 2, asOf),
      // 10/day, stock 620 -> 62 days cover, but leadTime 65 -> critical wins over overstock (60)
      ...makeSeries("LONG-LT", "Import Item", "Household", 10, 620, 65, 3, asOf),
    ];

    const result = forecastPortfolio(rows, [], DEFAULT_SETTINGS, {}, asOf);
    const byId = Object.fromEntries(result.skus.map((s) => [s.skuId, s]));

    expect(byId["BOUNDARY"].daysOfCover).toBeCloseTo(5.04, 5);
    expect(byId["BOUNDARY"].risk).toBe("warning");
    expect(byId["LONG-LT"].daysOfCover).toBeCloseTo(62, 5);
    expect(byId["LONG-LT"].risk).toBe("critical");
  });
});
