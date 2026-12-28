import { useEffect } from "react";
import { useQuery } from "@tanstack/react-query";
import type { AgentActivityData } from "../components/agents";
import { get, post } from "./api";
import { SITE_ANALYTICS } from "./base";

/**
 * The website's visitor analytics. The website around the console answers /api/site/* itself (the console's own
 * server never sees these requests), so the shapes below mirror its functions/api/analytics/_shared.ts.
 */
export type SiteRange = "24h" | "7d" | "30d";

export interface SiteTrendPoint {
  label: string;
  timestamp: string;
  visitors: number;
  pageviews: number;
}

export interface SiteLocation {
  country: string;
  region: string;
  city: string;
  latitude: number;
  longitude: number;
  visits: number;
  uniqueVisitors: number;
  recentVisits: number;
  lastSeenAt: string;
}

/** Where the site's owner is, for the lines on the map. */
export interface SiteHome {
  name: string;
  latitude: number;
  longitude: number;
}

export interface SiteAnalytics {
  range: SiteRange;
  collectedAt: string;
  refreshIntervalMs: number;
  summary: {
    uniqueVisitors: number;
    pageviews: number;
    liveVisitors: number;
    avgVisitDurationSeconds: number;
    returningVisitors: number;
    engagedSessions: number;
    /** 0–100. */
    bounceRate: number;
    topRegion: string;
  };
  trends: SiteTrendPoint[];
  locations: SiteLocation[];
  home?: SiteHome | null;
  pages: { path: string; title: string; views: number; uniqueVisitors: number }[];
  referrers: { source: string; visits: number }[];
  /** `share` is 0–1. */
  devices: { label: string; visits: number; share: number }[];
  /** `dropOffRate` is 0–1. */
  sections: { sectionId: string; label: string; order: number; avgEngagedSeconds: number; dropOffRate: number }[];
  pulse: { label: string; detail: string; timestamp: string; emphasis: "warm" | "cool" | "neutral" }[];
}

export const useSiteAnalytics = (range: SiteRange) =>
  useQuery({
    queryKey: ["site", "analytics", range],
    queryFn: () => get<SiteAnalytics>(`/site/analytics?range=${range}`),
    placeholderData: (prev) => prev,
    refetchInterval: (query) => Math.max(15_000, query.state.data?.refreshIntervalMs ?? 60_000),
  });

export const useSiteAgents = () => useQuery({ queryKey: ["site", "agents"], queryFn: () => get<AgentActivityData>("/site/agents") });

/** The website's own storage key for its visitor id. The console shares its origin, so it can read it. */
const VISITOR_KEY = "akhielesh-analytics-visitor-id";
const EXCLUDED_KEY = "adminak-excluded-visitor";

/** Signed in here means this browser is the owner's: tell the website to leave its visits out of the numbers. */
export function useExcludeOwnVisits() {
  useEffect(() => {
    if (!SITE_ANALYTICS) return;
    void (async () => {
      try {
        let id = localStorage.getItem(VISITOR_KEY);
        // Never been to the website in this browser: claim the id now, so the first visit is already excluded.
        if (!id) localStorage.setItem(VISITOR_KEY, (id = crypto.randomUUID()));
        if (localStorage.getItem(EXCLUDED_KEY) === id) return;
        await post("/site/exclude-self", { visitorId: id });
        localStorage.setItem(EXCLUDED_KEY, id);
      } catch {
        // Storage off or the website unreachable: try again on the next load.
      }
    })();
  }, []);
}
