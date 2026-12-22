/**
 * User — an authenticated account (a shop owner).
 *
 * Replaces Supabase's auth.users. Room Lens leaned on Supabase Auth; here we
 * own the credential ourselves: email + bcrypt hash, nothing more. The 1:1
 * link to a Shop is enforced on the Shop side (unique owner).
 *
 * Author: Muhammad Hashir Javed
 */
import mongoose from 'mongoose';
import bcrypt from 'bcryptjs';
import { baseSchemaOptions } from './_shared.js';

const userSchema = new mongoose.Schema(
  {
    email: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
      index: true,
    },
    // Never selected by default, so a stray `.find()` cannot leak hashes.
    passwordHash: { type: String, required: true, select: false },
    createdAt: { type: Date, default: Date.now },
  },
  baseSchemaOptions,
);

// Strip the hash from any serialised user, belt-and-braces alongside `select:false`.
userSchema.options.toJSON.transform = function transform(_doc, ret) {
  ret.id = ret._id?.toString?.() ?? ret._id;
  delete ret._id;
  delete ret.passwordHash;
  return ret;
};

userSchema.statics.hashPassword = function hashPassword(plain) {
  return bcrypt.hash(plain, 12);
};

userSchema.methods.verifyPassword = function verifyPassword(plain) {
  return bcrypt.compare(plain, this.passwordHash);
};

export const User = mongoose.model('User', userSchema);
