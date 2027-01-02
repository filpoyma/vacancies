import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { textContainsKeyword, textMentionsJunior } from "../src/vacancy/keywordMatch.ts";

describe("textContainsKeyword", () => {
  it("does not treat JavaScript as Java", () => {
    const haystack =
      "разработчик front-end (javascript). хорошие знания javascript, react.js";
    assert.equal(textContainsKeyword(haystack, "Java"), false);
  });

  it("still matches Java as a separate stack", () => {
    const haystack = "backend: java, spring boot, kotlin";
    assert.equal(textContainsKeyword(haystack, "Java"), true);
  });
});

describe("textMentionsJunior", () => {
  it("matches junior grades and ignores other words", () => {
    assert.equal(textMentionsJunior("Junior Frontend Developer"), true);
    assert.equal(textMentionsJunior("Ищем джуниора на React"), true);
    assert.equal(textMentionsJunior("Уровень: джуниор"), true);
    assert.equal(textMentionsJunior("Нужен джун"), true);
    assert.equal(textMentionsJunior("Junior/Middle React"), true);
    assert.equal(textMentionsJunior("Senior React Developer"), false);
    assert.equal(textMentionsJunior("опыт не junior-уровня"), true);
  });
});
