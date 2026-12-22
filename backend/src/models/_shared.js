/**
 * Shared Mongoose schema options.
 *
 * Every document is serialised with `id` (not `_id`) and without `__v`, so the
 * API shape stays close to Room Lens's Postgres rows and the frontend never
 * sees Mongo internals.
 *
 * Author: Muhammad Hashir Javed
 */
export const baseSchemaOptions = {
  timestamps: false,
  toJSON: {
    virtuals: true,
    versionKey: false,
    transform(_doc, ret) {
      ret.id = ret._id?.toString?.() ?? ret._id;
      delete ret._id;
      return ret;
    },
  },
  toObject: { virtuals: true, versionKey: false },
};
