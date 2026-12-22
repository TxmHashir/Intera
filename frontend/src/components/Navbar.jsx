/**
 * Navbar — sticky top navigation with mobile menu.
 * Author: Muhammad Hashir Javed (FA24-BSE-034)
 */
import { useState } from 'react'
import { Link, NavLink } from 'react-router-dom'
import { useAuth } from '../context/AuthContext.jsx'
import './Navbar.css'

const links = [
  { to: '/explore', label: 'Explore' },
  { to: '/studio', label: 'Room Studio' },
  { to: '/access', label: 'Enter Code' },
]

export default function Navbar() {
  const [open, setOpen] = useState(false)
  const { user } = useAuth()

  return (
    <header className="nav">
      <div className="container nav__inner">
        <Link to="/" className="nav__brand" onClick={() => setOpen(false)}>
          <img src="/intera.svg" alt="" width="30" height="30" />
          <span>Intera</span>
        </Link>

        <nav className={`nav__links ${open ? 'is-open' : ''}`} aria-label="Main">
          {links.map((l) => (
            <NavLink
              key={l.to}
              to={l.to}
              className={({ isActive }) => `nav__link ${isActive ? 'is-active' : ''}`}
              onClick={() => setOpen(false)}
            >
              {l.label}
            </NavLink>
          ))}
          {user ? (
            <Link to="/dashboard" className="btn btn--primary btn--sm nav__cta" onClick={() => setOpen(false)}>
              Dashboard
            </Link>
          ) : (
            <Link to="/login" className="btn btn--primary btn--sm nav__cta" onClick={() => setOpen(false)}>
              Sign in
            </Link>
          )}
        </nav>

        <button
          className="nav__toggle"
          aria-label="Toggle menu"
          aria-expanded={open}
          onClick={() => setOpen((o) => !o)}
        >
          <span />
          <span />
        </button>
      </div>
    </header>
  )
}
