import { forecastPortfolio } from "@/lib/forecast/engine";
import type { DemandEvent, ForecastSettings, SalesRow, SkuForecast } from "@/lib/types";

export type CopilotAction = {
  type: "leadTimeDelta";
  extraDays: number;
  skuId?: string;
  label: string;
};

export type CopilotTurn = {
  role: "user" | "assistant";
  text: string;
  source?: "engine" | "model";
  action?: CopilotAction;
  applied?: boolean;
};

export type LocalAnswer = {
  text: string;
  action?: CopilotAction;
};

export type IntentContext = {
  rows: SalesRow[];
  events: DemandEvent[];
  settings: ForecastSettings;
  approvals: Record<string, number>;
  asOf: string;
  skus: SkuForecast[];
  activeSkuId?: string | null;
};

const FREEFORM_WRITING_PATTERN =
  /\b(write|draft|compose)\s+(a|an|me|the)?\s*(short\s+)?(email|letter|message|note)\b/i;

export function answerLocally(question: string, context: IntentContext): LocalAnswer | null {
  if (FREEFORM_WRITING_PATTERN.test(question)) {
    return null;
  }

  // 1. Lead-time what-if (store-wide or single-SKU, increase or decrease)
  const leadTimeMatch =
    question.match(/lead\s*time[^0-9]{0,40}(\d+)\s*day/i) ??
    question.match(/(\d+)\s*day[^.]{0,24}lead\s*time/i);
  if (leadTimeMatch) {
    const magnitude = Number(leadTimeMatch[1]);
    const isDecrease = /\b(decreas|shorter|drop|cut|reduc|faster|down)\w*/i.test(question);
    const isIncrease =
      /\b(what if|if supplier|if lead|increas|longer|add|delay|bump|up)\w*|\+/i.test(question);
    if (Number.isFinite(magnitude) && magnitude > 0 && (isDecrease || isIncrease)) {
      const deltaDays = isDecrease ? -magnitude : magnitude;
      const targetSku = findTargetSku(question, context.skus, context.activeSkuId);
      return answerLeadTime(deltaDays, context, targetSku);
    }
  }

  // 2. Single-SKU status (named SKU or active drawer SKU) before generic portfolio risk
  const named = findNamedSku(question, context.skus);
  if (
    named &&
    /status|cover|reorder|stock|order|why|explain|risk|forecast|demand|how is|tell me about|what about/i.test(
      question,
    )
  ) {
    return { text: named.explanation.text };
  }

  if (
    context.activeSkuId &&
    /\b(this|selected|open|current)\b.*(sku|item|product|one)?|why.*(order|reorder)/i.test(question)
  ) {
    const active = context.skus.find((sku) => sku.skuId === context.activeSkuId);
    if (active) return { text: active.explanation.text };
  }

  // 3. Category or store-wide risk triage
  if (
    /at risk|stockout|run out|running low|(which|what).*(risk|low|reorder|critical)|most at risk/i.test(
      question,
    )
  ) {
    const category = matchCategory(question, context.skus);
    return { text: answerRiskList(context.skus, category) };
  }

  return null;
}

function findNamedSku(question: string, skus: SkuForecast[]): SkuForecast | null {
  const lower = question.toLowerCase();
  const matches = skus.filter(
    (sku) =>
      lower.includes(sku.productName.toLowerCase()) || lower.includes(sku.skuId.toLowerCase()),
  );
  if (matches.length === 0) return null;
  matches.sort((a, b) => b.productName.length - a.productName.length);
  return matches[0];
}

function findTargetSku(
  question: string,
  skus: SkuForecast[],
  activeSkuId?: string | null,
): SkuForecast | null {
  const named = findNamedSku(question, skus);
  if (named) return named;
  if (activeSkuId && /\b(this|selected|open|current)\b/i.test(question)) {
    return skus.find((sku) => sku.skuId === activeSkuId) ?? null;
  }
  return null;
}

function answerLeadTime(
  deltaDays: number,
  context: IntentContext,
  targetSku: SkuForecast | null,
): LocalAnswer {
  const adjustedRows: SalesRow[] = context.rows.map((row) =>
    !targetSku || row.skuId === targetSku.skuId
      ? {
          ...row,
          leadTimeDays: Math.max(1, row.leadTimeDays + deltaDays),
        }
      : row,
  );
  const scenario = forecastPortfolio(
    adjustedRows,
    context.events,
    context.settings,
    context.approvals,
    context.asOf,
  );
  const changes = scenario.skus
    .filter((next) => !targetSku || next.skuId === targetSku.skuId)
    .map((next) => {
      const current = context.skus.find((sku) => sku.skuId === next.skuId);
      if (!current) return null;
      if (current.risk === next.risk && current.suggestedReorderQty === next.suggestedReorderQty) {
        return null;
      }
      return `${next.productName} (${current.risk} → ${next.risk}, suggested order ${current.suggestedReorderQty} → ${next.suggestedReorderQty})`;
    })
    .filter((line): line is string => Boolean(line));

  const absDays = Math.abs(deltaDays);
  const dayWord = absDays === 1 ? "day" : "days";
  const signLabel = deltaDays > 0 ? `+${deltaDays}d` : `${deltaDays}d`;
  const scopeActionLabel = targetSku ? ` to ${targetSku.productName}` : " to live plan";

  const action: CopilotAction = {
    type: "leadTimeDelta",
    extraDays: deltaDays,
    ...(targetSku ? { skuId: targetSku.skuId } : {}),
    label: `Apply ${signLabel} lead time${scopeActionLabel}`,
  };

  const verbPhrase = deltaDays > 0 ? `increases by ${absDays} ${dayWord}` : `decreases by ${absDays} ${dayWord}`;
  const subject = targetSku ? `${targetSku.productName}'s lead time` : "every supplier lead time";

  if (changes.length === 0) {
    return {
      text: `If ${subject} ${verbPhrase}, risk status and suggested reorder quantities do not change. Your live plan has not been changed.`,
      action,
    };
  }

  const preview = changes.slice(0, 5).join("; ");
  const more = changes.length > 5 ? ` Plus ${changes.length - 5} more SKUs change.` : "";
  const totalDelta =
    scenario.kpis.suggestedReorderUnits -
    context.skus.reduce((sum, s) => sum + s.suggestedReorderQty, 0);
  const deltaNote =
    totalDelta > 0
      ? ` Total suggested units increase by +${totalDelta}.`
      : totalDelta < 0
        ? ` Total suggested units decrease by ${totalDelta}.`
        : "";

  return {
    text: `If ${subject} ${verbPhrase}: ${preview}.${more}${deltaNote} Your live plan has not been changed.`,
    action,
  };
}

function answerRiskList(skus: SkuForecast[], category: string | null): string {
  const pool = skus
    .filter((sku) => {
      if (category && sku.category.toLowerCase() !== category) return false;
      return sku.risk === "critical" || sku.risk === "warning";
    })
    .sort((a, b) => a.daysOfCover - b.daysOfCover);

  const label = category ? category : "store-wide";
  if (pool.length === 0) {
    return `No ${label} SKUs are currently inside the reorder warning window.`;
  }
  const lines = pool.slice(0, 6).map((sku) => {
    const cover = Number.isFinite(sku.daysOfCover)
      ? `${sku.daysOfCover.toFixed(1)}d cover`
      : "no recent demand";
    return `${sku.productName} (${sku.risk}, ${cover}, suggest ${sku.suggestedReorderQty})`;
  });
  return `${pool.length} ${label} SKU${pool.length === 1 ? "" : "s"} need attention: ${lines.join("; ")}.`;
}

function matchCategory(question: string, skus: SkuForecast[]): string | null {
  const categories = [...new Set(skus.map((sku) => sku.category))];
  const lower = question.toLowerCase();

  const direct = categories.find((category) => lower.includes(category.toLowerCase()));
  if (direct) return direct.toLowerCase();

  if (lower.includes("snack")) {
    return categories.find((c) => c.toLowerCase() === "snacks")?.toLowerCase() ?? null;
  }
  if (lower.includes("beverage") || lower.includes("drink")) {
    return categories.find((c) => c.toLowerCase() === "beverages")?.toLowerCase() ?? null;
  }
  if (lower.includes("grocer")) {
    return categories.find((c) => c.toLowerCase() === "grocery")?.toLowerCase() ?? null;
  }
  if (lower.includes("household")) {
    return categories.find((c) => c.toLowerCase() === "household")?.toLowerCase() ?? null;
  }

  return null;
}
