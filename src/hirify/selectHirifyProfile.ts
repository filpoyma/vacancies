import type { IHirifyProfileScore } from "./scoreVacancy.ts";
import type { THirifyProfileId } from "./types.ts";

export interface IHirifyProfileSelection {
  profileId: THirifyProfileId;
  score: number;
  reasons: string[];
  dealBreakers: string[];
  tieUsed: boolean;
}

export function selectHirifyProfile(
  scores: IHirifyProfileScore[],
  defaultProfile: THirifyProfileId,
  tieMargin: number,
): IHirifyProfileSelection | undefined {
  const eligible = scores.filter((item) => item.eligible);
  if (eligible.length === 0) {
    return undefined;
  }

  const ranked = [...eligible].sort((left, right) => right.score - left.score);
  const best = ranked[0];
  const fallback = eligible.find((item) => item.profileId === defaultProfile);

  if (
    fallback !== undefined &&
    best.profileId !== defaultProfile &&
    best.score - fallback.score <= tieMargin
  ) {
    return {
      profileId: fallback.profileId,
      score: fallback.score,
      reasons: fallback.reasons,
      dealBreakers: fallback.dealBreakers,
      tieUsed: true,
    };
  }

  return {
    profileId: best.profileId,
    score: best.score,
    reasons: best.reasons,
    dealBreakers: best.dealBreakers,
    tieUsed: false,
  };
}
