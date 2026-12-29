import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  buildVacancySearchParams,
  parseAccountStatus,
  parseRevealResult,
  parseVacancyCard,
  parseVacancyDetail,
} from "../src/hirify/client.ts";

describe("hirify client parsing", () => {
  it("serializes filters as comma-separated query params", () => {
    const params = buildVacancySearchParams(
      { skills: ["React", "TypeScript"], worldwide_remote: true, salary_from: 100 },
      2,
      50,
    );
    assert.equal(params.get("skills"), "React,TypeScript");
    assert.equal(params.get("worldwide_remote"), "true");
    assert.equal(params.get("salary_from"), "100");
    assert.equal(params.get("page"), "2");
  });

  it("parses a vacancy card", () => {
    const card = parseVacancyCard({
      vacancy_id: 42,
      slug: "react-dev-42",
      title: "React Developer",
      can_apply_directly: true,
      skills: ["React"],
      grades: ["senior"],
      work_format: ["remote"],
    });
    assert.equal(card.vacancyId, 42);
    assert.equal(card.canApplyDirectly, true);
    assert.equal(card.hasApplied, false);
  });

  it("parses vacancy detail text", () => {
    const detail = parseVacancyDetail({
      vacancy_id: 7,
      slug: "ai-7",
      title: "AI Engineer",
      description: "Build RAG",
      requirements: "LangChain",
      company: { name: "Acme" },
    });
    assert.equal(detail.company, "Acme");
    assert.match(detail.description, /Build RAG/);
    assert.match(detail.description, /LangChain/);
    assert.equal(detail.url, "https://hirify.me/jobs/ai-7");
  });

  it("keeps the vacancy url returned by the API", () => {
    const detail = parseVacancyDetail({
      vacancy_id: 7,
      slug: "ai-7",
      title: "AI Engineer",
      description: "Build RAG",
      url: "https://hirify.me/jobs/ai-7?utm_source=agent-api",
    });
    assert.equal(detail.url, "https://hirify.me/jobs/ai-7?utm_source=agent-api");
  });

  it("detects reveal destinations", () => {
    assert.deepEqual(
      { kind: parseRevealResult({ email: "hr@example.com" }).kind },
      { kind: "email" },
    );
    assert.equal(parseRevealResult({ telegram: "@recruiter" }).kind, "telegram");
    assert.equal(parseRevealResult({ url: "https://example.com/apply" }).kind, "link");
    assert.equal(parseRevealResult({}).kind, "unknown");
  });

  it("reads email from Hirify contacts and prefers it over other channels", () => {
    const emailOnly = parseRevealResult({
      vacancy_id: 1,
      contacts: [{ type: "email", value: "HR@Example.com", short_code: "abc" }],
    });
    assert.equal(emailOnly.kind, "email");
    assert.equal(emailOnly.value, "hr@example.com");

    const mixed = parseRevealResult({
      contacts: [
        { type: "telegram", value: "recruiter_name" },
        { type: "url", value: "https://example.com/apply" },
        { type: "email", value: "jobs@company.com" },
      ],
    });
    assert.equal(mixed.kind, "email");
    assert.equal(mixed.value, "jobs@company.com");
  });

  it("reads telegram and url contacts from the Hirify contacts array", () => {
    assert.deepEqual(
      parseRevealResult({
        contacts: [{ type: "telegram", value: "recruiter_name" }],
      }),
      {
        kind: "telegram",
        value: "recruiter_name",
        raw: { contacts: [{ type: "telegram", value: "recruiter_name" }] },
      },
    );
    assert.equal(
      parseRevealResult({
        contacts: [{ type: "url", value: "https://example.com/apply" }],
      }).kind,
      "link",
    );
    assert.equal(
      parseRevealResult({
        contacts: [{ type: "url", value: "mailto:jobs@company.com" }],
      }).kind,
      "email",
    );
  });

  it("reads remaining quotas from account status", () => {
    const status = parseAccountStatus({
      quota: {
        read: { remaining: 999 },
        reveal: { remaining: 100 },
        apply: { remaining: 100 },
        requests: { remaining: 4999 },
      },
    });
    assert.equal(status.readsRemaining, 999);
    assert.equal(status.revealsRemaining, 100);
    assert.equal(status.appliesRemaining, 100);
    assert.equal(status.requestsRemaining, 4999);
  });
});
