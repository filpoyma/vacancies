import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  formatApplyDraftAppend,
  formatApplyQueuedAppend,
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

describe("formatApplyQueuedAppend", () => {
  it("says the application is queued", () => {
    const text = formatApplyQueuedAppend(
      { channel: "telegram", recipient: "@hr_user" },
      "frontend",
      "/send",
    );
    assert.match(text, /в очереди/);
    assert.match(text, /\/send/);
  });
});
