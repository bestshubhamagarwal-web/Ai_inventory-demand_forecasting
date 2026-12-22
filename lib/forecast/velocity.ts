import { weekdayIndex } from "@/lib/forecast/dates";
import type { DailySale, ForecastSettings } from "@/lib/types";

export type Velocity = {
  avg7: number;
  avg30: number;
  blend: number;
  dowFactors: number[];
};

export function computeVelocity(history: DailySale[], settings: ForecastSettings): Velocity {
  const avg7 = mean(tail(history, 7));
  const avg30 = mean(tail(history, 30));
  const blend = settings.velocityWeight7 * avg7 + settings.velocityWeight30 * avg30;
  const window = tail(history, 56);
  const overall = mean(window);
  const dowFactors = Array.from({ length: 7 }, (_, weekday) => {
    const samples = window.filter((point) => weekdayIndex(point.date) === weekday);
    if (samples.length < 4 || overall === 0) return 1;
    const factor = mean(samples) / overall;
    return clamp(factor, settings.dowClampMin, settings.dowClampMax);
  });

  return { avg7, avg30, blend, dowFactors };
}

function tail(history: DailySale[], count: number): DailySale[] {
  if (history.length <= count) return history;
  return history.slice(history.length - count);
}

function mean(points: DailySale[]): number {
  if (points.length === 0) return 0;
  const total = points.reduce((sum, point) => sum + point.unitsSold, 0);
  return total / points.length;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}
