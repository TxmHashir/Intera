/**
 * Keeps the wearer's hands in front of a garment.
 *
 * A sleeve ends at the wrist and the hand comes out of it — but a garment drawn
 * over the camera image covers whatever is under it, hands included (a raised
 * hand ends up behind the cuff). The pose model gives four points per hand
 * (wrist, thumb, index and pinky knuckles), enough for a rough outline from the
 * wrist to the fingertips. Inside that outline the camera frame's skin-coloured
 * pixels are the hand, and the garment is erased there.
 *
 * Needs no body-part segmenter, so it also works in lite mode.
 */

import type { Vec } from "./realism";

export type HandPoints = { wrist: Vec; thumb: Vec; index: Vec; pinky: Vec };

type Part = { canvas: HTMLCanvasElement; x: number; y: number; w: number; h: number };

/** Mask resolution relative to the display: hands are small, edges are softened. */
const RES = 0.5;

/** Convex hull (monotone chain), counter-clockwise. */
function hull(points: Vec[]): Vec[] {
  const p = [...points].sort((a, b) => a.x - b.x || a.y - b.y);
  const cross = (o: Vec, a: Vec, b: Vec) => (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x);
  const lower: Vec[] = [], upper: Vec[] = [];
  for (const q of p) {
    while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], q) <= 0) lower.pop();
    lower.push(q);
  }
  for (let i = p.length - 1; i >= 0; i--) {
    const q = p[i];
    while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], q) <= 0) upper.pop();
    upper.push(q);
  }
  return lower.slice(0, -1).concat(upper.slice(0, -1));
}

/** Rough outline of a hand, wrist to fingertips (display px), or null if too small to matter. */
export function handOutline({ wrist: W, thumb: T, index: I, pinky: P }: HandPoints): Vec[] | null {
  const K = { x: (I.x + P.x) / 2, y: (I.y + P.y) / 2 }; // knuckles
  const len = Math.hypot(K.x - W.x, K.y - W.y); // palm length
  if (len < 4) return null;
  const d = { x: (K.x - W.x) / len, y: (K.y - W.y) / len };
  const side = { x: -d.y, y: d.x };
  const at = (o: Vec, v: Vec, k: number) => ({ x: o.x + v.x * k, y: o.y + v.y * k });
  const tl = Math.hypot(T.x - W.x, T.y - W.y) || 1;
  const pts = hull([
    at(W, side, 0.55 * len),
    at(W, side, -0.55 * len),
    I,
    P,
    T,
    at(T, { x: (T.x - W.x) / tl, y: (T.y - W.y) / tl }, 0.45 * len), // thumb tip
    at(I, d, 1.1 * len), // fingertips
    at(K, d, 1.2 * len),
    at(P, d, 0.95 * len),
  ]);
  // A little margin: the skin test trims it back to the real hand.
  const c = pts.reduce((a, q) => ({ x: a.x + q.x / pts.length, y: a.y + q.y / pts.length }), { x: 0, y: 0 });
  return pts.map((q) => ({ x: c.x + (q.x - c.x) * 1.12, y: c.y + (q.y - c.y) * 1.12 }));
}

/** Skin in YCbCr: holds across skin tones far better than RGB rules. The
 *  warmth check (red well above blue) rejects pinkish-white walls, which sit
 *  right at the edge of the YCbCr range. */
function isSkin(r: number, g: number, b: number) {
  const y = 0.299 * r + 0.587 * g + 0.114 * b;
  const cb = 128 - 0.1687 * r - 0.3313 * g + 0.5 * b;
  const cr = 128 + 0.5 * r - 0.4187 * g - 0.0813 * b;
  return y > 35 && cb >= 77 && cb <= 127 && cr >= 133 && cr <= 173 && r - b > 15;
}

export class HandCutout {
  private work = document.createElement("canvas");
  private pool: HTMLCanvasElement[] = [];
  private parts: Part[] = [];

  /** Rebuilds the hand masks for this frame. `source` is the unmirrored camera frame at W×H. */
  update(source: CanvasImageSource, W: number, H: number, mirror: boolean, hands: HandPoints[]) {
    this.parts = [];
    hands.forEach((h, n) => {
      const poly = handOutline(h);
      if (!poly) return;
      const x0 = Math.max(0, Math.floor(Math.min(...poly.map((q) => q.x))));
      const y0 = Math.max(0, Math.floor(Math.min(...poly.map((q) => q.y))));
      const x1 = Math.min(W, Math.ceil(Math.max(...poly.map((q) => q.x))));
      const y1 = Math.min(H, Math.ceil(Math.max(...poly.map((q) => q.y))));
      if (x1 - x0 < 4 || y1 - y0 < 4) return;
      const w = Math.max(1, Math.round((x1 - x0) * RES)), h2 = Math.max(1, Math.round((y1 - y0) * RES));

      // The camera pixels under the outline, in display (mirrored) orientation.
      this.work.width = w;
      this.work.height = h2;
      const wctx = this.work.getContext("2d", { willReadFrequently: true })!;
      wctx.save();
      if (mirror) {
        wctx.translate(w, 0);
        wctx.scale(-1, 1);
      }
      wctx.drawImage(source, mirror ? W - x1 : x0, y0, x1 - x0, y1 - y0, 0, 0, w, h2);
      wctx.restore();
      const px = wctx.getImageData(0, 0, w, h2).data;

      // Inside the (convex) outline: on the same side of every edge.
      const local = poly.map((q) => ({ x: (q.x - x0) * RES, y: (q.y - y0) * RES }));
      const inside = (x: number, y: number) => {
        let sign = 0;
        for (let i = 0; i < local.length; i++) {
          const a = local[i], b = local[(i + 1) % local.length];
          const c = (b.x - a.x) * (y - a.y) - (b.y - a.y) * (x - a.x);
          if (c !== 0) {
            if (sign === 0) sign = Math.sign(c);
            else if (Math.sign(c) !== sign) return false;
          }
        }
        return true;
      };
      const inMask = new Uint8Array(w * h2), skin = new Uint8Array(w * h2);
      let nIn = 0, nSkin = 0;
      for (let y = 0, i = 0; y < h2; y++) {
        for (let x = 0; x < w; x++, i++) {
          if (!inside(x + 0.5, y + 0.5)) continue;
          inMask[i] = 1;
          nIn++;
          if (isSkin(px[i * 4], px[i * 4 + 1], px[i * 4 + 2])) {
            skin[i] = 1;
            nSkin++;
          }
        }
      }
      // Skin test failing (gloves, odd light): fall back to the whole outline
      // rather than leaving the hand covered.
      const useSkin = nSkin > nIn * 0.12;

      const out = (this.pool[n] ??= document.createElement("canvas"));
      out.width = w;
      out.height = h2;
      const octx = out.getContext("2d")!;
      const img = octx.createImageData(w, h2);
      for (let y = 0, i = 0; y < h2; y++) {
        for (let x = 0; x < w; x++, i++) {
          if (!inMask[i]) continue;
          let on = !useSkin || skin[i] === 1;
          // Grow by one pixel so finger edges are not left fringed.
          if (!on && useSkin) {
            on =
              (x > 0 && skin[i - 1] === 1) ||
              (x < w - 1 && skin[i + 1] === 1) ||
              (y > 0 && skin[i - w] === 1) ||
              (y < h2 - 1 && skin[i + w] === 1);
          }
          if (on) img.data[i * 4 + 3] = 255;
        }
      }
      octx.putImageData(img, 0, 0);
      this.parts.push({ canvas: out, x: x0, y: y0, w: x1 - x0, h: y1 - y0 });
    });
  }

  /** Erases the garment wherever a hand is (call after drawing it). */
  eraseFrom(ctx: CanvasRenderingContext2D) {
    if (!this.parts.length) return;
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalCompositeOperation = "destination-out";
    ctx.imageSmoothingEnabled = true;
    for (const p of this.parts) ctx.drawImage(p.canvas, p.x, p.y, p.w, p.h);
    ctx.restore();
  }
}
