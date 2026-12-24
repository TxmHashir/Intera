/**
 * useSkeletonAR — bridges the imperative SkeletonEngine to React. Owns the
 * engine, routes its callbacks to component state, exposes the control setters,
 * owns the "find the bone" quiz, and tears everything down on unmount (camera
 * off, GPU freed). The engine is created only on an explicit user action, so
 * StrictMode's double-mount can't open two cameras.
 *
 * Author: Muhammad Hashir Javed
 */
import { useCallback, useEffect, useRef, useState } from 'react'
import { SkeletonEngine } from '../engine/SkeletonEngine.js'
import { SKELETON_LABELS } from '../data/skeleton-labels'

function createLabelStore() {
  let data = []
  const listeners = new Set()
  return {
    set(d) { data = d; listeners.forEach((fn) => fn()) },
    subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn) },
    getSnapshot() { return data },
  }
}

const baseOf = (mesh) => mesh.replace(/^(left_|right_)/, '')

// Distinct bone concepts for the quiz (left + right share one concept).
const QUIZ_BASES = (() => {
  const map = new Map()
  for (const l of SKELETON_LABELS) {
    const base = baseOf(l.mesh)
    if (!map.has(base)) map.set(base, { base, name: l.name, scientific: l.scientific })
  }
  return [...map.values()]
})()

const commonNameFor = (mesh) => {
  const l = SKELETON_LABELS.find((x) => x.mesh === mesh)
  return l ? l.name : 'bone'
}

function buildQuestions(n = 10) {
  const pool = [...QUIZ_BASES]
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[pool[i], pool[j]] = [pool[j], pool[i]]
  }
  return pool.slice(0, Math.min(n, pool.length)).map((b) => ({
    base: b.base,
    prompt: `Find the ${b.scientific.toLowerCase()}`,
    name: b.name,
  }))
}

export function useSkeletonAR() {
  const containerRef = useRef(null)
  const engineRef = useRef(null)
  const labelStoreRef = useRef(null)
  if (!labelStoreRef.current) labelStoreRef.current = createLabelStore()

  const [phase, setPhase] = useState('intro') // intro | started
  const [mode, setMode] = useState(null) // preview | ar | xr
  const [status, setStatus] = useState('idle')
  const [statusDetail, setStatusDetail] = useState('')
  const [progress, setProgress] = useState(0)
  const [tracking, setTracking] = useState(false)
  const [selected, setSelected] = useState(null) // tapped bone info
  const [joint, setJoint] = useState(null) // active joint info
  const [activeJoint, setActiveJoint] = useState(null) // id | 'all' | null
  const [showAbout, setShowAbout] = useState(false)
  const [worldAR, setWorldAR] = useState(null)
  const [xrPlaced, setXrPlaced] = useState(false)

  // controls
  const [labelsOn, setLabelsOn] = useState(true)
  const [explodeT, setExplodeT] = useState(0)

  // quiz
  const [quiz, setQuiz] = useState(null) // {questions, idx, score, result, done}

  useEffect(() => {
    let alive = true
    SkeletonEngine.isWorldARSupported().then((ok) => { if (alive) setWorldAR(ok) })
    return () => { alive = false }
  }, [])

  useEffect(() => () => engineRef.current?.stop(), [])

  const callbacks = {
    onStatus: (s, d) => {
      setStatus(s)
      if (d) setStatusDetail(d)
      if (s === 'ready-preview') setMode('preview')
      if (s === 'ready-ar') setMode('ar')
      if (s === 'ready-xr') setMode('xr')
      if (s === 'xr-ended') {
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
    onSelect: (info) => { setSelected(info); if (info) setJoint(null) },
    onJoint: (info) => { setJoint(info); setSelected(null); setActiveJoint(info.id) },
    onJointDone: () => { setActiveJoint(null) },
    onQuizTap: (mesh) => handleQuizTap(mesh),
    onReset: (which) => {
      if (which === 'all') { setLabelsOn(true); setExplodeT(0); setJoint(null); setActiveJoint(null) }
      setSelected(null)
    },
  }

  const e = () => engineRef.current

  // -------- quiz handling (needs engine + quiz state) --------
  const quizRef = useRef(null)
  quizRef.current = quiz

  const handleQuizTap = (mesh) => {
    const q = quizRef.current
    if (!q || q.done || q.result?.correct) return // wait for Next after a correct answer
    if (!mesh) return // tapped empty space
    const correct = baseOf(mesh) === q.questions[q.idx].base
    if (correct) {
      e()?.flashCorrect(mesh)
      setQuiz((s) => ({ ...s, score: s.score + 1, result: { correct: true } }))
    } else {
      e()?.flashWrong(mesh)
      setQuiz((s) => ({ ...s, result: { correct: false, tapped: commonNameFor(mesh) } }))
    }
  }

  const start = useCallback(async (startMode) => {
    if (engineRef.current) return
    setPhase('started')
    setStatus('loading')
    const engine = new SkeletonEngine({ container: containerRef.current, callbacks })
    engineRef.current = engine
    try {
      if (startMode === 'xr') {
        await engine.startXR(containerRef.current?.parentElement)
      } else {
        const ok = await engine.loadModel()
        if (!ok) return
        if (startMode === 'preview') await engine.startPreview()
        else await engine.startAR()
      }
      engine.setLabels(labelsOn)
    } catch (err) {
      setStatus('camera-error')
      setStatusDetail(String(err?.message || err))
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [labelsOn])

  const startScanning = useCallback(() => start('ar'), [start])
  const startPreview = useCallback(() => start('preview'), [start])
  const startWorldAR = useCallback(() => start('xr'), [start])

  const switchToPreview = useCallback(async () => {
    engineRef.current?.stop()
    engineRef.current = null
    setStatus('idle')
    await start('preview')
  }, [start])

  const actions = {
    toggleLabels: useCallback(() => setLabelsOn((v) => { e()?.setLabels(!v); return !v }), []),
    changeExplode: useCallback((v) => { setExplodeT(v); e()?.setExplode(v) }, []),
    playJoint: useCallback((id) => { setExplodeT(0); e()?.playJoint(id) }, []),
    playAllJoints: useCallback(() => { setExplodeT(0); e()?.playAllJoints() }, []),
    stopJoint: useCallback(() => e()?.stopJoint(), []),
    focus: useCallback((area) => e()?.focus(area), []),
    selectName: useCallback((name) => e()?.selectMesh(name), []),
    closeInfo: useCallback(() => { setSelected(null); setJoint(null); e()?.model?.highlight?.(null) }, []),
    resetAll: useCallback(() => e()?.resetAll(), []),
    toggleAbout: useCallback(() => setShowAbout((v) => !v), []),
    switchToPreview,
    // quiz
    startQuiz: useCallback(() => {
      setQuiz({ questions: buildQuestions(10), idx: 0, score: 0, result: null, done: false })
      e()?.setQuizActive(true)
    }, []),
    quizNext: useCallback(() => {
      setQuiz((s) => {
        if (!s) return s
        const nextIdx = s.idx + 1
        if (nextIdx >= s.questions.length) return { ...s, done: true, result: null }
        return { ...s, idx: nextIdx, result: null }
      })
      e()?.model?.highlight?.(null)
      setSelected(null)
    }, []),
    exitQuiz: useCallback(() => { setQuiz(null); e()?.setQuizActive(false); setSelected(null) }, []),
    // world-AR
    xrMove: useCallback(() => e()?.startXRMove(), []),
    xrEnlarge: useCallback(() => e()?.nudgeScale(1.25), []),
    xrShrink: useCallback(() => e()?.nudgeScale(0.8), []),
    exitXR: useCallback(() => e()?.exitXR(), []),
  }

  return {
    containerRef,
    labelStore: labelStoreRef.current,
    phase, mode, status, statusDetail, progress, tracking,
    selected, joint, activeJoint, showAbout, worldAR, xrPlaced, quiz,
    controls: { labelsOn, explodeT },
    startScanning, startPreview, startWorldAR,
    actions,
  }
}
