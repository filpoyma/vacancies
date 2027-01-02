import type { IFiltersConfig } from "../config/types.ts";
import { textContainsKeyword, textMentionsJunior } from "./keywordMatch.ts";
import { normalizeSkill, normalizeText } from "./normalizer.ts";
import { findRoleMatch } from "./roleMatch.ts";
import type { IMatchResult, IParsedVacancy, IVacancyMatcher } from "./types.ts";

const SKILL_WEIGHTS: Record<string, number> = {
  react: 20,
  typescript: 15,
  javascript: 15,
  "node.js": 15,
  "react native": 15,
};

const ROLE_KEYWORD_WEIGHT = 10;
const REMOTE_WEIGHT = 15;
const FULLSTACK_WEIGHT = 10;
const EXCLUDED_KEYWORD_PENALTY = -30;
const OFFICE_ONLY_PENALTY = -25;
const REMOTE_REQUIRED_PENALTY = -25;

const OFFICE_ONLY_PATTERNS = [
  /\boffice\s+only\b/i,
  /только\s+офис/i,
  /в\s+офисе/i,
];

const AI_ENGINEER_ROLE_WEIGHT = 40;
const AI_ENGINEER_SKILL_WEIGHT = 15;
const AI_ENGINEER_TITLE_PATTERNS: RegExp[] = [
  /(?<![\p{L}])(?:gen ?ai|ai|llm|rag|ии)(?:[\s/-]+(?:agents?|software|solutions?|application))?[\s-]*(?:engineer|developer|инженер|разработчик)/u,
  /(?:разработчик|инженер)\S*\s+(?:по\s+)?(?:gen ?ai|ai|llm|rag|ии)(?![\p{L}])/u,
];
const AI_ENGINEER_EXCLUDED_TITLE =
  /research|scientist|trainer|tutor|тренер|manager|менеджер|junior|джуниор|\bintern(?:ship)?\b|стаж[её]р|стажировк|trainee/;
const AI_ENGINEER_SKILLS: Array<[string, RegExp]> = [
  ["llm", /\bllm/],
  ["rag", /\brag\b/],
  ["langchain/langgraph", /\blang(?:chain|graph)\b/],
  ["ai agents", /agentic|ai[\s-]agents?|llm[\s-]agents?|(?:ai|ии|llm)[\s-]*агент|агентн|tool[\s-]calling/],
  ["llm api", /openai|anthropic|yandexgpt|gigachat|vllm|ollama/],
  ["vector db", /pgvector|qdrant|vector (?:db|database|search)|векторн/],
];
const AI_ENGINEER_EXCLUDED_KEYWORDS = ["Kotlin", ".NET", "WordPress", "Java"];

/** Explicit AI/LLM engineering role in a vacancy title. */
export function isAiEngineerTitle(title: string | undefined): boolean {
  if (title === undefined) {
    return false;
  }
  const normalized = normalizeText(title);
  return (
    !AI_ENGINEER_EXCLUDED_TITLE.test(normalized) &&
    AI_ENGINEER_TITLE_PATTERNS.some((pattern) => pattern.test(normalized))
  );
}

export class RuleBasedMatcher implements IVacancyMatcher {
  private readonly filters: IFiltersConfig;
  private readonly aiEngineerEnabled: boolean;

  constructor(filters: IFiltersConfig, aiEngineerEnabled = false) {
    this.filters = filters;
    this.aiEngineerEnabled = aiEngineerEnabled;
  }

  private matchAiEngineer(vacancy: IParsedVacancy): IMatchResult | undefined {
    if (!this.aiEngineerEnabled || !isAiEngineerTitle(vacancy.title)) {
      return undefined;
    }
    const haystack = normalizeText(`${vacancy.title ?? ""} ${vacancy.description}`);
    if (
      AI_ENGINEER_EXCLUDED_KEYWORDS.some((keyword) =>
        textContainsKeyword(haystack, keyword),
      )
    ) {
      return undefined;
    }

    let score = AI_ENGINEER_ROLE_WEIGHT;
    const reasons = [`+${AI_ENGINEER_ROLE_WEIGHT} role: AI Engineer`];
    for (const [label, pattern] of AI_ENGINEER_SKILLS) {
      if (pattern.test(haystack)) {
        score += AI_ENGINEER_SKILL_WEIGHT;
        reasons.push(`+${AI_ENGINEER_SKILL_WEIGHT} ${label}`);
      }
    }
    if (this.filters.remoteOnly && vacancy.remote !== true) {
      score += REMOTE_REQUIRED_PENALTY;
      reasons.push(`${REMOTE_REQUIRED_PENALTY} remote required`);
    }

    if (score < this.filters.minMatchScore) {
      return undefined;
    }
    return { score: Math.min(score, 100), isRelevant: true, reasons, isAiEngineer: true };
  }

  async match(vacancy: IParsedVacancy): Promise<IMatchResult> {
    if (textMentionsJunior(vacancy.title, vacancy.description)) {
      return { score: 0, isRelevant: false, reasons: ["junior"] };
    }

    const aiEngineerMatch = this.matchAiEngineer(vacancy);
    if (aiEngineerMatch !== undefined) {
      return aiEngineerMatch;
    }

    let score = 0;
    const reasons: string[] = [];
    const haystack = normalizeText(
      [vacancy.title, vacancy.company, vacancy.description].filter(Boolean).join(" "),
    );
    const skillSet = new Set(vacancy.skills.map((skill) => normalizeSkill(skill)));

    for (const skill of this.filters.skills) {
      const canonical = normalizeSkill(skill);
      const weight = SKILL_WEIGHTS[canonical];
      if (weight === undefined) {
        continue;
      }

      const matched =
        skillSet.has(canonical) || haystack.includes(normalizeText(skill));
      if (!matched) {
        continue;
      }

      score += weight;
      reasons.push(`+${weight} ${canonical}`);
    }

    const roleMatch = findRoleMatch(haystack, this.filters.roles);
    if (roleMatch !== undefined) {
      score += ROLE_KEYWORD_WEIGHT;
      reasons.push(`+${ROLE_KEYWORD_WEIGHT} role: ${roleMatch.label}`);
    }

    if (haystack.includes("fullstack") || haystack.includes("full stack")) {
      score += FULLSTACK_WEIGHT;
      reasons.push(`+${FULLSTACK_WEIGHT} fullstack`);
    }

    if (vacancy.remote === true) {
      score += REMOTE_WEIGHT;
      reasons.push(`+${REMOTE_WEIGHT} remote`);
    }

    if (this.filters.remoteOnly && vacancy.remote !== true) {
      score += REMOTE_REQUIRED_PENALTY;
      reasons.push(`${REMOTE_REQUIRED_PENALTY} remote required`);
    }

    for (const keyword of this.filters.excludedKeywords) {
      if (textContainsKeyword(haystack, keyword)) {
        score += EXCLUDED_KEYWORD_PENALTY;
        reasons.push(`${EXCLUDED_KEYWORD_PENALTY} ${keyword}`);
      }
    }

    if (
      this.filters.remoteOnly &&
      OFFICE_ONLY_PATTERNS.some((pattern) => pattern.test(haystack))
    ) {
      score += OFFICE_ONLY_PENALTY;
      reasons.push(`${OFFICE_ONLY_PENALTY} office only`);
    }

    const isRelevant = score >= this.filters.minMatchScore;

    return {
      score,
      isRelevant,
      reasons,
    };
  }
}
