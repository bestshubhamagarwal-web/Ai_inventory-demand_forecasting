import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { DEFAULT_SETTINGS } from "@/lib/forecast/defaults";
import { loadSession, saveSession, type PersistedSession } from "@/lib/storage/persist";

function createMockStorage(options?: { failOnWrite?: boolean }): Storage {
  const store = new Map<string, string>();
  return {
    get length() {
      return store.size;
    },
    clear() {
      store.clear();
    },
    getItem(key: string) {
      return store.get(key) ?? null;
    },
    key(index: number) {
      return [...store.keys()][index] ?? null;
    },
    removeItem(key: string) {
      store.delete(key);
    },
    setItem(key: string, value: string) {
      if (options?.failOnWrite) {
        throw new Error("QuotaExceededError");
      }
      store.set(key, value);
    },
  };
}

describe("localStorage session persistence", () => {
  const originalWindow = globalThis.window;

  const sampleSession: PersistedSession = {
    rows: [
      {
        date: "2026-12-17",
        skuId: "SKU-104",
        productName: "Cold Brew Coffee",
        category: "Beverages",
        unitsSold: 14,
        currentStock: 45,
        leadTimeDays: 5,
        unitCost: 2.4,
      },
    ],
    events: [
      {
        id: "exam",
        startDate: "2026-12-20",
        endDate: "2026-12-26",
        eventName: "Local University Exam Cycle",
        eventType: "exam",
        expectedImpactMultiplier: 1.35,
        affectedCategories: ["Beverages", "Snacks"],
      },
    ],
    settings: { ...DEFAULT_SETTINGS, targetCoverageDays: 20, safetyStockDays: 5 },
    approvals: { "SKU-104": 0 },
  };

  beforeEach(() => {
    Object.defineProperty(globalThis, "window", {
      value: { localStorage: createMockStorage() },
      configurable: true,
      writable: true,
    });
  });

  afterEach(() => {
    Object.defineProperty(globalThis, "window", {
      value: originalWindow,
      configurable: true,
      writable: true,
    });
  });

  it("saves and reloads rows, events, settings, and explicit zero approvals under versioned keys", () => {
    const warning = saveSession(sampleSession);
    expect(warning).toBeNull();

    expect(window.localStorage.getItem("copilot.pos.v1")).toBeTruthy();
    expect(window.localStorage.getItem("copilot.events.v1")).toBeTruthy();
    expect(window.localStorage.getItem("copilot.settings.v1")).toBeTruthy();
    expect(window.localStorage.getItem("copilot.approvals.v1")).toBeTruthy();

    const loaded = loadSession(DEFAULT_SETTINGS);
    expect(loaded).toEqual(sampleSession);
  });

  it("recovers safely when localStorage contains corrupted JSON or empty rows", () => {
    expect(loadSession(DEFAULT_SETTINGS)).toBeNull();

    window.localStorage.setItem("copilot.pos.v1", "{not-valid-json");
    expect(loadSession(DEFAULT_SETTINGS)).toBeNull();
  });

  it("returns a non-blocking warning instead of throwing when storage quota is exceeded", () => {
    Object.defineProperty(globalThis, "window", {
      value: { localStorage: createMockStorage({ failOnWrite: true }) },
      configurable: true,
      writable: true,
    });

    const warning = saveSession(sampleSession);
    expect(warning).toContain("could not save");
  });
});
