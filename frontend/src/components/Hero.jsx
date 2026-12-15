/**
 * Hero — landing headline with a live, slowly turning 3D room vignette.
 * Author: Muhammad Hashir Javed (FA24-BSE-034)
 */
import { Suspense, useRef } from 'react'
import { Link } from 'react-router-dom'
import { Canvas, useFrame } from '@react-three/fiber'
import { ContactShadows } from '@react-three/drei'
import FurnitureModel from './FurnitureModel.jsx'
import './Hero.css'

function Vignette() {
  const group = useRef()
  useFrame((_, dt) => {
    if (group.current) group.current.rotation.y += dt * 0.15
  })
  return (
    <group ref={group} rotation={[0, -0.6, 0]}>
      <mesh rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
        <circleGeometry args={[2.6, 64]} />
        <meshStandardMaterial color="#e9dfcf" roughness={1} />
      </mesh>
      <FurnitureModel type="rug" color="#b0563a" position={[0, 0.002, 0.15]} />
      <FurnitureModel type="sofa" color="#6d7f6a" position={[0, 0, -0.75]} />
      <FurnitureModel type="table" color="#7a5236" position={[0, 0, 0.35]} />
      <FurnitureModel type="chair" color="#c8643c" position={[1.35, 0, 0.55]} rotation={[0, -1.1, 0]} />
      <FurnitureModel type="lamp" color="#e7dcc6" position={[-1.45, 0, -0.85]} />
      <FurnitureModel type="plant" color="#4f7a4a" position={[1.5, 0, -0.9]} />
    </group>
  )
}

export default function Hero() {
  return (
    <section className="hero">
      <div className="container hero__grid">
        <div className="hero__copy">
          <span className="eyebrow">3D & AR catalogs for local businesses</span>
          <h1>
            See it in your space <em>before</em> you buy it.
          </h1>
          <p className="hero__lead">
            Intera turns a shop's products into interactive 3D models. Customers unlock a store's catalog with a
            short-lived code, then place sofas, lamps and tables in a virtual room — right in the browser, no app to install.
          </p>
          <div className="hero__actions">
            <Link to="/studio" className="btn btn--accent">Open Room Studio</Link>
            <Link to="/explore" className="btn btn--ghost">Browse catalog</Link>
          </div>
          <dl className="hero__stats">
            <div><dt>0</dt><dd>apps to install</dd></div>
            <div><dt>60s</dt><dd>to unlock a catalog</dd></div>
            <div><dt>8</dt><dd>furniture models</dd></div>
          </dl>
        </div>

        <div className="hero__visual">
          <Canvas shadows dpr={[1, 2]} camera={{ position: [3.6, 2.6, 4.2], fov: 38 }}>
            <color attach="background" args={['#f4efe6']} />
            <ambientLight intensity={0.55} />
            <directionalLight position={[4, 6, 3]} intensity={1.6} castShadow shadow-mapSize={[1024, 1024]} />
            <Suspense fallback={null}>
              <Vignette />
              <ContactShadows position={[0, 0.001, 0]} opacity={0.35} scale={8} blur={2.2} far={3} />
            </Suspense>
          </Canvas>
          <div className="hero__badge">
            <span className="hero__badge-label">Shop code</span>
            <span className="hero__badge-code">K7Q-2MX</span>
            <span className="hero__badge-timer">renews in 0:42</span>
          </div>
        </div>
      </div>
    </section>
  )
}
