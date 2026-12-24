/**
 * Words that introduce a place without being part of its name: "esquina de calles", "en la intersección de",
 * "inmediaciones de". Without a "de" or "entre", only before two streets: "Cruce Arenales 2300" is a street's name.
 */
const LEAD_IN =
  /^\s*(?:en\s+)?(?:(?:la|el|las|los)\s+)?(?:esquina|intersecci[oó]n|cruce|inmediaciones|cercan[ií]as|alrededores)\s+(?:(?:de|entre)\s+|(?=.*\s[ye]\s))(?:las\s+)?/i;

/**
 * The place as the Publication words it, cleaned for a geocoder: no words that only introduce it (see `LEAD_IN`), no aside in parentheses or after a
 * comma ("Espora al 3500 (barbería)", "Urquiza al 3026, entre Crespo y Suipacha"), no leading "calle" before a name,
 * and "al" dropped before a door number ("Córdoba al 2200" is "Córdoba 2200").
 */
export function addressText(locationText: string): string {
  return locationText
    .replace(/\([^)]*\)/g, "")
    .split(",")[0]!
    .replace(LEAD_IN, "")
    .replace(/^\s*calles\s+/i, "")
    // "calle 18" is a numbered street's name: only "calle" before a name is dropped.
    .replace(/^\s*calle\s+(?=\D)/i, "")
    .replace(/\s+(y|e)\s+calle\s+(?=\D)/i, " $1 ")
    .replace(/\s+al\s+(\d+)/i, " $1")
    .replace(/\s{2,}/g, " ")
    .trim();
}

/** A street and its door number, from an address text ("Javier de la Rosa 400"), or null when it has no number. */
export function streetAndNumber(text: string): { street: string; number: string } | null {
  const match = /^(.*\D)\s+(\d{1,5})$/.exec(text);
  return match ? { street: match[1]!.trim(), number: match[2]! } : null;
}

/** The first street of an intersection ("Bv. Gálvez y Rivadavia" gives "Bv. Gálvez"). */
export function firstStreet(text: string): string {
  return text.split(/\s+(?:y|e)\s+/i)[0]!.trim();
}
