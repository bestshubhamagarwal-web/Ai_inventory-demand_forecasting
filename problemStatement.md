# AI Inventory & Demand Forecasting Copilot

## Overview

Build a modern, lightweight web application that acts as an **AI Inventory & Demand Forecasting Copilot** for small-to-midsize retail operators and store managers.

Users upload historical POS (Point of Sale) sales CSVs alongside external local context (regional holidays, exam schedules, weather spikes, or paydays). The app forecasts SKU-level demand, predicts stockout dates, calculates suggested reorder quantities, and explains every recommendation in plain language so buyers trust the numbers and can export a purchase order immediately.

## Problem

1. **Preventable stockouts.** Retailers rely on static spreadsheets or basic averages that miss predictable local demand spikes (exam-week snack rushes, regional festival surges), so high-velocity SKUs run out.
2. **Dead stock and cash tie-up.** Ordering without supplier lead times, safety stock, and post-event demand drops leads to over-ordering, spoilage, and markdowns.
3. **Black-box distrust.** Existing forecasting tools return raw numbers without explaining why a reorder is needed, so store managers ignore them.

## Target user and experience

- **User:** Non-technical retail store manager, merchandiser, or D2C operations lead.
- **Vibe:** Clean, high-clarity operational dashboard in the spirit of Linear, Stripe, and modern retail SaaS.
- **UI:** High-contrast status badges (Critical Stockout, Reorder Soon, Healthy, Overstocked), crisp data tables, sparklines and charts, and conversational AI insight callouts.
- **Constraint:** Zero clutter. A manager should be able to act within 60 seconds of uploading a CSV.

## Core features and user flow (MVP)

### 1. Data ingestion and sample data

- **POS CSV upload.** Drag-and-drop parser for columns: `date`, `sku_id`, `product_name`, `category`, `units_sold`, `current_stock`, `lead_time_days`, and optional `unit_cost`.
- **External factors.** Upload an `events.csv` (`date`, `event_name`, `event_type`, `expected_impact_multiplier`, `affected_categories`) and/or use an interactive list to add upcoming local events (for example, "University Finals Week: +35% on Beverages/Snacks", "Diwali/Holiday Rush: +50%").
- **Load demo dataset.** One click populates 60–90 days of realistic retail POS data plus upcoming local holiday and exam events, so the app can be tried immediately.

### 2. Forecasting and stockout engine

- **Baseline velocity.** Rolling 7-day and 30-day average daily sales per SKU, adjusted for day-of-week seasonality (weekend vs. weekday lift).
- **Event-adjusted forecast.** Apply external factor multipliers on upcoming dates that match the SKU's category or store-wide events.
- **Stockout and reorder math:**
  - `Days of Cover` = `current_stock` / `projected_daily_demand`
  - `Projected Stockout Date` = today + `Days of Cover`
  - `Stockout Risk Flag` = Critical if `Days of Cover <= lead_time_days`; Warning if `Days of Cover <= lead_time_days + 3`
  - `Suggested Reorder Qty` = `(projected_daily_demand * (lead_time_days + target_coverage_days)) + safety_stock - current_stock`, rounded up and floored at 0

### 3. Plain-language AI reasoning

For every SKU that needs attention, or when a user opens a SKU row, generate a concise explanation that combines the math and the local context.

Example: "Order **140 units** of **Cold Brew Coffee (SKU-104)** today. Current stock (45 units) will run out in **3 days**, which is shorter than your **5-day supplier lead time**. Demand is projected to jump **+35% starting Monday** due to the *Local University Exam Cycle*."

Include an **Ask the Copilot** chat drawer where the manager can ask questions such as "What happens if supplier lead time increases by 2 days?" or "Which snacks are most at risk next week?"

### 4. Dashboard and purchase order export

- **KPI cards:** Total SKUs at risk, projected lost revenue from stockouts, suggested reorder units, and capital required.
- **SKU triage table:** Filterable by risk status (`Critical`, `Warning`, `Healthy`, `Overstock`) and category, with editable approved reorder quantities.
- **SKU detail drawer:** Historical sales vs. 14-day forecasted demand (event spikes visible) plus the AI reasoning breakdown.
- **Export:** One-click download of approved reorder quantities as `purchase_order_YYYY-MM-DD.csv`.

## Recommended tech stack

| Layer | Choice |
| --- | --- |
| Framework | Next.js (App Router) + TypeScript + Tailwind CSS |
| UI | Lucide icons, Recharts, custom Tailwind components |
| CSV | `papaparse` for client-side parsing and validation |
| AI | Vercel AI SDK or an OpenAI/Anthropic route at `/api/explain`, with a deterministic template fallback when no API key is set |
| State | Client-side React state and `localStorage` (no backend required for the MVP) |

The fallback explanation path is required so the app works immediately without an API key.

## Acceptance criteria (V1)

1. The app loads cleanly and can be explored immediately via a "Load Sample Retail Data" button.
2. Users can upload custom POS CSVs and add or edit local external events (holidays, exams, seasonal shifts).
3. The table flags stockouts that occur before supplier lead times elapse and calculates logical reorder quantities.
4. Every flagged SKU shows a jargon-free explanation that references both sales velocity and external events.
5. Users can adjust reorder quantities and download a purchase order CSV.
