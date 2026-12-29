import type { TelegramClient } from "teleproto";
import type { EntityLike } from "teleproto/define";
import type { IOpenRouterEnv } from "../config/env.ts";
import type { TApplyProfileId } from "../config/types.ts";
import { adaptCoverLetterForVacancy } from "./adaptCoverLetter.ts";
import {
  formatTelegramManualApplyPack,
  formatTelegramManualResumeCaption,
} from "./formatTelegramManualApply.ts";
import { resolveProfileCoverLetter } from "./loadApplyAssets.ts";
import type { IResolvedApplyAssets } from "./types.ts";

export interface IPrepareTelegramManualApplyInput {
  telegramClient: TelegramClient;
  notificationTarget: EntityLike;
  replyToMessageId: number;
  recipient: string;
  profile: TApplyProfileId;
  profileAmbiguous?: boolean;
  vacancyTitle?: string;
  vacancyUrl?: string;
  vacancyDescription?: string;
  assets: IResolvedApplyAssets;
  openRouter: IOpenRouterEnv;
  candidateProfilePrompt?: string;
}

export async function prepareTelegramManualApply(
  input: IPrepareTelegramManualApplyInput,
): Promise<void> {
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

  const pack = formatTelegramManualApplyPack({
    recipient: input.recipient,
    profile: input.profile,
    resumePath,
    coverLetterText,
    vacancyTitle: input.vacancyTitle,
    vacancyUrl: input.vacancyUrl,
    profileAmbiguous: input.profileAmbiguous,
  });

  await input.telegramClient.sendMessage(input.notificationTarget, {
    message: pack,
    replyTo: input.replyToMessageId,
    linkPreview: false,
  });

  await input.telegramClient.sendMessage(input.notificationTarget, {
    file: resumePath,
    forceDocument: true,
    message: formatTelegramManualResumeCaption(input.vacancyTitle),
    replyTo: input.replyToMessageId,
  });
}
