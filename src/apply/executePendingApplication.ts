import type { TelegramClient } from "teleproto";
import type { IApplySendEnv, IGmailEnv, IOpenRouterEnv } from "../config/env.ts";
import type { IPendingApplicationDoc } from "../models/PendingApplication.ts";
import Vacancy from "../models/Vacancy.ts";
import {
  markPendingApplicationFailed,
  markPendingApplicationSent,
} from "./pendingApplicationStore.ts";
import { sendApplyForVacancy } from "./sendApplyForVacancy.ts";
import type { IResolvedApplyAssets } from "./types.ts";

export async function executePendingApplication(
  pending: IPendingApplicationDoc,
  assets: IResolvedApplyAssets,
  telegramClient: TelegramClient,
  gmail: IGmailEnv,
  applySend: IApplySendEnv,
  openRouter: IOpenRouterEnv,
  candidateProfilePrompt?: string,
): Promise<void> {
  const vacancy = await Vacancy.findById(pending.vacancyId);

  try {
    await sendApplyForVacancy({
      channel: pending.channel,
      recipient: pending.recipient,
      profile: pending.profile,
      vacancyTitle: pending.vacancyTitle ?? vacancy?.title ?? undefined,
      vacancyUrl: pending.vacancyUrl ?? vacancy?.url ?? undefined,
      vacancyDescription: vacancy?.description,
      assets,
      telegramClient,
      gmail,
      applySend,
      openRouter,
      candidateProfilePrompt,
    });

    await markPendingApplicationSent(pending._id);
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : String(error);
    await markPendingApplicationFailed(pending._id, message);
    throw error;
  }
}
