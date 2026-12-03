import test from "node:test";
import assert from "node:assert/strict";
import {
  classifyUpstreamError,
  isTransientOverload,
  overloadBackoffMs,
  MAX_OVERLOAD_RETRIES,
} from "../src/daemon/triage";

test("classifyUpstreamError separates quota, overload, ip-flag and shape gate", () => {
  assert.equal(classifyUpstreamError(429, '{"error":{"message":"The inference service is overloaded"}}'), "overload");
  assert.equal(classifyUpstreamError(429, '{"error":{"type":"FreeUsageLimitError"}}'), "quota");
  assert.equal(classifyUpstreamError(429, "Rate limit exceeded"), "quota");
  assert.equal(classifyUpstreamError(403, "abusive traffic from this IP address"), "ip-flagged");
  assert.equal(classifyUpstreamError(403, '{"error":{"type":"FreeTierError"}}'), "shape-gate");
  assert.equal(classifyUpstreamError(500, "boom"), "other");
});

test("transient overload is retried in place with a bounded 800→4000 ms backoff", () => {
  assert.equal(isTransientOverload(429, "The inference service is overloaded. Please try again later."), true);
  assert.equal(isTransientOverload(429, "FreeUsageLimitError"), false);
  assert.equal(MAX_OVERLOAD_RETRIES, 8);
  assert.equal(overloadBackoffMs(0), 800);
  assert.equal(overloadBackoffMs(1), 1_600);
  assert.equal(overloadBackoffMs(2), 3_200);
  assert.equal(overloadBackoffMs(3), 4_000);
  assert.equal(overloadBackoffMs(20), 4_000);
});
