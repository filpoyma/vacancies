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

export function hirifySlotKey(date: string, time: string): string {
  return `${date}T${time}`;
}

/**
 * Latest scheduled slot whose time has already passed today.
 * Earlier missed slots are skipped so a late start runs once, then waits.
 */
export function getDueHirifySlot(
  now: Date,
  schedule: { times: readonly string[]; timeZone: string },
): string | undefined {
  const clock = getZonedClock(now, schedule.timeZone);
  let latestTime: string | undefined;
  let latestMinutes = -1;

  for (const time of schedule.times) {
    const minutes = parseScheduleMinutes(time);
    if (clock.minutes >= minutes && minutes > latestMinutes) {
      latestTime = time;
      latestMinutes = minutes;
    }
  }

  if (latestTime === undefined) {
    return undefined;
  }
  return hirifySlotKey(clock.date, latestTime);
}

/** True when the latest due slot has not finished yet. */
export function isHirifyRunDue(
  now: Date,
  schedule: { times: readonly string[]; timeZone: string },
  lastCompletedSlotKey: string | undefined,
): boolean {
  const slotKey = getDueHirifySlot(now, schedule);
  return slotKey !== undefined && slotKey !== lastCompletedSlotKey;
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
