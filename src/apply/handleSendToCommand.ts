import type { TelegramClient } from "teleproto";
import type { EntityLike } from "teleproto/define";
import type { IApplySendEnv, IGmailEnv, IOpenRouterEnv } from "../config/env.ts";
import { assertApplyChannelSendEnabled } from "./sendApplyForVacancy.ts";
import { createLogger } from "../utils/logger.ts";
import { extractApplyTargetFromText } from "./extractApplyTarget.ts";
import { fetchNotificationReplyContext } from "./notificationReplyContext.ts";
import type { IParsedSendToCommand } from "./parseSendToCommand.ts";
import { prepareTelegramManualApply } from "./prepareTelegramManualApply.ts";
import { sendApplyForVacancy } from "./sendApplyForVacancy.ts";
import type { IResolvedApplyAssets } from "./types.ts";

const log = createLogger("Apply");

export interface ISendToCommandDeps {
  notificationChatId: string;
  notificationTarget: EntityLike;
  assets: IResolvedApplyAssets;
  telegramClient: TelegramClient;
  gmail: IGmailEnv;
  applySend: IApplySendEnv;
  openRouter: IOpenRouterEnv;
  candidateProfilePrompt?: string;
}

async function replyStatus(
  client: TelegramClient,
  target: EntityLike,
  replyToMsgId: number | undefined,
  text: string,
): Promise<void> {
  await client.sendMessage(target, {
    message: text,
    ...(replyToMsgId === undefined ? {} : { replyTo: replyToMsgId }),
    linkPreview: false,
  });
}

export async function handleSendToCommand(
  command: IParsedSendToCommand,
  replyToMsgId: number | undefined,
  deps: ISendToCommandDeps,
): Promise<void> {
  let recipient = command.recipient;
  let vacancyTitle: string | undefined;
  let vacancyUrl: string | undefined;
  let vacancyDescription: string | undefined;

  if (command.channel === "email" && command.recipient === "") {
    if (replyToMsgId === undefined) {
      await replyStatus(
        deps.telegramClient,
        deps.notificationTarget,
        undefined,
        "Для /sendto email ответьте на сообщение с вакансией",
      );
      return;
    }

    const context = await fetchNotificationReplyContext(
      deps.telegramClient,
      deps.notificationTarget,
      deps.notificationChatId,
      replyToMsgId,
    );

    if (context === undefined) {
      await replyStatus(
        deps.telegramClient,
        deps.notificationTarget,
        replyToMsgId,
        "Не удалось прочитать сообщение с вакансией",
      );
      return;
    }

    const target = extractApplyTargetFromText(context.messageText);
    if (target === undefined || target.channel !== "email") {
      await replyStatus(
        deps.telegramClient,
        deps.notificationTarget,
        replyToMsgId,
        "В этом сообщении нет email для отклика",
      );
      return;
    }

    recipient = target.recipient;
    vacancyTitle = context.vacancyTitle;
    vacancyUrl = context.vacancyUrl;
    vacancyDescription = context.messageText;
  } else if (replyToMsgId !== undefined) {
    const context = await fetchNotificationReplyContext(
      deps.telegramClient,
      deps.notificationTarget,
      deps.notificationChatId,
      replyToMsgId,
    );
    vacancyTitle = context?.vacancyTitle;
    vacancyUrl = context?.vacancyUrl;
    vacancyDescription = context?.messageText;
  }

  if (command.channel === "email" && !deps.gmail.enabled) {
    await replyStatus(
      deps.telegramClient,
      deps.notificationTarget,
      replyToMsgId,
      "Gmail SMTP не настроен (GMAIL_APP_PASSWORD)",
    );
    return;
  }

  if (command.channel === "telegram") {
    if (replyToMsgId === undefined) {
      await replyStatus(
        deps.telegramClient,
        deps.notificationTarget,
        undefined,
        "Для Telegram ответьте на сообщение с вакансией — бот соберёт текст и резюме, отправите сами",
      );
      return;
    }

    try {
      await prepareTelegramManualApply({
        telegramClient: deps.telegramClient,
        notificationTarget: deps.notificationTarget,
        replyToMessageId: replyToMsgId,
        recipient,
        profile: command.profile,
        vacancyTitle,
        vacancyUrl,
        vacancyDescription,
        assets: deps.assets,
        openRouter: deps.openRouter,
        candidateProfilePrompt: deps.candidateProfilePrompt,
      });
      log.info(`Telegram apply pack prepared for ${recipient} (${command.profile})`);
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : String(error);
      log.error("Telegram apply pack failed", error);
      await replyStatus(
        deps.telegramClient,
        deps.notificationTarget,
        replyToMsgId,
        `Ошибка: ${message}`,
      );
    }
    return;
  }

  try {
    assertApplyChannelSendEnabled(command.channel, deps.applySend);
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : String(error);
    await replyStatus(
      deps.telegramClient,
      deps.notificationTarget,
      replyToMsgId,
      message,
    );
    return;
  }

  log.info(
    `Manual sendto ${command.channel} ${recipient} (${command.profile})`,
  );

  try {
    await sendApplyForVacancy({
      channel: command.channel,
      recipient,
      profile: command.profile,
      vacancyTitle,
      vacancyUrl,
      vacancyDescription,
      assets: deps.assets,
      telegramClient: deps.telegramClient,
      gmail: deps.gmail,
      applySend: deps.applySend,
      openRouter: deps.openRouter,
      candidateProfilePrompt: deps.candidateProfilePrompt,
    });

    await replyStatus(
      deps.telegramClient,
      deps.notificationTarget,
      replyToMsgId,
      `Отправлено: ${recipient} (${command.profile})`,
    );
    log.info("Manual sendto completed");
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : String(error);
    log.error("Manual sendto failed", error);
    await replyStatus(
      deps.telegramClient,
      deps.notificationTarget,
      replyToMsgId,
      `Ошибка: ${message}`,
    );
  }
}
