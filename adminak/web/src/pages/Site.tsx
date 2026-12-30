import { useState, type ReactNode } from "react";
import { Bot, ChartNoAxesColumn, ExternalLink, FileText, Highlighter, Link2, MonitorSmartphone, RefreshCw, TextSelect, TriangleAlert } from "lucide-react";
import { titleCase } from "@shared/format";
import { errorMessage } from "../lib/api";
import { SITE_ANALYTICS } from "../lib/base";
import { useFmt } from "../lib/prefs";
import { useOwnVisitsExcluded, useSiteAgents, useSiteAnalytics, type SiteAnalytics, type SiteRange } from "../lib/site";
import { cn } from "../lib/utils";
import { AgentActivityList } from "../components/agents";
import { TwoLineChart } from "../components/charts";
import { VisitorGlobe } from "../components/globe";
import { Button, Card, CardHeader, EmptyState, ExternalA, Segmented, Skeleton, Stat } from "../components/ui";

const RANGES: { value: SiteRange; label: string }[] = [
  { value: "24h", label: "24 hours" },
  { value: "7d", label: "7 days" },
  { value: "30d", label: "30 days" },
];

const count = (value: number) => new Intl.NumberFormat("en-US", { notation: value >= 10_000 ? "compact" : "standard" }).format(value);
const percent = (value: number) => `${Math.round(value * 10) / 10}%`;

function duration(seconds: number) {
  const total = Math.max(0, Math.round(seconds));
  return total < 60 ? `${total}s` : `${Math.floor(total / 60)}m ${String(total % 60).padStart(2, "0")}s`;
}

function Kpis({ data }: { data: SiteAnalytics }) {
  const s = data.summary;
  return (
    <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
      <Stat label="Visitors" value={count(s.uniqueVisitors)} hint={`${count(s.returningVisitors)} returning`} />
      <Stat label="Pageviews" value={count(s.pageviews)} hint={s.uniqueVisitors ? `${(s.pageviews / s.uniqueVisitors).toFixed(1)} per visitor` : "None yet"} />
      <Stat label="On the site now" value={count(s.liveVisitors)} hint="Last few minutes" tone={s.liveVisitors ? "good" : "neutral"} />
      <Stat label="Average visit" value={duration(s.avgVisitDurationSeconds)} hint="First to last activity" />
      <Stat label="Engaged sessions" value={count(s.engagedSessions)} hint="10s+, 2nd section or click" />
      <Stat label="Bounce rate" value={percent(s.bounceRate)} hint="Left without engaging" />
      <Stat label="Top region" value={s.topRegion || "—"} hint="By pageviews" className="col-span-2" />
    </div>
  );
}

/** A small table: the first column names the row, the rest are numbers. */
function Ranked({ title, icon, columns, rows, empty }: { title: string; icon: typeof FileText; columns: string[]; rows: { key: string; cells: ReactNode[] }[]; empty: string }) {
  return (
    <Card>
      <CardHeader title={title} icon={icon} />
      {rows.length ? (
        <div className="px-4 pt-2 pb-3 sm:px-5">
          <table className="tabular w-full table-fixed text-[13.5px]">
            <thead>
              <tr className="text-[12px] text-muted">
                {columns.map((c, i) => (
                  <th key={c} className={cn("py-1.5 font-medium", i ? "w-[84px] text-right" : "text-left")}>{c}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.key} className="border-t border-line">
                  {r.cells.map((cell, i) => (
                    <td key={i} className={cn("py-2", i ? "text-right text-ink" : "truncate pr-3 text-ink-2")} title={i === 0 && typeof cell === "string" ? cell : undefined}>{cell}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <p className="px-4 pt-2 pb-5 text-[13px] text-muted sm:px-5">{empty}</p>
      )}
    </Card>
  );
}

/** What led the selected range. These are totals, not events, so they carry no time. */
function Highlights({ data }: { data: SiteAnalytics }) {
  return (
    <Card>
      <CardHeader title="Highlights" icon={Highlighter} />
      <ul className="mt-2 divide-y divide-line pb-1">
        {data.pulse.map((p) => (
          <li key={p.label} className="px-4 py-2 text-[13px] break-words sm:px-5">
            <span className="font-medium text-ink">{p.label}</span> <span className="text-muted">· {p.detail}</span>
          </li>
        ))}
      </ul>
    </Card>
  );
}

function AiVisitors() {
  const agents = useSiteAgents();
  return (
    <Card>
      <CardHeader title="AI visitors" icon={Bot} eyebrow="Sent to the check-in page · last 30 days" />
      <div className="px-4 pb-4 sm:px-5">{agents.isError && !agents.data ? <p className="mt-3 text-[13px] text-muted">{errorMessage(agents.error)}</p> : <AgentActivityList data={agents.data} />}</div>
    </Card>
  );
}

function Loading() {
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {[0, 1, 2, 3].map((i) => (
          <Skeleton key={i} className="h-28" />
        ))}
      </div>
      <Skeleton className="h-[560px]" />
    </div>
  );
}

function Report({ data, stale }: { data: SiteAnalytics; stale: boolean }) {
  const { tz } = useFmt();
  // The website labels its hourly points in UTC; show the owner's hours. Days stay as the website counted them.
  const hour = new Intl.DateTimeFormat("en-US", { hour: "numeric", timeZone: tz });
  const points = data.trends.map((t) => ({ label: data.range === "24h" ? hour.format(new Date(t.timestamp)) : t.label, a: t.visitors, b: t.pageviews }));
  // "internal" is a click from one page of the website to another, not somewhere a visitor came from.
  const sources = data.referrers.filter((r) => r.source !== "internal").slice(0, 8);
  return (
    <div className={cn("space-y-4 transition-opacity lg:space-y-5", stale && "opacity-60")} aria-busy={stale}>
      <Kpis data={data} />
      <Card className="overflow-clip">
        <VisitorGlobe locations={data.locations} home={data.home ?? null} />
      </Card>
      <Card>
        <CardHeader title="Visitors and pageviews" icon={ChartNoAxesColumn} />
        <div className="px-4 pt-2 pb-4 sm:px-5">
          <TwoLineChart points={points} names={["Visitors", "Pageviews"]} />
        </div>
      </Card>
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2 lg:gap-5">
        <Ranked
          title="Top pages"
          icon={FileText}
          columns={["Page", "Views", "Visitors"]}
          rows={data.pages.slice(0, 8).map((p) => ({ key: p.path, cells: [p.path, count(p.views), count(p.uniqueVisitors)] }))}
          empty="No pageviews in this range."
        />
        <Ranked title="Where they came from" icon={Link2} columns={["Source", "Views"]} rows={sources.map((r) => ({ key: r.source, cells: [r.source === "direct" ? "Direct" : r.source, count(r.visits)] }))} empty="No referrers in this range." />
        <Ranked
          title="Section attention"
          icon={TextSelect}
          columns={["Section", "Avg time", "Drop-off"]}
          rows={[...data.sections].sort((a, b) => a.order - b.order).map((s) => ({ key: s.sectionId, cells: [s.label, duration(s.avgEngagedSeconds), percent(s.dropOffRate * 100)] }))}
          empty="No section data in this range."
        />
        <Ranked title="Devices" icon={MonitorSmartphone} columns={["Device", "Views", "Share"]} rows={data.devices.map((d) => ({ key: d.label, cells: [titleCase(d.label), count(d.visits), percent(d.share * 100)] }))} empty="No device data in this range." />
        <AiVisitors />
        <Highlights data={data} />
      </div>
    </div>
  );
}

export function SitePage() {
  const [range, setRange] = useState<SiteRange>("7d");
  const analytics = useSiteAnalytics(range);
  const ownExcluded = useOwnVisitsExcluded();
  const fmt = useFmt();
  const data = analytics.data;
  const state = data ? `Updated ${fmt.date(data.collectedAt, "time")}` : analytics.isError ? "Not available right now" : "Loading…";
  return (
    <div className="space-y-4 lg:space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <ExternalA href={`https://${SITE_ANALYTICS}/`} className="eyebrow inline-flex items-center gap-1.5 hover:text-ink">
            {SITE_ANALYTICS} <ExternalLink className="size-3" aria-hidden />
          </ExternalA>
          <h1 className="display mt-1 text-[40px] leading-[1.02] text-ink sm:text-[52px]">Who&apos;s visiting</h1>
          <p className="mt-1 text-[13.5px] text-muted">{ownExcluded ? `${state} · visits from this browser aren't counted` : state}</p>
        </div>
        <div className="flex items-center gap-2">
          <Segmented value={range} onChange={setRange} options={RANGES} className="flex-1 sm:flex-none" />
          <Button size="icon" variant="ghost" aria-label="Refresh" loading={analytics.isFetching} icon={RefreshCw} onClick={() => void analytics.refetch()} />
        </div>
      </div>
      {analytics.isError && data ? <p className="rounded-xl bg-crit-soft px-3 py-2 text-sm text-crit">Couldn&apos;t refresh: {errorMessage(analytics.error)}</p> : null}
      {data ? (
        <Report data={data} stale={analytics.isPlaceholderData} />
      ) : analytics.isError ? (
        <Card>
          <EmptyState icon={TriangleAlert} title="Analytics didn't load" action={<Button onClick={() => void analytics.refetch()}>Try again</Button>}>
            {errorMessage(analytics.error)}
          </EmptyState>
        </Card>
      ) : (
        <Loading />
      )}
    </div>
  );
}
