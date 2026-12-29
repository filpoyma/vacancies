export const HIRIFY_FILTER_KEYS = [
  "search",
  "params",
  "sort_by",
  "period",
  "grade",
  "excluded_grade",
  "specializations",
  "excluded_specializations",
  "skills",
  "excluded_skills",
  "main_stack",
  "excluded_main_stack",
  "skills_match_type",
  "domains",
  "excluded_domains",
  "work_format",
  "excluded_work_format",
  "work_type",
  "excluded_work_type",
  "employee_type",
  "company_type",
  "excluded_company_type",
  "company_title",
  "english_level",
  "excluded_english_level",
  "vacancy_language",
  "excluded_vacancy_language",
  "languages",
  "excluded_languages",
  "known_languages",
  "countries",
  "excluded_countries",
  "relocation",
  "excluded_relocation",
  "any_relocation",
  "my_location",
  "include_location_unknown",
  "worldwide_remote",
  "remote_regions",
  "excluded_remote_regions",
  "city",
  "visa_sponsorship",
  "hide_visa_required",
  "salary_from",
  "show_no_salary",
  "currency",
  "excluded_currency",
  "sources",
  "contact_types",
  "excluded_contact_types",
  "only_direct_contact",
] as const;

export type THirifyFilterKey = (typeof HIRIFY_FILTER_KEYS)[number];

export type THirifyFilterValue = string | number | boolean | string[];

export type THirifyFilters = Partial<Record<THirifyFilterKey, THirifyFilterValue>>;

export type THirifyProfileId = "ai_engineer" | "fullstack";

export const HIRIFY_SCORE_CRITERIA = [
  "stack",
  "role",
  "terms",
  "grade",
  "domain",
] as const;

export type THirifyScoreCriterion = (typeof HIRIFY_SCORE_CRITERIA)[number];

export type THirifyScoreWeights = Record<THirifyScoreCriterion, number>;

export interface IHirifySearchConfig {
  name: string;
  filters: THirifyFilters;
}

export interface IHirifyProfileConfig {
  id: THirifyProfileId;
  /** profile_id from `npm run hirify:profiles`; 0 until configured */
  hirifyProfileId: number;
  /** Candidate description passed to the model when scoring this profile */
  description: string;
  /** Deal-breakers that rule out this profile only */
  dealBreakers: string[];
  /** Local PDF for email and Telegram applies; without it those channels only notify */
  resumePath?: string;
  coverLetterPath?: string;
}

export interface IHirifyScheduleConfig {
  /** HH:MM values in the given time zone; the job runs once per slot */
  times: string[];
  timeZone: string;
}

export interface IHirifyScoringConfig {
  minApplyScore: number;
  weights: THirifyScoreWeights;
  /** Deal-breakers that rule out the vacancy for every profile */
  dealBreakers: string[];
}

export interface IHirifyLimitsConfig {
  maxReadsPerRun: number;
  maxRevealsPerRun: number;
  maxAppliesPerRun: number;
}

export interface IHirifyConfig {
  enabled: boolean;
  /** Score and report only; nothing is sent, revealed or applied */
  dryRun: boolean;
  /** Topic in the notification group for Hirify messages; main chat when omitted or not found */
  topicTitle?: string;
  schedule: IHirifyScheduleConfig;
  searches: IHirifySearchConfig[];
  profiles: IHirifyProfileConfig[];
  defaultProfile: THirifyProfileId;
  /** Score gap within which defaultProfile wins */
  profileTieMargin: number;
  scoring: IHirifyScoringConfig;
  limits: IHirifyLimitsConfig;
}

export interface IHirifyVacancyCard {
  vacancyId: number;
  slug: string;
  title: string;
  canApplyDirectly: boolean;
  hasApplied: boolean;
  inTracker: boolean;
  skills: string[];
  grades: string[];
  workFormat: string[];
  vacancyLanguage?: string;
}

export interface IHirifyVacancyDetail extends IHirifyVacancyCard {
  company?: string;
  description: string;
  applicationInstructions?: string;
  url: string;
  raw: Record<string, unknown>;
}

export interface IHirifyPage<T> {
  items: T[];
  page: number;
  lastPage: number;
  total: number;
}

export interface IHirifyProfileSummary {
  profileId: number;
  name?: string;
  title?: string;
  status: string;
  isComplete: boolean;
}

export interface IHirifyAccountStatus {
  raw: Record<string, unknown>;
  readsRemaining?: number;
  revealsRemaining?: number;
  appliesRemaining?: number;
  requestsRemaining?: number;
}

export type THirifyRevealKind = "email" | "telegram" | "link" | "unknown";

export interface IHirifyRevealResult {
  kind: THirifyRevealKind;
  value?: string;
  raw: Record<string, unknown>;
}

export interface IHirifyApplicationRecord {
  slug?: string;
  vacancyId?: number;
  raw: Record<string, unknown>;
}
