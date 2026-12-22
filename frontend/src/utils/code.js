/**
 * Client-side helpers for the reference-style access code (10 chars, Crockford
 * base32). Validation is advisory only — the backend's validateSession is the
 * real authority. This just keeps the input tidy before navigating to /v/:code.
 * Author: Muhammad Shayan Hassan (FA24-BSE-024)
 */
export const CODE_ALPHABET = '23456789ABCDEFGHJKMNPQRSTVWXYZ'
export const CODE_LENGTH = 10

const STRIP = new RegExp(`[^${CODE_ALPHABET}]`, 'g')

/** Upper-case and drop anything outside the alphabet. The excluded look-alikes
 *  (0, O, 1, I, L, U) are not in the alphabet, so STRIP removes them already. */
export function normaliseCode(input) {
  return String(input || '')
    .toUpperCase()
    .replace(STRIP, '')
    .slice(0, CODE_LENGTH)
}

export const isComplete = (code) => normaliseCode(code).length === CODE_LENGTH
