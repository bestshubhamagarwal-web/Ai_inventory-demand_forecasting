import type { DemandEvent } from "@/lib/types";

export function eventsOnDate(events: DemandEvent[], date: string, category: string): DemandEvent[] {
  const normalized = category.trim().toLowerCase();
  return events.filter((event) => {
    if (date < event.startDate || date > event.endDate) return false;
    if (isStoreWide(event.affectedCategories)) return true;
    return event.affectedCategories.some((item) => item.trim().toLowerCase() === normalized);
  });
}

export function combinedMultiplier(events: DemandEvent[], cap: number): number {
  if (events.length === 0) return 1;
  const product = events.reduce((total, event) => total * event.expectedImpactMultiplier, 1);
  return Math.min(product, cap);
}

export function isStoreWide(categories: string[]): boolean {
  if (categories.length === 0) return true;
  return categories.some((category) => {
    const value = category.trim().toLowerCase();
    return value === "all" || value === "*";
  });
}
