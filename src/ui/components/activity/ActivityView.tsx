import { useCallback, useEffect, useMemo, useRef, useState } from "preact/hooks";
import { RefreshCw } from "lucide-preact";
import type { ActivityEvent, UsageStats, InFlightRequest } from "../../types";
import { HttpError, fetchEvents, fetchUsage } from "../../services/api";
import { LiveRouting } from "./LiveRouting";
import { HarnessLogo } from "./HarnessLogo";
import { CatalogPagination } from "../models/CatalogPagination";
import { exactTitle, formatCount, formatExact } from "../../utils/format";

// dashboard polling and agent traffic share the daemon's rate limit, so poll gently
const POLL_MS = 4000;
const MAX_BACKOFF_MS = 60_000;

function formatDuration(ms: number): string {
  if (ms >= 1000) return `${(ms / 1000).toFixed(1)}s`;
  return `${ms}ms`;
}

function timeAgo(ts: number): string {
  const diff = Math.max(0, Date.now() - ts);
  if (diff < 1000) return "just now";
  if (diff < 60_000) return `${Math.floor(diff / 1000)}s ago`;
  if (diff < 3_600_000) return `${Math.floor(diff / 60_000)}m ago`;
  return `${Math.floor(diff / 3_600_000)}h ago`;
}

const KIND_LABEL: Record<ActivityEvent["kind"], string> = {
  chat: "Chat",
  responses: "Responses",
  anthropic: "Anthropic",
};

const HTTP_STATUS_LABELS: Record<number, string> = {
  200: "200 OK",
  201: "201 Created",
  204: "204 No Content",
  400: "400 Bad Request",
  401: "401 Unauthorized",
  403: "403 Forbidden",
  404: "404 Not Found",
  408: "408 Request Timeout",
  422: "422 Unprocessable Entity",
  429: "429 Too Many Requests",
  500: "500 Internal Server Error",
  502: "502 Bad Gateway",
  503: "503 Service Unavailable",
  504: "504 Gateway Timeout",
};

function statusLabel(code?: number): string {
  if (!code) return "Error";
  return HTTP_STATUS_LABELS[code] ?? `HTTP ${code}`;
}

interface StatCardProps {
  label: string;
  value: string;
  hint?: string;
  exact?: string;
  className?: string;
}

function StatCard({ label, value, hint, exact, className = "" }: StatCardProps) {
  return (
    <div className={`rounded-xl border border-line bg-surface p-3 sm:p-4 shadow-xs flex flex-col justify-between ${className}`}>
      <span className="text-xs font-medium text-dim block mb-1.5">
        {label}
      </span>
      <div className="text-base sm:text-lg font-bold text-ink tracking-tight font-mono truncate" title={exact}>
        {value}
      </div>
      {hint && <div className="text-[11px] sm:text-xs text-muted mt-1.5 truncate">{hint}</div>}
    </div>
  );
}

interface AggregateRowProps {
  label: string;
  requests: number;
  ok: number;
  inputTokens: number;
  outputTokens: number;
  cachedTokens: number;
  sub?: string;
}

function ModelRow({ label, requests, ok, inputTokens, outputTokens, cachedTokens, sub }: AggregateRowProps) {
  return (
    <tr className="border-b border-line-strong last:border-0">
      <td className="py-2 px-2.5 sm:px-3">
        <div className="text-xs font-medium text-ink font-mono truncate max-w-36 sm:max-w-50" title={label}>
          {label}
        </div>
        {sub && <div className="text-[10px] text-muted truncate max-w-36 sm:max-w-50">{sub}</div>}
      </td>
      <td className="py-2 px-1.5 sm:px-2 text-right text-xs text-ink-2 font-mono whitespace-nowrap" title={exactTitle(requests)}>{formatCount(requests)}</td>
      <td className="py-2 px-1.5 sm:px-2 text-right text-xs text-ink-2 font-mono whitespace-nowrap" title={exactTitle(ok)}>{formatCount(ok)}</td>
      <td className="py-2 px-1.5 sm:px-2 text-right text-xs text-ink-2 font-mono whitespace-nowrap" title={exactTitle(inputTokens)}>{formatCount(inputTokens)}</td>
      <td className="py-2 px-1.5 sm:px-2 text-right text-xs text-ok font-medium whitespace-nowrap" title={exactTitle(cachedTokens)}>{formatCount(cachedTokens)}</td>
      <td className="py-2 px-1.5 sm:px-2 text-right text-xs text-ink-2 font-mono whitespace-nowrap" title={exactTitle(outputTokens)}>{formatCount(outputTokens)}</td>
    </tr>
  );
}

export function ActivityView() {
  const [window, setWindow] = useState<"today" | "7d" | "30d" | "60d" | "all">("today");
  const [usage, setUsage] = useState<UsageStats | null>(null);
  const [events, setEvents] = useState<ActivityEvent[]>([]);
  const [inFlight, setInFlight] = useState<InFlightRequest[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);

  const pageRef = useRef(1);
  pageRef.current = page;

  const busyRef = useRef(false);
  const delayRef = useRef(POLL_MS);

  const load = useCallback(async (showSpinner = false) => {
    if (busyRef.current) return;
    busyRef.current = true;
    try {
      if (showSpinner) setRefreshing(true);
      const [u, evData] = await Promise.all([fetchUsage(window), fetchEvents(100, window)]);
      setUsage(u);
      if (pageRef.current === 1) setEvents(evData.events);
      setInFlight(evData.inFlight);
      setError(null);
      delayRef.current = POLL_MS;
    } catch (err) {
      // a 429 means this tab is the noisy one: keep the last snapshot and back off
      const hinted = err instanceof HttpError ? err.retryAfterMs : 0;
      delayRef.current = Math.min(Math.max(hinted || delayRef.current * 2, POLL_MS), MAX_BACKOFF_MS);
      setError(err instanceof Error ? err.message : "Failed to load activity");
    } finally {
      busyRef.current = false;
      setLoading(false);
      setRefreshing(false);
    }
  }, [window]);

  useEffect(() => {
    let stopped = false;
    let timer: ReturnType<typeof setTimeout> | undefined;

    const tick = async () => {
      if (!document.hidden) await load();
      if (stopped) return;
      timer = setTimeout(() => void tick(), delayRef.current);
    };

    void tick();

    const onVisible = () => {
      if (!document.hidden) void load();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      stopped = true;
      if (timer) clearTimeout(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [load]);

  useEffect(() => {
    setPage(1);
  }, [window]);

  const totalPages = Math.max(1, Math.ceil(events.length / pageSize));
  const activePage = Math.min(page, totalPages);

  const pagedEvents = useMemo(() => {
    const start = (activePage - 1) * pageSize;
    return events.slice(start, start + pageSize);
  }, [events, activePage, pageSize]);

  const topModels = useMemo(() => {
    if (!usage) return [];
    return Object.entries(usage.perModel)
      .map(([model, m]) => ({ model, ...m }))
      .sort((a, b) => b.requests - a.requests)
      .slice(0, 8);
  }, [usage]);

  const topUpstreams = useMemo(() => {
    if (!usage) return [];
    return Object.entries(usage.perUpstream)
      .map(([upstream, u]) => ({ upstream, ...u }))
      .sort((a, b) => b.requests - a.requests)
      .slice(0, 8);
  }, [usage]);

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <div className="flex items-center gap-2 min-w-0">
          <h2 className="text-base sm:text-lg font-bold text-ink tracking-tight">Activity & Usage</h2>
        </div>

        {/* Time Window Filters & Refresh */}
        <div className="flex items-center gap-2 flex-wrap">
          <div className="flex items-center bg-inset border border-line rounded-lg p-0.5 text-[11px]">
            {(
              [
                { id: "today", label: "Today" },
                { id: "7d", label: "7 Days" },
                { id: "30d", label: "30 Days" },
                { id: "60d", label: "60 Days" },
                { id: "all", label: "All" },
              ] as const
            ).map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setWindow(t.id)}
                className={`px-2 py-1 rounded-md transition font-medium cursor-pointer ${
                  window === t.id
                    ? "bg-accent text-on-accent shadow-xs"
                    : "text-dim hover:text-ink"
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => {
              // a manual reload is a request for the newest rows, so it returns to the top instead of
              // staying paused on a page the poll is deliberately not updating
              setPage(1);
              pageRef.current = 1;
              void load(true);
            }}
            disabled={refreshing}
            className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-surface-2 border border-line text-[11px] text-ink-2 hover:text-ink hover:border-line-hover transition cursor-pointer disabled:opacity-50 shrink-0"
          >
            <RefreshCw className={`h-3 w-3 ${refreshing ? "animate-spin" : ""}`} />
            <span>Refresh</span>
          </button>
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-danger-line bg-danger-soft p-4 text-sm text-danger">
          {error}
        </div>
      )}

      <LiveRouting events={events} inFlight={inFlight} usage={usage} loading={loading} error={error} />
      {/* Usage summary cards */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2.5 sm:gap-4">
        <StatCard
          label="Requests"
          value={usage ? formatCount(usage.totalRequests) : "-"}
          exact={usage ? exactTitle(usage.totalRequests) : undefined}
          hint={usage ? `${formatCount(usage.okRequests)} ok · ${formatCount(usage.errorRequests)} err` : undefined}
        />
        <StatCard
          label="Tokens In"
          value={usage ? formatCount(usage.totalInputTokens) : "-"}
          exact={usage ? exactTitle(usage.totalInputTokens) : undefined}
          hint="prompt tokens"
        />
        <StatCard
          label="Tokens Cached"
          value={usage ? formatCount(usage.totalCachedTokens) : "-"}
          exact={usage ? exactTitle(usage.totalCachedTokens) : undefined}
          hint={
            usage && usage.totalInputTokens > 0
              ? `${Math.round((usage.totalCachedTokens / usage.totalInputTokens) * 100)}% prompt cache`
              : "prompt cache"
          }
        />
        <StatCard
          label="Tokens Out"
          value={usage ? formatCount(usage.totalOutputTokens) : "-"}
          exact={usage ? exactTitle(usage.totalOutputTokens) : undefined}
          hint="completion tokens"
        />
        <StatCard
          label="Avg Latency"
          value={usage ? formatDuration(usage.avgDurationMs) : "-"}
          hint={usage && usage.failoverCount > 0 ? `${usage.failoverCount} failovers` : "no failovers"}
          className="col-span-2 sm:col-span-1"
        />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* Per-model aggregates */}
        <div className="rounded-xl border border-line bg-surface overflow-hidden shadow-xs">
          <div className="px-3 sm:px-4 py-3 border-b border-line flex items-center justify-between">
            <span className="text-xs font-semibold text-ink">
              Usage by Model
            </span>
          </div>
          {loading ? (
            <div className="p-6 text-center text-xs text-muted">Loading...</div>
          ) : topModels.length === 0 ? (
            <div className="p-6 text-center text-xs text-muted">No model requests recorded yet in this window.</div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead className="bg-inset text-[11px] sm:text-xs font-medium text-muted">
                  <tr>
                    <th className="py-2 px-2.5 sm:px-3">Model</th>
                    <th className="py-2 px-1.5 sm:px-2 text-right">Reqs</th>
                    <th className="py-2 px-1.5 sm:px-2 text-right">OK</th>
                    <th className="py-2 px-1.5 sm:px-2 text-right">In</th>
                    <th className="py-2 px-1.5 sm:px-2 text-right">Cached</th>
                    <th className="py-2 px-1.5 sm:px-2 text-right">Out</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line-strong text-xs">
                  {topModels.map((m) => (
                    <ModelRow
                      key={m.model}
                      label={m.model}
                      requests={m.requests}
                      ok={m.ok}
                      inputTokens={m.inputTokens}
                      outputTokens={m.outputTokens}
                      cachedTokens={m.cachedTokens}
                    />
                  ))}
                </tbody>
                {usage && topModels.length > 0 && (
                  <tfoot className="border-t border-line bg-inset text-xs font-medium text-ink-2">
                    <tr>
                      <td className="py-2 px-2.5 sm:px-3 text-muted">Total</td>
                      <td className="py-2 px-1.5 sm:px-2 text-right font-mono text-ink-2 whitespace-nowrap" title={exactTitle(usage.totalRequests)}>{formatCount(usage.totalRequests)}</td>
                      <td className="py-2 px-1.5 sm:px-2 text-right font-mono text-ink-2 whitespace-nowrap" title={exactTitle(usage.okRequests)}>{formatCount(usage.okRequests)}</td>
                      <td className="py-2 px-1.5 sm:px-2 text-right font-mono text-ink-2 whitespace-nowrap" title={exactTitle(usage.totalInputTokens)}>{formatCount(usage.totalInputTokens)}</td>
                      <td className="py-2 px-1.5 sm:px-2 text-right font-mono text-ok font-semibold whitespace-nowrap" title={exactTitle(usage.totalCachedTokens)}>{formatCount(usage.totalCachedTokens)}</td>
                      <td className="py-2 px-1.5 sm:px-2 text-right font-mono text-ink-2 whitespace-nowrap" title={exactTitle(usage.totalOutputTokens)}>{formatCount(usage.totalOutputTokens)}</td>
                    </tr>
                  </tfoot>
                )}
              </table>
            </div>
          )}
        </div>

        {/* Per-upstream aggregates */}
        <div className="rounded-xl border border-line bg-surface overflow-hidden shadow-xs">
          <div className="px-3 sm:px-4 py-3 border-b border-line flex items-center justify-between">
            <span className="text-xs font-semibold text-ink">
              Usage by Upstream
            </span>
          </div>
          {loading ? (
            <div className="p-6 text-center text-xs text-muted">Loading...</div>
          ) : topUpstreams.length === 0 ? (
            <div className="p-6 text-center text-xs text-muted">No upstream requests recorded yet in this window.</div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead className="bg-inset text-[11px] sm:text-xs font-medium text-muted">
                  <tr>
                    <th className="py-2 px-2.5 sm:px-3">Upstream</th>
                    <th className="py-2 px-1.5 sm:px-2 text-right">Reqs</th>
                    <th className="py-2 px-1.5 sm:px-2 text-right">OK</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line-strong text-xs">
                  {topUpstreams.map((u) => (
                    <tr key={u.upstream} className="border-b border-line-strong last:border-0">
                      <td className="py-2 px-2.5 sm:px-3">
                        <div className="text-xs font-medium text-ink font-mono truncate max-w-40 sm:max-w-50">
                          {u.upstream}
                        </div>
                      </td>
                      <td className="py-2 px-1.5 sm:px-2 text-right text-xs text-ink-2 font-mono">{u.requests}</td>
                      <td className="py-2 px-1.5 sm:px-2 text-right text-xs text-ink-2 font-mono">{u.ok}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>

      {/* Recent requests feed */}
      <div className="rounded-xl border border-line bg-surface overflow-hidden shadow-xs">
        <div className="px-3 sm:px-4 py-3 border-b border-line flex items-center justify-between gap-2">
          <span className="text-xs font-semibold text-ink">
            Recent Requests
          </span>
          {!loading && events.length > 0 && (
            <span className="text-[10px] text-muted font-mono">
              {activePage > 1 ? `paused · ${events.length} loaded` : `last ${events.length}`}
            </span>
          )}
        </div>
        {loading ? (
          <div className="p-6 text-center text-xs text-muted">Loading...</div>
        ) : events.length === 0 ? (
          <div className="p-6 text-center text-xs text-muted space-y-1">
            <p>No requests recorded yet in this window.</p>
            <p className="text-[11px] text-dim">
              Send a prompt through your agent harness or curl <code className="text-ink-2 font-mono bg-inset px-1 py-0.5 rounded border border-line">/v1/chat/completions</code> to see live requests here.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse table-fixed">
              <thead className="bg-inset text-[11px] sm:text-xs font-medium text-muted">
                <tr>
                  <th className="py-2 px-1.5 sm:px-2 text-[11px] font-medium text-muted whitespace-nowrap w-17 sm:w-[12%]">When</th>
                  <th className="py-2 px-1.5 sm:px-2 text-[11px] font-medium text-muted text-center w-13 sm:w-[10%]">Status</th>
                  <th className="py-2 px-1.5 sm:px-2 text-[11px] font-medium text-muted w-24 sm:w-[15%]">Client</th>
                  <th className="py-2 px-1.5 sm:px-2 text-[11px] font-medium text-muted text-center w-14 sm:w-[9%]">Type</th>
                  <th className="py-2 px-1.5 sm:px-2 text-[11px] font-medium text-muted whitespace-nowrap w-30 sm:w-[20%]">Model</th>
                  <th className="py-2 px-1.5 sm:px-2 text-[11px] font-medium text-muted whitespace-nowrap w-16 sm:w-[10%]">Upstream</th>
                  <th className="py-2 px-1.5 sm:px-2 text-[11px] font-medium text-muted text-right whitespace-nowrap w-25 sm:w-[13%]">In/Out</th>
                  <th className="py-2 px-1.5 sm:px-2 text-[11px] font-medium text-muted text-right whitespace-nowrap w-17 sm:w-[11%]">Latency</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line-strong text-xs">
                {pagedEvents.map((e) => (
                  <tr key={e.id} className="border-b border-line-strong last:border-0 hover:bg-surface-2/60 transition-colors">
                    <td className="py-2 px-1.5 sm:px-2 text-muted text-[11px] whitespace-nowrap">{timeAgo(e.timestamp)}</td>
                    <td className="py-2 px-1.5 sm:px-2 text-center">
                      {e.status === "ok" ? (
                        <span
                          title={statusLabel(e.statusCode ?? 200)}
                          className="text-[10px] px-1.5 py-0.5 rounded bg-ok-soft text-ok border border-ok-line font-mono cursor-default"
                        >
                          {e.statusCode ?? 200}
                        </span>
                      ) : e.statusCode === 429 ? (
                        <span
                          title={statusLabel(429)}
                          className="text-[10px] px-1.5 py-0.5 rounded bg-warn-soft text-warn border border-warn-line font-mono cursor-default"
                        >
                          429
                        </span>
                      ) : (
                        <span
                          title={statusLabel(e.statusCode)}
                          className="text-[10px] px-1.5 py-0.5 rounded bg-danger-soft text-danger border border-danger-line font-mono cursor-default"
                        >
                          {e.statusCode ?? "ERR"}
                        </span>
                      )}
                    </td>
                    <td className="py-2 px-1.5 sm:px-2">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <HarnessLogo name={e.client ?? ""} className="h-3.5 w-3.5 shrink-0 object-contain rounded-sm" />
                        <span className="font-mono text-[11px] text-ink-2 truncate" title={e.client ?? "unknown client"}>
                          {e.client ?? "unknown"}
                        </span>
                      </div>
                    </td>
                    <td className="py-2 px-1.5 sm:px-2 text-center">
                      <span className="text-[10px] px-1.5 py-0.5 rounded bg-surface-4 text-muted border border-line-strong font-medium">
                        {KIND_LABEL[e.kind]}
                      </span>
                    </td>
                    <td className="py-2 px-1.5 sm:px-2">
                      <div className="font-mono text-ink-2 text-[11px] sm:text-xs truncate max-w-44 sm:max-w-56" title={e.model}>
                        {e.model}
                        {e.failoverFrom && (
                          <span className="text-[10px] text-warn" title={`failed over from ${e.failoverFrom}`}>
                            {" "}↺ {e.failoverFrom}
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="py-2 px-1.5 sm:px-2 font-mono text-muted text-[11px] sm:text-xs truncate max-w-24 sm:max-w-30">{e.upstream}</td>
                    <td className="py-2 px-1.5 sm:px-2 text-right font-mono text-[11px] sm:text-xs text-ink-2 whitespace-nowrap">
                      <span title={`${formatExact(e.inputTokens)} in / ${formatExact(e.outputTokens)} out`}>
                        {formatCount(e.inputTokens)}/{formatCount(e.outputTokens)}
                      </span>
                    </td>
                    <td className="py-2 px-1.5 sm:px-2 text-right font-mono text-[11px] sm:text-xs text-ink-2 whitespace-nowrap">
                      {formatDuration(e.durationMs)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {!loading && events.length > 0 && (
          <CatalogPagination
            totalItems={events.length}
            filteredCount={events.length}
            activePage={activePage}
            pageSize={pageSize}
            totalPages={totalPages}
            onPageChange={setPage}
            onPageSizeChange={(size) => {
              setPageSize(size);
              setPage(1);
            }}
            noun="requests"
          />
        )}
      </div>
    </div>
  );
}
