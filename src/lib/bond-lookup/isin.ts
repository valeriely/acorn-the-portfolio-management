/* ISIN: 2-letter country code, 9 letters/digits, 1 check digit (ISO 6166).
   No imports, so it runs in the browser, on the server and under node --test. */

/** Upper-cases and strips spaces, as the person types. */
export function normalizeIsin(raw: string): string {
  return raw.replace(/\s+/g, "").toUpperCase();
}

/** Format and check digit. The check digit is the Luhn algorithm run over the
 *  ISIN with each letter replaced by two digits (A = 10 … Z = 35). */
export function isValidIsin(raw: string): boolean {
  const isin = normalizeIsin(raw);
  if (!/^[A-Z]{2}[A-Z0-9]{9}[0-9]$/.test(isin)) return false;
  const digits = isin
    .split("")
    .map((ch) => (/[A-Z]/.test(ch) ? String(ch.charCodeAt(0) - 55) : ch))
    .join("");
  let sum = 0;
  // From the right, every second digit is doubled (the check digit itself is not).
  for (let i = digits.length - 1, double = false; i >= 0; i -= 1, double = !double) {
    let d = Number(digits[i]);
    if (double) {
      d *= 2;
      if (d > 9) d -= 9;
    }
    sum += d;
  }
  return sum % 10 === 0;
}

/** Why an ISIN is rejected, in the form's words, or null when it is fine. */
export function isinProblem(raw: string): string | null {
  const isin = normalizeIsin(raw);
  if (!isin) return null;
  if (isin.length !== 12) return "An ISIN is 12 characters, like SG7U32949426";
  if (!/^[A-Z]{2}[A-Z0-9]{9}[0-9]$/.test(isin)) return "Two letters, nine letters or digits, then a digit";
  if (!isValidIsin(isin)) return "That ISIN doesn't check out. Look for a typo";
  return null;
}
