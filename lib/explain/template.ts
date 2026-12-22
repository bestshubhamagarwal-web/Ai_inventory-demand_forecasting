import { formatDisplayDate } from "@/lib/forecast/dates";
import type { SkuForecast } from "@/lib/types";

export function explainSku(sku: SkuForecast): string {
  const event = nextEvent(sku);
  const velocityNote = velocityDivergenceSentence(sku.avg7, sku.avg30);

  if (sku.suggestedReorderQty > 0 && (sku.risk === "critical" || sku.risk === "warning")) {
    const cover = formatCover(sku.daysOfCover);
    const timing =
      sku.risk === "critical"
        ? `shorter than the ${sku.leadTimeDays}-day supplier lead time`
        : `close to the ${sku.leadTimeDays}-day supplier lead time`;
    const eventSentence = event
      ? ` Demand is projected to shift ${formatPercent(event.percent)} starting ${formatDisplayDate(event.date)} due to ${event.name}.`
      : "";
    return `Order ${sku.suggestedReorderQty} units of ${sku.productName} (${sku.skuId}) today. Current stock (${sku.currentStock} units) covers about ${cover}, which is ${timing}. Projected demand is ${sku.projectedDailyDemand} units/day.${velocityNote}${eventSentence}`;
  }

  if (sku.risk === "overstock") {
    const eventConsideration = event
      ? ` Even accounting for ${event.name} (${formatPercent(event.percent)} starting ${formatDisplayDate(event.date)}), no reorder is needed.`
      : " Hold off on ordering until inventory draws down.";
    return `${sku.productName} (${sku.skuId}) is overstocked with ${sku.currentStock} units on hand, covering well beyond the planning window (suggested reorder: ${sku.suggestedReorderQty}).${velocityNote}${eventConsideration}`;
  }

  if (sku.suggestedReorderQty > 0) {
    const eventSentence = event
      ? ` This accounts for ${event.name} (${formatPercent(event.percent)} starting ${formatDisplayDate(event.date)}).`
      : "";
    return `${sku.productName} (${sku.skuId}) is healthy. A planned refill of ${sku.suggestedReorderQty} units maintains ${sku.targetCoverageDays} days of cover after the ${sku.leadTimeDays}-day lead time.${velocityNote}${eventSentence}`;
  }

  const eventConsideration = event
    ? ` Current stock already absorbs ${event.name} (${formatPercent(event.percent)} starting ${formatDisplayDate(event.date)}), so hold off on ordering.`
    : " Current stock covers demand through the lead time and target coverage window, so no reorder is suggested.";
  return `${sku.productName} (${sku.skuId}) is healthy.${velocityNote}${eventConsideration}`;
}

function nextEvent(sku: SkuForecast): { name: string; date: string; percent: number } | null {
  for (const day of sku.dailyForecast) {
    if (day.events.length === 0 || day.baseline === 0) continue;
    const percent = ((day.adjusted - day.baseline) / day.baseline) * 100;
    if (Math.abs(percent) < 1) continue;
    return { name: day.events.join(" and "), date: day.date, percent };
  }
  return null;
}

function velocityDivergenceSentence(avg7: number, avg30: number): string {
  if (avg30 <= 0) return "";
  const ratio = (avg7 - avg30) / avg30;
  if (Math.abs(ratio) < 0.2) return "";
  const pct = Math.round(Math.abs(ratio) * 100);
  const direction = ratio > 0 ? "above" : "below";
  return ` Recent 7-day sales (${avg7}/day) are running ${pct}% ${direction} the 30-day average (${avg30}/day).`;
}

function formatCover(days: number): string {
  if (!Number.isFinite(days)) return "more than the planning window";
  const rounded = Math.round(days * 10) / 10;
  return `${rounded} days`;
}

function formatPercent(percent: number): string {
  const rounded = Math.round(percent);
  const sign = rounded > 0 ? "+" : "";
  return `${sign}${rounded}%`;
}
