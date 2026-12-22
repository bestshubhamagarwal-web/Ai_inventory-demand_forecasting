"use client";

import { useMemo, useState } from "react";
import { ArrowDown, ArrowUp, ArrowUpDown, ChevronRight, RotateCcw, Search } from "lucide-react";
import { type SortField, useForecast } from "@/context/ForecastProvider";
import { StatusBadge } from "@/components/dashboard/StatusBadge";
import { formatDisplayDate } from "@/lib/forecast/dates";
import type { RiskStatus } from "@/lib/types";

const RISK_FILTERS: Array<{ value: RiskStatus | "all"; label: string }> = [
  { value: "all", label: "All statuses" },
  { value: "critical", label: "Critical" },
  { value: "warning", label: "Reorder Soon" },
  { value: "healthy", label: "Healthy" },
  { value: "overstock", label: "Overstocked" },
];

export function SkuTable() {
  const {
    sortedSkus,
    approvals,
    sortField,
    sortDirection,
    setSort,
    setApproval,
    resetApproval,
    selectedSkuId,
    setSelectedSkuId,
  } = useForecast();

  const [query, setQuery] = useState("");
  const [riskFilter, setRiskFilter] = useState<RiskStatus | "all">("all");
  const [categoryFilter, setCategoryFilter] = useState<string>("all");

  const categories = useMemo(
    () => [...new Set(sortedSkus.map((sku) => sku.category))].sort(),
    [sortedSkus],
  );

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return sortedSkus.filter((sku) => {
      if (riskFilter !== "all" && sku.risk !== riskFilter) return false;
      if (categoryFilter !== "all" && sku.category !== categoryFilter) return false;
      if (q) {
        const hay = `${sku.productName} ${sku.skuId} ${sku.category}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [sortedSkus, query, riskFilter, categoryFilter]);

  if (sortedSkus.length === 0) {
    return (
      <section className="rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-card)] px-6 py-14 text-center shadow-2xs">
        <p className="text-sm font-medium text-[var(--ink-primary)]">
          Forecasts and reorder recommendations appear here after data is loaded.
        </p>
        <p className="mt-1 text-xs text-[var(--ink-muted)]">
          Upload a POS sales CSV above or load the sample retail dataset to triage SKUs immediately.
        </p>
      </section>
    );
  }

  const renderSortIcon = (field: SortField) => {
    if (sortField !== field) return <ArrowUpDown className="h-3 w-3 opacity-45" />;
    return sortDirection === "asc" ? (
      <ArrowUp className="h-3 w-3" />
    ) : (
      <ArrowDown className="h-3 w-3" />
    );
  };

  return (
    <section
      aria-label="SKU triage table"
      className="rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-card)] shadow-2xs"
    >
      {/* Toolbar */}
      <div className="flex flex-col gap-3 border-b border-[var(--border-subtle)] p-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="relative flex-1 max-w-sm">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--ink-muted)]" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search product, SKU, or category..."
            aria-label="Search SKUs"
            className="w-full rounded-lg border border-[var(--border-strong)] bg-[var(--surface-card)] py-1.5 pl-8 pr-3 text-xs text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)] focus:border-[var(--ink-primary)] focus:outline-none"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex flex-wrap items-center gap-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-canvas)] p-0.5">
            {RISK_FILTERS.map((opt) => {
              const active = riskFilter === opt.value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => setRiskFilter(opt.value)}
                  className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors cursor-pointer ${
                    active
                      ? "bg-[var(--surface-card)] text-[var(--ink-primary)] shadow-2xs"
                      : "text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]"
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>

          <select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            aria-label="Filter by category"
            className="rounded-lg border border-[var(--border-strong)] bg-[var(--surface-card)] px-2.5 py-1.5 text-xs font-medium text-[var(--ink-primary)] focus:border-[var(--ink-primary)] focus:outline-none"
          >
            <option value="all">All categories</option>
            {categories.map((cat) => (
              <option key={cat} value={cat}>
                {cat}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Table */}
      <div className="overflow-x-auto">
        <table className="w-full border-collapse text-left text-xs">
          <thead>
            <tr className="border-b border-[var(--border-subtle)] bg-[var(--surface-canvas)] text-[11px] font-medium uppercase tracking-wider text-[var(--ink-muted)]">
              <th className="py-2.5 pl-4 pr-3">
                <button
                  type="button"
                  onClick={() => setSort("productName")}
                  className="inline-flex items-center gap-1 hover:text-[var(--ink-primary)] cursor-pointer"
                >
                  Product {renderSortIcon("productName")}
                </button>
              </th>
              <th className="px-3 py-2.5">
                <button
                  type="button"
                  onClick={() => setSort("category")}
                  className="inline-flex items-center gap-1 hover:text-[var(--ink-primary)] cursor-pointer"
                >
                  Category {renderSortIcon("category")}
                </button>
              </th>
              <th className="px-3 py-2.5 text-right">
                <button
                  type="button"
                  onClick={() => setSort("currentStock")}
                  className="inline-flex items-center gap-1 hover:text-[var(--ink-primary)] cursor-pointer"
                >
                  Stock {renderSortIcon("currentStock")}
                </button>
              </th>
              <th className="px-3 py-2.5 text-right">
                <button
                  type="button"
                  onClick={() => setSort("daysOfCover")}
                  className="inline-flex items-center gap-1 hover:text-[var(--ink-primary)] cursor-pointer"
                >
                  Cover {renderSortIcon("daysOfCover")}
                </button>
              </th>
              <th className="px-3 py-2.5">
                <button
                  type="button"
                  onClick={() => setSort("stockoutDate")}
                  className="inline-flex items-center gap-1 hover:text-[var(--ink-primary)] cursor-pointer"
                >
                  Stockout {renderSortIcon("stockoutDate")}
                </button>
              </th>
              <th className="px-3 py-2.5">
                <button
                  type="button"
                  onClick={() => setSort("risk")}
                  className="inline-flex items-center gap-1 hover:text-[var(--ink-primary)] cursor-pointer"
                >
                  Status {renderSortIcon("risk")}
                </button>
              </th>
              <th className="px-3 py-2.5 text-right">
                <button
                  type="button"
                  onClick={() => setSort("suggestedReorderQty")}
                  className="inline-flex items-center gap-1 hover:text-[var(--ink-primary)] cursor-pointer"
                >
                  Suggested {renderSortIcon("suggestedReorderQty")}
                </button>
              </th>
              <th className="py-2.5 pl-3 pr-4 text-right">
                <button
                  type="button"
                  onClick={() => setSort("approvedReorderQty")}
                  className="inline-flex items-center gap-1 hover:text-[var(--ink-primary)] cursor-pointer"
                >
                  Approved PO Qty {renderSortIcon("approvedReorderQty")}
                </button>
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[var(--border-subtle)]">
            {filtered.length === 0 ? (
              <tr>
                <td colSpan={8} className="py-10 text-center text-xs text-[var(--ink-muted)]">
                  No SKUs match the current search or filters.
                </td>
              </tr>
            ) : (
              filtered.map((sku) => {
                const isSelected = selectedSkuId === sku.skuId;
                const isEdited = sku.skuId in approvals && approvals[sku.skuId] !== sku.suggestedReorderQty;
                const coverLabel = Number.isFinite(sku.daysOfCover)
                  ? `${sku.daysOfCover.toFixed(1)}d`
                  : "—";
                const stockoutLabel =
                  sku.projectedDailyDemand === 0 ? "—" : formatDisplayDate(sku.stockoutDate);

                return (
                  <tr
                    key={sku.skuId}
                    onClick={() => setSelectedSkuId(sku.skuId)}
                    className={`cursor-pointer transition-colors ${
                      isSelected ? "bg-[var(--surface-subtle)]" : "hover:bg-[var(--surface-canvas)]"
                    }`}
                  >
                    <td className="py-3 pl-4 pr-3">
                      <div className="flex items-center gap-2">
                        <div className="min-w-0">
                          <div className="font-medium text-[var(--ink-primary)] flex items-center gap-1">
                            <span>{sku.productName}</span>
                            <ChevronRight className="h-3.5 w-3.5 text-[var(--ink-muted)]" />
                          </div>
                          <div className="font-mono text-[11px] text-[var(--ink-muted)]">
                            {sku.skuId} · {sku.leadTimeDays}d lead · {sku.projectedDailyDemand}/day
                          </div>
                        </div>
                      </div>
                    </td>
                    <td className="px-3 py-3 text-[var(--ink-secondary)]">{sku.category}</td>
                    <td className="px-3 py-3 text-right tabular-nums font-medium text-[var(--ink-primary)]">
                      {sku.currentStock}
                    </td>
                    <td className="px-3 py-3 text-right tabular-nums text-[var(--ink-primary)]">
                      {coverLabel}
                    </td>
                    <td className="px-3 py-3 tabular-nums text-[var(--ink-secondary)]">
                      {stockoutLabel}
                    </td>
                    <td className="px-3 py-3">
                      <StatusBadge risk={sku.risk} />
                    </td>
                    <td className="px-3 py-3 text-right tabular-nums text-[var(--ink-secondary)]">
                      {sku.suggestedReorderQty}
                    </td>
                    <td
                      className="py-3 pl-3 pr-4 text-right"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <div className="inline-flex items-center justify-end gap-1.5">
                        <input
                          type="number"
                          min={0}
                          step={1}
                          aria-label={`Approved reorder quantity for ${sku.productName}`}
                          value={sku.approvedReorderQty}
                          onChange={(e) => {
                            const raw = e.target.value;
                            if (raw === "") {
                              setApproval(sku.skuId, 0);
                              return;
                            }
                            const next = Number(raw);
                            if (Number.isFinite(next) && next >= 0) {
                              setApproval(sku.skuId, next);
                            }
                          }}
                          className="w-20 rounded-md border border-[var(--border-strong)] bg-[var(--surface-card)] px-2 py-1 text-right text-xs font-medium tabular-nums text-[var(--ink-primary)] focus:border-[var(--ink-primary)] focus:outline-none"
                        />
                        {isEdited && (
                          <button
                            type="button"
                            title="Reset to suggested quantity"
                            aria-label={`Reset approved quantity for ${sku.productName}`}
                            onClick={() => resetApproval(sku.skuId)}
                            className="rounded p-1 text-[var(--ink-muted)] hover:bg-[var(--surface-subtle)] hover:text-[var(--ink-primary)] cursor-pointer"
                          >
                            <RotateCcw className="h-3 w-3" />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      <div className="flex items-center justify-between border-t border-[var(--border-subtle)] px-4 py-2.5 text-[11px] text-[var(--ink-muted)]">
        <span>
          Showing {filtered.length} of {sortedSkus.length} SKUs · Click any row to inspect 14-day forecast &amp; reasoning
        </span>
        <span className="tabular-nums">
          PO lines &gt; 0: {sortedSkus.filter((s) => s.approvedReorderQty > 0).length}
        </span>
      </div>
    </section>
  );
}
