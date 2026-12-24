/**
 * Words that introduce a place without being part of its name, one after another: "esquina de", "en la intersección
 * de", "inmediaciones del cruce de". Without a "de", "del" or "entre", only before two streets: "Cruce Arenales 2300"
 * is a street's name.
 */
const LEAD_IN =
  /^\s*(?:en\s+)?(?:(?:(?:la|el|las|los)\s+)?(?:esquina|intersecci[oó]n|cruce|inmediaciones|cercan[ií]as|alrededores)\s+(?:(?:del?|entre)\s+|(?=.*\s[ye]\s)))+/i;

/** The article before "calle" or "avenida", at the start or in a corner's second street: "Las Heras" keeps its own. */
const STREET_ARTICLE = /(^\s*|\s[ye]\s+)(?:la|las)\s+(?=(?:calles?|avenidas?|av(?:da)?\.?)\s)/gi;

/**
 * The place as the Publication words it, cleaned for a geocoder: no words that only introduce it (see `LEAD_IN`), no
 * aside in parentheses or after a comma ("Espora al 3500 (barbería)", "Urquiza al 3026, entre Crespo y Suipacha"), no
 * leading "calle", "calles" or "avenidas" before a name, and "al" dropped before a door number ("Córdoba al 2200" is
 * "Córdoba 2200"), with no dot for the thousands ("al 2.100").
 */
export function addressText(locationText: string): string {
  return locationText
    .replace(/\([^)]*\)/g, "")
    .split(",")[0]!
    .replace(LEAD_IN, "")
    .replace(STREET_ARTICLE, "$1")
    .replace(/^\s*(?:calles|avenidas)\s+/i, "")
    // "calle 18" is a numbered street's name: only "calle" before a name is dropped.
    .replace(/^\s*calle\s+(?=\D)/i, "")
    .replace(/\s+(y|e)\s+calle\s+(?=\D)/i, " $1 ")
    .replace(/\s+al\s+(\d+)/i, " $1")
    .replace(/\s(\d{1,2})\.(\d{3})$/, " $1$2")
    .replace(/\s{2,}/g, " ")
    .trim();
}

/** Where a street starts being named after a place that is not one: "Imprenta Oficial, sobre avenida Peñaloza". */
const STREET_WITHIN = /(?:inmediaciones|cercan[ií]as|esquina|intersecci[oó]n|cruce)\s+(?:del?|entre)\s+|(?:calles?|avenidas?|bulevar|bv\.?|pasaje)\s+(?-i:\p{Lu})/iu;

/**
 * The texts to ask a geocoder for, the best first: the whole place (see `addressText`), then the street it names after
 * something that is no street, as "complejo para eventos en inmediaciones de calle Las Baleares" does.
 */
export function addressTexts(locationText: string): string[] {
  const whole = addressText(locationText);
  const start = locationText.search(STREET_WITHIN);
  if (start <= 0 || /(?:\bentre|\s[ye])\s+(?:las?\s+)?$/i.test(locationText.slice(0, start))) return [whole];
  // "calle Las Baleares y el acceso a la autopista": the second is no street.
  const street = addressText(locationText.slice(start)).replace(/\s+y\s+(?:el|la)\s+(?=[a-z]).*$/, "");
  return street === "" || whole.includes(street) && whole.startsWith(street) ? [whole] : [whole, street];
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
