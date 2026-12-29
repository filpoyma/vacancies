import { Api } from "teleproto";
import type { TelegramClient } from "teleproto";
import type { EntityLike } from "teleproto/define";
import { createLogger } from "../utils/logger.ts";

const log = createLogger("Telegram");
const TOPICS_LIMIT = 100;

export interface IForumTopicSummary {
  id: number;
  title: string;
}

export function findTopicIdByTitle(
  topics: readonly IForumTopicSummary[],
  title: string,
): number | undefined {
  const normalized = title.trim().toLowerCase();
  return topics.find((topic) => topic.title.trim().toLowerCase() === normalized)?.id;
}

/** Returns undefined when the topic is unavailable, so callers can post to the main chat. */
export async function resolveForumTopicId(
  client: TelegramClient,
  target: EntityLike,
  title: string,
): Promise<number | undefined> {
  try {
    const result = await client.invoke(
      new Api.messages.GetForumTopics({
        peer: target,
        q: title.trim(),
        offsetDate: 0,
        offsetId: 0,
        offsetTopic: 0,
        limit: TOPICS_LIMIT,
      }),
    );
    const topics = result.topics.filter(
      (topic): topic is Api.ForumTopic => topic instanceof Api.ForumTopic,
    );
    const topicId = findTopicIdByTitle(topics, title);
    if (topicId === undefined) {
      log.warn(`Topic "${title}" not found; posting to the main chat`);
    } else {
      log.info(`Using topic "${title}" (${topicId})`);
    }
    return topicId;
  } catch (error: unknown) {
    log.error(`Could not resolve topic "${title}"; posting to the main chat`, error);
    return undefined;
  }
}
