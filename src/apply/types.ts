import type { TApplyProfileId } from "../config/types.ts";

export type TApplyChannel = "telegram" | "email";

export interface IApplyTarget {
  channel: TApplyChannel;
  recipient: string;
}

export interface IProfileCoverLetter {
  coverLetterText: string;
  candidateProfilePrompt?: string;
}

export interface IResolvedApplyAssets {
  coverLetterText: string;
  resumePathByProfile: Record<TApplyProfileId, string>;
  /** Profiles with their own letter; others use coverLetterText */
  coverLetterByProfile?: Partial<Record<TApplyProfileId, IProfileCoverLetter>>;
}
