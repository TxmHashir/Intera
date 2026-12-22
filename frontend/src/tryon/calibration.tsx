
import Link from "./link";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";

import { saveWearableCalibration } from "./actions";
import type { TryOnProduct } from "./types";

/**
 * Product selection + per-product calibration, shared by the face and body
 * try-on modes so both behave identically: the same switcher, the same sliders,
 * the same Save-to-catalogue flow.
 */

export type Calibration = { scale: number; offsetX: number; offsetY: number };
type SaveState = "idle" | "saving" | "saved" | "error";

export function useTryOnCalibration(catalog: TryOnProduct[]) {
  const [selectedId, setSelectedId] = useState(catalog[0].id);
  // Keyed by product id, so each product keeps its own dialled-in numbers while
  // you switch. Catalogue items can save theirs back to the row; samples just
  // print theirs to copy.
  const [calib, setCalib] = useState<Record<string, Calibration>>({});
  const [debug, setDebug] = useState(false);
  const [saveState, setSaveState] = useState<SaveState>("idle");

  const selected = catalog.find((p) => p.id === selectedId) ?? catalog[0];
  const current: Calibration = calib[selected.id] ?? {
    scale: selected.scale ?? 1,
    offsetX: selected.offset?.x ?? 0,
    offsetY: selected.offset?.y ?? 0,
  };

  // The animation loops are created once and cannot close over React state, so
  // they read the live selection through this ref, synced after every render.
  const renderStateRef = useRef({ product: selected, current, debug });
  useLayoutEffect(() => {
    renderStateRef.current = { product: selected, current, debug };
  });

  function select(id: string) {
    setSelectedId(id);
    setSaveState("idle");
  }
  function updateCalib(patch: Partial<Calibration>) {
    setCalib((c) => ({ ...c, [selected.id]: { ...current, ...patch } }));
    setSaveState("idle");
  }
  function resetCalib() {
    setCalib((c) => {
      const next = { ...c };
      delete next[selected.id];
      return next;
    });
    setSaveState("idle");
  }
  async function saveCalibration() {
    if (!selected.dbId) return;
    setSaveState("saving");
    const result = await saveWearableCalibration(selected.dbId, current);
    setSaveState(result.error ? "error" : "saved");
  }

  return {
    selected,
    current,
    debug,
    setDebug,
    saveState,
    select,
    updateCalib,
    resetCalib,
    saveCalibration,
    renderStateRef,
  };
}

/** Preloads every product image (idempotent). Drawing skips an image that has
 *  not finished decoding rather than throwing. */
export function useProductImages(catalog: TryOnProduct[]) {
  const imagesRef = useRef<Map<string, HTMLImageElement>>(new Map());
  const urlsKey = useMemo(() => catalog.map((p) => p.assetUrl).join("|"), [catalog]);
  useEffect(() => {
    for (const product of catalog) {
      if (imagesRef.current.has(product.assetUrl)) continue;
      // 3D models are loaded by the 3D renderer, not as images.
      if (/\.glb(\?|$)/i.test(product.assetUrl)) continue;
      const img = new Image();
      // Public Supabase URLs are cross-origin; anonymous CORS keeps the canvas
      // untainted (the bucket returns Access-Control-Allow-Origin: *).
      img.crossOrigin = "anonymous";
      img.src = product.assetUrl;
      imagesRef.current.set(product.assetUrl, img);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [urlsKey]);
  return imagesRef;
}

type CalibrationApi = ReturnType<typeof useTryOnCalibration>;

const chip = (active: boolean) =>
  `rounded-lg border px-4 py-2 text-sm transition-colors ${
    active
      ? "border-brass bg-raised text-paper"
      : "border-line bg-panel text-muted hover:border-line-bright hover:text-paper"
  }`;

export function ProductBar({ catalog, api }: { catalog: TryOnProduct[]; api: CalibrationApi }) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      {catalog.map((p) => (
        <button key={p.id} type="button" onClick={() => api.select(p.id)} className={chip(p.id === api.selected.id)}>
          {p.name}
        </button>
      ))}
      <button
        type="button"
        onClick={() => api.setDebug((d) => !d)}
        className={`ml-auto ${chip(api.debug)}`}
      >
        {api.debug ? "Calibrating…" : "Calibrate"}
      </button>
    </div>
  );
}

function Slider({
  label,
  value,
  display,
  min,
  max,
  step,
  onChange,
}: {
  label: string;
  value: number;
  display: string;
  min: number;
  max: number;
  step: number;
  onChange: (v: number) => void;
}) {
  return (
    <label className="block space-y-1">
      <span className="flex justify-between font-mono text-[11px] text-muted">
        <span>{label}</span>
        <span className="text-paper">{display}</span>
      </span>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        className="w-full accent-brass"
      />
    </label>
  );
}

/** The calibration sliders (when Calibrate is on) or the footer hint (when off). */
export function CalibrationPanel({ api, usingSamples }: { api: CalibrationApi; usingSamples: boolean }) {
  const { selected, current } = api;

  if (!api.debug) {
    return (
      <p className="font-mono text-[11px] tracking-wide text-faint">
        {usingSamples ? (
          <>
            Showing sample items.{" "}
            <Link href="/dashboard/wearables" className="text-teal-bright underline underline-offset-2">
              Add your own products
            </Link>{" "}
            to try them on for real.
          </>
        ) : (
          <>
            Tap “Calibrate” to line an item up, then Save.{" "}
            <Link href="/dashboard/wearables" className="text-teal-bright underline underline-offset-2">
              Manage products
            </Link>
          </>
        )}
      </p>
    );
  }

  return (
    <div className="space-y-4 rounded-xl border border-line bg-panel p-4">
      <div className="flex items-center justify-between">
        <p className="text-sm text-paper">Calibrating: {selected.name}</p>
        <button
          type="button"
          onClick={api.resetCalib}
          className="rounded-lg border border-line-bright bg-raised px-3 py-1.5 text-xs text-muted hover:text-paper"
        >
          Reset
        </button>
      </div>

      <Slider
        label="Size"
        value={current.scale}
        display={`${current.scale.toFixed(2)}×`}
        min={0.3}
        max={3}
        step={0.02}
        onChange={(v) => api.updateCalib({ scale: v })}
      />
      <Slider
        label="Horizontal"
        value={current.offsetX}
        display={current.offsetX.toFixed(3)}
        min={-0.3}
        max={0.3}
        step={0.005}
        onChange={(v) => api.updateCalib({ offsetX: v })}
      />
      <Slider
        label="Vertical (down +)"
        value={current.offsetY}
        display={current.offsetY.toFixed(3)}
        min={-0.3}
        max={0.3}
        step={0.005}
        onChange={(v) => api.updateCalib({ offsetY: v })}
      />

      {selected.dbId ? (
        <div className="flex items-center gap-3 border-t border-line pt-3">
          <button
            type="button"
            onClick={api.saveCalibration}
            disabled={api.saveState === "saving"}
            className="rounded-lg border border-brass bg-raised px-4 py-2 text-sm text-paper transition-colors hover:border-faint disabled:opacity-50"
          >
            {api.saveState === "saving" ? "Saving…" : "Save calibration"}
          </button>
          {api.saveState === "saved" ? (
            <span className="font-mono text-[11px] text-teal-bright">Saved ✓</span>
          ) : null}
          {api.saveState === "error" ? (
            <span className="font-mono text-[11px] text-danger">Could not save</span>
          ) : null}
        </div>
      ) : (
        <p className="font-mono text-[10px] leading-relaxed text-faint">
          Sample item — nothing to save. Copy this into the sample list:
          <br />
          <span className="text-teal-bright">
            scale: {current.scale.toFixed(2)}, offset: {"{"} x: {current.offsetX.toFixed(3)}, y:{" "}
            {current.offsetY.toFixed(3)} {"}"}
          </span>
        </p>
      )}
    </div>
  );
}
