export interface IApplyHeaderInput {
  vacancyTitle?: string;
  vacancyUrl?: string;
}

function normalizeOptional(value: string | undefined): string | undefined {
  const trimmed = value?.trim();
  return trimmed === undefined || trimmed === "" ? undefined : trimmed;
}

export function formatApplyEmailSubject(input: IApplyHeaderInput): string {
  const title = normalizeOptional(input.vacancyTitle);
  const url = normalizeOptional(input.vacancyUrl);

  if (title !== undefined && url !== undefined) {
    return `${title} — ${url}`;
  }
  if (title !== undefined) {
    return title;
  }
  if (url !== undefined) {
    return url;
  }
  return "Vacancy application";
}

export function formatTelegramApplyHeader(
  input: IApplyHeaderInput,
): string | undefined {
  const title = normalizeOptional(input.vacancyTitle);
  const url = normalizeOptional(input.vacancyUrl);
  const lines: string[] = [];

  if (title !== undefined) {
    lines.push(`Вакансия: ${title}`);
  }
  if (url !== undefined) {
    lines.push(url);
  }

  return lines.length > 0 ? lines.join("\n") : undefined;
}

const URL_PATTERN = /https?:\/\/[^\s<>"']+/i;
const TELEGRAM_LINK_PATTERN = /(?:https?:\/\/)?t\.me\/[^\s<>"']+/i;

export function extractVacancyUrlFromText(text: string): string | undefined {
  const http = URL_PATTERN.exec(text);
  if (http !== null) {
    return http[0];
  }
  const telegram = TELEGRAM_LINK_PATTERN.exec(text);
  if (telegram === null) {
    return undefined;
  }
  return telegram[0].startsWith("http") ? telegram[0] : `https://${telegram[0]}`;
}
