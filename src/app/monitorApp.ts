import { config } from "../../config/config.ts";
import { hirifyConfig } from "../../config/hirify.ts";
import { loadEnv } from "../config/env.ts";
import { connectDatabase, disconnectDatabase } from "../database/connection.ts";
import { resolveNotificationTarget } from "../notifications/telegram.ts";
import {
  connectAuthorizedUser,
  createTelegramClient,
  disconnectTelegramClient,
} from "../telegram/client.ts";
import { startCollector } from "../telegram/collector.ts";
import { resolveForumTopicId } from "../telegram/forumTopics.ts";
import type { Unsubscribe } from "teleproto/client/updates/composer";
import { loadApplyAssets } from "../apply/loadApplyAssets.ts";
import { startApplyConfirmListener } from "../apply/startConfirmListener.ts";
import { createHirifyClient } from "../hirify/client.ts";
import { runHirifyDailyJobIfDue } from "../hirify/dailyRun.ts";
import { loadHirifyProfileAssets } from "../hirify/loadProfileAssets.ts";
import { createTelegramHirifyNotifier } from "../hirify/runDailyJob.ts";
import { startHirifyScheduler, type IHirifyScheduler } from "../hirify/scheduler.ts";
import { validateHirifyConfig } from "../hirify/validateConfig.ts";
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
    applyAssets = await loadApplyAssets(config.apply, config.ai?.aiEngineerPrompt);
    const applyLog = createLogger("Apply");
    applyLog.info("Apply assets loaded");
    applyLog.info("Telegram applications are prepared for manual send");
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
  let hirifyScheduler: IHirifyScheduler | undefined;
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

  const hirifyLog = createLogger("Hirify");
  if (!hirifyConfig.enabled) {
    hirifyLog.info("Hirify daily job disabled in config/hirify.ts");
  } else if (env.hirify.apiKey === undefined) {
    hirifyLog.warn("Hirify daily job skipped: HIRIFY_API_KEY is not set");
  } else if (!env.openRouter.enabled) {
    hirifyLog.warn("Hirify daily job skipped: OPENROUTER_API_KEY is required for scoring");
  } else {
    validateHirifyConfig(hirifyConfig);
    const hirifyTopicId =
      hirifyConfig.topicTitle === undefined
        ? undefined
        : await resolveForumTopicId(
            telegramClient,
            notificationTargetId,
            hirifyConfig.topicTitle,
          );
    const hirifyDeps = {
      config: hirifyConfig,
      client: createHirifyClient(env.hirify.apiKey),
      openRouter: env.openRouter,
      gmail: env.gmail,
      applySend: env.applySend,
      assets: await loadHirifyProfileAssets(hirifyConfig.profiles),
      notifier: createTelegramHirifyNotifier(
        telegramClient,
        notificationTargetId,
        hirifyTopicId,
      ),
      isActive: () => acceptingMessages && !shutdownController.isShuttingDown(),
    };
    hirifyScheduler = startHirifyScheduler(
      async () => {
        if (!acceptingMessages || shutdownController.isShuttingDown()) {
          return;
        }
        await runHirifyDailyJobIfDue(hirifyDeps);
      },
      (error) => hirifyLog.error("Hirify daily run failed", error),
    );
    hirifyLog.info(
      `Hirify scheduler running: ${hirifyConfig.schedule.times.join(", ")} ${hirifyConfig.schedule.timeZone}, dryRun=${hirifyConfig.dryRun}`,
    );
  }

  return {
    async shutdown(signal: string): Promise<void> {
      if (shutdownController.isShuttingDown()) {
        return;
      }
      shutdownController.beginShutdown();
      acceptingMessages = false;

      log.info(`Received ${signal}, shutting down...`);

      hirifyScheduler?.stop();
      stopCollector?.();
      stopApplyConfirm?.();
      await disconnectTelegramClient(telegramClient);
      await disconnectDatabase();

      log.info("Shutdown complete");
    },
  };
}
