import { ShieldAlert, Check, Loader2, Zap, Trash2 } from "lucide-preact";
import type { ProbeStatus } from "../../types";

export interface RelayRowItemProps {
  relay: { url: string; label?: string };
  isActive: boolean;
  isEnabled: boolean;
  updating: boolean;
  probeInfo?: ProbeStatus;
  onProbe: (url: string) => void;
  onSetActive: (url: string) => void;
  onRemove: (url: string) => void;
}

export function RelayProbeBadge({ probeInfo }: { probeInfo?: ProbeStatus }) {
  if (probeInfo?.probing) {
    return (
      <span className="inline-flex items-center gap-1 text-[11px] text-info font-mono">
        <Loader2 className="h-3 w-3 animate-spin shrink-0" />
        <span>Probing...</span>
      </span>
    );
  }
  if (!probeInfo) {
    return <span className="text-dim text-[11px] font-mono">-</span>;
  }
  if (probeInfo.ok) {
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-mono border bg-ok-soft text-ok border-ok-line">
        <Check className="h-2.5 w-2.5 shrink-0" />
        <span>{probeInfo.latencyMs}ms</span>
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-mono border bg-danger-soft text-danger border-danger-line">
      <ShieldAlert className="h-2.5 w-2.5 shrink-0" />
      <span>Unreachable</span>
    </span>
  );
}

function renderRelayStatusBadge(isActive: boolean, isEnabled: boolean) {
  if (!isActive) {
    return <span className="text-[11px] text-dim font-mono">Saved</span>;
  }
  const textColor = isEnabled ? "text-ok" : "text-warn";
  const dotColor = isEnabled ? "bg-emerald-400" : "bg-amber-400";
  const label = isEnabled ? "Active & Routing" : "Selected (Standby)";
  return (
    <span className={`inline-flex items-center gap-1.5 text-[11px] font-semibold ${textColor}`}>
      <span className={`h-2 w-2 rounded-full shrink-0 ${dotColor}`} />
      <span>{label}</span>
    </span>
  );
}

export function RelayRowItem({
  relay,
  isActive,
  isEnabled,
  updating,
  probeInfo,
  onProbe,
  onSetActive,
  onRemove,
}: RelayRowItemProps) {
  const statusBadge = renderRelayStatusBadge(isActive, isEnabled);

  return (
    <tr className={`hover:bg-surface-3 transition-colors ${isActive ? "bg-surface-3" : ""}`}>
      {/* Status */}
      <td className="py-3 px-3 whitespace-nowrap">{statusBadge}</td>

      {/* URL */}
      <td className="py-3 px-3 font-mono text-ink text-xs break-all min-w-45">{relay.url}</td>

      {/* Health / Latency badge */}
      <td className="py-3 px-3 whitespace-nowrap">
        <RelayProbeBadge probeInfo={probeInfo} />
      </td>

      {/* Label */}
      <td className="py-3 px-3 text-dim whitespace-nowrap">
        {relay.label ? (
          <span className="px-2 py-0.5 rounded-md bg-surface-4 text-xs text-ink-2 border border-line-strong">
            {relay.label}
          </span>
        ) : (
          <span className="text-dim italic">-</span>
        )}
      </td>

      {/* Actions */}
      <td className="py-3 px-3 text-right whitespace-nowrap">
        <div className="flex items-center justify-end gap-1.5">
          <button
            type="button"
            onClick={() => onProbe(relay.url)}
            disabled={updating || probeInfo?.probing}
            className="p-1.5 rounded-md text-dim hover:text-warn hover:bg-warn-soft-hover transition cursor-pointer disabled:opacity-40"
            title="Ping relay"
            aria-label="Ping relay"
          >
            {probeInfo?.probing ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin text-accent-2" />
            ) : (
              <Zap className="h-3.5 w-3.5" />
            )}
          </button>

          {!isActive ? (
            <button
              type="button"
              onClick={() => onSetActive(relay.url)}
              disabled={updating}
              className="p-1.5 rounded-md text-dim hover:text-ok hover:bg-ok-soft-hover transition cursor-pointer disabled:opacity-40"
              title="Use relay"
              aria-label="Use relay"
            >
              <Check className="h-3.5 w-3.5" />
            </button>
          ) : (
            <span
              className={`p-1.5 flex items-center justify-center ${
                isEnabled ? "text-ok" : "text-warn"
              }`}
              title={isEnabled ? "Active" : "Selected"}
            >
              <span
                className={`h-2.5 w-2.5 rounded-full ${
                  isEnabled ? "bg-emerald-400 ring-2 ring-ok/30 animate-pulse" : "bg-amber-400 ring-2 ring-warn/30"
                }`}
              />
            </span>
          )}

          <button
            type="button"
            onClick={() => onRemove(relay.url)}
            disabled={updating}
            className="p-1.5 rounded-md text-dim hover:text-danger hover:bg-danger-soft-hover transition cursor-pointer disabled:opacity-40"
            title="Delete relay"
            aria-label="Delete relay"
          >
            <Trash2 className="h-3.5 w-3.5" />
          </button>
        </div>
      </td>
    </tr>
  );
}

export function RelayCardItem({
  relay,
  isActive,
  isEnabled,
  updating,
  probeInfo,
  onProbe,
  onSetActive,
  onRemove,
}: RelayRowItemProps) {
  const statusBadge = renderRelayStatusBadge(isActive, isEnabled);

  return (
    <div
      className={`rounded-xl border p-3.5 space-y-3 transition-colors ${
        isActive
          ? "bg-surface-2 border-accent-line"
          : "bg-inset border-line hover:border-line-hover"
      }`}
    >
      {/* Top row: Status + Label + Probe */}
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <div className="flex items-center gap-1.5 min-w-0">
          {statusBadge}
          {relay.label && (
            <span className="px-2 py-0.5 rounded-md bg-surface-2 text-[11px] text-ink-2 border border-line truncate max-w-35">
              {relay.label}
            </span>
          )}
        </div>

        <RelayProbeBadge probeInfo={probeInfo} />
      </div>

      {/* URL */}
      <div className="p-2.5 rounded-lg bg-surface border border-line-strong">
        <div className="text-[10px] uppercase font-mono tracking-wider text-dim mb-0.5">
          Relay Worker
        </div>
        <div className="font-mono text-ink text-xs break-all select-all">
          {relay.url}
        </div>
      </div>

      {/* Actions */}
      <div className="flex items-center justify-between gap-2 pt-1 border-t border-line-strong">
        <button
          type="button"
          onClick={() => onProbe(relay.url)}
          disabled={updating || probeInfo?.probing}
          className="min-h-8.5 inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-surface-4 hover:bg-surface-4 border border-line-strong text-xs font-medium text-ink-2 hover:text-ink transition cursor-pointer disabled:opacity-50"
        >
          {probeInfo?.probing ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin text-accent-2" />
          ) : (
            <Zap className="h-3.5 w-3.5 text-warn" />
          )}
          <span>Ping</span>
        </button>

        <div className="flex items-center gap-1.5">
          {!isActive ? (
            <button
              type="button"
              onClick={() => onSetActive(relay.url)}
              disabled={updating}
              className="min-h-8.5 inline-flex items-center gap-1 px-3 py-1 rounded-lg bg-surface-4 hover:bg-surface-5 text-xs font-medium text-ok border border-ok-line hover:border-ok transition cursor-pointer disabled:opacity-50"
            >
              <Check className="h-3.5 w-3.5" />
              <span>Use Node</span>
            </button>
          ) : (
            <span
              className={`min-h-8.5 px-3 py-1 rounded-lg text-xs font-medium border flex items-center gap-1.5 ${
                isEnabled
                  ? "bg-ok-soft text-ok border-ok-line"
                  : "bg-warn-soft text-warn border-warn-line"
              }`}
            >
              <span
                className={`h-2 w-2 rounded-full ${
                  isEnabled
                    ? "bg-emerald-400 animate-pulse"
                    : "bg-amber-400"
                }`}
              />
              <span>{isEnabled ? "Active" : "Selected"}</span>
            </span>
          )}

          <button
            type="button"
            onClick={() => onRemove(relay.url)}
            disabled={updating}
            className="min-h-8.5 min-w-8.5 flex items-center justify-center p-1.5 rounded-lg text-dim hover:text-danger hover:bg-danger-soft-hover transition cursor-pointer disabled:opacity-50"
            title="Delete relay"
            aria-label="Delete relay"
          >
            <Trash2 className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>
    </div>
  );
}
