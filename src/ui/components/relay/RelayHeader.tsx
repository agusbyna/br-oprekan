import { Shield, ShieldAlert, Check, Info, Loader2, Zap, X } from "lucide-preact";
import type { NotificationType } from "../../types";
import { getNotificationClasses } from "../../utils/relay";

interface RelayHeaderProps {
  isEnabled: boolean;
  activeUrl?: string;
  updating: boolean;
  loading: boolean;
  onToggleEnabled: () => void;
  onTestLatency: () => void;
  testingLatency: boolean;
  latencyResult: { ms?: number; ok?: boolean; error?: string } | null;
  notification: { type: NotificationType; message: string } | null;
  onDismissNotification: () => void;
}

export function RelayHeader({
  isEnabled,
  activeUrl,
  updating,
  loading,
  onToggleEnabled,
  onTestLatency,
  testingLatency,
  latencyResult,
  notification,
  onDismissNotification,
}: RelayHeaderProps) {
  return (
    <div className="rounded-xl border border-line bg-surface p-4 sm:p-5 shadow-xs space-y-4">
      <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-base sm:text-lg font-bold text-ink tracking-tight">
              Relay Proxy
            </h2>
          </div>
          <p className="text-xs text-dim">
            Route outbound AI requests through Cloudflare Workers, Vercel Edge, or custom proxies to bypass upstream IP rate limits.
          </p>
        </div>

        <div className="flex items-center gap-3 self-stretch sm:self-auto justify-between sm:justify-end bg-inset border border-line px-3 py-2 rounded-xl shrink-0">
          <div className="text-left sm:text-right">
            <div className="text-[10px] text-dim uppercase font-mono tracking-wider">
              Proxy Routing
            </div>
            <div className="text-xs font-semibold">
              {isEnabled ? (
                <span className="text-ok">Active</span>
              ) : (
                <span className="text-dim">Disabled</span>
              )}
            </div>
          </div>

          <button
            type="button"
            onClick={onToggleEnabled}
            disabled={updating || loading}
            aria-label="Toggle Relay Egress"
            className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none ${
              isEnabled ? "bg-emerald-500" : "bg-surface-5"
            } ${updating || loading ? "opacity-50 cursor-not-allowed" : ""}`}
          >
            <span
              className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow-lg ring-0 transition duration-200 ease-in-out ${
                isEnabled ? "translate-x-5" : "translate-x-0"
              }`}
            />
          </button>
        </div>
      </div>

      {/* Active relay summary */}
      {activeUrl && (
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-3 border-t border-line text-xs">
          <div className="flex items-center gap-2 min-w-0">
            <span className="text-[10px] sm:text-[11px] font-mono text-dim uppercase tracking-wider shrink-0">
              Active Proxy:
            </span>
            <span className="font-mono text-ink font-medium text-xs truncate">
              {activeUrl}
            </span>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onTestLatency}
              disabled={testingLatency}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-surface-4 hover:bg-surface-5 border border-line-strong text-[11px] font-medium text-ink-2 hover:text-ink transition cursor-pointer disabled:opacity-50"
              title="Test active proxy latency and response"
            >
              {testingLatency ? (
                <Loader2 className="h-3 w-3 animate-spin text-accent-2 shrink-0" />
              ) : (
                <Zap className="h-3 w-3 text-warn shrink-0" />
              )}
              <span>{testingLatency ? "Testing..." : "Test Latency"}</span>
            </button>

            {latencyResult && (
              <span
                className={`text-[10px] sm:text-[11px] px-2 py-0.5 rounded-full border font-mono ${
                  latencyResult.ok
                    ? "bg-ok-soft text-ok border-ok-line"
                    : "bg-danger-soft text-danger border-danger-line"
                }`}
              >
                {latencyResult.ok ? `${latencyResult.ms}ms` : "Unreachable"}
              </span>
            )}
          </div>
        </div>
      )}

      {/* Notification banner */}
      {notification && (
        <div
          className={`p-3 rounded-lg border flex items-center justify-between text-xs transition-all ${getNotificationClasses(
            notification.type
          )}`}
        >
          <div className="flex items-center gap-2 min-w-0">
            {notification.type === "info" && <Info className="h-4 w-4 text-info shrink-0" />}
            {notification.type === "success" && <Check className="h-4 w-4 text-ok shrink-0" />}
            {notification.type === "error" && <ShieldAlert className="h-4 w-4 text-danger shrink-0" />}
            <span className="truncate">{notification.message}</span>
          </div>
          <button
            type="button"
            onClick={onDismissNotification}
            className="p-1 rounded-md text-danger hover:text-danger hover:bg-danger-soft-hover ml-3 cursor-pointer transition flex items-center justify-center shrink-0"
            title="Dismiss"
            aria-label="Dismiss notification"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}
    </div>
  );
}
