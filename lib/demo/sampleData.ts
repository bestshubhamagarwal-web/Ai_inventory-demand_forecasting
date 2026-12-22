import { addDays } from "@/lib/forecast/dates";
import type { DemandEvent, SalesRow } from "@/lib/types";

type SkuSeed = {
  skuId: string;
  productName: string;
  category: string;
  base: number;
  stock: number;
  leadTimeDays: number;
  unitCost: number;
  weekendLift: number;
};

const SKUS: SkuSeed[] = [
  { skuId: "SKU-104", productName: "Cold Brew Coffee", category: "Beverages", base: 14, stock: 45, leadTimeDays: 5, unitCost: 2.4, weekendLift: 1.25 },
  { skuId: "SKU-208", productName: "Tortilla Chips", category: "Snacks", base: 12, stock: 18, leadTimeDays: 4, unitCost: 1.8, weekendLift: 1.4 },
  { skuId: "SKU-216", productName: "Salted Peanuts", category: "Snacks", base: 9, stock: 70, leadTimeDays: 6, unitCost: 1.5, weekendLift: 1.2 },
  { skuId: "SKU-110", productName: "Sparkling Water", category: "Beverages", base: 11, stock: 160, leadTimeDays: 7, unitCost: 0.9, weekendLift: 1.3 },
  { skuId: "SKU-118", productName: "Orange Juice", category: "Beverages", base: 8, stock: 140, leadTimeDays: 5, unitCost: 2.1, weekendLift: 1.15 },
  { skuId: "SKU-302", productName: "Whole Milk", category: "Grocery", base: 16, stock: 220, leadTimeDays: 3, unitCost: 1.4, weekendLift: 1.1 },
  { skuId: "SKU-318", productName: "Sourdough Loaf", category: "Grocery", base: 7, stock: 90, leadTimeDays: 2, unitCost: 2.8, weekendLift: 1.45 },
  { skuId: "SKU-330", productName: "Eggs, 12 count", category: "Grocery", base: 10, stock: 150, leadTimeDays: 4, unitCost: 3.2, weekendLift: 1.2 },
  { skuId: "SKU-344", productName: "Basmati Rice", category: "Grocery", base: 4, stock: 80, leadTimeDays: 8, unitCost: 4.5, weekendLift: 1.05 },
  { skuId: "SKU-360", productName: "Canned Tomatoes", category: "Grocery", base: 5, stock: 120, leadTimeDays: 10, unitCost: 1.3, weekendLift: 1 },
  { skuId: "SKU-412", productName: "Dish Soap", category: "Household", base: 3, stock: 70, leadTimeDays: 12, unitCost: 2.6, weekendLift: 1.05 },
  { skuId: "SKU-420", productName: "Paper Towels", category: "Household", base: 1.6, stock: 280, leadTimeDays: 14, unitCost: 3.4, weekendLift: 1.1 },
  { skuId: "SKU-428", productName: "Laundry Pods", category: "Household", base: 10, stock: 80, leadTimeDays: 6, unitCost: 6.5, weekendLift: 1.05 },
  { skuId: "SKU-214", productName: "Dark Chocolate Bar", category: "Snacks", base: 6, stock: 95, leadTimeDays: 7, unitCost: 2.2, weekendLift: 1.35 },
  { skuId: "SKU-122", productName: "Iced Tea", category: "Beverages", base: 9, stock: 130, leadTimeDays: 6, unitCost: 1.6, weekendLift: 1.3 },
  { skuId: "SKU-350", productName: "Greek Yogurt", category: "Grocery", base: 8, stock: 100, leadTimeDays: 4, unitCost: 1.1, weekendLift: 1.15 },
];

export function generateDemo(asOf: string): { rows: SalesRow[]; events: DemandEvent[] } {
  const start = addDays(asOf, -75);
  const end = addDays(asOf, -1);
  const rows: SalesRow[] = [];

  for (const sku of SKUS) {
    let cursor = start;
    while (cursor <= end) {
      const weekend = isWeekend(cursor);
      const noise = 0.92 + (hash(sku.skuId + cursor) % 17) / 100;
      const units = Math.max(0, Math.round(sku.base * (weekend ? sku.weekendLift : 1) * noise));
      rows.push({
        date: cursor,
        skuId: sku.skuId,
        productName: sku.productName,
        category: sku.category,
        unitsSold: units,
        currentStock: sku.stock,
        leadTimeDays: sku.leadTimeDays,
        unitCost: sku.unitCost,
      });
      cursor = addDays(cursor, 1);
    }
  }

  const events: DemandEvent[] = [
    {
      id: "exam-cycle",
      startDate: addDays(asOf, 3),
      endDate: addDays(asOf, 9),
      eventName: "Local University Exam Cycle",
      eventType: "exam",
      expectedImpactMultiplier: 1.35,
      affectedCategories: ["Beverages", "Snacks"],
    },
    {
      id: "holiday-rush",
      startDate: addDays(asOf, 12),
      endDate: addDays(asOf, 12),
      eventName: "Holiday Rush",
      eventType: "holiday",
      expectedImpactMultiplier: 1.5,
      affectedCategories: [],
    },
  ];

  return { rows, events };
}

function isWeekend(iso: string): boolean {
  const day = new Date(`${iso}T00:00:00Z`).getUTCDay();
  return day === 0 || day === 6;
}

function hash(value: string): number {
  let total = 0;
  for (let index = 0; index < value.length; index += 1) {
    total = (total * 33 + value.charCodeAt(index)) % 997;
  }
  return total;
}
