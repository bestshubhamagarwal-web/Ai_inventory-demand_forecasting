export type RiskStatus = "critical" | "warning" | "healthy" | "overstock";

export type SalesRow = {
  date: string;
  skuId: string;
  productName: string;
  category: string;
  unitsSold: number;
  currentStock: number;
  leadTimeDays: number;
  unitCost: number | null;
};

export type DemandEvent = {
  id: string;
  startDate: string;
  endDate: string;
  eventName: string;
  eventType: string;
  expectedImpactMultiplier: number;
  affectedCategories: string[];
};

export type DailySale = {
  date: string;
  unitsSold: number;
};

export type SkuSnapshot = {
  skuId: string;
  productName: string;
  category: string;
  currentStock: number;
  leadTimeDays: number;
  unitCost: number | null;
  history: DailySale[];
};

export type DailyForecast = {
  date: string;
  baseline: number;
  adjusted: number;
  events: string[];
};

export type ForecastSettings = {
  targetCoverageDays: number;
  safetyStockDays: number;
  velocityWeight7: number;
  velocityWeight30: number;
  warningBufferDays: number;
  overstockCoverDays: number;
  dowClampMin: number;
  dowClampMax: number;
  multiplierCap: number;
  chartDays: number;
};

export type SkuExplanation = {
  text: string;
  source: "template" | "model";
};

export type SkuForecast = {
  skuId: string;
  productName: string;
  category: string;
  currentStock: number;
  leadTimeDays: number;
  unitCost: number | null;
  history: DailySale[];
  avg7: number;
  avg30: number;
  projectedDailyDemand: number;
  dailyForecast: DailyForecast[];
  daysOfCover: number;
  stockoutDate: string | null;
  risk: RiskStatus;
  safetyStock: number;
  targetCoverageDays: number;
  suggestedReorderQty: number;
  approvedReorderQty: number;
  unitsAtRisk: number;
  lostRevenue: number | null;
  explanation: SkuExplanation;
};

export type PortfolioKpis = {
  skusAtRisk: number;
  lostRevenueAtCost: number;
  lostRevenueMissingCost: number;
  suggestedReorderUnits: number;
  capitalRequired: number;
  capitalMissingCost: number;
};

export type PortfolioForecast = {
  asOf: string;
  skus: SkuForecast[];
  kpis: PortfolioKpis;
};

export type CsvIssue = {
  row: number;
  message: string;
};

export type CsvParseResult<T> = {
  rows: T[];
  issues: CsvIssue[];
  fatal?: string;
};
