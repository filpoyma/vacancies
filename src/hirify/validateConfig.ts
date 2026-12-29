import {
  HIRIFY_FILTER_KEYS,
  HIRIFY_SCORE_CRITERIA,
  type IHirifyConfig,
  type THirifyProfileId,
} from "./types.ts";

const FILTER_KEY_SET = new Set<string>(HIRIFY_FILTER_KEYS);
const PROFILE_IDS = new Set<THirifyProfileId>(["ai_engineer", "fullstack"]);
const TIME_PATTERN = /^([01]\d|2[0-3]):[0-5]\d$/;

function fail(message: string): never {
  throw new Error(`config/hirify.ts: ${message}`);
}

function isValidTimeZone(timeZone: string): boolean {
  try {
    new Intl.DateTimeFormat("en-US", { timeZone });
    return true;
  } catch {
    return false;
  }
}

function validatePositiveInt(name: string, value: number): void {
  if (!Number.isInteger(value) || value < 0) {
    fail(`${name} must be a non-negative integer`);
  }
}

export function validateHirifyConfig(config: IHirifyConfig): void {
  if (config.schedule.times.length === 0) {
    fail("schedule.times must contain at least one HH:MM value");
  }
  const seenTimes = new Set<string>();
  for (const time of config.schedule.times) {
    if (!TIME_PATTERN.test(time)) {
      fail(`schedule.times must be HH:MM, got "${time}"`);
    }
    if (seenTimes.has(time)) {
      fail(`duplicate schedule time "${time}"`);
    }
    seenTimes.add(time);
  }
  if (!isValidTimeZone(config.schedule.timeZone)) {
    fail(`schedule.timeZone is not a valid IANA zone: "${config.schedule.timeZone}"`);
  }

  if (config.searches.length === 0) {
    fail("at least one search is required");
  }
  for (const search of config.searches) {
    if (search.name.trim() === "") {
      fail("every search needs a name");
    }
    for (const key of Object.keys(search.filters)) {
      if (!FILTER_KEY_SET.has(key)) {
        fail(`search "${search.name}" uses unknown filter key "${key}"`);
      }
    }
  }

  if (config.profiles.length === 0) {
    fail("at least one profile is required");
  }
  const seenIds = new Set<string>();
  for (const profile of config.profiles) {
    if (!PROFILE_IDS.has(profile.id)) {
      fail(`unknown profile id "${profile.id}"`);
    }
    if (seenIds.has(profile.id)) {
      fail(`duplicate profile id "${profile.id}"`);
    }
    seenIds.add(profile.id);
    if (profile.description.trim() === "") {
      fail(`profile "${profile.id}" needs a description`);
    }
    validatePositiveInt(`profile "${profile.id}" hirifyProfileId`, profile.hirifyProfileId);
  }
  if (!seenIds.has(config.defaultProfile)) {
    fail(`defaultProfile "${config.defaultProfile}" is not in profiles`);
  }
  validatePositiveInt("profileTieMargin", config.profileTieMargin);

  const { minApplyScore, weights } = config.scoring;
  if (!Number.isFinite(minApplyScore) || minApplyScore < 0 || minApplyScore > 100) {
    fail("scoring.minApplyScore must be between 0 and 100");
  }
  let weightSum = 0;
  for (const criterion of HIRIFY_SCORE_CRITERIA) {
    const weight = weights[criterion];
    if (!Number.isFinite(weight) || weight < 0) {
      fail(`scoring.weights.${criterion} must be a non-negative number`);
    }
    weightSum += weight;
  }
  if (weightSum <= 0) {
    fail("scoring.weights must sum to more than 0");
  }

  validatePositiveInt("limits.maxReadsPerRun", config.limits.maxReadsPerRun);
  validatePositiveInt("limits.maxRevealsPerRun", config.limits.maxRevealsPerRun);
  validatePositiveInt("limits.maxAppliesPerRun", config.limits.maxAppliesPerRun);
}
