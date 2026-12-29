import type { TelegramClient } from "teleproto";
import type { IApplySendEnv, IGmailEnv, IOpenRouterEnv } from "../config/env.ts";
import type { TApplyProfileId } from "../config/types.ts";
import { adaptCoverLetterForVacancy } from "./adaptCoverLetter.ts";
import { formatApplyEmailSubject } from "./formatApplyHeader.ts";
import { resolveProfileCoverLetter } from "./loadApplyAssets.ts";
import { sendEmailApply } from "./sendEmailApply.ts";
import { sendTelegramApply } from "./sendTelegramApply.ts";
import type { IResolvedApplyAssets, TApplyChannel } from "./types.ts";

export interface ISendApplyForVacancyInput {
  channel: TApplyChannel;
  recipient: string;
  profile: TApplyProfileId;
  vacancyTitle?: string;
  vacancyUrl?: string;
  vacancyDescription?: string;
  assets: IResolvedApplyAssets;
  telegramClient: TelegramClient;
  gmail: IGmailEnv;
  applySend: IApplySendEnv;
  openRouter: IOpenRouterEnv;
  candidateProfilePrompt?: string;
}

export function assertApplyChannelSendEnabled(
  channel: TApplyChannel,
  applySend: IApplySendEnv,
): void {
  if (channel === "telegram" && !applySend.telegramSendEnabled) {
    throw new Error(
      "Отправка в Telegram отключена (TELEGRAM_SEND_ENABLE=false)",
    );
  }
  if (channel === "email" && !applySend.emailSendEnabled) {
    throw new Error("Отправка на email отключена (EMAIL_SEND_ENABLE=false)");
  }
}

export async function sendApplyForVacancy(
  input: ISendApplyForVacancyInput,
): Promise<void> {
  assertApplyChannelSendEnabled(input.channel, input.applySend);

  const resumePath = input.assets.resumePathByProfile[input.profile];
  const letter = resolveProfileCoverLetter(
    input.assets,
    input.profile,
    input.candidateProfilePrompt,
  );
  const coverLetterText = await adaptCoverLetterForVacancy({
    baseLetter: letter.coverLetterText,
    profile: input.profile,
    vacancyTitle: input.vacancyTitle,
    vacancyDescription: input.vacancyDescription,
    candidateProfilePrompt: letter.candidateProfilePrompt,
    openRouter: input.openRouter,
  });

  if (input.channel === "telegram") {
    await sendTelegramApply(
      input.telegramClient,
      input.recipient,
      coverLetterText,
      resumePath,
      input.vacancyTitle,
      input.vacancyUrl,
    );
    return;
  }

  if (!input.gmail.enabled) {
    throw new Error("Gmail SMTP is not configured (GMAIL_APP_PASSWORD).");
  }

  const subject = formatApplyEmailSubject({
    vacancyTitle: input.vacancyTitle,
    vacancyUrl: input.vacancyUrl,
  });
  await sendEmailApply(
    input.gmail,
    input.recipient,
    subject,
    coverLetterText,
    resumePath,
  );
}
