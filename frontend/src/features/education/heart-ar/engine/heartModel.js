/**
 * heartModel.js — loads heart.glb and wraps it in the scene hierarchy the build
 * spec defines, then exposes the model's two baked animation clips and the
 * material tricks the features need. It writes NO explode maths of its own — the
 * GLB ships an `Explode` clip that is scrubbed by a slider (spec §2).
 *
 *   userPivot            gestures change only this (rotation + scale)
 *     fitGroup           auto-fit scale (shrinks when pulled apart)
 *       gltf.scene       recentred on its bounding-box centre
 *         (blood flow)   added later by bloodFlow.js, so coords match HEART_FLOW
 *
 * Facts relied on (from the asset spec): 15 separately named meshes; ~1.25×1.88×
 * 1.38 units, +Y up, front +Z, centre not at origin; clips `Heartbeat` (0.867 s
 * morph-target loop) and `Explode` (1 s, 0→1); not Draco/Meshopt compressed.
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
  LoopRepeat,
  Vector3,
} from 'three'

const CUT_MUSCLE = 'vec3(0.42, 0.07, 0.06)' // tested backface colour for the cut
const HIGHLIGHT = new Color(0x22d3ee)

export function buildHeartModel(gltf) {
  const scene = gltf.scene

  // Recentre on the bounding-box centre, then fit to the tracked picture
  // (1 unit wide in MindAR): fit = 0.9 / size.y.
  const box = new Box3().setFromObject(scene)
  const center = box.getCenter(new Vector3())
  const size = box.getSize(new Vector3())
  scene.position.sub(center)

  const baseFit = 0.9 / size.y
  const fitGroup = new Group()
  fitGroup.scale.setScalar(baseFit)
  fitGroup.add(scene)

  const userPivot = new Group()
  userPivot.add(fitGroup)
  // Lift the heart off the page so it floats above the printed picture.
  const liftZ = (size.z * baseFit) / 2 + 0.05
  userPivot.position.z = liftZ

  // ---- animation clips ----
  const mixer = new AnimationMixer(scene)
  const clip = (name) => gltf.animations.find((c) => c.name.toLowerCase() === name)
  const heartbeatClip = clip('heartbeat')
  const explodeClip = clip('explode')

  const heartbeatAction = heartbeatClip ? mixer.clipAction(heartbeatClip) : null
  if (heartbeatAction) heartbeatAction.setLoop(LoopRepeat, Infinity)

  let explodeAction = null
  if (explodeClip) {
    explodeAction = mixer.clipAction(explodeClip)
    explodeAction.setLoop(LoopOnce, 1)
    explodeAction.clampWhenFinished = true
    explodeAction.play()
    explodeAction.paused = true // scrubbed via .time, never free-running
  }
  const explodeDuration = explodeClip ? explodeClip.duration : 1

  // ---- materials: collect, index by mesh, install the cut-open shader ----
  const cutUniform = { value: 0 }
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
        opacity: m.opacity,
        transparent: m.transparent,
        depthWrite: m.depthWrite,
        side: m.side,
        clearcoat: 'clearcoat' in m ? m.clearcoat : null,
        emissive: 'emissive' in m ? m.emissive.clone() : null,
        emissiveIntensity: m.emissiveIntensity,
      })
      // Make the cut face look like solid muscle, not a hollow shell (spec §5).
      m.onBeforeCompile = (shader) => {
        shader.uniforms.uCut = cutUniform
        shader.fragmentShader =
          'uniform float uCut;\n' +
          shader.fragmentShader.replace(
            '#include <opaque_fragment>',
            `if (uCut > 0.5 && !gl_FrontFacing) { outgoingLight = ${CUT_MUSCLE}; }\n#include <opaque_fragment>`,
          )
      }
      m.needsUpdate = true
    }
  })

  // ---- material state helpers ----
  let highlighted = null

  const api = {
    scene,
    fitGroup,
    userPivot,
    size,
    baseFit,
    liftZ,
    mixer,
    heartbeatAction,
    explodeAction,
    explodeDuration,
    materials,
    meshesByName,

    /** See-through muscle/vessels so blood particles show inside (spec §3). */
    setSeeThrough(on) {
      for (const o of originals) {
        o.mat.transparent = on ? true : o.transparent
        o.mat.opacity = on ? 0.35 : o.opacity
        o.mat.depthWrite = on ? false : o.depthWrite
      }
    },

    /** Cut-open material state: DoubleSide + muscle backface (spec §5). */
    setCutMaterial(on) {
      cutUniform.value = on ? 1 : 0
      for (const o of originals) {
        o.mat.side = on ? DoubleSide : o.side
        o.mat.needsUpdate = true // only on toggle, never per slider tick
      }
    },

    /** Apply/clear a world-space clipping plane on every material. */
    setClipPlane(plane) {
      for (const m of materials) m.clippingPlanes = plane ? [plane] : null
    },

    /** Emissive highlight on tap (spec §4). */
    highlight(meshName) {
      // restore
      for (const o of originals) {
        if (o.emissive) o.mat.emissive.copy(o.emissive)
        o.mat.emissiveIntensity = o.emissiveIntensity
      }
      highlighted = meshName || null
      if (!meshName) return
      const mesh = meshesByName.get(meshName)
      if (!mesh) return
      const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material]
      for (const m of mats) {
        if (m && 'emissive' in m) {
          m.emissive.copy(HIGHLIGHT)
          m.emissiveIntensity = 0.8
        }
      }
    },
    get highlighted() {
      return highlighted
    },

    /** Perf fallback: drop clearcoat (spec §Performance). */
    setLowPerf() {
      for (const o of originals) {
        if (o.clearcoat !== null) o.mat.clearcoat = 0
      }
    },

    dispose() {
      mixer.stopAllAction()
      mixer.uncacheRoot(scene)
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
  return api
}
