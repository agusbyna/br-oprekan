import test from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { RuntimeCatalog } from "../src/daemon/catalog";
import { createServer } from "../src/daemon/server";
import { RateLimiter } from "../src/daemon/rate-limit";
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

const model: ModelDef = {
  id: "deepseek-v4.1-flash-free",
  name: "DeepSeek",
  source: "zen",
  reasoning: false,
  contextWindow: 100_000,
  maxTokens: 8_192,
  input: ["text"],
  compat: { supportsReasoningEffort: false, supportsDeveloperRole: false },
  cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 },
};

const upstream = (chatUrl: string): Upstream => ({
  id: "zen",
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

test("a transient 429 overloaded is retried in place instead of cooling the model down", async () => {
  let hits = 0;
  const provider = http.createServer((_req, res) => {
    hits++;
    if (hits === 1) {
      res.writeHead(429, { "content-type": "application/json" });
      res.end(
        JSON.stringify({
          error: { message: "The inference service is overloaded. Please try again later." },
        }),
      );
      return;
    }
    res.writeHead(200, { "content-type": "application/json" });
    res.end(
      JSON.stringify({
        id: "chatcmpl-1",
        object: "chat.completion",
        model: model.id,
        choices: [{ index: 0, message: { role: "assistant", content: "hello" }, finish_reason: "stop" }],
      }),
    );
  });
  await new Promise<void>((resolve) => provider.listen(0, "127.0.0.1", resolve));
  const { port } = provider.address() as { port: number };

  const log = logger();
  const security = normalizeSecurityConfig({});
  const catalog = new RuntimeCatalog([upstream(`http://127.0.0.1:${port}/v1/chat/completions`)], log, security);
  catalog.seed([model]);
  const server = createServer({
    catalog,
    rateLimiter: new RateLimiter({ limit: 1_000, windowMs: 60_000 }),
    port: 0,
    log,
    startedAt: Date.now(),
    security,
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port: daemonPort } = server.address() as { port: number };

  try {
    const res = await fetch(`http://127.0.0.1:${daemonPort}/v1/chat/completions`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ model: model.id, messages: [{ role: "user", content: "hi" }] }),
    });
    assert.equal(res.status, 200);
    assert.equal(hits, 2);
    const json = (await res.json()) as { choices: Array<{ message: { content: string } }> };
    assert.equal(json.choices[0]?.message.content, "hello");
    // the retry succeeded: the model never got a quota cooldown
    assert.equal(catalog.isCoolingDown(model.id), false);
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    await new Promise<void>((resolve) => provider.close(() => resolve()));
  }
});

test("a quota 429 still cools the model down and fails over", async () => {
  let quotaHits = 0;
  const provider = http.createServer((_req, res) => {
    quotaHits++;
    res.writeHead(429, { "content-type": "application/json" });
    res.end(JSON.stringify({ error: { type: "FreeUsageLimitError", message: "Rate limit exceeded" } }));
  });
  await new Promise<void>((resolve) => provider.listen(0, "127.0.0.1", resolve));
  const { port } = provider.address() as { port: number };

  const log = logger();
  const security = normalizeSecurityConfig({});
  const catalog = new RuntimeCatalog([upstream(`http://127.0.0.1:${port}/v1/chat/completions`)], log, security);
  catalog.seed([model]);
  const server = createServer({
    catalog,
    rateLimiter: new RateLimiter({ limit: 1_000, windowMs: 60_000 }),
    port: 0,
    log,
    startedAt: Date.now(),
    security,
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port: daemonPort } = server.address() as { port: number };

  try {
    const res = await fetch(`http://127.0.0.1:${daemonPort}/v1/chat/completions`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ model: model.id, messages: [{ role: "user", content: "hi" }] }),
    });
    assert.equal(res.status, 429);
    // quota is not retried in place: one request, then the model is parked
    assert.equal(quotaHits, 1);
    assert.equal(catalog.isCoolingDown(model.id), true);
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    await new Promise<void>((resolve) => provider.close(() => resolve()));
  }
});
