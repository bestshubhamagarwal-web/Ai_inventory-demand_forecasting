# Edge Cases & Corner Scenarios — AI Inventory & Demand Forecasting Copilot (V1)

This catalog documents all boundary conditions, failure modes, and corner scenarios derived from [Architecture.md](Architecture.md) and the phase-wise [implementation plan](implementation-plan.md), mapped to the corresponding modules and verification status.

---

## 1. CSV Ingestion & Schema Parsing

**Modules:** `lib/csv/schema.ts`, `lib/csv/parsePos.ts`, `lib/csv/parseEvents.ts`, `lib/forecast/dates.ts`, `components/dashboard/IngestPanel.tsx`

| ID | Scenario | Expected Behavior | Status |
| --- | --- | --- | --- |
| CSV-01 | **Header whitespace, casing, and aliases** (e.g. `" Sale Date "`, `"ON_HAND"`, `"Qty"`, `"Lead Time"`) | `transformHeader` trims, lowercases, and collapses whitespace to `_`, then maps via `POS_ALIASES` / `EVENT_ALIASES`. | Covered (`parsePos.test.ts`, `parseEvents.test.ts`) |
| CSV-02 | **Missing one or more required columns** | Returns fatal error naming canonical columns (e.g. `sku_id`, `units_sold`, `current_stock`, `lead_time_days`). **Previous active dataset is preserved.** | Covered |
| CSV-03 | **Empty file, header-only file, or 100% invalid rows** | UI treats `rows.length === 0` as fatal ("No valid sales/event rows found") and keeps the previous dataset intact. | Handled in `ForecastProvider` |
| CSV-04 | **Mixed valid and invalid rows** | Valid rows load; bad rows are skipped and summarized with 1-based CSV row numbers and exact failure reasons. | Covered |
| CSV-05 | **Blank numeric cell (`""`) for required numbers** (`units_sold`, `current_stock`, `lead_time_days`, `expected_impact_multiplier`) | Treated as `NaN` and rejected as a row issue — must **not** silently coerce via `Number("") === 0`. | Covered (`parsePos.test.ts`) |
| CSV-06 | **Negative `units_sold`, `current_stock`, or `unit_cost`, or `lead_time_days <= 0`** | Rejected at row level without aborting valid rows. | Covered |
| CSV-07 | **Fractional `lead_time_days`** (e.g. `0.4`, `4.6`) | Rounded to nearest integer with minimum `1` (`0.4 -> 1`, `4.6 -> 5`). | Covered |
| CSV-08 | **Missing optional `unit_cost` vs. `unit_cost = 0`** | Blank string parses as `null` (omitted from capital and lost-revenue rollups); explicit `0` parses as `0` (included as `$0`). | Covered |
| CSV-09 | **Date formats & invalid calendar dates** (`YYYY-MM-DD`, US `12/25/2026`, EU `25/12/2026`, dot `25.12.2026`, invalid `2026-02-29`, `2026-04-31`, `13/13/2026`) | Valid ISO and unambiguous US/EU dates normalize to `YYYY-MM-DD`; impossible calendar dates fail row validation. Note: numeric slash dates where both parts are `<= 12` (e.g. `05/06/2026`) default to `MM/DD/YYYY`. | Partially covered (add leap-year/EU test) |
| CSV-10 | **Case sensitivity of `sku_id` vs. `category`** | `sku_id` is trimmed and compared **case-sensitively** (`SKU-104` ≠ `sku-104`). `category` is matched **case-insensitively** against events. | Handled in `aggregate.ts` & `events.ts` |
| CSV-11 | **Quoted fields with embedded commas** (e.g. `"Eggs, 12 count"`) | Parsed cleanly by Papa Parse without column shifting. | Handled by Papa Parse |
| CSV-12 | **Events CSV with omitted `end_date` vs. `end_date < start_date`** | Omitted `end_date` defaults to `startDate` (1-day event). Reversed range (`endDate < startDate`) skips the row with an issue message. | Covered (`parseEvents.test.ts`) |
| CSV-13 | **Events CSV category separators & store-wide tokens** | Splits on both `\|` and `,`; trims tokens; empty string, `all`, or `*` makes the event store-wide. | Covered (`parseEvents.test.ts`) |
| CSV-14 | **Events CSV multiplier `<= 0` vs. `0 < m < 1`** | `<= 0` or `NaN` rejected per row; values in `(0, 1)` accepted to model post-event demand drops. | Covered (`parseEvents.test.ts`) |

---

## 2. SKU Aggregation & Time-Series Construction

**Modules:** `lib/forecast/aggregate.ts`

| ID | Scenario | Expected Behavior | Status |
| --- | --- | --- | --- |
| AGG-01 | **Duplicate `(sku_id, date)` rows** | `units_sold` values are summed for that day; snapshot fields (`productName`, `category`, `currentStock`, `leadTimeDays`, `unitCost`) take the latest row on the latest date. | Covered (`velocity.test.ts`, `parsePos.test.ts`) |
| AGG-02 | **Chronologically unsorted input rows** | Rows are sorted ascending by ISO date before selecting the latest snapshot and building the dense series. | Handled in `aggregate.ts` |
| AGG-03 | **Missing days inside a SKU's date span** | Filled with `unitsSold = 0` so quiet days pull down `avg7`, `avg30`, and weekday averages as expected. | Covered (`velocity.test.ts`) |
| AGG-04 | **Stale file end date (`latestDate < asOf`)** | Days between the file's last date and `asOf` are **not** back-filled as zeros into historical averages; stockout clock still anchors to `asOf`. | Handled in `aggregate.ts` & `engine.ts` |
| AGG-05 | **Single-day history (1 sales row for a SKU)** | `history.length === 1`; `avg7 = avg30 = blend = unitsSold`; all 7 DOW factors default to `1.0`. | Add dedicated unit test |
| AGG-06 | **Product renamed or stock/cost updated over time** | Latest date wins; earlier product names or stale stock values are ignored for snapshot metadata. | Covered (`velocity.test.ts`) |

---

## 3. Baseline Velocity, Seasonality & Event Multipliers

**Modules:** `lib/forecast/velocity.ts`, `lib/forecast/events.ts`, `lib/forecast/engine.ts`

| ID | Scenario | Expected Behavior | Status |
| --- | --- | --- | --- |
| VEL-01 | **Short history (`< 7` days or `7–29` days)** | `avg7` and `avg30` average over all available days instead of dividing by fixed 7 or 30. | Covered (`velocity.test.ts`) |
| VEL-02 | **Fewer than 4 observations for a weekday in last 56 days** | That weekday's seasonal factor defaults to `1.0` to avoid noisy spikes. | Covered (`velocity.test.ts`) |
| VEL-03 | **Extreme weekday skew** (e.g. Saturday 10× average, Monday 0 sales) | DOW factors clamp strictly to `[0.5, 2.0]`. | Covered (`velocity.test.ts`) |
| VEL-04 | **All-zero sales across the 56-day window** | `overall === 0` avoids `0 / 0 = NaN`; all DOW factors stay `1.0`, `blend = 0`, `projectedDailyDemand = 0`. | Covered (`engine.test.ts`) |
| EVT-01 | **Inclusive event boundaries** | Event applies on `startDate`, every day between, and `endDate`, and does **not** apply on `startDate - 1` or `endDate + 1`. | Covered (`events.test.ts`) |
| EVT-02 | **Multiple overlapping events exceeding `multiplierCap` (`3.0`)** | Individual multipliers multiply together, then clamp at `3.0` *before* scaling baseline daily demand (e.g. `1.35 × 1.5 × 2.0 = 4.05 -> 3.0`). | Covered (`events.test.ts`) |
| EVT-03 | **Post-event demand drop (`multiplier < 1.0`)** | No lower floor is applied; lowers adjusted daily demand and planning-horizon `projectedDailyDemand`. | Covered (`events.test.ts`, `engine.test.ts`) |
| EVT-04 | **Overlapping surge + drop** (e.g. `1.5 × 0.6 = 0.9`) | Product is computed accurately without prematurely clamping either event. | Handled in `events.ts` |
| EVT-05 | **Short event spike inside a longer planning horizon** | `projectedDailyDemand` averages over `leadTimeDays + targetCoverageDays`, diluting brief spikes with quieter post-event days to prevent over-ordering. | Covered (`engine.test.ts`) |
| EVT-06 | **Event falls after day 14 but within planning horizon** (e.g. `leadTimeDays + targetCoverageDays = 26`, event on day 18) | Engine scales day 18 inside `projectedDailyDemand` and reorder math, while chart stays capped at 14 days. *Note:* `nextEvent()` in `template.ts` and `summarizeSku()` currently scans the 14-day `dailyForecast`; consider scanning full planning days if long-horizon events must be named in explanations. | Known subtlety to verify |
| EVT-07 | **Past events (`endDate <= asOf`)** | Never match future forecast offsets (`offset >= 1`) and have zero impact on forecasts. | Handled in `engine.ts` |

---

## 4. Cover, Stockout Date, Risk Precedence & Reorder Math

**Modules:** `lib/forecast/engine.ts`, `lib/forecast/defaults.ts`

| ID | Scenario | Expected Behavior | Status |
| --- | --- | --- | --- |
| RSK-01 | **Zero demand + positive stock** (`projectedDailyDemand === 0`, `currentStock > 0`) | `daysOfCover = Infinity`, `stockoutDate = null` (UI shows `—`), `risk = "overstock"`, `suggestedReorderQty = 0`, `safetyStock = 0`. | Covered (`engine.test.ts`) |
| RSK-02 | **Zero demand + zero stock** (`projectedDailyDemand === 0`, `currentStock === 0`) | `daysOfCover = Infinity`, `stockoutDate = null`, `risk = "healthy"` (must **not** classify as `overstock` or `critical`). | Covered (`engine.test.ts`) |
| RSK-03 | **Zero stock + positive demand** (`currentStock === 0`, `projectedDailyDemand > 0`) | `daysOfCover = 0`, `stockoutDate = asOf`, `risk = "critical"`, full gross need suggested. | Handled in `engine.ts` |
| RSK-04 | **Boundary equality on unrounded cover** (`daysOfCover = 5.04` vs `leadTimeDays = 5`) | Displayed as `5.0d` in table, but compared unrounded (`5.04 > 5 -> warning`, not `critical`). Exact `<= leadTimeDays` is `critical`; exact `<= leadTimeDays + 3` is `warning`; exact `>= 60` is `overstock`. | Covered (`acceptance.test.ts`) |
| RSK-05 | **Critical/warning precedence over overstock** (e.g. `leadTimeDays = 65`, `daysOfCover = 62`) | `critical` and `warning` are evaluated before `overstockCoverDays` (`60`), so the SKU flags `critical`. | Covered (`acceptance.test.ts`) |
| RSK-06 | **Fractional gross need and negative net need** | `safetyStock = ceil(projectedDailyDemand * safetyStockDays)`; `ceil` applied once to `grossNeed - currentStock`; result floored at `0`. | Covered (`engine.test.ts`) |
| RSK-07 | **Zero safety-stock days (`safetyStockDays = 0`)** | Allowed by `sanitizeSettings` (`0–30`), producing `safetyStock = 0` without error. | Handled in `defaults.ts` |
| RSK-08 | **Pinned Cold Brew acceptance fixture** (stock `45`, lead time `5`, exam multiplier `1.35`) | Flags `critical`, `daysOfCover <= 5`, non-zero `suggestedReorderQty`, non-null `stockoutDate`, and exam event tagged in `dailyForecast`. | Covered (`engine.test.ts`) |

---

## 5. Approvals, KPI Rollups & Purchase-Order Export

**Modules:** `context/ForecastProvider.tsx`, `lib/csv/exportPo.ts`, `components/dashboard/KpiCards.tsx`, `components/dashboard/SkuTable.tsx`

| ID | Scenario | Expected Behavior | Status |
| --- | --- | --- | --- |
| PO-01 | **Explicit approved quantity of `0`** | Stored as `0` in `approvals`, overrides non-zero suggestion, sets SKU capital contribution to `$0`, and omits the line from `purchase_order_YYYY-MM-DD.csv`. | Covered (`engine.test.ts`, `exportPo.test.ts`) |
| PO-02 | **All SKUs have `approvedReorderQty === 0`** | Export button disables; calling export returns `0` and shows a non-blocking message rather than downloading a header-only file. | Handled in `Dashboard.tsx` & `ForecastProvider.tsx` |
| PO-03 | **Approval edit isolation (performance & API budget)** | Editing `approvedReorderQty` updates only the approval overlay and `capitalRequired` KPI; it does **not** re-run `forecastPortfolio()` or trigger `POST /api/explain`. | Enforced in `ForecastProvider.tsx` |
| PO-04 | **Approvals persistence across re-forecasts & CSV uploads** | Changing events/settings preserves all approvals; uploading a new POS CSV keeps approvals for surviving `sku_id`s and prunes removed ones; loading demo data confirms first and resets approvals. | Handled in `ForecastProvider.tsx` & `IngestPanel.tsx` |
| PO-05 | **Missing `unit_cost` in KPIs & PO export** | Excluded from `lostRevenueAtCost` and `capitalRequired`; cards explicitly state how many SKUs were omitted; PO CSV outputs blank `""` for `unit_cost` and `line_cost`. | Covered (`engine.test.ts`, `exportPo.test.ts`) |
| PO-06 | **Export row order follows active table sort** | Changing table sort (e.g. by Product, Category, or Stock) exports PO rows in the exact current table order. | Covered (`exportPo.test.ts`) & wired via `sortedSkus` |
| PO-07 | **Export filename date** | Always formatted `purchase_order_YYYY-MM-DD.csv` using the local export date (`todayIso()`). | Covered (`exportPo.test.ts`) |

---

## 6. Browser Persistence & SSR Hydration

**Modules:** `lib/storage/persist.ts`, `context/ForecastProvider.tsx`

| ID | Scenario | Expected Behavior | Status |
| --- | --- | --- | --- |
| STR-01 | **Empty `localStorage` on first visit** | Renders empty-state prompt and ingest panel cleanly with no errors. | Handled |
| STR-02 | **Corrupted JSON or partial keys in `localStorage`** | `loadSession` catches `JSON.parse` errors and returns `null`; missing optional keys (`events`, `settings`, `approvals`) default safely while valid `rows` load. | Handled in `persist.ts` (add unit test) |
| STR-03 | **`QuotaExceededError` or disabled storage (private browsing)** | `saveSession` catches exceptions, returns a non-blocking notice shown as a dismissible banner, and keeps the in-memory session fully functional. | Handled in `persist.ts` & `Dashboard.tsx` |
| STR-04 | **Debounced writes under rapid edits** | Writes debounce (`300 ms`) to prevent UI jank on large datasets; derived forecasts, model prose, and Copilot chat history are never written to `localStorage`. | Handled in `ForecastProvider.tsx` |
| STR-05 | **Next.js 16 `cacheComponents` prerender & hydration** | `todayIso()` and `localStorage` reads execute strictly after client mount (`useEffect`), avoiding prerender `new Date()` errors and React hydration mismatches. | Verified via `next build` |

---

## 7. Explanations, Optional AI Routes & Ask the Copilot

**Modules:** `lib/explain/template.ts`, `lib/explain/intents.ts`, `lib/ai/payload.ts`, `lib/ai/provider.ts`, `app/api/explain/route.ts`, `app/api/chat/route.ts`, `components/dashboard/CopilotDrawer.tsx`

| ID | Scenario | Expected Behavior | Status |
| --- | --- | --- | --- |
| AI-01 | **No API key configured** | `GET /api/explain` returns `200 {"enabled":false}`; `POST /api/explain` and `POST /api/chat` return `503 {"fallback":true}`. UI keeps template explanations without surfacing errors, and Copilot runs engine-backed prompts offline. | Verified live + handled |
| AI-02 | **Batch size > 25 at-risk SKUs** | Both client (`ForecastProvider`) and `POST /api/explain` slice batches to at most 25 SKUs. | Handled |
| AI-03 | **Model returns unknown/hallucinated `skuId` or empty text** | Filtered out on both server and client; unreturned SKUs retain their deterministic template text (`source: "template"`). | Handled |
| AI-04 | **Model wraps JSON in markdown fences or returns invalid JSON / provider error** | Route strips leading/trailing code fences; invalid JSON or provider exceptions return `503 {"fallback":true}` so templates remain intact. | Handled |
| AI-05 | **Oversized (> 100 KB) or non-JSON request to `/api/explain` or `/api/chat`** | Non-JSON `Content-Type` returns `415`; payload > 100 KB (header or UTF-8 byte length) returns `413`; malformed JSON returns `400`. | Covered (`provider.test.ts`, `routes.test.ts`) |
| AI-06 | **Raw CSV privacy guarantee** | `summarizeSku()` and `portfolioDigest()` never include raw sales rows, `history` arrays, or `dailyForecast` arrays. | Covered (`payload.test.ts`) |
| AI-07 | **Stale `/api/explain` response after fast event/settings edits** | In-flight requests abort via `AbortController`; responses are keyed by `forecastKey` so stale model text is never overlaid on a newer forecast. | Handled in `ForecastProvider.tsx` |
| AI-08 | **Lead-time what-if isolation & explicit apply** | `"What happens if supplier lead time increases by 2 days?"` clones rows and re-runs `forecastPortfolio` without mutating live state. Live rows change only if the user clicks the turn's "Apply" button (which disables once applied). | Covered (`intents.test.ts`) & wired |
| AI-09 | **Single-SKU Copilot query for open drawer row** | Questions like `"Why reorder this item?"` resolve against `activeSkuId` when `SkuDetailDrawer` is open. | Covered (`intents.test.ts`) |
| AI-10 | **Chat network failure mid-conversation** | Preserves existing transcript and renders a one-line `Retry` control without clearing user history. | Handled in `CopilotDrawer.tsx` |
| AI-11 | **Template truthfulness on healthy/overstock & eventless SKUs** | Never fabricates an event when none matches; omits 7d/30d divergence note when `avg30 === 0` or `|avg7 - avg30| / avg30 < 20%`. | Covered (`template.test.ts`) |

---

## 8. UI Interactions & Visual Boundaries

**Modules:** `components/dashboard/*`

| ID | Scenario | Expected Behavior | Status |
| --- | --- | --- | --- |
| UI-01 | **Demo load overwrite confirmation** | Clicking **Load Sample Retail Data** when a dataset is already loaded prompts for confirmation before replacing rows, events, and approvals. | Handled in `IngestPanel.tsx` |
| UI-02 | **Invalid local event form submission** | Empty name, invalid date, `endDate < startDate`, or `multiplier <= 0` keeps user input in the form with an inline alert and never modifies the active event list. | Handled in `EventEditor.tsx` |
| UI-03 | **Out-of-bounds settings inputs** | `sanitizeSettings` clamps `targetCoverageDays` to `[1, 90]` and `safetyStockDays` to `[0, 30]`; `NaN` falls back cleanly. | Handled in `defaults.ts` |
| UI-04 | **Search / filter yields 0 matching rows** | Table displays `"No SKUs match the current search or filters"` while keeping filter controls accessible (distinct from empty-dataset state). | Handled in `SkuTable.tsx` |
| UI-05 | **Independent drawers & keyboard dismissal** | `CopilotDrawer` can open alongside the triage table without losing table filters/sort; pressing `Escape` dismisses open drawers/popovers. | Handled |
| UI-06 | **Recharts edge cases** (1-day history, flat 0-sales line, multiple events on the same day) | Chart bridges final history point cleanly to 14-day forecast, disables animation lag, and concatenates overlapping event names in tooltips. | Handled in `SkuDetailDrawer.tsx` |
| UI-07 | **Status color reservation** | Risk colors (`critical`, `warning`, `healthy`, `overstock`) appear strictly in `StatusBadge`, never on primary CTA buttons. | Enforced in `globals.css` & components |

---

## 9. Unit Test Coverage Summary

The automated suite passes **62 tests across 16 files** with zero React imports, including:

1. **`lib/forecast/dates.test.ts`** — leap-year dates (`2024-02-29` vs `2026-02-29`), EU `25/12/2026`, invalid `2026-04-31`, `13/13/2026`, and `formatDisplayDate(null) === "—"`.
2. **`lib/acceptance.test.ts`** — full Phase 7 8-step acceptance pipeline, unrounded boundary `daysOfCover = 5.04` (`RSK-04`), `leadTimeDays = 65` vs `overstockCoverDays = 60` precedence (`RSK-05`), multiplier clamp `> 3.0`, zero-demand em dash & reorder `0`, and storage-quota fallback (`STR-03`).
3. **`lib/storage/persist.test.ts`** — corrupted `localStorage` JSON recovery (`STR-02`) and `QuotaExceededError` non-blocking warning (`STR-03`).
4. **`lib/ai/provider.test.ts` & `lib/ai/routes.test.ts`** — `readBoundedJson` (`415`/`413`/`400`), provider env selection, `GET`/`POST /api/explain` (`200`/`503`/dedup/25-SKU cap/sanitization), and `POST /api/chat` (`503`/stream/role sanitization).
