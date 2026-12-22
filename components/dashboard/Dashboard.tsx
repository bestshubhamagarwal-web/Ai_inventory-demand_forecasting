"use client";

import { useState } from "react";
import { Boxes, Download, MessageSquare, X } from "lucide-react";
import { ForecastProvider, useForecast } from "@/context/ForecastProvider";
import { CopilotDrawer } from "@/components/dashboard/CopilotDrawer";
import { EventEditor } from "@/components/dashboard/EventEditor";
import { IngestPanel } from "@/components/dashboard/IngestPanel";
import { KpiCards } from "@/components/dashboard/KpiCards";
import { SettingsPopover } from "@/components/dashboard/SettingsPopover";
import { SkuDetailDrawer } from "@/components/dashboard/SkuDetailDrawer";
import { SkuTable } from "@/components/dashboard/SkuTable";

function DashboardContent() {
  const {
    hydrated,
    portfolio,
    sortedSkus,
    storageWarning,
    dismissStorageWarning,
    copilotOpen,
    setCopilotOpen,
    exportPurchaseOrder,
  } = useForecast();
  const [exportNote, setExportNote] = useState<string | null>(null);

  const approvedLineCount = sortedSkus.filter((sku) => sku.approvedReorderQty > 0).length;

  const handleExport = () => {
    const count = exportPurchaseOrder();
    if (count === 0) {
      setExportNote("No SKUs have an approved quantity greater than 0.");
    } else {
      setExportNote(`Exported ${count} SKU${count === 1 ? "" : "s"} to purchase order CSV.`);
    }
    setTimeout(() => setExportNote(null), 4000);
  };

  return (
    <div className="min-h-screen bg-[var(--surface-canvas)]">
      {/* Top operational bar */}
      <header className="sticky top-0 z-20 border-b border-[var(--border-subtle)] bg-[var(--surface-card)]/95 backdrop-blur">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6 lg:px-8">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-[var(--action-primary)] text-[var(--action-primary-fg)]">
              <Boxes className="h-4 w-4" />
            </div>
            <div>
              <h1 className="text-sm font-semibold tracking-tight text-[var(--ink-primary)]">
                Inventory &amp; Demand Copilot
              </h1>
              <p className="text-[11px] text-[var(--ink-muted)]">
                Deterministic SKU forecasting · Local context aware
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <SettingsPopover />

            <button
              type="button"
              onClick={() => setCopilotOpen(!copilotOpen)}
              disabled={!portfolio}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-strong)] bg-[var(--surface-card)] px-3 py-1.5 text-xs font-medium text-[var(--ink-primary)] transition-colors hover:bg-[var(--surface-subtle)] disabled:cursor-not-allowed disabled:opacity-45 cursor-pointer"
            >
              <MessageSquare className="h-3.5 w-3.5" />
              Ask the Copilot
            </button>

            <button
              type="button"
              onClick={handleExport}
              disabled={!portfolio || approvedLineCount === 0}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--action-primary)] px-3.5 py-1.5 text-xs font-medium text-[var(--action-primary-fg)] transition-colors hover:bg-[var(--action-primary-hover)] disabled:cursor-not-allowed disabled:opacity-45 cursor-pointer"
            >
              <Download className="h-3.5 w-3.5" />
              Export Purchase Order{approvedLineCount > 0 ? ` (${approvedLineCount})` : ""}
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto flex max-w-7xl flex-col gap-5 px-4 py-6 sm:px-6 lg:px-8">
        {storageWarning && (
          <div
            role="status"
            className="flex items-center justify-between gap-3 rounded-lg border border-[var(--border-strong)] bg-[var(--surface-card)] px-3.5 py-2.5 text-xs text-[var(--ink-secondary)]"
          >
            <span>{storageWarning}</span>
            <button
              type="button"
              onClick={dismissStorageWarning}
              aria-label="Dismiss storage warning"
              className="rounded p-0.5 text-[var(--ink-muted)] hover:bg-[var(--surface-subtle)] cursor-pointer"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}

        {exportNote && (
          <div
            role="status"
            className="rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-card)] px-3.5 py-2 text-xs font-medium text-[var(--ink-primary)]"
          >
            {exportNote}
          </div>
        )}

        <IngestPanel />

        {hydrated && portfolio && <KpiCards />}

        {hydrated && <EventEditor />}

        {hydrated && <SkuTable />}
      </main>

      <SkuDetailDrawer />
      <CopilotDrawer />
    </div>
  );
}

export function Dashboard() {
  return (
    <ForecastProvider>
      <DashboardContent />
    </ForecastProvider>
  );
}
