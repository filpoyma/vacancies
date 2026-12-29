import { access, readFile } from "node:fs/promises";
import { resolve } from "node:path";
import type { IApplyConfig, TApplyProfileId } from "../config/types.ts";
import { getProjectRoot } from "../utils/projectRoot.ts";
import type { IProfileCoverLetter, IResolvedApplyAssets } from "./types.ts";

async function assertReadableFile(absolutePath: string): Promise<void> {
  await access(absolutePath);
}

async function readCoverLetter(absolutePath: string): Promise<string> {
  await assertReadableFile(absolutePath);
  return (await readFile(absolutePath, "utf8")).trim();
}

export async function loadApplyAssets(
  config: IApplyConfig,
  aiEngineerPrompt?: string,
): Promise<IResolvedApplyAssets> {
  const root = getProjectRoot();
  const resumePathByProfile = {
    frontend: resolve(root, config.profiles.frontend.resumePath),
    fullstack: resolve(root, config.profiles.fullstack.resumePath),
    ai: resolve(root, config.profiles.ai.resumePath),
  };

  const coverLetterText = await readCoverLetter(resolve(root, config.coverLetterPath));
  const coverLetterByProfile: Partial<Record<TApplyProfileId, IProfileCoverLetter>> = {};

  for (const id of ["frontend", "fullstack", "ai"] as const) {
    await assertReadableFile(resumePathByProfile[id]);
    const profileLetterPath = config.profiles[id].coverLetterPath;
    if (profileLetterPath !== undefined) {
      coverLetterByProfile[id] = {
        coverLetterText: await readCoverLetter(resolve(root, profileLetterPath)),
        candidateProfilePrompt: id === "ai" ? aiEngineerPrompt : undefined,
      };
    }
  }

  return { coverLetterText, resumePathByProfile, coverLetterByProfile };
}

/** A profile with its own letter never inherits the default candidate prompt. */
export function resolveProfileCoverLetter(
  assets: IResolvedApplyAssets,
  profile: TApplyProfileId,
  defaultPrompt?: string,
): IProfileCoverLetter {
  return (
    assets.coverLetterByProfile?.[profile] ?? {
      coverLetterText: assets.coverLetterText,
      candidateProfilePrompt: defaultPrompt,
    }
  );
}
