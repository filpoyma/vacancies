import type { IOpenRouterEnv } from "../config/env.ts";
import type { TApplyProfileId } from "../config/types.ts";
import { createLogger } from "../utils/logger.ts";
import { extractJsonFromModelContent } from "../vacancy/aiAnalyzer.ts";

const log = createLogger("Apply");
const OPENROUTER_URL = "https://openrouter.ai/api/v1/chat/completions";
const REQUEST_TIMEOUT_MS = 20_000;
const MIN_ADAPTED_LETTER_LENGTH = 80;

export interface IAdaptCoverLetterInput {
  baseLetter: string;
  profile: TApplyProfileId;
  vacancyTitle?: string;
  vacancyDescription?: string;
  candidateProfilePrompt?: string;
  openRouter: IOpenRouterEnv;
}

export function hasVacancyContextForCoverLetter(
  vacancyTitle?: string,
  vacancyDescription?: string,
): boolean {
  return (
    (vacancyTitle !== undefined && vacancyTitle.trim() !== "") ||
    (vacancyDescription !== undefined && vacancyDescription.trim() !== "")
  );
}

export function buildCoverLetterAdaptPrompt(
  input: Omit<IAdaptCoverLetterInput, "openRouter">,
): string {
  const profileHint =
    input.candidateProfilePrompt !== undefined &&
    input.candidateProfilePrompt.trim() !== ""
      ? `\nCandidate profile:\n${input.candidateProfilePrompt.trim()}\n`
      : "";

  return `You adapt a job application cover letter to one vacancy.
Write in Russian, plain text only, no markdown.
Keep the author's facts, contacts, portfolio and signature.
Do not invent experience, companies, metrics or skills that are not in the base letter.
Emphasize the parts of the base letter that match this vacancy and the selected profile (${input.profile}).
Keep a similar length to the base letter.
${profileHint}
Respond with a single JSON object: {"coverLetter":"..."}`;
}

export function parseAdaptedCoverLetter(payload: unknown): string | undefined {
  if (typeof payload !== "object" || payload === null) {
    return undefined;
  }
  const coverLetter = (payload as { coverLetter?: unknown }).coverLetter;
  if (typeof coverLetter !== "string") {
    return undefined;
  }
  const trimmed = coverLetter.trim();
  if (trimmed.length < MIN_ADAPTED_LETTER_LENGTH) {
    return undefined;
  }
  return trimmed;
}

async function requestAdaptedCoverLetter(
  input: IAdaptCoverLetterInput,
): Promise<string> {
  const apiKey = input.openRouter.apiKey;
  if (apiKey === undefined) {
    throw new Error("OpenRouter API key is not configured");
  }

  const userContent = [
    `Selected profile: ${input.profile}`,
    `Vacancy title: ${input.vacancyTitle?.trim() || "n/a"}`,
    "Vacancy text:",
    input.vacancyDescription?.trim() || "n/a",
    "",
    "Base cover letter:",
    input.baseLetter,
  ].join("\n");

  const response = await fetch(OPENROUTER_URL, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
      "HTTP-Referer": "https://github.com/filpoyma/vacancies",
      "X-Title": "telegram-vacancy-monitor",
    },
    body: JSON.stringify({
      model: input.openRouter.model,
      temperature: 0.4,
      response_format: { type: "json_object" },
      messages: [
        { role: "system", content: buildCoverLetterAdaptPrompt(input) },
        { role: "user", content: userContent },
      ],
    }),
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  });

  if (!response.ok) {
    const body = await response.text();
    throw new Error(`OpenRouter HTTP ${response.status}: ${body.slice(0, 500)}`);
  }

  const data = (await response.json()) as {
    choices?: Array<{ message?: { content?: string } }>;
  };
  const content = data.choices?.[0]?.message?.content;
  if (content === undefined || content.trim() === "") {
    throw new Error("OpenRouter returned empty message content");
  }

  const adapted = parseAdaptedCoverLetter(extractJsonFromModelContent(content));
  if (adapted === undefined) {
    throw new Error("OpenRouter returned an unusable cover letter");
  }
  return adapted;
}

export async function adaptCoverLetterForVacancy(
  input: IAdaptCoverLetterInput,
): Promise<string> {
  if (
    !input.openRouter.enabled ||
    !hasVacancyContextForCoverLetter(
      input.vacancyTitle,
      input.vacancyDescription,
    )
  ) {
    return input.baseLetter;
  }

  try {
    const adapted = await requestAdaptedCoverLetter(input);
    log.info("Cover letter adapted for vacancy");
    return adapted;
  } catch (error: unknown) {
    const detail = error instanceof Error ? error.message : String(error);
    log.warn(`Cover letter adaptation failed, using base letter: ${detail}`);
    return input.baseLetter;
  }
}
