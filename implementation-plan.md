# Implementation plan

AI Inventory & Demand Forecasting Copilot, V1.

This plan turns [problemStatement.md](problemStatement.md) into the structure in [Architecture.md](Architecture.md). Each phase ends with something a store manager can try, or with tests that pin the numbers the dashboard will later show. Do not start a phase until the previous phase’s exit checks pass.

Forecasting math stays deterministic and runs in the browser. Models only narrate numbers the engine already computed. The app stays usable with no API key.

## How to use this plan

Work in order. `ForecastProvider` is the only place that calls the engine and persistence. UI components render results; they do not reimplement reorder math. Domain code stays framework-free TypeScript under `lib/`, and unit tests target that layer.

The repository already contains the domain modules named in the architecture (`lib/types.ts`, `lib/forecast/*`, `lib/csv/*`, `lib/explain/*`, `lib/demo/sampleData.ts`, `lib/storage/persist.ts`, `lib/ai/payload.ts`). A Next.js starter lives in `scaffold/`. Phases 0–2 finish and pin that domain, then move the app shell to the repository root. Later phases wire the dashboard on top of those modules instead of rewriting them.

## Constraints that shape every phase

| Constraint | What implementation must do |
| --- | --- |
| Act within 60 seconds of a CSV upload | One route, `/`. Parse, forecast, and purchase-order export run on the client. No account, database, or upload round-trip. |
| Trustworthy reorder numbers | The forecast engine is the source of truth. Explanations and chat quote engine output. They do not invent quantities, dates, or multipliers. |
| Works with no API key | Every SKU gets a template explanation immediately. Chat answers known questions by re-running the engine. |
| One store, one browser | One in-memory dataset. Persist rows, events, settings, and approvals in `localStorage`. Do not persist forecasts or model prose. |
| Local context is first-class | Category and store-wide multipliers change projected daily demand before risk and reorder math. |
| Privacy | Raw CSV text never leaves the browser. Optional routes receive short JSON summaries only, with a 100 KB body limit. Keys stay in server environment variables. |

## Acceptance criteria by phase

| V1 acceptance criterion | Closed by |
| --- | --- |
| 1. App loads and can be explored with Load Sample Retail Data | Phase 3 |
| 2. Custom POS CSV upload, plus add and edit local events | Phases 2 and 4 |
| 3. Table flags stockouts inside supplier lead time and calculates reorder quantities | Phases 1 and 3 |
| 4. Every flagged SKU has a jargon-free explanation that cites velocity and events | Phase 5, upgraded by the model in Phase 6 |
| 5. Adjust reorder quantities and download a purchase-order CSV | Phases 2 and 3 |

## Phase 0 — App shell

**Outcome.** A Next.js App Router project at the repository root can render an empty dashboard shell and import `lib/` with the `@/` alias. No forecast behavior yet.

**Stack.** Next.js (App Router), TypeScript, Tailwind CSS, Lucide, Recharts, Papa Parse, Vercel AI SDK. Test runner for `lib/` only (Vitest or the project equivalent). No React in domain tests.

**Work.**

- Promote the starter in `scaffold/` to the app root, or recreate `app/layout.tsx`, `app/page.tsx`, and `app/globals.css` there. `page.tsx` is a server shell that mounts a client `Dashboard`.
- Point `tsconfig` paths at `lib/` and `components/`.
- Add environment placeholders: `AI_PROVIDER`, `OPENAI_API_KEY`, `ANTHROPIC_API_KEY`. The client must never read the keys.
- Reserve the layout from the architecture: ingest, event editor, KPI row, triage table, detail drawer, copilot drawer, settings. Empty states are enough in this phase.
- Status colors are reserved for the four risk states and are not reused for buttons. Primary actions are Load sample data, Export purchase order, and Ask the Copilot.

**Exit.** `next dev` serves `/`. Typecheck passes. Domain imports resolve. There is still no marketing page and no second route.

## Phase 1 — Types, defaults, sample data, and the forecast engine

**Outcome.** `forecastPortfolio(rows, events, settings, approvals, asOf)` is a pure function with tests. A seeded demo dataset produces the same first session on every machine, including at least two SKUs inside their lead time, one overstocked SKU, and the rest healthy.

**Files.** `lib/types.ts`, `lib/forecast/defaults.ts`, `lib/forecast/dates.ts`, `lib/forecast/aggregate.ts`, `lib/forecast/velocity.ts`, `lib/forecast/events.ts`, `lib/forecast/engine.ts`, `lib/demo/sampleData.ts`.

**Domain rules to pin.**

1. Aggregate one snapshot per `sku_id`. Latest row wins for name, category, stock, lead time, and unit cost. Sum `units_sold` for the same SKU and date. Fill missing days inside that SKU’s span with `0`. Do not back-fill days after the file’s last date into the averages.
2. Baseline: `avg7` and `avg30` end on the latest date in the file. Short history uses all available days. Blended rate = `0.6 * avg7 + 0.4 * avg30`. Day-of-week factor uses up to 56 days, stays `1` with fewer than 4 observations, and clamps to `[0.5, 2.0]`.
3. Forecast dates start the day after the latest sale. “Today” for cover and stockout is the dashboard’s current day (`asOf`), shared by the UI and the engine.
4. For each day in `max(14, leadTimeDays + targetCoverageDays)`, adjusted units = baseline × the product of matching event multipliers, clamped at `3.0`. No floor, so a multiplier below `1` is a demand drop. Store-wide events match empty categories, `all`, or `*`. Category match is case-insensitive.
5. `projectedDailyDemand` is the mean adjusted demand over `leadTimeDays + targetCoverageDays`. A spike that ends inside the horizon is diluted by quieter days. A blended rate of `0` yields projected demand `0`.
6. Cover is `currentStock / projectedDailyDemand`, or infinity when demand is `0`. Stockout date is `asOf + ceil(daysOfCover)`, or null when demand is `0`. Compare with the unrounded cover; display one decimal later.
7. Risk order: `critical` when cover ≤ lead time; `warning` when cover ≤ lead time + 3; `overstock` when cover ≥ 60, or demand is `0` and stock is above `0`; otherwise `healthy`. Critical and warning win over the overstock threshold.
8. `safetyStock = ceil(projectedDailyDemand * safetyStockDays)`. Suggested quantity is `max(0, ceil(projectedDailyDemand * (leadTimeDays + targetCoverageDays) + safetyStock - currentStock))`. `ceil` runs once at the end.
9. Approvals are a separate map. A re-forecast keeps an approval when the SKU still exists. Missing approval defaults to the suggestion.
10. KPIs: count of critical and warning SKUs; lost revenue at unit cost for at-risk units during lead time, omitting SKUs with no cost and reporting how many were omitted; sum of suggested quantities; capital as sum of `approvedReorderQty * unitCost` where cost exists.

**Defaults.** Coverage 14 days and safety stock 3 days are the only settings the UI will edit. Velocity weights, warning buffer, overstock cover, day-of-week clamp, multiplier cap, and chart length stay in `defaults.ts`.

**Demo.** Fixed seed. About 75 days, 16 SKUs, categories Beverages, Snacks, Grocery, and Household, with weekend lift. Two events: a multi-day university exam cycle at `1.35` on Beverages and Snacks, and a one-day holiday rush at `1.50` store-wide. The generator does not call the network.

**Tests.**

- Dense zero-fill, short history, and weekend factor clamp.
- Store-wide versus category events, inclusive ranges, multiplier cap, and a multiplier below `1`.
- Critical inside lead time, warning inside lead time plus 3, overstock at high cover, zero demand.
- Reorder floor at 0, ceil of a fractional need, safety stock included.
- Fixture SKU: stock 45, lead time 5, exam multiplier. Must flag critical and a non-zero reorder so the Cold Brew acceptance example stays pinned.

**Exit.** Engine tests pass with no React and no network. The same seed yields the same snapshots.

## Phase 2 — CSV parse and purchase-order export

**Outcome.** A POS file and an events file become the engine’s input types, and an in-memory forecast becomes `purchase_order_YYYY-MM-DD.csv` without uploading anything.

**Files.** `lib/csv/schema.ts`, `lib/csv/parsePos.ts`, `lib/csv/parseEvents.ts`, `lib/csv/exportPo.ts`.

**Parse.** Papa Parse in the browser with `header: true`, `skipEmptyLines: true`, and `transformHeader` that trims and lowercases. Accept the aliases in Architecture §10.1.

POS required fields: `date`, `sku_id`, `product_name`, `category`, `units_sold`, `current_stock`, `lead_time_days`. `unit_cost` is optional. Dates accept ISO `YYYY-MM-DD` and unambiguous US or EU numeric forms. `sku_id` is trimmed and compared case-sensitively. Units and stock are non-negative. Lead time rounds to the nearest integer and is at least 1. A missing cost excludes that SKU from capital and lost-revenue totals only.

Events require `date`, `event_name`, `event_type`, `expected_impact_multiplier` (> 0), and `affected_categories`. `end_date` is optional; a missing end date means a one-day event. Internal records always have `id`, `startDate`, and `endDate`.

**Validation.** A file missing required columns lists those columns and does not replace the current dataset. Valid rows are kept when individual rows fail. The summary reports how many rows were skipped and why (bad date, negative units, unknown SKU). The engine throws only on programmer errors. User data returns a result or a validation report.

**Export.** Columns:

```
sku_id, product_name, category, approved_reorder_qty, unit_cost, line_cost, risk, days_of_cover, stockout_date
```

Include SKUs whose approved quantity is greater than 0, in the current table sort. `line_cost` is blank when `unit_cost` is missing. An explicit approved `0` is omitted. Build the file with Papa Parse unparse and download it through a temporary object URL. File name uses the export date.

**Tests.** Header aliases, summed duplicate dates, latest-row stock, rejected negative units. Export skips zero approvals and leaves line cost blank when unit cost is absent.

**Exit.** Parser and export tests pass. A hand-built CSV round-trips into `forecastPortfolio` without a UI.

## Phase 3 — State, persistence, and the operational dashboard

**Outcome.** Load Sample Retail Data fills the dashboard. KPIs and the triage table show engine results. The buyer can edit an approved quantity and download a purchase order. This closes acceptance criteria 1, 3, and 5 for the demo dataset.

**Files.** `context/ForecastProvider.tsx`, `components/dashboard/Dashboard.tsx`, `IngestPanel.tsx`, `KpiCards.tsx`, `SkuTable.tsx`, `StatusBadge.tsx`. Persistence goes through `lib/storage/persist.ts`.

**State.** The provider owns rows, events, settings, and the approval map. Forecasts are derived with `useMemo` and are not canonical data. Changing an approved quantity does not recompute forecasts and does not call a model. Changing rows, events, coverage days, or safety-stock days does.

**Persistence.** Versioned keys: `copilot.pos.v1`, `copilot.events.v1`, `copilot.settings.v1`, `copilot.approvals.v1`. Debounce writes. If `JSON.stringify` throws or the quota is exceeded, keep the in-memory session and show a non-blocking note. Demo data and uploaded data share the same keys. Loading the demo while a dataset is present asks for confirmation, then replaces it.

**UI.**

- First visit with empty storage shows the ingest panel and a prompt to load sample data. The table area says forecasts appear after data is loaded.
- Ingest: POS dropzone, secondary events CSV, Load sample retail data, and validation messages. Wire the Phase 2 parsers here. Event editing UI can be a read-only list until Phase 4; the demo events must already flow into the engine.
- Four KPI cards from the portfolio rollup. Lost revenue is labeled “at cost” and states how many SKUs were omitted for missing cost.
- Table: search, risk filter, category filter. Columns: product, category, stock, cover, stockout date, status, suggested qty, approved qty. Default sort is risk severity, then days of cover ascending. Approved quantity is editable, including an explicit `0`.
- Badges: Critical, Warning, Healthy, Overstock. A SKU with zero projected demand shows an em dash for the stockout date.
- Export purchase order uses the approved values and the current sort.

**Exit.** Reload restores rows, events, settings, and approvals, then recomputes forecasts. Sample data shows critical SKUs before their lead time elapses, non-zero suggestions, and a CSV download whose quantities match the approved column.

## Phase 4 — Event editor and settings

**Outcome.** The buyer can add, edit, and remove local events, and can change coverage days and safety-stock days. Both recompute the portfolio through the same engine. This closes acceptance criterion 2.

**Files.** `components/dashboard/EventEditor.tsx`, `SettingsPopover.tsx`. Reuse `lib/forecast/engine.ts` and the event types from Phase 1.

**Events.** Each row shows name, type, multiplier, categories, and inclusive date range. Add and delete on the dashboard, not on a separate page. Empty categories, `all`, or `*` mean store-wide. A multiplier below `1` is allowed and must reduce projected demand. An events CSV from Phase 2 and a hand-entered event share one list.

**Settings.** Expose `targetCoverageDays` (default 14) and `safetyStockDays` (default 3). Persist them. Leave the other defaults internal.

**Behavior to verify.**

- Adding “University Finals Week: +35% on Beverages/Snacks” raises projected demand only for those categories inside the horizon.
- A store-wide holiday rush affects every SKU.
- A post-event multiplier below `1` lowers the planning-horizon mean instead of inflating the reorder.
- Shortening coverage days lowers suggested quantity. Existing approvals remain when the SKU still exists.
- Invalid event input stays in the form and does not replace the current event list.

**Exit.** With sample data loaded, adding or removing the exam event changes cover, risk, and suggested quantity for Beverages and Snacks, and the KPI cards follow. Settings survive reload.

## Phase 5 — Detail drawer and template explanations

**Outcome.** Opening a row shows history versus the next 14 forecast days, with event days marked, and a short explanation written only from forecast fields. This closes acceptance criterion 4 without an API key.

**Files.** `components/dashboard/SkuDetailDrawer.tsx`, `lib/explain/template.ts`. Chart with Recharts.

**Template.** `explainSku()` always runs before any network call. Input shape `SkuExplanationInput`: product name, SKU id, approved or suggested quantity, stock, days of cover, lead time, risk, the next material event (name, start, percent change), and the 7-day versus 30-day averages when they diverge enough to mention.

Copy rules:

- Order quantity and product when suggested quantity is above 0.
- Stock, days of cover, and lead time when cover is inside the lead-time window.
- The next matching event and its percent change when one falls inside the planning horizon.
- A hold message for healthy and overstocked SKUs, including which event was considered.
- Do not mention a holiday that is not on the forecast. Source is `template` until Phase 6 replaces it.

The Cold Brew shape is the acceptance example: order quantity, product and SKU, stock, cover shorter than lead time, and the exam-cycle percent change. Wording can differ; those facts cannot.

**Chart.** Historical daily sales and the first 14 adjusted forecast days. Mark days that have event names. The planning horizon may be longer than 14 days; the chart stays at 14.

**Exit.** Template tests assert that critical copy includes product, quantity, lead time, and event name. In the browser, opening a critical sample SKU shows the chart spike and the template immediately, with no API key configured.

## Phase 6 — Explain route, copilot, and fallbacks

**Outcome.** When a key is configured, Critical and Warning explanations can be replaced by model prose, and free-form questions stream from `/api/chat`. With no key, templates and engine-backed answers still work. Changing an approved quantity still does not call the model.

**Files.** `lib/explain/intents.ts`, `lib/ai/payload.ts`, `app/api/explain/route.ts`, `app/api/chat/route.ts`, `components/dashboard/CopilotDrawer.tsx`.

**Explain.** `POST /api/explain` accepts at most 25 SKU summaries. The system prompt requires the model to use only the JSON, to name product, quantity, cover, lead time, and event when those fields are present, and to stay under 80 words per SKU. Response shape: `{ "explanations": [{ "skuId", "text" }] }`. Ignore an unknown `skuId`. Provider is `AI_PROVIDER=openai` with `OPENAI_API_KEY`, or `AI_PROVIDER=anthropic` with `ANTHROPIC_API_KEY`. A missing key returns `503` with `{ "fallback": true }`. The UI keeps the template and does not surface that as an error. `GET /api/explain` returns `{ "enabled": true | false }` and no secret.

Show template copy immediately. Flip `source` to `model` only when the response returns. Send summaries for Critical and Warning SKUs, not raw CSV and not full sales history.

**Copilot drawer.** Independent of the detail drawer so a portfolio question does not close the table.

Engine path, always available:

- Lead-time what-if (“if lead time increases by 2 days”) clones settings or that SKU’s lead time, re-runs `forecastPortfolio`, and answers from the diff: which SKUs change status, and how suggested quantity moves. Do not write the scenario back unless the user applies it.
- Category risk (“which snacks are most at risk next week”) filters the current forecast by category and risk, ordered by days of cover.
- Single-SKU status resolves against the open row or a named SKU.

Model path: anything the intent parser does not claim goes to `POST /api/chat` with the question, the last few turns, and a portfolio digest (KPI totals, at-risk SKU summaries, active events). Stream with the Vercel AI SDK. The prompt forbids new arithmetic. If no key is configured, say the question needs the copilot connection and still offer the engine-backed prompts. Chat history stays in component state for the session and is not written to `localStorage`. A failed chat leaves the transcript and shows a one-line retry.

**Tests.** Lead-time what-if changes status only in the scenario result. Payload builders omit raw rows.

**Exit.** With no key: sample data, template explanations, both example questions, edited approvals, and a purchase-order download all work. With a key: model text replaces templates for returned SKUs, and a failed or 503 response leaves templates in place.

## Phase 7 — Acceptance pass

**Outcome.** The five V1 criteria pass in the browser as one session, and the failure table in Architecture §13 holds.

Walk through this once:

1. Open `/` with empty storage. Load sample retail data. Confirm critical, warning, healthy, and overstock rows, four KPI cards, and a template on a critical SKU that cites quantity, cover, lead time, and an event.
2. Upload a POS CSV that uses header aliases. Confirm the previous dataset is replaced only after a valid parse.
3. Upload a file missing a required column. Confirm the current dataset stays and the missing columns are listed.
4. Upload a file with some bad rows. Confirm valid rows load and the skip summary is specific.
5. Add a category event and a store-wide event. Change coverage days. Confirm the table and KPIs recompute and approvals for surviving SKUs remain.
6. Set one approved quantity to `0`, raise another, and export. Confirm the file name, column order, omitted zero line, blank `line_cost` when cost is missing, and row order matching the table sort.
7. Ask the lead-time what-if and the snacks risk question with no API key. Confirm the live plan does not change.
8. Reload. Confirm rows, events, settings, and approvals return, forecasts are recomputed, and chat history is gone.

Also confirm: zero-demand SKUs show an em dash and reorder quantity 0; multiplier products above `3.0` clamp before scaling; storage-quota failure keeps the session and shows a non-blocking note.

## Out of scope for V1

Do not add accounts, a database, live POS connectors, multi-location inventory, a supplier portal or EDI, price and margin files, probabilistic models, or automatic purchase submission. A shared deployment would need authentication before any dataset leaves the browser; that is not part of this plan.

## Definition of done

- Domain tests in Architecture §15 pass without rendering React.
- The fixture SKU (stock 45, lead time 5, exam multiplier) stays critical with a non-zero reorder.
- All five acceptance criteria in [problemStatement.md](problemStatement.md) pass through the Phase 7 session.
- No API key is required to load data, forecast, explain with templates, answer the two engine questions, edit approvals, or export a purchase order.
