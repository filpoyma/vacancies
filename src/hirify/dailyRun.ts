import HirifyRun from "../models/HirifyRun.ts";
import { createLogger } from "../utils/logger.ts";
import { runHirifyDailyJob, type IHirifyJobDeps } from "./runDailyJob.ts";
import { getZonedClock, isHirifyRunDue } from "./scheduler.ts";

const log = createLogger("Hirify");

function isDuplicateKeyError(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    (error as { code: number }).code === 11000
  );
}

/** Runs the daily job once per calendar day in the schedule time zone. */
export async function runHirifyDailyJobIfDue(
  deps: IHirifyJobDeps,
  now: Date = new Date(),
): Promise<boolean> {
  const { schedule } = deps.config;
  const today = getZonedClock(now, schedule.timeZone).date;

  const finished = await HirifyRun.findOne({
    runDate: today,
    status: { $in: ["completed", "stopped"] },
  });
  if (!isHirifyRunDue(now, schedule, finished?.runDate)) {
    return false;
  }

  const staleBefore = new Date(now.getTime() - 3 * 60 * 60 * 1000);
  await HirifyRun.deleteMany({
    runDate: today,
    status: "running",
    startedAt: { $lt: staleBefore },
  });

  try {
    await HirifyRun.create({
      runDate: today,
      startedAt: now,
      dryRun: deps.config.dryRun,
      status: "running",
    });
  } catch (error: unknown) {
    if (isDuplicateKeyError(error)) {
      return false;
    }
    throw error;
  }

  log.info(`Daily Hirify run started for ${today}`);
  try {
    const summary = await runHirifyDailyJob(deps);
    await HirifyRun.updateOne(
      { runDate: today },
      {
        $set: {
          status: summary.stopReason === "Остановка приложения" ? "failed" : "completed",
          finishedAt: new Date(),
          found: summary.found,
          processed: summary.processed,
          applied: summary.applied,
          skipped: summary.skipped,
          error: summary.stopReason,
        },
      },
    );
    log.info(
      `Daily Hirify run finished: found=${summary.found} applied=${summary.applied} skipped=${summary.skipped}`,
    );
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : String(error);
    await HirifyRun.updateOne(
      { runDate: today },
      { $set: { status: "failed", finishedAt: new Date(), error: message } },
    );
    await HirifyRun.deleteOne({ runDate: today, status: "failed" });
    throw error;
  }

  return true;
}
