/**
 * CardDeck — one set of six poster cards shared by the hero, "How it works" and
 * "Business types" sections. As the page scrolls, the cards travel between each
 * section's layout (a fanned arc → a diagonal cascade → a 3×2 folder grid),
 * gathering into a stack halfway between sections. Scroll-driven, not triggered
 * once. Ported from the reference site.js deck logic.
 */
import { useEffect, useRef } from 'react'
import { useNavigate } from 'react-router-dom'
import { deckCards } from '../data/deck.js'
import './CardDeck.css'

const mix = (a, b, t) => a + (b - a) * t
// easeInOutCubic for the section-to-section progress
const ez = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2)

export default function CardDeck() {
  const overlayRef = useRef(null)
  const cardRefs = useRef([])
  const navigate = useNavigate()

  useEffect(() => {
    const overlay = overlayRef.current
    if (!overlay) return
    const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches
    const ids = ['deck-s1', 'deck-s2', 'deck-s3']

    let slots = []
    const smooth = cardRefs.current.map(() => null)

    function measure() {
      const base = overlay.getBoundingClientRect()
      const els = ids.map((id) => document.getElementById(id))
      if (els.some((e) => !e)) { slots = []; return }
      const [S1, S2, S3] = els

      // Hero: a fanned arc
      const w = S1.clientWidth, h = S1.clientHeight
      const c = Math.min(w < 700 ? w * 0.34 : w * 0.215, h * 0.84)
      const step = w < 700 ? (w - c * 0.86) / 5 : c * 0.78
      const a = deckCards.map((_, i) => {
        const n = i - 2.5
        return { x: w / 2 + n * step - c / 2, y: h / 2 - c / 2 + n * n * c * 0.035, w: c, h: c, r: n * 5.2 }
      })

      // How it works: a diagonal cascade
      const w2 = S2.clientWidth, h2 = S2.clientHeight
      const c2 = Math.min(w2 * 0.36, 270)
      const b = deckCards.map((_, i) => ({
        x: i * (w2 - c2 * 0.8) / 5, y: 10 + i * (h2 - c2 - 10) / 5, w: c2, h: c2, r: 0,
      }))

      // Business types: a 3×2 grid inside the folder
      const w3 = S3.clientWidth, g = 12
      const c3 = (w3 - 2 * g) / 3
      const d = deckCards.map((_, i) => ({
        x: (i % 3) * (c3 + g), y: ((i / 3) | 0) * (c3 + g), w: c3, h: c3, r: 0,
      }))

      slots = [[S1, a], [S2, b], [S3, d]].map(([el, list]) => {
        const q = el.getBoundingClientRect()
        const ox = q.left - base.left, oy = q.top - base.top
        return {
          mid: oy + el.clientHeight / 2 + base.top + scrollY,
          l: list.map((s) => ({ ...s, x: s.x + ox, y: s.y + oy })),
        }
      })
    }

    function frame() {
      if (slots.length === 3) {
        const y = scrollY + innerHeight / 2
        let k = y < slots[0].mid ? 0 : y > slots[2].mid ? 1 : y < slots[1].mid ? 0 : 1
        let p = (y - slots[k].mid) / (slots[k + 1].mid - slots[k].mid)
        p = Math.max(0, Math.min(1, (p - 0.16) / 0.62))
        const e = ez(p)

        deckCards.forEach((_, i) => {
          const a = slots[k].l[i], b = slots[k + 1].l[i], bow = Math.sin(e * Math.PI)
          let q = {
            x: mix(a.x, b.x, e), y: mix(a.y, b.y, e),
            w: mix(a.w, b.w, e), h: mix(a.h, b.h, e),
            r: mix(a.r, b.r, e) + bow * (i - 2.5) * 4,
          }
          // halfway between sections the cards gather into a stack, then deal out
          const mx = slots[k].l.reduce((s, z) => s + z.x, 0) / 6
          const my = mix(slots[k].l[2].y, slots[k + 1].l[2].y, e)
          const gg = bow * 0.62
          q.x = mix(q.x, mix(mx, slots[k + 1].l[2].x, e) + i * 5, gg)
          q.y = mix(q.y, my + i * 4, gg)

          const z = smooth[i]
          const f = reduce || !z ? 1 : 0.22
          const n = z
            ? { x: mix(z.x, q.x, f), y: mix(z.y, q.y, f), w: mix(z.w, q.w, f), h: mix(z.h, q.h, f), r: mix(z.r, q.r, f) }
            : q
          smooth[i] = n
          const el = cardRefs.current[i]
          if (el) {
            el.style.width = n.w + 'px'
            el.style.height = n.h + 'px'
            el.style.transform = `translate(${n.x}px,${n.y}px) rotate(${n.r}deg)`
          }
        })
      }
      raf = requestAnimationFrame(frame)
    }

    measure()
    let raf = requestAnimationFrame(frame)
    const onResize = () => measure()
    addEventListener('resize', onResize)
    const ro = new ResizeObserver(measure)
    ro.observe(document.body)
    if (document.fonts) document.fonts.ready.then(measure)

    return () => {
      cancelAnimationFrame(raf)
      removeEventListener('resize', onResize)
      ro.disconnect()
    }
  }, [])

  return (
    <div className="deck" ref={overlayRef} aria-hidden="true">
      {deckCards.map((card, i) => (
        <button
          key={card.key}
          type="button"
          className="deck__card"
          ref={(el) => { cardRefs.current[i] = el }}
          style={{ '--pc': card.color }}
          tabIndex={-1}
          onClick={() => navigate('/explore')}
          title={`${card.name} — browse the catalog`}
        >
          <img src={card.img} alt="" />
        </button>
      ))}
    </div>
  )
}
