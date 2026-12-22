"use client";

import { useEffect, useMemo, useState } from "react";
import {
  CartesianGrid,
  Line,
  LineChart,
  ReferenceDot,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { CalendarClock, Sparkles, X } from "lucide-react";
import { useForecast } from "@/context/ForecastProvider";
import { StatusBadge } from "@/components/dashboard/StatusBadge";
import { formatDisplayDate } from "@/lib/forecast/dates";

type ChartPoint = {
  date: string;
  label: string;
  historical: number | null;
  baseline: number | null;
  adjusted: number | null;
  events: string[];
};

export function SkuDetailDrawer() {
  const { selectedSku, setSelectedSkuId, setApproval, aiExplaining } = useForecast();
  const [historyWindow, setHistoryWindow] = useState<30 | 90>(30);

  useEffect(() => {
    if (!selectedSku) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setSelectedSkuId(null);
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [selectedSku, setSelectedSkuId]);

  const chartData = useMemo<ChartPoint[]>(() => {
    if (!selectedSku) return [];
    const slicedHistory =
      selectedSku.history.length > historyWindow
        ? selectedSku.history.slice(selectedSku.history.length - historyWindow)
        : selectedSku.history;

    const points: ChartPoint[] = slicedHistory.map((pt) => ({
      date: pt.date,
      label: formatDisplayDate(pt.date),
      historical: pt.unitsSold,
      baseline: null,
      adjusted: null,
      events: [],
    }));

    // Bridge last historical point into the forecast line for visual continuity
    const lastHist = slicedHistory[slicedHistory.length - 1];
    if (lastHist && selectedSku.dailyForecast.length > 0) {
      points[points.length - 1] = {
        ...points[points.length - 1],
        baseline: lastHist.unitsSold,
        adjusted: lastHist.unitsSold,
      };
    }

    for (const fc of selectedSku.dailyForecast) {
      points.push({
        date: fc.date,
        label: formatDisplayDate(fc.date),
        historical: null,
        baseline: fc.baseline,
        adjusted: fc.adjusted,
        events: fc.events,
      });
    }
    return points;
  }, [selectedSku, historyWindow]);

  const eventPoints = useMemo(
    () => chartData.filter((pt) => pt.events.length > 0 && pt.adjusted != null),
    [chartData],
  );

  if (!selectedSku) return null;

  const coverLabel = Number.isFinite(selectedSku.daysOfCover)
    ? `${selectedSku.daysOfCover.toFixed(1)} days`
    : "—";
  const stockoutLabel =
    selectedSku.projectedDailyDemand === 0 ? "—" : formatDisplayDate(selectedSku.stockoutDate);

  return (
    <div className="fixed inset-0 z-40 flex justify-end">
      <div
        className="fixed inset-0 bg-slate-900/25 backdrop-blur-[1px]"
        onClick={() => setSelectedSkuId(null)}
        aria-hidden="true"
      />

      <aside
        role="dialog"
        aria-label={`Details for ${selectedSku.productName}`}
        className="relative z-10 flex h-full w-full max-w-xl flex-col border-l border-[var(--border-subtle)] bg-[var(--surface-card)] shadow-2xl"
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-3 border-b border-[var(--border-subtle)] px-5 py-4">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-base font-semibold tracking-tight text-[var(--ink-primary)]">
                {selectedSku.productName}
              </h2>
              <StatusBadge risk={selectedSku.risk} />
            </div>
            <p className="mt-1 font-mono text-xs text-[var(--ink-muted)]">
              {selectedSku.skuId} · {selectedSku.category}
              {selectedSku.unitCost != null ? ` · $${selectedSku.unitCost.toFixed(2)}/unit` : " · No unit cost"}
            </p>
          </div>
          <button
            type="button"
            onClick={() => setSelectedSkuId(null)}
            aria-label="Close SKU detail drawer"
            className="rounded-lg p-1.5 text-[var(--ink-muted)] hover:bg-[var(--surface-subtle)] hover:text-[var(--ink-primary)] cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 space-y-5 overflow-y-auto px-5 py-4">
          {/* Plain-language reasoning */}
          <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-canvas)] p-4">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-[var(--ink-primary)]">
                <Sparkles className="h-3.5 w-3.5 text-[var(--ink-secondary)]" />
                <span>Recommendation Reasoning</span>
              </div>
              <span className="rounded-full border border-[var(--border-subtle)] bg-[var(--surface-card)] px-2 py-0.5 text-[10px] font-medium text-[var(--ink-muted)]">
                {selectedSku.explanation.source === "model"
                  ? "AI narrative"
                  : aiExplaining && (selectedSku.risk === "critical" || selectedSku.risk === "warning")
                    ? "Deterministic · enhancing…"
                    : "Deterministic engine"}
              </span>
            </div>
            <p className="mt-2 text-sm leading-relaxed text-[var(--ink-primary)]">
              {selectedSku.explanation.text}
            </p>
          </div>

          {/* Metrics grid */}
          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
            <MetricTile label="Current Stock" value={`${selectedSku.currentStock} units`} />
            <MetricTile label="Days of Cover" value={coverLabel} />
            <MetricTile label="Stockout Date" value={stockoutLabel} />
            <MetricTile
              label="Projected Demand"
              value={`${selectedSku.projectedDailyDemand}/day`}
            />
            <MetricTile
              label="7d / 30d Velocity"
              value={`${selectedSku.avg7} / ${selectedSku.avg30}`}
            />
            <MetricTile
              label="Lead Time / Safety"
              value={`${selectedSku.leadTimeDays}d / ${selectedSku.safetyStock} u`}
            />
          </div>

          {/* 14-day Forecast Chart */}
          <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-card)] p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-xs font-semibold text-[var(--ink-primary)]">
                  Historical Sales vs. 14-Day Event-Adjusted Forecast
                </h3>
                <p className="text-[11px] text-[var(--ink-muted)]">
                  Solid slate = historical · Dashed = baseline · Solid dark = event-adjusted forecast
                </p>
              </div>
              <div className="flex items-center gap-1 rounded-md border border-[var(--border-subtle)] bg-[var(--surface-canvas)] p-0.5 text-[11px]">
                <button
                  type="button"
                  onClick={() => setHistoryWindow(30)}
                  className={`rounded px-2 py-0.5 font-medium cursor-pointer ${
                    historyWindow === 30
                      ? "bg-[var(--surface-card)] text-[var(--ink-primary)] shadow-2xs"
                      : "text-[var(--ink-muted)]"
                  }`}
                >
                  30d + 14d
                </button>
                <button
                  type="button"
                  onClick={() => setHistoryWindow(90)}
                  className={`rounded px-2 py-0.5 font-medium cursor-pointer ${
                    historyWindow === 90
                      ? "bg-[var(--surface-card)] text-[var(--ink-primary)] shadow-2xs"
                      : "text-[var(--ink-muted)]"
                  }`}
                >
                  All + 14d
                </button>
              </div>
            </div>

            <div className="mt-4 h-60 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={chartData} margin={{ top: 10, right: 12, left: -16, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                  <XAxis
                    dataKey="label"
                    tick={{ fontSize: 10, fill: "#64748b" }}
                    minTickGap={24}
                    axisLine={{ stroke: "#e2e8f0" }}
                    tickLine={false}
                  />
                  <YAxis
                    tick={{ fontSize: 10, fill: "#64748b" }}
                    axisLine={false}
                    tickLine={false}
                    allowDecimals={false}
                  />
                  <Tooltip
                    content={({ active, payload }) => {
                      if (!active || !payload?.length) return null;
                      const pt = payload[0].payload as ChartPoint;
                      return (
                        <div className="rounded-lg border border-[var(--border-strong)] bg-[var(--surface-card)] p-2.5 text-xs shadow-md">
                          <p className="font-semibold text-[var(--ink-primary)]">{pt.date}</p>
                          {pt.historical != null && (
                            <p className="mt-1 tabular-nums text-[var(--ink-secondary)]">
                              Historical: <strong>{pt.historical}</strong> units
                            </p>
                          )}
                          {pt.baseline != null && pt.historical == null && (
                            <p className="mt-1 tabular-nums text-[var(--ink-secondary)]">
                              Baseline: <strong>{pt.baseline}</strong> units
                            </p>
                          )}
                          {pt.adjusted != null && pt.historical == null && (
                            <p className="tabular-nums text-[var(--ink-primary)]">
                              Forecast: <strong>{pt.adjusted}</strong> units
                            </p>
                          )}
                          {pt.events.length > 0 && (
                            <p className="mt-1 text-[11px] font-medium text-[var(--ink-primary)]">
                              Event: {pt.events.join(", ")}
                            </p>
                          )}
                        </div>
                      );
                    }}
                  />
                  <Line
                    type="monotone"
                    dataKey="historical"
                    stroke="#94a3b8"
                    strokeWidth={1.75}
                    dot={false}
                    connectNulls={false}
                    isAnimationActive={false}
                  />
                  <Line
                    type="monotone"
                    dataKey="baseline"
                    stroke="#64748b"
                    strokeWidth={1.5}
                    strokeDasharray="4 4"
                    dot={false}
                    connectNulls={false}
                    isAnimationActive={false}
                  />
                  <Line
                    type="monotone"
                    dataKey="adjusted"
                    stroke="#0f172a"
                    strokeWidth={2.25}
                    dot={false}
                    connectNulls={false}
                    isAnimationActive={false}
                  />
                  {eventPoints.map((pt) => (
                    <ReferenceDot
                      key={pt.date}
                      x={pt.label}
                      y={pt.adjusted ?? 0}
                      r={4}
                      fill="#0f172a"
                      stroke="#ffffff"
                      strokeWidth={1.5}
                    />
                  ))}
                </LineChart>
              </ResponsiveContainer>
            </div>

            {eventPoints.length > 0 && (
              <div className="mt-3 flex items-start gap-2 rounded-lg bg-[var(--surface-canvas)] px-3 py-2 text-[11px] text-[var(--ink-secondary)]">
                <CalendarClock className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                <span>
                  Marked forecast days reflect active local events:{" "}
                  <strong className="text-[var(--ink-primary)]">
                    {[...new Set(eventPoints.flatMap((p) => p.events))].join(", ")}
                  </strong>
                  .
                </span>
              </div>
            )}
          </div>
        </div>

        {/* Footer approval bar */}
        <div className="flex items-center justify-between gap-3 border-t border-[var(--border-subtle)] bg-[var(--surface-canvas)] px-5 py-3.5">
          <div className="text-xs">
            <span className="text-[var(--ink-muted)]">Suggested order: </span>
            <strong className="tabular-nums text-[var(--ink-primary)]">
              {selectedSku.suggestedReorderQty} units
            </strong>
          </div>
          <label className="flex items-center gap-2 text-xs font-medium text-[var(--ink-primary)]">
            <span>Approved PO Qty</span>
            <input
              type="number"
              min={0}
              step={1}
              value={selectedSku.approvedReorderQty}
              onChange={(e) => {
                const raw = e.target.value;
                if (raw === "") {
                  setApproval(selectedSku.skuId, 0);
                  return;
                }
                const next = Number(raw);
                if (Number.isFinite(next) && next >= 0) {
                  setApproval(selectedSku.skuId, next);
                }
              }}
              className="w-24 rounded-md border border-[var(--border-strong)] bg-[var(--surface-card)] px-2.5 py-1.5 text-right text-xs font-semibold tabular-nums text-[var(--ink-primary)] focus:border-[var(--ink-primary)] focus:outline-none"
            />
          </label>
        </div>
      </aside>
    </div>
  );
}

function MetricTile({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-card)] px-3 py-2.5">
      <div className="text-[11px] text-[var(--ink-muted)]">{label}</div>
      <div className="mt-0.5 text-sm font-semibold tabular-nums text-[var(--ink-primary)]">
        {value}
      </div>
    </div>
  );
}
