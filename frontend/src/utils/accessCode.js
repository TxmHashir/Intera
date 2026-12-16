/**
 * Time-limited shop access codes.
 * A code is derived from the shop's secret and the current time window, so a code
 * stops working on its own once the window passes (like a one-time password).
 * In the full system the secret lives only on the Express server; it is here so the
 * frontend can be demonstrated on its own.
 * Author: Muhammad Shayan Hassan (FA24-BSE-024)
 */

export const WINDOW_SECONDS = 60


// Alphabet without look-alike characters (no 0/O, 1/I/L).
const ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'

const SECRETS = { nest: 'nest-grain-7731', oak: 'oakline-1904', lumen: 'lumen-5520' }

// Small deterministic string hash (FNV-1a, 32-bit).
function fnv1a(str) {
  let h = 0x811c9dc5
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i)
    h = Math.imul(h, 0x01000193)
  }
  return h >>> 0
}

export const currentWindow = (now = Date.now()) => Math.floor(now / 1000 / WINDOW_SECONDS)

export const secondsLeft = (now = Date.now()) => WINDOW_SECONDS - (Math.floor(now / 1000) % WINDOW_SECONDS)

/** Build a 6-character code shown as XXX-XXX. `salt` lets a shop renew early. */
export function codeFor(shopId, window = currentWindow(), salt = 0) {
  let h = fnv1a(`${SECRETS[shopId]}:${window}:${salt}`)
  let out = ''
  for (let i = 0; i < 6; i++) {
    out += ALPHABET[h % ALPHABET.length]
    h = Math.floor(h / ALPHABET.length) ^ fnv1a(out + i)
    h >>>= 0
  }
  return `${out.slice(0, 3)}-${out.slice(3)}`
}

export const normalise = (input) => input.toUpperCase().replace(/[^A-Z0-9]/g, '')

/**
 * Check a code typed by a customer. Accepts the current and the previous window
 * (a short grace period) and any early renewals (salts 0–9).
 * Returns the shop id it belongs to, or null.
 */
export function verifyCode(input, now = Date.now()) {
  const typed = normalise(input)
  if (typed.length !== 6) return null
  const w = currentWindow(now)
  for (const shopId of Object.keys(SECRETS)) {
    for (const win of [w, w - 1]) {
      for (let salt = 0; salt < 10; salt++) {
        if (normalise(codeFor(shopId, win, salt)) === typed) return shopId
      }
    }
  }
  return null
}
