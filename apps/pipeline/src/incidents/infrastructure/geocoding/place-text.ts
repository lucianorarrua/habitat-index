/**
 * The place as the Publication words it, cleaned for a geocoder: no aside in parentheses or after a
 * comma ("Espora al 3500 (barbería)", "Urquiza al 3026, entre Crespo y Suipacha"), no leading "calle" before a name,
 * and "al" dropped before a door number ("Córdoba al 2200" is "Córdoba 2200").
 */
export function addressText(locationText: string): string {
  return locationText
    .replace(/\([^)]*\)/g, "")
    .split(",")[0]!
    // "calle 18" is a numbered street's name: only "calle" before a name is dropped.
    .replace(/^\s*calle\s+(?=\D)/i, "")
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

/** Compares place names ignoring case and accents: "Santo Tomé" and "SANTO TOME" are the same town. */
export const samePlaceName = (a: string, b: string) => normalize(a) === normalize(b);

const normalize = (name: string) =>
  name
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .trim();
