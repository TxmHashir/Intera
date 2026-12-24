/**
 * RoomScene — the 3D room used by Room Studio.
 * The shell is a realistic "Reading Corner" interior (glTF), centred on the
 * origin with its floor at y=0. Intera furniture is placed on top of it:
 * click a piece to select it, click the floor to move the selected piece there.
 * Author: Muhammad Hashir Javed (FA24-BSE-034)
 */
import { Component, Suspense, useMemo } from 'react'
import { Canvas } from '@react-three/fiber'
import { OrbitControls, ContactShadows, useGLTF } from '@react-three/drei'
import { Box3, Vector3, Plane, FrontSide } from 'three'
import FurnitureModel, { FOOTPRINT } from './FurnitureModel.jsx'

// Cutaway plane: hide the wall box in front of world z = 1.0 so the camera can
// pull back through the open front and look into the room (dollhouse style).
const CUT = new Plane(new Vector3(0, 0, -1), 1.0)

/** Keeps a model/WebGL failure from blanking the whole Studio page. */
class SceneBoundary extends Component {
  state = { failed: false }
  static getDerivedStateFromError() { return { failed: true } }
  render() {
    if (this.state.failed) {
      return (
        <div className="studio__stage-error">
          <p>The 3D room couldn’t load here. Try reloading, or a device with WebGL enabled.</p>
        </div>
      )
    }
    return this.props.children
  }
}

const ROOM_URL = '/models/reading-corner.glb'

// Usable floor area for placing furniture (metres, a little inside the walls).
export const ROOM = { width: 4.2, depth: 3.4 }

/**
 * The realistic room shell. We clone the loaded scene so re-mounts don't mutate
 * the cached copy, strip the Blender-exported punctual lights (their watt-based
 * intensities blow out the scene — we light it ourselves), turn on shadows, and
 * recentre it so the interior sits around the origin with the floor at y=0.
 */
function RealRoom() {
  const { scene } = useGLTF(ROOM_URL)
  const room = useMemo(() => {
    if (!scene) return null
    const clone = scene.clone(true)
    // Collect first, then mutate — removing nodes during traverse() corrupts the
    // children iteration and throws.
    const lights = []
    clone.traverse((o) => {
      if (o.isLight) lights.push(o)
      // Open the room into a dollhouse: drop the ceiling so we can look down in.
      if (o.name === 'ARC_Ceiling') o.visible = false
      if (o.isMesh) {
        o.castShadow = true
        o.receiveShadow = true
        // The walls are one box mesh — clip its front away so it never blocks a
        // pulled-back camera (clone the material so the cache isn't mutated).
        if (o.name === 'ARC_Wall_Back') {
          const apply = (m) => {
            const c = m.clone()
            c.clippingPlanes = [CUT]
            c.clipShadows = true
            c.side = FrontSide
            return c
          }
          o.material = Array.isArray(o.material) ? o.material.map(apply) : apply(o.material)
        }
      }
    })
    for (const l of lights) l.parent?.remove(l)
    const box = new Box3().setFromObject(clone)
    const c = box.getCenter(new Vector3())
    clone.position.set(-c.x, -box.min.y, -c.z) // centre x/z, drop floor to y=0
    return clone
  }, [scene])

  return room ? <primitive object={room} /> : null
}

function FloorCatcher({ onFloorClick }) {
  const { width: W, depth: D } = ROOM
  // Invisible plane that receives the click used to move the selected piece.
  return (
    <mesh
      rotation={[-Math.PI / 2, 0, 0]}
      position={[0, 0.01, 0]}
      onClick={(e) => {
        e.stopPropagation()
        if (e.delta < 4) onFloorClick(e.point) // ignore clicks that were really camera drags
      }}
    >
      <planeGeometry args={[W, D]} />
      <meshBasicMaterial transparent opacity={0} depthWrite={false} />
    </mesh>
  )
}

function SelectionRing({ type }) {
  const [w, d] = FOOTPRINT[type] ?? [0.6, 0.6]
  return (
    <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.02, 0]}>
      <ringGeometry args={[Math.max(w, d) * 0.62, Math.max(w, d) * 0.62 + 0.04, 48]} />
      <meshBasicMaterial color="#c8643c" />
    </mesh>
  )
}

export default function RoomScene({ items, selectedId, onSelect, onMove }) {
  return (
    <SceneBoundary>
    <Canvas shadows dpr={[1, 2]} camera={{ position: [0, 1.9, 3.2], fov: 50 }} onCreated={({ gl }) => { gl.localClippingEnabled = true }}>
      <color attach="background" args={['#ede6d9']} />
      <ambientLight intensity={0.9} />
      <hemisphereLight args={['#fff6e8', '#b9b0a2', 0.7]} />
      <directionalLight position={[3, 7, 4]} intensity={1.7} castShadow shadow-mapSize={[2048, 2048]}>
        <orthographicCamera attach="shadow-camera" args={[-5, 5, 5, -5, 0.1, 22]} />
      </directionalLight>
      <Suspense fallback={null}>
        <RealRoom />
        <FloorCatcher onFloorClick={(p) => selectedId && onMove(selectedId, p.x, p.z)} />
        {items.map((it) => (
          <group
            key={it.uid}
            position={[it.x, 0, it.z]}
            rotation={[0, it.rot, 0]}
            onClick={(e) => {
              e.stopPropagation()
              if (e.delta < 4) onSelect(it.uid)
            }}
          >
            <FurnitureModel type={it.model} color={it.color} />
            {it.uid === selectedId && <SelectionRing type={it.model} />}
          </group>
        ))}
        <ContactShadows position={[0, 0.004, 0]} opacity={0.3} scale={10} blur={2} far={2.5} />
      </Suspense>
      <OrbitControls
        target={[0, 0.7, -1.2]}
        minPolarAngle={Math.PI / 5}
        maxPolarAngle={Math.PI / 2.1}
        minAzimuthAngle={-Math.PI / 3}
        maxAzimuthAngle={Math.PI / 3}
        minDistance={1.8}
        maxDistance={7}
        enablePan={false}
      />
    </Canvas>
    </SceneBoundary>
  )
}

useGLTF.preload(ROOM_URL)
