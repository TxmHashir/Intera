/**
 * RoomScene — the 3D room used by Room Studio.
 * Click a piece to select it, click the floor to move the selected piece there.
 * Author: Muhammad Hashir Javed (FA24-BSE-034)
 */
import { Suspense } from 'react'
import { Canvas } from '@react-three/fiber'
import { OrbitControls, ContactShadows } from '@react-three/drei'
import FurnitureModel, { FOOTPRINT } from './FurnitureModel.jsx'

export const ROOM = { width: 6, depth: 5 }

function Room({ wallColor, floorColor, onFloorClick }) {
  const { width: W, depth: D } = ROOM
  return (
    <group>
      <mesh
        rotation={[-Math.PI / 2, 0, 0]}
        receiveShadow
        onClick={(e) => {
          e.stopPropagation()
          if (e.delta < 4) onFloorClick(e.point) // ignore clicks that were really camera drags
        }}
      >
        <planeGeometry args={[W, D]} />
        <meshStandardMaterial color={floorColor} roughness={0.85} />
      </mesh>
      {/* floor boards */}
      {Array.from({ length: Math.floor(W / 0.3) }, (_, i) => (
        <mesh key={i} position={[-W / 2 + 0.3 * (i + 1), 0.001, 0]} rotation={[-Math.PI / 2, 0, 0]}>
          <planeGeometry args={[0.006, D]} />
          <meshBasicMaterial color="#000" transparent opacity={0.08} />
        </mesh>
      ))}
      <mesh position={[0, 1.4, -D / 2]} receiveShadow>
        <boxGeometry args={[W, 2.8, 0.08]} />
        <meshStandardMaterial color={wallColor} roughness={0.95} />
      </mesh>
      <mesh position={[-W / 2, 1.4, 0]} receiveShadow>
        <boxGeometry args={[0.08, 2.8, D]} />
        <meshStandardMaterial color={wallColor} roughness={0.95} />
      </mesh>
      {/* window on back wall */}
      <mesh position={[1.2, 1.6, -D / 2 + 0.05]}>
        <planeGeometry args={[1.4, 1.1]} />
        <meshBasicMaterial color="#cfe3ea" />
      </mesh>
      <mesh position={[1.2, 1.6, -D / 2 + 0.06]}>
        <planeGeometry args={[0.04, 1.1]} />
        <meshBasicMaterial color="#ffffff" />
      </mesh>
    </group>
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

export default function RoomScene({ items, selectedId, onSelect, onMove, wallColor, floorColor }) {
  return (
    <Canvas shadows dpr={[1, 2]} camera={{ position: [4.2, 4.6, 6.6], fov: 44 }}>
      <color attach="background" args={['#ede6d9']} />
      <ambientLight intensity={0.5} />
      <directionalLight position={[3, 7, 4]} intensity={1.5} castShadow shadow-mapSize={[2048, 2048]}>
        <orthographicCamera attach="shadow-camera" args={[-5, 5, 5, -5, 0.1, 20]} />
      </directionalLight>
      <Suspense fallback={null}>
        <Room
          wallColor={wallColor}
          floorColor={floorColor}
          onFloorClick={(p) => selectedId && onMove(selectedId, p.x, p.z)}
        />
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
        <ContactShadows position={[0, 0.003, 0]} opacity={0.3} scale={10} blur={2} far={2.5} />
      </Suspense>
      <OrbitControls
        target={[0, 0.6, 0]}
        maxPolarAngle={Math.PI / 2.15}
        minDistance={3}
        maxDistance={12}
        enablePan={false}
      />
    </Canvas>
  )
}
