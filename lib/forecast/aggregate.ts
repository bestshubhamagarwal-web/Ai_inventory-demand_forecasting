import { eachDate } from "@/lib/forecast/dates";
import type { SalesRow, SkuSnapshot } from "@/lib/types";

export function aggregateSkus(rows: SalesRow[]): SkuSnapshot[] {
  const grouped = new Map<string, SalesRow[]>();
  for (const row of rows) {
    const list = grouped.get(row.skuId) ?? [];
    list.push(row);
    grouped.set(row.skuId, list);
  }

  const snapshots: SkuSnapshot[] = [];
  for (const [skuId, skuRows] of grouped) {
    const ordered = [...skuRows].sort((a, b) => a.date.localeCompare(b.date) || 0);
    const latest = ordered[ordered.length - 1];
    const byDate = new Map<string, number>();
    for (const row of ordered) {
      byDate.set(row.date, (byDate.get(row.date) ?? 0) + row.unitsSold);
    }
    const start = ordered[0].date;
    const end = latest.date;
    const history = eachDate(start, end).map((date) => ({
      date,
      unitsSold: byDate.get(date) ?? 0,
    }));

    snapshots.push({
      skuId,
      productName: latest.productName,
      category: latest.category,
      currentStock: latest.currentStock,
      leadTimeDays: latest.leadTimeDays,
      unitCost: latest.unitCost,
      history,
    });
  }

  return snapshots.sort((a, b) => a.productName.localeCompare(b.productName));
}
