/**
 * App — routing shell for Intera.
 * Author: Muhammad Hashir Javed (FA24-BSE-034)
 */
import { Routes, Route, useLocation } from 'react-router-dom'
import { Suspense, lazy, useEffect } from 'react'
import Navbar from './components/Navbar.jsx'
import Footer from './components/Footer.jsx'
import Motion from './components/Motion.jsx'
import Home from './pages/Home.jsx'
import Explore from './pages/Explore.jsx'
import Studio from './pages/Studio.jsx'
import Access from './pages/Access.jsx'
import Onboarding from './pages/Onboarding.jsx'
import Login from './pages/Login.jsx'
import View from './pages/View.jsx'
import NotFound from './pages/NotFound.jsx'
import { RequireAuth, RequireShop, RequireFeature } from './components/RouteGuards.jsx'

// Dashboard pages are owner-only and pull in heavy 3D/MediaPipe code, so they
// are split out of the marketing bundle and loaded on demand.
const Dashboard = lazy(() => import('./pages/Dashboard.jsx'))
const Billing = lazy(() => import('./pages/Billing.jsx'))
const TryOn = lazy(() => import('./pages/TryOn.jsx'))
const Wearables = lazy(() => import('./pages/Wearables.jsx'))
// The Education section is a self-contained module (src/features/education) and,
// like the dashboards, is split out of the marketing bundle. The Heart AR page
// pulls in three.js + MindAR, so it is only ever loaded when actually opened.
const EducationDashboard = lazy(() => import('./features/education/EducationDashboard.jsx'))
const HeartARPage = lazy(() => import('./features/education/heart-ar/HeartARPage.jsx'))
const SkeletonARPage = lazy(() => import('./features/education/skeleton-ar/SkeletonARPage.jsx'))

function ScrollToTop() {
  const { pathname } = useLocation()
  useEffect(() => {
    window.scrollTo(0, 0)
  }, [pathname])
  return null
}

export default function App() {
  const { pathname } = useLocation()
  // The AR viewing page is full-screen and account-free: no site chrome. The
  // Education Heart AR scanner is likewise full-screen (camera + overlay UI).
  const bare = pathname.startsWith('/v/') || pathname === '/education/heart' || pathname === '/education/skeleton'

  return (
    <>
      <ScrollToTop />
      <Motion />
      {!bare && <Navbar />}
      <main>
        <Suspense fallback={<div className="container" style={{ padding: '3rem 0', color: 'var(--muted)' }}>Loading…</div>}>
        <Routes>
          <Route path="/" element={<Home />} />
          <Route path="/explore" element={<Explore />} />
          <Route path="/studio" element={<Studio />} />
          <Route path="/access" element={<Access />} />
          <Route path="/v/:code" element={<View />} />
          <Route path="/login" element={<Login />} />
          <Route path="/onboarding" element={<RequireAuth><Onboarding /></RequireAuth>} />
          <Route path="/dashboard" element={<RequireShop><Dashboard /></RequireShop>} />
          <Route path="/dashboard/billing" element={<RequireShop><Billing /></RequireShop>} />
          <Route path="/dashboard/try-on" element={<RequireFeature feature="tryOn"><TryOn /></RequireFeature>} />
          <Route path="/dashboard/wearables" element={<RequireFeature feature="tryOn"><Wearables /></RequireFeature>} />
          {/* Education section — gated to education accounts only. */}
          <Route path="/education" element={<RequireFeature feature="education"><EducationDashboard /></RequireFeature>} />
          <Route path="/education/heart" element={<RequireFeature feature="education"><HeartARPage /></RequireFeature>} />
          <Route path="/education/skeleton" element={<RequireFeature feature="education"><SkeletonARPage /></RequireFeature>} />
          <Route path="*" element={<NotFound />} />
        </Routes>
        </Suspense>
      </main>
      {!bare && <Footer />}
    </>
  )
}
