import type { TelegramClient } from "teleproto";
import type { EntityLike } from "teleproto/define";
import type { IApplySendEnv, IGmailEnv, IOpenRouterEnv } from "../config/env.ts";
import { createLogger } from "../utils/logger.ts";
import { executePendingApplication } from "./executePendingApplication.ts";
import {
  claimOldestQueuedTelegramAutoApply,
  hasQueuedTelegramAutoApply,
  requeueStuckTelegramAutoApplies,
} from "./pendingApplicationStore.ts";
import {
  getTelegramAutoApplyWaitMs,
  releaseTelegramAutoApplySlot,
  tryAcquireTelegramAutoApplySlot,
} from "./telegramAutoApplyRateLimit.ts";
import type { IResolvedApplyAssets } from "./types.ts";

const log = createLogger("Apply");

export interface ITelegramAutoApplyQueueDeps {
  assets: IResolvedApplyAssets;
  telegramClient: TelegramClient;
  notificationTarget: EntityLike;
  gmail: IGmailEnv;
  applySend: IApplySendEnv;
  openRouter: IOpenRouterEnv;
  candidateProfilePrompt?: string;
  isActive?: () => boolean;
}

type TQueueProcessResult = "idle" | "waiting" | "processed";

let activeDeps: ITelegramAutoApplyQueueDeps | undefined;
let timer: ReturnType<typeof setTimeout> | undefined;
let running = false;
let kickRequested = false;

function clearTimer(): void {
  if (timer !== undefined) {
    clearTimeout(timer);
    timer = undefined;
  }
}

function schedule(delayMs: number): void {
  clearTimer();
  timer = setTimeout(() => {
    timer = undefined;
    void kickTelegramAutoApplyQueue();
  }, delayMs);
}

async function processOneQueuedTelegramAutoApply(
  deps: ITelegramAutoApplyQueueDeps,
): Promise<TQueueProcessResult> {
  if (!deps.applySend.telegramSendEnabled) {
    return "idle";
  }

  if (!(await hasQueuedTelegramAutoApply())) {
    return "idle";
  }

  const waitMs = await getTelegramAutoApplyWaitMs();
  if (waitMs > 0) {
    return "waiting";
  }

  const acquiredAt = new Date();
  const acquired = await tryAcquireTelegramAutoApplySlot(acquiredAt);
  if (!acquired) {
    return "waiting";
  }

  const claimed = await claimOldestQueuedTelegramAutoApply();
  if (claimed === null) {
    await releaseTelegramAutoApplySlot(acquiredAt);
    return "processed";
  }

  try {
    await executePendingApplication(
      claimed,
      deps.assets,
      deps.telegramClient,
      deps.gmail,
      deps.applySend,
      deps.openRouter,
      deps.candidateProfilePrompt,
    );
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : String(error);
    await releaseTelegramAutoApplySlot(acquiredAt);
    log.error("Queued Telegram auto-apply failed", error);
    await deps.telegramClient.sendMessage(deps.notificationTarget, {
      message: `Автоотклик не удался: ${message}\nОтветьте /send на это сообщение для повторной отправки.`,
      replyTo: claimed.draftMessageId,
      linkPreview: false,
    });
    return "processed";
  }

  try {
    await deps.telegramClient.sendMessage(deps.notificationTarget, {
      message: `Автоотклик: отправлено ${claimed.recipient}`,
      replyTo: claimed.draftMessageId,
      linkPreview: false,
    });
  } catch (error: unknown) {
    log.error("Failed to confirm queued Telegram auto-apply in chat", error);
  }

  log.info(`Queued Telegram auto-apply sent to ${claimed.recipient}`);
  return "processed";
}

export async function kickTelegramAutoApplyQueue(): Promise<void> {
  const deps = activeDeps;
  if (deps === undefined) {
    return;
  }
  if (deps.isActive !== undefined && !deps.isActive()) {
    return;
  }
  if (running) {
    kickRequested = true;
    return;
  }

  running = true;
  try {
    while (true) {
      if (deps.isActive !== undefined && !deps.isActive()) {
        return;
      }

      const result = await processOneQueuedTelegramAutoApply(deps);
      if (result === "processed") {
        continue;
      }
      if (result === "waiting") {
        const waitMs = await getTelegramAutoApplyWaitMs();
        schedule(Math.max(waitMs, 1000));
        return;
      }
      return;
    }
  } catch (error: unknown) {
    log.error("Telegram auto-apply queue worker failed", error);
    schedule(60_000);
  } finally {
    running = false;
    if (kickRequested) {
      kickRequested = false;
      void kickTelegramAutoApplyQueue();
    }
  }
}

export async function startTelegramAutoApplyQueueWorker(
  deps: ITelegramAutoApplyQueueDeps,
): Promise<() => void> {
  activeDeps = deps;
  const requeued = await requeueStuckTelegramAutoApplies();
  if (requeued > 0) {
    log.warn(`Requeued ${requeued} interrupted Telegram auto-apply item(s)`);
  }
  log.info("Telegram auto-apply queue worker running");
  void kickTelegramAutoApplyQueue();

  return () => {
    activeDeps = undefined;
    kickRequested = false;
    clearTimer();
  };
}

export async function enqueueTelegramAutoApply(
  createQueued: () => Promise<unknown>,
): Promise<void> {
  await createQueued();
  void kickTelegramAutoApplyQueue();
}
