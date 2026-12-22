
import { FilesetResolver, ImageSegmenter, PoseLandmarker } from "@mediapipe/tasks-vision";
import { useEffect, useLayoutEffect, useRef, useState } from "react";

import {
  CalibrationPanel,
  ProductBar,
  useProductImages,
  useTryOnCalibration,
} from "./calibration";
import {
  type BodyMeasurements,
  combine,
  type FrontSample,
  measureFront,
  measureSide,
  type SideSample,
} from "./body-measure";
import { BodyScanPanel, type ScanPhase } from "./body-scan-panel";
import { Garment3D, type GarmentKind, type V3 } from "./garment3d";
import { HandCutout, type HandPoints } from "./hands";
import { drawImageToQuad, type Quad, SceneRealism, type Vec } from "./realism";
import type { TryOnProduct } from "./types";

/**
 * Body try-on — shoes, tops and bottoms — as a 2D image overlay.
 *
 * MediaPipe's PoseLandmarker (33-point body model, VIDEO mode) tracks one person
 * and a flat transparent PNG is drawn over the matching body region: a shoe
 * along each heel→toe line, a top across the shoulders down to the hips,
 * trousers from the hips down to the ankles.
 *
 * DELIBERATELY APPROXIMATE. A flat image cannot drape, fold or wrap: clothes
 * are stretched to the torso/leg box rather than simulated, and shoes are a
 * side-profile image laid along the foot, so they read best side-on. That is
 * the known trade-off of the free, in-browser approach — true garment warping
 * or foot occlusion needs heavier ML or a licensed SDK.
 *
 * SECURE CONTEXT: camera access needs HTTPS or localhost, same as the room AR.
 */

const SAMPLE_PRODUCTS: TryOnProduct[] = [
  { id: "shoes-sneaker", name: "White sneaker", type: "shoes", assetUrl: "/tryon/shoe.png" },
  // Rendered from the crayon-tee ghost-mannequin 3D model, with its print
  // re-projected onto the fabric — see public/tryon/crayon-tee.webp.
  // True 3D: the crayon-tee model (print restored) driven by 3D body tracking.
  { id: "top-crayon-tee-3d", name: "Crayon tee · 3D", type: "top", assetUrl: "/tryon/crayon-tee.glb" },
  { id: "top-crayon-tee", name: "Crayon tee", type: "top", assetUrl: "/tryon/crayon-tee.webp" },
  { id: "top-tee", name: "Teal tee", type: "top", assetUrl: "/tryon/top.png" },
  // 3D chinos: legs bend at the knees with the wearer.
  { id: "bottom-chinos-3d", name: "Chinos · 3D", type: "bottom", assetUrl: "/tryon/chinos.glb" },
  { id: "bottom-trousers", name: "Navy trousers", type: "bottom", assetUrl: "/tryon/bottom.png" },
];

// MediaPipe Pose landmark indices. "L"/"R" are the SUBJECT's left/right — which
// side of the screen they land on depends on the mirror, so every angle below is
// computed from whichever point is actually further left on screen.
const P = {
  EAR_L: 7,
  EAR_R: 8,
  SHOULDER_L: 11,
  SHOULDER_R: 12,
  ELBOW_L: 13,
  ELBOW_R: 14,
  WRIST_L: 15,
  WRIST_R: 16,
  PINKY_L: 17,
  PINKY_R: 18,
  INDEX_L: 19,
  INDEX_R: 20,
  THUMB_L: 21,
  THUMB_R: 22,
  HIP_L: 23,
  HIP_R: 24,
  KNEE_L: 25,
  KNEE_R: 26,
  ANKLE_L: 27,
  ANKLE_R: 28,
  HEEL_L: 29,
  HEEL_R: 30,
  TOE_L: 31,
  TOE_R: 32,
} as const;
const TRACKED = Object.values(P);

const SMOOTHING = 0.45; // EMA factor, same idea as the face mode
const HOLD_MS = 400; // tolerate brief detection drops before hiding
const MIN_VIS = 0.5; // below this MediaPipe is guessing (e.g. limb out of frame)
// Sleeves accept MediaPipe's guess for an elbow/wrist just out of frame (close
// to a laptop camera they usually are): a rough direction beats a sleeve that
// hangs straight down while the arm is held out.
const ARM_VIS = 0.2;

type Pt = { x: number; y: number; v: number; wx?: number; wy?: number; wz?: number };

/** A product drawn as a real 3D model rather than a flat image. */
const is3D = (url: string) => /\.glb(\?|$)/i.test(url);
type Facing = "user" | "environment";
type Status = "loading" | "ready" | "denied" | "error";

const hints: Record<string, string> = {
  shoes: "Point the camera at your feet — side-on works best",
  top: "Step back so your shoulders and hips are in view",
  bottom: "Step back so your hips and ankles are in view",
};

const MEASURE_KEY = "intera.bodyMeasurements";
const SCAN_FRAMES = 12; // good frames needed per view
const SCAN_COUNTDOWN_MS = 3000;

function loadMeasurements(): BodyMeasurements | null {
  try {
    const raw = localStorage.getItem(MEASURE_KEY);
    return raw ? (JSON.parse(raw) as BodyMeasurements) : null;
  } catch {
    return null;
  }
}

export default function BodyTryOn({
  products,
  hmrEnabled = false,
}: {
  products: TryOnProduct[];
  /** A 3D body-reconstruction (HMR 2.0) server is configured. */
  hmrEnabled?: boolean;
}) {
  const catalog = products.length > 0 ? products : SAMPLE_PRODUCTS;
  const usingSamples = products.length === 0;

  const api = useTryOnCalibration(catalog);
  const { renderStateRef } = api;
  const imagesRef = useProductImages(catalog);

  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const landmarkerRef = useRef<PoseLandmarker | null>(null);
  // Optional body-part segmenter (hair / skin / face / clothes) for occlusion.
  const segmenterRef = useRef<ImageSegmenter | null>(null);
  const smoothedRef = useRef<Map<number, Pt>>(new Map());
  const presentRef = useRef(false);
  const mirrorRef = useRef(true);
  const hintRef = useRef<string | null>(null);
  const realOnRef = useRef(true);
  // Body scan: measurements persist on this device; the loop reads the fit
  // ratios and the scan's progress through refs.
  const [measurements, setMeasurements] = useState<BodyMeasurements | null>(loadMeasurements);
  const fitRef = useRef<{ chestRatio?: number; hipRatio?: number }>({
    chestRatio: measurements?.chestRatio,
    hipRatio: measurements?.hipRatio,
  });
  const [scanPhase, setScanPhase] = useState<ScanPhase>("idle");
  const [scanUi, setScanUi] = useState({ progress: 0, feedback: null as string | null, countdown: 0 });
  const scanRef = useRef({
    phase: "idle" as ScanPhase,
    heightCm: 0,
    started: 0,
    front: [] as FrontSample[],
    side: [] as SideSample[],
    feedback: null as string | null,
    photo: null as Blob | null,
    bbox: "",
  });
  const setPhase = (ph: ScanPhase) => {
    scanRef.current.phase = ph;
    scanRef.current.started = performance.now();
    scanRef.current.feedback = null;
    setScanPhase(ph);
    setScanUi({ progress: 0, feedback: null, countdown: ph === "front" || ph === "side" ? 3 : 0 });
  };
  const saveMeasurements = (m: BodyMeasurements | null) => {
    setMeasurements(m);
    fitRef.current = { chestRatio: m?.chestRatio, hipRatio: m?.hipRatio };
    try {
      if (m) localStorage.setItem(MEASURE_KEY, JSON.stringify(m));
      else localStorage.removeItem(MEASURE_KEY);
    } catch {
      // Private mode: measurements just won't persist.
    }
  };
  const finishScan = async () => {
    const sc = scanRef.current;
    setPhase("processing");
    let result = combine(sc.front, sc.side, sc.heightCm);
    // Prefer 3D body reconstruction when a server is configured; fall back to
    // the silhouette estimate on any failure.
    if (hmrEnabled && sc.photo && !("error" in result)) {
      try {
        const fd = new FormData();
        fd.set("image", sc.photo, "front.jpg");
        fd.set("heightCm", String(sc.heightCm));
        if (sc.bbox) fd.set("bbox", sc.bbox);
        const res = await fetch("/api/body-scan", { method: "POST", body: fd, credentials: "include" });
        if (res.ok) {
          const hmr = (await res.json()) as Partial<BodyMeasurements>;
          if (hmr.chestCm && hmr.waistCm && hmr.hipCm) {
            result = { ...result, ...hmr, source: "hmr" };
          }
        }
      } catch {
        // Keep the silhouette result.
      }
    }
    if ("error" in result) {
      setScanUi({ progress: 0, feedback: result.error, countdown: 0 });
      setPhase("front");
      return;
    }
    saveMeasurements(result);
    setPhase("idle");
  };
  // The camera loop is created once; it reaches the latest finishScan via a ref.
  const finishRef = useRef(finishScan);
  useLayoutEffect(() => {
    finishRef.current = finishScan;
  });
  const liteRef = useRef(false);

  const [modelReady, setModelReady] = useState(false);
  const [status, setStatus] = useState<Status>("loading");
  const [errorMsg, setErrorMsg] = useState("");
  const [aspect, setAspect] = useState(3 / 4);
  const [hint, setHint] = useState<string | null>(null);
  const [realOn, setRealOn] = useState(true);
  const [lite, setLite] = useState(false);
  const toggleReal = () => {
    realOnRef.current = !realOn;
    setRealOn(!realOn);
  };

  // Clothes are tried on facing the screen; shoes are easier with the rear
  // camera pointed down. The camera defaults to suit the product type, and
  // "Flip camera" records a per-type override.
  const [facingOverride, setFacingOverride] = useState<Partial<Record<string, Facing>>>({});
  const selectedType = api.selected.type;
  const facing: Facing =
    facingOverride[selectedType] ?? (selectedType === "shoes" ? "environment" : "user");
  const flipCamera = () =>
    setFacingOverride((o) => ({ ...o, [selectedType]: facing === "user" ? "environment" : "user" }));

  // 1. Load the pose model once.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const fileset = await FilesetResolver.forVisionTasks(
          "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.35/wasm",
        );
        const landmarker = await PoseLandmarker.createFromOptions(fileset, {
          baseOptions: { modelAssetPath: "/models/pose_landmarker_lite.task", delegate: "GPU" },
          runningMode: "VIDEO",
          numPoses: 1,
          // Person mask, used to clip garments to the wearer's real silhouette.
          outputSegmentationMasks: true,
        });
        if (cancelled) return landmarker.close();
        landmarkerRef.current = landmarker;
        setModelReady(true);
        // Body-part segmenter for arms-in-front occlusion. Optional: if it
        // fails to load, garments fall back to the plain person mask.
        ImageSegmenter.createFromOptions(fileset, {
          baseOptions: { modelAssetPath: "/models/selfie_multiclass_256x256.tflite", delegate: "GPU" },
          runningMode: "VIDEO",
          outputCategoryMask: true,
          outputConfidenceMasks: false,
        })
          .then((seg) => (cancelled ? seg.close() : (segmenterRef.current = seg)))
          .catch(() => {});
      } catch (err) {
        if (!cancelled) {
          setErrorMsg((err as Error)?.message || "Could not load the body model.");
          setStatus("error");
        }
      }
    })();
    return () => {
      cancelled = true;
      landmarkerRef.current?.close();
      landmarkerRef.current = null;
      segmenterRef.current?.close();
      segmenterRef.current = null;
    };
  }, []);

  // 2. Camera + detect/draw loop. Restarts when the camera is flipped.
  useEffect(() => {
    if (!modelReady) return;
    let cancelled = false;
    let raf = 0;
    let stream: MediaStream | null = null;
    let lastTs = -1;
    let lastSeen = -Infinity;
    let lastUi = 0;
    const detect = document.createElement("canvas");
    const hands = new HandCutout();
    let realism: SceneRealism | null = null;
    let frameW = 0, frameH = 0;
    let frameNo = 0;
    let lastScanUi = 0;
    const frameTimes: number[] = [];
    const startedAt = performance.now();
    // Loaded 3D garments for this camera session, by URL.
    const garments = new Map<string, Garment3D | "loading" | "error">();
    const loadGarment = (url: string, kind: GarmentKind) => {
      garments.set(url, "loading");
      Garment3D.load(url, kind, frameW, frameH)
        .then((g) => (cancelled ? g.dispose() : garments.set(url, g)))
        .catch(() => garments.set(url, "error"));
    };
    mirrorRef.current = facing === "user";
    smoothedRef.current.clear();
    presentRef.current = false;

    function draw(ctx: CanvasRenderingContext2D, W: number, H: number, now: number) {
      ctx.clearRect(0, 0, W, H);
      const { product, current: cal, debug } = renderStateRef.current;
      hintRef.current = null;
      if (!presentRef.current) {
        hintRef.current = hints[product.type] ?? null;
        return;
      }

      const map = smoothedRef.current;
      const mirror = mirrorRef.current;
      const pt = (i: number): Pt | null => {
        const p = map.get(i);
        if (!p) return null;
        return { x: (mirror ? 1 - p.x : p.x) * W, y: p.y * H, v: p.v };
      };
      const ok = (...ps: (Pt | null)[]) => ps.every((p) => p && p.v >= MIN_VIS);
      const mid = (a: Vec, b: Vec): Vec => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
      const dist = (a: { x: number; y: number }, b: { x: number; y: number }) =>
        Math.hypot(a.x - b.x, a.y - b.y);

      const img = imagesRef.current.get(product.assetUrl);
      const ready = img && img.complete && img.naturalWidth > 0;
      const scale = cal.scale;

      // Garments go through the realism pipeline (body-shaped warp, person
      // mask, room light, wrinkle transfer, camera softness) unless the
      // shopper has switched it off to compare or to save battery.
      const R = realism;
      // Hands stay in front of clothes: a cuff ends at the wrist.
      const handsFront = product.type === "top" || product.type === "bottom";
      const video = videoRef.current;
      if (handsFront && video) {
        const found: HandPoints[] = [];
        for (const [w, t, i, k] of [
          [P.WRIST_L, P.THUMB_L, P.INDEX_L, P.PINKY_L],
          [P.WRIST_R, P.THUMB_R, P.INDEX_R, P.PINKY_R],
        ]) {
          const wrist = pt(w), thumb = pt(t), index = pt(i), pinky = pt(k);
          if (ok(wrist, thumb, index, pinky)) found.push({ wrist: wrist!, thumb: thumb!, index: index!, pinky: pinky! });
        }
        hands.update(video, W, H, mirror, found);
      }
      const render = (paint: (c: CanvasRenderingContext2D) => void, clipToBody: boolean, occludeQuad?: Quad) => {
        if (realOnRef.current && R) R.composite(ctx, paint, { clipToBody, occludeQuad });
        else paint(ctx);
        if (handsFront) hands.eraseFrom(ctx);
      };
      // The garment's "body" zone: bare skin seen inside it is an arm or hand
      // in front of the body, so it is kept in front of the garment.
      const zone = (aL: Vec, aR: Vec, bL: Vec, bR: Vec, widen: number): Quad => {
        const mA = mid(aL, aR), mB = mid(bL, bR);
        const grow = (p: Vec, m: Vec) => ({ x: m.x + (p.x - m.x) * widen, y: m.y + (p.y - m.y) * widen });
        return { tl: grow(aL, mA), tr: grow(aR, mA), bl: grow(bL, mB), br: grow(bR, mB) };
      };
      const add = (p: Vec, v: Vec, k = 1): Vec => ({ x: p.x + v.x * k, y: p.y + v.y * k });
      const sub = (p: Vec, q: Vec): Vec => ({ x: p.x - q.x, y: p.y - q.y });
      const unit = (v: Vec): Vec => {
        const l = Math.hypot(v.x, v.y) || 1;
        return { x: v.x / l, y: v.y / l };
      };
      const leftRight = (p: Pt, q: Pt): [Pt, Pt] => (p.x <= q.x ? [p, q] : [q, p]);
      const downFrom = (across: Vec): Vec => {
        const d = { x: -across.y, y: across.x };
        return d.y < 0 ? { x: -d.x, y: -d.y } : d;
      };

      // Camera-aligned 3D point (metres): x right, y up, z toward the camera,
      // mirrored with the video so it matches what is on screen.
      const wpt = (i: number, minVis = MIN_VIS): V3 | undefined => {
        const q = map.get(i);
        if (!q || q.wx === undefined || q.v < minVis) return undefined;
        return { x: mirror ? -q.wx : q.wx, y: -(q.wy ?? 0), z: -(q.wz ?? 0) };
      };

      if (product.type === "top" && is3D(product.assetUrl)) {
        const g3 = garments.get(product.assetUrl);
        if (!g3) loadGarment(product.assetUrl, "top");
        const s11 = pt(P.SHOULDER_L), s12 = pt(P.SHOULDER_R);
        if (!ok(s11, s12)) {
          hintRef.current = hints.top;
        } else if (g3 && typeof g3 === "object") {
          // Order everything by which side of the SCREEN it is on.
          const leftIs11 = s11!.x <= s12!.x;
          const [li, ri] = leftIs11 ? [P.SHOULDER_L, P.SHOULDER_R] : [P.SHOULDER_R, P.SHOULDER_L];
          const [le, re] = leftIs11 ? [P.ELBOW_L, P.ELBOW_R] : [P.ELBOW_R, P.ELBOW_L];
          const [lw, rw] = leftIs11 ? [P.WRIST_L, P.WRIST_R] : [P.WRIST_R, P.WRIST_L];
          const wsL = wpt(li), wsR = wpt(ri);
          if (wsL && wsR) {
            const h23 = wpt(P.HIP_L), h24 = wpt(P.HIP_R);
            const midW = (a?: V3, b?: V3): V3 | undefined =>
              a && b ? { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, z: (a.z + b.z) / 2 } : undefined;
            const spt = (i: number, minVis = MIN_VIS): Vec | undefined => {
              const q = pt(i);
              return q && q.v >= minVis ? q : undefined;
            };
            const earL = spt(P.EAR_L), earR = spt(P.EAR_R);
            g3.updateTop(
              {
                sL: pt(li)!,
                sR: pt(ri)!,
                wsL,
                wsR,
                whMid: h23 && h24 ? { x: (h23.x + h24.x) / 2, y: (h23.y + h24.y) / 2, z: (h23.z + h24.z) / 2 } : undefined,
                weL: wpt(le, ARM_VIS),
                weR: wpt(re, ARM_VIS),
                wwL: wpt(lw, ARM_VIS),
                wwR: wpt(rw, ARM_VIS),
                head: midW(wpt(P.EAR_L), wpt(P.EAR_R)),
                screen: {
                  eL: spt(le, ARM_VIS),
                  eR: spt(re, ARM_VIS),
                  wL: spt(lw, ARM_VIS),
                  wR: spt(rw, ARM_VIS),
                  head: earL && earR ? mid(earL, earR) : undefined,
                },
              },
              { ...cal, ...fitRef.current },
              now,
            );
            g3.render();
            // Skin inside this zone stays in front of the garment. It reaches
            // up over the neck, so a collar's back or a hood's inside is
            // hidden behind the neck (face and hair always are).
            const sl = pt(li)!, sr = pt(ri)!;
            const across = sub(sr, sl);
            const width = Math.hypot(across.x, across.y);
            const down = downFrom(unit(across));
            const top = (q: Vec) => add(q, down, -width * 0.7);
            const hp1 = pt(P.HIP_L), hp2 = pt(P.HIP_R);
            const [hl, hr] = ok(hp1, hp2) ? leftRight(hp1!, hp2!) : [add(sl, down, width * 1.5), add(sr, down, width * 1.5)];
            const torsoZone = zone(top(sl), top(sr), hl, hr, 1.0);
            render((c) => c.drawImage(g3.canvas, 0, 0, W, H), true, torsoZone);
          }
        }
      } else if (ready && product.type === "top") {
        const s1 = pt(P.SHOULDER_L), s2 = pt(P.SHOULDER_R);
        const h1 = pt(P.HIP_L), h2 = pt(P.HIP_R);
        if (!ok(s1, s2)) {
          hintRef.current = hints.top;
        } else {
          const [sl, sr] = leftRight(s1!, s2!);
          const sMid = mid(sl, sr), shoulderW = dist(sl, sr);
          const across = unit(sub(sr, sl));
          // Hips out of frame: assume a typical torso below the shoulders.
          let hl: Vec, hr: Vec;
          if (ok(h1, h2)) [hl, hr] = leftRight(h1!, h2!);
          else {
            const hm = add(sMid, downFrom(across), shoulderW * 1.4);
            hl = add(hm, across, -shoulderW * 0.3);
            hr = add(hm, across, shoulderW * 0.3);
          }
          const hMid = mid(hl, hr);
          const torso = dist(sMid, hMid);
          const tDown = unit(sub(hMid, sMid));
          const off = { x: cal.offsetX * shoulderW, y: cal.offsetY * shoulderW };
          // The image's full width is ~1.75x the shoulder joints at the top
          // (sleeves included) and ~3x the hip joints at the hem (the hem is
          // only the middle of the image). Shoulder and hip lines are mapped
          // independently, so the shirt leans and twists with the body.
          // A body scan widens/narrows the garment to this wearer's chest
          // (0.92 is a typical chest ÷ shoulder-joint ratio).
          const fitChest = fitRef.current.chestRatio ? fitRef.current.chestRatio / 0.92 : 1;
          const TOP = 1.75 * scale * fitChest, HEM = 3.0 * scale * fitChest;
          const top = add(sMid, tDown, -torso * 0.16);
          const bot = add(hMid, tDown, torso * 0.2);
          const q: Quad = {
            tl: add(add(top, sub(sl, sMid), TOP), off),
            tr: add(add(top, sub(sr, sMid), TOP), off),
            bl: add(add(bot, sub(hl, hMid), HEM), off),
            br: add(add(bot, sub(hr, hMid), HEM), off),
          };
          render((c) => drawImageToQuad(c, img, q), true, zone(sl, sr, hl, hr, 1.0));
        }
      } else if (product.type === "bottom" && is3D(product.assetUrl)) {
        const g3 = garments.get(product.assetUrl);
        if (!g3) loadGarment(product.assetUrl, "bottom");
        const h23 = pt(P.HIP_L), h24 = pt(P.HIP_R);
        if (!ok(h23, h24)) {
          hintRef.current = hints.bottom;
        } else if (g3 && typeof g3 === "object") {
          // Order by which side of the SCREEN each joint is on.
          const leftIs23 = h23!.x <= h24!.x;
          const side = <T,>(l: T, r: T): [T, T] => (leftIs23 ? [l, r] : [r, l]);
          const [hi, hj] = side(P.HIP_L, P.HIP_R);
          const [ki, kj] = side(P.KNEE_L, P.KNEE_R);
          const [ai, aj] = side(P.ANKLE_L, P.ANKLE_R);
          const whL = wpt(hi), whR = wpt(hj);
          if (whL && whR) {
            const s11 = wpt(P.SHOULDER_L), s12 = wpt(P.SHOULDER_R);
            g3.updateBottom(
              {
                hL: pt(hi)!,
                hR: pt(hj)!,
                whL,
                whR,
                wsMid: s11 && s12 ? { x: (s11.x + s12.x) / 2, y: (s11.y + s12.y) / 2, z: (s11.z + s12.z) / 2 } : undefined,
                wkL: wpt(ki),
                wkR: wpt(kj),
                waL: wpt(ai),
                waR: wpt(aj),
              },
              { ...cal, ...fitRef.current },
              now,
            );
            g3.render();
            const kl = pt(ki), kr = pt(kj), al = pt(ai), ar = pt(aj);
            const lowL = ok(al) ? al! : ok(kl) ? kl! : null, lowR = ok(ar) ? ar! : ok(kr) ? kr! : null;
            const legZone = lowL && lowR ? zone(pt(hi)!, pt(hj)!, lowL, lowR, 1.3) : undefined;
            render((c) => c.drawImage(g3.canvas, 0, 0, W, H), true, legZone);
          }
        }
      } else if (ready && product.type === "bottom") {
        const h1 = pt(P.HIP_L), h2 = pt(P.HIP_R);
        const a1 = pt(P.ANKLE_L), a2 = pt(P.ANKLE_R);
        const k1 = pt(P.KNEE_L), k2 = pt(P.KNEE_R);
        if (!ok(h1, h2)) {
          hintRef.current = hints.bottom;
        } else {
          const [hl, hr] = leftRight(h1!, h2!);
          const hMid = mid(hl, hr), hipW = dist(hl, hr);
          const across = unit(sub(hr, hl));
          let aMid: Vec, ankleSpan: number;
          if (ok(a1, a2)) {
            aMid = mid(a1!, a2!);
            ankleSpan = dist(a1!, a2!);
          } else if (ok(k1, k2)) {
            aMid = add(hMid, sub(mid(k1!, k2!), hMid), 2);
            ankleSpan = dist(k1!, k2!);
          } else {
            aMid = add(hMid, downFrom(across), hipW * 4);
            ankleSpan = hipW;
          }
          const legLen = dist(hMid, aMid);
          const lDown = unit(sub(aMid, hMid));
          const off = { x: cal.offsetX * hipW, y: cal.offsetY * hipW };
          // MediaPipe hips are the hip JOINTS, narrower than the real hips.
          // Body scan: fit the waist to this wearer's hips (1.95 is typical).
          const topW = hipW * 2.3 * scale * (fitRef.current.hipRatio ? fitRef.current.hipRatio / 1.95 : 1);
          const botW = Math.max(ankleSpan + hipW * 1.1, hipW * 1.5) * scale;
          const top = add(hMid, lDown, -legLen * 0.08);
          const bot = add(aMid, lDown, legLen * 0.04);
          const q: Quad = {
            tl: add(add(top, across, -topW / 2), off),
            tr: add(add(top, across, topW / 2), off),
            bl: add(add(bot, across, -botW / 2), off),
            br: add(add(bot, across, botW / 2), off),
          };
          render((c) => drawImageToQuad(c, img, q), true, zone(q.tl, q.tr, q.bl, q.br, 0.75));
        }
      } else if (ready && product.type === "shoes") {
        const aspectImg = img.naturalWidth / img.naturalHeight;
        type ShoeDraw = { cx: number; cy: number; len: number; h: number; dx: number; dy: number; alpha: number };
        const shoes: ShoeDraw[] = [];
        for (const [ai, hi, ti] of [
          [P.ANKLE_L, P.HEEL_L, P.TOE_L],
          [P.ANKLE_R, P.HEEL_R, P.TOE_R],
        ] as const) {
          const a = pt(ai), heel = pt(hi), toe = pt(ti);
          if (!ok(heel, toe)) continue;
          const footLen = dist(heel!, toe!);
          // Foot pointing at the camera is foreshortened; the ankle-to-heel
          // height gives a floor for the size so the shoe never collapses.
          const floor = a && a.v >= MIN_VIS ? dist(a, heel!) * 2.4 : 0;
          const len = Math.max(footLen * 1.45, floor) * scale;
          const m = mid(heel!, toe!);
          shoes.push({
            // Nudged up toward the ankle so the shoe covers it.
            cx: (a ? m.x + (a.x - m.x) * 0.2 : m.x) + cal.offsetX * len,
            cy: (a ? m.y + (a.y - m.y) * 0.2 : m.y) + cal.offsetY * len,
            len,
            h: len / aspectImg,
            dx: toe!.x - heel!.x,
            dy: toe!.y - heel!.y,
            // Semi-transparent when badly foreshortened: a side-view image
            // cannot represent a foot pointing straight at the lens.
            alpha: floor > 0 ? Math.min(1, Math.max(0.5, (footLen * 1.45) / floor)) : 1,
          });
        }
        if (shoes.length === 0) hintRef.current = hints.shoes;
        else
          render((c) => {
            for (const sh of shoes) {
              c.save();
              c.translate(sh.cx, sh.cy);
              let dx = sh.dx;
              // The asset's toe points RIGHT. For a foot pointing left, mirror
              // the image rather than rotate 180 degrees (upside down).
              if (dx < 0) {
                c.scale(-1, 1);
                dx = -dx;
              }
              c.rotate(Math.atan2(sh.dy, dx));
              c.globalAlpha = sh.alpha;
              c.drawImage(img, -sh.len / 2, -sh.h * 0.6, sh.len, sh.h);
              c.restore();
            }
          }, false);
      }

      if (debug) {
        const r = Math.max(4, W * 0.007);
        for (const i of TRACKED) {
          const p = pt(i);
          if (!p || p.v < MIN_VIS) continue;
          ctx.beginPath();
          ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
          ctx.fillStyle = i >= 27 ? "#ffd24d" : i >= 23 ? "#4da6ff" : "#ff4d4d";
          ctx.fill();
        }
      }
    }

    (async () => {
      try {
        setStatus("loading");
        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: facing, width: { ideal: 1280 }, height: { ideal: 720 } },
          audio: false,
        });
        if (cancelled) return stream.getTracks().forEach((t) => t.stop());
        const video = videoRef.current;
        const canvas = canvasRef.current;
        if (!video || !canvas) return;
        video.srcObject = stream;
        await video.play();
        if (cancelled) return;
        const vw = video.videoWidth || 720;
        const vh = video.videoHeight || 1280;
        canvas.width = vw;
        canvas.height = vh;
        // 256 px wide: the pose model works at 256 px anyway, and the masks
        // that come back are proportionally cheaper to process.
        detect.width = 256;
        detect.height = Math.round((256 * vh) / vw);
        realism = new SceneRealism(vw, vh);
        frameW = vw;
        frameH = vh;
        setAspect(vw / vh);
        setStatus("ready");

        const tick = () => {
          if (cancelled) return;
          const lm = landmarkerRef.current;
          if (lm && video.readyState >= 2) {
            const ts = performance.now();
            if (ts > lastTs) {
              lastTs = ts;
              // Detect on a downscaled copy of the frame: pose accuracy is the
              // same (the model works at 256px) and the person mask comes back
              // small enough to process every frame.
              detect.getContext("2d")!.drawImage(video, 0, 0, detect.width, detect.height);
              const result = lm.detectForVideo(detect, ts);
              const pose = result.landmarks?.[0];
              const world = result.worldLandmarks?.[0];
              if (realism && realOnRef.current) {
                // Spread the expensive work over frames: lighting/shading and
                // body-part labels change far slower than 30 fps, so each runs
                // on every third frame, staggered so no frame does both.
                const phase = frameNo++ % 3;
                // In lite mode (slow phone) the body-part segmenter is skipped
                // and the pose model's own person mask is used instead.
                const seg = liteRef.current ? null : segmenterRef.current;
                if (seg) {
                  if (phase === 0) {
                    const sr = seg.segmentForVideo(detect, ts);
                    realism.setCategoryMask(pose ? sr.categoryMask : undefined, mirrorRef.current);
                    sr.close();
                  }
                } else if (phase !== 1) {
                  // Fallback while the segmenter loads, if it failed, or in
                  // lite mode: the pose model's plain person mask. Skipped once
                  // the segmenter is up, saving a GPU→CPU readback per frame.
                  realism.setMask(pose ? result.segmentationMasks?.[0] : undefined, mirrorRef.current);
                  realism.setCategoryMask(undefined, mirrorRef.current);
                }
                if (phase === 1) realism.analyze(detect, mirrorRef.current);
              }
              // Body scan: collect measurements from good frames.
              const sc = scanRef.current;
              if ((sc.phase === "front" || sc.phase === "side") && pose && realism) {
                const seg = segmenterRef.current;
                if (seg) {
                  const sr = seg.segmentForVideo(detect, ts);
                  realism.setCategoryMask(sr.categoryMask, mirrorRef.current);
                  sr.close();
                } else {
                  realism.setMask(result.segmentationMasks?.[0], mirrorRef.current);
                }
                const person = realism.personMask();
                const since = ts - sc.started;
                if (person && since > SCAN_COUNTDOWN_MS) {
                  const lm = pose.map((q) => ({ x: mirrorRef.current ? 1 - q.x : q.x, y: q.y, v: q.visibility ?? 1 }));
                  const frame = { ...person, lm };
                  const r = sc.phase === "front" ? measureFront(frame) : measureSide(frame);
                  if ("error" in r) sc.feedback = r.error;
                  else {
                    sc.feedback = null;
                    if (sc.phase === "front") sc.front.push(r as FrontSample);
                    else sc.side.push(r as SideSample);
                  }
                  const n = sc.phase === "front" ? sc.front.length : sc.side.length;
                  if (n >= SCAN_FRAMES) {
                    if (sc.phase === "front") {
                      // Keep one front photo for the optional 3D reconstruction.
                      if (hmrEnabled) {
                        const snap = Object.assign(document.createElement("canvas"), { width: video.videoWidth, height: video.videoHeight });
                        snap.getContext("2d")!.drawImage(video, 0, 0);
                        snap.toBlob((b) => (scanRef.current.photo = b), "image/jpeg", 0.9);
                        // The person's box in photo pixels, from the live mask —
                        // saves the server running (and downloading) a detector.
                        const m = person;
                        let x0 = m.w, y0 = m.h, x1 = -1, y1 = -1;
                        for (let y = 0; y < m.h; y++) {
                          for (let x = 0; x < m.w; x++) {
                            if (!m.mask[y * m.w + x]) continue;
                            if (x < x0) x0 = x;
                            if (x > x1) x1 = x;
                            if (y < y0) y0 = y;
                            if (y > y1) y1 = y;
                          }
                        }
                        if (x1 > x0 && y1 > y0) {
                          // Mask is in mirrored display space; the photo is not.
                          const ax = mirrorRef.current ? m.w - 1 - x1 : x0, bx = mirrorRef.current ? m.w - 1 - x0 : x1;
                          const kx = video.videoWidth / m.w, ky = video.videoHeight / m.h;
                          const padX = (bx - ax) * 0.06 * kx, padY = (y1 - y0) * 0.04 * ky;
                          scanRef.current.bbox = [ax * kx - padX, y0 * ky - padY, (bx + 1) * kx + padX, (y1 + 1) * ky + padY]
                            .map((n, i) => Math.round(Math.min(i % 2 ? video.videoHeight : video.videoWidth, Math.max(0, n))))
                            .join(",");
                        }
                      }
                      setPhase("side-prompt");
                    } else {
                      void finishRef.current();
                    }
                  }
                }
                if (ts - lastScanUi > 250) {
                  lastScanUi = ts;
                  const n = sc.phase === "front" ? sc.front.length : sc.side.length;
                  setScanUi({
                    progress: n / SCAN_FRAMES,
                    feedback: sc.feedback,
                    countdown: Math.max(0, Math.ceil((SCAN_COUNTDOWN_MS - since) / 1000)),
                  });
                }
              }
              result.close();
              if (pose) {
                lastSeen = ts;
                const map = smoothedRef.current;
                for (const i of TRACKED) {
                  const p = pose[i];
                  if (!p) continue;
                  const v = p.visibility ?? 1;
                  const w = world?.[i];
                  const prev = map.get(i);
                  if (prev) {
                    prev.x += SMOOTHING * (p.x - prev.x);
                    prev.y += SMOOTHING * (p.y - prev.y);
                    prev.v += SMOOTHING * (v - prev.v);
                    if (w) {
                      prev.wx = prev.wx === undefined ? w.x : prev.wx + SMOOTHING * (w.x - prev.wx);
                      prev.wy = prev.wy === undefined ? w.y : prev.wy + SMOOTHING * (w.y - prev.wy);
                      prev.wz = prev.wz === undefined ? w.z : prev.wz + SMOOTHING * (w.z - prev.wz);
                    }
                  } else {
                    map.set(i, { x: p.x, y: p.y, v, wx: w?.x, wy: w?.y, wz: w?.z });
                  }
                }
                presentRef.current = true;
              } else if (presentRef.current && ts - lastSeen > HOLD_MS) {
                presentRef.current = false;
                smoothedRef.current.clear();
              }
            }
            const ctx = canvas.getContext("2d");
            if (ctx) draw(ctx, canvas.width, canvas.height, ts);

            // Adaptive quality: if the phone cannot keep ~15 fps with full
            // realism for a couple of seconds, drop to lite mode once.
            frameTimes.push(ts);
            while (frameTimes.length && ts - frameTimes[0] > 2000) frameTimes.shift();
            if (!liteRef.current && realOnRef.current && ts - startedAt > 4000 && frameTimes.length < 30) {
              liteRef.current = true;
              setLite(true);
            }
            if (ts - lastUi > 500) {
              lastUi = ts;
              setHint(hintRef.current);
            }
          }
          raf = requestAnimationFrame(tick);
        };
        raf = requestAnimationFrame(tick);
      } catch (err) {
        if (cancelled) return;
        const e = err as DOMException;
        if (e?.name === "NotAllowedError" || e?.name === "SecurityError") setStatus("denied");
        else {
          setErrorMsg(e?.message || "Could not start the camera.");
          setStatus("error");
        }
      }
    })();

    return () => {
      cancelled = true;
      cancelAnimationFrame(raf);
      for (const g of garments.values()) if (typeof g === "object") g.dispose();
      stream?.getTracks().forEach((t) => t.stop());
    };
  }, [modelReady, facing, imagesRef, renderStateRef, hmrEnabled]);

  return (
    <div className="mx-auto max-w-2xl space-y-5">
      <div
        className="relative mx-auto w-full max-w-md overflow-hidden rounded-2xl border border-line bg-dark"
        style={{ aspectRatio: aspect }}
      >
        <video
          ref={videoRef}
          playsInline
          muted
          className="absolute inset-0 h-full w-full object-cover"
          style={{ transform: facing === "user" ? "scaleX(-1)" : undefined }}
        />
        <canvas ref={canvasRef} className="absolute inset-0 h-full w-full" />

        {status !== "ready" ? (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 px-6 text-center">
            {status === "loading" ? (
              <p className="animate-pulse-slow font-mono text-[11px] tracking-[0.18em] text-ink/70 uppercase">
                Loading body model…
              </p>
            ) : status === "denied" ? (
              <>
                <p className="text-sm text-ink">Camera access was blocked.</p>
                <p className="max-w-xs text-xs text-ink/70">
                  Allow camera access for this site and reload. On a phone the page must be opened over https.
                </p>
              </>
            ) : (
              <>
                <p className="text-sm text-ink">The camera could not start.</p>
                <p className="max-w-xs text-xs text-ink/70">{errorMsg}</p>
              </>
            )}
          </div>
        ) : null}

        {status === "ready" && hint ? (
          <div className="pointer-events-none absolute inset-x-0 bottom-3 flex justify-center px-3">
            <span className="rounded-full bg-dark/70 px-3 py-1.5 text-center font-mono text-[10px] tracking-[0.08em] text-ink/90 backdrop-blur">
              {hint}
            </span>
          </div>
        ) : null}

        {scanPhase === "front" || scanPhase === "side" ? (
          <div className="pointer-events-none absolute inset-x-3 top-14 flex flex-col items-center gap-2 text-center">
            <span className="rounded-2xl bg-dark/75 px-4 py-2 text-lg font-semibold text-ink backdrop-blur">
              {scanUi.countdown > 0
                ? scanUi.countdown
                : scanPhase === "front"
                  ? "Face me · arms slightly out"
                  : "Turn side-on"}
            </span>
            {scanUi.feedback && scanUi.countdown === 0 ? (
              <span className="rounded-xl bg-brass/90 px-3 py-1.5 text-base font-medium text-dark">{scanUi.feedback}</span>
            ) : null}
            {scanUi.countdown === 0 ? (
              <span className="h-2 w-40 overflow-hidden rounded-full bg-dark/50">
                <span className="block h-full bg-brass-bright" style={{ width: `${Math.round(scanUi.progress * 100)}%` }} />
              </span>
            ) : null}
          </div>
        ) : null}
        <button
          type="button"
          onClick={toggleReal}
          aria-pressed={realOn}
          className="absolute top-3 left-3 rounded-full bg-dark/70 px-3 py-1.5 font-mono text-[10px] tracking-[0.1em] text-ink uppercase backdrop-blur"
        >
          {realOn ? (lite ? "Realistic: lite" : "Realistic: on") : "Realistic: off"}
        </button>
        <button
          type="button"
          onClick={flipCamera}
          className="absolute top-3 right-3 rounded-full bg-dark/70 px-3 py-1.5 font-mono text-[10px] tracking-[0.1em] text-ink uppercase backdrop-blur"
        >
          Flip camera
        </button>
      </div>

      <BodyScanPanel
        phase={scanPhase}
        progress={scanUi.progress}
        feedback={scanUi.feedback}
        countdown={scanUi.countdown}
        measurements={measurements}
        onStart={() => setPhase("height")}
        onBegin={(heightCm) => {
          scanRef.current.heightCm = heightCm;
          scanRef.current.front = [];
          scanRef.current.side = [];
          scanRef.current.photo = null;
          scanRef.current.bbox = "";
          setPhase("front");
        }}
        onSide={() => setPhase("side")}
        onSkipSide={() => void finishScan()}
        onCancel={() => setPhase("idle")}
        onClear={() => saveMeasurements(null)}
      />
      <ProductBar catalog={catalog} api={api} />
      <CalibrationPanel api={api} usingSamples={usingSamples} />
      <p className="text-xs leading-relaxed text-faint">
        Body try-on is an approximate preview: clothes are fitted to your shoulders and hips but
        don’t drape or fold, and shoes read best from the side.
      </p>
    </div>
  );
}
