import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { TelegramClient } from "teleproto";
import { config } from "../config/config.ts";
import {
  loadApplyAssets,
  resolveProfileCoverLetter,
} from "../src/apply/loadApplyAssets.ts";
import { parseSendToCommand } from "../src/apply/parseSendToCommand.ts";
import { prepareTelegramManualApply } from "../src/apply/prepareTelegramManualApply.ts";
import { formatProfileLabel, resolveApplyProfile } from "../src/apply/selectProfile.ts";
import PendingApplication from "../src/models/PendingApplication.ts";
import {
  buildVacancyAnalyzerSystemPrompt,
  mapAiResponseToAnalysis,
} from "../src/vacancy/aiAnalyzer.ts";
import { isAiEngineerTitle, RuleBasedMatcher } from "../src/vacancy/matcher.ts";
import { mightBeVacancyCandidate } from "../src/vacancy/parser.ts";

const llmVacancy = {
  isVacancy: true,
  title: "AI Engineer",
  description: "Python, FastAPI, LLM, RAG, LangGraph",
  skills: [],
};

describe("AI Engineer analysis", () => {
  const payload = { isVacancy: true, title: "Backend Developer", score: 85, isRelevant: true };

  it("adds the second track to the prompt only when configured", () => {
    const withTrack = buildVacancyAnalyzerSystemPrompt(config.filters, config.ai);
    assert.match(withTrack, /"isAiEngineer": boolean/);
    const withoutTrack = buildVacancyAnalyzerSystemPrompt(config.filters, {});
    assert.doesNotMatch(withoutTrack, /isAiEngineer/);
  });

  it("trusts the model's track choice", () => {
    const ai = mapAiResponseToAnalysis("x", { ...payload, isAiEngineer: true }, 60, true);
    assert.equal(ai.match.isAiEngineer, true);
    const other = mapAiResponseToAnalysis(
      "x",
      { ...payload, title: "AI Engineer", isAiEngineer: false },
      60,
      true,
    );
    assert.equal(other.match.isAiEngineer, undefined);
  });

  it("ignores the flag when the track is off or the vacancy is irrelevant", () => {
    const off = mapAiResponseToAnalysis("x", { ...payload, isAiEngineer: true }, 60);
    assert.equal(off.match.isAiEngineer, undefined);
    const irrelevant = mapAiResponseToAnalysis(
      "x",
      { ...payload, isRelevant: false, isAiEngineer: true },
      60,
      true,
    );
    assert.equal(irrelevant.match.isAiEngineer, undefined);
  });

  it("lets LLM posts through the prefilter", () => {
    assert.equal(
      mightBeVacancyCandidate(
        "В команду продукта зовём специалиста, который будет строить RAG-пайплайны и оценивать ответы моделей.",
      ),
      true,
    );
  });
});

describe("AI Engineer rule-based fallback", () => {
  const matcher = new RuleBasedMatcher(config.filters, true);

  it("recognizes explicit titles only", () => {
    for (const title of ["Senior AI Engineer", "LLM Developer", "ИИ-инженер", "Разработчик AI-агентов"]) {
      assert.equal(isAiEngineerTitle(title), true, title);
    }
    for (const title of ["AI Product Manager", "AI Research Engineer", "Frontend Developer", "Junior AI Engineer"]) {
      assert.equal(isAiEngineerTitle(title), false, title);
    }
  });

  it("accepts a Python LLM role", async () => {
    const result = await matcher.match(llmVacancy);
    assert.equal(result.isRelevant, true);
    assert.equal(result.isAiEngineer, true);
  });

  it("rejects unsupported stacks and ordinary Python roles", async () => {
    const java = await matcher.match({ ...llmVacancy, description: "Java, LLM, RAG" });
    assert.equal(java.isRelevant, false);
    const python = await matcher.match({ ...llmVacancy, title: "Python Developer" });
    assert.equal(python.isRelevant, false);
  });

  it("stays off unless enabled", async () => {
    const result = await new RuleBasedMatcher(config.filters).match(llmVacancy);
    assert.equal(result.isAiEngineer, undefined);
  });
});

describe("AI Engineer applications", () => {
  it("selects the ai profile over fullstack", () => {
    assert.deepEqual(resolveApplyProfile("Fullstack AI Engineer", "React", true), {
      profile: "ai",
      confidence: "certain",
    });
    assert.equal(formatProfileLabel("ai"), "AI Engineer");
    assert.equal(parseSendToCommand("/sendto @Romantra ai")?.profile, "ai");
  });

  it("can be stored for /send confirmation", () => {
    const doc = new PendingApplication({ profile: "ai" });
    assert.equal(doc.validateSync()?.errors.profile, undefined);
  });

  it("uses the ai letter and prompt, leaving other profiles unchanged", async () => {
    const assets = await loadApplyAssets(config.apply, "ai prompt");
    const ai = resolveProfileCoverLetter(assets, "ai", "default prompt");
    assert.notEqual(ai.coverLetterText, assets.coverLetterText);
    assert.equal(ai.candidateProfilePrompt, "ai prompt");
    assert.deepEqual(resolveProfileCoverLetter(assets, "frontend", "default prompt"), {
      coverLetterText: assets.coverLetterText,
      candidateProfilePrompt: "default prompt",
    });

    const sent: Array<{ message?: string; file?: string }> = [];
    const telegramClient = {
      async sendMessage(_target: unknown, params: { message?: string; file?: string }) {
        sent.push(params);
      },
    } as unknown as TelegramClient;
    await prepareTelegramManualApply({
      telegramClient,
      notificationTarget: "-1001",
      replyToMessageId: 1,
      recipient: "@hr_user",
      profile: "ai",
      assets,
      openRouter: { enabled: false, model: "test" },
    });
    assert.ok(sent[0]?.message?.includes(ai.coverLetterText));
    assert.equal(sent[1]?.file, assets.resumePathByProfile.ai);
  });
});
