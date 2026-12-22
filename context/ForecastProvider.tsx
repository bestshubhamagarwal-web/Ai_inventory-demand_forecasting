"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { downloadPurchaseOrderCsv } from "@/lib/csv/exportPo";
import { parseEventsCsv } from "@/lib/csv/parseEvents";
import { parsePosCsv } from "@/lib/csv/parsePos";
import { generateDemo } from "@/lib/demo/sampleData";
import { todayIso } from "@/lib/forecast/dates";
import { DEFAULT_SETTINGS, sanitizeSettings } from "@/lib/forecast/defaults";
import { forecastPortfolio } from "@/lib/forecast/engine";
import { loadSession, saveSession } from "@/lib/storage/persist";
import { summarizeSku } from "@/lib/ai/payload";
import type {
  CsvParseResult,
  DemandEvent,
  ForecastSettings,
  PortfolioForecast,
  RiskStatus,
  SalesRow,
  SkuForecast,
} from "@/lib/types";

export type SortField =
  | "risk"
  | "productName"
  | "category"
  | "currentStock"
  | "daysOfCover"
  | "stockoutDate"
  | "suggestedReorderQty"
  | "approvedReorderQty";

export type SortDirection = "asc" | "desc";

const RISK_ORDER: Record<RiskStatus, number> = {
  critical: 0,
  warning: 1,
  healthy: 2,
  overstock: 3,
};

type ForecastContextValue = {
  hydrated: boolean;
  asOf: string;
  rows: SalesRow[];
  events: DemandEvent[];
  settings: ForecastSettings;
  approvals: Record<string, number>;
  portfolio: PortfolioForecast | null;
  sortedSkus: SkuForecast[];
  sortField: SortField;
  sortDirection: SortDirection;
  setSort: (field: SortField) => void;
  storageWarning: string | null;
  dismissStorageWarning: () => void;
  selectedSkuId: string | null;
  setSelectedSkuId: (skuId: string | null) => void;
  selectedSku: SkuForecast | null;
  copilotOpen: boolean;
  setCopilotOpen: (open: boolean) => void;
  aiEnabled: boolean | null;
  aiExplaining: boolean;
  loadDemo: () => void;
  ingestPosCsv: (content: string) => CsvParseResult<SalesRow>;
  ingestEventsCsv: (content: string) => CsvParseResult<DemandEvent>;
  addEvent: (event: Omit<DemandEvent, "id">) => void;
  updateEvent: (event: DemandEvent) => void;
  removeEvent: (id: string) => void;
  updateSettings: (partial: Partial<ForecastSettings>) => void;
  setApproval: (skuId: string, qty: number) => void;
  resetApproval: (skuId: string) => void;
  applyLeadTimeDelta: (extraDays: number, skuId?: string) => void;
  exportPurchaseOrder: () => number;
};

const ForecastContext = createContext<ForecastContextValue | null>(null);

export function ForecastProvider({ children }: { children: React.ReactNode }) {
  const [hydrated, setHydrated] = useState(false);
  const [asOf, setAsOf] = useState<string>("");
  const [rows, setRows] = useState<SalesRow[]>([]);
  const [events, setEvents] = useState<DemandEvent[]>([]);
  const [settings, setSettings] = useState<ForecastSettings>(DEFAULT_SETTINGS);
  const [approvals, setApprovals] = useState<Record<string, number>>({});
  const [storageWarning, setStorageWarning] = useState<string | null>(null);
  const [selectedSkuId, setSelectedSkuId] = useState<string | null>(null);
  const [copilotOpen, setCopilotOpen] = useState(false);
  const [sortField, setSortField] = useState<SortField>("risk");
  const [sortDirection, setSortDirection] = useState<SortDirection>("asc");
  const [modelNarratives, setModelNarratives] = useState<{
    key: string;
    map: Record<string, string>;
  }>({ key: "", map: {} });
  const [aiEnabled, setAiEnabled] = useState<boolean | null>(null);

  const persistTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Hydrate persisted browser session on mount without SSR mismatch
  useEffect(() => {
    let active = true;
    const timer = setTimeout(() => {
      if (!active) return;
      const saved = loadSession(DEFAULT_SETTINGS);
      if (saved) {
        setRows(saved.rows);
        setEvents(saved.events);
        setSettings(saved.settings);
        setApprovals(saved.approvals);
      }
      setAsOf(todayIso());
      setHydrated(true);
    }, 0);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, []);

  // Probe optional AI availability without leaking secrets
  useEffect(() => {
    let active = true;
    fetch("/api/explain", { method: "GET" })
      .then((res) => (res.ok ? res.json() : { enabled: false }))
      .then((data: { enabled?: boolean }) => {
        if (active) setAiEnabled(Boolean(data?.enabled));
      })
      .catch(() => {
        if (active) setAiEnabled(false);
      });
    return () => {
      active = false;
    };
  }, []);

  // Debounced persistence to localStorage (never persists derived forecasts or model prose)
  useEffect(() => {
    if (!hydrated || rows.length === 0) return;
    if (persistTimerRef.current) clearTimeout(persistTimerRef.current);
    persistTimerRef.current = setTimeout(() => {
      const warning = saveSession({ rows, events, settings, approvals });
      if (warning) setStorageWarning(warning);
    }, 300);
    return () => {
      if (persistTimerRef.current) clearTimeout(persistTimerRef.current);
    };
  }, [hydrated, rows, events, settings, approvals]);

  // Base deterministic forecast: NEVER depends on approvals so approval edits do not recompute forecasts
  const baseForecast = useMemo<PortfolioForecast | null>(() => {
    if (rows.length === 0 || !asOf) return null;
    return forecastPortfolio(rows, events, settings, {}, asOf);
  }, [rows, events, settings, asOf]);

  const explainTargets = useMemo(() => {
    if (!baseForecast) return [];
    return baseForecast.skus
      .filter((sku) => sku.risk === "critical" || sku.risk === "warning")
      .slice(0, 25);
  }, [baseForecast]);

  const explainSummaries = useMemo(
    () => explainTargets.map(summarizeSku),
    [explainTargets],
  );

  const forecastKey = useMemo(() => {
    if (explainSummaries.length === 0) return "";
    return JSON.stringify(explainSummaries);
  }, [explainSummaries]);

  const aiExplaining = Boolean(
    aiEnabled === true && forecastKey !== "" && modelNarratives.key !== forecastKey,
  );

  // Progressive AI narrative hydration for Critical & Warning SKUs when enabled
  useEffect(() => {
    if (aiEnabled !== true || !forecastKey || explainSummaries.length === 0) return;

    const controller = new AbortController();
    const validIds = new Set(explainSummaries.map((sku) => sku.skuId));

    fetch("/api/explain", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ skus: explainSummaries }),
      signal: controller.signal,
    })
      .then(async (res) => {
        if (!res.ok) return null;
        return (await res.json()) as {
          explanations?: Array<{ skuId: string; text: string }>;
        };
      })
      .then((data) => {
        if (controller.signal.aborted) return;
        const map: Record<string, string> = {};
        if (data?.explanations) {
          for (const item of data.explanations) {
            if (
              item &&
              validIds.has(item.skuId) &&
              typeof item.text === "string" &&
              item.text.trim()
            ) {
              map[item.skuId] = item.text.trim();
            }
          }
        }
        setModelNarratives({ key: forecastKey, map });
      })
      .catch(() => {
        if (!controller.signal.aborted) {
          setModelNarratives({ key: forecastKey, map: {} });
        }
      });

    return () => {
      controller.abort();
    };
  }, [aiEnabled, forecastKey, explainSummaries]);

  // Lightweight overlay of approved quantities & optional model explanations
  const portfolio = useMemo<PortfolioForecast | null>(() => {
    if (!baseForecast) return null;

    const activeNarratives = modelNarratives.key === forecastKey ? modelNarratives.map : {};
    let capitalRequired = 0;
    let capitalMissingCost = 0;

    const skus = baseForecast.skus.map((sku) => {
      const override = approvals[sku.skuId];
      const approvedReorderQty =
        typeof override === "number" && Number.isFinite(override)
          ? Math.max(0, Math.round(override))
          : sku.suggestedReorderQty;

      if (sku.unitCost == null) {
        if (approvedReorderQty > 0) capitalMissingCost += 1;
      } else {
        capitalRequired += approvedReorderQty * sku.unitCost;
      }

      const modelText = activeNarratives[sku.skuId];
      const explanation = modelText
        ? { text: modelText, source: "model" as const }
        : sku.explanation;

      if (approvedReorderQty === sku.approvedReorderQty && explanation === sku.explanation) {
        return sku;
      }
      return {
        ...sku,
        approvedReorderQty,
        explanation,
      };
    });

    return {
      asOf: baseForecast.asOf,
      skus,
      kpis: {
        ...baseForecast.kpis,
        capitalRequired,
        capitalMissingCost,
      },
    };
  }, [baseForecast, approvals, modelNarratives, forecastKey]);

  const sortedSkus = useMemo<SkuForecast[]>(() => {
    if (!portfolio) return [];
    const copy = [...portfolio.skus];
    const factor = sortDirection === "asc" ? 1 : -1;

    copy.sort((a, b) => {
      if (sortField === "risk") {
        const diff = RISK_ORDER[a.risk] - RISK_ORDER[b.risk];
        if (diff !== 0) return diff * factor;
        const aCover = Number.isFinite(a.daysOfCover) ? a.daysOfCover : Number.POSITIVE_INFINITY;
        const bCover = Number.isFinite(b.daysOfCover) ? b.daysOfCover : Number.POSITIVE_INFINITY;
        return (aCover - bCover) * factor;
      }
      if (sortField === "productName") {
        return a.productName.localeCompare(b.productName) * factor;
      }
      if (sortField === "category") {
        return (
          (a.category.localeCompare(b.category) || a.productName.localeCompare(b.productName)) *
          factor
        );
      }
      if (sortField === "currentStock") {
        return (a.currentStock - b.currentStock) * factor;
      }
      if (sortField === "daysOfCover") {
        const aCover = Number.isFinite(a.daysOfCover) ? a.daysOfCover : Number.POSITIVE_INFINITY;
        const bCover = Number.isFinite(b.daysOfCover) ? b.daysOfCover : Number.POSITIVE_INFINITY;
        return (aCover - bCover) * factor;
      }
      if (sortField === "stockoutDate") {
        const aVal = a.stockoutDate ?? "9999-12-31";
        const bVal = b.stockoutDate ?? "9999-12-31";
        return aVal.localeCompare(bVal) * factor;
      }
      if (sortField === "suggestedReorderQty") {
        return (a.suggestedReorderQty - b.suggestedReorderQty) * factor;
      }
      return (a.approvedReorderQty - b.approvedReorderQty) * factor;
    });

    return copy;
  }, [portfolio, sortField, sortDirection]);

  const setSort = useCallback((field: SortField) => {
    setSortField((prevField) => {
      if (prevField === field) {
        setSortDirection((prevDir) => (prevDir === "asc" ? "desc" : "asc"));
        return prevField;
      }
      setSortDirection("asc");
      return field;
    });
  }, []);

  const loadDemo = useCallback(() => {
    const today = todayIso();
    const demo = generateDemo(today);
    setAsOf(today);
    setRows(demo.rows);
    setEvents(demo.events);
    setApprovals({});
    setSelectedSkuId(null);
  }, []);

  const ingestPosCsv = useCallback((content: string): CsvParseResult<SalesRow> => {
    const result = parsePosCsv(content);
    if (result.fatal || result.rows.length === 0) {
      return result.fatal
        ? result
        : { ...result, fatal: "No valid sales rows were found in the uploaded CSV." };
    }
    const nextSkuIds = new Set(result.rows.map((r) => r.skuId));
    setRows(result.rows);
    setApprovals((prev) => {
      const pruned: Record<string, number> = {};
      for (const [id, qty] of Object.entries(prev)) {
        if (nextSkuIds.has(id)) pruned[id] = qty;
      }
      return pruned;
    });
    setSelectedSkuId((prev) => (prev && nextSkuIds.has(prev) ? prev : null));
    return result;
  }, []);

  const ingestEventsCsv = useCallback((content: string): CsvParseResult<DemandEvent> => {
    const result = parseEventsCsv(content);
    if (result.fatal || result.rows.length === 0) {
      return result.fatal
        ? result
        : { ...result, fatal: "No valid event rows were found in the uploaded CSV." };
    }
    const stamp = Date.now();
    const withUniqueIds = result.rows.map((evt, idx) => ({
      ...evt,
      id: `csv-${stamp}-${idx}-${evt.id}`,
    }));
    setEvents((prev) => [...prev, ...withUniqueIds]);
    return result;
  }, []);

  const addEvent = useCallback((event: Omit<DemandEvent, "id">) => {
    const id = `evt-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    setEvents((prev) => [...prev, { ...event, id }]);
  }, []);

  const updateEvent = useCallback((updated: DemandEvent) => {
    setEvents((prev) => prev.map((evt) => (evt.id === updated.id ? updated : evt)));
  }, []);

  const removeEvent = useCallback((id: string) => {
    setEvents((prev) => prev.filter((evt) => evt.id !== id));
  }, []);

  const updateSettings = useCallback((partial: Partial<ForecastSettings>) => {
    setSettings((prev) => sanitizeSettings({ ...prev, ...partial }));
  }, []);

  const setApproval = useCallback((skuId: string, qty: number) => {
    if (!Number.isFinite(qty) || qty < 0) return;
    setApprovals((prev) => ({ ...prev, [skuId]: Math.round(qty) }));
  }, []);

  const resetApproval = useCallback((skuId: string) => {
    setApprovals((prev) => {
      if (!(skuId in prev)) return prev;
      const next = { ...prev };
      delete next[skuId];
      return next;
    });
  }, []);

  const applyLeadTimeDelta = useCallback((extraDays: number, skuId?: string) => {
    if (!Number.isFinite(extraDays) || extraDays === 0) return;
    setRows((prev) =>
      prev.map((row) =>
        !skuId || row.skuId === skuId
          ? {
              ...row,
              leadTimeDays: Math.max(1, Math.round(row.leadTimeDays + extraDays)),
            }
          : row,
      ),
    );
  }, []);

  const exportPurchaseOrder = useCallback(() => {
    const exportedCount = sortedSkus.filter((sku) => sku.approvedReorderQty > 0).length;
    if (exportedCount === 0) return 0;
    downloadPurchaseOrderCsv(sortedSkus, todayIso());
    return exportedCount;
  }, [sortedSkus]);

  const dismissStorageWarning = useCallback(() => setStorageWarning(null), []);

  const selectedSku = useMemo(
    () => portfolio?.skus.find((sku) => sku.skuId === selectedSkuId) ?? null,
    [portfolio, selectedSkuId],
  );

  const value = useMemo<ForecastContextValue>(
    () => ({
      hydrated,
      asOf,
      rows,
      events,
      settings,
      approvals,
      portfolio,
      sortedSkus,
      sortField,
      sortDirection,
      setSort,
      storageWarning,
      dismissStorageWarning,
      selectedSkuId,
      setSelectedSkuId,
      selectedSku,
      copilotOpen,
      setCopilotOpen,
      aiEnabled,
      aiExplaining,
      loadDemo,
      ingestPosCsv,
      ingestEventsCsv,
      addEvent,
      updateEvent,
      removeEvent,
      updateSettings,
      setApproval,
      resetApproval,
      applyLeadTimeDelta,
      exportPurchaseOrder,
    }),
    [
      hydrated,
      asOf,
      rows,
      events,
      settings,
      approvals,
      portfolio,
      sortedSkus,
      sortField,
      sortDirection,
      setSort,
      storageWarning,
      dismissStorageWarning,
      selectedSkuId,
      selectedSku,
      copilotOpen,
      aiEnabled,
      aiExplaining,
      loadDemo,
      ingestPosCsv,
      ingestEventsCsv,
      addEvent,
      updateEvent,
      removeEvent,
      updateSettings,
      setApproval,
      resetApproval,
      applyLeadTimeDelta,
      exportPurchaseOrder,
    ],
  );

  return <ForecastContext.Provider value={value}>{children}</ForecastContext.Provider>;
}

export function useForecast(): ForecastContextValue {
  const ctx = useContext(ForecastContext);
  if (!ctx) {
    throw new Error("useForecast must be used within a ForecastProvider.");
  }
  return ctx;
}
