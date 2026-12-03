import { useState, useEffect, useCallback } from "preact/hooks";
import {
  Zap,
  Lock,
  Power,
  RotateCcw,
  Square,
  Download,
  Clock3,
  Repeat,
  X,
} from "lucide-preact";
import type { WarpStateResponse, WarpUpdatePayload, NotificationType } from "../../types";
import { fetchWarpState, updateWarpState } from "../../services/api";

interface WarpCardProps {
  /** Kept for layout parity with the relay card; the API is origin-relative. */
  daemonPort?: number;
  onStateChange?: () => void;
}

export function WarpCard({ onStateChange }: WarpCardProps) {
  const [warpState, setWarpState] = useState<WarpStateResponse | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [updating, setUpdating] = useState<boolean>(false);
  const [notification, setNotification] = useState<{ type: NotificationType; message: string } | null>(null);

  const showToast = useCallback((type: NotificationType, message: string) => {
    setNotification({ type, message });
    setTimeout(() => {
      setNotification((curr) => (curr?.message === message ? null : curr));
    }, 4000);
  }, []);

  const loadState = useCallback(async () => {
    try {
      setLoading(true);
      setWarpState(await fetchWarpState());
    } catch (err) {
      showToast("error", err instanceof Error ? err.message : "Failed to load WARP configuration");
    } finally {
      setLoading(false);
    }
  }, [showToast]);

  useEffect(() => {
    loadState();
  }, [loadState]);

  const isLocked = Boolean(warpState?.locked);
  const isEnabled = Boolean(warpState?.enabled);
  const isActive = Boolean(warpState?.active);
  const isRunning = Boolean(warpState?.running);
  const isInstalled = Boolean(warpState?.installed);
  const isProactive = Boolean(warpState?.proactive);
  const isAutoHop = Boolean(warpState?.autoHop);
  const maxHops = warpState?.maxHops ?? 2;

  async function mutate(payload: WarpUpdatePayload, success?: string) {
    if (isLocked) return;
    try {
      setUpdating(true);
      const updated = await updateWarpState(payload);
      setWarpState(updated);
      if (success) showToast("success", success);
      onStateChange?.();
    } catch (err) {
      showToast("error", err instanceof Error ? err.message : "Failed to update WARP");
    } finally {
      setUpdating(false);
    }
  }

  async function handleHop() {
    if (!isEnabled || !isRunning) {
      showToast("info", "Enable WARP and start the tunnel before hopping.");
      return;
    }
    try {
      setUpdating(true);
      const updated = await updateWarpState({ action: "hop" });
      setWarpState(updated);
      if (updated.lastError) showToast("error", `Hop failed: ${updated.lastError}`);
      else showToast("success", "WARP /64 rotated");
      onStateChange?.();
    } catch (err) {
      showToast("error", err instanceof Error ? err.message : "Failed to hop");
    } finally {
      setUpdating(false);
    }
  }

  async function handleSetup() {
    if (isLocked) return;
    try {
      setUpdating(true);
      showToast("info", "Installing WARP binaries (wgcf + wireproxy)…");
      const updated = await updateWarpState({ action: "setup" });
      setWarpState(updated);
      showToast("success", "WARP binaries installed");
      onStateChange?.();
    } catch (err) {
      showToast("error", err instanceof Error ? err.message : "Failed to install binaries");
    } finally {
      setUpdating(false);
    }
  }

  if (loading) {
    return (
      <div className="rounded-xl border border-[#1c1f2b] bg-[#10121a] p-5 text-xs text-[#71717a]">
        Loading WARP egress…
      </div>
    );
  }
  if (!warpState) return null;

  const statusLabel = isLocked ? "Locked" : isActive ? "Active" : isEnabled ? "Enabled" : "Disabled";

  return (
    <div className="rounded-xl border border-[#1c1f2b] bg-[#10121a] p-4 sm:p-5 shadow-xs space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <Zap className="h-4 w-4 text-amber-400" />
            <h2 className="text-base sm:text-lg font-bold text-white tracking-tight">WARP /64 Hop</h2>
            {isLocked && <Lock className="h-3.5 w-3.5 text-[#71717a]" aria-label="Locked by strict security mode" />}
          </div>
          <p className="text-xs text-[#9393a0]">
            Route the OpenCode lane through a userspace WireGuard tunnel and rotate the outbound IPv6 /64 when the
            free quota wall is near or hit. JA4 TLS fingerprint preserved.
          </p>
        </div>
        <div className="text-right">
          <div className="text-[10px] text-[#71717a] uppercase font-mono tracking-wider">Egress</div>
          <div className={`text-xs font-semibold ${isActive ? "text-emerald-400" : "text-[#8b8b96]"}`}>
            {statusLabel}
          </div>
        </div>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 text-xs">
        {[
          ["Tunnel", isRunning ? "Running" : "Stopped", isRunning],
          ["Binaries", isInstalled ? "Installed" : "Missing", isInstalled],
          ["Auto-hop 429/403", isAutoHop ? "On" : "Off", isAutoHop],
          ["Proactive rotation", isProactive ? "On" : "Off", isProactive],
          ["Max hops/turn", String(maxHops), true],
          ["Custom proxy", warpState.customProxy ? "Yes" : "No", warpState.customProxy],
        ].map(([label, value, good]) => (
          <div key={String(label)} className="rounded-lg bg-[#0c0e14] border border-[#1c1f2b] px-3 py-2">
            <div className="text-[10px] uppercase tracking-wider text-[#71717a] font-mono">{label}</div>
            <div className={good ? "text-emerald-400 font-semibold" : "text-[#a1a1aa] font-semibold"}>{value}</div>
          </div>
        ))}
      </div>

      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => mutate({ enabled: !isEnabled }, isEnabled ? "WARP disabled (direct egress)" : "WARP egress enabled")}
          disabled={updating || isLocked}
          className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold border transition cursor-pointer disabled:opacity-50 ${
            isEnabled
              ? "bg-[#202026] border-[#2e2e38] text-[#d4d4d8] hover:text-white"
              : "bg-emerald-600/20 border-emerald-700/50 text-emerald-300 hover:bg-emerald-600/30"
          }`}
        >
          <Power className="h-3.5 w-3.5" /> {isEnabled ? "Disable WARP" : "Enable WARP"}
        </button>

        {!isLocked && isInstalled && (
          <>
            <button
              type="button"
              onClick={handleHop}
              disabled={updating || !isEnabled || !isRunning}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-[#202026] hover:bg-[#282832] border border-[#2e2e38] text-xs font-medium text-[#d4d4d8] hover:text-white transition cursor-pointer disabled:opacity-50"
            >
              <RotateCcw className="h-3.5 w-3.5" /> Hop /64
            </button>
            <button
              type="button"
              onClick={() => mutate({ action: "stop" }, "WARP tunnel stopped")}
              disabled={updating || !isRunning}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-[#202026] hover:bg-[#282832] border border-[#2e2e38] text-xs font-medium text-[#d4d4d8] hover:text-white transition cursor-pointer disabled:opacity-50"
            >
              <Square className="h-3.5 w-3.5" /> Stop
            </button>
          </>
        )}

        {!isLocked && !isInstalled && (
          <button
            type="button"
            onClick={handleSetup}
            disabled={updating}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-[#202026] hover:bg-[#282832] border border-[#2e2e38] text-xs font-medium text-[#d4d4d8] hover:text-white transition cursor-pointer disabled:opacity-50"
          >
            <Download className="h-3.5 w-3.5" /> Install binaries
          </button>
        )}

        <button
          type="button"
          onClick={() => mutate({ proactive: !isProactive }, `Proactive rotation ${isProactive ? "disabled" : "enabled"}`)}
          disabled={updating || isLocked || !isEnabled}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-[#202026] hover:bg-[#282832] border border-[#2e2e38] text-xs font-medium text-[#d4d4d8] hover:text-white transition cursor-pointer disabled:opacity-50"
        >
          <Clock3 className="h-3.5 w-3.5" /> Proactive: {isProactive ? "on" : "off"}
        </button>
        <button
          type="button"
          onClick={() => mutate({ autoHop: !isAutoHop }, `Auto-hop ${isAutoHop ? "disabled" : "enabled"}`)}
          disabled={updating || isLocked || !isEnabled}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-[#202026] hover:bg-[#282832] border border-[#2e2e38] text-xs font-medium text-[#d4d4d8] hover:text-white transition cursor-pointer disabled:opacity-50"
        >
          <Repeat className="h-3.5 w-3.5" /> Auto-hop: {isAutoHop ? "on" : "off"}
        </button>
      </div>

      <div className="text-[11px] text-[#71717a] font-mono space-y-0.5">
        <div>policy: {warpState.proactiveDetail}</div>
        {warpState.lastIp && <div>last egress: {warpState.lastIp}</div>}
        {warpState.lastError && <div className="text-rose-400">last error: {warpState.lastError}</div>}
        {isLocked && <div className="text-emerald-400">strict security mode disables and locks WARP egress</div>}
      </div>

      {notification && (
        <div
          className={`p-3 rounded-lg border flex items-center justify-between text-xs ${
            notification.type === "error"
              ? "bg-rose-950/40 border-rose-900/50 text-rose-300"
              : notification.type === "success"
                ? "bg-emerald-950/40 border-emerald-900/50 text-emerald-300"
                : "bg-blue-950/40 border-blue-900/50 text-blue-300"
          }`}
        >
          <span className="truncate">{notification.message}</span>
          <button
            type="button"
            onClick={() => setNotification(null)}
            className="ml-3 p-1 rounded-md hover:bg-white/10 transition"
            aria-label="Dismiss"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}
    </div>
  );
}
