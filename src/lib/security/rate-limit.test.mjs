import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { checkRateLimit, resetRateLimitsForTest } from "./rate-limit.ts";

describe("rate limit helper", () => {
  it("allows requests within window and blocks excess", () => {
    resetRateLimitsForTest();
    const base = 1_700_000_000_000;

    assert.equal(checkRateLimit("u1:pin", 2, 10_000, base).allowed, true);
    assert.equal(checkRateLimit("u1:pin", 2, 10_000, base + 1000).allowed, true);

    const blocked = checkRateLimit("u1:pin", 2, 10_000, base + 2000);
    assert.equal(blocked.allowed, false);
    assert.ok(blocked.retryAfterSeconds >= 1);

    // Different key stays independent
    assert.equal(checkRateLimit("u2:pin", 2, 10_000, base + 2000).allowed, true);

    // Window expires
    assert.equal(checkRateLimit("u1:pin", 2, 10_000, base + 10_001).allowed, true);
  });
});
