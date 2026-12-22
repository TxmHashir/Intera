/**
 * ProductPhoto — one source photograph of a product (migration 003).
 * A separate collection, not an array on Product, so uploads stream in
 * independently and one failed image does not rewrite the whole set.
 * Author: Muhammad Shayan Hassan
 */
import mongoose from 'mongoose';
import { baseSchemaOptions } from './_shared.js';

const productPhotoSchema = new mongoose.Schema(
  {
    product: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Product',
      required: true,
      index: true,
    },
    storagePath: { type: String, required: true },
    position: { type: Number, default: 0 },
    createdAt: { type: Date, default: Date.now },
  },
  baseSchemaOptions,
);

productPhotoSchema.index({ product: 1, position: 1 });

export const ProductPhoto = mongoose.model('ProductPhoto', productPhotoSchema);
