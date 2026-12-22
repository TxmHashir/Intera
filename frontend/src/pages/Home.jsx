/**
 * Home page — composes the landing sections.
 * Hero by Muhammad Hashir Javed; Features, HowItWorks, Industries, ContactForm by Wasif Ali Khan;
 * Pricing by Tayab. Redesign: deck/hero/how/types grouped in DeckStage so the
 * travelling card deck can move across them.
 */
import { useEffect } from 'react'
import { useLocation } from 'react-router-dom'
import DeckStage from '../components/DeckStage.jsx'
import Features from '../components/Features.jsx'
import AccessShowcase from '../components/AccessShowcase.jsx'
import TryApp from '../components/TryApp.jsx'
import Pricing from '../components/Pricing.jsx'
import ContactForm from '../components/ContactForm.jsx'

export default function Home() {
  const { hash } = useLocation()
  useEffect(() => {
    if (hash) document.querySelector(hash)?.scrollIntoView({ behavior: 'smooth' })
  }, [hash])

  return (
    <>
      <DeckStage />
      <Features />
      <AccessShowcase />
      <TryApp />
      <Pricing />
      <ContactForm />
    </>
  )
}
