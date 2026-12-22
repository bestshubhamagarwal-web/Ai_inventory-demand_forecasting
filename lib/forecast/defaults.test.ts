import { describe, expect, it } from "vitest";
import { DEFAULT_SETTINGS, sanitizeSettings } from "@/lib/forecast/defaults";

describe("sanitizeSettings", () => {
  it("keeps defaults when given an empty partial", () => {
    expect(sanitizeSettings({})).toEqual(DEFAULT_SETTINGS);
  });

  it("clamps targetCoverageDays to [1, 90] and safetyStockDays to [0, 30]", () => {
    expect(sanitizeSettings({ targetCoverageDays: 0, safetyStockDays: -4 })).toMatchObject({
      targetCoverageDays: 1,
      safetyStockDays: 0,
    });

    expect(sanitizeSettings({ targetCoverageDays: 200, safetyStockDays: 99 })).toMatchObject({
      targetCoverageDays: 90,
      safetyStockDays: 30,
    });

    expect(sanitizeSettings({ targetCoverageDays: 14.6, safetyStockDays: 2.4 })).toMatchObject({
      targetCoverageDays: 15,
      safetyStockDays: 2,
    });
  });

  it("falls back safely on non-finite values without disturbing internal defaults", () => {
    const sanitized = sanitizeSettings({
      targetCoverageDays: Number.NaN,
      safetyStockDays: Number.POSITIVE_INFINITY,
    });
    expect(sanitized.targetCoverageDays).toBe(1);
    expect(sanitized.safetyStockDays).toBe(0);
    expect(sanitized.velocityWeight7).toBe(0.6);
    expect(sanitized.velocityWeight30).toBe(0.4);
    expect(sanitized.warningBufferDays).toBe(3);
    expect(sanitized.overstockCoverDays).toBe(60);
    expect(sanitized.multiplierCap).toBe(3);
    expect(sanitized.chartDays).toBe(14);
  });
});
