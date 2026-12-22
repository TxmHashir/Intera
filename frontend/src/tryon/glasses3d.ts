import * as THREE from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";

/**
 * Real 3D glasses on a tracked face.
 *
 * Unlike a flat image, these stay correct as the head turns: the frame is a 3D
 * model oriented by the head's 3D pose (built from face landmarks with depth),
 * so side-on you see the frame edge-on and the arm running back to the ear.
 *
 * - True size: the model is in millimetres (front ≈ 136 mm, arms ≈ 145 mm) and
 *   is drawn with a pixels-per-mm scale from the iris (≈ 11.7 mm across).
 * - Placement: lens centres on the pupils, ~12 mm in front of the eye.
 * - Occlusion: an invisible head-shaped ellipsoid writes depth only, so the
 *   far arm disappears behind the head exactly as it would in real life.
 * - Materials: polished gold reflecting a studio environment, clear lenses with
 *   a faint sheen, translucent nose pads; light level/colour follow the room.
 *
 * Coordinates are display pixels (mirrored with the video): x right, y up
 * (screen y negated), z toward the camera.
 */

export type P3 = { x: number; y: number; z: number };

export interface FacePose {
  /** Outer eye corners, ordered screen-left / screen-right. */
  eyeL: P3;
  eyeR: P3;
  forehead: P3;
  chin: P3;
  /** Midpoint of the two iris centres. */
  irisMid: P3;
  /** Face edges by the ears (234/454), screen-left / screen-right. */
  cheekL: P3;
  cheekR: P3;
  /** Real-world scale from the iris. */
  pxPerMm: number;
}

type Calib = { scale: number; offsetX: number; offsetY: number };

const VERTEX_MM = 12; // lens plane in front of the cornea
const v = (p: P3) => new THREE.Vector3(p.x, p.y, p.z);

export class Glasses3D {
  readonly canvas: HTMLCanvasElement;
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera: THREE.OrthographicCamera;
  private glasses = new THREE.Group();
  private occluder: THREE.Mesh;
  private hemi: THREE.HemisphereLight;
  private q = new THREE.Quaternion();
  private hasPose = false;

  private constructor(W: number, H: number) {
    this.canvas = document.createElement("canvas");
    this.renderer = new THREE.WebGLRenderer({ canvas: this.canvas, alpha: true, antialias: true, preserveDrawingBuffer: true });
    // Full resolution: the gold wire is only a pixel or two wide.
    this.renderer.setPixelRatio(1);
    this.renderer.setSize(W, H, false);
    this.renderer.setClearColor(0x000000, 0);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.NeutralToneMapping;
    this.camera = new THREE.OrthographicCamera(0, W, 0, -H, -100000, 100000);

    // Studio reflections are what make metal read as metal.
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.03).texture;
    pmrem.dispose();
    this.hemi = new THREE.HemisphereLight(0xffffff, 0x8c867c, 0.6);
    this.scene.add(this.hemi);
    const key = new THREE.DirectionalLight(0xffffff, 1.2);
    key.position.set(0.4, 1, 1.2);
    this.scene.add(key);

    // Head proxy: depth only, never drawn. Unit sphere scaled per frame.
    this.occluder = new THREE.Mesh(
      new THREE.SphereGeometry(1, 48, 32),
      new THREE.MeshBasicMaterial({ colorWrite: false }),
    );
    this.occluder.renderOrder = -1;
    this.scene.add(this.occluder, this.glasses);
  }

  static async load(url: string, W: number, H: number): Promise<Glasses3D> {
    const g = new Glasses3D(W, H);
    const gltf = await new GLTFLoader().loadAsync(url);
    gltf.scene.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh) return;
      const mat = m.material as THREE.MeshStandardMaterial;
      if (mat.transparent) {
        // Lenses and pads: drawn after the frame, never hiding it.
        mat.depthWrite = false;
        m.renderOrder = 2;
        mat.envMapIntensity = 1.6; // a visible reflection sheen on the lenses
      } else {
        mat.envMapIntensity = 1.25;
      }
    });
    g.glasses.add(gltf.scene);
    return g;
  }

  /** Room light, as an average RGB of the camera frame (0–255). */
  setAmbient(rgb: [number, number, number]) {
    const lum = 0.299 * rgb[0] + 0.587 * rgb[1] + 0.114 * rgb[2];
    const level = Math.min(1.25, Math.max(0.45, lum / 150));
    this.scene.environmentIntensity = level;
    const mean = (rgb[0] + rgb[1] + rgb[2]) / 3 || 1;
    this.hemi.color.setRGB(
      Math.min(1.1, Math.max(0.85, rgb[0] / mean)),
      Math.min(1.1, Math.max(0.85, rgb[1] / mean)),
      Math.min(1.1, Math.max(0.85, rgb[2] / mean)),
    );
    this.hemi.intensity = 0.6 * level;
  }

  update(p: FacePose, cal: Calib) {
    const eL = v(p.eyeL), eR = v(p.eyeR);
    const across = eR.clone().sub(eL).normalize();
    const upRaw = v(p.forehead).sub(v(p.chin));
    const up = upRaw.sub(across.clone().multiplyScalar(upRaw.dot(across))).normalize();
    const fwd = new THREE.Vector3().crossVectors(across, up).normalize();
    const target = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(across, up, fwd));
    // Light extra smoothing of orientation on top of the landmark smoothing.
    if (!this.hasPose) this.q.copy(target);
    else this.q.slerp(target, 0.6);
    this.hasPose = true;

    const ppm = p.pxPerMm;
    const eyeSpan = eL.distanceTo(eR);
    const anchor = v(p.irisMid)
      .addScaledVector(fwd, VERTEX_MM * ppm)
      .addScaledVector(across, cal.offsetX * eyeSpan)
      .addScaledVector(up, -cal.offsetY * eyeSpan);
    this.glasses.quaternion.copy(this.q);
    this.glasses.position.copy(anchor);
    this.glasses.scale.setScalar(ppm * cal.scale);

    // Head ellipsoid in millimetres: a little narrower than the arms (so the
    // near arm stays visible along the side of the head), its front kept 8 mm
    // behind the lens plane (so it never cuts into the frame front).
    const rx = 63 * ppm, ry = 115 * ppm, rz = 95 * ppm;
    const mid = v(p.cheekL).add(v(p.cheekR)).multiplyScalar(0.5);
    const lensDepth = anchor.clone().sub(mid).dot(fwd);
    const centre = mid
      .clone()
      .addScaledVector(fwd, lensDepth - rz - 8 * ppm)
      .addScaledVector(up, 15 * ppm);
    this.occluder.position.copy(centre);
    this.occluder.quaternion.copy(this.q);
    this.occluder.scale.set(rx, ry, rz);
  }

  render() {
    this.renderer.render(this.scene, this.camera);
  }

  dispose() {
    this.scene.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.isMesh) {
        m.geometry.dispose();
        (m.material as THREE.Material).dispose();
      }
    });
    this.scene.environment?.dispose();
    this.renderer.dispose();
  }
}
