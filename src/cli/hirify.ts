import { hirifyConfig } from "../../config/hirify.ts";
import { loadEnv, loadHirifyEnv, loadOpenRouterEnv, requireHirifyApiKey } from "../config/env.ts";
import { connectDatabase, disconnectDatabase } from "../database/connection.ts";
import { createHirifyClient } from "../hirify/client.ts";
import { loadHirifyProfileAssets } from "../hirify/loadProfileAssets.ts";
import {
  createConsoleHirifyNotifier,
  runHirifyDailyJob,
} from "../hirify/runDailyJob.ts";
import { validateHirifyConfig } from "../hirify/validateConfig.ts";
import { createLogger } from "../utils/logger.ts";

const log = createLogger("HirifyCli");

function printHelp(): void {
  console.log(`Usage: node src/cli/hirify.ts <command> [options]

Commands:
  guide [section]   Print the Hirify filter guide (overview|filters|geography|specializations)
  profiles          List Hirify profiles with ids and completeness
  preview           Show how many vacancies each configured search finds
  run               Dry run of the daily job; prints results, sends nothing

Requires HIRIFY_API_KEY in .env. "run" also needs MONGODB_URI and OPENROUTER_API_KEY.`);
}

async function main(): Promise<void> {
  const [command, argument] = process.argv.slice(2);
  if (command === undefined || command === "--help" || command === "-h") {
    printHelp();
    return;
  }

  validateHirifyConfig(hirifyConfig);
  const client = createHirifyClient(requireHirifyApiKey());

  if (command === "guide") {
    console.log(await client.getFilterGuide(argument));
    return;
  }

  if (command === "profiles") {
    const profiles = await client.listProfiles();
    for (const profile of profiles) {
      console.log(
        `${profile.profileId}\t${profile.title ?? profile.name ?? "-"}\tcomplete=${profile.isComplete}\tstatus=${profile.status}`,
      );
    }
    for (const profile of hirifyConfig.profiles) {
      console.log(`config ${profile.id}: hirifyProfileId=${profile.hirifyProfileId}`);
    }
    return;
  }

  if (command === "preview") {
    for (const search of hirifyConfig.searches) {
      const result = await client.previewFilters(search.filters);
      console.log(`\n${search.name}: ${result.total} vacancy(ies)`);
      for (const card of result.items.slice(0, 10)) {
        console.log(`  - ${card.title} (${card.slug})`);
      }
    }
    return;
  }

  if (command === "run") {
    if (!loadHirifyEnv().enabled) {
      throw new Error("HIRIFY_API_KEY is not set");
    }
    const openRouter = loadOpenRouterEnv();
    if (!openRouter.enabled) {
      throw new Error("OPENROUTER_API_KEY is required for scoring");
    }
    const env = loadEnv();
    await connectDatabase(env.mongodbUri);
    try {
      const summary = await runHirifyDailyJob({
        config: hirifyConfig,
        client,
        openRouter,
        gmail: env.gmail,
        applySend: env.applySend,
        assets: await loadHirifyProfileAssets(hirifyConfig.profiles),
        notifier: createConsoleHirifyNotifier(),
        forceDryRun: true,
      });
      log.info(
        `Dry run finished: found=${summary.found} processed=${summary.processed} skipped=${summary.skipped}`,
      );
    } finally {
      await disconnectDatabase();
    }
    return;
  }

  printHelp();
  process.exitCode = 1;
}

main().catch((error: unknown) => {
  log.error("Hirify CLI failed", error);
  process.exitCode = 1;
});
