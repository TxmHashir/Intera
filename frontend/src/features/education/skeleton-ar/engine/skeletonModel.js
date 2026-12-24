/**
 * skeletonModel.js — loads skeleton.glb and wraps it in the same scene hierarchy
 * the heart viewer uses, then exposes its two baked clips and the material/marker
 * helpers the skeleton features need. It writes NO animation maths of its own —
 * the GLB ships `Joints` (8.5 s) and `Explode` (1 s, 0→1) clips.
 *
 *   userPivot            gestures change only this (rotation + scale)
 *     fitGroup           auto-fit scale (shrinks to ~0.7× when pulled apart)
 *       gltf.scene       recentred on its bounding-box centre
 *         jointRing       pulsing marker, moved to the active joint
 *
 * Facts relied on (from CREDITS / the asset spec): 37 separately named meshes;
 * ~0.79×2.0×0.30 units, +Y up, front +Z, centre not at origin; clips `Joints`
 * and `Explode`; no morph targets; not Draco/Meshopt compressed; ~147k tris.
 *
 * §3 (never blend the two clips): both clips drive the same bones, so only one is
 * ever enabled at a time. Switching to 'none'/'explode' disables Joints and holds
 * Explode at t=0, which returns every bone exactly to its rest position.
 *
 * Author: Muhammad Hashir Javed
 */
import {
  AnimationMixer,
  Box3,
  Color,
  DoubleSide,
  Group,
  LoopOnce,
  Mesh,
  MeshBasicMaterial,
  RingGeometry,
  Vector3,
} from 'three'

const SELECT = new Color(0x38bdf8) // cyan tap highlight
const CORRECT = new Color(0x22c55e) // green (quiz correct)
const WRONG = new Color(0xef4444) // red (quiz wrong)

export function buildSkeletonModel(gltf) {
  const scene = gltf.scene

  // Recentre on the bounding-box centre, then fit so the skeleton is 1.15 units
  // tall (spec). The printed picture is ~1 unit; a ~1.15-tall figure stands on it.
  const box = new Box3().setFromObject(scene)
  const center = box.getCenter(new Vector3())
  const size = box.getSize(new Vector3())
  scene.position.sub(center)

  const baseFit = 1.15 / size.y
  const fitGroup = new Group()
  fitGroup.scale.setScalar(baseFit)
  fitGroup.add(scene)

  const userPivot = new Group()
  userPivot.add(fitGroup)
  // Lift off the page so the figure floats above the printed picture.
  const liftZ = (size.z * baseFit) / 2 + 0.05
  userPivot.position.z = liftZ

  // ---- animation clips (never run together — see §3 header note) ----
  const mixer = new AnimationMixer(scene)
  const clip = (name) => gltf.animations.find((c) => c.name.toLowerCase() === name)
  const jointsClip = clip('joints')
  const explodeClip = clip('explode')

  let jointsAction = null
  if (jointsClip) {
    jointsAction = mixer.clipAction(jointsClip)
    jointsAction.setLoop(LoopOnce, 1)
    jointsAction.clampWhenFinished = true
    jointsAction.play()
    jointsAction.paused = true // scrubbed via .time
    jointsAction.enabled = false // off until a joint is played
  }
  let explodeAction = null
  if (explodeClip) {
    explodeAction = mixer.clipAction(explodeClip)
    explodeAction.setLoop(LoopOnce, 1)
    explodeAction.clampWhenFinished = true
    explodeAction.play()
    explodeAction.paused = true // scrubbed via .time (assembled rest at t=0)
  }
  const jointsDuration = jointsClip ? jointsClip.duration : 8.5
  const explodeDuration = explodeClip ? explodeClip.duration : 1

  // ---- materials + meshes ----
  const materials = []
  const meshesByName = new Map()
  const originals = []
  scene.traverse((o) => {
    if (!o.isMesh) return
    if (o.name) meshesByName.set(o.name, o)
    const mats = Array.isArray(o.material) ? o.material : [o.material]
    for (const m of mats) {
      if (!m || materials.includes(m)) continue
      materials.push(m)
      originals.push({
        mat: m,
        emissive: 'emissive' in m ? m.emissive.clone() : null,
        emissiveIntensity: m.emissiveIntensity,
        side: m.side,
      })
    }
  })

  // ---- pulsing joint ring (child of scene, so it inherits the fit scale) ----
  const ringGeo = new RingGeometry(size.x * 0.12, size.x * 0.16, 32)
  const jointRing = new Mesh(
    ringGeo,
    new MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.9, depthTest: false }),
  )
  jointRing.renderOrder = 999
  jointRing.visible = false
  scene.add(jointRing)

  let highlighted = null

  const api = {
    scene,
    fitGroup,
    userPivot,
    size,
    baseFit,
    liftZ,
    mixer,
    jointsAction,
    explodeAction,
    jointsDuration,
    explodeDuration,
    materials,
    meshesByName,
    jointRing,

    /** Enable exactly one clip so the two never blend (spec §3). */
    setClipMode(mode) {
      if (jointsAction) jointsAction.enabled = mode === 'joint'
      if (explodeAction) explodeAction.enabled = mode !== 'joint'
      if (mode !== 'joint' && jointsAction) jointsAction.time = 0
      if (mode === 'none' && explodeAction) explodeAction.time = 0
    },

    showJointRing(position) {
      jointRing.position.set(position[0], position[1], position[2])
      jointRing.visible = true
    },
    hideJointRing() {
      jointRing.visible = false
    },

    /** Emissive highlight on tap / quiz. kind: 'select' | 'correct' | 'wrong'. */
    highlight(meshName, kind = 'select') {
      for (const o of originals) {
        if (o.emissive) o.mat.emissive.copy(o.emissive)
        o.mat.emissiveIntensity = o.emissiveIntensity
      }
      highlighted = meshName || null
      if (!meshName) return
      const col = kind === 'correct' ? CORRECT : kind === 'wrong' ? WRONG : SELECT
      const mesh = meshesByName.get(meshName)
      if (!mesh) return
      const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material]
      for (const m of mats) {
        if (m && 'emissive' in m) {
          m.emissive.copy(col)
          m.emissiveIntensity = 0.9
        }
      }
    },
    get highlighted() {
      return highlighted
    },

    setLowPerf() {
      for (const o of originals) {
        if ('roughness' in o.mat) o.mat.roughness = Math.min(1, o.mat.roughness + 0.1)
      }
    },

    dispose() {
      mixer.stopAllAction()
      mixer.uncacheRoot(scene)
      ringGeo.dispose()
      jointRing.material.dispose()
      scene.traverse((o) => {
        if (!o.isMesh) return
        o.geometry?.dispose?.()
        const mats = Array.isArray(o.material) ? o.material : [o.material]
        for (const m of mats) {
          if (!m) continue
          for (const k in m) {
            const v = m[k]
            if (v && v.isTexture) v.dispose()
          }
          m.dispose?.()
        }
      })
    },
  }

  // DoubleSide avoids see-through gaps on thin bones at grazing angles.
  for (const o of originals) o.mat.side = DoubleSide
  return api
}
