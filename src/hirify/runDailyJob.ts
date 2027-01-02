import { basename } from "node:path";
import type { TelegramClient } from "teleproto";
import type { EntityLike } from "teleproto/define";
import { adaptCoverLetterForVacancy } from "../apply/adaptCoverLetter.ts";
import { formatApplyEmailSubject } from "../apply/formatApplyHeader.ts";
import { sendEmailApply } from "../apply/sendEmailApply.ts";
import type { IApplySendEnv, IGmailEnv, IOpenRouterEnv } from "../config/env.ts";
import HirifyVacancy, {
  type THirifyApplyChannel,
  type THirifyVacancyStatus,
} from "../models/HirifyVacancy.ts";
import { textMentionsJunior } from "../vacancy/keywordMatch.ts";
import { createLogger, type TAppLogger } from "../utils/logger.ts";
import { HirifyApiError, type IHirifyClient } from "./client.ts";
import {
  formatHirifyRunSummary,
  formatHirifyVacancyReport,
  type IHirifyReportItem,
  type IHirifyRunSummary,
} from "./formatReport.ts";
import type { THirifyProfileAssetsMap } from "./loadProfileAssets.ts";
import { scoreHirifyVacancy, type THirifyLetterLanguage } from "./scoreVacancy.ts";
import { selectHirifyProfile } from "./selectHirifyProfile.ts";
import type {
  IHirifyConfig,
  IHirifyProfileConfig,
  IHirifyVacancyCard,
  IHirifyVacancyDetail,
  THirifyProfileId,
} from "./types.ts";

const log = createLogger("Hirify");

/** Statuses that are final: the vacancy is never processed again. */
const FINAL_STATUSES = new Set<THirifyVacancyStatus>([
  "skipped",
  "applied",
  "prepared",
  "notified",
  "unknown",
]);

export interface IHirifyNotifier {
  send(html: string, resumePath?: string): Promise<void>;
}

export function createTelegramHirifyNotifier(
  client: TelegramClient,
  target: EntityLike,
  topicId?: number,
): IHirifyNotifier {
  return {
    async send(html, resumePath) {
      await client.sendMessage(target, {
        message: html,
        parseMode: "html",
        linkPreview: false,
        topMsgId: topicId,
      });
      if (resumePath !== undefined) {
        await client.sendMessage(target, {
          file: resumePath,
          forceDocument: true,
          message: basename(resumePath),
          topMsgId: topicId,
        });
      }
    },
  };
}

export function createConsoleHirifyNotifier(): IHirifyNotifier {
  return {
    async send(html, resumePath) {
      const plain = html
        .replaceAll(/<\/?b>/g, "")
        .replaceAll(/<a href="([^"]+)">[^<]*<\/a>/g, "$1")
        .replaceAll("&lt;", "<")
        .replaceAll("&gt;", ">")
        .replaceAll("&amp;", "&");
      console.log(`\n${plain}`);
      if (resumePath !== undefined) {
        console.log(`Резюме: ${resumePath}`);
      }
    },
  };
}

export interface IHirifyJobDeps {
  config: IHirifyConfig;
  client: IHirifyClient;
  openRouter: IOpenRouterEnv;
  gmail: IGmailEnv;
  applySend: IApplySendEnv;
  assets: THirifyProfileAssetsMap;
  notifier: IHirifyNotifier;
  /** Force dry run regardless of config (CLI) */
  forceDryRun?: boolean;
  isActive?: () => boolean;
  log?: TAppLogger;
}

interface IRunBudget {
  reads: number;
  reveals: number;
  applies: number;
}

class HirifyRunStopped extends Error {}

function isActive(deps: IHirifyJobDeps): boolean {
  return deps.isActive === undefined || deps.isActive();
}

function profileById(
  config: IHirifyConfig,
  id: THirifyProfileId,
): IHirifyProfileConfig {
  const profile = config.profiles.find((item) => item.id === id);
  if (profile === undefined) {
    throw new Error(`Profile ${id} is not configured`);
  }
  return profile;
}

async function verifyProfiles(
  deps: IHirifyJobDeps,
): Promise<Set<THirifyProfileId>> {
  const remote = await deps.client.listProfiles();
  const usable = new Set<THirifyProfileId>();

  for (const profile of deps.config.profiles) {
    if (profile.hirifyProfileId <= 0) {
      log.warn(
        `Profile ${profile.id}: hirifyProfileId is not set; Hirify applies with it are skipped`,
      );
      continue;
    }
    const match = remote.find((item) => item.profileId === profile.hirifyProfileId);
    if (match === undefined) {
      log.warn(`Profile ${profile.id}: Hirify profile ${profile.hirifyProfileId} not found`);
      continue;
    }
    if (!match.isComplete) {
      log.warn(`Profile ${profile.id}: Hirify profile ${profile.hirifyProfileId} is incomplete`);
      continue;
    }
    usable.add(profile.id);
  }

  return usable;
}

async function collectCards(
  deps: IHirifyJobDeps,
): Promise<Map<number, { card: IHirifyVacancyCard; searches: string[] }>> {
  const found = new Map<number, { card: IHirifyVacancyCard; searches: string[] }>();

  for (const search of deps.config.searches) {
    let page = 1;
    let lastPage = 1;
    do {
      if (!isActive(deps)) {
        throw new HirifyRunStopped("shutdown");
      }
      const result = await deps.client.searchVacancies(search.filters, page);
      lastPage = result.lastPage;
      for (const card of result.items) {
        const existing = found.get(card.vacancyId);
        if (existing === undefined) {
          found.set(card.vacancyId, { card, searches: [search.name] });
        } else if (!existing.searches.includes(search.name)) {
          existing.searches.push(search.name);
        }
      }
      log.info(
        `Search "${search.name}" page ${page}/${lastPage}: ${result.items.length} card(s), total ${result.total}`,
      );
      page += 1;
    } while (page <= lastPage);
  }

  return found;
}

async function alreadyAppliedSlugs(client: IHirifyClient): Promise<Set<string>> {
  const slugs = new Set<string>();
  try {
    for (const record of await client.listApplications()) {
      if (record.slug !== undefined) {
        slugs.add(record.slug);
      }
    }
  } catch (error: unknown) {
    log.error("Could not read Hirify applications list", error);
  }
  return slugs;
}

/** After a crash mid-apply, check Hirify instead of applying again. */
async function reconcileInterruptedApplies(appliedSlugs: Set<string>): Promise<void> {
  const interrupted = await HirifyVacancy.find({ status: "applying" });
  for (const doc of interrupted) {
    doc.status = appliedSlugs.has(doc.slug) ? "applied" : "unknown";
    doc.error = appliedSlugs.has(doc.slug)
      ? undefined
      : "Interrupted during apply; check Hirify before retrying";
    await doc.save();
  }
}

async function buildLetter(
  deps: IHirifyJobDeps,
  profile: IHirifyProfileConfig,
  vacancy: IHirifyVacancyDetail,
  language: THirifyLetterLanguage,
): Promise<string> {
  const assets = deps.assets[profile.id];
  if (assets === undefined) {
    throw new Error(`No local cover letter for profile ${profile.id}`);
  }
  return adaptCoverLetterForVacancy({
    baseLetter: assets.coverLetterText,
    profile: profile.id,
    vacancyTitle: vacancy.title,
    vacancyDescription: vacancy.description,
    candidateProfilePrompt: profile.description,
    openRouter: deps.openRouter,
    language,
    requireAdapted: true,
  });
}

interface IApplyOutcome {
  status: THirifyVacancyStatus;
  channel?: THirifyApplyChannel;
  recipient?: string;
  note?: string;
  resumePath?: string;
  coverLetter?: string;
}

async function markApplying(
  vacancyId: number,
  channel: THirifyApplyChannel,
  recipient: string | undefined,
  coverLetter: string,
): Promise<void> {
  await HirifyVacancy.updateOne(
    { vacancyId },
    { $set: { status: "applying", channel, recipient, coverLetter } },
  );
}

async function applyToVacancy(
  deps: IHirifyJobDeps,
  vacancy: IHirifyVacancyDetail,
  profile: IHirifyProfileConfig,
  language: THirifyLetterLanguage,
  usableProfiles: Set<THirifyProfileId>,
  budget: IRunBudget,
  dryRun: boolean,
): Promise<IApplyOutcome> {
  const assets = deps.assets[profile.id];
  const letter = await buildLetter(deps, profile, vacancy, language);

  if (vacancy.canApplyDirectly) {
    if (!usableProfiles.has(profile.id)) {
      return {
        status: "notified",
        channel: "hirify",
        coverLetter: letter,
        note: `Профиль ${profile.id} на Hirify не настроен или не заполнен`,
      };
    }
    if (dryRun) {
      return { status: "dry_run", channel: "hirify", coverLetter: letter };
    }
    if (budget.applies <= 0) {
      return { status: "deferred", note: "Дневной лимит откликов за запуск исчерпан" };
    }

    budget.applies -= 1;
    await markApplying(vacancy.vacancyId, "hirify", undefined, letter);
    try {
      await deps.client.applyToVacancy(vacancy.slug, profile.hirifyProfileId, letter);
      return { status: "applied", channel: "hirify", coverLetter: letter };
    } catch (error: unknown) {
      if (error instanceof HirifyApiError && (error.isLimit || error.isActionRequired)) {
        await HirifyVacancy.updateOne(
          { vacancyId: vacancy.vacancyId },
          { $set: { status: "deferred" } },
        );
        throw error;
      }
      if (error instanceof HirifyApiError && error.httpStatus === 409) {
        return { status: "applied", channel: "hirify", note: "Hirify: отклик уже был" };
      }
      // The request may have reached Hirify: never retry automatically.
      const message = error instanceof Error ? error.message : String(error);
      return { status: "unknown", channel: "hirify", note: message };
    }
  }

  if (dryRun) {
    return {
      status: "dry_run",
      coverLetter: letter,
      note: "Внешний отклик: контакт раскрывается только в боевом запуске",
    };
  }
  if (budget.reveals <= 0) {
    return { status: "deferred", note: "Лимит раскрытий контактов за запуск исчерпан" };
  }

  budget.reveals -= 1;
  const reveal = await deps.client.revealVacancy(vacancy.vacancyId);

  if (reveal.kind === "email" && reveal.value !== undefined) {
    if (language === "en") {
      return {
        status: "notified",
        channel: "email",
        recipient: reveal.value,
        coverLetter: letter,
        note: "Английская вакансия: английского резюме нет, отправьте вручную",
      };
    }
    if (!deps.applySend.emailSendEnabled || !deps.gmail.enabled || assets === undefined) {
      return {
        status: "notified",
        channel: "email",
        recipient: reveal.value,
        coverLetter: letter,
        resumePath: assets?.resumePath,
        note: "Email-отклик недоступен: проверьте EMAIL_SEND_ENABLE, Gmail и файлы профиля",
      };
    }

    const emailedBefore = await HirifyVacancy.exists({
      channel: "email",
      recipient: reveal.value,
      status: { $in: ["applied", "applying", "unknown"] },
    });
    if (emailedBefore !== null) {
      return {
        status: "skipped",
        channel: "email",
        recipient: reveal.value,
        note: "На этот адрес уже отправлялся отклик",
      };
    }

    if (budget.applies <= 0) {
      return {
        status: "deferred",
        channel: "email",
        recipient: reveal.value,
        note: "Дневной лимит откликов за запуск исчерпан",
      };
    }

    budget.applies -= 1;
    await markApplying(vacancy.vacancyId, "email", reveal.value, letter);
    try {
      await sendEmailApply(
        deps.gmail,
        reveal.value,
        formatApplyEmailSubject({ vacancyTitle: vacancy.title, vacancyUrl: vacancy.url }),
        letter,
        assets.resumePath,
      );
      return {
        status: "applied",
        channel: "email",
        recipient: reveal.value,
        coverLetter: letter,
      };
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : String(error);
      return { status: "unknown", channel: "email", recipient: reveal.value, note: message };
    }
  }

  if (reveal.kind === "telegram" && reveal.value !== undefined) {
    return {
      status: assets === undefined ? "notified" : "prepared",
      channel: "telegram",
      recipient: reveal.value,
      coverLetter: letter,
      resumePath: assets?.resumePath,
      note: "Отклик в Telegram: отправьте сами",
    };
  }

  return {
    status: "notified",
    channel: "link",
    recipient: reveal.value,
    coverLetter: letter,
    resumePath: assets?.resumePath,
    note: "Отклик на внешнем сайте: откройте ссылку и отправьте сами",
  };
}

async function saveOutcome(
  vacancyId: number,
  outcome: IApplyOutcome,
): Promise<void> {
  const update: Record<string, unknown> = {
    status: outcome.status,
    channel: outcome.channel,
    recipient: outcome.recipient,
    error: outcome.status === "unknown" ? outcome.note : undefined,
  };
  if (outcome.coverLetter !== undefined) {
    update.coverLetter = outcome.coverLetter;
  }
  if (outcome.status === "applied") {
    update.appliedAt = new Date();
  }
  await HirifyVacancy.updateOne({ vacancyId }, { $set: update });
}

function stopReasonFrom(error: HirifyApiError): string {
  if (error.isActionRequired) {
    const title = error.noticeTitle ?? "Hirify требует действия";
    return `${title}. ${error.noticeMessage ?? error.message}`;
  }
  return `Лимит Hirify: ${error.message}`;
}

export async function runHirifyDailyJob(
  deps: IHirifyJobDeps,
): Promise<IHirifyRunSummary> {
  const dryRun = deps.forceDryRun === true || deps.config.dryRun;
  const summary: IHirifyRunSummary = {
    dryRun,
    found: 0,
    processed: 0,
    applied: 0,
    skipped: 0,
    deferred: 0,
    items: [],
  };

  const account = await deps.client.getAccountStatus();
  log.info(
    `Account limits: reads=${account.readsRemaining ?? "n/a"}, reveals=${account.revealsRemaining ?? "n/a"}, applies=${account.appliesRemaining ?? "n/a"}`,
  );

  const usableProfiles = await verifyProfiles(deps);
  const appliedSlugs = await alreadyAppliedSlugs(deps.client);
  await reconcileInterruptedApplies(appliedSlugs);

  const cards = await collectCards(deps);
  summary.found = cards.size;

  const budget: IRunBudget = {
    reads: Math.min(
      deps.config.limits.maxReadsPerRun,
      account.readsRemaining ?? Number.POSITIVE_INFINITY,
    ),
    reveals: Math.min(
      deps.config.limits.maxRevealsPerRun,
      account.revealsRemaining ?? Number.POSITIVE_INFINITY,
    ),
    applies: Math.min(
      deps.config.limits.maxAppliesPerRun,
      account.appliesRemaining ?? Number.POSITIVE_INFINITY,
    ),
  };

  try {
    for (const { card, searches } of cards.values()) {
      if (!isActive(deps)) {
        summary.stopReason = "Остановка приложения";
        break;
      }

      const existing = await HirifyVacancy.findOne({ vacancyId: card.vacancyId });
      if (existing !== null) {
        const rerunDryRun = existing.status === "dry_run" && !dryRun;
        if (FINAL_STATUSES.has(existing.status) || (existing.status === "dry_run" && dryRun)) {
          continue;
        }
        if (existing.status === "applying" && !rerunDryRun) {
          continue;
        }
      }

      if (textMentionsJunior(card.title, card.grades.join(" "))) {
        await HirifyVacancy.updateOne(
          { vacancyId: card.vacancyId },
          {
            $set: {
              vacancyId: card.vacancyId,
              slug: card.slug,
              title: card.title,
              status: "skipped",
              searchNames: searches,
              reasons: ["junior"],
            },
          },
          { upsert: true },
        );
        summary.skipped += 1;
        continue;
      }

      if (card.hasApplied || card.inTracker || appliedSlugs.has(card.slug)) {
        await HirifyVacancy.updateOne(
          { vacancyId: card.vacancyId },
          {
            $set: {
              vacancyId: card.vacancyId,
              slug: card.slug,
              title: card.title,
              status: "skipped",
              searchNames: searches,
              reasons: ["Отклик уже был"],
            },
          },
          { upsert: true },
        );
        summary.skipped += 1;
        continue;
      }

      if (budget.reads <= 0) {
        summary.stopReason = "Лимит чтений вакансий за запуск исчерпан";
        break;
      }
      budget.reads -= 1;
      summary.processed += 1;

      const vacancy = await deps.client.readVacancy(card.vacancyId);

      if (textMentionsJunior(vacancy.title, vacancy.description, vacancy.grades.join(" "))) {
        await HirifyVacancy.updateOne(
          { vacancyId: card.vacancyId },
          {
            $set: {
              vacancyId: card.vacancyId,
              slug: card.slug,
              title: vacancy.title,
              company: vacancy.company,
              url: vacancy.url,
              status: "skipped",
              searchNames: searches,
              reasons: ["junior"],
            },
          },
          { upsert: true },
        );
        summary.skipped += 1;
        continue;
      }

      let score;
      try {
        score = await scoreHirifyVacancy(
          vacancy,
          deps.config.profiles,
          deps.config.scoring,
          deps.openRouter,
        );
      } catch (error: unknown) {
        log.error(`Scoring failed for vacancy ${card.vacancyId}`, error);
        await HirifyVacancy.updateOne(
          { vacancyId: card.vacancyId },
          {
            $set: {
              vacancyId: card.vacancyId,
              slug: card.slug,
              title: card.title,
              url: vacancy.url,
              status: "deferred",
              searchNames: searches,
            },
          },
          { upsert: true },
        );
        summary.deferred += 1;
        continue;
      }

      const selection = selectHirifyProfile(
        score.profiles,
        deps.config.defaultProfile,
        deps.config.profileTieMargin,
      );

      const baseDoc = {
        vacancyId: card.vacancyId,
        slug: card.slug,
        title: vacancy.title,
        company: vacancy.company,
        url: vacancy.url,
        searchNames: searches,
        vacancyLanguage: score.language,
        profileScores: score.profiles.map((item) => ({
          profileId: item.profileId,
          score: item.score,
          eligible: item.eligible,
          reasons: item.reasons,
          dealBreakers: item.dealBreakers,
        })),
      };

      const reportBase = {
        title: vacancy.title,
        url: vacancy.url,
        profileScores: score.profiles.map((item) => ({
          profileId: item.profileId,
          score: item.score,
        })),
      };

      if (selection === undefined) {
        const reasons = score.profiles.flatMap((item) =>
          item.dealBreakers.length > 0
            ? item.dealBreakers.map((breaker) => `${item.profileId}: ${breaker}`)
            : [`${item.profileId}: балл ${item.score}`],
        );
        await HirifyVacancy.updateOne(
          { vacancyId: card.vacancyId },
          { $set: { ...baseDoc, status: "skipped", reasons } },
          { upsert: true },
        );
        summary.skipped += 1;
        continue;
      }

      await HirifyVacancy.updateOne(
        { vacancyId: card.vacancyId },
        {
          $set: {
            ...baseDoc,
            status: "scored",
            selectedProfile: selection.profileId,
            score: selection.score,
            reasons: selection.reasons,
          },
        },
        { upsert: true },
      );

      const profile = profileById(deps.config, selection.profileId);
      let outcome: IApplyOutcome;
      try {
        outcome = await applyToVacancy(
          deps,
          vacancy,
          profile,
          score.language,
          usableProfiles,
          budget,
          dryRun,
        );
      } catch (error: unknown) {
        if (error instanceof HirifyApiError) {
          throw error;
        }
        const message = error instanceof Error ? error.message : String(error);
        log.error(`Apply step failed for vacancy ${card.vacancyId}`, error);
        outcome = { status: "deferred", note: message };
      }

      await saveOutcome(card.vacancyId, outcome);

      if (outcome.status === "applied") {
        summary.applied += 1;
      } else if (outcome.status === "skipped") {
        summary.skipped += 1;
      } else if (outcome.status === "deferred") {
        summary.deferred += 1;
      }

      const item: IHirifyReportItem = {
        ...reportBase,
        status: outcome.status,
        profileId: selection.profileId,
        score: selection.score,
        reasons: selection.reasons,
        channel: outcome.channel,
        recipient: outcome.recipient,
        note: outcome.note,
        coverLetter:
          outcome.status === "dry_run" ||
          outcome.status === "prepared" ||
          outcome.status === "notified"
            ? outcome.coverLetter
            : undefined,
      };
      summary.items.push(item);

      if (outcome.status !== "skipped") {
        await deps.notifier.send(formatHirifyVacancyReport(item), outcome.resumePath);
      }
    }
  } catch (error: unknown) {
    if (error instanceof HirifyApiError && (error.isLimit || error.isActionRequired)) {
      summary.stopReason = stopReasonFrom(error);
      log.warn(summary.stopReason);
    } else if (error instanceof HirifyRunStopped) {
      summary.stopReason = "Остановка приложения";
    } else {
      throw error;
    }
  }

  await deps.notifier.send(formatHirifyRunSummary(summary));
  return summary;
}
