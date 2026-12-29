import mongoose, { Schema, type InferSchemaType, type Types } from "mongoose";

export type TPendingApplicationStatus =
  | "pending"
  | "queued"
  | "sending"
  | "sent"
  | "failed";
export type TPendingApplicationChannel = "telegram" | "email";
export type TPendingApplicationProfile = "frontend" | "fullstack" | "ai";

const pendingApplicationSchema = new Schema(
  {
    vacancyId: {
      type: Schema.Types.ObjectId,
      ref: "Vacancy",
      required: true,
    },
    fingerprint: {
      type: String,
      required: true,
      trim: true,
    },
    channel: {
      type: String,
      enum: ["telegram", "email"] satisfies TPendingApplicationChannel[],
      required: true,
    },
    recipient: {
      type: String,
      required: true,
      trim: true,
    },
    profile: {
      type: String,
      enum: ["frontend", "fullstack", "ai"] satisfies TPendingApplicationProfile[],
      required: true,
    },
    draftMessageId: {
      type: Number,
      required: true,
    },
    notificationChatId: {
      type: String,
      required: true,
      trim: true,
    },
    vacancyTitle: {
      type: String,
      trim: true,
    },
    vacancyUrl: {
      type: String,
      trim: true,
    },
    status: {
      type: String,
      enum: [
        "pending",
        "queued",
        "sending",
        "sent",
        "failed",
      ] satisfies TPendingApplicationStatus[],
      default: "pending",
    },
    error: {
      type: String,
      trim: true,
    },
    sentAt: {
      type: Date,
    },
  },
  {
    timestamps: true,
  },
);

pendingApplicationSchema.index(
  { notificationChatId: 1, draftMessageId: 1 },
  { unique: true },
);

pendingApplicationSchema.index({ status: 1, channel: 1, createdAt: 1 });

export type TPendingApplication = InferSchemaType<typeof pendingApplicationSchema>;

export interface IPendingApplicationDoc extends TPendingApplication {
  _id: Types.ObjectId;
}

const PendingApplication = mongoose.model("PendingApplication", pendingApplicationSchema);

export default PendingApplication;
