/**
 * SkeletonEngine — orchestrates the Interactive Human Skeleton AR. Shares the
 * heart viewer's three modes and anti-shake/fade/governor/WebXR machinery, but
 * drives the skeleton's own features: joint movements (sub-ranges of the `Joints`
 * clip), pull-apart (`Explode`), focus framing, labels/tap, and a "find the bone"
 * quiz. It anchors to target INDEX 1 of targets.mind (index 0 = heart).
 *
 *   preview — plain background, our renderer, no camera (laptop rig / fallback).
 *   ar      — MindARThree owns the renderer; content rides our smoothed trackGroup.
 *   xr      — WebXR immersive-ar: drop on the floor and walk around (ARCore).
 *
 * §3: the two clips never blend — see skeletonModel.setClipMode.
 *
 * Author: Muhammad Hashir Javed
 */
import {
  ACESFilmicToneMapping,
  Clock,
  DirectionalLight,
  Group,
  Mesh,
  MeshBasicMaterial,
  PerspectiveCamera,
  PMREMGenerator,
  Quaternion,
  Raycaster,
  RingGeometry,
  Scene,
  SRGBColorSpace,
  Vector3,
  WebGLRenderer,
} from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js'
import { MindARThree } from 'mind-ar/dist/mindar-image-three.prod.js'
import { buildSkeletonModel } from './skeletonModel.js'
import { makeLabelData, projectLabels, pickMeshAt } from './skeletonLabels.js'
import { SKELETON_JOINTS } from '../data/skeleton-joints'
import { attachGestures } from '../../shared/gestures.js'

export const MODEL_URL = '/models/skeleton.glb'
export const TARGET_URL = '/ar-targets/targets.mind'
export const TARGET_INDEX = 1 // index 0 = heart, index 1 = skeleton

const SCALE_MIN = 0.5
const SCALE_MAX = 3
const ROT_SPEED = 0.01
const PAN_SPEED = 0.004
const PAN_LIMIT = 1.6
const EXPLODE_SMOOTH = 0.2 // seconds
const FOCUS_SMOOTH = 0.25 // seconds, for focus framing
const HOLD_MS = 3500
const FADE_MS = 900

const XR_START_SCALE = 0.3
const XR_SCALE_MIN = 0.1
const XR_SCALE_MAX = 8

const FILTER_MIN_CF = 0.001
const FILTER_BETA = 30
const TRACK_TAU = 0.22

// Focus presets: f = fraction of the model's half-height to centre on
// (+up / −down), xf = fraction of half-width (−left bones), s = target zoom.
const FOCUS = {
  head: { f: 0.8, xf: 0, s: 2.6 },
  chest: { f: 0.3, xf: 0, s: 2.0 },
  arm: { f: 0.42, xf: -0.55, s: 2.2 },
  leg: { f: -0.52, xf: 0, s: 2.0 },
}

export class SkeletonEngine {
  constructor({ container, callbacks = {} }) {
    this.container = container
    this.cb = callbacks
    this.mode = null
    this.clock = new Clock()
    this.raycaster = new Raycaster()

    this.renderer = null
    this.scene = null
    this.camera = null
    this.mindar = null
    this.anchor = null
    this.trackGroup = null
    this._snapNext = false
    this._tPos = new Vector3()
    this._tQuat = new Quaternion()
    this._tScl = new Vector3()
    this.pmrem = null
    this.envRT = null
    this.detachGestures = null

    this.model = null
    this.labelData = []

    // control + interaction state
    this.userRot = { x: 0, y: 0 }
    this.userScale = 1
    this.userOffset = { x: 0, y: 0 }
    this._scaleMin = SCALE_MIN
    this._scaleMax = SCALE_MAX
    this._pinchStartScale = 1

    this.labelsOn = true
    this.explodeTarget = 0
    this.explodeCurrent = 0
    this._clipMode = 'none' // 'none' | 'joint' | 'explode'

    // joints
    this.jointPlaying = false
    this.jointTime = 0
    this.jointEnd = 0
    this.playAll = false
    this._announcedJoint = null

    // focus framing
    this.focusTarget = null // { scale, x, y }

    // quiz
    this.quizActive = false

    // WebXR
    this.xrSession = null
    this.placeGroup = null
    this.reticle = null
    this._hitTestSource = null
    this._placed = false
    this._placing = true

    // tracking-loss fade
    this._tracked = false
    this._lostAt = 0
    this._vis = 1
    this._visTarget = 1
    this._jumpSkips = 0

    // perf governor
    this._fpsSamples = []
    this._lowPerf = false
    this._belowSince = 0

    this._render = this._render.bind(this)
    this._renderXR = this._renderXR.bind(this)
    this._onXRSelect = this._onXRSelect.bind(this)
  }

  static async isWorldARSupported() {
    try {
      return !!(await navigator.xr?.isSessionSupported?.('immersive-ar'))
    } catch {
      return false
    }
  }

  // ------------------------------------------------------------- model loading
  async loadModel() {
    this.cb.onStatus?.('loading')
    const loader = new GLTFLoader() // skeleton.glb is not Draco/Meshopt
    let gltf
    try {
      gltf = await loader.loadAsync(MODEL_URL, (ev) => {
        if (ev.total) this.cb.onProgress?.(ev.loaded / ev.total)
      })
    } catch (err) {
      this.cb.onStatus?.('asset-missing', `public/models/skeleton.glb — ${err?.message || err}`)
      return false
    }
    this.model = buildSkeletonModel(gltf)
    this.labelData = makeLabelData(this.model.meshesByName)
    this.model.setClipMode('none')
    // eslint-disable-next-line no-console
    console.info('[SkeletonAR] meshes:', [...this.model.meshesByName.keys()])
    return true
  }

  // --------------------------------------------------------------- preview mode
  async startPreview() {
    this.mode = 'preview'
    this.renderer = new WebGLRenderer({ alpha: true, antialias: true, powerPreference: 'high-performance' })
    this._tuneRenderer()
    this.renderer.setSize(this.container.clientWidth || 1, this.container.clientHeight || 1)
    this.renderer.domElement.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;touch-action:none;'
    this.container.appendChild(this.renderer.domElement)

    this.scene = new Scene()
    this.camera = new PerspectiveCamera(
      45,
      (this.container.clientWidth || 1) / (this.container.clientHeight || 1),
      0.01,
      100,
    )
    this.camera.position.set(0, 0, 2.6)

    this._setupLighting()
    this.scene.add(this.model.userPivot)
    this._bindResize()
    this._bindGestures(this.container)

    this.renderer.setAnimationLoop(this._render)
    this.cb.onStatus?.('ready-preview')
  }

  // -------------------------------------------------------------------- AR mode
  async startAR() {
    let targetOk = false
    try {
      const res = await fetch(TARGET_URL, { method: 'HEAD' })
      const ct = res.headers.get('content-type') || ''
      targetOk = res.ok && !ct.includes('text/html')
    } catch {
      targetOk = false
    }
    if (!targetOk) {
      this.cb.onStatus?.('target-missing', 'public/ar-targets/targets.mind')
      return false
    }

    this.mode = 'ar'
    try {
      this.mindar = new MindARThree({
        container: this.container,
        imageTargetSrc: TARGET_URL,
        uiLoading: 'no',
        uiScanning: 'no',
        uiError: 'no',
        maxTrack: 1,
        filterMinCF: FILTER_MIN_CF,
        filterBeta: FILTER_BETA,
      })
      this.renderer = this.mindar.renderer
      this.scene = this.mindar.scene
      this.camera = this.mindar.camera
      this._tuneRenderer()
      this.renderer.domElement.style.touchAction = 'none'

      // Anchor to the SKELETON picture (index 1).
      this.anchor = this.mindar.addAnchor(TARGET_INDEX)
      this.trackGroup = new Group()
      this.trackGroup.visible = false
      this.scene.add(this.trackGroup)
      this.trackGroup.add(this.model.userPivot)
      this.anchor.onTargetFound = () => this._onFound()
      this.anchor.onTargetLost = () => this._onLost()

      this._setupLighting()
      this._bindGestures(this.container)

      await Promise.race([
        this.mindar.start(),
        new Promise((_, reject) =>
          setTimeout(() => reject(new Error('Tracker did not start (check targets.mind).')), 15000),
        ),
      ])
      this.renderer.setAnimationLoop(this._render)
      this.cb.onStatus?.('ready-ar')
      return true
    } catch (err) {
      const denied = err?.name === 'NotAllowedError' || err?.name === 'SecurityError'
      this.cb.onStatus?.(denied ? 'camera-denied' : 'camera-error', err?.message || String(err))
      return false
    }
  }

  // ------------------------------------------------- WebXR world placement mode
  async startXR(overlayEl) {
    this.mode = 'xr'
    this._scaleMin = XR_SCALE_MIN
    this._scaleMax = XR_SCALE_MAX
    this.userScale = XR_START_SCALE
    this.userRot = { x: 0, y: 0 }

    try {
      const session = await navigator.xr.requestSession('immersive-ar', {
        requiredFeatures: ['hit-test'],
        optionalFeatures: ['local-floor', 'dom-overlay', 'anchors'],
        ...(overlayEl ? { domOverlay: { root: overlayEl } } : {}),
      })
      this.xrSession = session
      session.addEventListener('end', () => this._onXRSessionEnd())

      if (!this.model) {
        const ok = await this.loadModel()
        if (!ok) {
          await session.end()
          return false
        }
      }

      this.renderer = new WebGLRenderer({ alpha: true, antialias: true, powerPreference: 'high-performance' })
      this._tuneRenderer()
      this.renderer.xr.enabled = true
      this.renderer.setSize(this.container.clientWidth || 1, this.container.clientHeight || 1)
      this.renderer.domElement.style.cssText =
        'position:fixed;top:0;left:0;width:1px;height:1px;opacity:0;pointer-events:none;'
      document.body.appendChild(this.renderer.domElement)

      this.scene = new Scene()
      this.camera = new PerspectiveCamera(
        70,
        (this.container.clientWidth || 1) / (this.container.clientHeight || 1),
        0.01,
        50,
      )
      this._setupLighting()

      this.placeGroup = new Group()
      this.placeGroup.visible = false
      this.scene.add(this.placeGroup)
      this.placeGroup.add(this.model.userPivot)
      this.model.userPivot.visible = true

      const ring = new RingGeometry(0.07, 0.09, 32).rotateX(-Math.PI / 2)
      this.reticle = new Mesh(ring, new MeshBasicMaterial({ color: 0x38bdf8 }))
      this.reticle.matrixAutoUpdate = false
      this.reticle.visible = false
      this.scene.add(this.reticle)

      this.renderer.xr.setReferenceSpaceType('local')
      await this.renderer.xr.setSession(session)

      const viewerSpace = await session.requestReferenceSpace('viewer')
      this._hitTestSource = await session.requestHitTestSource({ space: viewerSpace })
      session.addEventListener('select', this._onXRSelect)

      this._bindGestures(overlayEl || this.container)

      this._placed = false
      this._placing = true
      this.renderer.setAnimationLoop(this._renderXR)
      this.cb.onStatus?.('ready-xr')
      this.cb.onXR?.({ placed: false })
      return true
    } catch (err) {
      const denied = err?.name === 'NotAllowedError' || err?.name === 'SecurityError'
      this.cb.onStatus?.(denied ? 'xr-denied' : 'xr-error', err?.message || String(err))
      return false
    }
  }

  _renderXR(_time, frame) {
    const dt = Math.min(this.clock.getDelta(), 0.05)
    this._updateModel(dt)

    const halfH = (this.model.size.y * this.model.baseFit * this.userScale) / 2
    this.model.userPivot.position.set(0, halfH, 0)

    if (frame && this._hitTestSource && this._placing) {
      const refSpace = this.renderer.xr.getReferenceSpace()
      const hits = frame.getHitTestResults(this._hitTestSource)
      if (hits.length) {
        const pose = hits[0].getPose(refSpace)
        if (pose) {
          this.reticle.visible = true
          this.reticle.matrix.fromArray(pose.transform.matrix)
        }
      } else {
        this.reticle.visible = false
      }
    } else if (this.reticle) {
      this.reticle.visible = false
    }

    this.cb.onLabels?.([]) // labels off in world mode (v1)
    this._govern(dt)
    this.renderer.render(this.scene, this.camera)
  }

  _onXRSelect() {
    if (this.mode !== 'xr' || !this._placing || !this.reticle?.visible) return
    this.placeGroup.position.setFromMatrixPosition(this.reticle.matrix)
    this.placeGroup.visible = true
    this._placed = true
    this._placing = false
    this.reticle.visible = false
    this.cb.onXR?.({ placed: true })
  }

  startXRMove() {
    if (this.mode !== 'xr') return
    this._placing = true
    this.cb.onXR?.({ placed: false })
  }

  nudgeScale(factor) {
    this.userScale = clamp(this.userScale * factor, this._scaleMin, this._scaleMax)
  }

  async exitXR() {
    try {
      await this.xrSession?.end()
    } catch {
      /* ignore */
    }
  }

  _onXRSessionEnd() {
    this.xrSession = null
    this._hitTestSource = null
    this.renderer?.setAnimationLoop(null)
    this.cb.onStatus?.('xr-ended')
  }

  // ---------------------------------------------------------------- shared setup
  _tuneRenderer() {
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2))
    this.renderer.outputColorSpace = SRGBColorSpace
    this.renderer.toneMapping = ACESFilmicToneMapping
    this.renderer.toneMappingExposure = 1
  }

  _setupLighting() {
    this.pmrem = new PMREMGenerator(this.renderer)
    this.envRT = this.pmrem.fromScene(new RoomEnvironment(), 0.04)
    this.scene.environment = this.envRT.texture
    const key = new DirectionalLight(0xffffff, 2.2)
    key.position.set(-2, 3, 3)
    this.scene.add(key)
  }

  _bindResize() {
    this._resize = () => {
      const w = this.container.clientWidth || 1
      const h = this.container.clientHeight || 1
      this.renderer.setSize(w, h)
      if (this.mode === 'preview') {
        this.camera.aspect = w / h
        this.camera.updateProjectionMatrix()
      }
    }
    this._ro = new ResizeObserver(this._resize)
    this._ro.observe(this.container)
  }

  _bindGestures(el) {
    this.detachGestures = attachGestures(el, {
      onRotate: (dx, dy) => {
        this.focusTarget = null // any manual move cancels a focus framing
        this.userRot.y += dx * ROT_SPEED
        this.userRot.x = clamp(this.userRot.x + dy * ROT_SPEED * 0.6, -1.2, 1.2)
      },
      onPinchStart: () => {
        this._pinchStartScale = this.userScale
      },
      onPinch: (ratio) => {
        this.focusTarget = null
        this.userScale = clamp(this._pinchStartScale * ratio, this._scaleMin, this._scaleMax)
      },
      onPan: (dx, dy) => {
        this.focusTarget = null
        this.userOffset.x = clamp(this.userOffset.x + dx * PAN_SPEED, -PAN_LIMIT, PAN_LIMIT)
        this.userOffset.y = clamp(this.userOffset.y - dy * PAN_SPEED, -PAN_LIMIT, PAN_LIMIT)
      },
      onDoubleTap: () => this.resetView(),
      onTap: (x, y) => this._tap(x, y),
    })
  }

  // --------------------------------------------------------------- render loop
  _updateModel(dt) {
    this.model.mixer.update(dt)

    // Decide which single clip is active this frame (§3 — never blend).
    const wantMode = this.jointPlaying ? 'joint' : this.explodeCurrent > 0.02 || this.explodeTarget > 0.02 ? 'explode' : 'none'
    if (wantMode !== this._clipMode) {
      this._clipMode = wantMode
      this.model.setClipMode(wantMode)
    }

    // Joints: advance the clip time through the active sub-range.
    if (this.jointPlaying) {
      this.jointTime += dt
      if (this.playAll) this._announcePlayAll()
      if (this.jointTime >= this.jointEnd) {
        this.jointTime = this.jointEnd
        this.model.jointsAction.time = this.jointTime
        this._finishJoint()
      } else {
        this.model.jointsAction.time = this.jointTime
      }
      // pulse the joint ring
      const t = performance.now() / 1000
      this.model.jointRing.scale.setScalar(1 + 0.18 * Math.sin(t * 5))
      this.model.jointRing.material.opacity = 0.65 + 0.3 * (0.5 + 0.5 * Math.sin(t * 5))
    }

    // Explode: ease toward the slider, scrub the clip, shrink the fit to ~0.7×.
    this.explodeCurrent += (this.explodeTarget - this.explodeCurrent) * Math.min(1, dt / EXPLODE_SMOOTH)
    if (this.model.explodeAction && this._clipMode === 'explode')
      this.model.explodeAction.time = this.explodeCurrent * 0.999 * this.model.explodeDuration
    this.model.fitGroup.scale.setScalar(this.model.baseFit * (1 - 0.3 * this.explodeCurrent))

    // Focus framing eases userScale + userOffset toward the preset.
    if (this.focusTarget) {
      const a = Math.min(1, dt / FOCUS_SMOOTH)
      this.userScale += (this.focusTarget.scale - this.userScale) * a
      this.userOffset.x += (this.focusTarget.x - this.userOffset.x) * a
      this.userOffset.y += (this.focusTarget.y - this.userOffset.y) * a
    }

    // Gestures only ever touch userPivot: rotate + scale. Position is per-mode.
    this.model.userPivot.rotation.set(this.userRot.x, this.userRot.y, 0)
    this.model.userPivot.scale.setScalar(this.userScale)
  }

  _render() {
    const dt = Math.min(this.clock.getDelta(), 0.05)
    this._updateModel(dt)

    this.model.userPivot.position.set(this.userOffset.x, this.userOffset.y, this.model.liftZ)

    if (this.mode === 'ar') this._updateTracking(dt)
    if (this.mode === 'ar') this._updateFade(dt)

    if (this.labelsOn && !this.quizActive && this._vis > 0.05 && this._contentVisible()) {
      const center = this.model.userPivot.getWorldPosition(new Vector3())
      const items = projectLabels(this.labelData, this.camera, this.renderer.domElement, center, {
        userScale: this.userScale,
      })
      this.cb.onLabels?.(items)
    } else {
      this.cb.onLabels?.([])
    }

    this._govern(dt)
    this.renderer.render(this.scene, this.camera)
  }

  _contentVisible() {
    if (this.mode !== 'ar') return this.model.userPivot.visible
    return !!(this.trackGroup && this.trackGroup.visible) && (this._tracked || this._lostAt)
  }

  _updateTracking(dt) {
    if (!this.anchor || !this._tracked) return
    this.anchor.group.matrix.decompose(this._tPos, this._tQuat, this._tScl)

    const snap = () => {
      this.trackGroup.position.copy(this._tPos)
      this.trackGroup.quaternion.copy(this._tQuat)
      this.trackGroup.scale.copy(this._tScl)
      this._jumpSkips = 0
    }

    if (this._snapNext) {
      snap()
      this._snapNext = false
      return
    }

    const maxJump = (this._tScl.length() || 0.6) * 0.75
    const bigPos = this._tPos.distanceTo(this.trackGroup.position) > maxJump
    const bigRot = this.trackGroup.quaternion.angleTo(this._tQuat) > 0.6
    if (bigPos || bigRot) {
      if (++this._jumpSkips < 8) return
      snap()
      return
    }
    this._jumpSkips = 0

    const a = 1 - Math.exp(-dt / TRACK_TAU)
    this.trackGroup.position.lerp(this._tPos, a)
    this.trackGroup.quaternion.slerp(this._tQuat, a)
    this.trackGroup.scale.lerp(this._tScl, a)
  }

  _onFound() {
    this._tracked = true
    this._lostAt = 0
    this._visTarget = 1
    this._snapNext = true
    if (this.trackGroup) this.trackGroup.visible = true
    this.cb.onTracking?.(true)
  }

  _onLost() {
    if (!this._tracked) return
    this._tracked = false
    this._lostAt = performance.now()
    this._jumpSkips = 0
    this.cb.onTracking?.(false)
  }

  _updateFade(dt) {
    if (!this._tracked && this._lostAt) {
      if (performance.now() - this._lostAt > HOLD_MS) this._visTarget = 0
    }
    if (Math.abs(this._vis - this._visTarget) > 0.002) {
      this._vis += (this._visTarget - this._vis) * Math.min(1, (dt * 1000) / FADE_MS)
      for (const m of this.model.materials) {
        m.transparent = true
        m.opacity = this._vis
      }
    }
    if (this.trackGroup) this.trackGroup.visible = this._vis > 0.01 || this._tracked
  }

  // ------------------------------------------------------------- perf governor
  _govern(dt) {
    if (this._lowPerf) return
    this._fpsSamples.push(1 / Math.max(dt, 1e-3))
    if (this._fpsSamples.length > 60) this._fpsSamples.shift()
    const avg = this._fpsSamples.reduce((a, b) => a + b, 0) / this._fpsSamples.length
    const now = performance.now()
    if (avg < 25) {
      if (!this._belowSince) this._belowSince = now
      else if (now - this._belowSince > 3000) {
        this._lowPerf = true
        this.renderer.setPixelRatio(1)
        this.model.setLowPerf()
      }
    } else {
      this._belowSince = 0
    }
  }

  // ----------------------------------------------------------------- joints API
  playJoint(id) {
    const j = SKELETON_JOINTS.find((x) => x.id === id)
    if (!j || !this.model.jointsAction) return
    // Stop the other clip and return bones to rest first (§3).
    this.explodeTarget = 0
    this.explodeCurrent = 0
    this.playAll = false
    this._announcedJoint = null
    this.jointPlaying = true
    this.jointTime = j.start
    this.jointEnd = j.end
    this._clipMode = 'joint'
    this.model.setClipMode('joint')
    this.model.jointsAction.time = j.start
    this.model.showJointRing(j.position)
    this.cb.onJoint?.({ id: j.id, name: j.name, type: j.type, text: j.text })
  }

  playAllJoints() {
    if (!this.model.jointsAction) return
    this.explodeTarget = 0
    this.explodeCurrent = 0
    this.playAll = true
    this._announcedJoint = null
    this.jointPlaying = true
    this.jointTime = 0
    this.jointEnd = this.model.jointsDuration
    this._clipMode = 'joint'
    this.model.setClipMode('joint')
    this.model.jointsAction.time = 0
  }

  /** During Play all, announce each joint as its sub-range begins + move the ring. */
  _announcePlayAll() {
    let current = null
    for (const j of SKELETON_JOINTS) {
      if (this.jointTime >= j.start && this.jointTime < j.end) {
        current = j
        break
      }
    }
    if (current && current.id !== this._announcedJoint) {
      this._announcedJoint = current.id
      this.model.showJointRing(current.position)
      this.cb.onJoint?.({ id: current.id, name: current.name, type: current.type, text: current.text })
    }
  }

  _finishJoint() {
    this.jointPlaying = false
    this.playAll = false
    this.model.hideJointRing()
    this.model.jointRing.scale.setScalar(1)
    this._clipMode = 'none'
    this.model.setClipMode('none')
    this.cb.onJointDone?.()
  }

  stopJoint() {
    if (this.jointPlaying) this._finishJoint()
  }

  // ---------------------------------------------------------------- focus API
  focus(area) {
    const p = FOCUS[area]
    if (!p || this.mode === 'xr') return
    const halfH = (this.model.size.y * this.model.baseFit) / 2
    const halfW = (this.model.size.x * this.model.baseFit) / 2
    this.focusTarget = {
      scale: p.s,
      x: -p.xf * halfW * p.s,
      y: -p.f * halfH * p.s,
    }
  }

  // ----------------------------------------------------------------- quiz API
  setQuizActive(on) {
    this.quizActive = on
    this.model.highlight(null)
    this.cb.onSelect?.(null)
    if (on) this.cb.onLabels?.([])
  }

  flashCorrect(name) {
    this.model.highlight(name, 'correct')
    this._showInfo(name)
  }

  flashWrong(name) {
    this.model.highlight(name, 'wrong')
  }

  // --------------------------------------------------------------- public API
  setLabels(on) {
    this.labelsOn = on
    if (!on) this.cb.onLabels?.([])
  }

  setExplode(t) {
    if (this.jointPlaying) this.stopJoint()
    this.explodeTarget = clamp(t, 0, 1)
  }

  resetView() {
    this.focusTarget = null
    this.userRot.x = 0
    this.userRot.y = 0
    this.userScale = this.mode === 'xr' ? XR_START_SCALE : 1
    this.userOffset.x = 0
    this.userOffset.y = 0
    this.cb.onReset?.('view')
  }

  resetAll() {
    this.resetView()
    this.stopJoint()
    this.explodeTarget = 0
    this.explodeCurrent = 0
    this.labelsOn = true
    this.quizActive = false
    this.model.highlight(null)
    this.model.hideJointRing()
    this.cb.onReset?.('all')
    this.cb.onSelect?.(null)
  }

  selectMesh(name) {
    this.model.highlight(name, 'select')
    this._showInfo(name)
  }

  _showInfo(name) {
    const l = this.labelData.find((d) => d.meshName === name)
    if (!l) {
      this.cb.onSelect?.(null)
      return
    }
    this.cb.onSelect?.({ name: sideTitle(name, l.name), scientific: l.scientific, text: l.text })
  }

  _tap(x, y) {
    if (this.mode === 'xr') return
    const name = pickMeshAt(x, y, this.raycaster, this.camera, this.renderer.domElement, this.model.scene, this.model.meshesByName)
    if (this.quizActive) {
      this.cb.onQuizTap?.(name)
      return
    }
    if (name) this.selectMesh(name)
    else {
      this.model.highlight(null)
      this.cb.onSelect?.(null)
    }
  }

  // ------------------------------------------------------------------- dispose
  stop() {
    this.renderer?.setAnimationLoop(null)
    this.detachGestures?.()
    this._ro?.disconnect()

    if (this.mindar) {
      try {
        this.mindar.stop()
      } catch {
        /* ignore */
      }
      this.mindar = null
    }
    if (this.xrSession) {
      try {
        this.xrSession.end()
      } catch {
        /* ignore */
      }
      this.xrSession = null
    }
    this._hitTestSource = null
    this.reticle = null
    this.placeGroup = null
    this.model?.dispose()
    if (this.scene) this.scene.environment = null
    this.envRT?.dispose()
    this.pmrem?.dispose()
    this.renderer?.dispose()
    const canvas = this.renderer?.domElement
    if (canvas?.parentNode) canvas.parentNode.removeChild(canvas)
    this.renderer = null
    this.scene = null
    this.model = null
  }
}

function sideTitle(meshName, name) {
  if (meshName.startsWith('left_')) return 'Left ' + name.toLowerCase()
  if (meshName.startsWith('right_')) return 'Right ' + name.toLowerCase()
  return name
}

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v
}
