import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  extractVacancyUrlFromText,
  formatApplyEmailSubject,
  formatTelegramApplyHeader,
} from "../src/apply/formatApplyHeader.ts";

describe("formatApplyEmailSubject", () => {
  it("includes title and url", () => {
    assert.equal(
      formatApplyEmailSubject({
        vacancyTitle: "React Developer",
        vacancyUrl: "https://t.me/jobs/10",
      }),
      "React Developer — https://t.me/jobs/10",
    );
  });
});

describe("formatTelegramApplyHeader", () => {
  it("includes title and url", () => {
    assert.equal(
      formatTelegramApplyHeader({
        vacancyTitle: "React Developer",
        vacancyUrl: "https://t.me/jobs/10",
      }),
      "Вакансия: React Developer\nhttps://t.me/jobs/10",
    );
  });
});

describe("extractVacancyUrlFromText", () => {
  it("extracts an https url", () => {
    assert.equal(
      extractVacancyUrlFromText("Open https://t.me/jobs/10 now"),
      "https://t.me/jobs/10",
    );
  });
});
