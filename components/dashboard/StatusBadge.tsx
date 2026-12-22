"use client";

import type { RiskStatus } from "@/lib/types";

const CONFIG: Record<
  RiskStatus,
  { label: string; bg: string; border: string; fg: string; dot: string }
> = {
  critical: {
    label: "Critical Stockout",
    bg: "var(--risk-critical-bg)",
    border: "var(--risk-critical-border)",
    fg: "var(--risk-critical-fg)",
    dot: "var(--risk-critical-dot)",
  },
  warning: {
    label: "Reorder Soon",
    bg: "var(--risk-warning-bg)",
    border: "var(--risk-warning-border)",
    fg: "var(--risk-warning-fg)",
    dot: "var(--risk-warning-dot)",
  },
  healthy: {
    label: "Healthy",
    bg: "var(--risk-healthy-bg)",
    border: "var(--risk-healthy-border)",
    fg: "var(--risk-healthy-fg)",
    dot: "var(--risk-healthy-dot)",
  },
  overstock: {
    label: "Overstocked",
    bg: "var(--risk-overstock-bg)",
    border: "var(--risk-overstock-border)",
    fg: "var(--risk-overstock-fg)",
    dot: "var(--risk-overstock-dot)",
  },
};

export function StatusBadge({ risk }: { risk: RiskStatus }) {
  const style = CONFIG[risk];
  return (
    <span
      className="inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-medium whitespace-nowrap"
      style={{
        backgroundColor: style.bg,
        borderColor: style.border,
        color: style.fg,
      }}
    >
      <span
        className="h-1.5 w-1.5 rounded-full shrink-0"
        style={{ backgroundColor: style.dot }}
        aria-hidden="true"
      />
      {style.label}
    </span>
  );
}
