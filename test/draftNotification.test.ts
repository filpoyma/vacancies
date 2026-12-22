import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  formatApplyDraftAppend,
  formatTelegramManualApplyAppend,
} from "../src/apply/draftNotification.ts";

describe("formatApplyDraftAppend", () => {
  it("includes confirm command and recipient", () => {
    const text = formatApplyDraftAppend(
      { channel: "telegram", recipient: "@hr_user" },
      "frontend",
      "/send",
    );
    assert.match(text, /Отклик: Telegram @hr_user/);
    assert.match(text, /профиль Frontend/);
    assert.match(text, /\/send/);
  });

  it("appends an optional note", () => {
    const text = formatApplyDraftAppend(
      { channel: "telegram", recipient: "@hr_user" },
      "frontend",
      "/send",
      "Автоотклик в Telegram не чаще раза в час — подтвердите отправку вручную",
    );
    assert.match(text, /не чаще раза в час/);
  });
});

describe("formatTelegramManualApplyAppend", () => {
  it("asks to send the Telegram application manually", () => {
    const text = formatTelegramManualApplyAppend(
      { channel: "telegram", recipient: "@hr_user" },
      "frontend",
    );
    assert.match(text, /Telegram @hr_user/);
    assert.match(text, /отправьте рекрутеру сами/);
  });
});
