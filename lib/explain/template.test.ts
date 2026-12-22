import { describe, expect, it } from "vitest";
import { addDays } from "@/lib/forecast/dates";
import { DEFAULT_SETTINGS } from "@/lib/forecast/defaults";
import { forecastPortfolio } from "@/lib/forecast/engine";
import type { DemandEvent, SalesRow } from "@/lib/types";

describe("explainSku deterministic template", () => {
  const asOf = "2026-12-18";

  it("includes product, SKU ID, order quantity, cover, lead time, and event name for critical SKUs", () => {
    const rows: SalesRow[] = Array.from({ length: 30 }, (_, i) => ({
      date: addDays(asOf, -(30 - i)),
      skuId: "SKU-104",
      productName: "Cold Brew Coffee",
      category: "Beverages",
      unitsSold: 12,
      currentStock: 45,
      leadTimeDays: 5,
      unitCost: 2.4,
    }));
    const events: DemandEvent[] = [
      {
        id: "exam",
        startDate: addDays(asOf, 2),
        endDate: addDays(asOf, 8),
        eventName: "Local University Exam Cycle",
        eventType: "exam",
        expectedImpactMultiplier: 1.35,
        affectedCategories: ["Beverages"],
      },
    ];

    const sku = forecastPortfolio(rows, events, DEFAULT_SETTINGS, {}, asOf).skus[0];
    expect(sku.explanation.source).toBe("template");
    expect(sku.explanation.text).toContain("Cold Brew Coffee");
    expect(sku.explanation.text).toContain("SKU-104");
    expect(sku.explanation.text).toContain(`Order ${sku.suggestedReorderQty} units`);
    expect(sku.explanation.text).toContain("5-day supplier lead time");
    expect(sku.explanation.text).toContain("Local University Exam Cycle");
    expect(sku.explanation.text).toContain("+35%");
  });

  it("produces a hold message for overstocked SKUs without fabricating an event", () => {
    const rows: SalesRow[] = Array.from({ length: 30 }, (_, i) => ({
      date: addDays(asOf, -(30 - i)),
      skuId: "SKU-420",
      productName: "Paper Towels",
      category: "Household",
      unitsSold: 2,
      currentStock: 300,
      leadTimeDays: 10,
      unitCost: 3.4,
    }));

    const sku = forecastPortfolio(rows, [], DEFAULT_SETTINGS, {}, asOf).skus[0];
    expect(sku.risk).toBe("overstock");
    expect(sku.explanation.text).toContain("overstocked");
    expect(sku.explanation.text).toContain("Hold off");
    expect(sku.explanation.text).not.toMatch(/Holiday|Exam/i);
  });

  it("mentions 7-day vs 30-day divergence when recent velocity shifts meaningfully", () => {
    const rows: SalesRow[] = Array.from({ length: 30 }, (_, i) => ({
      date: addDays(asOf, -(30 - i)),
      skuId: "SKU-900",
      productName: "Energy Drink",
      category: "Beverages",
      unitsSold: i >= 23 ? 25 : 10,
      currentStock: 40,
      leadTimeDays: 5,
      unitCost: 2.0,
    }));

    const sku = forecastPortfolio(rows, [], DEFAULT_SETTINGS, {}, asOf).skus[0];
    expect(sku.explanation.text).toContain("7-day sales");
    expect(sku.explanation.text).toContain("30-day average");
  });

  it("includes considered event in healthy hold copy and handles zero-demand SKUs without NaN", () => {
    const healthyRows: SalesRow[] = Array.from({ length: 30 }, (_, i) => ({
      date: addDays(asOf, -(30 - i)),
      skuId: "SKU-500",
      productName: "Sparkling Water",
      category: "Beverages",
      unitsSold: 5,
      currentStock: 160,
      leadTimeDays: 5,
      unitCost: 0.9,
    }));
    const holidayEvent: DemandEvent[] = [
      {
        id: "holiday",
        startDate: addDays(asOf, 5),
        endDate: addDays(asOf, 5),
        eventName: "Holiday Rush",
        eventType: "holiday",
        expectedImpactMultiplier: 1.5,
        affectedCategories: [],
      },
    ];

    const healthySku = forecastPortfolio(healthyRows, holidayEvent, DEFAULT_SETTINGS, {}, asOf).skus[0];
    expect(healthySku.risk).toBe("healthy");
    expect(healthySku.suggestedReorderQty).toBe(0);
    expect(healthySku.explanation.text).toContain("Holiday Rush");
    expect(healthySku.explanation.text).toContain("hold off");

    const zeroRows: SalesRow[] = Array.from({ length: 14 }, (_, i) => ({
      date: addDays(asOf, -(14 - i)),
      skuId: "SKU-000",
      productName: "Inactive SKU",
      category: "Household",
      unitsSold: 0,
      currentStock: 0,
      leadTimeDays: 5,
      unitCost: 1.0,
    }));
    const zeroSku = forecastPortfolio(zeroRows, [], DEFAULT_SETTINGS, {}, asOf).skus[0];
    expect(zeroSku.risk).toBe("healthy");
    expect(zeroSku.explanation.text).not.toContain("NaN");
    expect(zeroSku.explanation.text).not.toContain("7-day sales");
  });
});
