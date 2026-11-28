/**
 * Cleans a visitor's question before it is searched, sent to the model or stored for the team to
 * review (/admin/support). Emails,
 * web addresses and phone-number-like digit runs are removed so a question never carries a way to
 * identify the person; what is left is cut to a sensible length. Returns null when nothing useful is
 * left (no letters, or too short). `key` is the same question with case, spacing and punctuation
 * ignored, so "Does it work with Fitbit?" and "does it work with fitbit" count as one.
 */
export const QUESTION_MAX = 300;

const EMAIL = /[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g;
const URL = /https?:\/\/\S+/g;
/** A phone-number-like run: 7 or more digits, with spaces, dashes, dots or brackets between them. */
const PHONE = /\+?\d[\d\s().-]{5,}\d/g;
const LONG_DIGITS = /\d{6,}/g;

/** Removes emails, web addresses and phone-number-like digit runs, and tidies the spacing. */
export function redact(raw: string): string {
  return raw
    .replace(EMAIL, " ")
    .replace(URL, " ")
    .replace(PHONE, " ")
    .replace(LONG_DIGITS, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function sanitizeQuestion(raw: string): { question: string; key: string } | null {
  const question = redact(raw).slice(0, QUESTION_MAX).trim();
  if (question.length < 3 || !/\p{L}/u.test(question)) return null;
  const key = question
    .toLowerCase()
    .replace(/[^\p{L}\p{M}\p{N}]+/gu, " ")
    .trim();
  return key ? { question, key } : null;
}
