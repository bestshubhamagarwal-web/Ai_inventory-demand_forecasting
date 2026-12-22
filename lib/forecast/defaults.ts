import type { ForecastSettings } from "@/lib/types";

export const DEFAULT_SETTINGS: ForecastSettings = {
  targetCoverageDays: 14,
  safetyStockDays: 3,
  velocityWeight7: 0.6,
  velocityWeight30: 0.4,
  warningBufferDays: 3,
  overstockCoverDays: 60,
  dowClampMin: 0.5,
  dowClampMax: 2,
  multiplierCap: 3,
  chartDays: 14,
};

export function sanitizeSettings(input: Partial<ForecastSettings>): ForecastSettings {
  const next = { ...DEFAULT_SETTINGS, ...input };
  next.targetCoverageDays = clampInt(next.targetCoverageDays, 1, 90);
  next.safetyStockDays = clampInt(next.safetyStockDays, 0, 30);
  return next;
}

function clampInt(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  return Math.min(max, Math.max(min, Math.round(value)));
}
