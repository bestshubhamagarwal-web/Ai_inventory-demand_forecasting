import { describe, expect, it } from "vitest";
import { parseEventsCsv } from "@/lib/csv/parseEvents";

describe("parseEventsCsv", () => {
  it("parses aliases, single-day defaults, pipe/comma categories, and store-wide events", () => {
    const csv = [
      "date,end_date,name,type,impact,categories",
      "2026-12-20,2026-12-26,University Finals,exam,1.35,Beverages|Snacks",
      "2026-12-28,,Holiday Rush,holiday,1.50,all",
      "2026-12-30,,Post-Holiday Drop,seasonal,0.75,",
    ].join("\n");

    const result = parseEventsCsv(csv);
    expect(result.fatal).toBeUndefined();
    expect(result.issues).toHaveLength(0);
    expect(result.rows).toHaveLength(3);
    expect(result.rows[0].affectedCategories).toEqual(["Beverages", "Snacks"]);
    expect(result.rows[1].endDate).toBe("2026-12-28");
    expect(result.rows[2].expectedImpactMultiplier).toBe(0.75);
    expect(result.rows[2].affectedCategories).toEqual([]);
  });

  it("rejects non-positive multipliers and end dates before start dates without failing valid rows", () => {
    const csv = [
      "date,end_date,event_name,event_type,expected_impact_multiplier,affected_categories",
      "2026-12-20,2026-12-22,Valid Event,promo,1.2,Snacks",
      "2026-12-20,2026-12-22,Zero Mult,promo,0,Snacks",
      "2026-12-25,2026-12-20,Reversed,promo,1.2,Snacks",
    ].join("\n");

    const result = parseEventsCsv(csv);
    expect(result.rows).toHaveLength(1);
    expect(result.issues).toHaveLength(2);
  });

  it("returns fatal error when required columns are missing", () => {
    const csv = "date,event_name\n2026-12-20,Missing Columns";
    const result = parseEventsCsv(csv);
    expect(result.fatal).toContain("expected_impact_multiplier");
    expect(result.fatal).toContain("affected_categories");
  });
});
