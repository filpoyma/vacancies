import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { formatTelegramManualApplyPack } from "../src/apply/formatTelegramManualApply.ts";

describe("formatTelegramManualApplyPack", () => {
  it("collects recipient, resume and letter for manual send", () => {
    const text = formatTelegramManualApplyPack({
      recipient: "@hr_user",
      profile: "frontend",
      resumePath: "/tmp/Roman_Pramzin_Frontend_Dev_ru.pdf",
      coverLetterText: "Здравствуйте, готов обсудить роль.",
      vacancyTitle: "Frontend Developer",
      vacancyUrl: "https://t.me/jobs/1",
    });

    assert.match(text, /Кому: @hr_user/);
    assert.match(text, /Профиль: Frontend/);
    assert.match(text, /Roman_Pramzin_Frontend_Dev_ru\.pdf/);
    assert.match(text, /Вакансия: Frontend Developer/);
    assert.match(text, /Здравствуйте, готов обсудить роль/);
    assert.match(text, /отправьте сами/);
  });
});
