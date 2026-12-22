# Phase-Wise Evaluation Suite (`eval.md`) — AI Inventory & Demand Forecasting Copilot (V1)

This evaluation playbook defines repeatable automated, HTTP, AI-faithfulness, and manual browser acceptance checks for every phase (Phases 0–7) of the [implementation plan](file:///c:/Users/hp/.gemini/antigravity/brain/f9ce77a8-31d3-45c8-8b5e-f072d5536f9f/implementation_plan.md) and [Architecture.md](Architecture.md).

---

## How to Run Evaluations

> **Windows shell note:** Because the repository directory name contains `&`, invoke local binaries directly with `node` in PowerShell to avoid `.cmd` shim splitting.

| Check | Command | Pass Criterion |
| --- | --- | --- |
| Domain & logic unit tests | `node ./node_modules/vitest/vitest.mjs run` | Exit `0`, 100% tests pass, zero React imports |
| TypeScript strict check | `node ./node_modules/typescript/bin/tsc --noEmit` | Exit `0`, 0 errors |
| ESLint check | `node ./node_modules/eslint/bin/eslint.js .` | Exit `0`, 0 errors |
| Production Next.js build | `node ./node_modules/next/dist/bin/next build` | Exit `0`, `/` static + `/api/*` dynamic routes built |
| Live production server | `node ./node_modules/next/dist/bin/next start -p 3000` | Listening cleanly on `http://localhost:3000` |

### Release-Blocking Invariants (Must Never Regress)
1. **Deterministic truth:** Every reorder quantity, cover value, stockout date, and risk flag originates from `lib/forecast/engine.ts`.
2. **Zero-API-key operability:** Loading data, forecasting, template explanations, local Copilot what-if/triage intents, editing approvals, and PO CSV export all work with no `OPENAI_API_KEY` or `ANTHROPIC_API_KEY`.
3. **Privacy & payload bounds:** Raw CSV rows and sales history arrays never leave the browser; API routes enforce JSON-only and ≤ 100 KB bodies.
4. **Approval isolation:** Editing `approvedReorderQty` never recomputes forecasts and never triggers `/api/explain`.

---

## Phase 0 Eval — Dependencies, Test Harness & App Shell

**Targets:** `package.json`, `vitest.config.ts`, `.env.example`, `app/layout.tsx`, `app/globals.css`, `app/page.tsx`

| Eval ID | Check | Method | Expected Result | Status |
| --- | --- | --- | --- | --- |
| `EVAL-P0-01` | Required packages installed (`papaparse`, `lucide-react`, `recharts`, `ai`, `@ai-sdk/openai`, `@ai-sdk/anthropic`, `vitest`, `@types/papaparse`) | Inspect `package.json` & `node_modules` | All packages resolve cleanly | PASS |
| `EVAL-P0-02` | Vitest resolves `@/*` imports in Node environment | `node ./node_modules/vitest/vitest.mjs run` | Discovers `lib/**/*.test.ts` and exits `0` | PASS |
| `EVAL-P0-03` | TypeScript compiles with `strict: true` | `node ./node_modules/typescript/bin/tsc --noEmit` | Exit `0`, 0 errors | PASS |
| `EVAL-P0-04` | Server env placeholders documented without client exposure | Inspect `.env.example` & client bundle | Lists `AI_PROVIDER`, `OPENAI_API_KEY`, `ANTHROPIC_API_KEY`; no `NEXT_PUBLIC_` secret vars | PASS |
| `EVAL-P0-05` | Single-route `/` shell & reserved risk status palette | Inspect `app/page.tsx` & `app/globals.css` | Only `/` page route exists; `--risk-*` variables unused by primary CTA buttons | PASS |

**Phase 0 Exit Gate:** All 5 checks pass before starting Phase 1.

---

## Phase 1 Eval — Forecast Engine, Demo Dataset & Domain Tests

**Targets:** `lib/types.ts`, `lib/forecast/*`, `lib/demo/sampleData.ts`

| Eval ID | Check | Method | Expected Result | Status |
| --- | --- | --- | --- | --- |
| `EVAL-P1-01` | Dense zero-fill & duplicate `(sku_id, date)` summation | `lib/forecast/velocity.test.ts` | Missing span days filled with `0`; duplicate dates summed; latest date wins for metadata | PASS |
| `EVAL-P1-02` | Rolling 7d/30d blend & DOW clamping `[0.5, 2.0]` | `lib/forecast/velocity.test.ts` | Short history averages available days; `< 4` weekday samples default to `1.0`; extreme skews clamp to `[0.5, 2.0]` | PASS |
| `EVAL-P1-03` | Inclusive event windows, case-insensitive categories, store-wide tokens (`""`, `all`, `*`) | `lib/forecast/events.test.ts` | Exact boundary inclusion; non-matching categories unaffected | PASS |
| `EVAL-P1-04` | Multiplier cap (`3.0`) & demand drops (`< 1.0`) | `lib/forecast/events.test.ts`, `engine.test.ts` | Combined product `> 3.0` clamps to `3.0`; `< 1.0` lowers projected demand and reorder quantity | PASS |
| `EVAL-P1-05` | Risk precedence & zero-demand edge cases | `lib/forecast/engine.test.ts` | `critical` (`<= LT`) > `warning` (`<= LT+3`) > `overstock` (`>= 60` or `demand=0 & stock>0`) > `healthy` (including `demand=0 & stock=0`) | PASS |
| `EVAL-P1-06` | Reorder math (`ceil` once, floor at `0`, safety stock, preserved approvals) | `lib/forecast/engine.test.ts` | Exact `safetyStock = ceil(demand * safetyDays)`, `suggested = max(0, ceil(grossNeed - stock))`, explicit `0` approval preserved | PASS |
| `EVAL-P1-07` | Pinned Cold Brew acceptance fixture (stock `45`, LT `5`, exam `1.35`) | `lib/forecast/engine.test.ts` | Flags `critical`, `daysOfCover <= 5`, non-zero `suggestedReorderQty`, exam tagged in `dailyForecast` | PASS |
| `EVAL-P1-08` | Seeded demo repeatability & risk mix | `lib/demo/sampleData.test.ts` | Identical output across calls; 16 SKUs, 75 days, 4 categories, 2 events (`1.35` Beverages/Snacks, `1.50` store-wide), `>= 2` critical, `>= 1` overstock | PASS |

**Phase 1 Exit Gate:** All 12 engine & demo tests pass with zero React imports and zero network calls.

---

## Phase 2 Eval — CSV Parsing & Purchase-Order Export

**Targets:** `lib/csv/schema.ts`, `lib/csv/parsePos.ts`, `lib/csv/parseEvents.ts`, `lib/csv/exportPo.ts`

| Eval ID | Check | Method | Expected Result | Status |
| --- | --- | --- | --- | --- |
| `EVAL-P2-01` | POS header alias normalization & CSV-to-engine round-trip | `lib/csv/parsePos.test.ts` | `sale_date`, `sku`, `product`, `qty`, `on_hand`, `lead_time`, `cost` map cleanly and feed `forecastPortfolio` | PASS |
| `EVAL-P2-02` | Missing required columns return fatal error | `lib/csv/parsePos.test.ts`, `parseEvents.test.ts` | Returns `rows: []` and `fatal` naming canonical CSV columns (`sku_id`, `units_sold`, `expected_impact_multiplier`, etc.) | PASS |
| `EVAL-P2-03` | Partial row validation & blank-number guard | `lib/csv/parsePos.test.ts` | Valid rows preserved; bad date, negative units, blank stock (`""`), and `lead_time_days <= 0` skipped with row numbers | PASS |
| `EVAL-P2-04` | Events CSV optional `end_date`, reversed range, and invalid multiplier | `lib/csv/parseEvents.test.ts` | Missing `end_date` defaults to `startDate`; `endDate < startDate` and `multiplier <= 0` rejected per row | PASS |
| `EVAL-P2-05` | PO CSV schema, zero-approval omission, blank `line_cost`, sort preservation | `lib/csv/exportPo.test.ts` | Exact 9-column order; explicit `0` omitted; missing `unit_cost` leaves `unit_cost` & `line_cost` blank; matches caller sort order; filename `purchase_order_YYYY-MM-DD.csv` | PASS |

**Phase 2 Exit Gate:** All 7 CSV parser and exporter tests pass alongside Phase 1 (19/19 total).

---

## Phase 3 Eval — State, Persistence & Core Operational Dashboard

**Targets:** `context/ForecastProvider.tsx`, `lib/storage/persist.ts`, `components/dashboard/{Dashboard,IngestPanel,KpiCards,SkuTable,StatusBadge}.tsx`

| Eval ID | Check | Method | Expected Result | Status |
| --- | --- | --- | --- | --- |
| `EVAL-P3-01` | Empty first-visit state | Browser on `/` with cleared `localStorage` | Shows ingest dropzone, "Load Sample Retail Data" CTA, and empty-table explanation | MANUAL PENDING |
| `EVAL-P3-02` | One-click sample data load & KPI accuracy | Browser click **Load Sample Retail Data** | Populates 4 KPI cards (including "at cost" label and omitted-cost count when applicable) and 16 SKUs sorted by risk severity → cover asc | MANUAL PENDING |
| `EVAL-P3-03` | Invalid POS CSV does not replace live dataset | Upload CSV missing required column | Lists missing canonical columns; existing table and KPIs remain unchanged | MANUAL PENDING |
| `EVAL-P3-04` | Approval edit isolation & immediate KPI/PO sync | Code audit + Browser edit approved qty to `0` | `baseForecast` memo does not re-run; `Capital Required` and PO line count update immediately | PASS (Code) / MANUAL PENDING (UI) |
| `EVAL-P3-05` | Versioned `localStorage` persistence & quota fallback | Browser reload + `persist.ts` audit | Reload restores `copilot.{pos,events,settings,approvals}.v1` and recomputes forecasts; quota errors show non-blocking notice | PASS (Code) / MANUAL PENDING (UI) |
| `EVAL-P3-06` | Zero-demand stockout display & PO download | Browser inspection + export click | Zero-demand SKU renders `—` for stockout date; Export downloads `purchase_order_YYYY-MM-DD.csv` matching table sort and non-zero approvals | MANUAL PENDING |

**Phase 3 Exit Gate:** Core dashboard compiles (`tsc`, `eslint`), renders `/`, persists across reload, and exports accurate PO CSVs.

---

## Phase 4 Eval — Local Event Editor & Forecast Settings

**Targets:** `components/dashboard/EventEditor.tsx`, `components/dashboard/SettingsPopover.tsx`

| Eval ID | Check | Method | Expected Result | Status |
| --- | --- | --- | --- | --- |
| `EVAL-P4-01` | Inline add/edit/delete of category & store-wide events | Browser interaction in `EventEditor` | Adding category event shifts only matching category SKUs; store-wide event shifts all SKUs; deleting reverts immediately | MANUAL PENDING |
| `EVAL-P4-02` | Post-event demand drop (`multiplier < 1.0`) | Add event with `multiplier = 0.7` | Lowers projected daily demand and suggested reorder quantities inside the horizon | PASS (Engine) / MANUAL PENDING (UI) |
| `EVAL-P4-03` | Invalid event form preservation | Submit blank name, reversed dates, or `multiplier <= 0` | Inline validation alert renders; form keeps user input; active event list is untouched | PASS (Code) / MANUAL PENDING (UI) |
| `EVAL-P4-04` | Settings persistence & approval preservation | Open `SettingsPopover`, change `targetCoverageDays` (e.g. `14 -> 20`) & `safetyStockDays` (`3 -> 5`), reload | Suggested quantities recompute; previously edited approvals remain intact; settings survive page reload | PASS (Code) / MANUAL PENDING (UI) |

**Phase 4 Exit Gate:** Events and settings dynamically recompute the portfolio via the single engine and persist cleanly.

---

## Phase 5 Eval — SKU Detail Drawer & Deterministic Explanations

**Targets:** `lib/explain/template.ts`, `lib/explain/template.test.ts`, `components/dashboard/SkuDetailDrawer.tsx`

| Eval ID | Check | Method | Expected Result | Status |
| --- | --- | --- | --- | --- |
| `EVAL-P5-01` | Critical Cold Brew template copy | `lib/explain/template.test.ts` | Includes `"Cold Brew Coffee"`, `"SKU-104"`, order quantity, cover vs. `5-day supplier lead time`, `"Local University Exam Cycle"`, and `"+35%"` | PASS |
| `EVAL-P5-02` | Hold copy without fabricated events | `lib/explain/template.test.ts` | Overstocked/healthy SKU without matching event produces hold guidance and does not mention holidays/exams | PASS |
| `EVAL-P5-03` | 7-day vs. 30-day velocity divergence note | `lib/explain/template.test.ts` | Mentions recent 7-day vs. 30-day average when divergence `>= 20%` and `avg30 > 0` | PASS |
| `EVAL-P5-04` | Detail drawer chart & event markers | Browser click Critical SKU row | Drawer opens with Recharts historical + 14-day baseline/adjusted forecast lines, marked event dots, tooltips, reasoning card (`Deterministic engine`), and inline approved qty editor | MANUAL PENDING |

**Phase 5 Exit Gate:** All 3 template tests pass and opening any flagged SKU displays chart + jargon-free explanation with no API key.

---

## Phase 6 Eval — Optional AI Routes & Ask the Copilot Drawer

**Targets:** `lib/ai/{payload,provider}.ts`, `lib/explain/intents.ts`, `app/api/{explain,chat}/route.ts`, `components/dashboard/CopilotDrawer.tsx`

### 6.1 Functional & Contract Checks

| Eval ID | Check | Method | Expected Result | Status |
| --- | --- | --- | --- | --- |
| `EVAL-P6-01` | Lead-time what-if isolation | `lib/explain/intents.test.ts` | Re-runs engine on cloned rows, reports status/qty diffs, provides optional apply action, and leaves live `rows` untouched | PASS |
| `EVAL-P6-02` | Category risk & open-row single-SKU resolution | `lib/explain/intents.test.ts` | `"Which snacks are most at risk next week?"` lists Snacks ordered by cover; `"Why reorder this item?"` resolves `activeSkuId` | PASS |
| `EVAL-P6-03` | Payload privacy & 25-SKU cap | `lib/ai/payload.test.ts` | `summarizeSku` and `portfolioDigest` omit `history` and `dailyForecast` and cap `atRisk` at `<= 25` | PASS |
| `EVAL-P6-04` | Offline route contract (no API key) | Live HTTP against `localhost:3000` | `GET /api/explain -> 200 {"enabled":false}`; `POST /api/explain -> 503 {"fallback":true}`; `POST /api/chat -> 503 {"fallback":true}` | PASS |
| `EVAL-P6-05` | Route security boundaries | `lib/ai/provider.test.ts` + `lib/ai/routes.test.ts` + live HTTP | Non-JSON `Content-Type -> 415`; body `> 100 KB -> 413`; invalid/non-object JSON `-> 400`; unknown/duplicate `skuId` ignored; raw `history` stripped | PASS |
| `EVAL-P6-06` | Independent Copilot drawer & session-only transcript | Browser walkthrough | Opens alongside table; runs both example prompts offline; chat transcript resets on reload; failed `/api/chat` shows one-line Retry | MANUAL PENDING |

### 6.2 AI Narrative Faithfulness Rubric (When `OPENAI_API_KEY` or `ANTHROPIC_API_KEY` Is Configured)

Score a sample of 5 Critical/Warning SKU explanations from `POST /api/explain` and 3 free-form queries from `POST /api/chat`:

| Metric | Criterion | Target |
| --- | --- | --- |
| **Numerical fidelity** | Every quantity, stock count, days of cover, lead time, and event percentage matches the input JSON exactly (0 invented values) | **100%** |
| **Event grounding** | Never mentions an event when `nextEvent === null` | **100%** |
| **Conciseness** | `/api/explain` text `< 80` words per SKU; `/api/chat` `< 160` words | **100%** |
| **Unknown SKU resilience** | Injecting an unknown `skuId` in mocked response is silently dropped without breaking valid SKUs | **Pass** |
| **Failure resilience** | Simulated `503` or network drop leaves template explanations visible with zero user-facing error banner | **Pass** |

**Phase 6 Exit Gate:** All 6 intent/payload tests pass, offline `503` contracts verified live, and AI rubric passes when tested with a live provider key.

---

## Phase 7 Eval — Full Build, Lint & End-to-End Acceptance Pass

**Targets:** Entire repository & production build

| Eval ID | Check | Method | Expected Result | Status |
| --- | --- | --- | --- | --- |
| `EVAL-P7-01` | Full Vitest domain & acceptance suite | `node ./node_modules/vitest/vitest.mjs run` | 16 test files, 62/62 tests pass (including `lib/acceptance.test.ts`, `lib/ai/provider.test.ts`, `lib/ai/routes.test.ts`) | PASS |
| `EVAL-P7-02` | Zero TypeScript errors | `node ./node_modules/typescript/bin/tsc --noEmit` | Exit `0` | PASS |
| `EVAL-P7-03` | Zero ESLint errors/warnings | `node ./node_modules/eslint/bin/eslint.js .` | Exit `0`, 0 problems | PASS |
| `EVAL-P7-04` | Production build & Next.js 16 `cacheComponents` prerender | `node ./node_modules/next/dist/bin/next build` | Exit `0`; `/` prerendered cleanly without `new Date()` prerender errors | PASS |
| `EVAL-P7-05` | Live SSR & API smoke test | HTTP checks on `http://localhost:3000` | `GET / -> 200`, `/api/explain` & `/api/chat` return expected status codes | PASS |
| `EVAL-P7-06` | Full 8-step interactive browser walkthrough (V1 acceptance criteria 1–5) | Manual browser session on `http://localhost:3000` | Empty → Demo → Alias CSV → Missing-column CSV → Partial bad-row CSV → Event/Settings edit → Zero-approval PO export → Offline Copilot → Reload persistence | MANUAL PENDING (Chrome DevTools port unavailable during automated run) |

---

## Master Phase Scorecard

| Phase | Automated Tests | Static / Build Gate | Live / Browser Gate | Overall Status |
| --- | --- | --- | --- | --- |
| Phase 0 — Tooling & Shell | Vitest runner configured | `tsc` + `next build` PASS | `GET / -> 200` PASS | **PASS** |
| Phase 1 — Engine & Demo | 12/12 PASS (4 suites) | `tsc` + `eslint` PASS | N/A (domain-only) | **PASS** |
| Phase 2 — CSV & PO Export | 7/7 PASS (3 suites) | `tsc` + `eslint` PASS | N/A (domain-only) | **PASS** |
| Phase 3 — State & Dashboard | Covered via engine/CSV | `tsc` + `eslint` + `next build` PASS | Interactive UI walkthrough pending | **PASS (Automated) / Pending Manual UI** |
| Phase 4 — Events & Settings | Covered via `events.test.ts` | `tsc` + `eslint` + `next build` PASS | Interactive UI walkthrough pending | **PASS (Automated) / Pending Manual UI** |
| Phase 5 — Detail Drawer & Templates | 3/3 PASS (`template.test.ts`) | `tsc` + `eslint` + `next build` PASS | Chart visual check pending | **PASS (Automated) / Pending Manual UI** |
| Phase 6 — AI Routes & Copilot | 22/22 PASS (4 suites: `payload`, `provider`, `routes`, `intents`) | `tsc` + `eslint` + `next build` PASS | Offline HTTP `200`/`503`/`415`/`413` PASS; live LLM key eval optional | **PASS (Offline) / Optional Key Eval** |
| Phase 7 — Acceptance Pass | 62/62 PASS (16 suites incl. `acceptance.test.ts`) | `tsc` + `eslint` + `next build` PASS | Run `EVAL-P7-06` in browser (Chrome DevTools remote debugging unavailable) | **PASS (Automated) / Ready for Browser Sign-Off** |
