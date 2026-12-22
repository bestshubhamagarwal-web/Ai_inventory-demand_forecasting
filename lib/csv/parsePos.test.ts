import { describe, expect, it } from "vitest";
import { parsePosCsv } from "@/lib/csv/parsePos";
import { aggregateSkus } from "@/lib/forecast/aggregate";
import { DEFAULT_SETTINGS } from "@/lib/forecast/defaults";
import { forecastPortfolio } from "@/lib/forecast/engine";

describe("parsePosCsv", () => {
  it("maps header aliases, preserves valid rows, sums duplicate dates via aggregate, and takes latest stock", () => {
    const csv = [
      "sale_date,sku,product,category,qty,on_hand,lead_time,cost",
      "2026-12-10,SKU-104,Cold Brew Coffee,Beverages,8,60,5,2.40",
      "2026-12-10,SKU-104,Cold Brew Coffee,Beverages,4,56,5,2.40",
      "12/11/2026,SKU-104,Cold Brew Coffee,Beverages,12,45,4.6,2.50",
      "2026-12-12,SKU-200,Trail Mix,Snacks,6,30,3,",
    ].join("\n");

    const result = parsePosCsv(csv);
    expect(result.fatal).toBeUndefined();
    expect(result.issues).toHaveLength(0);
    expect(result.rows).toHaveLength(4);

    // Lead time rounded to integer (4.6 -> 5); missing cost becomes null
    expect(result.rows[2].leadTimeDays).toBe(5);
    expect(result.rows[3].unitCost).toBeNull();

    const snapshots = aggregateSkus(result.rows);
    const coffee = snapshots.find((s) => s.skuId === "SKU-104")!;
    expect(coffee.currentStock).toBe(45);
    expect(coffee.history).toEqual([
      { date: "2026-12-10", unitsSold: 12 },
      { date: "2026-12-11", unitsSold: 12 },
    ]);

    const portfolio = forecastPortfolio(result.rows, [], DEFAULT_SETTINGS, {}, "2026-12-18");
    expect(portfolio.skus).toHaveLength(2);
  });

  it("returns fatal error with canonical names when required columns are missing", () => {
    const csv = "date,sku_id,product_name\n2026-12-10,SKU-1,Item";
    const result = parsePosCsv(csv);
    expect(result.fatal).toContain("category");
    expect(result.fatal).toContain("units_sold");
    expect(result.fatal).toContain("current_stock");
    expect(result.fatal).toContain("lead_time_days");
    expect(result.rows).toHaveLength(0);
  });

  it("keeps valid rows and reports specific row issues for bad dates, negative units, or blank stock", () => {
    const csv = [
      "date,sku_id,product_name,category,units_sold,current_stock,lead_time_days",
      "2026-12-10,SKU-1,Good Item,Snacks,5,20,3",
      "not-a-date,SKU-2,Bad Date,Snacks,5,20,3",
      "2026-12-10,SKU-3,Negative Units,Snacks,-2,20,3",
      "2026-12-10,SKU-4,Blank Stock,Snacks,5,,3",
      "2026-12-10,SKU-5,Zero Lead,Snacks,5,20,0",
    ].join("\n");

    const result = parsePosCsv(csv);
    expect(result.fatal).toBeUndefined();
    expect(result.rows).toHaveLength(1);
    expect(result.rows[0].skuId).toBe("SKU-1");
    expect(result.issues).toHaveLength(4);
    expect(result.issues[0].row).toBe(3);
    expect(result.issues[1].message).toContain("units_sold");
    expect(result.issues[2].message).toContain("current_stock");
    expect(result.issues[3].message).toContain("lead_time_days");
  });

  it("handles quoted commas, trims case-sensitive sku_id, and distinguishes unit_cost 0 from blank null", () => {
    const csv = [
      " date , sku_id , product_name , category , units_sold , current_stock , lead_time_days , unit_cost ",
      '2026-12-10, SKU-104 ,"Eggs, 12 count",Grocery,10,50,3,0',
      "2026-12-10, sku-104 ,Lowercase SKU,Grocery,5,20,0.4,",
    ].join("\n");

    const result = parsePosCsv(csv);
    expect(result.fatal).toBeUndefined();
    expect(result.issues).toHaveLength(0);
    expect(result.rows).toHaveLength(2);
    expect(result.rows[0].skuId).toBe("SKU-104");
    expect(result.rows[0].productName).toBe("Eggs, 12 count");
    expect(result.rows[0].unitCost).toBe(0);
    expect(result.rows[1].skuId).toBe("sku-104");
    expect(result.rows[1].leadTimeDays).toBe(1);
    expect(result.rows[1].unitCost).toBeNull();
  });
});
