import Papa from "papaparse";
import { parseDate } from "@/lib/forecast/dates";
import { EVENT_ALIASES, normalizeHeader } from "@/lib/csv/schema";
import type { CsvParseResult, DemandEvent } from "@/lib/types";

const REQUIRED: Array<{ key: string; label: string }> = [
  { key: "date", label: "date" },
  { key: "eventName", label: "event_name" },
  { key: "multiplier", label: "expected_impact_multiplier" },
  { key: "categories", label: "affected_categories" },
];

export function parseEventsCsv(content: string): CsvParseResult<DemandEvent> {
  const parsed = Papa.parse<Record<string, string>>(content, {
    header: true,
    skipEmptyLines: true,
    transformHeader: normalizeHeader,
  });
  const fields = parsed.meta.fields ?? [];
  const mapped = new Set(fields.map((field) => EVENT_ALIASES[field]).filter(Boolean));
  const missing = REQUIRED.filter((field) => !mapped.has(field.key)).map((field) => field.label);
  if (missing.length > 0) {
    return { rows: [], issues: [], fatal: `Missing required columns: ${missing.join(", ")}.` };
  }

  const rows: DemandEvent[] = [];
  const issues: CsvParseResult<DemandEvent>["issues"] = [];
  parsed.data.forEach((record, index) => {
    const rowNumber = index + 2;
    const read = (key: string) => {
      const header = Object.keys(record).find((field) => EVENT_ALIASES[field] === key);
      return header ? String(record[header] ?? "").trim() : "";
    };
    const startRaw = read("date");
    const startDate = parseDate(startRaw);
    const endRaw = read("endDate");
    const endDate = endRaw ? parseDate(endRaw) : startDate;
    const eventName = read("eventName");
    const eventType = read("eventType") || "local";
    const multiplierRaw = read("multiplier");
    const multiplier = multiplierRaw === "" ? Number.NaN : Number(multiplierRaw);
    const categories = read("categories")
      .split(/[|,]/)
      .map((item) => item.trim())
      .filter(Boolean);

    if (!startDate || !endDate) {
      issues.push({ row: rowNumber, message: `Bad or missing date ("${startRaw || endRaw}").` });
      return;
    }
    if (!eventName) {
      issues.push({ row: rowNumber, message: "Missing event_name." });
      return;
    }
    if (endDate < startDate) {
      issues.push({ row: rowNumber, message: `${eventName} ends before it starts.` });
      return;
    }
    if (!Number.isFinite(multiplier) || multiplier <= 0) {
      issues.push({ row: rowNumber, message: `${eventName} has an invalid multiplier.` });
      return;
    }

    rows.push({
      id: `event-${rowNumber}-${eventName.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`,
      startDate,
      endDate,
      eventName,
      eventType,
      expectedImpactMultiplier: multiplier,
      affectedCategories: categories,
    });
  });

  return { rows, issues };
}
