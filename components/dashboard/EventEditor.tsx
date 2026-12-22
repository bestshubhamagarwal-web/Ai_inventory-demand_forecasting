"use client";

import { useMemo, useState } from "react";
import { Calendar, Pencil, Plus, Trash2, X } from "lucide-react";
import { useForecast } from "@/context/ForecastProvider";
import { addDays, formatDisplayDate, todayIso } from "@/lib/forecast/dates";
import { isStoreWide } from "@/lib/forecast/events";
import type { DemandEvent } from "@/lib/types";

const EVENT_TYPES = ["holiday", "exam", "weather", "payday", "promo", "seasonal", "local"];

type FormState = {
  id: string | null;
  eventName: string;
  eventType: string;
  startDate: string;
  endDate: string;
  multiplier: string;
  categories: string;
};

function emptyForm(asOf: string): FormState {
  return {
    id: null,
    eventName: "",
    eventType: "holiday",
    startDate: asOf ? addDays(asOf, 1) : "",
    endDate: "",
    multiplier: "1.35",
    categories: "",
  };
}

function formatMultiplier(multiplier: number): string {
  const pct = Math.round((multiplier - 1) * 100);
  const sign = pct > 0 ? "+" : "";
  return `${sign}${pct}% (${multiplier.toFixed(2)}×)`;
}

export function EventEditor() {
  const { asOf, events, portfolio, addEvent, updateEvent, removeEvent } = useForecast();
  const [formOpen, setFormOpen] = useState(false);
  const [form, setForm] = useState<FormState>(() => emptyForm(asOf));
  const [error, setError] = useState<string | null>(null);

  const availableCategories = useMemo(
    () =>
      portfolio ? [...new Set(portfolio.skus.map((sku) => sku.category))].sort() : [],
    [portfolio],
  );

  const sortedEvents = useMemo(
    () => [...events].sort((a, b) => a.startDate.localeCompare(b.startDate)),
    [events],
  );

  const openNew = () => {
    setForm(emptyForm(asOf || todayIso()));
    setError(null);
    setFormOpen(true);
  };

  const openEdit = (evt: DemandEvent) => {
    setForm({
      id: evt.id,
      eventName: evt.eventName,
      eventType: evt.eventType,
      startDate: evt.startDate,
      endDate: evt.endDate === evt.startDate ? "" : evt.endDate,
      multiplier: String(evt.expectedImpactMultiplier),
      categories: evt.affectedCategories.join(", "),
    });
    setError(null);
    setFormOpen(true);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const name = form.eventName.trim();
    const startDate = form.startDate.trim();
    const endDate = form.endDate.trim() || startDate;
    const multiplier = Number(form.multiplier);

    if (!name) {
      setError("Event name is required.");
      return;
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(startDate)) {
      setError("Start date must be a valid YYYY-MM-DD date.");
      return;
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(endDate)) {
      setError("End date must be a valid YYYY-MM-DD date.");
      return;
    }
    if (endDate < startDate) {
      setError("End date cannot be earlier than start date.");
      return;
    }
    if (!Number.isFinite(multiplier) || multiplier <= 0) {
      setError("Multiplier must be a number greater than 0 (e.g., 1.35 for +35% or 0.75 for -25%).");
      return;
    }

    const categories = form.categories
      .split(/[|,]/)
      .map((c) => c.trim())
      .filter(Boolean);

    const payload = {
      eventName: name,
      eventType: form.eventType.trim() || "local",
      startDate,
      endDate,
      expectedImpactMultiplier: multiplier,
      affectedCategories: categories,
    };

    if (form.id) {
      updateEvent({ id: form.id, ...payload });
    } else {
      addEvent(payload);
    }

    setError(null);
    setFormOpen(false);
    setForm(emptyForm(asOf));
  };

  const toggleCategoryToken = (cat: string) => {
    const current = form.categories
      .split(/[|,]/)
      .map((c) => c.trim())
      .filter(Boolean)
      .filter((c) => c.toLowerCase() !== "all" && c !== "*");
    const exists = current.some((c) => c.toLowerCase() === cat.toLowerCase());
    const next = exists
      ? current.filter((c) => c.toLowerCase() !== cat.toLowerCase())
      : [...current, cat];
    setForm((prev) => ({ ...prev, categories: next.join(", ") }));
  };

  return (
    <section
      aria-label="Local demand events"
      className="rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-card)] p-4 shadow-2xs"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Calendar className="h-4 w-4 text-[var(--ink-secondary)]" />
          <h2 className="text-xs font-semibold uppercase tracking-wider text-[var(--ink-primary)]">
            Local Context &amp; Demand Events
          </h2>
          <span className="rounded-full bg-[var(--surface-subtle)] px-2 py-0.5 text-[11px] font-medium tabular-nums text-[var(--ink-secondary)]">
            {events.length}
          </span>
        </div>

        {!formOpen && (
          <button
            type="button"
            onClick={openNew}
            className="inline-flex items-center gap-1 rounded-lg border border-[var(--border-strong)] bg-[var(--surface-card)] px-2.5 py-1.5 text-xs font-medium text-[var(--ink-primary)] transition-colors hover:bg-[var(--surface-subtle)] cursor-pointer"
          >
            <Plus className="h-3.5 w-3.5" />
            Add local event
          </button>
        )}
      </div>

      {formOpen && (
        <form
          onSubmit={handleSubmit}
          className="mt-3 rounded-lg border border-[var(--border-strong)] bg-[var(--surface-canvas)] p-3.5"
        >
          <div className="mb-3 flex items-center justify-between">
            <span className="text-xs font-semibold text-[var(--ink-primary)]">
              {form.id ? "Edit local event" : "New local event"}
            </span>
            <button
              type="button"
              onClick={() => {
                setFormOpen(false);
                setError(null);
              }}
              aria-label="Close event form"
              className="rounded p-0.5 text-[var(--ink-muted)] hover:bg-[var(--surface-subtle)] cursor-pointer"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-6">
            <label className="flex flex-col gap-1 lg:col-span-2">
              <span className="text-[11px] font-medium text-[var(--ink-secondary)]">Event name</span>
              <input
                type="text"
                value={form.eventName}
                onChange={(e) => setForm((prev) => ({ ...prev, eventName: e.target.value }))}
                placeholder="e.g., University Finals Week"
                className="rounded-md border border-[var(--border-strong)] bg-[var(--surface-card)] px-2.5 py-1.5 text-xs text-[var(--ink-primary)] focus:border-[var(--ink-primary)] focus:outline-none"
              />
            </label>

            <label className="flex flex-col gap-1">
              <span className="text-[11px] font-medium text-[var(--ink-secondary)]">Type</span>
              <select
                value={form.eventType}
                onChange={(e) => setForm((prev) => ({ ...prev, eventType: e.target.value }))}
                className="rounded-md border border-[var(--border-strong)] bg-[var(--surface-card)] px-2 py-1.5 text-xs text-[var(--ink-primary)] focus:border-[var(--ink-primary)] focus:outline-none"
              >
                {EVENT_TYPES.map((type) => (
                  <option key={type} value={type}>
                    {type}
                  </option>
                ))}
              </select>
            </label>

            <label className="flex flex-col gap-1">
              <span className="text-[11px] font-medium text-[var(--ink-secondary)]">Start date</span>
              <input
                type="date"
                value={form.startDate}
                onChange={(e) => setForm((prev) => ({ ...prev, startDate: e.target.value }))}
                className="rounded-md border border-[var(--border-strong)] bg-[var(--surface-card)] px-2 py-1.5 text-xs text-[var(--ink-primary)] focus:border-[var(--ink-primary)] focus:outline-none"
              />
            </label>

            <label className="flex flex-col gap-1">
              <span className="text-[11px] font-medium text-[var(--ink-secondary)]">
                End date (optional)
              </span>
              <input
                type="date"
                value={form.endDate}
                onChange={(e) => setForm((prev) => ({ ...prev, endDate: e.target.value }))}
                className="rounded-md border border-[var(--border-strong)] bg-[var(--surface-card)] px-2 py-1.5 text-xs text-[var(--ink-primary)] focus:border-[var(--ink-primary)] focus:outline-none"
              />
            </label>

            <label className="flex flex-col gap-1">
              <span className="text-[11px] font-medium text-[var(--ink-secondary)]">
                Multiplier (&gt; 0)
              </span>
              <input
                type="number"
                step="0.05"
                min="0.05"
                value={form.multiplier}
                onChange={(e) => setForm((prev) => ({ ...prev, multiplier: e.target.value }))}
                placeholder="1.35"
                className="rounded-md border border-[var(--border-strong)] bg-[var(--surface-card)] px-2.5 py-1.5 text-xs tabular-nums text-[var(--ink-primary)] focus:border-[var(--ink-primary)] focus:outline-none"
              />
            </label>
          </div>

          <div className="mt-3 flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
            <div className="flex-1">
              <label className="flex flex-col gap-1">
                <span className="text-[11px] font-medium text-[var(--ink-secondary)]">
                  Affected categories (comma or pipe separated; blank, &quot;all&quot;, or &quot;*&quot; = store-wide)
                </span>
                <input
                  type="text"
                  value={form.categories}
                  onChange={(e) => setForm((prev) => ({ ...prev, categories: e.target.value }))}
                  placeholder="Leave blank for store-wide, or e.g. Beverages, Snacks"
                  className="rounded-md border border-[var(--border-strong)] bg-[var(--surface-card)] px-2.5 py-1.5 text-xs text-[var(--ink-primary)] focus:border-[var(--ink-primary)] focus:outline-none"
                />
              </label>

              {availableCategories.length > 0 && (
                <div className="mt-1.5 flex flex-wrap items-center gap-1">
                  <span className="text-[10px] text-[var(--ink-muted)] mr-1">Quick pick:</span>
                  <button
                    type="button"
                    onClick={() => setForm((prev) => ({ ...prev, categories: "" }))}
                    className="rounded border border-[var(--border-subtle)] bg-[var(--surface-card)] px-2 py-0.5 text-[11px] text-[var(--ink-secondary)] hover:bg-[var(--surface-subtle)] cursor-pointer"
                  >
                    Store-wide
                  </button>
                  {availableCategories.map((cat) => (
                    <button
                      key={cat}
                      type="button"
                      onClick={() => toggleCategoryToken(cat)}
                      className="rounded border border-[var(--border-subtle)] bg-[var(--surface-card)] px-2 py-0.5 text-[11px] text-[var(--ink-secondary)] hover:bg-[var(--surface-subtle)] cursor-pointer"
                    >
                      {cat}
                    </button>
                  ))}
                </div>
              )}
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => {
                  setFormOpen(false);
                  setError(null);
                }}
                className="rounded-lg border border-[var(--border-strong)] bg-[var(--surface-card)] px-3 py-1.5 text-xs font-medium text-[var(--ink-secondary)] hover:bg-[var(--surface-subtle)] cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="rounded-lg bg-[var(--action-primary)] px-3.5 py-1.5 text-xs font-medium text-[var(--action-primary-fg)] hover:bg-[var(--action-primary-hover)] cursor-pointer"
              >
                {form.id ? "Save changes" : "Add event"}
              </button>
            </div>
          </div>

          {error && (
            <p role="alert" className="mt-2 text-xs font-medium text-[var(--ink-primary)]">
              {error}
            </p>
          )}
        </form>
      )}

      {sortedEvents.length === 0 ? (
        <p className="mt-3 text-xs text-[var(--ink-muted)]">
          No local events configured. Add holidays, exam weeks, weather spikes, or post-event drops to adjust projected daily demand.
        </p>
      ) : (
        <div className="mt-3 flex flex-wrap gap-2">
          {sortedEvents.map((evt) => {
            const storeWide = isStoreWide(evt.affectedCategories);
            const dateLabel =
              evt.startDate === evt.endDate
                ? formatDisplayDate(evt.startDate)
                : `${formatDisplayDate(evt.startDate)} – ${formatDisplayDate(evt.endDate)}`;
            return (
              <div
                key={evt.id}
                className="flex items-center gap-3 rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-canvas)] px-3 py-2 text-xs"
              >
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="font-medium text-[var(--ink-primary)]">{evt.eventName}</span>
                    <span className="rounded bg-[var(--surface-subtle)] px-1.5 py-0.5 text-[10px] font-medium uppercase text-[var(--ink-muted)]">
                      {evt.eventType}
                    </span>
                    <span className="rounded bg-[var(--surface-card)] border border-[var(--border-subtle)] px-1.5 py-0.5 font-mono text-[11px] font-medium tabular-nums text-[var(--ink-primary)]">
                      {formatMultiplier(evt.expectedImpactMultiplier)}
                    </span>
                  </div>
                  <div className="mt-0.5 text-[11px] text-[var(--ink-secondary)]">
                    {dateLabel} · {storeWide ? "Store-wide" : evt.affectedCategories.join(", ")}
                  </div>
                </div>

                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={() => openEdit(evt)}
                    aria-label={`Edit ${evt.eventName}`}
                    className="rounded p-1 text-[var(--ink-muted)] hover:bg-[var(--surface-subtle)] hover:text-[var(--ink-primary)] cursor-pointer"
                  >
                    <Pencil className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => removeEvent(evt.id)}
                    aria-label={`Delete ${evt.eventName}`}
                    className="rounded p-1 text-[var(--ink-muted)] hover:bg-[var(--surface-subtle)] hover:text-[var(--ink-primary)] cursor-pointer"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
