
import { useEffect, useRef, useState } from "react";

import { type LoadedModel, loadModel, prepare, type PrepResult } from "./model-prep";
import type { WearableType } from "./types";

/**
 * Review step for an uploaded 3D model: shows a front-view preview, what was
 * cleaned up, and lets the shop leave parts out or turn the model round.
 * Reports the prepared file (or null while working / on error) to the parent,
 * which uploads it instead of the raw file.
 */
export function ModelReview({
  file,
  type,
  onReady,
}: {
  file: File;
  type: WearableType;
  onReady: (blob: Blob | null) => void;
}) {
  const modelRef = useRef<LoadedModel | null>(null);
  const [result, setResult] = useState<PrepResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(true);
  const [exclude, setExclude] = useState<string[] | undefined>(undefined);
  const [flip, setFlip] = useState(false);
  const onReadyRef = useRef(onReady);
  useEffect(() => {
    onReadyRef.current = onReady;
  });

  // Load once per file.
  useEffect(() => {
    let cancelled = false;
    modelRef.current = null;
    onReadyRef.current(null);
    loadModel(file)
      .then((m) => {
        if (cancelled) return;
        modelRef.current = m;
        setExclude(m.parts.filter((p) => !p.include).map((p) => p.id));
      })
      .catch((e: unknown) => {
        if (!cancelled) {
          setError(e instanceof Error ? e.message : "Could not read this model.");
          setBusy(false);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [file]);

  // Re-prepare whenever the choices change.
  useEffect(() => {
    const model = modelRef.current;
    if (!model || exclude === undefined) return;
    let cancelled = false;
    setBusy(true);
    onReadyRef.current(null);
    prepare(model, type, { exclude, flip })
      .then((r) => {
        if (cancelled) return;
        setResult(r);
        setError(null);
        onReadyRef.current(r.blob);
      })
      .catch((e: unknown) => !cancelled && setError(e instanceof Error ? e.message : "Could not prepare this model."))
      .finally(() => !cancelled && setBusy(false));
    return () => {
      cancelled = true;
    };
  }, [exclude, flip, type]);

  const toggle = (id: string) =>
    setExclude((ex) => (ex?.includes(id) ? ex.filter((x) => x !== id) : [...(ex ?? []), id]));

  return (
    <div className="space-y-3 rounded-xl border border-line bg-ink p-3">
      <div className="flex gap-3">
        <div className="flex h-36 w-36 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-line bg-raised">
          {result && !busy ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={result.previewUrl} alt="Front view of the model" className="h-full w-full object-contain" />
          ) : (
            <span className="animate-pulse-slow font-mono text-[10px] tracking-wide text-faint uppercase">
              {error ? "—" : "Preparing…"}
            </span>
          )}
        </div>
        <div className="min-w-0 flex-1 space-y-1.5 text-xs text-muted">
          <p className="text-sm font-medium text-paper">3D model check</p>
          {result ? (
            <>
              <p>
                {result.stats.originalMB} MB → <span className="text-paper">{result.stats.preparedMB} MB</span> ·{" "}
                {result.stats.trianglesAfter.toLocaleString()} triangles · {result.stats.textures} texture(s)
                {result.stats.widthMm ? ` · ${result.stats.widthMm} mm wide` : ""}
              </p>
              <p className="text-faint">The preview is the FRONT as the try-on will see it.</p>
              <button
                type="button"
                onClick={() => setFlip((f) => !f)}
                className="rounded-md border border-line-bright bg-raised px-2 py-1 text-[11px] text-paper hover:border-faint"
              >
                {flip ? "Undo turn" : "Shows the back? Turn 180°"}
              </button>
            </>
          ) : null}
          {error ? <p className="text-danger">{error}</p> : null}
        </div>
      </div>

      {result && result.parts.length > 1 ? (
        <div className="space-y-1">
          <p className="text-[11px] font-medium text-paper">Parts</p>
          {result.parts.map((p) => (
            <label key={p.id} className="flex items-center gap-2 text-[11px] text-muted">
              <input type="checkbox" checked={p.include} onChange={() => toggle(p.id)} className="accent-brass" />
              <span className="truncate text-paper">{p.name}</span>
              <span className="text-faint">{p.triangles.toLocaleString()} tris</span>
              {p.note ? <span className="text-brass">{p.note}</span> : null}
            </label>
          ))}
        </div>
      ) : null}

      {result?.warnings.map((w) => (
        <p key={w} className="rounded-md bg-danger-dim/60 px-2 py-1.5 text-[11px] text-paper">
          ⚠ {w}
        </p>
      ))}
      {result?.notes.map((n) => (
        <p key={n} className="text-[11px] text-faint">
          ✓ {n}
        </p>
      ))}
    </div>
  );
}
