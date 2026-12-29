import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  adaptCoverLetterForVacancy,
  hasVacancyContextForCoverLetter,
  parseAdaptedCoverLetter,
} from "../src/apply/adaptCoverLetter.ts";

describe("hasVacancyContextForCoverLetter", () => {
  it("requires a title or description", () => {
    assert.equal(hasVacancyContextForCoverLetter(undefined, undefined), false);
    assert.equal(hasVacancyContextForCoverLetter("  ", ""), false);
    assert.equal(hasVacancyContextForCoverLetter("React Developer"), true);
  });
});

describe("parseAdaptedCoverLetter", () => {
  it("reads a usable cover letter", () => {
    const letter =
      "Здравствуйте! Откликаюсь на вакансию React Developer. ".repeat(3);
    assert.equal(parseAdaptedCoverLetter({ coverLetter: letter }), letter.trim());
  });

  it("rejects a short or missing letter", () => {
    assert.equal(parseAdaptedCoverLetter({ coverLetter: "short" }), undefined);
    assert.equal(parseAdaptedCoverLetter({}), undefined);
  });
});

describe("adaptCoverLetterForVacancy", () => {
  it("returns the base letter when OpenRouter is disabled", async () => {
    const baseLetter = "Base cover letter text";
    const result = await adaptCoverLetterForVacancy({
      baseLetter,
      profile: "frontend",
      vacancyTitle: "React Developer",
      vacancyDescription: "Need React and TypeScript",
      openRouter: { model: "test", enabled: false },
    });
    assert.equal(result, baseLetter);
  });

  it("refuses to fall back when an English letter is required", async () => {
    await assert.rejects(
      adaptCoverLetterForVacancy({
        baseLetter: "Base cover letter text",
        profile: "fullstack",
        vacancyTitle: "React Developer",
        vacancyDescription: "Need React",
        openRouter: { model: "test", enabled: false },
        language: "en",
      }),
    );
  });
});

