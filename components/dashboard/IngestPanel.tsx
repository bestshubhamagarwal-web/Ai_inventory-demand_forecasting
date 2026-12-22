"use client";

import { useRef, useState } from "react";
import { CalendarPlus, CheckCircle2, Database, FileSpreadsheet, Upload, X, AlertCircle } from "lucide-react";
import { useForecast } from "@/context/ForecastProvider";
import type { CsvIssue } from "@/lib/types";

type UploadReport = {
  kind: "pos" | "events";
  fileName: string;
  loadedCount: number;
  issues: CsvIssue[];
  fatal?: string;
};

export function IngestPanel() {
  const { rows, loadDemo, ingestPosCsv, ingestEventsCsv } = useForecast();
  const [dragging, setDragging] = useState(false);
  const [report, setReport] = useState<UploadReport | null>(null);
  const posInputRef = useRef<HTMLInputElement | null>(null);
  const eventsInputRef = useRef<HTMLInputElement | null>(null);

  const handlePosFile = async (file: File) => {
    const content = await file.text();
    const res = ingestPosCsv(content);
    setReport({
      kind: "pos",
      fileName: file.name,
      loadedCount: res.rows.length,
      issues: res.issues,
      fatal: res.fatal,
    });
  };

  const handleEventsFile = async (file: File) => {
    const content = await file.text();
    const res = ingestEventsCsv(content);
    setReport({
      kind: "events",
      fileName: file.name,
      loadedCount: res.rows.length,
      issues: res.issues,
      fatal: res.fatal,
    });
  };

  const handleLoadDemoClick = () => {
    if (rows.length > 0) {
      const confirmed = window.confirm(
        "Replace your current dataset, events, and approvals with the sample retail dataset?",
      );
      if (!confirmed) return;
    }
    loadDemo();
    setReport(null);
  };

  const hasData = rows.length > 0;

  return (
    <section
      aria-label="Data ingestion"
      className="rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-card)] p-4 shadow-2xs"
    >
      <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragging(false);
            const file = e.dataTransfer.files?.[0];
            if (file) void handlePosFile(file);
          }}
          onClick={() => posInputRef.current?.click()}
          role="button"
          tabIndex={0}
          onKeyDown={(e) => {
            if (e.key === "Enter" || e.key === " ") {
              e.preventDefault();
              posInputRef.current?.click();
            }
          }}
          className={`flex flex-1 cursor-pointer items-center gap-3 rounded-lg border border-dashed px-4 py-3 transition-colors ${
            dragging
              ? "border-[var(--ink-primary)] bg-[var(--surface-subtle)]"
              : "border-[var(--border-strong)] bg-[var(--surface-canvas)] hover:border-[var(--ink-secondary)]"
          }`}
        >
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-card)] text-[var(--ink-secondary)]">
            <Upload className="h-4 w-4" />
          </div>
          <div className="min-w-0">
            <p className="text-sm font-medium text-[var(--ink-primary)]">
              Drop POS sales CSV or click to browse
            </p>
            <p className="truncate text-xs text-[var(--ink-muted)]">
              Columns: date, sku_id, product_name, category, units_sold, current_stock, lead_time_days, unit_cost (optional)
            </p>
          </div>
          <input
            ref={posInputRef}
            type="file"
            accept=".csv,text/csv"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) void handlePosFile(file);
              e.target.value = "";
            }}
          />
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => eventsInputRef.current?.click()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-strong)] bg-[var(--surface-card)] px-3 py-2 text-xs font-medium text-[var(--ink-primary)] transition-colors hover:bg-[var(--surface-subtle)] cursor-pointer"
          >
            <CalendarPlus className="h-3.5 w-3.5 text-[var(--ink-secondary)]" />
            Upload events CSV
          </button>
          <input
            ref={eventsInputRef}
            type="file"
            accept=".csv,text/csv"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) void handleEventsFile(file);
              e.target.value = "";
            }}
          />

          <button
            type="button"
            onClick={handleLoadDemoClick}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-medium transition-colors cursor-pointer ${
              hasData
                ? "border border-[var(--border-strong)] bg-[var(--surface-card)] text-[var(--ink-primary)] hover:bg-[var(--surface-subtle)]"
                : "bg-[var(--action-primary)] text-[var(--action-primary-fg)] hover:bg-[var(--action-primary-hover)]"
            }`}
          >
            <Database className="h-3.5 w-3.5" />
            Load Sample Retail Data
          </button>
        </div>
      </div>

      {report && (
        <div
          role={report.fatal ? "alert" : "status"}
          className="mt-3 rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-canvas)] p-3 text-xs"
        >
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-start gap-2">
              {report.fatal ? (
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-[var(--ink-primary)]" />
              ) : (
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[var(--ink-secondary)]" />
              )}
              <div>
                {report.fatal ? (
                  <p className="font-medium text-[var(--ink-primary)]">
                    Could not load {report.fileName}: {report.fatal} Previous dataset was kept.
                  </p>
                ) : (
                  <p className="font-medium text-[var(--ink-primary)]">
                    Loaded {report.loadedCount}{" "}
                    {report.kind === "pos" ? "sales rows" : "local events"} from {report.fileName}
                    {report.issues.length > 0
                      ? ` (${report.issues.length} row${report.issues.length === 1 ? "" : "s"} skipped).`
                      : "."}
                  </p>
                )}
                {report.issues.length > 0 && (
                  <ul className="mt-1.5 list-disc space-y-0.5 pl-4 text-[var(--ink-secondary)]">
                    {report.issues.slice(0, 6).map((issue, idx) => (
                      <li key={`${issue.row}-${idx}`}>
                        Row {issue.row}: {issue.message}
                      </li>
                    ))}
                    {report.issues.length > 6 && (
                      <li>…and {report.issues.length - 6} more skipped rows.</li>
                    )}
                  </ul>
                )}
              </div>
            </div>
            <button
              type="button"
              onClick={() => setReport(null)}
              aria-label="Dismiss upload summary"
              className="rounded p-0.5 text-[var(--ink-muted)] hover:bg-[var(--surface-subtle)] hover:text-[var(--ink-primary)] cursor-pointer"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      )}

      {!hasData && (
        <div className="mt-3 flex items-center gap-2 rounded-lg bg-[var(--surface-subtle)] px-3 py-2 text-xs text-[var(--ink-secondary)]">
          <FileSpreadsheet className="h-3.5 w-3.5 shrink-0" />
          <span>
            New here? Click <strong>Load Sample Retail Data</strong> to populate 75 days of POS history across 16 SKUs plus upcoming exam and holiday events.
          </span>
        </div>
      )}
    </section>
  );
}
