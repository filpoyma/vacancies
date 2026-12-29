import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { getZonedClock, isHirifyRunDue } from "../src/hirify/scheduler.ts";

const schedule = { time: "10:00", timeZone: "Europe/Moscow" };

describe("hirify scheduler", () => {
  it("reads the clock in the schedule time zone", () => {
    // 07:30 UTC is 10:30 in Moscow (UTC+3)
    const clock = getZonedClock(new Date("2026-12-29T07:30:00Z"), "Europe/Moscow");
    assert.equal(clock.date, "2026-12-29");
    assert.equal(clock.minutes, 10 * 60 + 30);
  });

  it("is not due before the scheduled time", () => {
    assert.equal(
      isHirifyRunDue(new Date("2026-12-29T06:59:00Z"), schedule, undefined),
      false,
    );
  });

  it("is due after the scheduled time when today has no run", () => {
    assert.equal(
      isHirifyRunDue(new Date("2026-12-29T07:00:00Z"), schedule, "2026-12-28"),
      true,
    );
  });

  it("is not due twice on the same day", () => {
    assert.equal(
      isHirifyRunDue(new Date("2026-12-29T15:00:00Z"), schedule, "2026-12-29"),
      false,
    );
  });
});
