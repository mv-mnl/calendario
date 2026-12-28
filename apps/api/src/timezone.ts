/** Acepta zonas IANA. Los desfases fijos ("-06:00") no: no describen el horario de verano. */
export function isTimeZone(value: string): boolean {
  if (/^[+-]/.test(value)) return false;
  try {
    new Intl.DateTimeFormat('en', { timeZone: value });
    return true;
  } catch {
    return false;
  }
}
