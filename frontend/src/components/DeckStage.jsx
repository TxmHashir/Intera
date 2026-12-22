/**
 * DeckStage — the relative region the travelling deck lives over: hero,
 * "How it works" and "Business types", with the deck overlay on top.
 */
import Hero from './Hero.jsx'
import HowItWorks from './HowItWorks.jsx'
import Industries from './Industries.jsx'
import CardDeck from './CardDeck.jsx'
import './DeckStage.css'

export default function DeckStage() {
  return (
    <div className="deck-stage">
      <CardDeck />
      <Hero />
      <HowItWorks />
      <Industries />
    </div>
  )
}
