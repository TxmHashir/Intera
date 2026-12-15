/**
 * App — TEMPORARY shell used until every member has pushed their components.
 * It is replaced by the full routing in the final commit (step 5).
 * Author: Muhammad Hashir Javed (FA24-BSE-034)
 */
import { Routes, Route } from 'react-router-dom'
import Navbar from './components/Navbar.jsx'
import Footer from './components/Footer.jsx'
import Hero from './components/Hero.jsx'

export default function App() {
  return (
    <>
      <Navbar />
      <main>
        <Routes>
          <Route path="*" element={<Hero />} />
        </Routes>
      </main>
      <Footer />
    </>
  )
}
