/**
 * Licence-safe body measurement from a phone camera — no SMPL.
 *
 * Inputs per frame: a person mask (from the body-part segmenter) and the 33
 * MediaPipe pose landmarks, both in the same image space. The wearer stands
 * facing the camera with arms held slightly away from the body (so the arms do
 * not merge into the torso silhouette), then optionally turns side-on.
 *
 * - Widths come from the silhouette at anatomical heights taken from the pose:
 *   chest just below the shoulders, waist at the narrowest point mid-torso,
 *   hips at the widest point around/below the hip joints.
 * - Real-world scale comes from the wearer's stated height (top of head to
 *   floor, in pixels, versus centimetres).
 * - Circumferences treat each cross-section as an ellipse: front width × side
 *   depth (measured if the side scan was done, otherwise typical ratios).
 *
 * Measured over clothing, so expect a few centimetres of looseness; fitted
 * clothes give the best numbers. Pure functions, no DOM — unit-testable.
 */

export type Landmark = { x: number; y: number; v: number };

export interface MaskFrame {
  /** 1 where the person is, 0 elsewhere; row-major, w × h. */
  mask: Uint8Array;
  w: number;
  h: number;
  /** 33 pose landmarks, normalised [0,1], in the SAME image space as the mask. */
  lm: Landmark[];
}

const L = {
  NOSE: 0,
  SHOULDER_L: 11,
  SHOULDER_R: 12,
  WRIST_L: 15,
  WRIST_R: 16,
  HIP_L: 23,
  HIP_R: 24,
  ANKLE_L: 27,
  ANKLE_R: 28,
  HEEL_L: 29,
  HEEL_R: 30,
  TOE_L: 31,
  TOE_R: 32,
} as const;

export interface FrontSample {
  heightPx: number;
  shoulderJointPx: number;
  hipJointPx: number;
  chestPx: number;
  waistPx: number;
  hipPx: number;
  inseamPx: number;
}

export interface SideSample {
  heightPx: number;
  chestPx: number;
  waistPx: number;
  hipPx: number;
}

export type Rejected = { error: string };

const visible = (p: Landmark | undefined, min = 0.5) => !!p && p.v >= min;

/** Width of the silhouette run on row y that contains (or is nearest to) cx. */
function runWidth(f: MaskFrame, y: number, cx: number): number {
  const { mask, w, h } = f;
  const row = Math.round(Math.min(h - 1, Math.max(0, y)));
  let x = Math.round(Math.min(w - 1, Math.max(0, cx)));
  // Nearest person pixel within a small window, in case cx sits on a gap.
  if (!mask[row * w + x]) {
    let found = -1;
    for (let d = 1; d < w * 0.05 && found < 0; d++) {
      if (x - d >= 0 && mask[row * w + x - d]) found = x - d;
      else if (x + d < w && mask[row * w + x + d]) found = x + d;
    }
    if (found < 0) return 0;
    x = found;
  }
  let a = x, b = x;
  while (a > 0 && mask[row * w + a - 1]) a--;
  while (b < w - 1 && mask[row * w + b + 1]) b++;
  return b - a + 1;
}

/** Widths sampled over a vertical span (fractions of the torso), px. */
function spanWidths(f: MaskFrame, yTop: number, torso: number, from: number, to: number, cx: (y: number) => number) {
  const out: number[] = [];
  const steps = 12;
  for (let i = 0; i <= steps; i++) {
    const y = yTop + torso * (from + ((to - from) * i) / steps);
    const wdt = runWidth(f, y, cx(y));
    if (wdt > 0) out.push(wdt);
  }
  return out;
}

const median = (a: number[]) => {
  if (!a.length) return 0;
  const s = [...a].sort((p, q) => p - q);
  return s[Math.floor(s.length / 2)];
};

/** Top of the head: highest person pixel in a narrow band above the nose. */
function headTop(f: MaskFrame, noseX: number, noseY: number, band: number) {
  const { mask, w } = f;
  for (let y = 0; y < noseY; y++) {
    for (let x = Math.max(0, Math.round(noseX - band)); x <= Math.min(w - 1, Math.round(noseX + band)); x++) {
      if (mask[y * w + x]) return y;
    }
  }
  return noseY;
}

/**
 * The floor under the feet. Heel/toe landmarks sit a few centimetres above the
 * sole, which would make everyone slightly short, so search down from each
 * ankle for the lowest silhouette pixel (the sole) and take whichever is lower.
 */
function feetY(f: MaskFrame, lm: Landmark[]) {
  const ys = [L.HEEL_L, L.HEEL_R, L.TOE_L, L.TOE_R, L.ANKLE_L, L.ANKLE_R]
    .filter((i) => visible(lm[i], 0.4))
    .map((i) => lm[i].y * f.h);
  if (!ys.length) return NaN;
  let low = Math.max(...ys);
  const { mask, w, h } = f;
  for (const a of [L.ANKLE_L, L.ANKLE_R]) {
    if (!visible(lm[a], 0.4)) continue;
    const ax = lm[a].x * w, ay = lm[a].y * h, band = Math.max(3, h * 0.03);
    for (let y = Math.round(ay); y < h; y++) {
      let hit = false;
      for (let x = Math.max(0, Math.round(ax - band)); x <= Math.min(w - 1, Math.round(ax + band)); x++) {
        if (mask[y * w + x]) {
          hit = true;
          break;
        }
      }
      if (hit) low = Math.max(low, y + 1);
      else if (y > low + h * 0.02) break;
    }
  }
  return low;
}

/** One front-facing frame → pixel measurements, or why it was rejected. */
export function measureFront(f: MaskFrame): FrontSample | Rejected {
  const lm = f.lm, W = f.w, H = f.h;
  const need = [L.NOSE, L.SHOULDER_L, L.SHOULDER_R, L.HIP_L, L.HIP_R];
  if (!need.every((i) => visible(lm[i]))) return { error: "Step back so your whole body is in view." };
  const feet = feetY(f, lm);
  if (!Number.isFinite(feet)) return { error: "Make sure your feet are in view." };

  const sL = lm[L.SHOULDER_L], sR = lm[L.SHOULDER_R], hL = lm[L.HIP_L], hR = lm[L.HIP_R];
  const shoulderJointPx = Math.hypot((sL.x - sR.x) * W, (sL.y - sR.y) * H);
  const hipJointPx = Math.hypot((hL.x - hR.x) * W, (hL.y - hR.y) * H);
  const sY = ((sL.y + sR.y) / 2) * H, hY = ((hL.y + hR.y) / 2) * H;
  const torso = hY - sY;
  if (torso < H * 0.08) return { error: "Step closer — you are too small in the frame." };

  // Facing the camera: shoulders clearly wider than the torso is deep. Side-on,
  // the shoulder joints nearly overlap on screen.
  if (shoulderJointPx < torso * 0.45) return { error: "Face the camera square-on." };
  // Standing straight: hips roughly under the shoulders, both legs extended.
  const sX = ((sL.x + sR.x) / 2) * W, hX = ((hL.x + hR.x) / 2) * W;
  if (Math.abs(sX - hX) > torso * 0.25) return { error: "Stand up straight." };
  const aL = lm[L.ANKLE_L], aR = lm[L.ANKLE_R];
  if (visible(aL, 0.4) && visible(aR, 0.4)) {
    const leg = (Math.abs(aL.y * H - hY) + Math.abs(aR.y * H - hY)) / 2;
    if (Math.abs(aL.y - aR.y) * H > leg * 0.12) return { error: "Stand with both feet flat on the floor." };
  }
  // Arms away from the body, or they merge into the torso silhouette.
  const wL = lm[L.WRIST_L], wR = lm[L.WRIST_R];
  if (visible(wL, 0.4) && visible(wR, 0.4)) {
    const reach = Math.min(Math.abs(wL.x * W - hX), Math.abs(wR.x * W - hX));
    if (reach < hipJointPx * 1.25) return { error: "Hold your arms slightly away from your body." };
  }

  const cx = (y: number) => sX + ((hX - sX) * (y - sY)) / (torso || 1);
  const chest = spanWidths(f, sY, torso, 0.18, 0.34, cx);
  const waist = spanWidths(f, sY, torso, 0.5, 0.8, cx);
  const hips = spanWidths(f, sY, torso, 0.92, 1.25, cx);
  if (chest.length < 5 || waist.length < 5 || hips.length < 5) return { error: "Couldn't see your body clearly — try better light." };

  const noseX = lm[L.NOSE].x * W, noseY = lm[L.NOSE].y * H;
  const top = headTop(f, noseX, noseY, shoulderJointPx * 0.2);
  const ankleY = [aL, aR].filter((a) => visible(a, 0.4)).map((a) => a.y * H);
  return {
    heightPx: feet - top,
    shoulderJointPx,
    hipJointPx,
    chestPx: median(chest),
    waistPx: Math.min(...waist),
    hipPx: Math.max(...hips),
    inseamPx: ankleY.length ? Math.max(...ankleY) - hY : NaN,
  };
}

/** One side-on frame → depths at the same anatomical heights. */
export function measureSide(f: MaskFrame): SideSample | Rejected {
  const lm = f.lm, W = f.w, H = f.h;
  // Side-on, one shoulder/hip may be hidden; use whichever is most visible.
  const pick = (a: number, b: number) => (lm[a].v >= lm[b].v ? lm[a] : lm[b]);
  const s = pick(L.SHOULDER_L, L.SHOULDER_R), hp = pick(L.HIP_L, L.HIP_R);
  if (!visible(s, 0.4) || !visible(hp, 0.4) || !visible(lm[L.NOSE], 0.3)) return { error: "Step back so your whole body is in view." };
  const feet = feetY(f, lm);
  if (!Number.isFinite(feet)) return { error: "Make sure your feet are in view." };
  const sJoint = Math.abs(lm[L.SHOULDER_L].x - lm[L.SHOULDER_R].x) * W;
  const sY = s.y * H, hY = hp.y * H, torso = hY - sY;
  if (torso < H * 0.08) return { error: "Step closer — you are too small in the frame." };
  if (sJoint > torso * 0.35) return { error: "Turn fully side-on." };
  const sX = s.x * W, hX = hp.x * W;
  const cx = (y: number) => sX + ((hX - sX) * (y - sY)) / (torso || 1);
  const chest = spanWidths(f, sY, torso, 0.18, 0.34, cx);
  const waist = spanWidths(f, sY, torso, 0.5, 0.8, cx);
  const hips = spanWidths(f, sY, torso, 0.92, 1.25, cx);
  if (chest.length < 5 || waist.length < 5 || hips.length < 5) return { error: "Couldn't see your body clearly — try better light." };
  const top = headTop(f, lm[L.NOSE].x * W, lm[L.NOSE].y * H, torso * 0.25);
  return { heightPx: feet - top, chestPx: median(chest), waistPx: Math.min(...waist), hipPx: Math.max(...hips) };
}

/** Ellipse perimeter (Ramanujan), from full width and full depth. */
export function ellipseCircumference(width: number, depth: number) {
  const a = width / 2, b = depth / 2;
  return Math.PI * (3 * (a + b) - Math.sqrt((3 * a + b) * (a + 3 * b)));
}

// Typical depth ÷ width of each cross-section, used when there is no side scan.
const DEPTH_RATIO = { chest: 0.72, waist: 0.78, hip: 0.76 };

export interface BodyMeasurements {
  heightCm: number;
  shoulderCm: number;
  chestCm: number;
  waistCm: number;
  hipCm: number;
  inseamCm: number;
  /** Silhouette width ÷ joint distance — unitless, used to fit garments. */
  chestRatio: number;
  hipRatio: number;
  usedSideScan: boolean;
  /** Number of good frames averaged. */
  frames: number;
  source: "silhouette" | "hmr";
}

/** Averages good frames and converts to centimetres using the stated height. */
export function combine(front: FrontSample[], side: SideSample[], heightCm: number): BodyMeasurements | Rejected {
  if (front.length < 3) return { error: "Not enough good frames — hold still a little longer." };
  const m = (k: keyof FrontSample) => median(front.map((s) => s[k]).filter(Number.isFinite));
  const cmPerPx = heightCm / m("heightPx");
  const fw = { chest: m("chestPx") * cmPerPx, waist: m("waistPx") * cmPerPx, hip: m("hipPx") * cmPerPx };
  let depth = { chest: fw.chest * DEPTH_RATIO.chest, waist: fw.waist * DEPTH_RATIO.waist, hip: fw.hip * DEPTH_RATIO.hip };
  const usedSideScan = side.length >= 3;
  if (usedSideScan) {
    const ms = (k: keyof SideSample) => median(side.map((s) => s[k]));
    const sideCmPerPx = heightCm / ms("heightPx");
    depth = { chest: ms("chestPx") * sideCmPerPx, waist: ms("waistPx") * sideCmPerPx, hip: ms("hipPx") * sideCmPerPx };
  }
  return {
    heightCm,
    // Shoulder breadth across the deltoids ≈ 1.18 × the joint distance.
    shoulderCm: m("shoulderJointPx") * cmPerPx * 1.18,
    chestCm: ellipseCircumference(fw.chest, depth.chest),
    waistCm: ellipseCircumference(fw.waist, depth.waist),
    hipCm: ellipseCircumference(fw.hip, depth.hip),
    inseamCm: m("inseamPx") * cmPerPx,
    chestRatio: m("chestPx") / m("shoulderJointPx"),
    hipRatio: m("hipPx") / m("hipJointPx"),
    usedSideScan,
    frames: front.length,
    source: "silhouette",
  };
}

/**
 * Generic unisex size suggestion. Shops' own size charts vary; this is a
 * starting point, and per-product charts can replace it later.
 */
export function recommendSize(b: BodyMeasurements) {
  const tops: [number, string][] = [[86, "XS"], [94, "S"], [102, "M"], [110, "L"], [118, "XL"], [126, "XXL"]];
  const top = tops.find(([max]) => b.chestCm < max)?.[1] ?? "3XL";
  const waistIn = Math.round(b.waistCm / 2.54 / 2) * 2;
  const inseamIn = Math.round(b.inseamCm / 2.54 / 2) * 2;
  return { top, bottom: `W${waistIn} L${inseamIn}` };
}
