/**
 * Home page — composes the landing sections.
 * Hero by Muhammad Hashir Javed; Features, HowItWorks, Industries, ContactForm by Wasif Ali Khan;
 * Pricing by Tayab.
 */
import { useEffect } from 'react'
import { useLocation } from 'react-router-dom'
import Hero from '../components/Hero.jsx'
import Features from '../components/Features.jsx'
import HowItWorks from '../components/HowItWorks.jsx'
import Industries from '../components/Industries.jsx'
import Pricing from '../components/Pricing.jsx'
import ContactForm from '../components/ContactForm.jsx'

export default function Home() {
  const { hash } = useLocation()
  useEffect(() => {
    if (hash) document.querySelector(hash)?.scrollIntoView({ behavior: 'smooth' })
  }, [hash])

  return (
    <>
      <Hero />
      <Features />
      <HowItWorks />
      <Industries />
      <Pricing />
      <ContactForm />
    </>
  )
}
