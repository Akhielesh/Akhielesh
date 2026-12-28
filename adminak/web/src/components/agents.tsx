import { useState } from "react";
import { useFmt } from "../lib/prefs";
import { Skeleton } from "./ui";

export interface AgentActivityData {
  byAgent: { agentName: string; agentKind: string; visits: number; lastSeen: string; sites?: string | null }[];
  checkins: { id: string; createdAt: string; agentName: string; answered: number; answers: Record<string, string>; site?: string | null }[];
}

/** AI crawlers and agents that hit a check-in gate, and what they answered. */
export function AgentActivityList({ data }: { data: AgentActivityData | undefined }) {
  const fmt = useFmt();
  const [open, setOpen] = useState<string | null>(null);
  if (!data) return <Skeleton className="mt-3 h-16" />;
  if (data.byAgent.length === 0 && data.checkins.length === 0) return <p className="mt-3 rounded-xl bg-surface-2 px-3 py-2 text-[13px] text-muted">No agents have visited yet.</p>;
  return (
    <>
      {data.byAgent.length ? (
        <ul className="mt-3 divide-y divide-line overflow-hidden rounded-2xl border border-line">
          {data.byAgent.map((a) => (
            <li key={`${a.agentName}-${a.agentKind}`} className="flex items-center justify-between gap-3 px-3 py-2 text-[13px]">
              <span className="min-w-0 truncate font-medium text-ink">
                {a.agentName}{" "}
                <span className="font-normal text-muted">
                  · {a.agentKind}
                  {a.sites ? ` · ${a.sites.replace(/,/g, ", ")}` : ""}
                </span>
              </span>
              <span className="tabular shrink-0 text-muted">
                {a.visits} visit{a.visits === 1 ? "" : "s"} · {fmt.ago(a.lastSeen)}
              </span>
            </li>
          ))}
        </ul>
      ) : null}
      {data.checkins.length ? (
        <div className="mt-3 space-y-2">
          <div className="eyebrow">Check-ins</div>
          {data.checkins.map((c) => (
            <div key={c.id} className="rounded-2xl border border-line">
              <button type="button" className="flex w-full items-center justify-between gap-3 px-3 py-2.5 text-left text-[13px]" onClick={() => setOpen(open === c.id ? null : c.id)} aria-expanded={open === c.id}>
                <span className="min-w-0 truncate font-medium text-ink">
                  {c.agentName}
                  {c.site ? <span className="font-normal text-muted"> · {c.site}</span> : null}
                </span>
                <span className="shrink-0 text-muted">
                  {c.answered}/50 answered · {fmt.ago(c.createdAt)}
                </span>
              </button>
              {open === c.id ? (
                <dl className="space-y-2 border-t border-line px-3 py-3 text-[13px]">
                  {Object.entries(c.answers).map(([q, a]) => (
                    <div key={q}>
                      <dt className="font-mono text-[11.5px] text-muted">{q}</dt>
                      <dd className="break-words whitespace-pre-wrap text-ink-2">{a}</dd>
                    </div>
                  ))}
                </dl>
              ) : null}
            </div>
          ))}
        </div>
      ) : null}
    </>
  );
}
