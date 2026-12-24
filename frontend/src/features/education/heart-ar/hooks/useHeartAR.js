/**
 * useHeartAR — bridges the imperative HeartEngine to React. Owns the engine,
 * routes its callbacks to component state, exposes the control setters, and tears
 * everything down on unmount (camera off, GPU freed). The engine is created on an
 * explicit user action (Start scanning / Preview), never in an effect, so React
 * StrictMode's double-mount can't open two cameras.
 *
 * Author: Muhammad Hashir Javed
 */
import { useCallback, useEffect, useRef, useState } from 'react'
import { HeartEngine } from '../engine/HeartEngine.js'

function createLabelStore() {
  let data = []
  const listeners = new Set()
  return {
    set(d) { data = d; listeners.forEach((fn) => fn()) },
    subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn) },
    getSnapshot() { return data },
  }
}

export function useHeartAR() {
  const containerRef = useRef(null)
  const engineRef = useRef(null)
  const labelStoreRef = useRef(null)
  if (!labelStoreRef.current) labelStoreRef.current = createLabelStore()

  const [phase, setPhase] = useState('intro') // intro | started (overlays follow `status`)
  const [mode, setMode] = useState(null) // preview | ar | xr
  const [status, setStatus] = useState('idle')
  const [statusDetail, setStatusDetail] = useState('')
  const [progress, setProgress] = useState(0)
  const [tracking, setTracking] = useState(false)
  const [selected, setSelected] = useState(null)
  const [showAbout, setShowAbout] = useState(false)
  const [worldAR, setWorldAR] = useState(null) // null=checking, true/false=supported?
  const [xrPlaced, setXrPlaced] = useState(false) // heart dropped on the floor yet?

  // Does this device support WebXR world placement (immersive-ar)?
  useEffect(() => {
    let alive = true
    HeartEngine.isWorldARSupported().then((ok) => { if (alive) setWorldAR(ok) })
    return () => { alive = false }
  }, [])

  // controls (UI source of truth, mirrored into the engine)
  const [beatOn, setBeatOn] = useState(true)
  const [flowOn, setFlowOn] = useState(false)
  const [flowSpeed, setFlowSpeed] = useState(1) // 0.25×–2×
  const [labelsOn, setLabelsOn] = useState(true)
  const [explodeT, setExplodeT] = useState(0)
  const [cutOn, setCutOn] = useState(false)
  const [cutT, setCutT] = useState(0.5)
  const [kept, setKept] = useState(false)

  useEffect(() => () => engineRef.current?.stop(), [])

  const callbacks = {
    onStatus: (s, d) => {
      setStatus(s)
      if (d) setStatusDetail(d)
      if (s === 'ready-preview') setMode('preview')
      if (s === 'ready-ar') setMode('ar')
      if (s === 'ready-xr') setMode('xr')
      if (s === 'xr-ended') {
        // session closed (user left AR) → back to the start screen
        engineRef.current?.stop()
        engineRef.current = null
        setMode(null)
        setXrPlaced(false)
        setPhase('intro')
        setStatus('idle')
      }
    },
    onProgress: setProgress,
    onTracking: setTracking,
    onXR: ({ placed }) => setXrPlaced(placed),
    onLabels: (l) => labelStoreRef.current.set(l),
    onSelect: setSelected,
    onReset: (which) => {
      if (which === 'all') {
        setBeatOn(true); setFlowOn(false); setLabelsOn(true)
        setExplodeT(0); setCutOn(false); setKept(false)
      }
      setSelected(null)
    },
  }

  const start = useCallback(async (startMode) => {
    if (engineRef.current) return
    setPhase('started')
    setStatus('loading')
    const engine = new HeartEngine({ container: containerRef.current, callbacks })
    engineRef.current = engine
    try {
      if (startMode === 'xr') {
        // XR must request the session within the tap's activation, so it loads
        // the model itself AFTER the session is granted (don't await loadModel here).
        await engine.startXR(containerRef.current?.parentElement)
      } else {
        const ok = await engine.loadModel()
        if (!ok) return // asset-missing surfaced via status
        if (startMode === 'preview') await engine.startPreview()
        else await engine.startAR()
      }
      // mirror current control state into the engine
      engine.setBeat(beatOn)
      engine.setFlow(flowOn)
      engine.setFlowSpeed(flowSpeed)
      engine.setLabels(labelsOn)
    } catch (err) {
      setStatus('camera-error')
      setStatusDetail(String(err?.message || err))
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [beatOn, flowOn, flowSpeed, labelsOn])

  const startScanning = useCallback(() => start('ar'), [start])
  const startPreview = useCallback(() => start('preview'), [start])
  const startWorldAR = useCallback(() => start('xr'), [start])

  // Fallback when the camera is refused / target missing: tear down and go preview.
  const switchToPreview = useCallback(async () => {
    engineRef.current?.stop()
    engineRef.current = null
    setStatus('idle')
    await start('preview')
  }, [start])

  const e = () => engineRef.current
  const actions = {
    toggleBeat: useCallback(() => setBeatOn((v) => { e()?.setBeat(!v); return !v }), []),
    toggleFlow: useCallback(() => setFlowOn((v) => { e()?.setFlow(!v); return !v }), []),
    changeFlowSpeed: useCallback((v) => { setFlowSpeed(v); e()?.setFlowSpeed(v) }, []),
    toggleLabels: useCallback(() => setLabelsOn((v) => { e()?.setLabels(!v); return !v }), []),
    changeExplode: useCallback((v) => { setExplodeT(v); e()?.setExplode(v) }, []),
    toggleCut: useCallback(() => setCutOn((v) => { e()?.setCut(!v); return !v }), []),
    changeCutPos: useCallback((v) => { setCutT(v); e()?.setCutPos(v) }, []),
    toggleKept: useCallback(() => setKept((v) => { e()?.setKeptOnScreen(!v); return !v }), []),
    selectName: useCallback((name) => e()?.selectMesh(name), []),
    closeInfo: useCallback(() => { setSelected(null); e()?.model?.highlight?.(null) }, []),
    resetAll: useCallback(() => e()?.resetAll(), []),
    toggleAbout: useCallback(() => setShowAbout((v) => !v), []),
    switchToPreview,
    // world-AR (WebXR) actions
    xrMove: useCallback(() => e()?.startXRMove(), []),
    xrEnlarge: useCallback(() => e()?.nudgeScale(1.25), []),
    xrShrink: useCallback(() => e()?.nudgeScale(0.8), []),
    exitXR: useCallback(() => e()?.exitXR(), []),
  }

  return {
    containerRef,
    labelStore: labelStoreRef.current,
    phase, mode, status, statusDetail, progress, tracking, selected, showAbout,
    worldAR, xrPlaced,
    controls: { beatOn, flowOn, flowSpeed, labelsOn, explodeT, cutOn, cutT, kept },
    startScanning, startPreview, startWorldAR,
    actions,
  }
}
