import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  isTelegramAutoApplyDue,
  TELEGRAM_AUTO_APPLY_MIN_INTERVAL_MS,
} from "../src/apply/telegramAutoApplyRateLimit.ts";

describe("isTelegramAutoApplyDue", () => {
  const now = new Date("2026-12-22T06:00:00.000Z");

  it("allows the first send", () => {
    assert.equal(isTelegramAutoApplyDue(undefined, now), true);
  });

  it("blocks a send inside the hourly window", () => {
    const lastSentAt = new Date(now.getTime() - 30 * 60 * 1000);
    assert.equal(isTelegramAutoApplyDue(lastSentAt, now), false);
  });

  it("allows a send after one hour", () => {
    const lastSentAt = new Date(
      now.getTime() - TELEGRAM_AUTO_APPLY_MIN_INTERVAL_MS,
    );
    assert.equal(isTelegramAutoApplyDue(lastSentAt, now), true);
  });
});
