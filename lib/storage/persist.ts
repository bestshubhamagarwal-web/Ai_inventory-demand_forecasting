import { sanitizeSettings } from "@/lib/forecast/defaults";
import type { DemandEvent, ForecastSettings, SalesRow } from "@/lib/types";

const POS_KEY = "copilot.pos.v1";
const EVENTS_KEY = "copilot.events.v1";
const SETTINGS_KEY = "copilot.settings.v1";
const APPROVALS_KEY = "copilot.approvals.v1";

export type PersistedSession = {
  rows: SalesRow[];
  events: DemandEvent[];
  settings: ForecastSettings;
  approvals: Record<string, number>;
};

export function loadSession(defaults: ForecastSettings): PersistedSession | null {
  if (typeof window === "undefined") return null;
  try {
    const rows = read<SalesRow[]>(POS_KEY);
    if (!rows || rows.length === 0) return null;
    return {
      rows,
      events: read<DemandEvent[]>(EVENTS_KEY) ?? [],
      settings: sanitizeSettings(read<Partial<ForecastSettings>>(SETTINGS_KEY) ?? defaults),
      approvals: read<Record<string, number>>(APPROVALS_KEY) ?? {},
    };
  } catch {
    return null;
  }
}

export function saveSession(session: PersistedSession): string | null {
  if (typeof window === "undefined") return null;
  try {
    window.localStorage.setItem(POS_KEY, JSON.stringify(session.rows));
    window.localStorage.setItem(EVENTS_KEY, JSON.stringify(session.events));
    window.localStorage.setItem(SETTINGS_KEY, JSON.stringify(session.settings));
    window.localStorage.setItem(APPROVALS_KEY, JSON.stringify(session.approvals));
    return null;
  } catch {
    return "This browser could not save the dataset. The current session still works.";
  }
}

function read<T>(key: string): T | null {
  const raw = window.localStorage.getItem(key);
  if (!raw) return null;
  return JSON.parse(raw) as T;
}
