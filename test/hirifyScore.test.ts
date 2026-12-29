import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { hirifyConfig } from "../config/hirify.ts";
import {
  computeWeightedScore,
  parseHirifyScoreResponse,
} from "../src/hirify/scoreVacancy.ts";
import { selectHirifyProfile } from "../src/hirify/selectHirifyProfile.ts";
import { validateHirifyConfig } from "../src/hirify/validateConfig.ts";

const scoring = hirifyConfig.scoring;

function profilePayload(id: string, value: number, dealBreakers: string[] = []) {
  return {
    id,
    stack: value,
    role: value,
    terms: value,
    grade: value,
    domain: value,
    dealBreakers,
    reasons: [`${id} reason`],
  };
}

describe("hirify scoring", () => {
  it("computes a weighted score", () => {
    assert.equal(
      computeWeightedScore(
        { stack: 100, role: 100, terms: 100, grade: 100, domain: 100 },
        scoring.weights,
      ),
      100,
    );
    assert.equal(
      computeWeightedScore(
        { stack: 0, role: 0, terms: 0, grade: 0, domain: 0 },
        scoring.weights,
      ),
      0,
    );
  });

  it("marks a profile ineligible on a deal-breaker or low score", () => {
    const result = parseHirifyScoreResponse(
      {
        language: "en",
        profiles: [
          profilePayload("ai_engineer", 90, ["ML research"]),
          profilePayload("fullstack", 50),
        ],
      },
      hirifyConfig.profiles,
      scoring,
    );
    assert.equal(result.language, "en");
    assert.equal(result.profiles[0].eligible, false);
    assert.equal(result.profiles[1].eligible, false);
  });

  it("rejects a response missing a profile", () => {
    assert.throws(() =>
      parseHirifyScoreResponse(
        { language: "ru", profiles: [profilePayload("fullstack", 90)] },
        hirifyConfig.profiles,
        scoring,
      ),
    );
  });
});

describe("selectHirifyProfile", () => {
  const score = (profileId: "ai_engineer" | "fullstack", value: number, eligible = true) => ({
    profileId,
    criteria: { stack: value, role: value, terms: value, grade: value, domain: value },
    score: value,
    dealBreakers: [],
    reasons: [],
    eligible,
  });

  it("picks the higher score", () => {
    const picked = selectHirifyProfile(
      [score("ai_engineer", 90), score("fullstack", 80)],
      "fullstack",
      5,
    );
    assert.equal(picked?.profileId, "ai_engineer");
  });

  it("uses the default profile within the tie margin", () => {
    const picked = selectHirifyProfile(
      [score("ai_engineer", 84), score("fullstack", 80)],
      "fullstack",
      5,
    );
    assert.equal(picked?.profileId, "fullstack");
    assert.equal(picked?.tieUsed, true);
  });

  it("returns nothing when no profile is eligible", () => {
    assert.equal(
      selectHirifyProfile(
        [score("ai_engineer", 90, false), score("fullstack", 90, false)],
        "fullstack",
        5,
      ),
      undefined,
    );
  });
});

describe("validateHirifyConfig", () => {
  it("accepts the repository config", () => {
    validateHirifyConfig(hirifyConfig);
  });

  it("rejects an unknown filter key", () => {
    assert.throws(() =>
      validateHirifyConfig({
        ...hirifyConfig,
        searches: [
          {
            name: "bad",
            filters: { remote_type: "remote" } as never,
          },
        ],
      }),
    );
  });
});
