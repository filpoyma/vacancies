import HirifyRun from "../models/HirifyRun.ts";
import { createLogger } from "../utils/logger.ts";
import { runHirifyDailyJob, type IHirifyJobDeps } from "./runDailyJob.ts";
import { getDueHirifySlot } from "./scheduler.ts";

const log = createLogger("Hirify");

function isDuplicateKeyError(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    (error as { code: number }).code === 11000
  );
}

/** Runs the job once per scheduled slot in the schedule time zone. */
export async function runHirifyDailyJobIfDue(
  deps: IHirifyJobDeps,
  now: Date = new Date(),
): Promise<boolean> {
  const slotKey = getDueHirifySlot(now, deps.config.schedule);
  if (slotKey === undefined) {
    return false;
  }

  const finished = await HirifyRun.findOne({
    runDate: slotKey,
    status: { $in: ["completed", "stopped"] },
  });
  if (finished !== null) {
    return false;
  }

  const staleBefore = new Date(now.getTime() - 3 * 60 * 60 * 1000);
  await HirifyRun.deleteMany({
    runDate: slotKey,
    status: "running",
    startedAt: { $lt: staleBefore },
  });

  try {
    await HirifyRun.create({
      runDate: slotKey,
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

  log.info(`Hirify run started for ${slotKey}`);
  try {
    const summary = await runHirifyDailyJob(deps);
    await HirifyRun.updateOne(
      { runDate: slotKey },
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
      `Hirify run finished: found=${summary.found} applied=${summary.applied} skipped=${summary.skipped}`,
    );
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : String(error);
    await HirifyRun.updateOne(
      { runDate: slotKey },
      { $set: { status: "failed", finishedAt: new Date(), error: message } },
    );
    await HirifyRun.deleteOne({ runDate: slotKey, status: "failed" });
    throw error;
  }

  return true;
}
