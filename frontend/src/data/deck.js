/**
 * The six product cards shared by the landing deck. Each maps a neutral furniture
 * render to a real Intera product (name + price from the catalog) on a flat poster
 * colour, in the reference's fan order: orange, green, blue, yellow, red, lime.
 */
import { formatPKR } from './catalog.js'

export const deckCards = [
  { key: 'chair',  img: '/posters/chair.webp',  name: 'Kaghan Lounge Chair',  price: 62000,  color: 'var(--prod-orange)' },
  { key: 'sofa',   img: '/posters/sofa.webp',   name: 'Margalla 3-Seat Sofa', price: 184000, color: 'var(--prod-green)' },
  { key: 'lamp',   img: '/posters/lamp.webp',   name: 'Arc Floor Lamp',       price: 21900,  color: 'var(--prod-blue)' },
  { key: 'table',  img: '/posters/table.webp',  name: 'Walnut Coffee Table',  price: 48500,  color: 'var(--prod-yellow)' },
  { key: 'dining', img: '/posters/dining.webp', name: 'Swat Dining Chair',    price: 18500,  color: 'var(--prod-red)' },
  { key: 'vase',   img: '/posters/vase.webp',   name: 'Fiddle Leaf Planter',  price: 8500,   color: 'var(--prod-lime)' },
]

export { formatPKR }
