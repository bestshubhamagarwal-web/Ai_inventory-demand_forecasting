import { streamText } from "ai";
import { sanitizeSkuSummary } from "@/lib/ai/payload";
import { getConfiguredModel, readBoundedJson } from "@/lib/ai/provider";
import type { PortfolioKpis } from "@/lib/types";

type ChatPayload = {
  question?: unknown;
  history?: unknown;
  digest?: {
    kpis?: Partial<PortfolioKpis>;
    atRisk?: unknown[];
    events?: unknown[];
  };
};

const SYSTEM_PROMPT = [
  "You are the AI Inventory & Demand Forecasting Copilot for a single retail store.",
  "Answer the store manager's question concisely in plain language using ONLY the portfolio digest JSON provided.",
  "NEVER perform new forecasting arithmetic, invent reorder quantities, fabricate stockout dates, or guess missing unit costs.",
  "If a question asks for a new numerical scenario not in the digest, tell the manager which deterministic prompt or control to use (for example: 'What happens if supplier lead time increases by 2 days?' or adjusting settings/events).",
  "Keep answers clear, structured, and under 160 words.",
].join(" ");

function sanitizeDigest(digest: ChatPayload["digest"]) {
  if (!digest || typeof digest !== "object" || Array.isArray(digest)) {
    return {};
  }

  const atRisk = Array.isArray(digest.atRisk)
    ? digest.atRisk
        .map(sanitizeSkuSummary)
        .filter((item) => item !== null)
        .slice(0, 25)
    : [];

  const events = Array.isArray(digest.events)
    ? digest.events
        .filter((e): e is Record<string, unknown> => Boolean(e) && typeof e === "object" && !Array.isArray(e))
        .slice(0, 50)
        .map((e) => ({
          name: typeof e.name === "string" ? e.name : "",
          startDate: typeof e.startDate === "string" ? e.startDate : "",
          endDate: typeof e.endDate === "string" ? e.endDate : "",
          multiplier: typeof e.multiplier === "number" && Number.isFinite(e.multiplier) ? e.multiplier : 1,
          categories: Array.isArray(e.categories)
            ? e.categories.filter((c): c is string => typeof c === "string")
            : ["all"],
        }))
    : [];

  return {
    kpis: digest.kpis ?? null,
    atRisk,
    events,
  };
}

export async function POST(request: Request) {
  const parsed = await readBoundedJson<ChatPayload>(request);
  if (!parsed.ok) return parsed.response;

  const model = getConfiguredModel();
  if (!model) {
    return Response.json({ fallback: true }, { status: 503 });
  }

  const question = typeof parsed.data?.question === "string" ? parsed.data.question.trim() : "";
  if (!question) {
    return Response.json({ error: "Question is required." }, { status: 400 });
  }

  const recentTurns = Array.isArray(parsed.data.history)
    ? parsed.data.history
        .filter(
          (turn): turn is { role: "user" | "assistant"; text: string } =>
            Boolean(turn) &&
            typeof turn === "object" &&
            !Array.isArray(turn) &&
            ((turn as { role?: unknown }).role === "user" ||
              (turn as { role?: unknown }).role === "assistant") &&
            typeof (turn as { text?: unknown }).text === "string" &&
            (turn as { text: string }).text.trim().length > 0,
        )
        .slice(-6)
        .map((turn) => ({
          role: turn.role,
          content: turn.text.trim().slice(0, 1000),
        }))
    : [];

  const digestJson = JSON.stringify(sanitizeDigest(parsed.data.digest));

  try {
    const result = streamText({
      model,
      system: `${SYSTEM_PROMPT}\n\nPortfolio digest JSON:\n${digestJson}`,
      messages: [...recentTurns, { role: "user", content: question }],
      temperature: 0.2,
    });

    return result.toTextStreamResponse();
  } catch {
    return Response.json({ error: "Copilot request failed." }, { status: 502 });
  }
}
