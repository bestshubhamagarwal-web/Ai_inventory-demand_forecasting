# Architecture

AI Inventory & Demand Forecasting Copilot, V1.

This document describes how the MVP in [problemStatement.md](problemStatement.md) is structured. Forecasting math is deterministic and runs in the browser. Language models only explain numbers the engine already computed. The app remains fully usable when no model API key is configured.

## 1. Goals and constraints

| Goal | Architectural consequence |
| --- | --- |
| Act within 60 seconds of a CSV upload | Single-page dashboard. Parsing, forecasting, and purchase-order export run on the client. No account, database, or upload round-trip. |
| Trustworthy reorder numbers | The forecast engine is the source of truth. Explanations and chat quote engine output. They do not invent quantities, dates, or multipliers. |
| Works with no API key | Every SKU gets a deterministic template explanation. Chat answers known questions by re-running the engine. |
| Small-to-midsize retailer, one store | One in-memory dataset per browser. No multi-store tenancy, auth, or supplier portal in V1. |
| Local context matters | Events are first-class inputs. Category and store-wide multipliers change projected daily demand before risk and reorder math. |

Data stays in the browser except for short JSON summaries sent to `/api/explain` and `/api/chat` when a key is present. Raw CSV text is never sent to a model.

## 2. System context

```mermaid
flowchart LR
  manager[Store manager]
  ui[Next.js dashboard]
  engine[Forecast engine]
  storage[(localStorage)]
  api[AI route handlers]
  model[OpenAI or Anthropic]

  manager -->|CSV, events, approvals| ui
  ui --> engine
  engine -->|SKU forecasts and KPIs| ui
  ui <-->|persist dataset and approvals| storage
  ui -->|SKU or portfolio summary| api
  api --> model
  api -->|plain-language text| ui
  ui -->|purchase_order CSV| manager
```

The browser holds sales history, events, settings, and approved quantities. The forecast engine is a set of pure functions. Route handlers are optional narrators.

## 3. Logical layers

```mermaid
flowchart TB
  subgraph presentation [Presentation]
    page[Dashboard page]
    table[SKU triage table]
    drawers[Detail and copilot drawers]
  end

  subgraph appstate [Application state]
    ctx[ForecastProvider]
    persist[localStorage adapter]
  end

  subgraph domain [Domain]
    csv[CSV parse and PO export]
    forecast[Forecast and risk engine]
    explain[Template explanations and what-if intents]
  end

  subgraph remote [Optional remote]
    explainRoute["/api/explain"]
    chatRoute["/api/chat"]
  end

  page --> ctx
  table --> ctx
  drawers --> ctx
  ctx --> csv
  ctx --> forecast
  ctx --> explain
  ctx --> persist
  drawers -.-> explainRoute
  drawers -.-> chatRoute
```

- **Presentation** renders KPIs, the triage table, charts, and drawers. It does not reimplement reorder math.
- **Application state** owns the dataset, events, settings, and per-SKU approved quantities. Forecasts are derived with `useMemo` and are not stored as canonical data.
- **Domain** is framework-free TypeScript under `lib/`. Unit tests target this layer.
- **Remote** turns structured summaries into prose. If the call fails or no key exists, the UI keeps the template text.

## 4. Repository layout

```
app/
  layout.tsx                      Root layout, fonts, metadata
  page.tsx                        Server shell that mounts the dashboard
  globals.css
  api/explain/route.ts            Batch or single-SKU explanation
  api/chat/route.ts               Streaming copilot answers
components/
  dashboard/
    Dashboard.tsx                 Client composition root
    IngestPanel.tsx               POS dropzone, events CSV, demo button
    EventEditor.tsx               Add, edit, remove local events
    KpiCards.tsx
    SkuTable.tsx                  Filters, status, editable approved qty
    StatusBadge.tsx
    SkuDetailDrawer.tsx           History vs 14-day forecast chart
    CopilotDrawer.tsx             Ask the Copilot
    SettingsPopover.tsx           Coverage days and safety-stock days
lib/
  types.ts
  csv/parsePos.ts
  csv/parseEvents.ts
  csv/exportPo.ts
  csv/schema.ts                   Column names and aliases
  demo/sampleData.ts              Seeded 75-day dataset
  forecast/aggregate.ts           Rows to SKU snapshots
  forecast/velocity.ts            7-day, 30-day, day-of-week factors
  forecast/events.ts              Daily multipliers
  forecast/engine.ts              Orchestrates one portfolio run
  forecast/defaults.ts
  explain/template.ts
  explain/intents.ts              Local what-if and triage questions
  ai/payload.ts                   Summaries safe to send to a model
  storage/persist.ts
context/
  ForecastProvider.tsx
```

UI components stay presentational. `ForecastProvider` is the only place that calls the engine and persistence.

## 5. Runtime view

One client session looks like this:

```mermaid
sequenceDiagram
  participant User
  participant UI
  participant Engine
  participant Store as localStorage
  participant API as /api/explain

  User->>UI: Load sample data or drop a POS CSV
  UI->>UI: Papa Parse and validate
  UI->>Engine: rows, events, settings
  Engine-->>UI: SKU forecasts and KPIs
  UI->>Store: save rows, events, settings
  UI->>UI: Render template explanations immediately
  opt API key configured
    UI->>API: summaries for Critical and Warning SKUs
    API-->>UI: Replace template text when the response returns
  end
  User->>UI: Edit approved qty and export
  UI-->>User: purchase_order_YYYY-MM-DD.csv
```

Changing an approved quantity does not recompute forecasts or call the model. Changing rows, events, coverage days, or safety-stock days does.

## 6. Domain model

### 6.1 Inputs

A POS file is a list of daily observations. Inventory fields are repeated on each row; the engine treats them as a snapshot, not as a time series.

| Field | Required | Rule |
| --- | --- | --- |
| `date` | yes | Calendar date. ISO `YYYY-MM-DD` preferred. Common US and EU numeric forms accepted when unambiguous. |
| `sku_id` | yes | Stable string identifier. Compared case-sensitively after trim. |
| `product_name` | yes | Display name. Latest row wins. |
| `category` | yes | Used for event matching. Compared case-insensitively. |
| `units_sold` | yes | Non-negative number. Rows for the same SKU and date are summed. |
| `current_stock` | yes | Non-negative number. Value on the latest date for that SKU wins. |
| `lead_time_days` | yes | Positive number of supplier days. Latest date wins. Rounded to the nearest integer, minimum 1. |
| `unit_cost` | no | Non-negative number. Latest date wins. Missing cost excludes that SKU from capital and lost-revenue totals. |

An event file or an event created in the UI:

| Field | Required | Rule |
| --- | --- | --- |
| `date` | yes | First day the multiplier applies. |
| `end_date` | no | Last day, inclusive. Omitted means a one-day event. The sample CSV may omit this column. The editor can set it. |
| `event_name` | yes | Shown in explanations. |
| `event_type` | yes | Label such as `holiday`, `exam`, `weather`, `payday`. Display only in V1. |
| `expected_impact_multiplier` | yes | Demand scale. `1.35` means +35%. Values must be greater than 0. A multiplier below 1 models a post-event drop. |
| `affected_categories` | yes | Pipe- or comma-separated category names. Empty, `all`, or `*` means store-wide. |

Internal event records always have `id`, `startDate`, and `endDate`. A CSV row with only `date` becomes `endDate = startDate`.

### 6.2 Derived SKU snapshot

Aggregation produces one snapshot per `sku_id`:

- Identity and commercial fields come from the latest sales date.
- History is a dense daily series from the earliest to the latest date in that SKU, with missing days filled as `0` units sold.
- Gaps are true zero-sales days. They pull averages down, which is what a buyer expects from a POS extract that skips quiet days.

### 6.3 Forecast result

Each SKU forecast carries:

- `avg7`, `avg30`, blended baseline, and a day-of-week factor for Monday–Sunday
- `projectedDailyDemand`, the single rate used by the published cover and reorder formulas
- `dailyForecast` for the next 14 days: baseline units, event-adjusted units, and the names of events that applied
- `daysOfCover`, `stockoutDate`, and `risk`
- `suggestedReorderQty`, `approvedReorderQty`, `safetyStock`, `targetCoverageDays`
- `explanation` text and a `source` of `template` or `model`
- `unitsAtRisk` and `lostRevenue` for KPI rollups

`approvedReorderQty` defaults to the suggestion. User edits live in a separate map keyed by `sku_id` so a re-forecast keeps approvals when the SKU still exists.

### 6.4 Settings

| Setting | Default | Meaning |
| --- | --- | --- |
| `targetCoverageDays` | 14 | Days of stock to hold after the supplier lead time |
| `safetyStockDays` | 3 | Extra days of projected demand added as safety stock |
| `velocityWeights` | 0.6 / 0.4 | Weight on the 7-day average vs the 30-day average |
| `warningBufferDays` | 3 | Warning when cover is within lead time plus this buffer |
| `overstockCoverDays` | 60 | Cover at or above this value is Overstock |
| `dowClamp` | 0.5 to 2.0 | Limits noisy weekday factors on short history |
| `multiplierCap` | 3.0 | Upper bound on the combined event multiplier for one day |

V1 exposes coverage days and safety-stock days in the UI. The other settings stay in `lib/forecast/defaults.ts`.

## 7. Forecast engine

`forecastPortfolio(rows, events, settings, approvals)` is a pure function. It aggregates, scores every SKU, then rolls up KPIs.

### 7.1 Baseline velocity

For each SKU, using the dense history and letting "today" be the day the dashboard is opened:

1. `avg7` is the mean units sold over the last 7 days of history, ending on the latest date in the file. If history is shorter than 7 days, use all available days.
2. `avg30` is the same window at 30 days.
3. Blended daily rate = `0.6 * avg7 + 0.4 * avg30`.
4. Day-of-week factor for weekday `w` is that weekday's mean divided by the mean of all days in the history window (up to 56 days). If a weekday has fewer than 4 observations, its factor is `1`. Factors are clamped to `[0.5, 2.0]`.
5. Baseline for a future date = blended daily rate × that date's day-of-week factor.

The latest date in the file is the end of history. Forecast dates start the next calendar day. The UI labels the stockout clock from the actual current day, and the engine uses the same current day for "today" so cover is not shifted by a stale last-sale date. Days between the last sale and today contribute no historical sales; they also are not back-filled as zero into the averages unless those dates exist inside the file's span.

### 7.2 Event-adjusted daily demand

For each of the next `max(14, leadTimeDays + targetCoverageDays)` days:

1. Start with that day's baseline.
2. Collect events whose inclusive range contains the day and whose categories are store-wide or include the SKU category.
3. Combined multiplier = product of those events' multipliers, then clamped to at most `3.0`. A floor is not applied, so a multiplier such as `0.7` can represent a demand drop.
4. Adjusted units = baseline × combined multiplier.

The chart uses the first 14 adjusted days. Event names that hit those days are attached for the explanation and the chart markers.

### 7.3 Projected daily demand

`projectedDailyDemand` is the mean adjusted demand over the planning horizon `leadTimeDays + targetCoverageDays`, minimum one day.

This is the rate plugged into the V1 formulas. A finals-week spike inside the horizon raises it. A spike that ends before the horizon ends is diluted by the quieter days after it, which is how post-event overbuying is avoided.

If the blended rate is `0`, projected demand is `0`.

### 7.4 Cover, stockout, and risk

Published formulas:

```
daysOfCover = projectedDailyDemand === 0
  ? Infinity
  : currentStock / projectedDailyDemand

stockoutDate = projectedDailyDemand === 0
  ? null
  : today + ceil(daysOfCover) calendar days
```

`daysOfCover` is stored unrounded for comparisons and shown to one decimal in the table.

Risk, evaluated in this order:

| Status | Condition |
| --- | --- |
| `critical` | `daysOfCover <= leadTimeDays` |
| `warning` | `daysOfCover <= leadTimeDays + warningBufferDays` |
| `overstock` | `daysOfCover >= overstockCoverDays`, or projected demand is `0` and `currentStock > 0` |
| `healthy` | Every other SKU, including zero stock and zero demand |

Critical and warning win over the overstock threshold. A SKU with 70 days of cover and a 5-day lead time is Overstock. A SKU with 4 days of cover and a 5-day lead time is Critical.

### 7.5 Reorder quantity

```
safetyStock = ceil(projectedDailyDemand * safetyStockDays)

grossNeed = projectedDailyDemand * (leadTimeDays + targetCoverageDays) + safetyStock

suggestedReorderQty = max(0, ceil(grossNeed - currentStock))
```

`ceil` is applied once at the end so fractional units become a whole order quantity. The result is never negative.

Approved quantity initializes to this suggestion. Export uses the approved value, including an explicit `0` when the buyer clears a line.

### 7.6 Portfolio KPIs

| Card | Calculation |
| --- | --- |
| SKUs at risk | Count of SKUs in `critical` or `warning`. |
| Projected lost revenue | For each at-risk SKU, `unitsAtRisk = max(0, projectedDailyDemand * leadTimeDays - currentStock)`. Lost revenue is `unitsAtRisk * unitCost`. SKUs without `unitCost` are omitted from the sum, and the card states how many were omitted. |
| Suggested reorder units | Sum of `suggestedReorderQty`. |
| Capital required | Sum of `approvedReorderQty * unitCost` where cost is present. |

Lost revenue is valued at unit cost because the POS file has no selling price. The card label says "at cost" so a buyer does not read it as margin or retail sales.

## 8. Plain-language layer

Numbers are computed before any sentence is written. Two generators share one input shape, `SkuExplanationInput`: product name, SKU id, approved or suggested quantity, stock, days of cover, lead time, risk, the next material event (name, start, percent change), and the 7-day versus 30-day averages when they diverge enough to mention.

### 8.1 Template fallback

`explainSku()` in `lib/explain/template.ts` always runs. It fills a short paragraph:

- Order quantity and product, for SKUs with a suggested quantity above 0.
- Stock, days of cover, and lead time, when cover is inside the lead-time window.
- The next matching event and its percent change, when one falls inside the planning horizon.
- A hold message for healthy and overstocked SKUs, including which event was considered.

Templates mention only fields present on the forecast. A SKU with no matching event does not receive a fabricated holiday.

The dashboard shows template copy immediately. When `POST /api/explain` returns, that SKU's explanation source flips to `model`. A failed request leaves the template in place.

### 8.2 Explain route

`POST /api/explain`

```json
{
  "skus": [
    {
      "skuId": "SKU-104",
      "productName": "Cold Brew Coffee",
      "category": "Beverages",
      "currentStock": 45,
      "leadTimeDays": 5,
      "daysOfCover": 3.1,
      "suggestedReorderQty": 140,
      "risk": "critical",
      "projectedDailyDemand": 14.5,
      "nextEvent": {
        "name": "Local University Exam Cycle",
        "startDate": "2026-12-14",
        "percentChange": 35
      }
    }
  ]
}
```

The handler sends at most 25 SKUs per request. The system prompt requires the model to use only the JSON, to name the product, quantity, cover, lead time, and event when those fields are present, and to stay under 80 words per SKU. The response is JSON `{ "explanations": [{ "skuId": "...", "text": "..." }] }`.

Provider selection:

- `AI_PROVIDER=openai` and `OPENAI_API_KEY`, or
- `AI_PROVIDER=anthropic` and `ANTHROPIC_API_KEY`

If the selected key is missing, the route returns `503` with `{ "fallback": true }` and the client keeps templates. The UI does not treat that as a user-facing error.

### 8.3 Ask the Copilot

The drawer has two paths.

**Engine path.** `lib/explain/intents.ts` handles questions the engine can answer exactly:

- Lead-time what-if ("if lead time increases by 2 days") clones settings or per-SKU lead time, re-runs `forecastPortfolio`, and answers from the diff: which SKUs change status, and how suggested quantity moves.
- Category risk ("which snacks are most at risk next week") filters the current forecast by category and risk, ordered by days of cover.
- Single-SKU status questions resolve against the open row or a named SKU in the table.

These answers render even when no API key exists. The scenario is not written back to the live plan unless the user applies it.

**Model path.** Anything the intent parser does not claim is sent to `POST /api/chat` with:

- The user question and the last few turns
- A portfolio digest: KPI totals, the at-risk SKUs (same summary shape as explain), and active events

The route streams text with the Vercel AI SDK. The prompt forbids new arithmetic. If no key is configured, the drawer says the question needs the copilot connection and still offers the engine-backed prompts as examples. Chat history lives in component state for the session and is not written to `localStorage`.

## 9. User interface

One route, `/`, renders the operational dashboard. There is no marketing page and no second workflow.

| Region | Behavior |
| --- | --- |
| Ingest panel | Drag-and-drop POS CSV, secondary events CSV, "Load sample retail data", and validation messages. |
| Event editor | List of upcoming events with multiplier, categories, and date range. Add and delete without a separate page. |
| KPI row | Four cards from the portfolio rollup. |
| Triage table | Search, risk filter, category filter. Columns: product, category, stock, cover, stockout date, status, suggested qty, approved qty. Default sort is risk severity, then days of cover ascending. |
| Detail drawer | Opens from a row. Recharts line chart of historical daily sales and the next 14 forecast days, with event days marked. Template or model explanation beside the chart. |
| Copilot drawer | Independent of the detail drawer so a buyer can ask a portfolio question without losing the table. |
| Settings | Target coverage days and safety-stock days. Changes recompute the portfolio. |

Status colors are reserved for the four risk states and are not reused for buttons. Primary actions are Load sample data, Export purchase order, and Ask the Copilot.

### Empty and error states

- First visit with empty storage shows the ingest panel and a short prompt to load sample data. The table area explains that forecasts appear after data is loaded.
- A CSV with missing required columns lists those columns and does not replace the current dataset.
- Valid rows are kept when individual rows fail. A summary reports how many rows were skipped and why (bad date, negative units, unknown SKU).
- A SKU with `projectedDailyDemand` of 0 shows an em dash for stockout date and a status of Overstock or Healthy per the risk rules.

## 10. CSV contracts

### 10.1 Parsing

Papa Parse runs in the browser with `header: true`, `skipEmptyLines: true`, and `transformHeader` that trims and lowercases. Accepted header aliases:

| Canonical | Aliases |
| --- | --- |
| `date` | `sale_date`, `order_date` |
| `sku_id` | `sku`, `item_id` |
| `product_name` | `product`, `name`, `item_name` |
| `units_sold` | `qty`, `quantity`, `units` |
| `current_stock` | `stock`, `on_hand` |
| `lead_time_days` | `lead_time` |
| `unit_cost` | `cost` |
| `event_name` | `name`, `event` |
| `expected_impact_multiplier` | `multiplier`, `impact` |
| `affected_categories` | `categories`, `category` |

### 10.2 Purchase order export

File name: `purchase_order_YYYY-MM-DD.csv`, using the export date.

Columns:

```
sku_id, product_name, category, approved_reorder_qty, unit_cost, line_cost, risk, days_of_cover, stockout_date
```

Rows are the SKUs whose approved quantity is greater than 0, in the same order as the current table sort. `line_cost` is blank when `unit_cost` is missing. Export builds the file with Papa Parse unparse and downloads it through a temporary object URL. Nothing is uploaded.

## 11. Persistence

`localStorage` keys, versioned so a later schema can ignore old payloads:

| Key | Contents |
| --- | --- |
| `copilot.pos.v1` | Normalized sales rows after a successful parse |
| `copilot.events.v1` | Event records |
| `copilot.settings.v1` | Coverage and safety days |
| `copilot.approvals.v1` | Map of `sku_id` to approved quantity |

Writes are debounced. If `JSON.stringify` throws or the quota is exceeded, the in-memory session keeps working and a non-blocking note says this browser could not save the dataset. Forecast results and model prose are not persisted; they are recreated on load. Demo data and uploaded data share the same keys, so loading the demo replaces the previous dataset after the user confirms when a dataset is already present.

## 12. Demo dataset

`lib/demo/sampleData.ts` exports a pure generator seeded with a fixed number so the first session is identical across machines. It produces about 75 days for 16 SKUs across Beverages, Snacks, Grocery, and Household, with weekend lift built into the series. At least two SKUs are inside their lead time, one is overstocked, and the rest are healthy. Two upcoming events ship with it: a multi-day university exam cycle at `1.35` on Beverages and Snacks, and a one-day holiday rush at `1.50` store-wide. The generator does not call the network.

## 13. Error handling and boundaries

| Failure | Behavior |
| --- | --- |
| Invalid POS or events file | Keep the previous dataset. Show column and row errors. |
| No API key or explain `503` | Template explanations remain. |
| Chat request fails | Leave the transcript in place and show a one-line retry. |
| Model returns an unknown `skuId` | Ignore that entry. |
| Division by zero demand | Infinite cover, null stockout date, reorder quantity 0. |
| Multiplier product above the cap | Clamp to `3.0` before demand is scaled. |

The engine throws only on programmer errors. User data produces a result object or a validation report.

## 14. Security and privacy

V1 has no authentication because there is no shared workspace. Protections that still apply:

- Route handlers accept JSON only, with a body limit of 100 KB.
- Prompts include SKU summaries, not raw CSV and not the full sales history.
- Keys are server environment variables. The client learns only whether AI is enabled, via the `503` fallback or a tiny `GET /api/explain` that returns `{ "enabled": true | false }` and no secret.
- Downloaded purchase orders are generated locally.

This is appropriate for a single-user demo. A shared deployment would need auth before any dataset leaves the browser.

## 15. Testing

Domain tests do not render React.

| Area | Cases |
| --- | --- |
| POS parser | Header aliases, summed duplicate dates, latest-row stock, rejected negative units |
| Velocity | Dense zero-fill, short history, weekend factor clamp |
| Events | Store-wide vs category, inclusive ranges, multiplier cap, demand drop below 1 |
| Risk | Critical when cover is inside lead time, warning inside lead time plus 3, overstock at high cover, zero demand |
| Reorder | Floor at 0, ceil of fractional need, safety stock included |
| Template | Critical copy includes product, quantity, lead time, and event name |
| PO export | Skips zero approvals, blank line cost when unit cost is absent |
| Intents | Lead-time what-if changes status only in the scenario result |

A fixture SKU with stock 45, lead time 5, and an exam multiplier reproduces a critical flag and a non-zero reorder so the acceptance example stays pinned.

## 16. V1 boundaries

In scope: one store, client-side POS and events, deterministic SKU forecasts, four risk states, template and optional model explanations, what-if questions answered by re-running the engine, and a purchase-order CSV.

Later, and not part of this architecture: accounts, a database, live POS connectors, multi-location inventory, supplier EDI, price and margin files, probabilistic models, and automatic purchase submission.

## 17. Build order

Implement in this order so each step is demoable:

1. Types, defaults, sample data, and the forecast engine with tests.
2. CSV parse and purchase-order export.
3. `ForecastProvider`, persistence, and the dashboard table with KPI cards.
4. Event editor and settings, wired to the same engine.
5. Detail drawer chart and template explanations.
6. Explain and chat routes, with the UI falling back to templates and intent answers.
