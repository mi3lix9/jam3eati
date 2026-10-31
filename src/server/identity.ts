/**
 * Better Auth requires an email per user, but members only have a phone
 * number (their username). Every account gets this synthetic, never-mailed
 * address so the username stays the single real identifier.
 */
export function memberEmail(username: string): string {
  return `${username.toLowerCase()}@members.jam3eati.local`
}
