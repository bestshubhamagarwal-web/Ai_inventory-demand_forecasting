import { aggregateSkus } from "@/lib/forecast/aggregate";
import { addDays, weekdayIndex } from "@/lib/forecast/dates";
import { combinedMultiplier, eventsOnDate } from "@/lib/forecast/events";
import { computeVelocity } from "@/lib/forecast/velocity";
import { explainSku } from "@/lib/explain/template";
import type {
  DailyForecast,
  DemandEvent,
  ForecastSettings,
  PortfolioForecast,
  PortfolioKpis,
  RiskStatus,
  SalesRow,
  SkuForecast,
  SkuSnapshot,
} from "@/lib/types";

export function forecastPortfolio(
  rows: SalesRow[],
  events: DemandEvent[],
  settings: ForecastSettings,
  approvals: Record<string, number>,
  asOf: string,
): PortfolioForecast {
  const skus = aggregateSkus(rows).map((snapshot) =>
    forecastSku(snapshot, events, settings, approvals, asOf),
  );
  skus.sort(compareRisk);
  return { asOf, skus, kpis: rollup(skus) };
}

export function forecastSku(
  snapshot: SkuSnapshot,
  events: DemandEvent[],
  settings: ForecastSettings,
  approvals: Record<string, number>,
  asOf: string,
): SkuForecast {
  const velocity = computeVelocity(snapshot.history, settings);
  const horizon = Math.max(settings.chartDays, snapshot.leadTimeDays + settings.targetCoverageDays, 1);
  const rawDays: DailyForecast[] = [];

  for (let offset = 1; offset <= horizon; offset += 1) {
    const date = addDays(asOf, offset);
    const baseline = velocity.blend * velocity.dowFactors[weekdayIndex(date)];
    const matching = eventsOnDate(events, date, snapshot.category);
    const multiplier = combinedMultiplier(matching, settings.multiplierCap);
    rawDays.push({
      date,
      baseline,
      adjusted: baseline * multiplier,
      events: matching.map((event) => event.eventName),
    });
  }

  const planningDays = Math.max(1, snapshot.leadTimeDays + settings.targetCoverageDays);
  const planning = rawDays.slice(0, planningDays);
  const projectedDailyDemand =
    planning.length === 0 ? 0 : planning.reduce((sum, day) => sum + day.adjusted, 0) / planning.length;
  const dailyForecast = rawDays.slice(0, settings.chartDays).map((day) => ({
    ...day,
    baseline: roundUnits(day.baseline),
    adjusted: roundUnits(day.adjusted),
  }));

  const daysOfCover =
    projectedDailyDemand === 0 ? Number.POSITIVE_INFINITY : snapshot.currentStock / projectedDailyDemand;
  const stockoutDate =
    projectedDailyDemand === 0 ? null : addDays(asOf, Math.ceil(daysOfCover));
  const risk = classifyRisk(daysOfCover, snapshot, settings);
  const safetyStock = Math.ceil(projectedDailyDemand * settings.safetyStockDays);
  const grossNeed =
    projectedDailyDemand * (snapshot.leadTimeDays + settings.targetCoverageDays) + safetyStock;
  const suggestedReorderQty = Math.max(0, Math.ceil(grossNeed - snapshot.currentStock));
  const approved = approvals[snapshot.skuId];
  const approvedReorderQty =
    typeof approved === "number" && Number.isFinite(approved)
      ? Math.max(0, Math.round(approved))
      : suggestedReorderQty;
  const unitsAtRisk = Math.max(0, projectedDailyDemand * snapshot.leadTimeDays - snapshot.currentStock);
  const lostRevenue = snapshot.unitCost == null ? null : unitsAtRisk * snapshot.unitCost;

  const forecast: SkuForecast = {
    skuId: snapshot.skuId,
    productName: snapshot.productName,
    category: snapshot.category,
    currentStock: snapshot.currentStock,
    leadTimeDays: snapshot.leadTimeDays,
    unitCost: snapshot.unitCost,
    history: snapshot.history,
    avg7: roundUnits(velocity.avg7),
    avg30: roundUnits(velocity.avg30),
    projectedDailyDemand: roundUnits(projectedDailyDemand),
    dailyForecast,
    daysOfCover,
    stockoutDate,
    risk,
    safetyStock,
    targetCoverageDays: settings.targetCoverageDays,
    suggestedReorderQty,
    approvedReorderQty,
    unitsAtRisk: roundUnits(unitsAtRisk),
    lostRevenue,
    explanation: { text: "", source: "template" },
  };
  forecast.explanation = { text: explainSku(forecast), source: "template" };
  return forecast;
}

function classifyRisk(
  daysOfCover: number,
  snapshot: SkuSnapshot,
  settings: ForecastSettings,
): RiskStatus {
  if (daysOfCover <= snapshot.leadTimeDays) return "critical";
  if (daysOfCover <= snapshot.leadTimeDays + settings.warningBufferDays) return "warning";
  if (!Number.isFinite(daysOfCover)) {
    return snapshot.currentStock > 0 ? "overstock" : "healthy";
  }
  if (daysOfCover >= settings.overstockCoverDays) return "overstock";
  return "healthy";
}

function rollup(skus: SkuForecast[]): PortfolioKpis {
  return skus.reduce<PortfolioKpis>(
    (kpis, sku) => {
      if (sku.risk === "critical" || sku.risk === "warning") kpis.skusAtRisk += 1;
      kpis.suggestedReorderUnits += sku.suggestedReorderQty;
      if (sku.lostRevenue == null) {
        if (sku.risk === "critical" || sku.risk === "warning") kpis.lostRevenueMissingCost += 1;
      } else if (sku.risk === "critical" || sku.risk === "warning") {
        kpis.lostRevenueAtCost += sku.lostRevenue;
      }
      if (sku.unitCost == null) {
        if (sku.approvedReorderQty > 0) kpis.capitalMissingCost += 1;
      } else {
        kpis.capitalRequired += sku.approvedReorderQty * sku.unitCost;
      }
      return kpis;
    },
    {
      skusAtRisk: 0,
      lostRevenueAtCost: 0,
      lostRevenueMissingCost: 0,
      suggestedReorderUnits: 0,
      capitalRequired: 0,
      capitalMissingCost: 0,
    },
  );
}

const RISK_ORDER: Record<RiskStatus, number> = {
  critical: 0,
  warning: 1,
  healthy: 2,
  overstock: 3,
};

function compareRisk(a: SkuForecast, b: SkuForecast): number {
  const byRisk = RISK_ORDER[a.risk] - RISK_ORDER[b.risk];
  if (byRisk !== 0) return byRisk;
  const aCover = Number.isFinite(a.daysOfCover) ? a.daysOfCover : Number.POSITIVE_INFINITY;
  const bCover = Number.isFinite(b.daysOfCover) ? b.daysOfCover : Number.POSITIVE_INFINITY;
  return aCover - bCover;
}

function roundUnits(value: number): number {
  return Math.round(value * 100) / 100;
}
