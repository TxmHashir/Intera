
import { useState } from "react";

import { type BodyMeasurements, recommendSize } from "./body-measure";

export type ScanPhase = "idle" | "height" | "front" | "side-prompt" | "side" | "processing" | "done";

const inches = (cm: number) => `${(cm / 2.54).toFixed(1)}″`;

/**
 * The body-scan flow's UI. The camera loop owns the actual frame collection;
 * this only renders the current step and collects the wearer's height.
 */
export function BodyScanPanel({
  phase,
  progress,
  feedback,
  countdown,
  measurements,
  onStart,
  onBegin,
  onSide,
  onSkipSide,
  onCancel,
  onClear,
}: {
  phase: ScanPhase;
  progress: number;
  feedback: string | null;
  countdown: number;
  measurements: BodyMeasurements | null;
  onStart: () => void;
  onBegin: (heightCm: number) => void;
  onSide: () => void;
  onSkipSide: () => void;
  onCancel: () => void;
  onClear: () => void;
}) {
  const [height, setHeight] = useState(String(measurements?.heightCm ?? ""));
  const h = Number(height);
  const validHeight = h >= 120 && h <= 230;

  if (phase === "idle") {
    if (!measurements) {
      return (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-line bg-panel p-4">
          <div className="space-y-0.5">
            <p className="text-sm font-medium text-paper">Measure me</p>
            <p className="text-xs text-muted">A 20-second scan for your chest, waist, hips and size — clothes then fit your body.</p>
          </div>
          <button type="button" onClick={onStart} className="rounded-full bg-dark px-5 py-2 text-sm font-medium text-ink hover:bg-dark-hover">
            Start scan
          </button>
        </div>
      );
    }
    const size = recommendSize(measurements);
    return (
      <div className="space-y-3 rounded-xl border border-line bg-panel p-4">
        <div className="flex items-center justify-between gap-3">
          <p className="text-sm font-medium text-paper">
            Your size: <span className="font-display text-lg">{size.top}</span> top ·{" "}
            <span className="font-display text-lg">{size.bottom}</span> bottom
          </p>
          <div className="flex gap-2">
            <button type="button" onClick={onStart} className="rounded-lg border border-line-bright bg-raised px-3 py-1.5 text-xs text-muted hover:text-paper">
              Re-measure
            </button>
            <button type="button" onClick={onClear} className="rounded-lg px-2 py-1.5 text-xs text-faint hover:text-paper">
              Clear
            </button>
          </div>
        </div>
        <dl className="grid grid-cols-3 gap-2 font-mono text-[11px] sm:grid-cols-6">
          {(
            [
              ["Height", measurements.heightCm],
              ["Shoulders", measurements.shoulderCm],
              ["Chest", measurements.chestCm],
              ["Waist", measurements.waistCm],
              ["Hips", measurements.hipCm],
              ["Inseam", measurements.inseamCm],
            ] as const
          ).map(([k, v]) => (
            <div key={k} className="rounded-lg bg-raised px-2 py-1.5">
              <dt className="text-faint">{k}</dt>
              <dd className="text-paper">
                {Math.round(v)} cm <span className="text-faint">{k === "Height" ? "" : inches(v)}</span>
              </dd>
            </div>
          ))}
        </dl>
        <p className="text-[11px] leading-relaxed text-faint">
          {measurements.source === "hmr" ? "Measured with 3D body reconstruction." : "Estimated from your silhouette"}
          {measurements.usedSideScan ? " (front + side)." : " (front only — add the side scan for better accuracy)."} Measured
          over clothing, so allow a few cm. Sizes use a generic chart; the shop&rsquo;s own chart may differ.
        </p>
      </div>
    );
  }

  if (phase === "height") {
    return (
      <div className="space-y-3 rounded-xl border border-line bg-panel p-4">
        <p className="text-sm font-medium text-paper">Step 1 · Your height</p>
        <p className="text-xs text-muted">Your height sets the real-world scale for every measurement.</p>
        <div className="flex items-center gap-2">
          <input
            type="number"
            inputMode="numeric"
            min={120}
            max={230}
            value={height}
            onChange={(e) => setHeight(e.target.value)}
            placeholder="e.g. 175"
            className="w-28 rounded-lg border border-line-bright bg-ink px-3 py-2 text-sm text-paper focus:border-brass focus:outline-none"
          />
          <span className="text-sm text-muted">cm</span>
          <button
            type="button"
            disabled={!validHeight}
            onClick={() => onBegin(h)}
            className="ml-auto rounded-full bg-dark px-5 py-2 text-sm font-medium text-ink hover:bg-dark-hover disabled:opacity-40"
          >
            Next
          </button>
          <button type="button" onClick={onCancel} className="rounded-lg px-2 py-2 text-xs text-faint hover:text-paper">
            Cancel
          </button>
        </div>
        <p className="text-[11px] text-faint">
          Then: prop the phone up about 2–3 m away, so your whole body — head to feet — is in view. Fitted clothes give the best result.
        </p>
      </div>
    );
  }

  const step =
    phase === "front"
      ? "Step 2 · Face the camera, stand straight, arms slightly out from your sides"
      : phase === "side-prompt"
        ? "Step 3 (optional) · Turn sideways for better accuracy"
        : phase === "side"
          ? "Step 3 · Stand side-on, arms relaxed"
          : "Working out your measurements…";

  return (
    <div className="space-y-3 rounded-xl border border-line bg-panel p-4">
      <p className="text-sm font-medium text-paper">{step}</p>
      {phase === "front" || phase === "side" ? (
        <>
          {countdown > 0 ? (
            <p className="font-display text-3xl text-paper">{countdown}</p>
          ) : (
            <div className="h-1.5 w-full overflow-hidden rounded-full bg-raised">
              <div className="h-full bg-brass transition-[width] duration-300" style={{ width: `${Math.round(progress * 100)}%` }} />
            </div>
          )}
          <p className="min-h-[1.25rem] text-xs text-muted">{feedback ?? (countdown > 0 ? "Get into position…" : "Hold still…")}</p>
        </>
      ) : null}
      {phase === "side-prompt" ? (
        <div className="flex gap-2">
          <button type="button" onClick={onSide} className="rounded-full bg-dark px-5 py-2 text-sm font-medium text-ink hover:bg-dark-hover">
            Scan side
          </button>
          <button type="button" onClick={onSkipSide} className="rounded-full border border-line-bright px-5 py-2 text-sm text-paper hover:bg-raised">
            Skip
          </button>
        </div>
      ) : null}
      {phase !== "processing" ? (
        <button type="button" onClick={onCancel} className="text-xs text-faint hover:text-paper">
          Cancel scan
        </button>
      ) : null}
    </div>
  );
}
