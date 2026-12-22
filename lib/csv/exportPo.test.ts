import Papa from "papaparse";
import { describe, expect, it } from "vitest";
import { PO_COLUMNS, purchaseOrderCsv, purchaseOrderFilename } from "@/lib/csv/exportPo";
import { parseEventsCsv } from "@/lib/csv/parseEvents";
import { parsePosCsv } from "@/lib/csv/parsePos";
import { DEFAULT_SETTINGS } from "@/lib/forecast/defaults";
import { forecastPortfolio } from "@/lib/forecast/engine";
import { addDays } from "@/lib/forecast/dates";
import type { SalesRow } from "@/lib/types";

describe("purchaseOrderCsv", () => {
  const asOf = "2026-12-18";

  function makeRows(skuId: string, name: string, units: number, stock: number, cost: number | null): SalesRow[] {
    return Array.from({ length: 14 }, (_, i) => ({
      date: addDays(asOf, -(i + 1)),
      skuId,
      productName: name,
      category: "Beverages",
      unitsSold: units,
      currentStock: stock,
      leadTimeDays: 5,
      unitCost: cost,
    }));
  }

  it("skips zero approvals, preserves input sort order, and leaves line_cost blank when unit_cost is absent", () => {
    const rows = [
      ...makeRows("SKU-A", "Priced Coffee", 10, 20, 2.5),
      ...makeRows("SKU-B", "No Cost Tea", 10, 25, null),
      ...makeRows("SKU-C", "Cleared Line", 10, 15, 3.0),
    ];

    const portfolio = forecastPortfolio(rows, [], DEFAULT_SETTINGS, { "SKU-C": 0 }, asOf);
    // Custom reverse sort to ensure export follows caller-provided sort order
    const ordered = [...portfolio.skus].sort((a, b) => b.skuId.localeCompare(a.skuId));

    const csv = purchaseOrderCsv(ordered);
    const parsed = Papa.parse<Record<string, string>>(csv, { header: true });

    expect(parsed.meta.fields).toEqual([...PO_COLUMNS]);
    // SKU-C has approvedReorderQty = 0 -> must be skipped
    expect(parsed.data.map((r) => r.sku_id)).toEqual(["SKU-B", "SKU-A"]);

    const noCostRow = parsed.data[0];
    expect(noCostRow.unit_cost).toBe("");
    expect(noCostRow.line_cost).toBe("");

    const pricedRow = parsed.data[1];
    expect(Number(pricedRow.line_cost)).toBeCloseTo(
      Number(pricedRow.approved_reorder_qty) * 2.5,
      2,
    );

    expect(purchaseOrderFilename("2026-12-18")).toBe("purchase_order_2026-12-18.csv");
  });

  it("round-trips raw POS + events CSV strings through forecastPortfolio to purchaseOrderCsv including quoted product names", () => {
    const posCsv = [
      "sale_date,sku,product,category,qty,on_hand,lead_time,cost",
      '2026-12-16,SKU-104,"Cold Brew, 12oz",Beverages,14,45,5,2.4',
      '2026-12-17,SKU-104,"Cold Brew, 12oz",Beverages,14,45,5,2.4',
      '2026-12-17,SKU-330,"Eggs, 12 count",Grocery,10,20,3,',
    ].join("\n");

    const eventsCsv = [
      "date,end_date,event_name,event_type,expected_impact_multiplier,affected_categories",
      "2026-12-20,2026-12-26,Local University Exam Cycle,exam,1.35,Beverages|Snacks",
    ].join("\n");

    const pos = parsePosCsv(posCsv);
    const evts = parseEventsCsv(eventsCsv);
    expect(pos.fatal).toBeUndefined();
    expect(evts.fatal).toBeUndefined();

    const portfolio = forecastPortfolio(pos.rows, evts.rows, DEFAULT_SETTINGS, {}, asOf);
    const poString = purchaseOrderCsv(portfolio.skus);
    const parsedPo = Papa.parse<Record<string, string>>(poString, { header: true });

    expect(parsedPo.meta.fields).toEqual([...PO_COLUMNS]);
    expect(parsedPo.data).toHaveLength(2);

    const coldBrew = parsedPo.data.find((r) => r.sku_id === "SKU-104")!;
    expect(coldBrew.product_name).toBe("Cold Brew, 12oz");
    expect(coldBrew.risk).toBe("critical");
    expect(Number(coldBrew.approved_reorder_qty)).toBeGreaterThan(0);
    expect(Number(coldBrew.line_cost)).toBeCloseTo(Number(coldBrew.approved_reorder_qty) * 2.4, 2);

    const eggs = parsedPo.data.find((r) => r.sku_id === "SKU-330")!;
    expect(eggs.product_name).toBe("Eggs, 12 count");
    expect(eggs.unit_cost).toBe("");
    expect(eggs.line_cost).toBe("");
  });
});
