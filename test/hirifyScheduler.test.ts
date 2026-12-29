import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  getDueHirifySlot,
  getZonedClock,
  isHirifyRunDue,
} from "../src/hirify/scheduler.ts";

const schedule = {
  times: ["07:00", "11:00", "18:00"],
  timeZone: "Europe/Moscow",
};

describe("hirify scheduler", () => {
  it("reads the clock in the schedule time zone", () => {
    // 07:30 UTC is 10:30 in Moscow (UTC+3)
    const clock = getZonedClock(new Date("2026-12-29T07:30:00Z"), "Europe/Moscow");
    assert.equal(clock.date, "2026-12-29");
    assert.equal(clock.minutes, 10 * 60 + 30);
  });

  it("is not due before the first scheduled time", () => {
    // 03:59 UTC is 06:59 in Moscow
    assert.equal(
      isHirifyRunDue(new Date("2026-12-29T03:59:00Z"), schedule, undefined),
      false,
    );
  });

  it("is due at 07:00 Moscow when that slot has no run", () => {
    // 04:00 UTC is 07:00 in Moscow
    assert.equal(
      getDueHirifySlot(new Date("2026-12-29T04:00:00Z"), schedule),
      "2026-12-29T07:00",
    );
    assert.equal(
      isHirifyRunDue(new Date("2026-12-29T04:00:00Z"), schedule, undefined),
      true,
    );
  });

  it("is not due again for the same slot", () => {
    assert.equal(
      isHirifyRunDue(
        new Date("2026-12-29T07:30:00Z"),
        schedule,
        "2026-12-29T07:00",
      ),
      false,
    );
  });

  it("is due again at the next slot", () => {
    // 08:00 UTC is 11:00 in Moscow
    assert.equal(
      getDueHirifySlot(new Date("2026-12-29T08:00:00Z"), schedule),
      "2026-12-29T11:00",
    );
    assert.equal(
      isHirifyRunDue(
        new Date("2026-12-29T08:00:00Z"),
        schedule,
        "2026-12-29T07:00",
      ),
      true,
    );
  });

  it("catches up only the latest missed slot", () => {
    // 09:00 UTC is 12:00 in Moscow: 07:00 and 11:00 have passed
    assert.equal(
      getDueHirifySlot(new Date("2026-12-29T09:00:00Z"), schedule),
      "2026-12-29T11:00",
    );
  });

  it("is due at 18:00 Moscow", () => {
    // 15:00 UTC is 18:00 in Moscow
    assert.equal(
      getDueHirifySlot(new Date("2026-12-29T15:00:00Z"), schedule),
      "2026-12-29T18:00",
    );
    assert.equal(
      isHirifyRunDue(
        new Date("2026-12-29T15:00:00Z"),
        schedule,
        "2026-12-29T11:00",
      ),
      true,
    );
  });
});
