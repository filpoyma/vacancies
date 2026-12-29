import mongoose, { Schema, type InferSchemaType } from "mongoose";

export type THirifyVacancyStatus =
  | "pending"
  | "scored"
  | "skipped"
  | "dry_run"
  | "applying"
  | "applied"
  | "prepared"
  | "notified"
  | "failed"
  | "unknown"
  | "deferred";

export type THirifyApplyChannel = "hirify" | "email" | "telegram" | "link";

const profileScoreSchema = new Schema(
  {
    profileId: { type: String, required: true },
    score: { type: Number, required: true },
    eligible: { type: Boolean, required: true },
    reasons: { type: [String], default: [] },
    dealBreakers: { type: [String], default: [] },
  },
  { _id: false },
);

const hirifyVacancySchema = new Schema(
  {
    vacancyId: { type: Number, required: true },
    slug: { type: String, required: true, trim: true },
    title: { type: String, trim: true },
    company: { type: String, trim: true },
    url: { type: String, trim: true },
    searchNames: { type: [String], default: [] },
    vacancyLanguage: { type: String, trim: true },
    profileScores: { type: [profileScoreSchema], default: [] },
    selectedProfile: { type: String, trim: true },
    score: { type: Number },
    reasons: { type: [String], default: [] },
    status: {
      type: String,
      enum: [
        "pending",
        "scored",
        "skipped",
        "dry_run",
        "applying",
        "applied",
        "prepared",
        "notified",
        "failed",
        "unknown",
        "deferred",
      ] satisfies THirifyVacancyStatus[],
      default: "pending",
      required: true,
    },
    channel: {
      type: String,
      enum: ["hirify", "email", "telegram", "link"] satisfies THirifyApplyChannel[],
    },
    recipient: { type: String, trim: true },
    coverLetter: { type: String },
    error: { type: String, trim: true },
    appliedAt: { type: Date },
  },
  { timestamps: true },
);

hirifyVacancySchema.index({ vacancyId: 1 }, { unique: true });
hirifyVacancySchema.index({ status: 1, updatedAt: 1 });

export type THirifyVacancy = InferSchemaType<typeof hirifyVacancySchema>;

const HirifyVacancy = mongoose.model("HirifyVacancy", hirifyVacancySchema);

export default HirifyVacancy;
