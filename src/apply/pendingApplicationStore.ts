import type { Types } from "mongoose";
import PendingApplication, {
  type IPendingApplicationDoc,
  type TPendingApplicationStatus,
} from "../models/PendingApplication.ts";
import type { TApplyProfileId } from "../config/types.ts";
import type { TApplyChannel } from "./types.ts";

export interface ICreatePendingApplicationInput {
  vacancyId: Types.ObjectId;
  fingerprint: string;
  channel: TApplyChannel;
  recipient: string;
  profile: TApplyProfileId;
  draftMessageId: number;
  notificationChatId: string;
  vacancyTitle?: string;
  vacancyUrl?: string;
  status?: TPendingApplicationStatus;
}

export async function createPendingApplication(
  input: ICreatePendingApplicationInput,
): Promise<IPendingApplicationDoc> {
  const { status, ...rest } = input;
  const doc = await PendingApplication.create({
    ...rest,
    status: (status ?? "pending") satisfies TPendingApplicationStatus,
  });
  return doc as IPendingApplicationDoc;
}

export async function findPendingByDraftMessage(
  notificationChatId: string,
  draftMessageId: number,
): Promise<IPendingApplicationDoc | null> {
  const doc = await PendingApplication.findOne({
    notificationChatId,
    draftMessageId,
  });
  return doc as IPendingApplicationDoc | null;
}

export async function markPendingApplicationSent(
  id: Types.ObjectId,
): Promise<void> {
  await PendingApplication.updateOne(
    { _id: id },
    { status: "sent", sentAt: new Date(), $unset: { error: 1 } },
  );
}

export async function markPendingApplicationFailed(
  id: Types.ObjectId,
  errorMessage: string,
): Promise<void> {
  await PendingApplication.updateOne(
    { _id: id },
    { status: "failed", error: errorMessage.slice(0, 500) },
  );
}

export async function requeueStuckTelegramAutoApplies(): Promise<number> {
  const result = await PendingApplication.updateMany(
    { status: "sending", channel: "telegram" },
    { status: "queued" },
  );
  return result.modifiedCount;
}

export async function claimOldestQueuedTelegramAutoApply(): Promise<IPendingApplicationDoc | null> {
  const doc = await PendingApplication.findOneAndUpdate(
    { status: "queued", channel: "telegram" },
    { status: "sending" },
    { sort: { createdAt: 1 }, new: true },
  );
  return doc as IPendingApplicationDoc | null;
}

export async function requeueTelegramAutoApply(
  id: Types.ObjectId,
): Promise<void> {
  await PendingApplication.updateOne(
    { _id: id, status: "sending" },
    { status: "queued" },
  );
}

export async function hasQueuedTelegramAutoApply(): Promise<boolean> {
  const doc = await PendingApplication.exists({
    status: { $in: ["queued", "sending"] },
    channel: "telegram",
  });
  return doc !== null;
}

export async function claimApplicationForManualSend(
  id: Types.ObjectId,
): Promise<IPendingApplicationDoc | null> {
  const doc = await PendingApplication.findOneAndUpdate(
    { _id: id, status: { $in: ["pending", "queued", "failed"] } },
    { status: "sending" },
    { new: true },
  );
  return doc as IPendingApplicationDoc | null;
}
