import type {
  IHirifyAccountStatus,
  IHirifyApplicationRecord,
  IHirifyPage,
  IHirifyProfileSummary,
  IHirifyRevealResult,
  IHirifyVacancyCard,
  IHirifyVacancyDetail,
  THirifyFilters,
  THirifyRevealKind,
} from "./types.ts";

const BASE_URL = "https://api.hirify.me/api/agent";
const REQUEST_TIMEOUT_MS = 30_000;
const READ_RETRY_ATTEMPTS = 3;

export class HirifyApiError extends Error {
  readonly code: string;
  readonly httpStatus: number;
  readonly retryable: boolean;
  readonly retryAfter?: number;
  readonly noticeTitle?: string;
  readonly noticeMessage?: string;

  constructor(input: {
    code: string;
    message: string;
    httpStatus: number;
    retryable: boolean;
    retryAfter?: number;
    noticeTitle?: string;
    noticeMessage?: string;
  }) {
    super(input.message);
    this.name = "HirifyApiError";
    this.code = input.code;
    this.httpStatus = input.httpStatus;
    this.retryable = input.retryable;
    this.retryAfter = input.retryAfter;
    this.noticeTitle = input.noticeTitle;
    this.noticeMessage = input.noticeMessage;
  }

  get isLimit(): boolean {
    return (
      this.code === "rate_limited" ||
      this.code === "quota_exhausted" ||
      this.code === "reasonable_rate_limit_exceeded" ||
      this.httpStatus === 429
    );
  }

  get isActionRequired(): boolean {
    return this.code === "action_required";
  }
}

function asRecord(value: unknown): Record<string, unknown> | undefined {
  if (typeof value === "object" && value !== null && !Array.isArray(value)) {
    return value as Record<string, unknown>;
  }
  return undefined;
}

function asString(value: unknown): string | undefined {
  if (typeof value !== "string") {
    return undefined;
  }
  const trimmed = value.trim();
  return trimmed === "" ? undefined : trimmed;
}

function asNumber(value: unknown): number | undefined {
  if (typeof value === "number" && Number.isFinite(value)) {
    return value;
  }
  if (typeof value === "string" && value.trim() !== "") {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : undefined;
  }
  return undefined;
}

function asBoolean(value: unknown): boolean {
  return value === true;
}

function asStringArray(value: unknown): string[] {
  if (!Array.isArray(value)) {
    return [];
  }
  return value.filter((item): item is string => typeof item === "string");
}

function firstString(record: Record<string, unknown>, keys: string[]): string | undefined {
  for (const key of keys) {
    const value = asString(record[key]);
    if (value !== undefined) {
      return value;
    }
  }
  return undefined;
}

function remainingFrom(value: unknown): number | undefined {
  const direct = asNumber(value);
  if (direct !== undefined) {
    return direct;
  }
  const record = asRecord(value);
  if (record === undefined) {
    return undefined;
  }
  return (
    asNumber(record.remaining) ??
    asNumber(record.left) ??
    asNumber(record.available)
  );
}

function findQuota(raw: Record<string, unknown>, keys: string[]): number | undefined {
  const quota = asRecord(raw.quota);
  if (quota !== undefined) {
    for (const key of keys) {
      const found = remainingFrom(quota[key]);
      if (found !== undefined) {
        return found;
      }
    }
  }
  for (const key of keys) {
    const found = remainingFrom(raw[key]);
    if (found !== undefined) {
      return found;
    }
  }
  return undefined;
}

export function serializeFilterValue(value: string | number | boolean | string[]): string {
  if (Array.isArray(value)) {
    return value.join(",");
  }
  return String(value);
}

export function buildVacancySearchParams(
  filters: THirifyFilters,
  page: number,
  perPage: number,
): URLSearchParams {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(filters)) {
    if (value === undefined) {
      continue;
    }
    params.set(key, serializeFilterValue(value));
  }
  params.set("page", String(page));
  params.set("per_page", String(perPage));
  return params;
}

export function parseVacancyCard(raw: unknown): IHirifyVacancyCard {
  const record = asRecord(raw);
  if (record === undefined) {
    throw new Error("Hirify vacancy card is not an object");
  }
  const vacancyId = asNumber(record.vacancy_id);
  const slug = asString(record.slug);
  const title = asString(record.title);
  if (vacancyId === undefined || slug === undefined || title === undefined) {
    throw new Error("Hirify vacancy card is missing vacancy_id, slug or title");
  }

  return {
    vacancyId,
    slug,
    title,
    canApplyDirectly: asBoolean(record.can_apply_directly),
    hasApplied: asBoolean(record.has_applied),
    inTracker: asBoolean(record.in_tracker),
    skills: asStringArray(record.skills),
    grades: asStringArray(record.grades),
    workFormat: asStringArray(record.work_format),
    vacancyLanguage: asString(record.vacancy_language),
  };
}

function collectDescription(record: Record<string, unknown>): string {
  const parts = [
    firstString(record, ["description", "text", "body", "content"]),
    firstString(record, ["requirements"]),
    firstString(record, ["responsibilities"]),
    firstString(record, ["conditions"]),
  ].filter((part): part is string => part !== undefined);

  if (parts.length > 0) {
    return parts.join("\n\n");
  }

  return JSON.stringify(record);
}

export function parseVacancyDetail(raw: unknown): IHirifyVacancyDetail {
  const record = asRecord(raw);
  if (record === undefined) {
    throw new Error("Hirify vacancy detail is not an object");
  }

  const card = parseVacancyCard({
    vacancy_id: record.vacancy_id ?? record.id,
    slug: record.slug,
    title: record.title,
    can_apply_directly: record.can_apply_directly,
    has_applied: record.has_applied,
    in_tracker: record.in_tracker,
    skills: record.skills,
    grades: record.grades,
    work_format: record.work_format,
    vacancy_language: record.vacancy_language,
  });

  const companyRecord = asRecord(record.company);
  const company =
    firstString(record, ["company_name", "company_title"]) ??
    (companyRecord !== undefined ? asString(companyRecord.name) : asString(record.company));

  return {
    ...card,
    company,
    description: collectDescription(record),
    applicationInstructions: firstString(record, [
      "application_instructions",
      "apply_instructions",
    ]),
    url: asString(record.url) ?? `https://hirify.me/jobs/${card.slug}`,
    raw: record,
  };
}

const EMAIL_VALUE_PATTERN = /[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}/i;

function detectRevealKind(value: string): THirifyRevealKind {
  if (extractEmailAddress(value) !== undefined) {
    return "email";
  }
  if (
    value.startsWith("@") ||
    /(?:https?:\/\/)?t\.me\//i.test(value) ||
    /^[A-Za-z][A-Za-z0-9_]{4,31}$/.test(value)
  ) {
    return "telegram";
  }
  if (/^https?:\/\//i.test(value)) {
    return "link";
  }
  return "unknown";
}

function extractEmailAddress(value: string): string | undefined {
  const withoutMailto = value.replace(/^mailto:/i, "").split("?")[0] ?? value;
  const match = withoutMailto.match(EMAIL_VALUE_PATTERN);
  return match === null ? undefined : match[0].toLowerCase();
}

function contactKindFromType(type: string | undefined): THirifyRevealKind | undefined {
  if (type === undefined) {
    return undefined;
  }
  const normalized = type.trim().toLowerCase();
  if (normalized === "email" || normalized === "mail") {
    return "email";
  }
  if (normalized === "telegram" || normalized === "dm") {
    return "telegram";
  }
  if (
    normalized === "url" ||
    normalized === "link" ||
    normalized === "linkedin" ||
    normalized === "linkedin_url" ||
    normalized === "application_url"
  ) {
    return "link";
  }
  return undefined;
}

function parseRevealContacts(
  rawContacts: unknown,
  record: Record<string, unknown>,
): IHirifyRevealResult | undefined {
  if (!Array.isArray(rawContacts) || rawContacts.length === 0) {
    return undefined;
  }

  const parsed: Array<{ kind: THirifyRevealKind; value: string }> = [];
  for (const item of rawContacts) {
    const contact = asRecord(item);
    if (contact === undefined) {
      continue;
    }
    const value =
      firstString(contact, ["value", "email", "mail", "telegram", "url", "link"]) ??
      undefined;
    if (value === undefined) {
      continue;
    }

    const email = extractEmailAddress(value);
    const typedKind = contactKindFromType(asString(contact.type));
    if (typedKind === "email" || email !== undefined) {
      parsed.push({ kind: "email", value: email ?? value.toLowerCase() });
      continue;
    }
    parsed.push({
      kind: typedKind ?? detectRevealKind(value),
      value,
    });
  }

  const emailContact = parsed.find((item) => item.kind === "email");
  if (emailContact !== undefined) {
    return { kind: "email", value: emailContact.value, raw: record };
  }
  const telegramContact = parsed.find((item) => item.kind === "telegram");
  if (telegramContact !== undefined) {
    return { kind: "telegram", value: telegramContact.value, raw: record };
  }
  const linkContact = parsed.find((item) => item.kind === "link");
  if (linkContact !== undefined) {
    return { kind: "link", value: linkContact.value, raw: record };
  }
  if (parsed[0] !== undefined) {
    return { kind: parsed[0].kind, value: parsed[0].value, raw: record };
  }
  return undefined;
}

export function parseRevealResult(raw: unknown): IHirifyRevealResult {
  const record = asRecord(raw) ?? {};
  const fromContacts = parseRevealContacts(record.contacts, record);
  if (fromContacts !== undefined) {
    return fromContacts;
  }

  const nested =
    asRecord(record.contact) ??
    asRecord(record.destination) ??
    asRecord(record.apply) ??
    record;

  const email = firstString(nested, ["email", "mail"]);
  if (email !== undefined) {
    return {
      kind: "email",
      value: extractEmailAddress(email) ?? email.toLowerCase(),
      raw: record,
    };
  }

  const telegram = firstString(nested, [
    "telegram",
    "telegram_username",
    "username",
  ]);
  if (telegram !== undefined) {
    return { kind: "telegram", value: telegram, raw: record };
  }

  const link = firstString(nested, [
    "url",
    "link",
    "apply_url",
    "application_url",
    "href",
  ]);
  if (link !== undefined) {
    const emailFromLink = extractEmailAddress(link);
    if (emailFromLink !== undefined) {
      return { kind: "email", value: emailFromLink, raw: record };
    }
    return { kind: "link", value: link, raw: record };
  }

  const value = firstString(nested, ["value", "contact", "address", "destination"]);
  if (value !== undefined) {
    const kind = detectRevealKind(value);
    return {
      kind,
      value: kind === "email" ? (extractEmailAddress(value) ?? value.toLowerCase()) : value,
      raw: record,
    };
  }

  return { kind: "unknown", raw: record };
}

export function parseProfileSummary(raw: unknown): IHirifyProfileSummary {
  const record = asRecord(raw);
  if (record === undefined) {
    throw new Error("Hirify profile is not an object");
  }
  const profileId = asNumber(record.profile_id);
  if (profileId === undefined) {
    throw new Error("Hirify profile is missing profile_id");
  }
  return {
    profileId,
    name: asString(record.name),
    title: asString(record.title),
    status: asString(record.status) ?? "unknown",
    isComplete: record.is_complete === true,
  };
}

export function parseAccountStatus(raw: unknown): IHirifyAccountStatus {
  const record = asRecord(raw) ?? {};
  return {
    raw: record,
    readsRemaining: findQuota(record, ["read", "reads"]),
    revealsRemaining: findQuota(record, ["reveal", "reveals"]),
    appliesRemaining: findQuota(record, ["apply", "applies"]),
    requestsRemaining: findQuota(record, ["requests"]),
  };
}

function parseApplicationRecord(raw: unknown): IHirifyApplicationRecord {
  const record = asRecord(raw) ?? {};
  const vacancy = asRecord(record.vacancy);
  return {
    slug:
      asString(record.slug) ??
      asString(record.vacancy_slug) ??
      (vacancy !== undefined ? asString(vacancy.slug) : undefined),
    vacancyId:
      asNumber(record.vacancy_id) ??
      (vacancy !== undefined ? asNumber(vacancy.vacancy_id) : undefined),
    raw: record,
  };
}

function parsePageMeta(meta: unknown, fallbackPage: number, itemCount: number): {
  page: number;
  lastPage: number;
  total: number;
} {
  const record = asRecord(meta) ?? {};
  const page = asNumber(record.page) ?? fallbackPage;
  const lastPage = asNumber(record.last_page) ?? page;
  const total = asNumber(record.total) ?? itemCount;
  return { page, lastPage, total };
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

export interface IHirifyClient {
  getAccountStatus(): Promise<IHirifyAccountStatus>;
  getFilterGuide(section?: string): Promise<string>;
  previewFilters(filters: THirifyFilters): Promise<IHirifyPage<IHirifyVacancyCard>>;
  searchVacancies(
    filters: THirifyFilters,
    page: number,
    perPage?: number,
  ): Promise<IHirifyPage<IHirifyVacancyCard>>;
  readVacancy(vacancyId: number): Promise<IHirifyVacancyDetail>;
  revealVacancy(vacancyId: number): Promise<IHirifyRevealResult>;
  applyToVacancy(
    slug: string,
    profileId: number,
    coverLetter: string,
  ): Promise<Record<string, unknown>>;
  listProfiles(): Promise<IHirifyProfileSummary[]>;
  readProfile(profileId: number): Promise<Record<string, unknown>>;
  listApplications(): Promise<IHirifyApplicationRecord[]>;
  getApplicationGuidance(): Promise<string>;
}

export function createHirifyClient(apiKey: string): IHirifyClient {
  async function request(
    method: "GET" | "POST",
    path: string,
    options?: {
      query?: URLSearchParams;
      body?: unknown;
      retryReads?: boolean;
    },
  ): Promise<{ data: unknown; meta: unknown }> {
    const url = new URL(`${BASE_URL}${path}`);
    if (options?.query !== undefined) {
      url.search = options.query.toString();
    }

    const attempts = options?.retryReads === true && method === "GET" ? READ_RETRY_ATTEMPTS : 1;
    let lastError: unknown;

    for (let attempt = 1; attempt <= attempts; attempt += 1) {
      try {
        const response = await fetch(url, {
          method,
          headers: {
            Authorization: `Bearer ${apiKey}`,
            Accept: "application/json",
            ...(options?.body !== undefined ? { "Content-Type": "application/json" } : {}),
          },
          body: options?.body !== undefined ? JSON.stringify(options.body) : undefined,
          signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
        });

        const payload: unknown = await response.json().catch(() => undefined);
        const envelope = asRecord(payload);

        if (!response.ok || envelope?.ok === false) {
          const errorRecord = asRecord(envelope?.error) ?? {};
          const notice = asRecord(errorRecord.notice);
          throw new HirifyApiError({
            code: asString(errorRecord.code) ?? `http_${response.status}`,
            message:
              asString(errorRecord.message) ??
              `Hirify HTTP ${response.status} for ${method} ${path}`,
            httpStatus: asNumber(errorRecord.http_status) ?? response.status,
            retryable: errorRecord.retryable === true || response.status >= 500,
            retryAfter: asNumber(errorRecord.retry_after),
            noticeTitle: notice !== undefined ? asString(notice.title) : undefined,
            noticeMessage: notice !== undefined ? asString(notice.message) : undefined,
          });
        }

        return { data: envelope?.data, meta: envelope?.meta };
      } catch (error: unknown) {
        lastError = error;
        const retryable =
          error instanceof HirifyApiError
            ? error.retryable && !error.isLimit && !error.isActionRequired
            : true;
        if (!retryable || attempt === attempts) {
          throw error;
        }
        await sleep(500 * attempt);
      }
    }

    throw lastError instanceof Error ? lastError : new Error("Hirify request failed");
  }

  function parseCards(data: unknown): IHirifyVacancyCard[] {
    if (!Array.isArray(data)) {
      return [];
    }
    return data.map(parseVacancyCard);
  }

  return {
    async getAccountStatus() {
      const { data } = await request("GET", "/me", { retryReads: true });
      return parseAccountStatus(data);
    },

    async getFilterGuide(section?: string) {
      const query = new URLSearchParams();
      if (section !== undefined && section.trim() !== "") {
        query.set("section", section.trim());
      }
      const { data } = await request("GET", "/filters/guide", {
        query,
        retryReads: true,
      });
      const record = asRecord(data);
      return (
        (record !== undefined
          ? firstString(record, ["text", "guide", "content"])
          : asString(data)) ?? JSON.stringify(data, null, 2)
      );
    },

    async previewFilters(filters: THirifyFilters) {
      const { data, meta } = await request("POST", "/filters/preview", {
        body: { filters },
      });
      const items = parseCards(data);
      return { items, ...parsePageMeta(meta, 1, items.length) };
    },

    async searchVacancies(filters, page, perPage = 50) {
      const { data, meta } = await request("GET", "/vacancies", {
        query: buildVacancySearchParams(filters, page, perPage),
        retryReads: true,
      });
      const items = parseCards(data);
      return { items, ...parsePageMeta(meta, page, items.length) };
    },

    async readVacancy(vacancyId: number) {
      const { data } = await request("GET", `/vacancies/${vacancyId}`, {
        retryReads: true,
      });
      return parseVacancyDetail(data);
    },

    async revealVacancy(vacancyId: number) {
      const { data } = await request("POST", `/vacancies/${vacancyId}/reveal`);
      return parseRevealResult(data);
    },

    async applyToVacancy(slug, profileId, coverLetter) {
      const { data } = await request(
        "POST",
        `/vacancies/${encodeURIComponent(slug)}/apply`,
        {
          body: { profile_id: profileId, cover_letter: coverLetter },
        },
      );
      return asRecord(data) ?? {};
    },

    async listProfiles() {
      const { data } = await request("GET", "/profiles", { retryReads: true });
      const list = Array.isArray(data) ? data : [];
      return list.map(parseProfileSummary);
    },

    async readProfile(profileId: number) {
      const { data } = await request("GET", `/profiles/${profileId}`, {
        retryReads: true,
      });
      return asRecord(data) ?? {};
    },

    async listApplications() {
      const records: IHirifyApplicationRecord[] = [];
      let page = 1;
      let lastPage = 1;
      do {
        const query = new URLSearchParams({
          page: String(page),
          per_page: "50",
        });
        const { data, meta } = await request("GET", "/applications", {
          query,
          retryReads: true,
        });
        const items = Array.isArray(data) ? data : [];
        records.push(...items.map(parseApplicationRecord));
        lastPage = parsePageMeta(meta, page, items.length).lastPage;
        page += 1;
      } while (page <= lastPage && page <= 20);
      return records;
    },

    async getApplicationGuidance() {
      const { data } = await request("GET", "/application-guidance", {
        retryReads: true,
      });
      const record = asRecord(data);
      return (
        (record !== undefined
          ? firstString(record, ["text", "guidance", "content"])
          : asString(data)) ?? ""
      );
    },
  };
}
