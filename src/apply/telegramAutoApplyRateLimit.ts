import ApplyRateLimit from "../models/ApplyRateLimit.ts";

export const TELEGRAM_AUTO_APPLY_KEY = "telegram-auto-apply";
export const TELEGRAM_AUTO_APPLY_MIN_INTERVAL_MS = 60 * 60 * 1000;

function isDuplicateKeyError(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    (error as { code: number }).code === 11000
  );
}

export function isTelegramAutoApplyDue(
  lastSentAt: Date | undefined,
  now: Date,
  intervalMs = TELEGRAM_AUTO_APPLY_MIN_INTERVAL_MS,
): boolean {
  if (lastSentAt === undefined) {
    return true;
  }
  return now.getTime() - lastSentAt.getTime() >= intervalMs;
}

export async function isTelegramAutoApplyAllowed(
  now = new Date(),
): Promise<boolean> {
  const doc = await ApplyRateLimit.findOne({ key: TELEGRAM_AUTO_APPLY_KEY });
  return isTelegramAutoApplyDue(doc?.lastSentAt ?? undefined, now);
}

export async function getTelegramAutoApplyWaitMs(
  now = new Date(),
): Promise<number> {
  const doc = await ApplyRateLimit.findOne({ key: TELEGRAM_AUTO_APPLY_KEY });
  const lastSentAt = doc?.lastSentAt ?? undefined;
  if (isTelegramAutoApplyDue(lastSentAt, now) || lastSentAt === undefined) {
    return 0;
  }
  return Math.max(
    0,
    lastSentAt.getTime() + TELEGRAM_AUTO_APPLY_MIN_INTERVAL_MS - now.getTime(),
  );
}

async function tryUpdateExistingSlot(now: Date): Promise<boolean> {
  const cutoff = new Date(now.getTime() - TELEGRAM_AUTO_APPLY_MIN_INTERVAL_MS);
  const updated = await ApplyRateLimit.findOneAndUpdate(
    {
      key: TELEGRAM_AUTO_APPLY_KEY,
      $or: [
        { lastSentAt: { $exists: false } },
        { lastSentAt: null },
        { lastSentAt: { $lte: cutoff } },
      ],
    },
    { $set: { lastSentAt: now } },
    { new: true },
  );
  return updated !== null;
}

/** Atomically reserves the hourly Telegram auto-apply slot. */
export async function tryAcquireTelegramAutoApplySlot(
  now = new Date(),
): Promise<boolean> {
  if (await tryUpdateExistingSlot(now)) {
    return true;
  }

  try {
    await ApplyRateLimit.create({
      key: TELEGRAM_AUTO_APPLY_KEY,
      lastSentAt: now,
    });
    return true;
  } catch (error: unknown) {
    if (!isDuplicateKeyError(error)) {
      throw error;
    }
    return tryUpdateExistingSlot(now);
  }
}

export async function releaseTelegramAutoApplySlot(
  acquiredAt: Date,
): Promise<void> {
  await ApplyRateLimit.updateOne(
    { key: TELEGRAM_AUTO_APPLY_KEY, lastSentAt: acquiredAt },
    { $unset: { lastSentAt: 1 } },
  );
}
