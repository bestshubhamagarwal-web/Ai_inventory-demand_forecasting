import { describe, expect, it, vi } from "vitest";
import { purchaseOrderCsv, purchaseOrderFilename } from "@/lib/csv/exportPo";
import { parsePosCsv } from "@/lib/csv/parsePos";
import { generateDemo } from "@/lib/demo/sampleData";
import { answerLocally } from "@/lib/explain/intents";
import { addDays, formatDisplayDate } from "@/lib/forecast/dates";
import { DEFAULT_SETTINGS } from "@/lib/forecast/defaults";
import { forecastPortfolio } from "@/lib/forecast/engine";
import { saveSession } from "@/lib/storage/persist";
import type { DemandEvent, SalesRow } from "@/lib/types";

describe("Phase 7 acceptance session & Architecture §13 invariants", () => {
  const asOf = "2026-12-18";

  it("step 1: demo dataset yields all four risk states, KPIs, and grounded critical template", () => {
    const { rows, events } = generateDemo(asOf);
    const portfolio = forecastPortfolio(rows, events, DEFAULT_SETTINGS, {}, asOf);

    const risks = new Set(portfolio.skus.map((s) => s.risk));
    expect(risks.has("critical")).toBe(true);
    expect(risks.has("warning")).toBe(true);
    expect(risks.has("healthy")).toBe(true);
    expect(risks.has("overstock")).toBe(true);
    expect(portfolio.kpis.skusAtRisk).toBeGreaterThanOrEqual(2);
    expect(portfolio.kpis.suggestedReorderUnits).toBeGreaterThan(0);

    const critical = portfolio.skus.find((s) => s.skuId === "SKU-104") ?? portfolio.skus[0];
    expect(critical.risk).toBe("critical");
    expect(critical.explanation.source).toBe("template");
    expect(critical.explanation.text).toContain(critical.productName);
    expect(critical.explanation.text).toContain(String(critical.suggestedReorderQty));
    expect(critical.explanation.text).toContain(`${critical.leadTimeDays}-day`);
    expect(critical.explanation.text).toContain("Local University Exam Cycle");
  });

  it("steps 2–4: alias CSV parses, missing-column CSV fails fatally, partial bad-row CSV skips specifically", () => {
    const aliasCsv = [
      "sale_date,sku,product,category,qty,on_hand,lead_time,cost",
      "2026-12-16,SKU-104,Cold Brew Coffee,Beverages,12,45,5,2.40",
      "2026-12-17,SKU-201,Tortilla Chips,Snacks,10,30,4,",
      "2026-12-17,SKU-301,Dorm Desk Lamp,Household,0,25,5,10.00",
    ].join("\n");
    const aliasParsed = parsePosCsv(aliasCsv);
    expect(aliasParsed.fatal).toBeUndefined();
    expect(aliasParsed.rows).toHaveLength(3);

    const missingColCsv = "date,sku_id,product_name,category,units_sold\n2026-12-17,SKU-1,A,Snacks,5";
    const missingParsed = parsePosCsv(missingColCsv);
    expect(missingParsed.rows).toHaveLength(0);
    expect(missingParsed.fatal).toContain("current_stock");
    expect(missingParsed.fatal).toContain("lead_time_days");

    const badRowsCsv = [
      "date,sku_id,product_name,category,units_sold,current_stock,lead_time_days,unit_cost",
      "2026-12-17,SKU-104,Cold Brew Coffee,Beverages,12,45,5,2.40",
      "2026-02-31,SKU-104,Cold Brew Coffee,Beverages,10,45,5,2.40",
      "2026-12-17,SKU-201,Tortilla Chips,Snacks,-5,30,4,",
      "2026-12-17,SKU-BAD,No Stock,Snacks,5,,4,1.25",
    ].join("\n");
    const badParsed = parsePosCsv(badRowsCsv);
    expect(badParsed.fatal).toBeUndefined();
    expect(badParsed.rows).toHaveLength(1);
    expect(badParsed.issues).toHaveLength(3);
    expect(badParsed.issues.map((i) => i.message).join(" | ")).toMatch(/date|negative|stock/i);
  });

  it("steps 5–7: events, coverage change, approval preservation, PO export, and offline copilot", () => {
    const rows: SalesRow[] = [
      {
        date: "2026-12-17",
        skuId: "SKU-104",
        productName: "Cold Brew Coffee",
        category: "Beverages",
        unitsSold: 12,
        currentStock: 45,
        leadTimeDays: 5,
        unitCost: 2.4,
      },
      {
        date: "2026-12-17",
        skuId: "SKU-201",
        productName: "Tortilla Chips",
        category: "Snacks",
        unitsSold: 10,
        currentStock: 30,
        leadTimeDays: 4,
        unitCost: null,
      },
      {
        date: "2026-12-17",
        skuId: "SKU-301",
        productName: "Dorm Desk Lamp",
        category: "Household",
        unitsSold: 0,
        currentStock: 25,
        leadTimeDays: 5,
        unitCost: 10,
      },
    ];
    const events: DemandEvent[] = [
      {
        id: "e1",
        startDate: addDays(asOf, 1),
        endDate: addDays(asOf, 5),
        eventName: "Campus Promo",
        eventType: "promo",
        expectedImpactMultiplier: 2.0,
        affectedCategories: ["Beverages", "Snacks"],
      },
      {
        id: "e2",
        startDate: addDays(asOf, 1),
        endDate: addDays(asOf, 5),
        eventName: "Holiday Rush",
        eventType: "holiday",
        expectedImpactMultiplier: 2.0,
        affectedCategories: [],
      },
    ];

    const approvals: Record<string, number> = { "SKU-104": 0, "SKU-201": 220 };
    const updatedSettings = { ...DEFAULT_SETTINGS, targetCoverageDays: 20 };
    const portfolio = forecastPortfolio(rows, events, updatedSettings, approvals, asOf);

    // Multiplier product 2.0 * 2.0 = 4.0 must clamp to 3.0 before scaling
    const coldBrew = portfolio.skus.find((s) => s.skuId === "SKU-104")!;
    expect(coldBrew.dailyForecast[0].adjusted).toBeCloseTo(coldBrew.dailyForecast[0].baseline * 3.0, 1);
    expect(coldBrew.approvedReorderQty).toBe(0);

    // Zero-demand SKU shows em dash for display date and reorder quantity 0
    const lamp = portfolio.skus.find((s) => s.skuId === "SKU-301")!;
    expect(lamp.projectedDailyDemand).toBe(0);
    expect(lamp.stockoutDate).toBeNull();
    expect(formatDisplayDate(lamp.stockoutDate)).toBe("—");
    expect(lamp.suggestedReorderQty).toBe(0);

    // Export omits explicit 0 line, leaves blank line_cost when unitCost is missing
    const poCsv = purchaseOrderCsv(portfolio.skus);
    const lines = poCsv.trim().split(/\r?\n/);
    expect(lines[0]).toBe(
      "sku_id,product_name,category,approved_reorder_qty,unit_cost,line_cost,risk,days_of_cover,stockout_date",
    );
    expect(poCsv).not.toContain("SKU-104");
    expect(poCsv).toContain("SKU-201,Tortilla Chips,Snacks,220,,,");
    expect(purchaseOrderFilename(asOf)).toBe("purchase_order_2026-12-18.csv");

    // Offline copilot answers lead-time what-if & snacks risk without mutating live rows
    const beforeLead = rows.map((r) => r.leadTimeDays);
    const whatIf = answerLocally("What happens if supplier lead time increases by 2 days?", {
      rows,
      events,
      settings: updatedSettings,
      approvals,
      asOf,
      skus: portfolio.skus,
    });
    expect(whatIf?.text).toContain("live plan has not been changed");
    expect(rows.map((r) => r.leadTimeDays)).toEqual(beforeLead);

    const snacksRisk = answerLocally("Which snacks are most at risk next week?", {
      rows,
      events,
      settings: updatedSettings,
      approvals,
      asOf,
      skus: portfolio.skus,
    });
    expect(snacksRisk?.text).toContain("Tortilla Chips");
  });

  it("enforces unrounded cover boundary, critical-over-overstock precedence, and quota fallback", () => {
    // Unrounded cover 5.04 > leadTimeDays 5 => warning (not critical)
    const boundaryRow: SalesRow = {
      date: "2026-12-17",
      skuId: "SKU-BOUND",
      productName: "Boundary Item",
      category: "Grocery",
      unitsSold: 100,
      currentStock: 504,
      leadTimeDays: 5,
      unitCost: 1,
    };
    const boundarySku = forecastPortfolio([boundaryRow], [], DEFAULT_SETTINGS, {}, asOf).skus[0];
    expect(boundarySku.daysOfCover).toBeCloseTo(5.04, 2);
    expect(boundarySku.risk).toBe("warning");

    // Critical/warning wins over overstockCoverDays (60): leadTime 65, cover 62 => critical
    const precedenceRow: SalesRow = {
      date: "2026-12-17",
      skuId: "SKU-PREC",
      productName: "Long Lead Item",
      category: "Household",
      unitsSold: 10,
      currentStock: 620,
      leadTimeDays: 65,
      unitCost: 5,
    };
    const precedenceSku = forecastPortfolio([precedenceRow], [], DEFAULT_SETTINGS, {}, asOf).skus[0];
    expect(precedenceSku.daysOfCover).toBeCloseTo(62, 1);
    expect(precedenceSku.risk).toBe("critical");

    // Storage quota failure returns non-blocking note without throwing
    const quotaStorage = {
      getItem: () => null,
      setItem: () => {
        throw new DOMException("Quota exceeded", "QuotaExceededError");
      },
      removeItem: () => {},
    } as unknown as Storage;
    vi.stubGlobal("window", { localStorage: quotaStorage });
    try {
      const warning = saveSession({
        rows: [boundaryRow],
        events: [],
        settings: DEFAULT_SETTINGS,
        approvals: {},
      });
      expect(warning).toMatch(/could not save|storage/i);
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
