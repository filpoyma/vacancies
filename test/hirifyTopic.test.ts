import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { TelegramClient } from "teleproto";
import { createTelegramHirifyNotifier } from "../src/hirify/runDailyJob.ts";
import { findTopicIdByTitle } from "../src/telegram/forumTopics.ts";

function createRecordingClient(): {
  client: TelegramClient;
  sent: Array<Record<string, unknown>>;
} {
  const sent: Array<Record<string, unknown>> = [];
  const client = {
    async sendMessage(_target: unknown, params: Record<string, unknown>) {
      sent.push(params);
    },
  } as unknown as TelegramClient;
  return { client, sent };
}

describe("findTopicIdByTitle", () => {
  const topics = [
    { id: 1, title: "General" },
    { id: 5, title: "hirify archive" },
    { id: 42, title: " Hirify " },
  ];

  it("matches the whole title ignoring case and outer spaces", () => {
    assert.equal(findTopicIdByTitle(topics, "hirify"), 42);
  });

  it("returns undefined when there is no such topic", () => {
    assert.equal(findTopicIdByTitle(topics, "other"), undefined);
  });
});

describe("createTelegramHirifyNotifier", () => {
  it("sends both the report and the resume to the topic", async () => {
    const { client, sent } = createRecordingClient();
    await createTelegramHirifyNotifier(client, "-1001", 42).send("text", "/tmp/cv.pdf");
    assert.deepEqual(sent.map((params) => params.topMsgId), [42, 42]);
  });

  it("sends to the main chat without a topic", async () => {
    const { client, sent } = createRecordingClient();
    await createTelegramHirifyNotifier(client, "-1001").send("text");
    assert.equal(sent.length, 1);
    assert.equal(sent[0]?.topMsgId, undefined);
  });
});
