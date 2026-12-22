/**
 * shopKind — maps a shop's onboarding category to the kind of catalog it runs,
 * and from there to the tools that belong on its dashboard.
 *
 * Intera serves two kinds of shop:
 *   - 'home'    — furniture, lighting and home decor. Customers place pieces in
 *                 their room (Room Studio) and view them in AR via a share code.
 *   - 'apparel' — clothing, eyewear, jewellery and footwear. Customers try items
 *                 on their own face/body (the try-on tools).
 *
 * Classification is by keyword so that shops created before apparel categories
 * existed (their category is one of the original furniture labels) resolve to
 * 'home' rather than falling through to a wrong default.
 *
 * Author: Muhammad Hashir Javed
 */

const APPAREL_RE =
  /apparel|fashion|cloth|boutique|eyewear|glass|optic|sunglass|jewel|footwear|shoe|sneaker|accessor|watch|wearable/i

/** @returns {'home'|'apparel'} */
export function shopKind(shop) {
  const category = (shop && shop.category) || ''
  return APPAREL_RE.test(category) ? 'apparel' : 'home'
}

/**
 * The feature flags a dashboard should honour for this shop. Keep every gate in
 * one place so the links and the route guards can never drift apart.
 */
export function shopFeatures(shop) {
  const kind = shopKind(shop)
  return {
    kind,
    roomStudio: kind === 'home', // place furniture in a room
    tryOn: kind === 'apparel', // try wearables on face/body
  }
}
