import { describe, expect, it } from "vitest";
import { combinedMultiplier, eventsOnDate } from "@/lib/forecast/events";
import type { DemandEvent } from "@/lib/types";

describe("eventsOnDate & combinedMultiplier", () => {
  const sampleEvents: DemandEvent[] = [
    {
      id: "exam",
      startDate: "2026-12-20",
      endDate: "2026-12-24",
      eventName: "University Exam Cycle",
      eventType: "exam",
      expectedImpactMultiplier: 1.35,
      affectedCategories: ["Beverages", "Snacks"],
    },
    {
      id: "holiday",
      startDate: "2026-12-24",
      endDate: "2026-12-24",
      eventName: "Holiday Rush",
      eventType: "holiday",
      expectedImpactMultiplier: 1.5,
      affectedCategories: ["all"],
    },
    {
      id: "wild",
      startDate: "2026-12-24",
      endDate: "2026-12-25",
      eventName: "Storewide Promo",
      eventType: "promo",
      expectedImpactMultiplier: 2.0,
      affectedCategories: ["*"],
    },
    {
      id: "post-drop",
      startDate: "2026-12-26",
      endDate: "2026-12-28",
      eventName: "Post-Holiday Lull",
      eventType: "seasonal",
      expectedImpactMultiplier: 0.7,
      affectedCategories: [],
    },
  ];

  it("matches inclusive start/end dates and case-insensitive categories", () => {
    expect(eventsOnDate(sampleEvents, "2026-12-19", "beverages")).toHaveLength(0);
    expect(eventsOnDate(sampleEvents, "2026-12-20", "beverages").map((e) => e.id)).toEqual(["exam"]);
    expect(eventsOnDate(sampleEvents, "2026-12-20", "Grocery")).toHaveLength(0);
  });

  it("matches store-wide events for empty, all, and * categories", () => {
    expect(eventsOnDate(sampleEvents, "2026-12-24", "Grocery").map((e) => e.id)).toEqual([
      "holiday",
      "wild",
    ]);
    expect(eventsOnDate(sampleEvents, "2026-12-26", "Household").map((e) => e.id)).toEqual([
      "post-drop",
    ]);
  });

  it("clamps combined product at multiplierCap (3.0) and allows demand drops below 1.0", () => {
    const overlap = eventsOnDate(sampleEvents, "2026-12-24", "Beverages");
    // 1.35 * 1.5 * 2.0 = 4.05 -> clamped to 3.0
    expect(combinedMultiplier(overlap, 3.0)).toBe(3.0);

    const drop = eventsOnDate(sampleEvents, "2026-12-26", "Beverages");
    expect(combinedMultiplier(drop, 3.0)).toBeCloseTo(0.7, 5);
  });
});
