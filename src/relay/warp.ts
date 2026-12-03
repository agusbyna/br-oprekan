/**
 * WARP /64 hop egress for the OpenCode free lane.
 *
 * Ported from pi-bansos (`extensions/warp-hop.ts`, MIT) and layered onto the
 * daemon's relay egress. OpenCode meters its free tier per egress IP, so a busy
 * session reaches the wall long before the UTC reset. With WARP enabled the
 * daemon sends OpenCode traffic through a managed userspace WireGuard tunnel
 * (`wgcf` + `wireproxy` on `127.0.0.1:42901`), keeps the BoringSSL JA4 cipher
 * list, and rotates to a fresh /64 either proactively (turn budget / interval)
 * or reactively after a quota/ip-flag rejection.
 */
import { BANSOS_DIR } from "../daemon/state";
import { isRelayAllowed, type SecurityConfig } from "../security/policy";
import {
  DEFAULT_WARP_CONFIG,
  normalizeWarpConfig,
  type RelayState,
  type WarpConfig,
} from "./egress";
import {
  DEFAULT_MAX_HOPS,
  DEFAULT_WARP_PROXY_PORT,
  WarpHopEngine,
  tlsCustomFetch,
  type HopResult,
  type WarpStatus,
} from "./warp-hop";
import { ProactiveHopPolicy, proactiveHopSettingsFromEnv } from "./proactive-hop";

// OpenCode's edge keys on the TLS ClientHello JA4 cipher hash (BoringSSL/Bun
// order: 5b57614c22b0). Node's default OpenSSL order is refused even from a
// clean IP with valid headers/body, so the hop lane pins this list.
export const OPENCODE_CIPHER_LIST = [
  "TLS_AES_128_GCM_SHA256",
  "TLS_AES_256_GCM_SHA384",
  "TLS_CHACHA20_POLY1305_SHA256",
  "ECDHE-ECDSA-AES128-GCM-SHA256",
  "ECDHE-RSA-AES128-GCM-SHA256",
  "ECDHE-ECDSA-AES256-GCM-SHA384",
  "ECDHE-RSA-AES256-GCM-SHA384",
  "ECDHE-ECDSA-CHACHA20-POLY1305",
  "ECDHE-RSA-CHACHA20-POLY1305",
  "ECDHE-ECDSA-AES128-SHA",
  "ECDHE-RSA-AES128-SHA",
  "ECDHE-ECDSA-AES256-SHA",
  "ECDHE-RSA-AES256-SHA",
  "AES128-GCM-SHA256",
  "AES256-GCM-SHA384",
  "AES128-SHA",
  "AES256-SHA",
].join(":");

// Only the OpenCode lane is hopped; every other upstream keeps direct egress.
export const WARP_TARGET_ORIGINS = ["https://opencode.ai"];

const PROACTIVE_HOP_WAIT_MS = 20_000;
const AUTO_RECOVERY = process.env.BANSOS_WARP_AUTO !== "0";
const AUTO_SETUP = process.env.BANSOS_WARP_AUTO_SETUP !== "0";

export function isWarpTarget(url: string): boolean {
  try {
    return WARP_TARGET_ORIGINS.includes(new URL(url).origin);
  } catch {
    return false;
  }
}

export function warpSettingsFrom(state: RelayState): WarpConfig {
  return normalizeWarpConfig(state.warp) ?? { ...DEFAULT_WARP_CONFIG };
}

/** Strict mode is fail-closed: relay and WARP egress are both off there. */
export function isWarpAllowed(security: SecurityConfig): boolean {
  return isRelayAllowed(security);
}

export function isWarpActive(state: RelayState): boolean {
  const warp = warpSettingsFrom(state);
  return Boolean(warp.enabled || warp.proxyUrl);
}

export interface WarpControllerOptions {
  engine: WarpHopEngine;
  /** Live settings, re-read per request so a toggle applies without a restart. */
  settings: () => WarpConfig;
  log: (level: "info" | "warn" | "error", msg: string, meta?: Record<string, unknown>) => void;
  now?: () => number;
  /** Injected for tests; defaults to a JA4-preserving HTTPS fetch via the proxy. */
  fetchFn?: (url: string, init: RequestInit, proxyUrl: string) => Promise<Response>;
}

export interface WarpView extends WarpStatus {
  enabled: boolean;
  active: boolean;
  proactive: boolean;
  autoHop: boolean;
  maxHops: number;
  customProxy: boolean;
  proactiveDetail: string;
  proactiveReason?: string;
}

/**
 * Owns the managed WARP runtime and decides when an OpenCode request leaves
 * through it. One instance per daemon; the engine is lazy so a daemon with WARP
 * off never touches the network or the disk beyond the settings file.
 */
export class WarpController {
  readonly engine: WarpHopEngine;
  private readonly opts: WarpControllerOptions;
  private readonly policy: ProactiveHopPolicy;
  private autoActivated = false;
  private warmPromise: Promise<void> | null = null;
  private setupPromise: Promise<boolean> | null = null;
  private lastRecoveryError: string | null = null;

  constructor(opts: WarpControllerOptions) {
    this.opts = opts;
    this.engine = opts.engine;
    this.policy = new ProactiveHopPolicy(proactiveHopSettingsFromEnv());
  }

  private log(level: "info" | "warn" | "error", msg: string, meta?: Record<string, unknown>): void {
    this.opts.log(level, msg, meta);
  }

  get settings(): WarpConfig {
    return normalizeWarpConfig(this.opts.settings()) ?? { ...DEFAULT_WARP_CONFIG };
  }

  /** True when this daemon may send OpenCode traffic through the hop lane. */
  get active(): boolean {
    return Boolean(this.settings.enabled || this.settings.proxyUrl || this.autoActivated);
  }

  appliesTo(url: string): boolean {
    return this.active && isWarpTarget(url);
  }

  /** Proxy actually used for the next request (custom proxy wins). */
  private activeProxy(): string {
    return this.settings.proxyUrl || this.engine.proxyUrl;
  }

  private async fetchViaProxy(url: string, init: RequestInit): Promise<Response> {
    const proxyUrl = this.activeProxy();
    if (this.opts.fetchFn) return this.opts.fetchFn(url, init, proxyUrl);
    return tlsCustomFetch(url, init, {
      proxyUrl,
      ciphers: OPENCODE_CIPHER_LIST,
    });
  }

  /** Ensure the tunnel is up (installing binaries when WARP was turned on). */
  async ensureReady(): Promise<boolean> {
    const settings = this.settings;
    if (settings.proxyUrl) return true; // external proxy owns the tunnel
    if (!this.engine.hasBinaries()) return false;
    return this.engine.ensureStarted();
  }

  /**
   * Per-turn opening for the OpenCode lane: wait out a rotation already in
   * flight, then rotate ahead of the wall when the /64 has spent its share.
   */
  async prepare(): Promise<void> {
    const settings = this.settings;
    this.policy.configure({ enabled: settings.proactive !== false });
    if (settings.proxyUrl || !this.active) return;

    const inFlight = this.engine.pendingHop();
    if (inFlight) {
      await raceWithTimeout(inFlight, PROACTIVE_HOP_WAIT_MS);
      return;
    }
    this.policy.noteRequest();
    if (!this.proactiveAllowed()) return;

    const burnt = this.engine.currentBurnt() && !this.policy.isBackingOff();
    const decision = this.policy.decision();
    if (!decision.hop && !burnt) return;

    if (!this.engine.getStatus().running) {
      // Tunnel down: warm it in the background instead of stalling the turn
      // on a binary install.
      void this.warm();
      return;
    }
    this.log("info", "proactive WARP /64 rotation before turn", {
      reason: burnt ? "spent block" : decision.reason,
      detail: burnt ? "this /64 already hit the free wall today" : decision.detail,
    });
    const hop = await this.hopTracked({ force: burnt });
    if (hop.ok && !hop.samePrefix) {
      this.autoActivated = true;
    } else {
      this.policy.noteHopFailure();
      this.log("warn", "proactive WARP hop failed", {
        error: hop.error ?? "tunnel came back on the same or a spent /64",
      });
    }
  }

  private proactiveAllowed(): boolean {
    const settings = this.settings;
    return (
      AUTO_RECOVERY &&
      this.policy.getSettings().enabled &&
      settings.autoHop !== false &&
      settings.proactive !== false &&
      !settings.proxyUrl &&
      (this.engine.hasBinaries() || AUTO_SETUP)
    );
  }

  /**
   * Start the tunnel (installing binaries if needed) and rotate to a fresh
   * /64 in the background, so the first turn leaves from a clean block.
   */
  private warm(): Promise<void> {
    if (this.warmPromise) return this.warmPromise;
    if (
      this.engine.getStatus().running &&
      !this.policy.decision().hop &&
      !this.engine.currentBurnt()
    ) {
      return Promise.resolve();
    }
    this.warmPromise = (async () => {
      try {
        if (!this.engine.hasBinaries()) {
          this.log("info", "WARP proactive warm-up: installing binaries");
          if (!(await this.ensureBinaries())) return;
        }
        if (!(await this.engine.ensureStarted())) {
          this.log("warn", "WARP proactive warm-up: tunnel unavailable, staying direct", {
            error: this.engine.getStatus().lastError,
          });
          return;
        }
        this.autoActivated = true;
        const burnt = this.engine.currentBurnt() && !this.policy.isBackingOff();
        const decision = this.policy.decision();
        if (!decision.hop && !burnt) return;
        this.log("info", "WARP proactive warm-up: rotating /64", {
          reason: burnt ? "spent block" : decision.reason,
        });
        const hop = await this.hopTracked({ force: burnt });
        if (!hop.ok || hop.samePrefix) {
          this.policy.noteHopFailure();
          this.log("warn", "WARP proactive warm-up hop failed", {
            error: hop.error ?? "tunnel came back on the same or a spent /64",
          });
        }
      } catch (e) {
        this.log("warn", "WARP proactive warm-up failed", { error: String(e) });
      } finally {
        this.warmPromise = null;
      }
    })();
    return this.warmPromise;
  }

  private async ensureBinaries(): Promise<boolean> {
    if (this.engine.hasBinaries()) return true;
    if (!AUTO_SETUP) return false;
    if (!this.setupPromise) {
      this.setupPromise = (async () => {
        try {
          this.log("info", "WARP binaries missing — installing for automatic recovery");
          await this.engine.setupBinaries((msg) => this.log("info", msg));
          return this.engine.hasBinaries();
        } catch (e) {
          this.log("warn", "automatic WARP binary install failed", { error: String(e) });
          return false;
        } finally {
          this.setupPromise = null;
        }
      })();
    }
    return this.setupPromise;
  }

  private async hopTracked(opts: { force?: boolean; burnCurrent?: boolean } = {}): Promise<HopResult> {
    const res = await this.engine.hop(opts);
    if (res.ok && !res.samePrefix) this.policy.noteHop();
    return res;
  }

  /** One request through the hop lane. */
  fetch(url: string, init: RequestInit): Promise<Response> {
    return this.fetchViaProxy(url, init);
  }

  /**
   * Reactive recovery for an OpenCode lane rejection: rotate the /64 and let
   * the caller replay the turn once. Only quota (429) walls spend the block;
   * an ip-flag may be egress-wide, so it is not marked burnt.
   */
  async recover(kind: "quota" | "ip-flagged", status: number): Promise<boolean> {
    const settings = this.settings;
    if (!AUTO_RECOVERY || settings.autoHop === false || settings.proxyUrl) return false;
    if (!(await this.ensureBinaries())) {
      this.log("warn", "automatic WARP hop unavailable (binaries missing)", { status, kind });
      return false;
    }
    if (!(await this.engine.ensureStarted())) {
      this.log("warn", "automatic WARP hop unavailable (tunnel down)", {
        status,
        kind,
        error: this.engine.getStatus().lastError,
      });
      return false;
    }
    this.log("info", "OpenCode limit hit — rotating WARP /64", { status, kind });
    this.autoActivated = true;
    const hop = await this.hopTracked({ force: true, burnCurrent: kind === "quota" });
    if (hop.ok && !hop.samePrefix) {
      this.lastRecoveryError = null;
      return true;
    }
    this.lastRecoveryError = hop.error ?? "tunnel came back on the same or a spent /64";
    this.policy.noteHopFailure();
    this.log("warn", "automatic WARP hop did not yield a fresh /64", {
      status,
      kind,
      error: this.lastRecoveryError,
      samePrefix: hop.samePrefix,
    });
    return false;
  }

  /** Manual `bansos warp hop` / dashboard button. */
  async hop(): Promise<HopResult> {
    if (!(await this.engine.ensureStarted())) {
      return { ok: false, error: this.engine.getStatus().lastError ?? "tunnel unavailable" };
    }
    this.autoActivated = true;
    return this.hopTracked({ force: true });
  }

  async setupBinaries(onProgress?: (msg: string) => void): Promise<{ wgcfPath: string; wireproxyPath: string }> {
    return this.engine.setupBinaries(onProgress);
  }

  async stop(): Promise<void> {
    await this.engine.stop();
  }

  view(): WarpView {
    const settings = this.settings;
    // keep the live summary in step with a dashboard/env toggle
    this.policy.configure({ enabled: settings.proactive !== false });
    const status = this.engine.getStatus();
    const policy = this.policy.decision();
    return {
      ...status,
      enabled: Boolean(settings.enabled),
      active: this.active,
      proactive: settings.proactive !== false,
      autoHop: settings.autoHop !== false,
      maxHops: settings.maxHops ?? DEFAULT_MAX_HOPS,
      customProxy: Boolean(settings.proxyUrl),
      proactiveDetail: this.policy.summary(),
      lastError: status.lastError ?? this.lastRecoveryError,
      proactiveReason: policy.reason,
    };
  }
}

function raceWithTimeout(pending: Promise<unknown>, ms: number): Promise<void> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const deadline = new Promise<void>((resolve) => {
    timer = setTimeout(resolve, ms);
  });
  return Promise.race([
    pending.then(
      () => undefined,
      () => undefined,
    ),
    deadline,
  ]).then(() => {
    if (timer) clearTimeout(timer);
  });
}

let sharedController: WarpController | null = null;

/** Daemon-wide WARP controller; created on first use and reused after that. */
export function getWarpController(
  log: (level: "info" | "warn" | "error", msg: string, meta?: Record<string, unknown>) => void,
  settings: () => WarpConfig,
): WarpController {
  if (sharedController) return sharedController;
  const engine = new WarpHopEngine({
    dataDir: process.env.BANSOS_WARP_DIR || `${BANSOS_DIR}/warp`,
    proxyPort: Number(process.env.WARP_PROXY_PORT) > 0 ? Number(process.env.WARP_PROXY_PORT) : DEFAULT_WARP_PROXY_PORT,
    onLog: (level, msg, meta) => log(level, `warp: ${msg}`, meta),
  });
  sharedController = new WarpController({ engine, settings, log });
  return sharedController;
}

/** Test hook: drop the daemon singleton so the next getWarpController rebuilds. */
export function resetWarpController(): void {
  sharedController = null;
}
