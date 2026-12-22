import { generateText } from "ai";
import { sanitizeSkuSummary, type SkuSummary } from "@/lib/ai/payload";
import { getConfiguredModel, isAiEnabled, readBoundedJson } from "@/lib/ai/provider";

const SYSTEM_PROMPT = [
  "You are an inventory operations analyst writing concise reorder explanations for a retail store manager.",
  "Use ONLY the JSON facts provided for each SKU. Never invent quantities, dates, percentages, prices, or events.",
  "For each SKU, write one plain-language explanation under 80 words.",
  "When present in the SKU JSON, explicitly name the productName, suggestedReorderQty, currentStock, daysOfCover, leadTimeDays, and nextEvent.",
  "If nextEvent is null, do NOT mention or invent any event or holiday.",
  "When avg7 and avg30 diverge noticeably in the JSON, you may cite that velocity trend.",
  'Return strictly valid JSON in the exact shape: {"explanations":[{"skuId":"...","text":"..."}]}.',
  "Do not wrap JSON in markdown code fences.",
].join(" ");

export async function GET() {
  return Response.json({ enabled: isAiEnabled() });
}

export async function POST(request: Request) {
  const parsed = await readBoundedJson<{ skus?: unknown[] }>(request);
  if (!parsed.ok) return parsed.response;

  const model = getConfiguredModel();
  if (!model) {
    return Response.json({ fallback: true }, { status: 503 });
  }

  const rawSkus = parsed.data?.skus;
  if (!Array.isArray(rawSkus) || rawSkus.length === 0) {
    return Response.json({ explanations: [] });
  }

  const batch: SkuSummary[] = rawSkus
    .map(sanitizeSkuSummary)
    .filter((item): item is SkuSummary => item !== null)
    .slice(0, 25);

  if (batch.length === 0) {
    return Response.json({ explanations: [] });
  }

  const validIds = new Set(batch.map((s) => s.skuId));

  try {
    const result = await generateText({
      model,
      system: SYSTEM_PROMPT,
      prompt: JSON.stringify({ skus: batch }),
      temperature: 0.2,
    });

    const cleaned = result.text
      .trim()
      .replace(/^```(?:json)?\s*/i, "")
      .replace(/\s*```$/, "");
    const payload = JSON.parse(cleaned) as {
      explanations?: Array<{ skuId?: unknown; text?: unknown }>;
    };

    const seen = new Set<string>();
    const explanations: Array<{ skuId: string; text: string }> = [];

    if (Array.isArray(payload.explanations)) {
      for (const item of payload.explanations) {
        if (
          typeof item?.skuId === "string" &&
          validIds.has(item.skuId) &&
          !seen.has(item.skuId) &&
          typeof item?.text === "string" &&
          item.text.trim().length > 0
        ) {
          seen.add(item.skuId);
          explanations.push({ skuId: item.skuId, text: item.text.trim() });
        }
      }
    }

    return Response.json({ explanations });
  } catch {
    return Response.json({ fallback: true }, { status: 503 });
  }
}
