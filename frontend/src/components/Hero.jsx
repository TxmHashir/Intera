/**
 * Hero — centred headline over the fanned product deck, two calls to action.
 * The deck itself is rendered once by CardDeck in the DeckStage; this section
 * just provides the slot area (#deck-s1) where the cards rest in their arc.
 * Author: Muhammad Hashir Javed (FA24-BSE-034)
 */
import { Link } from 'react-router-dom'
import Words from './Words.jsx'
import './Hero.css'

export default function Hero() {
  return (
    <section className="hero" data-sec>
      <span className="eyebrow">3D &amp; AR catalogs for local businesses</span>
      <h1><Words>See it in your space before you buy it.</Words></h1>

      <div className="hero__slots" id="deck-s1" />

      <p className="hero__lead">
        <Words>Intera turns a shop's products into interactive 3D models. Unlock a store's catalog with a short-lived code, then place sofas, lamps and tables in a virtual room — right in the browser, nothing to install.</Words>
      </p>
      <div className="hero__actions up">
        <Link to="/studio" className="btn btn--primary">Open Room Studio</Link>
        <Link to="/explore" className="btn btn--soft">Browse catalog</Link>
      </div>
    </section>
  )
}
