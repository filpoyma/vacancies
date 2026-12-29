import type { THirifyVacancyStatus } from "../models/HirifyVacancy.ts";

export interface IHirifyReportItem {
  title: string;
  url: string;
  status: THirifyVacancyStatus;
  profileId?: string;
  score?: number;
  profileScores?: Array<{ profileId: string; score: number }>;
  reasons?: string[];
  channel?: string;
  recipient?: string;
  coverLetter?: string;
  note?: string;
}

export interface IHirifyRunSummary {
  dryRun: boolean;
  found: number;
  processed: number;
  applied: number;
  skipped: number;
  deferred: number;
  items: IHirifyReportItem[];
  stopReason?: string;
}

const STATUS_LABELS: Record<THirifyVacancyStatus, string> = {
  pending: "в очереди",
  scored: "оценена",
  skipped: "пропущена",
  dry_run: "пробный прогон",
  applying: "отправляется",
  applied: "отклик отправлен",
  prepared: "пакет для Telegram готов",
  notified: "нужен ручной отклик",
  failed: "ошибка",
  unknown: "результат отправки неизвестен",
  deferred: "отложена",
};

function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;");
}

export function formatHirifyVacancyReport(item: IHirifyReportItem): string {
  const lines = [
    `<b>${escapeHtml(item.title)}</b>`,
    `<a href="${escapeHtml(item.url)}">Открыть вакансию</a>`,
    `Статус: ${STATUS_LABELS[item.status]}`,
  ];

  if (item.profileId !== undefined && item.score !== undefined) {
    lines.push(`Профиль: ${escapeHtml(item.profileId)}, балл ${item.score}`);
  }
  if (item.profileScores !== undefined && item.profileScores.length > 0) {
    const scores = item.profileScores
      .map((entry) => `${entry.profileId}: ${entry.score}`)
      .join(", ");
    lines.push(`Баллы: ${escapeHtml(scores)}`);
  }
  if (item.reasons !== undefined && item.reasons.length > 0) {
    lines.push(`Почему: ${escapeHtml(item.reasons.slice(0, 3).join(" · "))}`);
  }
  if (item.channel !== undefined) {
    const recipient =
      item.recipient !== undefined ? ` → ${escapeHtml(item.recipient)}` : "";
    lines.push(`Канал: ${escapeHtml(item.channel)}${recipient}`);
  }
  if (item.note !== undefined && item.note.trim() !== "") {
    lines.push(escapeHtml(item.note));
  }
  if (item.coverLetter !== undefined && item.coverLetter.trim() !== "") {
    lines.push("", "Письмо:", escapeHtml(item.coverLetter));
  }

  return lines.join("\n");
}

export function formatHirifyRunSummary(summary: IHirifyRunSummary): string {
  const mode = summary.dryRun ? "пробный запуск, ничего не отправлено" : "боевой запуск";
  const lines = [
    `<b>Hirify: ежедневная проверка</b> (${mode})`,
    `Найдено: ${summary.found}, обработано: ${summary.processed}`,
    `Откликов: ${summary.applied}, пропущено: ${summary.skipped}, отложено: ${summary.deferred}`,
  ];
  if (summary.stopReason !== undefined) {
    lines.push(`Остановлено: ${escapeHtml(summary.stopReason)}`);
  }
  return lines.join("\n");
}

export function formatHirifyReportPlain(item: IHirifyReportItem): string {
  return formatHirifyVacancyReport(item)
    .replaceAll(/<\/?b>/g, "")
    .replaceAll(/<a href="([^"]+)">[^<]*<\/a>/g, "$1");
}
