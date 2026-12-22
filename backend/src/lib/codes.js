/**
 * Access-code generation.
 *
 * Crockford-style base32: no 0/O, no 1/I/L, no U. Codes get printed on tent
 * cards and read aloud over a counter, so the ambiguous glyphs cost more in
 * mistyped URLs than the two bits of entropy they would add.
 *
 * 30^10 is roughly 2^49, so enumeration at a thousand guesses per second would
 * take on the order of ten thousand years to expect a single hit. Uses
 * crypto.randomInt (rejection-sampled, no modulo bias) — Math.random() would
 * make codes predictable from a handful of samples, which is the whole ballgame
 * given that holding a code *is* the authorisation.
 *
 * Author: Muhammad Hashir Javed
 */
import { randomInt } from 'node:crypto';

const CODE_ALPHABET = '23456789ABCDEFGHJKMNPQRSTVWXYZ';
const CODE_LENGTH = 10;

export function generateCode() {
  let code = '';
  for (let i = 0; i < CODE_LENGTH; i += 1) {
    code += CODE_ALPHABET[randomInt(CODE_ALPHABET.length)];
  }
  return code;
}

/** Normalises user-typed input: upper-case, strip anything outside the alphabet. */
export function normaliseCode(input) {
  return String(input || '')
    .toUpperCase()
    .replace(new RegExp(`[^${CODE_ALPHABET}]`, 'g'), '');
}
