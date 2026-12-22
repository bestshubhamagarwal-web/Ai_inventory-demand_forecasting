import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  getConfiguredModel,
  isAiEnabled,
  MAX_JSON_BODY_BYTES,
  readBoundedJson,
} from "@/lib/ai/provider";

const ORIGINAL_ENV = {
  AI_PROVIDER: process.env.AI_PROVIDER,
  OPENAI_API_KEY: process.env.OPENAI_API_KEY,
  ANTHROPIC_API_KEY: process.env.ANTHROPIC_API_KEY,
  OPENAI_MODEL: process.env.OPENAI_MODEL,
  ANTHROPIC_MODEL: process.env.ANTHROPIC_MODEL,
};

function resetEnv() {
  delete process.env.AI_PROVIDER;
  delete process.env.OPENAI_API_KEY;
  delete process.env.ANTHROPIC_API_KEY;
  delete process.env.OPENAI_MODEL;
  delete process.env.ANTHROPIC_MODEL;
}

describe("AI provider configuration", () => {
  beforeEach(() => {
    resetEnv();
  });

  afterEach(() => {
    resetEnv();
    for (const [key, value] of Object.entries(ORIGINAL_ENV)) {
      if (value !== undefined) process.env[key] = value;
    }
  });

  it("reports disabled when no API keys are configured", () => {
    expect(isAiEnabled()).toBe(false);
    expect(getConfiguredModel()).toBeNull();
  });

  it("requires matching key for explicit AI_PROVIDER=openai or anthropic", () => {
    process.env.AI_PROVIDER = "openai";
    process.env.ANTHROPIC_API_KEY = "sk-ant-test";
    expect(isAiEnabled()).toBe(false);

    process.env.OPENAI_API_KEY = "sk-openai-test";
    expect(isAiEnabled()).toBe(true);
    expect(getConfiguredModel()).not.toBeNull();

    process.env.AI_PROVIDER = "anthropic";
    delete process.env.ANTHROPIC_API_KEY;
    expect(isAiEnabled()).toBe(false);

    process.env.ANTHROPIC_API_KEY = "sk-ant-test";
    expect(isAiEnabled()).toBe(true);
    expect(getConfiguredModel()).not.toBeNull();
  });

  it("returns null for an unrecognized AI_PROVIDER", () => {
    process.env.AI_PROVIDER = "unknown-provider";
    process.env.OPENAI_API_KEY = "sk-openai-test";
    expect(isAiEnabled()).toBe(false);
  });
});

describe("readBoundedJson", () => {
  it("rejects non-JSON Content-Type with 415", async () => {
    const req = new Request("http://localhost/api/explain", {
      method: "POST",
      headers: { "Content-Type": "text/plain" },
      body: '{"skus":[]}',
    });
    const res = await readBoundedJson(req);
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.response.status).toBe(415);
  });

  it("rejects payloads exceeding 100 KB with 413", async () => {
    const oversized = JSON.stringify({ data: "x".repeat(MAX_JSON_BODY_BYTES + 100) });
    const req = new Request("http://localhost/api/explain", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: oversized,
    });
    const res = await readBoundedJson(req);
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.response.status).toBe(413);
  });

  it("rejects malformed or non-object JSON with 400", async () => {
    const malformed = new Request("http://localhost/api/explain", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: "{bad json",
    });
    const malformedRes = await readBoundedJson(malformed);
    expect(malformedRes.ok).toBe(false);
    if (!malformedRes.ok) expect(malformedRes.response.status).toBe(400);

    const arrayReq = new Request("http://localhost/api/explain", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: "[]",
    });
    const arrayRes = await readBoundedJson(arrayReq);
    expect(arrayRes.ok).toBe(false);
    if (!arrayRes.ok) expect(arrayRes.response.status).toBe(400);
  });

  it("parses valid JSON objects under 100 KB", async () => {
    const req = new Request("http://localhost/api/explain", {
      method: "POST",
      headers: { "Content-Type": "application/json; charset=utf-8" },
      body: JSON.stringify({ skus: [{ skuId: "SKU-104" }] }),
    });
    const res = await readBoundedJson<{ skus: Array<{ skuId: string }> }>(req);
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.data.skus[0].skuId).toBe("SKU-104");
    }
  });
});
