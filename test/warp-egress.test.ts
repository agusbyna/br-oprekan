import test from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { RuntimeCatalog } from "../src/daemon/catalog";
import { createServer } from "../src/daemon/server";
import { RateLimiter } from "../src/daemon/rate-limit";
import { loadRelayState, saveRelayState, normalizeWarpConfig } from "../src/relay/egress";
import { isWarpTarget, warpSettingsFrom, WarpController } from "../src/relay/warp";
import { WarpHopEngine, type HopResult, type WarpStatus } from "../src/relay/warp-hop";
import { normalizeSecurityConfig } from "../src/security/policy";
import type { Logger } from "../src/logger";
import type { ModelDef, Upstream } from "../src/upstreams/types";

function logger(): Logger {
  return {
    info: () => {},
    debug: () => {},
    warn: () => {},
    error: () => {},
    child: () => logger(),
  } as unknown as Logger;
}

function md(partial: Partial<ModelDef> & { id: string; source: ModelDef["source"] }): ModelDef {
  return {
    id: partial.id,
    name: partial.id,
    source: partial.source,
    reasoning: partial.reasoning ?? false,
    contextWindow: partial.contextWindow ?? 100_000,
    maxTokens: partial.maxTokens ?? 8_192,
    input: partial.input ?? ["text"],
    compat: partial.compat ?? { supportsReasoningEffort: false, supportsDeveloperRole: false },
    cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 },
    ...(partial.supportsTools !== undefined ? { supportsTools: partial.supportsTools } : {}),
  };
}

const upstream = (id: string, chatUrl: string): Upstream => ({
  id,
  kind: "remote-keyless",
  relayAllowed: true,
  chatUrl,
  async fetchCatalog() {
    return null;
  },
  requestHeaders() {
    return {};
  },
});

interface StubEngine {
  engine: WarpHopEngine;
  hops: Array<{ force?: boolean; burnCurrent?: boolean }>;
  hopResult: HopResult;
  running: boolean;
  burnt: boolean;
  started: number;
}

function stubEngine(overrides: Partial<StubEngine> = {}): StubEngine {
  const state = {
    hops: [] as Array<{ force?: boolean; burnCurrent?: boolean }>,
    hopResult: { ok: true, ip: "2606:4700:110:2::1", samePrefix: false } as HopResult,
    running: true,
    burnt: false,
    started: 0,
    ...overrides,
  };
  const engine = {
    proxyUrl: "http://127.0.0.1:42901",
    hasBinaries: () => true,
    ensureStarted: async () => {
      state.started++;
      state.running = true;
      return true;
    },
    hop: async (opts: { force?: boolean; burnCurrent?: boolean } = {}) => {
      state.hops.push(opts);
      return state.hopResult;
    },
    pendingHop: () => null,
    currentBurnt: () => state.burnt,
    getStatus: () =>
      ({
        installed: true,
        running: state.running,
        pid: null,
        startedAt: null,
        proxyUrl: "http://127.0.0.1:42901",
        hops: state.hops.length,
        lastHopAt: null,
        lastIp: state.hops.length ? state.hopResult.ip ?? null : "2606:4700:110:1::1",
        lastError: null,
        dataDir: "/tmp/warp",
      }) as WarpStatus,
    stop: async () => {},
    setupBinaries: async () => ({ wgcfPath: "wgcf", wireproxyPath: "wireproxy" }),
  } as unknown as WarpHopEngine;
  return Object.assign(state, { engine });
}

test("warp settings normalize into relay state and only the OpenCode origin is hopped", () => {
  assert.deepEqual(normalizeWarpConfig({ enabled: true, proactive: false, maxHops: 3 }), {
    enabled: true,
    autoHop: true,
    proactive: false,
    maxHops: 3,
  });
  assert.equal(normalizeWarpConfig(null), undefined);

  saveRelayState({ enabled: false, url: "", relays: [], warp: { enabled: true, proactive: false } });
  const state = loadRelayState();
  assert.equal(warpSettingsFrom(state).enabled, true);
  assert.equal(warpSettingsFrom(state).proactive, false);

  assert.equal(isWarpTarget("https://opencode.ai/inference/openai/v1/chat/completions"), true);
  assert.equal(isWarpTarget("https://api.kilo.ai/api/gateway/chat/completions"), false);
  saveRelayState({ enabled: false, url: "", relays: [] });
});

test("WarpController only applies to the OpenCode lane and uses the custom proxy", async () => {
  const stub = stubEngine();
  let proxyUsed = "";
  const ctrl = new WarpController({
    engine: stub.engine,
    settings: () => ({ enabled: true, proxyUrl: "http://127.0.0.1:9999" }),
    log: () => {},
    fetchFn: async (_url, _init, proxy) => {
      proxyUsed = proxy;
      return new Response("ok");
    },
  });
  assert.equal(ctrl.appliesTo("https://opencode.ai/inference/v1"), true);
  assert.equal(ctrl.appliesTo("https://api.llm7.io/v1/chat/completions"), false);
  assert.equal(await ctrl.ensureReady(), true);
  await ctrl.fetch("https://opencode.ai/inference/v1", { method: "POST" });
  assert.equal(proxyUsed, "http://127.0.0.1:9999");
  // with a custom proxy the engine must not be started or hopped
  assert.equal(stub.started, 0);
  assert.equal(stub.hops.length, 0);
});

test("WarpController rotates proactively on a fresh run and recovers reactively after quota", async () => {
  const stub = stubEngine();
  const ctrl = new WarpController({
    engine: stub.engine,
    settings: () => ({ enabled: true, proactive: true, autoHop: true, maxHops: 2 }),
    log: () => {},
    fetchFn: async () => new Response("ok"),
  });

  // first turn of the process: the persisted /64 is stale → one hop
  await ctrl.prepare();
  assert.equal(stub.hops.length, 1);
  assert.equal(stub.hops[0]?.force, false);

  // reactive quota wall: force + burn the spent block, fresh /64 → recovered
  stub.hopResult = { ok: true, ip: "2606:4700:110:3::1", samePrefix: false };
  assert.equal(await ctrl.recover("quota", 429), true);
  assert.equal(stub.hops.at(-1)?.force, true);
  assert.equal(stub.hops.at(-1)?.burnCurrent, true);

  // an ip-flag hop must not mark the block spent
  stub.hopResult = { ok: true, ip: "2606:4700:110:4::1", samePrefix: false };
  assert.equal(await ctrl.recover("ip-flagged", 403), true);
  assert.equal(stub.hops.at(-1)?.burnCurrent, false);

  // a hop that lands on the same /64 is not a recovery
  stub.hopResult = { ok: true, ip: "2606:4700:110:4::2", samePrefix: true };
  assert.equal(await ctrl.recover("quota", 429), false);
});

test("WARP is disabled and locked in strict security mode", async () => {
  const stub = stubEngine();
  const ctrl = new WarpController({
    engine: stub.engine,
    settings: () => ({ enabled: true }),
    log: () => {},
    fetchFn: async () => new Response("ok"),
  });
  const security = normalizeSecurityConfig({ mode: "strict", allowedUpstreams: ["zen"] });
  const log = logger();
  const catalog = new RuntimeCatalog([upstream("zen", "http://127.0.0.1:1")], log, security);
  catalog.seed([md({ id: "big-pickle", source: "zen" })]);
  const server = createServer({
    catalog,
    rateLimiter: new RateLimiter({ limit: 1_000, windowMs: 60_000 }),
    port: 0,
    log,
    startedAt: Date.now(),
    security,
    warp: ctrl,
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address() as { port: number };
  const baseUrl = `http://127.0.0.1:${port}`;
  try {
    const status = (await (await fetch(`${baseUrl}/bansos/warp`)).json()) as {
      enabled: boolean;
      locked: boolean;
      securityMode: string;
    };
    assert.equal(status.locked, true);
    assert.equal(status.enabled, false);

    const mutate = await fetch(`${baseUrl}/bansos/warp`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ enabled: true }),
    });
    assert.equal(mutate.status, 403);

    const health = (await (await fetch(`${baseUrl}/healthz`)).json()) as {
      warp: { enabled: boolean; active: boolean; running: boolean };
    };
    assert.deepEqual(health.warp, { enabled: false, active: false, running: true });
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});

test("POST /bansos/warp toggles and exposes the engine status", async () => {
  const stub = stubEngine();
  const ctrl = new WarpController({
    engine: stub.engine,
    settings: () => warpSettingsFrom(loadRelayState()),
    log: () => {},
    fetchFn: async () => new Response("ok"),
  });
  const log = logger();
  const security = normalizeSecurityConfig({});
  const catalog = new RuntimeCatalog([upstream("zen", "http://127.0.0.1:1")], log, security);
  catalog.seed([md({ id: "big-pickle", source: "zen" })]);
  const server = createServer({
    catalog,
    rateLimiter: new RateLimiter({ limit: 1_000, windowMs: 60_000 }),
    port: 0,
    log,
    startedAt: Date.now(),
    security,
    warp: ctrl,
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address() as { port: number };
  const baseUrl = `http://127.0.0.1:${port}`;
  try {
    const enabled = await fetch(`${baseUrl}/bansos/warp`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ enabled: true, proactive: false }),
    });
    assert.equal(enabled.status, 200);
    const view = (await enabled.json()) as { enabled: boolean; proactive: boolean; installed: boolean };
    assert.equal(view.enabled, true);
    assert.equal(view.proactive, false);
    assert.equal(view.installed, true);

    const bad = await fetch(`${baseUrl}/bansos/warp`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ proxyUrl: "not a url" }),
    });
    assert.equal(bad.status, 400);
  } finally {
    saveRelayState({ enabled: false, url: "", relays: [] });
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});
