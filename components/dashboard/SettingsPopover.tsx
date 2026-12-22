"use client";

import { useEffect, useRef, useState } from "react";
import { RotateCcw, SlidersHorizontal } from "lucide-react";
import { useForecast } from "@/context/ForecastProvider";
import { DEFAULT_SETTINGS } from "@/lib/forecast/defaults";

export function SettingsPopover() {
  const { settings, updateSettings } = useForecast();
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-expanded={open}
        aria-haspopup="dialog"
        className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-strong)] bg-[var(--surface-card)] px-3 py-1.5 text-xs font-medium text-[var(--ink-primary)] transition-colors hover:bg-[var(--surface-subtle)] cursor-pointer"
      >
        <SlidersHorizontal className="h-3.5 w-3.5 text-[var(--ink-secondary)]" />
        <span className="tabular-nums">
          {settings.targetCoverageDays}d cover · {settings.safetyStockDays}d safety
        </span>
      </button>

      {open && (
        <div
          role="dialog"
          aria-label="Forecast settings"
          className="absolute right-0 z-30 mt-2 w-72 rounded-xl border border-[var(--border-strong)] bg-[var(--surface-card)] p-4 shadow-lg"
        >
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-semibold text-[var(--ink-primary)]">
              Planning Parameters
            </h3>
            <button
              type="button"
              onClick={() =>
                updateSettings({
                  targetCoverageDays: DEFAULT_SETTINGS.targetCoverageDays,
                  safetyStockDays: DEFAULT_SETTINGS.safetyStockDays,
                })
              }
              className="inline-flex items-center gap-1 text-[11px] text-[var(--ink-muted)] hover:text-[var(--ink-primary)] cursor-pointer"
            >
              <RotateCcw className="h-3 w-3" />
              Reset
            </button>
          </div>
          <p className="mt-1 text-[11px] text-[var(--ink-muted)]">
            Updates recompute demand and reorder suggestions while preserving your approved quantities.
          </p>

          <div className="mt-3 space-y-3">
            <label className="block">
              <div className="flex items-center justify-between text-xs">
                <span className="font-medium text-[var(--ink-primary)]">Target coverage days</span>
                <span className="text-[11px] text-[var(--ink-muted)]">1–90 days</span>
              </div>
              <input
                type="number"
                min={1}
                max={90}
                value={settings.targetCoverageDays}
                onChange={(e) => {
                  const val = Number(e.target.value);
                  if (Number.isFinite(val) && val >= 1) {
                    updateSettings({ targetCoverageDays: val });
                  }
                }}
                className="mt-1 w-full rounded-md border border-[var(--border-strong)] bg-[var(--surface-card)] px-2.5 py-1.5 text-xs tabular-nums text-[var(--ink-primary)] focus:border-[var(--ink-primary)] focus:outline-none"
              />
              <span className="mt-0.5 block text-[11px] text-[var(--ink-muted)]">
                Days of stock to hold after supplier lead time.
              </span>
            </label>

            <label className="block">
              <div className="flex items-center justify-between text-xs">
                <span className="font-medium text-[var(--ink-primary)]">Safety-stock days</span>
                <span className="text-[11px] text-[var(--ink-muted)]">0–30 days</span>
              </div>
              <input
                type="number"
                min={0}
                max={30}
                value={settings.safetyStockDays}
                onChange={(e) => {
                  const val = Number(e.target.value);
                  if (Number.isFinite(val) && val >= 0) {
                    updateSettings({ safetyStockDays: val });
                  }
                }}
                className="mt-1 w-full rounded-md border border-[var(--border-strong)] bg-[var(--surface-card)] px-2.5 py-1.5 text-xs tabular-nums text-[var(--ink-primary)] focus:border-[var(--ink-primary)] focus:outline-none"
              />
              <span className="mt-0.5 block text-[11px] text-[var(--ink-muted)]">
                Extra buffer days added on top of projected demand.
              </span>
            </label>
          </div>
        </div>
      )}
    </div>
  );
}
