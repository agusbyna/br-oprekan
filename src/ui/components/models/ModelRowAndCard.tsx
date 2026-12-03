import type { ModelItem, PingResult } from "../../types";
import { Loader2, CheckCircle2, AlertTriangle, XCircle, Check, Copy, Brain, Eye } from "lucide-preact";
import { formatTokens, getProviderBadgeColor } from "../../utils/models";

const BLOCKED_TITLE = "Strict mode refuses this provider. Allow it under Settings > Allowed providers.";

function BlockedBadge() {
  return (
    <span
      className="text-[9px] sm:text-[10px] px-1.5 py-0.2 sm:py-0.5 rounded-full border font-medium uppercase tracking-wider shrink-0 bg-warn-soft text-warn border-warn-line"
      title={BLOCKED_TITLE}
    >
      blocked
    </span>
  );
}

export function ModelPingStatusCell({ ping }: { ping?: PingResult }) {
  if (!ping || ping.status === "idle") {
    return <span className="text-[11px] text-dim font-mono">Untested</span>;
  }
  if (ping.status === "pinging") {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs text-accent-3 font-mono">
        <Loader2 className="h-3 w-3 animate-spin shrink-0" />
        <span>Pinging...</span>
      </span>
    );
  }
  if (ping.status === "ok") {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-mono text-ok font-medium">
        <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
        <span>{ping.latencyMs}ms</span>
      </span>
    );
  }
  if (ping.status === "rate_limited") {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-mono text-warn font-medium">
        <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
        <span>429 ({ping.latencyMs}ms)</span>
      </span>
    );
  }
  return (
    <span
      className="inline-flex items-center gap-1.5 text-xs font-mono text-danger font-medium"
      title={ping.error || "Ping failed"}
    >
      <XCircle className="h-3.5 w-3.5 shrink-0" />
      <span>Offline {ping.statusCode ? `(${ping.statusCode})` : ""}</span>
    </span>
  );
}

export interface ModelCatalogRowProps {
  model: ModelItem;
  blocked?: boolean;
  ping?: PingResult;
  copiedId: string | null;
  onCopy: (id: string) => void;
  onPingModel: (model: ModelItem) => Promise<void>;
}

export function ModelCatalogRow({ model, blocked, ping, copiedId, onCopy, onPingModel }: ModelCatalogRowProps) {
  const contextLimit = model.context_window || model.context_length;
  const outputLimit = model.max_tokens || model.maxTokens;
  const provider = model.source || model.owned_by;
  const showBadge = provider && provider.toLowerCase() !== "bansos";
  const isPinging = ping?.status === "pinging";

  return (
    <tr className="hover:bg-surface-2 transition-colors duration-150 group border-b border-line-strong">
      {/* Model info */}
      <td className="py-3 px-3 sm:px-4">
        <div className="flex flex-col gap-1 min-w-40 sm:min-w-50">
          <div className="flex items-center gap-2">
            <span className="font-mono font-medium text-ink text-xs sm:text-[13px] group-hover:text-accent-3 transition">
              {model.id}
            </span>
            <button
              type="button"
              onClick={() => onCopy(model.id)}
              className="opacity-40 group-hover:opacity-100 p-1 rounded text-muted hover:text-ink hover:bg-surface-4 active:scale-90 transition cursor-pointer shrink-0"
              title={copiedId === model.id ? "Copied!" : "Copy model ID"}
              aria-label={`Copy model ID ${model.id}`}
            >
              {copiedId === model.id ? (
                <Check className="h-3.5 w-3.5 text-ok" />
              ) : (
                <Copy className="h-3.5 w-3.5" />
              )}
            </button>
            {showBadge && (
              <span
                className={`text-[9px] sm:text-[10px] px-1.5 sm:px-2 py-0.2 sm:py-0.5 rounded-full border font-medium uppercase tracking-wider shrink-0 ${getProviderBadgeColor(
                  provider
                )}`}
              >
                {provider}
              </span>
            )}
            {blocked && <BlockedBadge />}
          </div>
          {model.name && model.name !== model.id && (
            <span className="text-[10px] sm:text-[11px] text-dim truncate">{model.name}</span>
          )}
        </div>
      </td>

      {/* Capabilities */}
      <td className="py-3 px-3 sm:px-4 whitespace-nowrap">
        <div className="flex flex-wrap items-center gap-1.5">
          {model.reasoning && (
            <span className="p-1 rounded bg-info-soft border border-info-line text-info shrink-0 inline-flex items-center" title="Reasoning / Think capability">
              <Brain className="h-3.5 w-3.5" />
            </span>
          )}
          {Array.isArray(model.input) && model.input.includes("image") && (
            <span className="p-1 rounded bg-ok-soft border border-ok-line text-ok shrink-0 inline-flex items-center" title="Vision / Image capability">
              <Eye className="h-3.5 w-3.5" />
            </span>
          )}
          {!model.reasoning && !(Array.isArray(model.input) && model.input.includes("image")) && (
            <span className="text-dim text-[11px] font-mono">-</span>
          )}
        </div>
      </td>

      {/* Context */}
      <td className="py-3 px-3 sm:px-4 whitespace-nowrap">
        <span className="font-mono text-xs text-ink-2">{formatTokens(contextLimit)}</span>
      </td>

      {/* Max output */}
      <td className="py-3 px-3 sm:px-4 whitespace-nowrap">
        <span className="font-mono text-xs text-muted">{formatTokens(outputLimit)}</span>
      </td>

      {/* Latency status */}
      <td className="py-3 px-3 sm:px-4 whitespace-nowrap">
        <ModelPingStatusCell ping={ping} />
      </td>

      {/* Action */}
      <td className="py-3 px-3 sm:px-4 text-right whitespace-nowrap">
        <button
          type="button"
          onClick={() => onPingModel(model)}
          disabled={isPinging || blocked}
          className="inline-flex items-center justify-center min-w-14 px-2.5 py-1 rounded-md bg-surface-4 hover:bg-accent-soft hover:text-info hover:border-info-line active:bg-surface-4 border border-line-strong text-[11px] font-mono text-muted transition cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
          title={blocked ? BLOCKED_TITLE : `Ping live response from ${model.id}`}
        >
          {isPinging ? <Loader2 className="h-3 w-3 animate-spin text-accent-2" /> : "Ping"}
        </button>
      </td>
    </tr>
  );
}

export interface ModelCardProps {
  model: ModelItem;
  blocked?: boolean;
  ping?: PingResult;
  copiedId: string | null;
  onCopy: (id: string) => void;
  onPingModel: (model: ModelItem) => Promise<void>;
}

export function ModelCard({ model, blocked, ping, copiedId, onCopy, onPingModel }: ModelCardProps) {
  const contextLimit = model.context_window || model.context_length;
  const outputLimit = model.max_tokens || model.maxTokens;
  const provider = model.source || model.owned_by;
  const showBadge = provider && provider.toLowerCase() !== "bansos";
  const isPinging = ping?.status === "pinging";

  return (
    <div className="rounded-lg border border-line bg-surface p-2.5 sm:p-3 transition-colors hover:border-line-hover flex flex-col gap-2 shadow-xs">
      {/* Top row: Model ID, Copy, Provider & Capability Badges */}
      <div className="flex items-center justify-between gap-1.5">
        <div className="flex items-center gap-1.5 min-w-0 flex-1">
          <span className="font-mono font-semibold text-ink text-xs sm:text-[13px] truncate" title={model.id}>
            {model.id}
          </span>
          <button
            type="button"
            onClick={() => onCopy(model.id)}
            className="p-1 rounded text-dim hover:text-ink hover:bg-surface-4 active:scale-90 transition cursor-pointer shrink-0"
            title={copiedId === model.id ? "Copied!" : "Copy model ID"}
            aria-label={`Copy model ID ${model.id}`}
          >
            {copiedId === model.id ? (
              <Check className="h-3.5 w-3.5 text-ok" />
            ) : (
              <Copy className="h-3.5 w-3.5" />
            )}
          </button>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          {showBadge && (
            <span
              className={`text-[9px] px-1.5 py-0.2 rounded-full border font-medium uppercase tracking-wider shrink-0 ${getProviderBadgeColor(
                provider
              )}`}
            >
              {provider}
            </span>
          )}
          {blocked && <BlockedBadge />}
          {model.reasoning && (
            <span className="p-0.5 rounded bg-info-soft border border-info-line text-info shrink-0 inline-flex items-center" title="Reasoning">
              <Brain className="h-3 w-3" />
            </span>
          )}
          {Array.isArray(model.input) && model.input.includes("image") && (
            <span className="p-0.5 rounded bg-ok-soft border border-ok-line text-ok shrink-0 inline-flex items-center" title="Vision">
              <Eye className="h-3 w-3" />
            </span>
          )}
        </div>
      </div>

      {/* Optional Name */}
      {model.name && model.name !== model.id && (
        <p className="text-[11px] text-dim truncate -mt-1" title={model.name}>
          {model.name}
        </p>
      )}

      {/* Bottom row: Meta Specs (Ctx & Max) + Ping status & action */}
      <div className="flex items-center justify-between gap-2 pt-1.5 border-t border-line-strong">
        <div className="flex items-center gap-1.5 font-mono text-[11px] text-dim truncate">
          <span><span className="text-dim">Ctx:</span> <strong className="font-medium text-ink-2">{formatTokens(contextLimit)}</strong></span>
          <span className="text-dim">•</span>
          <span><span className="text-dim">Max:</span> <strong className="font-medium text-muted">{formatTokens(outputLimit)}</strong></span>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <ModelPingStatusCell ping={ping} />
          <button
            type="button"
            onClick={() => onPingModel(model)}
            disabled={isPinging || blocked}
            className="min-h-7 inline-flex items-center justify-center min-w-12 px-2 py-0.5 rounded-md bg-surface-4 hover:bg-accent-soft hover:text-info hover:border-info-line border border-line-strong text-[11px] font-mono text-muted transition cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed shrink-0"
            title={blocked ? BLOCKED_TITLE : `Ping live response from ${model.id}`}
          >
            {isPinging ? <Loader2 className="h-3 w-3 animate-spin text-accent-2" /> : "Ping"}
          </button>
        </div>
      </div>
    </div>
  );
}
