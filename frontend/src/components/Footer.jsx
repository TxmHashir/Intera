/**
 * Footer — site footer with link columns.
 * Author: Muhammad Hashir Javed (FA24-BSE-034)
 */
import { Link } from 'react-router-dom'
import './Footer.css'

export default function Footer() {
  return (
    <footer className="footer">
      <div className="container footer__grid">
        <div>
          <div className="footer__brand">Intera</div>
          <p className="footer__tag">Interactive 3D catalogs that let customers see a product in their own space before they buy.</p>
        </div>
        <div>
          <h4>Product</h4>
          <Link to="/explore">Explore catalog</Link>
          <Link to="/studio">Room Studio</Link>
          <Link to="/access">Enter a shop code</Link>
        </div>
        <div>
          <h4>Business</h4>
          <Link to="/dashboard">Dashboard</Link>
          <Link to="/#pricing">Pricing</Link>
          <Link to="/login">Create an account</Link>
        </div>
        <div>
          <h4>Project</h4>
          <span>Web Technologies (CSC336)</span>
          <span>COMSATS University Islamabad, Abbottabad Campus</span>
        </div>
      </div>
      <div className="container footer__bottom">
        <span>© {new Date().getFullYear()} Intera. Built with React + Vite.</span>
        <span>Hashir · Shayan · Tayab · Wasif</span>
      </div>
    </footer>
  )
}
