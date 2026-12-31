/** "0551234567" → "966551234567" for wa.me links; null if not a Saudi mobile. */
export function waNumber(phone: string | null): string | null {
  if (!phone || !/^05\d{8}$/.test(phone)) return null
  return `966${phone.slice(1)}`
}
