import Papa from "papaparse";
import type { SkuForecast } from "@/lib/types";

export const PO_COLUMNS = [
  "sku_id",
  "product_name",
  "category",
  "approved_reorder_qty",
  "unit_cost",
  "line_cost",
  "risk",
  "days_of_cover",
  "stockout_date",
] as const;

export function purchaseOrderCsv(skus: SkuForecast[]): string {
  const records = skus
    .filter((sku) => sku.approvedReorderQty > 0)
    .map((sku) => ({
      sku_id: sku.skuId,
      product_name: sku.productName,
      category: sku.category,
      approved_reorder_qty: sku.approvedReorderQty,
      unit_cost: sku.unitCost ?? "",
      line_cost: sku.unitCost == null ? "" : roundMoney(sku.approvedReorderQty * sku.unitCost),
      risk: sku.risk,
      days_of_cover: Number.isFinite(sku.daysOfCover) ? Math.round(sku.daysOfCover * 10) / 10 : "",
      stockout_date: sku.stockoutDate ?? "",
    }));

  return Papa.unparse(records, {
    columns: [...PO_COLUMNS],
  });
}

export function purchaseOrderFilename(exportedOn: string): string {
  return `purchase_order_${exportedOn}.csv`;
}

export function downloadPurchaseOrderCsv(skus: SkuForecast[], exportedOn: string): boolean {
  if (typeof window === "undefined" || typeof document === "undefined") return false;
  const csv = purchaseOrderCsv(skus);
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = purchaseOrderFilename(exportedOn);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
  return true;
}

function roundMoney(value: number): number {
  return Math.round(value * 100) / 100;
}
