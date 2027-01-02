import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  formatAppConfigFile,
  sanitizeSourceConfig,
} from "../src/config/writeConfig.ts";
import type { IAppConfig } from "../src/config/types.ts";

const sampleConfig: IAppConfig = {
  telegram: {
    sources: [
      { id: "-1001", name: "React Jobs", username: "reactjobs" },
    ],
  },
  filters: {
    roles: ["Frontend Developer"],
    skills: ["React"],
    excludedKeywords: ["PHP"],
    salary: { min: 3000, currency: "USD" },
    remoteOnly: true,
    minMatchScore: 80,
  },
  notifications: {
    target: "me",
    targetTitle: "Сохраненные вакансии",
  },
  apply: {
    enabled: true,
    confirmCommand: "/send",
    sendToCommand: "/sendto",
    profiles: {
      frontend: { resumePath: "assets/apply/Roman_Pramzin_Frontend_Dev_ru.pdf" },
      fullstack: { resumePath: "assets/apply/Roman_Pramzin_Fullstack_Dev_ru.pdf" },
      ai: {
        resumePath: "assets/apply/Roman_Pramzin_AI-Engineer_ru.pdf",
        coverLetterPath: "assets/apply/cover_letter_ai_ru.txt",
      },
    },
    coverLetterPath: "assets/apply/cover_letter_ru.txt",
  },
};

describe("formatAppConfigFile", () => {
  it("drops null username fields", () => {
    const sanitized = sanitizeSourceConfig({
      id: "-1001",
      name: "Jobs",
      username: null as unknown as string,
    });
    assert.equal(sanitized.username, undefined);
    assert.equal(sanitized.id, "-1001");
  });

  it("writes sources with id and name", () => {
    const content = formatAppConfigFile(sampleConfig);
    assert.match(content, /id: "-1001"/);
    assert.match(content, /name: "React Jobs"/);
    assert.match(content, /username: "reactjobs"/);
    assert.match(content, /export const config: IAppConfig/);
    assert.match(content, /\n  },\n};\n$/);
  });

  it("keeps the AI Engineer track settings", () => {
    const content = formatAppConfigFile({
      ...sampleConfig,
      ai: { candidateProfilePrompt: "frontend", aiEngineerPrompt: "llm" },
    });
    assert.match(content, /candidateProfilePrompt: "frontend"/);
    assert.match(content, /aiEngineerPrompt: "llm"/);
    assert.match(content, /ai: \{\n\s+resumePath: "assets\/apply\/Roman_Pramzin_AI-Engineer_ru.pdf"/);
    assert.match(content, /coverLetterPath: "assets\/apply\/cover_letter_ai_ru.txt"/);
  });
});
