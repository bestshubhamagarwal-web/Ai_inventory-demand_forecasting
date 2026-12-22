import type { DemandEvent, PortfolioKpis, RiskStatus, SkuForecast } from "@/lib/types";

export type SkuSummary = {
  skuId: string;
  productName: string;
  category: string;
  currentStock: number;
  leadTimeDays: number;
  daysOfCover: number | null;
  suggestedReorderQty: number;
  risk: RiskStatus;
  projectedDailyDemand: number;
  avg7: number;
  avg30: number;
  nextEvent: { name: string; startDate: string; percentChange: number } | null;
};

export type PortfolioDigest = {
  kpis: PortfolioKpis;
  atRisk: SkuSummary[];
  events: Array<{
    name: string;
    startDate: string;
    endDate: string;
    multiplier: number;
    categories: string[];
  }>;
};

const VALID_RISKS = new Set<RiskStatus>(["critical", "warning", "healthy", "overstock"]);

export function summarizeSku(sku: SkuForecast): SkuSummary {
  let nextEvent: SkuSummary["nextEvent"] = null;
  for (const day of sku.dailyForecast) {
    if (day.events.length === 0 || day.baseline <= 0) continue;
    const percentChange = Math.round(((day.adjusted - day.baseline) / day.baseline) * 100);
    if (Math.abs(percentChange) < 1) continue;
    nextEvent = {
      name: day.events.join(" and "),
      startDate: day.date,
      percentChange,
    };
    break;
  }

  return {
    skuId: sku.skuId,
    productName: sku.productName,
    category: sku.category,
    currentStock: sku.currentStock,
    leadTimeDays: sku.leadTimeDays,
    daysOfCover: Number.isFinite(sku.daysOfCover) ? Math.round(sku.daysOfCover * 10) / 10 : null,
    suggestedReorderQty: sku.suggestedReorderQty,
    risk: sku.risk,
    projectedDailyDemand: sku.projectedDailyDemand,
    avg7: sku.avg7,
    avg30: sku.avg30,
    nextEvent,
  };
}

export function sanitizeSkuSummary(raw: unknown): SkuSummary | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const obj = raw as Record<string, unknown>;
  const skuId = typeof obj.skuId === "string" ? obj.skuId.trim() : "";
  if (!skuId) return null;

  const productName = typeof obj.productName === "string" ? obj.productName.trim() : "";
  const category = typeof obj.category === "string" ? obj.category.trim() : "";
  const risk: RiskStatus =
    typeof obj.risk === "string" && VALID_RISKS.has(obj.risk as RiskStatus)
      ? (obj.risk as RiskStatus)
      : "healthy";

  const finiteOrZero = (val: unknown) =>
    typeof val === "number" && Number.isFinite(val) ? val : 0;

  const daysOfCover =
    typeof obj.daysOfCover === "number" && Number.isFinite(obj.daysOfCover)
      ? Math.round(obj.daysOfCover * 10) / 10
      : null;

  let nextEvent: SkuSummary["nextEvent"] = null;
  if (obj.nextEvent && typeof obj.nextEvent === "object" && !Array.isArray(obj.nextEvent)) {
    const evt = obj.nextEvent as Record<string, unknown>;
    if (
      typeof evt.name === "string" &&
      evt.name.trim() &&
      typeof evt.startDate === "string" &&
      evt.startDate.trim() &&
      typeof evt.percentChange === "number" &&
      Number.isFinite(evt.percentChange)
    ) {
      nextEvent = {
        name: evt.name.trim(),
        startDate: evt.startDate.trim(),
        percentChange: Math.round(evt.percentChange),
      };
    }
  }

  return {
    skuId,
    productName,
    category,
    currentStock: finiteOrZero(obj.currentStock),
    leadTimeDays: Math.max(1, Math.round(finiteOrZero(obj.leadTimeDays) || 1)),
    daysOfCover,
    suggestedReorderQty: Math.max(0, Math.round(finiteOrZero(obj.suggestedReorderQty))),
    risk,
    projectedDailyDemand: finiteOrZero(obj.projectedDailyDemand),
    avg7: finiteOrZero(obj.avg7),
    avg30: finiteOrZero(obj.avg30),
    nextEvent,
  };
}

export function portfolioDigest(
  kpis: PortfolioKpis,
  skus: SkuForecast[],
  events: DemandEvent[],
): PortfolioDigest {
  const atRisk = skus
    .filter((sku) => sku.risk === "critical" || sku.risk === "warning")
    .sort((a, b) => {
      if (a.risk !== b.risk) return a.risk === "critical" ? -1 : 1;
      const aCover = Number.isFinite(a.daysOfCover) ? a.daysOfCover : Number.POSITIVE_INFINITY;
      const bCover = Number.isFinite(b.daysOfCover) ? b.daysOfCover : Number.POSITIVE_INFINITY;
      return aCover - bCover;
    });

  return {
    kpis,
    atRisk: atRisk.slice(0, 25).map(summarizeSku),
    events: events.map((event) => ({
      name: event.eventName,
      startDate: event.startDate,
      endDate: event.endDate,
      multiplier: event.expectedImpactMultiplier,
      categories: event.affectedCategories.length === 0 ? ["all"] : event.affectedCategories,
    })),
  };
}
