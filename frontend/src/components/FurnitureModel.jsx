/**
 * FurnitureModel — procedural low-poly 3D furniture used in the Hero and Room Studio.
 * Every model sits on y = 0 and is roughly to real-world scale (1 unit = 1 metre).
 * Author: Muhammad Hashir Javed (FA24-BSE-034)
 */
import { useMemo } from 'react'
import * as THREE from 'three'

function Box({ args, position, color, roughness = 0.75 }) {
  return (
    <mesh position={position} castShadow receiveShadow>
      <boxGeometry args={args} />
      <meshStandardMaterial color={color} roughness={roughness} />
    </mesh>
  )
}

function Cyl({ args, position, color, rotation, roughness = 0.6 }) {
  return (
    <mesh position={position} rotation={rotation} castShadow receiveShadow>
      <cylinderGeometry args={args} />
      <meshStandardMaterial color={color} roughness={roughness} />
    </mesh>
  )
}

const LEG = '#3b2c22'

function Sofa({ color }) {
  return (
    <group>
      <Box args={[2.1, 0.38, 0.9]} position={[0, 0.3, 0]} color={color} />
      <Box args={[2.1, 0.5, 0.2]} position={[0, 0.66, -0.35]} color={color} />
      <Box args={[0.2, 0.32, 0.9]} position={[-0.95, 0.6, 0]} color={color} />
      <Box args={[0.2, 0.32, 0.9]} position={[0.95, 0.6, 0]} color={color} />
      <Box args={[0.88, 0.12, 0.62]} position={[-0.44, 0.55, 0.08]} color={color} roughness={0.9} />
      <Box args={[0.88, 0.12, 0.62]} position={[0.44, 0.55, 0.08]} color={color} roughness={0.9} />
      {[[-0.95, -0.36], [0.95, -0.36], [-0.95, 0.36], [0.95, 0.36]].map(([x, z], i) => (
        <Cyl key={i} args={[0.03, 0.025, 0.12, 8]} position={[x, 0.06, z]} color={LEG} />
      ))}
    </group>
  )
}

function Chair({ color }) {
  return (
    <group>
      <Box args={[0.55, 0.1, 0.55]} position={[0, 0.45, 0]} color={color} />
      <Box args={[0.55, 0.5, 0.08]} position={[0, 0.75, -0.24]} color={color} />
      {[[-0.23, -0.23], [0.23, -0.23], [-0.23, 0.23], [0.23, 0.23]].map(([x, z], i) => (
        <Cyl key={i} args={[0.025, 0.02, 0.42, 8]} position={[x, 0.2, z]} color={LEG} />
      ))}
    </group>
  )
}

function Table({ color }) {
  return (
    <group>
      <Box args={[1.1, 0.05, 0.6]} position={[0, 0.42, 0]} color={color} roughness={0.45} />
      <Box args={[1.0, 0.03, 0.5]} position={[0, 0.14, 0]} color={color} roughness={0.5} />
      {[[-0.5, -0.25], [0.5, -0.25], [-0.5, 0.25], [0.5, 0.25]].map(([x, z], i) => (
        <Box key={i} args={[0.04, 0.4, 0.04]} position={[x, 0.2, z]} color={LEG} />
      ))}
    </group>
  )
}

function Lamp({ color }) {
  return (
    <group>
      <Cyl args={[0.18, 0.2, 0.04, 24]} position={[0, 0.02, 0]} color="#2a2a2a" />
      <Cyl args={[0.015, 0.015, 1.45, 8]} position={[0, 0.75, 0]} color="#2a2a2a" />
      <Cyl args={[0.12, 0.22, 0.28, 24, 1]} position={[0, 1.55, 0]} color={color} roughness={0.9} />
      <pointLight position={[0, 1.45, 0]} intensity={1.4} distance={3.5} color="#ffd9a8" />
    </group>
  )
}

function Shelf({ color }) {
  return (
    <group>
      <Box args={[0.04, 1.8, 0.35]} position={[-0.43, 0.9, 0]} color={color} />
      <Box args={[0.04, 1.8, 0.35]} position={[0.43, 0.9, 0]} color={color} />
      {[0.04, 0.48, 0.92, 1.36, 1.78].map((y, i) => (
        <Box key={i} args={[0.9, 0.04, 0.35]} position={[0, y, 0]} color={color} />
      ))}
      <Box args={[0.12, 0.26, 0.22]} position={[-0.25, 0.63, 0]} color="#c8643c" />
      <Box args={[0.08, 0.3, 0.22]} position={[-0.14, 0.65, 0]} color="#3e4a6b" />
      <Box args={[0.1, 0.22, 0.22]} position={[0.2, 1.05, 0]} color="#e8c9a0" />
      <Cyl args={[0.07, 0.06, 0.18, 16]} position={[0.2, 1.47, 0]} color="#6d7f6a" />
    </group>
  )
}

function Bed({ color }) {
  return (
    <group>
      <Box args={[1.6, 0.3, 2.0]} position={[0, 0.15, 0]} color="#8a6a4f" />
      <Box args={[1.52, 0.22, 1.92]} position={[0, 0.41, 0]} color="#f1ede4" roughness={0.95} />
      <Box args={[1.6, 0.65, 0.08]} position={[0, 0.62, -0.98]} color={color} />
      <Box args={[1.54, 0.08, 1.2]} position={[0, 0.55, 0.36]} color={color} roughness={0.95} />
      <Box args={[0.55, 0.12, 0.35]} position={[-0.38, 0.6, -0.7]} color="#ffffff" roughness={1} />
      <Box args={[0.55, 0.12, 0.35]} position={[0.38, 0.6, -0.7]} color="#ffffff" roughness={1} />
    </group>
  )
}

function Plant({ color }) {
  const leaves = useMemo(
    () =>
      Array.from({ length: 9 }, (_, i) => {
        const a = (i / 9) * Math.PI * 2
        const r = 0.12 + (i % 3) * 0.05
        return [Math.cos(a) * r, 0.75 + (i % 4) * 0.12, Math.sin(a) * r]
      }),
    [],
  )
  return (
    <group>
      <Cyl args={[0.2, 0.15, 0.4, 20]} position={[0, 0.2, 0]} color="#d8cbb6" />
      <Cyl args={[0.02, 0.02, 0.6, 6]} position={[0, 0.65, 0]} color="#5a4430" />
      {leaves.map((p, i) => (
        <mesh key={i} position={p} castShadow>
          <sphereGeometry args={[0.14, 12, 10]} />
          <meshStandardMaterial color={color} roughness={0.8} />
        </mesh>
      ))}
    </group>
  )
}

function Rug({ color }) {
  return (
    <group>
      <Box args={[2.4, 0.015, 1.7]} position={[0, 0.008, 0]} color={color} roughness={1} />
      <Box args={[2.0, 0.017, 1.3]} position={[0, 0.009, 0]} color="#e8c9a0" roughness={1} />
      <Box args={[1.7, 0.019, 1.0]} position={[0, 0.01, 0]} color={color} roughness={1} />
    </group>
  )
}

const MODELS = { sofa: Sofa, chair: Chair, table: Table, lamp: Lamp, shelf: Shelf, bed: Bed, plant: Plant, rug: Rug }

export const MODEL_TYPES = Object.keys(MODELS)

/** Footprint (width, depth) in metres — used for the selection ring. */
export const FOOTPRINT = {
  sofa: [2.1, 0.9], chair: [0.6, 0.6], table: [1.1, 0.6], lamp: [0.45, 0.45],
  shelf: [0.9, 0.35], bed: [1.6, 2.0], plant: [0.5, 0.5], rug: [2.4, 1.7],
}

export default function FurnitureModel({ type, color = '#888', ...props }) {
  const Model = MODELS[type] ?? Chair
  return (
    <group {...props}>
      <Model color={new THREE.Color(color)} />
    </group>
  )
}
