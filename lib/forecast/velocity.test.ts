import { describe, expect, it } from "vitest";
import { aggregateSkus } from "@/lib/forecast/aggregate";
import { addDays } from "@/lib/forecast/dates";
import { DEFAULT_SETTINGS } from "@/lib/forecast/defaults";
import { computeVelocity } from "@/lib/forecast/velocity";
import type { DailySale, SalesRow } from "@/lib/types";

describe("aggregateSkus & computeVelocity", () => {
  it("fills missing calendar days inside a SKU's span with zero and sums duplicate dates", () => {
    const rows: SalesRow[] = [
      {
        date: "2026-12-01",
        skuId: "SKU-1",
        productName: "Old Name",
        category: "Snacks",
        unitsSold: 4,
        currentStock: 100,
        leadTimeDays: 5,
        unitCost: 1.5,
      },
      {
        date: "2026-12-01",
        skuId: "SKU-1",
        productName: "Old Name",
        category: "Snacks",
        unitsSold: 6,
        currentStock: 95,
        leadTimeDays: 5,
        unitCost: 1.5,
      },
      // 2026-12-02 and 2026-12-03 are missing -> must be zero-filled
      {
        date: "2026-12-04",
        skuId: "SKU-1",
        productName: "Latest Name",
        category: "Snacks",
        unitsSold: 2,
        currentStock: 40,
        leadTimeDays: 3,
        unitCost: 2.0,
      },
    ];

    const [snapshot] = aggregateSkus(rows);
    expect(snapshot.productName).toBe("Latest Name");
    expect(snapshot.currentStock).toBe(40);
    expect(snapshot.leadTimeDays).toBe(3);
    expect(snapshot.unitCost).toBe(2.0);
    expect(snapshot.history).toEqual([
      { date: "2026-12-01", unitsSold: 10 },
      { date: "2026-12-02", unitsSold: 0 },
      { date: "2026-12-03", unitsSold: 0 },
      { date: "2026-12-04", unitsSold: 2 },
    ]);

    const velocity = computeVelocity(snapshot.history, DEFAULT_SETTINGS);
    // 12 units across 4 days = 3/day for both short avg7 and avg30
    expect(velocity.avg7).toBeCloseTo(3, 5);
    expect(velocity.avg30).toBeCloseTo(3, 5);
    expect(velocity.blend).toBeCloseTo(3, 5);
    // Fewer than 4 observations per weekday -> all DOW factors stay 1
    expect(velocity.dowFactors).toEqual([1, 1, 1, 1, 1, 1, 1]);
  });

  it("weights 7-day average (0.6) and 30-day average (0.4)", () => {
    const history: DailySale[] = [];
    for (let i = 0; i < 30; i += 1) {
      history.push({
        date: addDays("2026-11-01", i),
        unitsSold: i >= 23 ? 20 : 10,
      });
    }
    const velocity = computeVelocity(history, DEFAULT_SETTINGS);
    expect(velocity.avg7).toBeCloseTo(20, 5);
    // 23 * 10 + 7 * 20 = 370 / 30 = 12.3333...
    expect(velocity.avg30).toBeCloseTo(370 / 30, 5);
    expect(velocity.blend).toBeCloseTo(0.6 * 20 + 0.4 * (370 / 30), 5);
  });

  it("clamps day-of-week factors to [0.5, 2.0] when 4+ weekday observations exist", () => {
    // 35 days = 5 observations per weekday
    const history: DailySale[] = [];
    for (let i = 0; i < 35; i += 1) {
      const date = addDays("2026-11-01", i); // 2026-11-01 is Sunday (day 0)
      const dow = new Date(`${date}T00:00:00Z`).getUTCDay();
      // Extreme Saturday spike (100) and zero Monday (0), normal 10 on other days
      const unitsSold = dow === 6 ? 100 : dow === 1 ? 0 : 10;
      history.push({ date, unitsSold });
    }

    const velocity = computeVelocity(history, DEFAULT_SETTINGS);
    expect(velocity.dowFactors[6]).toBe(2); // clamped from >4 down to 2.0
    expect(velocity.dowFactors[1]).toBe(0.5); // clamped from 0 up to 0.5
  });
});
