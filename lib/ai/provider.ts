import { createAnthropic } from "@ai-sdk/anthropic";
import { createOpenAI } from "@ai-sdk/openai";
import type { LanguageModel } from "ai";

export const MAX_JSON_BODY_BYTES = 100 * 1024;

export function getConfiguredModel(): LanguageModel | null {
  const provider = (process.env.AI_PROVIDER ?? "").trim().toLowerCase();
  const openaiKey = (process.env.OPENAI_API_KEY ?? "").trim();
  const anthropicKey = (process.env.ANTHROPIC_API_KEY ?? "").trim();

  if (provider === "anthropic") {
    if (!anthropicKey) return null;
    const anthropic = createAnthropic({ apiKey: anthropicKey });
    return anthropic(process.env.ANTHROPIC_MODEL?.trim() || "claude-3-5-haiku-latest");
  }

  if (provider === "openai" || (provider === "" && openaiKey)) {
    if (!openaiKey) return null;
    const openai = createOpenAI({ apiKey: openaiKey });
    return openai(process.env.OPENAI_MODEL?.trim() || "gpt-4o-mini");
  }

  if (provider === "" && anthropicKey) {
    const anthropic = createAnthropic({ apiKey: anthropicKey });
    return anthropic(process.env.ANTHROPIC_MODEL?.trim() || "claude-3-5-haiku-latest");
  }

  return null;
}

export function isAiEnabled(): boolean {
  return getConfiguredModel() !== null;
}

export type JsonReadResult<T> =
  | { ok: true; data: T }
  | { ok: false; response: Response };

export async function readBoundedJson<T>(request: Request): Promise<JsonReadResult<T>> {
  const contentType = request.headers.get("content-type") ?? "";
  if (!contentType.toLowerCase().includes("application/json")) {
    return {
      ok: false,
      response: Response.json({ error: "Content-Type must be application/json." }, { status: 415 }),
    };
  }

  const contentLength = Number(request.headers.get("content-length") ?? "0");
  if (Number.isFinite(contentLength) && contentLength > MAX_JSON_BODY_BYTES) {
    return {
      ok: false,
      response: Response.json({ error: "Request body exceeds 100 KB limit." }, { status: 413 }),
    };
  }

  const raw = await request.text();
  if (Buffer.byteLength(raw, "utf8") > MAX_JSON_BODY_BYTES) {
    return {
      ok: false,
      response: Response.json({ error: "Request body exceeds 100 KB limit." }, { status: 413 }),
    };
  }

  try {
    const data = JSON.parse(raw) as unknown;
    if (data === null || typeof data !== "object" || Array.isArray(data)) {
      return {
        ok: false,
        response: Response.json({ error: "JSON body must be an object." }, { status: 400 }),
      };
    }
    return { ok: true, data: data as T };
  } catch {
    return {
      ok: false,
      response: Response.json({ error: "Invalid JSON payload." }, { status: 400 }),
    };
  }
}
