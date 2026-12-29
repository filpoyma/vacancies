import { access, readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { getProjectRoot } from "../utils/projectRoot.ts";
import type { IHirifyProfileConfig, THirifyProfileId } from "./types.ts";

export interface IHirifyProfileAssets {
  resumePath: string;
  coverLetterText: string;
}

export type THirifyProfileAssetsMap = Partial<
  Record<THirifyProfileId, IHirifyProfileAssets>
>;

async function fileExists(absolutePath: string): Promise<boolean> {
  try {
    await access(absolutePath);
    return true;
  } catch {
    return false;
  }
}

/** Loads local resume and letter per profile; profiles without files are skipped. */
export async function loadHirifyProfileAssets(
  profiles: IHirifyProfileConfig[],
): Promise<THirifyProfileAssetsMap> {
  const root = getProjectRoot();
  const result: THirifyProfileAssetsMap = {};

  for (const profile of profiles) {
    if (profile.resumePath === undefined || profile.coverLetterPath === undefined) {
      continue;
    }
    const resumePath = resolve(root, profile.resumePath);
    const letterPath = resolve(root, profile.coverLetterPath);
    if (!(await fileExists(resumePath)) || !(await fileExists(letterPath))) {
      continue;
    }
    const coverLetterText = (await readFile(letterPath, "utf8")).trim();
    if (coverLetterText === "") {
      continue;
    }
    result[profile.id] = { resumePath, coverLetterText };
  }

  return result;
}
