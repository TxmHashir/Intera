/** Wearable asset classes, mirrored from the backend Wearable model. */
export type WearableType = "glasses" | "earrings" | "necklace" | "shoes" | "top" | "bottom";

/**
 * A product as the try-on components consume it. Shared by the face mode
 * (glasses, earrings, necklace) and the body mode (shoes, top, bottom).
 *
 * Every asset is a flat, transparent PNG. Background removal is a separate
 * upstream step — a product shot on a white backdrop draws an opaque box.
 */
export interface TryOnProduct {
  id: string;
  /** Present when this came from the Supabase catalogue — calibration can then
   *  be saved back to the row. Absent for the built-in samples. */
  dbId?: string;
  name: string;
  type: WearableType;
  /** Transparent PNG. */
  assetUrl: string;
  /**
   * Multiplier on the auto-computed size. The base size is derived from the
   * face or body every frame, so 1 is "correct by default" and this only
   * nudges a product that reads large or small.
   */
  scale?: number;
  /**
   * Extra shift, as a fraction of the anchor's own metric (face width, foot
   * length, shoulder width…) so it stays locked on at any distance. y is
   * positive-DOWN. Anchor landmarks are approximate, so this is the knob to line
   * a specific asset up.
   */
  offset?: { x?: number; y?: number };
}

export const FACE_TYPES: readonly WearableType[] = ["glasses", "earrings", "necklace"];
export const BODY_TYPES: readonly WearableType[] = ["shoes", "top", "bottom"];
