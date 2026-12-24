/**
 * shopKind — maps a shop's onboarding category to the kind of catalog it runs,
 * and from there to the tools that belong on its dashboard.
 *
 * Intera serves three kinds of account:
 *   - 'home'      — furniture, lighting and home decor. Customers place pieces in
 *                   their room (Room Studio) and view them in AR via a share code.
 *   - 'apparel'   — clothing, eyewear, jewellery and footwear. Customers try items
 *                   on their own face/body (the try-on tools).
 *   - 'education' — schools, teachers and tutors. A completely separate section:
 *                   interactive AR learning experiences (the Human Heart, and more
 *                   to come). Education never sees the furniture or try-on tools,
 *                   and the other kinds never see the education tools.
 *
 * Classification is by keyword so that shops created before apparel/education
 * categories existed (their category is one of the original furniture labels)
 * resolve to 'home' rather than falling through to a wrong default.
 *
 * Author: Muhammad Hashir Javed
 */

// Checked first: an education account must never be misread as apparel/home.
const EDUCATION_RE =
  /education|school|teacher|tutor|student|universit|college|academ|classroom|e-?learning|edtech|institute/i

const APPAREL_RE =
  /apparel|fashion|cloth|boutique|eyewear|glass|optic|sunglass|jewel|footwear|shoe|sneaker|accessor|watch|wearable/i

/** @returns {'home'|'apparel'|'education'} */
export function shopKind(shop) {
  const category = (shop && shop.category) || ''
  if (EDUCATION_RE.test(category)) return 'education'
  return APPAREL_RE.test(category) ? 'apparel' : 'home'
}

/**
 * The feature flags a dashboard should honour for this shop. Keep every gate in
 * one place so the links and the route guards can never drift apart.
 *
 * The three kinds are mutually exclusive: an education account gets neither Room
 * Studio nor try-on, and a home/apparel account never gets the education tools.
 */
export function shopFeatures(shop) {
  const kind = shopKind(shop)
  return {
    kind,
    roomStudio: kind === 'home', // place furniture in a room
    tryOn: kind === 'apparel', // try wearables on face/body
    education: kind === 'education', // AR learning experiences (Human Heart, …)
  }
}
