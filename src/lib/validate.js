'use strict';

/**
 * Cleans a short free-text field from the registration form:
 * trims, collapses whitespace, removes characters that could be used for
 * HTML injection, and checks the length.
 * Returns the cleaned string, or null if it is not acceptable.
 */
function cleanText(value, { min = 2, max = 60 } = {}) {
  if (typeof value !== 'string') return null;
  const cleaned = value
    .replace(/[<>"'`\\]/g, '')
    .replace(/[\u0000-\u001F\u007F]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (cleaned.length < min || cleaned.length > max) return null;
  return cleaned;
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function isUuid(value) {
  return typeof value === 'string' && UUID_RE.test(value);
}

module.exports = { cleanText, isUuid };
