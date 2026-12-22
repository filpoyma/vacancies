import { config } from "../../config/config.ts";
import { loadEnv } from "../config/env.ts";
import { connectDatabase, disconnectDatabase } from "../database/connection.ts";
import { resolveNotificationTarget } from "../notifications/telegram.ts";
import {
  connectAuthorizedUser,
  createTelegramClient,
  disconnectTelegramClient,
} from "../telegram/client.ts";
import { startCollector } from "../telegram/collector.ts";
import type { Unsubscribe } from "teleproto/client/updates/composer";
import { loadApplyAssets } from "../apply/loadApplyAssets.ts";
import { startApplyConfirmListener } from "../apply/startConfirmListener.ts";
import { startTelegramAutoApplyQueueWorker } from "../apply/telegramAutoApplyQueue.ts";
import { createVacancyAnalyzer } from "../vacancy/aiAnalyzer.ts";
import { handleRawMessage } from "../vacancy/handleRawMessage.ts";
import { createLogger } from "../utils/logger.ts";
import type { IShutdownController } from "./shutdown.ts";

const log = createLogger("App");

export interface IMonitorApplication {
  shutdown(signal: string): Promise<void>;
}

export async function startMonitorApplication(
  shutdownController: IShutdownController,
): Promise<IMonitorApplication> {
  const env = loadEnv();

  log.info("Starting Telegram Vacancy Monitor");
  log.info(
    `Config loaded: ${config.telegram.sources.length} source(s), minMatchScore=${config.filters.minMatchScore}`,
  );

  await connectDatabase(env.mongodbUri);

  const telegramClient = createTelegramClient(env);
  await connectAuthorizedUser(telegramClient);

  const me = await telegramClient.getMe();
  const accountLabel =
    me.username !== undefined && me.username !== ""
      ? `@${me.username}`
      : [me.firstName, me.lastName].filter(Boolean).join(" ") || "user";
  createLogger("Telegram").info(`Authorized as ${accountLabel}`);

  const notificationTargetId = await resolveNotificationTarget(
    telegramClient,
    config.notifications.targetTitle,
  );
  const notificationChatId = String(
    await telegramClient.getPeerId(notificationTargetId, true),
  );

  let applyAssets: Awaited<ReturnType<typeof loadApplyAssets>> | undefined;
  if (config.apply.enabled) {
    applyAssets = await loadApplyAssets(config.apply);
    const applyLog = createLogger("Apply");
    applyLog.info("Apply assets loaded");
    if (!env.applySend.telegramSendEnabled) {
      applyLog.warn("Telegram apply sending is disabled (TELEGRAM_SEND_ENABLE=false)");
    }
    if (!env.applySend.emailSendEnabled) {
      applyLog.warn("Email apply sending is disabled (EMAIL_SEND_ENABLE=false)");
    }
  } else {
    createLogger("Apply").info("Apply flow disabled in config");
  }

  const sourceLabelById = new Map(
    config.telegram.sources
      .filter((source) => source.id !== undefined && source.id.trim() !== "")
      .map((source) => [
        source.id!.trim(),
        source.name?.trim() || source.id!.trim(),
      ]),
  );

  const analyzer = createVacancyAnalyzer(
    config.filters,
    config.ai,
    env.openRouter,
    createLogger("AI"),
  );
  const parserLog = createLogger("Parser");

  const messageDeps = {
    analyzer,
    filterRoles: config.filters.roles,
    applyConfig: config.apply,
    applyAssets,
    gmail: env.gmail,
    applySend: env.applySend,
    openRouter: env.openRouter,
    candidateProfilePrompt: config.ai?.candidateProfilePrompt,
    notificationChatId,
    telegramClient,
    notificationTargetId,
    notificationTargetTitle: config.notifications.targetTitle,
    getSourceLabel(sourceId: string): string {
      return sourceLabelById.get(sourceId) ?? sourceId;
    },
  };

  let stopCollector: Unsubscribe | undefined;
  let stopApplyConfirm: Unsubscribe | undefined;
  let stopTelegramAutoApplyQueue: (() => void) | undefined;
  let acceptingMessages = true;

  stopCollector = await startCollector(
    telegramClient,
    config.telegram.sources,
    async (rawMessage) => {
      if (!acceptingMessages || shutdownController.isShuttingDown()) {
        return;
      }
      await handleRawMessage(rawMessage, parserLog, messageDeps);
    },
    createLogger("Collector"),
    {
      isActive: () => acceptingMessages && !shutdownController.isShuttingDown(),
    },
  );

  if (config.apply.enabled && applyAssets !== undefined) {
    stopTelegramAutoApplyQueue = await startTelegramAutoApplyQueueWorker({
      assets: applyAssets,
      telegramClient,
      notificationTarget: notificationTargetId,
      gmail: env.gmail,
      applySend: env.applySend,
      openRouter: env.openRouter,
      candidateProfilePrompt: config.ai?.candidateProfilePrompt,
      isActive: () => acceptingMessages && !shutdownController.isShuttingDown(),
    });

    stopApplyConfirm = startApplyConfirmListener(
      telegramClient,
      notificationTargetId,
      {
        confirmCommand: config.apply.confirmCommand,
        sendToCommand: config.apply.sendToCommand,
        notificationChatId,
        notificationTarget: notificationTargetId,
        assets: applyAssets,
        telegramClient,
        gmail: env.gmail,
        applySend: env.applySend,
        openRouter: env.openRouter,
        candidateProfilePrompt: config.ai?.candidateProfilePrompt,
      },
      {
        isActive: () => acceptingMessages && !shutdownController.isShuttingDown(),
      },
    );
  }

  log.info("Collector is running");

  return {
    async shutdown(signal: string): Promise<void> {
      if (shutdownController.isShuttingDown()) {
        return;
      }
      shutdownController.beginShutdown();
      acceptingMessages = false;

      log.info(`Received ${signal}, shutting down...`);

      stopCollector?.();
      stopApplyConfirm?.();
      stopTelegramAutoApplyQueue?.();
      await disconnectTelegramClient(telegramClient);
      await disconnectDatabase();

      log.info("Shutdown complete");
    },
  };
}
