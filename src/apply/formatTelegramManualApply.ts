import { basename } from "node:path";
import type { TApplyProfileId } from "../config/types.ts";
import { formatProfileLabel } from "./selectProfile.ts";
import { formatTelegramApplyMessage, formatTelegramResumeCaption } from "./sendTelegramApply.ts";

export interface ITelegramManualApplyPackInput {
  recipient: string;
  profile: TApplyProfileId;
  resumePath: string;
  coverLetterText: string;
  vacancyTitle?: string;
  vacancyUrl?: string;
  profileAmbiguous?: boolean;
}

export function formatTelegramManualApplyPack(
  input: ITelegramManualApplyPackInput,
): string {
  const profileLabel = formatProfileLabel(input.profile);
  const resumeName = basename(input.resumePath);
  const applyText = formatTelegramApplyMessage(
    input.coverLetterText,
    input.vacancyTitle,
    input.vacancyUrl,
  );

  const lines = [
    "Отклик в Telegram — отправьте сами",
    `Кому: ${input.recipient}`,
    `Профиль: ${profileLabel}`,
    `Резюме: ${resumeName}`,
  ];

  if (input.profileAmbiguous === true) {
    lines.push("Профиль выбран приблизительно — при необходимости возьмите другое резюме");
  }

  lines.push("", "Текст для отправки:", "", applyText);
  return lines.join("\n");
}

export function formatTelegramManualResumeCaption(
  vacancyTitle?: string,
): string {
  return formatTelegramResumeCaption(vacancyTitle);
}
