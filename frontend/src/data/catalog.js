/**
 * Sample catalog data used by the frontend until the Express + MongoDB API is connected.
 * Author: Muhammad Shayan Hassan (FA24-BSE-024)
 *
 * `model` tells the 3D studio which procedural model to draw for the product.
 */

export const shops = [
  { id: 'nest', name: 'Nest & Grain Interiors', type: 'Interior designer', city: 'Islamabad' },
  { id: 'oak', name: 'Oakline Furniture', type: 'Furniture store', city: 'Abbottabad' },
  { id: 'lumen', name: 'Lumen Lighting Co.', type: 'Lighting store', city: 'Lahore' },
]

export const categories = ['All', 'Seating', 'Tables', 'Lighting', 'Storage', 'Bedroom', 'Decor']

export const products = [
  { id: 'p1', name: 'Margalla 3-Seat Sofa', category: 'Seating', price: 184000, shop: 'oak', model: 'sofa', color: '#6d7f6a', dims: '210 × 90 × 85 cm', rating: 4.8 },
  { id: 'p2', name: 'Kaghan Lounge Chair', category: 'Seating', price: 62000, shop: 'nest', model: 'chair', color: '#c8643c', dims: '78 × 80 × 92 cm', rating: 4.6 },
  { id: 'p3', name: 'Walnut Coffee Table', category: 'Tables', price: 48500, shop: 'oak', model: 'table', color: '#7a5236', dims: '110 × 60 × 42 cm', rating: 4.7 },
  { id: 'p4', name: 'Arc Floor Lamp', category: 'Lighting', price: 21900, shop: 'lumen', model: 'lamp', color: '#d9b26f', dims: '40 × 40 × 175 cm', rating: 4.5 },
  { id: 'p5', name: 'Shogran Bookshelf', category: 'Storage', price: 39000, shop: 'oak', model: 'shelf', color: '#a88462', dims: '90 × 35 × 180 cm', rating: 4.4 },
  { id: 'p6', name: 'Linen Platform Bed', category: 'Bedroom', price: 156000, shop: 'nest', model: 'bed', color: '#b9b1a3', dims: '200 × 160 × 95 cm', rating: 4.9 },
  { id: 'p7', name: 'Fiddle Leaf Planter', category: 'Decor', price: 8500, shop: 'nest', model: 'plant', color: '#4f7a4a', dims: '45 × 45 × 120 cm', rating: 4.3 },
  { id: 'p8', name: 'Handwoven Rug', category: 'Decor', price: 34000, shop: 'nest', model: 'rug', color: '#b0563a', dims: '240 × 170 cm', rating: 4.7 },
  { id: 'p9', name: 'Swat Dining Chair', category: 'Seating', price: 18500, shop: 'oak', model: 'chair', color: '#2f3b35', dims: '48 × 52 × 86 cm', rating: 4.2 },
  { id: 'p10', name: 'Globe Pendant Lamp', category: 'Lighting', price: 14500, shop: 'lumen', model: 'lamp', color: '#e7dcc6', dims: '35 × 35 × 150 cm', rating: 4.6 },
  { id: 'p11', name: 'Teak Side Table', category: 'Tables', price: 16800, shop: 'oak', model: 'table', color: '#9c6b43', dims: '50 × 50 × 55 cm', rating: 4.5 },
  { id: 'p12', name: 'Velvet Accent Sofa', category: 'Seating', price: 142000, shop: 'nest', model: 'sofa', color: '#3e4a6b', dims: '180 × 85 × 80 cm', rating: 4.8 },
]

export const shopName = (id) => shops.find((s) => s.id === id)?.name ?? 'Unknown shop'

export const formatPKR = (n) => 'Rs ' + n.toLocaleString('en-PK')
