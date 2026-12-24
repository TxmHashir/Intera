/**
 * bloodFlow.js — glowing particles tracing HEART_FLOW through the real openings
 * of heart.glb. Two blue routes (body → right heart → lungs) and four red routes
 * (lungs → left heart → body). Both colours advance TOGETHER (both sides pump at
 * once) and surge gently with each heartbeat — they never travel at constant
 * speed, and a particle is never recoloured mid-route (each route owns its
 * colour). One InstancedMesh per route, points precomputed, nothing allocated in
 * the loop (spec §3 / §Performance).
 *
 * Added as a child of gltf.scene by the engine, so the HEART_FLOW coordinates
 * (which are in the GLB's own space) line up with the model.
 *
 * Author: Muhammad Hashir Javed
 */
import {
  CatmullRomCurve3,
  Color,
  InstancedMesh,
  MeshBasicMaterial,
  Object3D,
  SphereGeometry,
  Vector3,
} from 'three'
import { HEART_FLOW } from '../data/heart-flow'

const SAMPLES = 200 // precomputed points per curve
const PER_ROUTE = 24 // particles per route
const RADIUS = 0.028
const BASE_SPEED = 0.16 // fraction of the route per second at 1× / resting beat

export class BloodFlow {
  /** @param {import('three').Object3D} parent gltf.scene */
  constructor(parent) {
    this.parent = parent
    this.routes = []
    this.u = 0
    this.speedMul = 1 // 0.25×–2× from the speed control
    this.enabled = true
    this._dummy = new Object3D()
    this.group = new Object3D()
    parent.add(this.group)

    const geom = new SphereGeometry(RADIUS, 8, 8)
    this._geom = geom
    for (const path of HEART_FLOW) {
      const curve = new CatmullRomCurve3(path.points.map((p) => new Vector3(p[0], p[1], p[2])))
      const pts = curve.getSpacedPoints(SAMPLES - 1) // SAMPLES points
      const mat = new MeshBasicMaterial({ color: new Color(path.color), toneMapped: false })
      const mesh = new InstancedMesh(geom, mat, PER_ROUTE)
      mesh.frustumCulled = false
      mesh.renderOrder = 3
      this.group.add(mesh)
      this.routes.push({ mesh, pts, mat })
    }
    this._write()
  }

  setEnabled(on) {
    this.enabled = on
    this.group.visible = on
  }

  setSpeed(mul) {
    this.speedMul = mul
  }

  /**
   * @param {number} dt seconds
   * @param {number} surge 1 at rest, higher on the beat (both colours together)
   */
  update(dt, surge) {
    if (!this.enabled) return
    this.u = (this.u + BASE_SPEED * this.speedMul * surge * dt) % 1
    this._write()
  }

  _write() {
    const d = this._dummy
    for (const route of this.routes) {
      const { mesh, pts } = route
      for (let i = 0; i < PER_ROUTE; i++) {
        const t = (this.u + i / PER_ROUTE) % 1
        const idx = Math.min(SAMPLES - 1, Math.floor(t * (SAMPLES - 1)))
        d.position.copy(pts[idx])
        d.updateMatrix()
        mesh.setMatrixAt(i, d.matrix)
      }
      mesh.instanceMatrix.needsUpdate = true
    }
  }

  dispose() {
    for (const route of this.routes) {
      route.mat.dispose()
      route.mesh.dispose()
    }
    this._geom.dispose()
    this.group.parent?.remove(this.group)
    this.routes = []
  }
}
