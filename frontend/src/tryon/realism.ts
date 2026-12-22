import type { MPMask } from "@mediapipe/tasks-vision";

/**
 * Techniques that make a flat garment image read as something actually worn,
 * all in plain Canvas 2D so they run in any phone browser:
 *
 *  1. Body-shaped warp — the image is mapped onto a quad built from the body's
 *     own shoulder and hip lines (not a rotated rectangle), so it leans, twists
 *     and narrows with the person.
 *  2. Person mask — MediaPipe Pose's segmentation mask clips the garment to the
 *     wearer's real silhouette, so nothing floats over the background and the
 *     sleeves trim to the actual arms.
 *  3. Room lighting — the garment is tinted by the scene's measured white point,
 *     so a studio-white tee goes warm and dim in a warm, dim room.
 *  4. Wrinkle transfer — local shadows from the clothes the person is really
 *     wearing (luminance ÷ its own blur) are multiplied onto the virtual
 *     garment, giving it the folds and shading of a real body.
 *  5. Camera softness — composited at reduced resolution and scaled back up so
 *     it is no sharper than the video around it.
 *
 * Still not cloth simulation: the fabric does not swing or re-fold with motion.
 */

export type Vec = { x: number; y: number };
export type Quad = { tl: Vec; tr: Vec; bl: Vec; br: Vec };

const lerp = (a: Vec, b: Vec, t: number): Vec => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });

/** Draws one source triangle of `img` into one destination triangle via an
 *  affine transform, clipped to the (slightly enlarged) destination so
 *  neighbouring triangles meet without hairline seams. */
function drawTriangle(
  ctx: CanvasRenderingContext2D,
  img: CanvasImageSource,
  s0: Vec, s1: Vec, s2: Vec,
  d0: Vec, d1: Vec, d2: Vec,
) {
  const cx = (d0.x + d1.x + d2.x) / 3, cy = (d0.y + d1.y + d2.y) / 3;
  const grow = (p: Vec) => {
    const dx = p.x - cx, dy = p.y - cy, l = Math.hypot(dx, dy) || 1;
    return { x: p.x + (dx / l) * 0.8, y: p.y + (dy / l) * 0.8 };
  };
  const [g0, g1, g2] = [grow(d0), grow(d1), grow(d2)];

  // Solve the affine map source → destination.
  const den = s0.x * (s1.y - s2.y) + s1.x * (s2.y - s0.y) + s2.x * (s0.y - s1.y);
  if (Math.abs(den) < 1e-9) return;
  const a = (d0.x * (s1.y - s2.y) + d1.x * (s2.y - s0.y) + d2.x * (s0.y - s1.y)) / den;
  const b = (d0.y * (s1.y - s2.y) + d1.y * (s2.y - s0.y) + d2.y * (s0.y - s1.y)) / den;
  const c = (d0.x * (s2.x - s1.x) + d1.x * (s0.x - s2.x) + d2.x * (s1.x - s0.x)) / den;
  const d = (d0.y * (s2.x - s1.x) + d1.y * (s0.x - s2.x) + d2.y * (s1.x - s0.x)) / den;
  const e = (d0.x * (s1.x * s2.y - s2.x * s1.y) + d1.x * (s2.x * s0.y - s0.x * s2.y) + d2.x * (s0.x * s1.y - s1.x * s0.y)) / den;
  const f = (d0.y * (s1.x * s2.y - s2.x * s1.y) + d1.y * (s2.x * s0.y - s0.x * s2.y) + d2.y * (s0.x * s1.y - s1.x * s0.y)) / den;

  ctx.save();
  ctx.beginPath();
  ctx.moveTo(g0.x, g0.y);
  ctx.lineTo(g1.x, g1.y);
  ctx.lineTo(g2.x, g2.y);
  ctx.closePath();
  ctx.clip();
  ctx.transform(a, b, c, d, e, f);
  ctx.drawImage(img, 0, 0);
  ctx.restore();
}

/** Maps the whole image onto a destination quad with a bilinear grid of
 *  triangles — a cheap stand-in for a perspective / mesh warp. */
export function drawImageToQuad(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement,
  q: Quad,
  n = 6,
) {
  const iw = img.naturalWidth, ih = img.naturalHeight;
  const P = (u: number, v: number) => lerp(lerp(q.tl, q.tr, u), lerp(q.bl, q.br, u), v);
  const S = (u: number, v: number) => ({ x: u * iw, y: v * ih });
  for (let j = 0; j < n; j++) {
    for (let i = 0; i < n; i++) {
      const u0 = i / n, u1 = (i + 1) / n, v0 = j / n, v1 = (j + 1) / n;
      drawTriangle(ctx, img, S(u0, v0), S(u1, v0), S(u0, v1), P(u0, v0), P(u1, v0), P(u0, v1));
      drawTriangle(ctx, img, S(u1, v0), S(u1, v1), S(u0, v1), P(u1, v0), P(u1, v1), P(u0, v1));
    }
  }
}

/** Separable box blur of a single-channel image (two passes of running sums). */
function boxBlur(src: Float32Array, w: number, h: number, R: number): Float32Array {
  const tmp = new Float32Array(src.length), out = new Float32Array(src.length);
  const span = 2 * R + 1;
  for (let y = 0; y < h; y++) {
    let s = 0;
    for (let x = -R; x <= R; x++) s += src[y * w + Math.min(w - 1, Math.max(0, x))];
    for (let x = 0; x < w; x++) {
      tmp[y * w + x] = s / span;
      s += src[y * w + Math.min(w - 1, x + R + 1)] - src[y * w + Math.max(0, x - R)];
    }
  }
  for (let x = 0; x < w; x++) {
    let s = 0;
    for (let y = -R; y <= R; y++) s += tmp[Math.min(h - 1, Math.max(0, y)) * w + x];
    for (let y = 0; y < h; y++) {
      out[y * w + x] = s / span;
      s += tmp[Math.min(h - 1, y + R + 1) * w + x] - tmp[Math.max(0, y - R) * w + x];
    }
  }
  return out;
}

const make = (w: number, h: number) => {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  return c;
};

/**
 * Per-frame scene analysis plus the compositing pipeline. All canvases here
 * are in DISPLAY space (already mirrored when the video is), so they line up
 * with the overlay without further flipping.
 */
export class SceneRealism {
  private analysis: HTMLCanvasElement;
  private shade: HTMLCanvasElement;
  private mask: HTMLCanvasElement | null = null;
  private layer: HTMLCanvasElement;
  private alphaCopy: HTMLCanvasElement;
  private tint = [1, 1, 1];
  private hasMask = false;
  // Per-pixel body-part labels from the multiclass segmenter (display space):
  // 0 background, 1 hair, 2 body skin, 3 face skin, 4 clothes, 5 accessories.
  private cat: Uint8Array | null = null;
  private catW = 0;
  private catH = 0;
  private allow: HTMLCanvasElement | null = null;
  // Rebuild the allow-mask only when new labels arrive, not every frame.
  private allowDirty = true;
  // Plain person mask (1 = person) from whichever segmentation is available,
  // in display space — used by the body-measurement scan.
  private person: { mask: Uint8Array; w: number; h: number } | null = null;
  private allowHasQuad = false;

  constructor(
    private readonly W: number,
    private readonly H: number,
  ) {
    // Analysis at ~180 px wide: plenty for lighting and fold-scale shading.
    const aw = 180, ah = Math.max(1, Math.round((180 * H) / W));
    this.analysis = make(aw, ah);
    this.shade = make(aw, ah);
    // Composite at half resolution — faster, and softens to camera sharpness.
    this.layer = make(Math.round(W / 2), Math.round(H / 2));
    this.alphaCopy = make(this.layer.width, this.layer.height);
  }

  /** Measures the room light and builds the wrinkle/shading map. */
  analyze(source: CanvasImageSource, mirror: boolean) {
    const a = this.analysis, ctx = a.getContext("2d", { willReadFrequently: true })!;
    ctx.save();
    if (mirror) {
      ctx.translate(a.width, 0);
      ctx.scale(-1, 1);
    }
    ctx.drawImage(source, 0, 0, a.width, a.height);
    ctx.restore();
    const { data } = ctx.getImageData(0, 0, a.width, a.height);
    const n = a.width * a.height;
    const lum = new Float32Array(n);
    const hist = new Uint32Array(256);
    for (let i = 0, p = 0; i < n; i++, p += 4) {
      const l = 0.299 * data[p] + 0.587 * data[p + 1] + 0.114 * data[p + 2];
      lum[i] = l;
      hist[l | 0]++;
    }

    // Room light from the brightest 20% of the frame (walls, lit surfaces):
    // its colour cast is kept, but how much it may DARKEN is capped — on a
    // phone camera a white shirt in a dim room still reads as white in shade,
    // not grey. Smoothed over time so it never flickers.
    let cut = 255, acc = 0;
    while (cut > 0 && acc < n * 0.2) acc += hist[cut--];
    let r = 0, g = 0, b = 0, k = 0;
    for (let i = 0, p = 0; i < n; i++, p += 4) {
      if (lum[i] >= cut) {
        r += data[p];
        g += data[p + 1];
        b += data[p + 2];
        k++;
      }
    }
    if (k > 0) {
      const avg = [r / k, g / k, b / k];
      const mean = (avg[0] + avg[1] + avg[2]) / 3;
      const level = Math.min(1, Math.max(0.78, (0.299 * avg[0] + 0.587 * avg[1] + 0.114 * avg[2]) / 215));
      const target = avg.map((c) => Math.min(1, level * Math.min(1.08, Math.max(0.92, c / (mean || 1)))));
      this.tint = this.tint.map((t, i) => t + (target[i] - t) * 0.15);
    }

    // Shading: a band-pass of luminance (small blur ÷ large blur). Fine
    // texture and hard edges — stubble, hair, a print on the shirt underneath —
    // are dropped by the small blur and
    // overall lighting by the large one, leaving fold-sized shadows. Skin pixels
    // contribute nothing, so a face or neck under the collar cannot print onto
    // the garment. Only darkening is transferred, and gently.
    const w = a.width, h = a.height;
    const fine = boxBlur(lum, w, h, 4);
    const coarse = boxBlur(lum, w, h, 14);
    const blur = coarse;
    const sctx = this.shade.getContext("2d")!;
    const out = sctx.createImageData(w, h);
    for (let i = 0, p = 0; i < n; i++, p += 4) {
      const R0 = data[p], G0 = data[p + 1], B0 = data[p + 2];
      const skin = R0 > 95 && G0 > 40 && B0 > 20 && R0 > G0 && R0 > B0 && R0 - Math.min(G0, B0) > 15;
      const ratio = skin ? 1 : fine[i] / (blur[i] + 1);
      const v = Math.min(1, Math.max(0.85, 1 - (1 - ratio) * 0.9)) * 255;
      out.data[p] = out.data[p + 1] = out.data[p + 2] = v;
      out.data[p + 3] = 255;
    }
    sctx.putImageData(out, 0, 0);
  }

  /** Stores the person mask (soft-edged, mirrored into display space). */
  setMask(m: MPMask | undefined, mirror: boolean) {
    if (!m) {
      this.hasMask = false;
      return;
    }
    const mw = m.width, mh = m.height;
    if (!this.mask || this.mask.width !== mw || this.mask.height !== mh) this.mask = make(mw, mh);
    const src = m.getAsFloat32Array();
    const person = new Uint8Array(mw * mh);
    const mctx = this.mask.getContext("2d")!;
    const img = mctx.createImageData(mw, mh);
    for (let y = 0; y < mh; y++) {
      for (let x = 0; x < mw; x++) {
        const v = src[y * mw + x];
        // Low threshold: slightly generous so loose garments are not over-trimmed.
        const a = Math.min(1, Math.max(0, (v - 0.2) / 0.4)) * 255;
        const di = y * mw + (mirror ? mw - 1 - x : x);
        person[di] = v > 0.5 ? 1 : 0;
        const p = di * 4;
        img.data[p] = img.data[p + 1] = img.data[p + 2] = 255;
        img.data[p + 3] = a;
      }
    }
    mctx.putImageData(img, 0, 0);
    this.hasMask = true;
    this.person = { mask: person, w: mw, h: mh };
  }

  /** Stores the multiclass category mask (mirrored into display space). */
  setCategoryMask(m: MPMask | undefined, mirror: boolean) {
    if (!m) {
      this.cat = null;
      return;
    }
    const w = m.width, h = m.height, src = m.getAsUint8Array();
    if (!this.cat || this.catW !== w || this.catH !== h) {
      this.cat = new Uint8Array(w * h);
      this.catW = w;
      this.catH = h;
      this.allow = make(w, h);
    }
    const person = new Uint8Array(w * h);
    for (let y = 0; y < h; y++) {
      const row = y * w;
      for (let x = 0; x < w; x++) {
        const c = src[row + x];
        this.cat[row + (mirror ? w - 1 - x : x)] = c;
        person[row + (mirror ? w - 1 - x : x)] = c !== 0 ? 1 : 0;
      }
    }
    this.person = { mask: person, w, h };
    this.allowDirty = true;
  }

  /** Latest person mask (1 = person), for the body-measurement scan. */
  personMask() {
    return this.person;
  }

  /**
   * Where the garment may be drawn: on the person, but never over hair or the
   * face, and never over bare skin INSIDE the garment's body area — that skin
   * is an arm or hand in front of the chest. Skin outside that area (upper arms
   * under a sleeve, the neck under a collar) stays coverable.
   */
  private buildAllow(occludeQuad?: Quad): HTMLCanvasElement | null {
    if (!this.cat || !this.allow) return null;
    if (!this.allowDirty && this.allowHasQuad === Boolean(occludeQuad)) return this.allow;
    this.allowDirty = false;
    this.allowHasQuad = Boolean(occludeQuad);
    const w = this.catW, h = this.catH, cat = this.cat;
    const kx = w / this.W, ky = h / this.H;
    const q = occludeQuad
      ? [occludeQuad.tl, occludeQuad.tr, occludeQuad.br, occludeQuad.bl].map((p) => ({ x: p.x * kx, y: p.y * ky }))
      : null;
    const inside = (x: number, y: number) => {
      if (!q) return false;
      let sign = 0;
      for (let i = 0; i < 4; i++) {
        const a = q[i], b = q[(i + 1) % 4];
        const c = (b.x - a.x) * (y - a.y) - (b.y - a.y) * (x - a.x);
        if (c !== 0) {
          if (sign === 0) sign = Math.sign(c);
          else if (Math.sign(c) !== sign) return false;
        }
      }
      return true;
    };
    const ctx = this.allow.getContext("2d")!;
    const img = ctx.createImageData(w, h);
    for (let y = 0, i = 0; y < h; y++) {
      for (let x = 0; x < w; x++, i++) {
        const c = cat[i];
        const ok = c !== 0 && c !== 1 && c !== 3 && !(c === 2 && inside(x, y));
        const p = i * 4;
        img.data[p] = img.data[p + 1] = img.data[p + 2] = 255;
        img.data[p + 3] = ok ? 255 : 0;
      }
    }
    ctx.putImageData(img, 0, 0);
    return this.allow;
  }

  /**
   * Draws a garment through the full pipeline onto `target`.
   * `paint` receives a context scaled so it can draw in display coordinates.
   */
  composite(
    target: CanvasRenderingContext2D,
    paint: (ctx: CanvasRenderingContext2D) => void,
    opts: { clipToBody: boolean; alpha?: number; occludeQuad?: Quad },
  ) {
    const L = this.layer, lctx = L.getContext("2d")!;
    const sx = L.width / this.W, sy = L.height / this.H;
    lctx.setTransform(1, 0, 0, 1, 0, 0);
    lctx.globalCompositeOperation = "source-over";
    lctx.clearRect(0, 0, L.width, L.height);
    lctx.setTransform(sx, 0, 0, sy, 0, 0);
    paint(lctx);
    lctx.setTransform(1, 0, 0, 1, 0, 0);

    const actx = this.alphaCopy.getContext("2d")!;
    actx.clearRect(0, 0, L.width, L.height);
    actx.drawImage(L, 0, 0);

    lctx.globalCompositeOperation = "multiply";
    lctx.drawImage(this.shade, 0, 0, L.width, L.height);
    const [r, g, b] = this.tint.map((t) => Math.round(t * 255));
    lctx.fillStyle = `rgb(${r},${g},${b})`;
    lctx.fillRect(0, 0, L.width, L.height);

    lctx.globalCompositeOperation = "destination-in";
    lctx.drawImage(this.alphaCopy, 0, 0);
    if (opts.clipToBody) {
      // Prefer the body-part mask (handles arms in front); fall back to the
      // plain person mask if the segmenter is unavailable.
      const allow = this.buildAllow(opts.occludeQuad);
      if (allow) lctx.drawImage(allow, 0, 0, L.width, L.height);
      else if (this.hasMask && this.mask) lctx.drawImage(this.mask, 0, 0, L.width, L.height);
    }
    lctx.globalCompositeOperation = "source-over";

    target.save();
    target.globalAlpha = opts.alpha ?? 1;
    target.imageSmoothingQuality = "high";
    target.drawImage(L, 0, 0, this.W, this.H);
    target.restore();
  }
}
