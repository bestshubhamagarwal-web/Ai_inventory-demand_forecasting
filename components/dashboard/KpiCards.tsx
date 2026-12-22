"use client";

import { AlertTriangle, DollarSign, PackagePlus, TrendingDown } from "lucide-react";
import { useForecast } from "@/context/ForecastProvider";

function formatCurrency(value: number): string {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    maximumFractionDigits: value >= 1000 ? 0 : 2,
  }).format(value);
}

function formatNumber(value: number): string {
  return new Intl.NumberFormat("en-US").format(Math.round(value));
}

export function KpiCards() {
  const { portfolio } = useForecast();
  if (!portfolio) return null;

  const { kpis, skus } = portfolio;
  const criticalCount = skus.filter((s) => s.risk === "critical").length;
  const warningCount = skus.filter((s) => s.risk === "warning").length;
  const approvedUnits = skus.reduce((sum, s) => sum + s.approvedReorderQty, 0);

  return (
    <section
      aria-label="Portfolio KPIs"
      className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4"
    >
      <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-card)] p-4 shadow-2xs">
        <div className="flex items-center justify-between text-xs font-medium text-[var(--ink-muted)]">
          <span>SKUs at Risk</span>
          <AlertTriangle className="h-4 w-4 text-[var(--ink-muted)]" />
        </div>
        <div className="mt-2 flex items-baseline gap-2">
          <span className="text-2xl font-semibold tracking-tight tabular-nums text-[var(--ink-primary)]">
            {formatNumber(kpis.skusAtRisk)}
          </span>
          <span className="text-xs text-[var(--ink-muted)]">of {skus.length} SKUs</span>
        </div>
        <p className="mt-1.5 text-xs text-[var(--ink-secondary)]">
          {criticalCount} critical · {warningCount} reorder soon
        </p>
      </div>

      <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-card)] p-4 shadow-2xs">
        <div className="flex items-center justify-between text-xs font-medium text-[var(--ink-muted)]">
          <span>Projected Lost Revenue (at cost)</span>
          <TrendingDown className="h-4 w-4 text-[var(--ink-muted)]" />
        </div>
        <div className="mt-2 text-2xl font-semibold tracking-tight tabular-nums text-[var(--ink-primary)]">
          {formatCurrency(kpis.lostRevenueAtCost)}
        </div>
        <p className="mt-1.5 text-xs text-[var(--ink-secondary)]">
          {kpis.lostRevenueMissingCost > 0
            ? `${kpis.lostRevenueMissingCost} at-risk SKU${kpis.lostRevenueMissingCost === 1 ? "" : "s"} omitted (no unit cost)`
            : "Valued at unit cost during lead time"}
        </p>
      </div>

      <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-card)] p-4 shadow-2xs">
        <div className="flex items-center justify-between text-xs font-medium text-[var(--ink-muted)]">
          <span>Suggested Reorder Units</span>
          <PackagePlus className="h-4 w-4 text-[var(--ink-muted)]" />
        </div>
        <div className="mt-2 text-2xl font-semibold tracking-tight tabular-nums text-[var(--ink-primary)]">
          {formatNumber(kpis.suggestedReorderUnits)}
        </div>
        <p className="mt-1.5 text-xs text-[var(--ink-secondary)] tabular-nums">
          Approved for PO: {formatNumber(approvedUnits)} units
        </p>
      </div>

      <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-card)] p-4 shadow-2xs">
        <div className="flex items-center justify-between text-xs font-medium text-[var(--ink-muted)]">
          <span>Capital Required</span>
          <DollarSign className="h-4 w-4 text-[var(--ink-muted)]" />
        </div>
        <div className="mt-2 text-2xl font-semibold tracking-tight tabular-nums text-[var(--ink-primary)]">
          {formatCurrency(kpis.capitalRequired)}
        </div>
        <p className="mt-1.5 text-xs text-[var(--ink-secondary)]">
          {kpis.capitalMissingCost > 0
            ? `${kpis.capitalMissingCost} ordered SKU${kpis.capitalMissingCost === 1 ? "" : "s"} omitted (no unit cost)`
            : "Based on approved PO quantities"}
        </p>
      </div>
    </section>
  );
}
