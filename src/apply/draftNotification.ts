import type { TApplyProfileId } from "../config/types.ts";
import { formatProfileLabel } from "./selectProfile.ts";
import type { IApplyTarget } from "./types.ts";

export function formatApplyAutoNoticeAppend(
  target: IApplyTarget,
  profile: TApplyProfileId,
): string {
  const profileLabel = formatProfileLabel(profile);
  const recipientLabel =
    target.channel === "telegram"
      ? `Telegram ${target.recipient}`
      : `email ${target.recipient}`;

  return [
    "",
    "———",
    `Отклик: ${recipientLabel} | профиль ${profileLabel}`,
    "Профиль определён однозначно — отклик отправляется автоматически",
  ].join("\n");
}

export function formatApplyDraftAppend(
  target: IApplyTarget,
  profile: TApplyProfileId,
  confirmCommand: string,
  note?: string,
): string {
  const profileLabel = formatProfileLabel(profile);
  const recipientLabel =
    target.channel === "telegram"
      ? `Telegram ${target.recipient}`
      : `email ${target.recipient}`;

  const lines = [
    "",
    "———",
    `Отклик: ${recipientLabel} | профиль ${profileLabel}`,
    `Ответьте ${confirmCommand} на это сообщение, чтобы отправить CV + письмо`,
    "Или: /sendto @user|email@host|email frontend|fullstack",
  ];

  if (note !== undefined && note.trim() !== "") {
    lines.push(note);
  }

  return lines.join("\n");
}

export function formatApplyQueuedAppend(
  target: IApplyTarget,
  profile: TApplyProfileId,
  confirmCommand: string,
): string {
  const profileLabel = formatProfileLabel(profile);
  const recipientLabel =
    target.channel === "telegram"
      ? `Telegram ${target.recipient}`
      : `email ${target.recipient}`;

  return [
    "",
    "———",
    `Отклик: ${recipientLabel} | профиль ${profileLabel}`,
    "Автоотклик в Telegram не чаще раза в час — заявка в очереди и уйдёт автоматически",
    `Можно отправить раньше: ответьте ${confirmCommand} на это сообщение`,
  ].join("\n");
}
