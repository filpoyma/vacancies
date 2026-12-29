import mongoose, { Schema, type InferSchemaType } from "mongoose";

const hirifyRunSchema = new Schema(
  {
    /** Calendar date of the run in the schedule time zone, YYYY-MM-DD */
    runDate: { type: String, required: true, trim: true },
    startedAt: { type: Date, required: true },
    finishedAt: { type: Date },
    dryRun: { type: Boolean, required: true },
    status: {
      type: String,
      enum: ["running", "completed", "failed", "stopped"],
      required: true,
    },
    found: { type: Number, default: 0 },
    processed: { type: Number, default: 0 },
    applied: { type: Number, default: 0 },
    skipped: { type: Number, default: 0 },
    error: { type: String, trim: true },
  },
  { timestamps: true },
);

hirifyRunSchema.index({ runDate: 1 }, { unique: true });

export type THirifyRun = InferSchemaType<typeof hirifyRunSchema>;

const HirifyRun = mongoose.model("HirifyRun", hirifyRunSchema);

export default HirifyRun;
