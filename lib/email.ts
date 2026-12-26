// The one rule for what counts as a valid sign-in email, shared by the
// dashboard forms and the server so they can never disagree.
//
//  - something before the @, something after it, and a dot in the part after
//    it (name@example.com), with no spaces and only one @
//  - at most 254 characters
//  - stored trimmed and in lower case, so "Sami@Gmail.com " and
//    "sami@gmail.com" are the same account
//
// Uniqueness (no two accounts with the same email) is checked by the server.

export const EMAIL_RULES = 'Use a full email address like name@example.com: one @, a dot after it, and no spaces.'

export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase()
}

export function isValidEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) && email.length <= 254
}
