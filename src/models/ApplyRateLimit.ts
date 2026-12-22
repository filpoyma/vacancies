import mongoose, { Schema, type InferSchemaType } from "mongoose";

const applyRateLimitSchema = new Schema(
  {
    key: {
      type: String,
      required: true,
      trim: true,
    },
    lastSentAt: {
      type: Date,
    },
  },
  {
    timestamps: true,
  },
);

applyRateLimitSchema.index({ key: 1 }, { unique: true });

export type TApplyRateLimit = InferSchemaType<typeof applyRateLimitSchema>;

const ApplyRateLimit = mongoose.model("ApplyRateLimit", applyRateLimitSchema);

export default ApplyRateLimit;
