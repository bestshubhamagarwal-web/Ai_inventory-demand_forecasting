import Papa from "papaparse";
import { parseDate } from "@/lib/forecast/dates";
import { normalizeHeader, POS_ALIASES } from "@/lib/csv/schema";
import type { CsvParseResult, SalesRow } from "@/lib/types";

const REQUIRED: Array<{ key: string; label: string }> = [
  { key: "date", label: "date" },
  { key: "skuId", label: "sku_id" },
  { key: "productName", label: "product_name" },
  { key: "category", label: "category" },
  { key: "unitsSold", label: "units_sold" },
  { key: "currentStock", label: "current_stock" },
  { key: "leadTimeDays", label: "lead_time_days" },
];

export function parsePosCsv(content: string): CsvParseResult<SalesRow> {
  const parsed = Papa.parse<Record<string, string>>(content, {
    header: true,
    skipEmptyLines: true,
    transformHeader: normalizeHeader,
  });
  const fields = parsed.meta.fields ?? [];
  const mapped = new Set(fields.map((field) => POS_ALIASES[field]).filter(Boolean));
  const missing = REQUIRED.filter((field) => !mapped.has(field.key)).map((field) => field.label);
  if (missing.length > 0) {
    return {
      rows: [],
      issues: [],
      fatal: `Missing required columns: ${missing.join(", ")}.`,
    };
  }

  const rows: SalesRow[] = [];
  const issues: CsvParseResult<SalesRow>["issues"] = [];
  parsed.data.forEach((record, index) => {
    const rowNumber = index + 2;
    const read = (key: string) => {
      const header = Object.keys(record).find((field) => POS_ALIASES[field] === key);
      return header ? String(record[header] ?? "").trim() : "";
    };

    const dateRaw = read("date");
    const date = parseDate(dateRaw);
    const skuId = read("skuId");
    const productName = read("productName");
    const category = read("category");
    const unitsRaw = read("unitsSold");
    const stockRaw = read("currentStock");
    const leadTimeRaw = read("leadTimeDays");
    const costRaw = read("unitCost");

    if (!date) {
      issues.push({ row: rowNumber, message: `Bad or missing date ("${dateRaw}").` });
      return;
    }
    if (!skuId) {
      issues.push({ row: rowNumber, message: "Missing sku_id." });
      return;
    }
    if (!productName || !category) {
      issues.push({ row: rowNumber, message: `${skuId} is missing product_name or category.` });
      return;
    }

    const unitsSold = unitsRaw === "" ? Number.NaN : Number(unitsRaw);
    const currentStock = stockRaw === "" ? Number.NaN : Number(stockRaw);
    const leadTimeDays = leadTimeRaw === "" ? Number.NaN : Number(leadTimeRaw);
    const unitCost = costRaw === "" ? null : Number(costRaw);

    if (!Number.isFinite(unitsSold) || unitsSold < 0) {
      issues.push({ row: rowNumber, message: `${skuId} has an invalid units_sold value.` });
      return;
    }
    if (!Number.isFinite(currentStock) || currentStock < 0) {
      issues.push({ row: rowNumber, message: `${skuId} has an invalid current_stock value.` });
      return;
    }
    if (!Number.isFinite(leadTimeDays) || leadTimeDays <= 0) {
      issues.push({ row: rowNumber, message: `${skuId} has an invalid lead_time_days value.` });
      return;
    }
    if (unitCost != null && (!Number.isFinite(unitCost) || unitCost < 0)) {
      issues.push({ row: rowNumber, message: `${skuId} has an invalid unit_cost value.` });
      return;
    }

    rows.push({
      date,
      skuId,
      productName,
      category,
      unitsSold,
      currentStock,
      leadTimeDays: Math.max(1, Math.round(leadTimeDays)),
      unitCost,
    });
  });

  return { rows, issues };
}
