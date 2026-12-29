const CHECK_INTERVAL_MS = 60_000;

export interface IZonedClock {
  date: string;
  minutes: number;
}

export function getZonedClock(now: Date, timeZone: string): IZonedClock {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(now);

  const value = (type: Intl.DateTimeFormatPartTypes): string =>
    parts.find((part) => part.type === type)?.value ?? "";

  const hour = Number(value("hour"));
  const minute = Number(value("minute"));

  return {
    date: `${value("year")}-${value("month")}-${value("day")}`,
    minutes: hour * 60 + minute,
  };
}

export function parseScheduleMinutes(time: string): number {
  const [hour, minute] = time.split(":").map(Number);
  return hour * 60 + minute;
}

/** True when today's scheduled time has passed and today has no finished run yet. */
export function isHirifyRunDue(
  now: Date,
  schedule: { time: string; timeZone: string },
  lastCompletedRunDate: string | undefined,
): boolean {
  const clock = getZonedClock(now, schedule.timeZone);
  if (lastCompletedRunDate === clock.date) {
    return false;
  }
  return clock.minutes >= parseScheduleMinutes(schedule.time);
}

export interface IHirifyScheduler {
  stop(): void;
}

export function startHirifyScheduler(
  check: () => Promise<void>,
  onError: (error: unknown) => void,
): IHirifyScheduler {
  let running = false;

  const tick = (): void => {
    if (running) {
      return;
    }
    running = true;
    check()
      .catch(onError)
      .finally(() => {
        running = false;
      });
  };

  tick();
  const timer = setInterval(tick, CHECK_INTERVAL_MS);

  return {
    stop(): void {
      clearInterval(timer);
    },
  };
}
