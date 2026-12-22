/**
 * Motion — the site-wide reveal runtime. Reveals [data-words] headings (rendered
 * by <Words>), .up and .tilt elements as they scroll into view. Does nothing
 * (and hides nothing) under prefers-reduced-motion.
 */
import { useEffect } from 'react'
import { useLocation } from 'react-router-dom'

export default function Motion() {
  const { pathname } = useLocation()

  useEffect(() => {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return
    document.documentElement.classList.add('motion')

    const io = new IntersectionObserver(
      (entries) => entries.forEach((e) => { if (e.isIntersecting) { e.target.classList.add('is-in'); io.unobserve(e.target) } }),
      { rootMargin: '0px 0px -10% 0px' },
    )

    const wire = () => {
      // stagger + alternate tilt within each parent group
      const groups = new Map()
      document.querySelectorAll('.tilt').forEach((el) => {
        const arr = groups.get(el.parentElement) || []
        arr.push(el)
        groups.set(el.parentElement, arr)
      })
      groups.forEach((arr) => arr.forEach((el, idx) => {
        if (!el.style.getPropertyValue('--ti')) el.style.setProperty('--ti', idx)
        if (!el.style.getPropertyValue('--t')) el.style.setProperty('--t', `${(idx % 2 ? 1 : -1) * 6}deg`)
      }))
      document.querySelectorAll('[data-words], .up, .tilt').forEach((el) => io.observe(el))
    }

    const raf = requestAnimationFrame(wire)
    // catch async-rendered content (e.g. dashboard/catalog after fetch)
    let pending = null
    const mo = new MutationObserver(() => {
      if (pending) return
      pending = requestAnimationFrame(() => { pending = null; wire() })
    })
    mo.observe(document.body, { childList: true, subtree: true })

    return () => { cancelAnimationFrame(raf); if (pending) cancelAnimationFrame(pending); mo.disconnect(); io.disconnect() }
  }, [pathname])

  return null
}
