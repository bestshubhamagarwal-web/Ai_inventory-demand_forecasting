export const POS_ALIASES: Record<string, string> = {
  date: "date",
  sale_date: "date",
  order_date: "date",
  sku_id: "skuId",
  sku: "skuId",
  item_id: "skuId",
  product_name: "productName",
  product: "productName",
  name: "productName",
  item_name: "productName",
  category: "category",
  units_sold: "unitsSold",
  qty: "unitsSold",
  quantity: "unitsSold",
  units: "unitsSold",
  current_stock: "currentStock",
  stock: "currentStock",
  on_hand: "currentStock",
  lead_time_days: "leadTimeDays",
  lead_time: "leadTimeDays",
  unit_cost: "unitCost",
  cost: "unitCost",
};

export const EVENT_ALIASES: Record<string, string> = {
  date: "date",
  end_date: "endDate",
  event_name: "eventName",
  name: "eventName",
  event: "eventName",
  event_type: "eventType",
  type: "eventType",
  expected_impact_multiplier: "multiplier",
  multiplier: "multiplier",
  impact: "multiplier",
  affected_categories: "categories",
  categories: "categories",
  category: "categories",
};

export function normalizeHeader(header: string): string {
  return header.trim().toLowerCase().replace(/\s+/g, "_");
}
