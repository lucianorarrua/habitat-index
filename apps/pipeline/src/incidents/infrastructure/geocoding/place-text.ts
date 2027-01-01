import { neighborhoodName, normalizePlaceName, samePlaceName } from "../../domain/locality.ts";

/**
 * Words that introduce a place without being part of its name, one after another: "esquina de", "en la intersección
 * de", "inmediaciones del cruce de". Without a "de", "del" or "entre", only before two streets: "Cruce Arenales 2300"
 * is a street's name.
 */
const LEAD_IN =
  /^\s*(?:en\s+)?(?:(?:(?:la|el|las|los)\s+)?(?:esquina|intersecci[oó]n|cruce|inmediaciones|cercan[ií]as|alrededores)\s+(?:(?:del?|entre)\s+|(?=.*\s[ye]\s)))+/i;

/** The article before "calle" or "avenida", at the start or in a corner's second street: "Las Heras" keeps its own. */
const STREET_ARTICLE = /(^\s*|\s[ye]\s+)(?:la|las)\s+(?=(?:calles?|avenidas?|av(?:da)?\.?)\s)/gi;

const MONTH = "(?:enero|febrero|marzo|abril|mayo|junio|julio|agosto|sep?tiembre|octubre|noviembre|diciembre)(?!\\p{L})";

/** A street's name that is a date: "25 de Mayo". */
const DATE = `\\d{1,2}\\s+de\\s+${MONTH}`;

/** A date's ordinal first day: "1ro de Mayo", "1° de Mayo", "Primero de Mayo". Geocoders only know "1 de Mayo". */
const FIRST_OF_MONTH = new RegExp(`(?<![\\p{L}\\d])(?:1\\s*\\.?\\s*(?:°|º|ro|er|ero)\\.?|primero)\\s+de\\s+(?=${MONTH})`, "giu");

/**
 * The "calle" before a street's name, at the start or in a corner's second street. "calle 18" is a numbered street's
 * name and keeps it; "calle 25 de Mayo" is named after a date, which Georef only knows without it.
 */
const CALLE = new RegExp(`(^\\s*|\\s[ye]\\s+)calle\\s+(?=[^\\d\\s]|${DATE})`, "giu");

/**
 * The "y" of the street López y Planes, which reads as the one between two streets: Georef finds nothing for "López y
 * Planes e Iturraspe", and the corner's first street would be "López". Geocoders know the street without it.
 */
const LOPEZ_Y_PLANES = /(?<!\p{L})(L[oó]pez)\s+y\s+(?=Planes(?!\p{L}))/giu;

const WAY = "calles?|avenidas?|av|avda|bulevar|boulevard|bv|pasaje|pje|diagonal|callej[oó]n|camino|ruta|autopista|r\\.?\\s?[np]";
const AREA = "barrio|b[°º]|ciudad|localidad|distrito|paraje|zona";

/** How a corner's second street may be given after a comma or another word: "en la esquina con", "a la altura de su intersección con". */
const NEAR = "(?:(?:a\\s+la\\s+altura|en\\s+(?:las\\s+)?inmediaciones|cerca|a\\s+(?:(?:pocos|unos)\\s+)?metros)\\s+del?|casi(?:\\s+en)?|en|y)\\s+";
const CROSSING_WITH = "(?:(?:la|el|su)\\s+)?(?:esquina|intersecci[oó]n|cruce)\\s+con\\s+";
/** After a comma it needs no more than that, nor the "con": "Ovidio Lagos, esquina Montevideo". */
const CORNER_WITH = new RegExp(
  `^([^,;]*[^,;\\s])(?:\\s*,\\s*(?:(?:${NEAR})?${CROSSING_WITH}|(?:casi\\s+)?esquina\\s+(?=(?-i:\\p{Lu})))|\\s+${NEAR}${CROSSING_WITH})([^,;]+)`,
  "iu",
);
const TWO_STREETS = /\s[ye]\s/i;
/** A number at the end that is a door's, not the name of a street or a road: "Rivadavia 2400", but neither "calle 18" nor "Ruta N° 1". */
const DOOR_NUMBER = /(?<!(?:calle|pasaje|pje\.?|diagonal|ruta|nacional|provincial|r\.?\s?[np]\.?|km)(?:\s+n\W*)?\s*)(?<![\d.])\d[\d.]*(?:\s+bis)?$/i;

/**
 * "X, en la esquina con Y" as the corner "X y Y", which a comma or the words between would cut to its first street. A
 * door number already says more, and a text with two streets is a corner by itself.
 */
function asCorner(locationText: string): string {
  const text = locationText.replace(/\([^)]*\)/g, "").replace(LOPEZ_Y_PLANES, "$1 ");
  const [match, first, second] = CORNER_WITH.exec(text) ?? [];
  if (!match || !first || !second || DOOR_NUMBER.test(first) || TWO_STREETS.test(first) || TWO_STREETS.test(second)) return locationText;
  return `${first} y ${second}${text.slice(match.length)}`;
}

const WAY_NAMED = `(?:${WAY})(?!\\p{L})\\.?\\s+\\S`;
/**
 * A street given by another near it: "Maipú casi Necochea", "4 de Enero, a la altura de Uruguay". The second has a kind of
 * way or is a name, in capitals or a date: "a la altura del 3200", "del kilómetro 3" and "de la casa bomba" are no street.
 */
const NEAR_STREET = new RegExp(
  `^([^,;]*?[^,;\\s])(?:\\s*,\\s*|\\s+)(?:casi\\s+(?:(?:en|esquina)\\s+)?|(?:casi\\s+)?a\\s+la\\s+altura\\s+de(?:\\s+|l\\s+(?=${WAY_NAMED})))` +
    `(?:(?:la|el)\\s+(?=${WAY_NAMED}))?((?:${WAY_NAMED}|(?-i:\\p{Lu})|${DATE})[^,;]*)`,
  "iu",
);
/** Places named in capitals, or before a street, that are not one: "Playa Norte", "río Coronda", "Ciclovía a la altura de calle Lavalle". */
const NO_STREET = new RegExp(
  `^(?:${AREA}|villa|manzana|kil[oó]metro|km|puente|playa|plaza|parque|club|estaci[oó]n|terminal|hospital|escuela|cementerio|ciclov[ií]a|r[ií]o|aguas|costa)(?!\\p{L})`,
  "iu",
);
/** Buildings, shops and landmarks named in capitals after a street: "Sanatorio Mendoza" is not the street Mendoza. */
const LANDMARK =
  /^(?:sanatorio|cl[ií]nica|centro|dispensario|iglesia|parroquia|capilla|bas[ií]lica|catedral|(?:sub)?comisar[ií]a|jefatura|c[aá]rcel|tribunales|municipalidad|casa|facultad|universidad|colegio|instituto|jard[ií]n|museo|teatro|biblioteca|(?:super|hiper)?mercado|shopping|carrefour|coto|ypf|shell|axion|puma|hotel|hip[oó]dromo|estadio|cancha|aut[oó]dromo|polideportivo|predio|complejo|vecinal|plazoleta|monumento|rotonda|peaje|aeropuerto|laguna|arroyo)(?!\p{L})/iu;
const NAMES_A_STREET = new RegExp(`(?-i:\\p{Lu})|\\d|(?<!\\p{L})(?:${WAY})(?!\\p{L})`, "iu");
const IS_WAY = new RegExp(`^${WAY_NAMED}`, "iu");
const HAS_ROAD = /(?<!\p{L})(?:(?:autopista|ruta|acceso\s+(?:norte|sur|este|oeste))(?!\p{L})|r\.?\s?[np]\.?(?=\s|\d))/iu;
/** Georef only knows Santa Fe's ring road by its name with no side: it finds "Circunvalación y Mendoza", but not "Circunvalación Oeste y Mendoza". */
const RING_ROAD_SIDE = /(circunvalaci[oó]n)\s+oeste(?!\p{L})/giu;

/**
 * "X casi Y" or "X, a la altura de Y" as the corner "X y Y", or null when it gives none: a door number anywhere says more,
 * and a road is no corner with a bare name, which is most often a town's: "Ruta 11, a la altura de Recreo". Nor is a street
 * with the Incident's own neighborhood, whose name may be a street's too.
 */
function nearCorner(locationText: string, neighborhood: string | null): string | null {
  const text = locationText.replace(/\([^)]*\)/g, "").replace(LOPEZ_Y_PLANES, "$1 ").replace(FIRST_OF_MONTH, "1 de ");
  const [match, first, second] = NEAR_STREET.exec(text) ?? [];
  if (!match || !first || !second || /\sal\s+\d/i.test(text)) return null;
  if (LANDMARK.test(second) || (neighborhood !== null && namesNeighborhood(second, neighborhood))) return null;
  if ([first, first.split(WITHIN)[0]!, second].some((street) => DOOR_NUMBER.test(street) || TWO_STREETS.test(street) || NO_STREET.test(street))) return null;
  if (!NAMES_A_STREET.test(first) || (HAS_ROAD.test(first) && !IS_WAY.test(second))) return null;
  return `${first} y ${second}`.replace(RING_ROAD_SIDE, "$1");
}

/**
 * The place as the Publication words it, cleaned for a geocoder: no words that only introduce it (see `LEAD_IN`), no
 * aside in parentheses or after a comma or a semicolon ("Espora al 3500 (barbería)", "Urquiza al 3026, entre Crespo y Suipacha"), no
 * leading "calle", "calles" or "avenidas" before a name (see `CALLE`), and "al" dropped before a door number ("Córdoba al 2200" is
 * "Córdoba 2200"), with no dot for the thousands ("al 2.100"), a date's first day as a number ("1ro de Mayo" is
 * "1 de Mayo"), López y Planes with no "y" (see `LOPEZ_Y_PLANES`), and a corner as its two streets (see `asCorner`).
 */
export function addressText(locationText: string): string {
  return cleaned(asCorner(locationText));
}

function cleaned(locationText: string): string {
  return locationText
    .replace(/\([^)]*\)/g, "")
    .split(/[,;]/)[0]!
    .replace(LEAD_IN, "")
    .replace(STREET_ARTICLE, "$1")
    .replace(FIRST_OF_MONTH, "1 de ")
    .replace(/^\s*(?:calles|avenidas)\s+/i, "")
    .replace(CALLE, "$1")
    .replace(LOPEZ_Y_PLANES, "$1 ")
    .replace(/\s+al\s+(\d+)/i, " $1")
    .replace(/\s(\d{1,2})\.(\d{3})$/, " $1$2")
    .replace(/\s{2,}/g, " ")
    .trim();
}

/** Where a street starts being named after a place that is not one: "Imprenta Oficial, sobre avenida Peñaloza". */
const STREET_WITHIN = new RegExp(
  `(?:inmediaciones|cercan[ií]as|esquina|intersecci[oó]n|cruce)\\s+(?:del?|entre)\\s+|(?:calles?|avenidas?|bulevar|bv\\.?|pasaje)\\s+(?:(?-i:\\p{Lu})|${DATE})`,
  "iu",
);

/**
 * The texts to ask a geocoder for a street, the best first: the whole place (see `addressText`), then the street it names after
 * something that is no street, as "complejo para eventos en inmediaciones de calle Las Baleares" does. For "X, en la
 * esquina con Y", the texts read without the corner go last (see `asCorner`): they give only one of its streets.
 */
export const streetTexts = (locationText: string): string[] => [
  ...new Set([...textsOf(asCorner(locationText), addressText), ...textsOf(locationText, cleaned)]),
];

/**
 * The texts to ask a geocoder that knows corners: first the corner that "X casi Y" gives (see `nearCorner`), then the
 * `streetTexts`, so that a corner it does not find is placed as if it had not been read.
 */
export const addressTexts = (locationText: string, neighborhood: string | null = null): string[] => {
  const streets = streetTexts(locationText);
  const corners = textsOf(nearCorner(locationText, neighborhood) ?? locationText, (text) => cleaned(nearCorner(text, neighborhood) ?? text));
  const plain = new Set(textsOf(locationText, cleaned));
  return [...new Set([...corners.filter((text) => !plain.has(text)), ...streets])];
};

function textsOf(locationText: string, read: (text: string) => string): string[] {
  const whole = read(locationText);
  const start = locationText.search(STREET_WITHIN);
  if (start <= 0 || /(?:\bentre|\s[ye])\s+(?:las?\s+)?$/i.test(locationText.slice(0, start))) return [whole];
  // "calle Las Baleares y el acceso a la autopista": the second is no street.
  const street = read(locationText.slice(start)).replace(/\s+y\s+(?:el|la)\s+(?=[a-z]).*$/, "");
  return street === "" || whole.includes(street) && whole.startsWith(street) ? [whole] : [whole, street];
}

/** A street and its door number, from an address text ("Javier de la Rosa 400"), or null when it has no number. */
export function streetAndNumber(text: string): { street: string; number: string } | null {
  const match = /^(.*\D)\s+(\d{1,5})$/.exec(text);
  return match ? { street: match[1]!.trim(), number: match[2]! } : null;
}

/** The first street of an intersection: "Bv. Gálvez y Rivadavia" and "Bv. Gálvez casi Rivadavia" give "Bv. Gálvez". */
export function firstStreet(text: string): string {
  return text.split(/\s+(?:e\/\s*|(?:y|e|casi|esquina|esq\.?|entre(?!\s+r[ií]os))\s+)/i)[0]!.trim();
}

/** The two streets of a corner, from an address text, or null when it states none, as "San Juan entre Salta y Junín": "Salta y Junín a metros de Mitre" gives Salta and Junín. */
export function cornerStreets(text: string): [string, string] | null {
  const [first, second, ...others] = text.split(/\s+(?:y|e|casi|esquina|esq\.?)\s+/i);
  if (!first || !second || others.length > 0 || /\sentre\s+(?!r[ií]os)/i.test(text)) return null;
  return [first, second.replace(/\s+(?:a|al|cerca|en|frente|hacia)\s.*$/, "")];
}

/** Words that say what kind of way it is, or only join others: they may differ or be missing in the same street. */
const IGNORED_WORDS = new Set(
  "calle calles avenida avenidas av avda avdas bulevar boulevard bv blvd bvar pasaje pasajes pje psje publico diagonal diag peatonal paseo camino callejon cjon numero nro en de del la las lo los el".split(" "),
);

/** Titles before a person's name, whole and abbreviated: "Gral. Paz" is "General Paz", and "López" is "General López". */
const TITLES = new Map(
  [
    "general gral grl",
    "doctor dr",
    "doctora dra",
    "monsenor mons",
    "ingeniero ing",
    "presbitero pbro",
    "padre",
    "fray",
    "intendente int",
    "gobernador gob gdor",
    "coronel cnel",
    "capitan cap",
    "teniente tte",
    "almirante alte almte",
    "presidente pte pdte",
    "sargento sgto",
    "comandante cte cmte",
    "brigadier brig",
    "profesor prof",
    "don",
    "obispo ob",
    "arzobispo arz",
    "cardenal card",
    "comisario crio",
  ].flatMap((title) => title.split(" ").map((spelling, _, [whole]) => [spelling, whole!])),
);

/** The words of a name without the titles, unless it has no other. */
function withoutTitles(words: string[]): string[] {
  const named = words.filter((word) => !TITLES.has(word));
  return named.length > 0 ? named : words;
}

const ABBREVIATIONS = new Map([
  ["sta", "santa"],
  ["sto", "santo"],
  ["ntra", "nuestra"],
  ["sra", "senora"],
  ["fco", "francisco"],
  ["vte", "vicente"],
  ["sgo", "santiago"],
  ["hnos", "hermanos"],
  ["nac", "nacional"],
  ["prov", "provincial"],
  ["rca", "republica"],
  ["reg", "regimiento"],
  ["rn", "ruta nacional"],
  ["rp", "ruta provincial"],
]);

/** Shared by so many names that it says nothing of which one it is: "Santa Marta" is not "Santa María". */
const SAINT_WORDS = new Set(["san", "santa", "santo"]);

/** What a road is called besides its number: "Ruta 11" has no other name. */
const ROAD_WORDS = new Set(["ruta", "nacional", "provincial", "autopista", "kilometro", "km"]);

const NUMBER_WORDS = new Map(
  "uno dos tres cuatro cinco seis siete ocho nueve diez once doce trece catorce quince dieciseis diecisiete dieciocho diecinueve veinte veintiuno veintidos veintitres veinticuatro veinticinco veintiseis veintisiete veintiocho veintinueve treinta"
    .split(" ")
    .map((word, index) => [word, String(index + 1)]),
);

/** Spells alike the letters that sound alike in Spanish: "Zaspe" and "Zazpe", "Casanelo" and "Cassanello". */
const bySound = (word: string) =>
  word
    .replace(/c(?=[ei])|z/g, "s")
    .replace(/v/g, "b")
    .replace(/y/g, "i")
    .replace(/(.)\1+/g, "$1");

/** Initials written as one word, "JJ Paso", unlike a road's "RN 11", a numeral as in "Paulo VI", or a text all in capitals. */
const JOINED_INITIALS = /(?<!\p{L})(?!R[NP]|[IVX]{2})\p{Lu}{2}(?!\p{L})(?=.*\p{Ll})/gu;

/** What tells a street from another: the words of its name and its numbers; and the titles it is given with. */
function streetName(text: string): { words: string[]; numbers: string[]; titles: string[] } {
  const plain = normalizePlaceName(text.replace(/\([^)]*\)/g, "").replace(FIRST_OF_MONTH, "1 de ").replace(JOINED_INITIALS, ""))
    // "R.N. 11" and "R. P. N° 1" are roads; "R. P. López" is a person.
    .replace(/\br\.\s*([np])\.?\s*(?=(?:n\W*)?\d)/g, "r$1 ")
    .replace(/[a-z]+/g, (word) => ABBREVIATIONS.get(word) ?? word);
  // An initial says too little to compare: "J. J. Paso" is "Juan José Paso".
  const tokens = (plain.match(/\d+|[a-z]{2,}/g) ?? []).map((token) => NUMBER_WORDS.get(token) ?? token);
  const isNumber = (token: string) => /^\d/.test(token);
  const words = tokens.filter((token) => !isNumber(token) && !IGNORED_WORDS.has(token));
  const numbers = tokens.filter(isNumber);
  // "La Rioja 2400" ends in a door number; "Pasaje 531" and "Ruta 168" are named by theirs.
  if (/\s\d{3,5}$/.test(plain) && words.some((word) => !ROAD_WORDS.has(word))) numbers.pop();
  return { words: withoutTitles(words).map(bySound), numbers, titles: words.flatMap((word) => TITLES.get(word) ?? []) };
}

/** Whether one word is the other with a letter more, which is not the first. A changed letter is another surname: "Alberti", "Alberdi". */
function oneLetterMore(a: string, b: string): boolean {
  const [short, long] = a.length <= b.length ? [a, b] : [b, a];
  if (long.length !== short.length + 1 || short[0] !== long[0]) return false;
  let start = 0;
  while (start < short.length && short[start] === long[start]) start++;
  return short.slice(start) === long.slice(start + 1);
}

/** Where a text goes on with a place it lies in or on: "Vivienda en Rivadavia", "Rivadavia 2400 en barrio Sur". */
const WITHIN = new RegExp(`\\s+(?:en|sobre)\\s+(?=(?-i:\\p{Lu})|\\d|(?:(?:el|la)\\s+)?(?:${WAY}|${AREA})(?!\\p{L}))`, "iu");
const IS_AREA = new RegExp(`^(?:(?:el|la)\\s+)?(?:${AREA})(?!\\p{L})`, "iu");
/** A kind of way, or a name with a number: "calle Vera", "Rivadavia 2400", "1 de Mayo". */
const IS_STREET = new RegExp(`(?<!\\p{L})(?:${WAY})(?!\\p{L})|^(?-i:\\p{Lu}).*\\d|^\\d`, "iu");

/** How a name may start in lower case: "san Martín", "nueve de Julio". */
const NAME_START = `(?:san|santa|santo|(?:${[...NUMBER_WORDS.keys()].join("|")})(?:\\s+de)?(?=\\s+\\p{Lu}))(?=\\s)`;
/** The words in lower case before a name: "pasillo de calle Vera Mujica". */
const BEFORE_NAME = new RegExp(`^(?:(?!${NAME_START})[^\\p{Lu}\\d\\s]+\\s+)+(?=\\p{Lu}|${NAME_START})`, "u");

/** The street within what a Publication says of the place; `areas` are the neighborhood and the locality it names apart. */
function streetWithin(text: string, areas: string[]): string {
  const parts = text.split(WITHIN);
  const places = parts.filter((part) => !IS_AREA.test(part) && !areas.some((area) => samePlaceName(area, part)));
  const named = places.filter((part) => /[\p{Lu}\d]/u.test(part));
  return (places.find((part) => IS_STREET.test(part)) ?? named.at(-1) ?? parts.at(-1)!).replace(BEFORE_NAME, "");
}

/** The shortest word that a letter more or less leaves recognizable by itself: "Tomás" is not "Tobas". */
const TYPO_LENGTH = 6;

/**
 * Whether the street a geocoder found is the one asked for. One name may be a part of the other ("Carranza" and "Adolfo
 * S. Carranza", or "cochera en Rivadavia"), with other accents, abbreviations, title or kind of way, or a letter
 * more or less, but its numbers never change: "1 de Mayo" is not "25 de Mayo".
 */
export function sameStreet(asked: string, found: string, areas: string[] = []): boolean {
  const wanted = streetName(streetWithin(asked, areas));
  const given = streetName(found);
  if ([...wanted.numbers].sort().join() !== [...given.numbers].sort().join()) return false;
  const [part, whole] = wanted.words.length <= given.words.length ? [wanted.words, given.words] : [given.words, wanted.words];
  if (part.length === 0) return whole.length === 0 && wanted.numbers.length > 0;
  const sharesAWord = part.some((word) => !SAINT_WORDS.has(word) && whole.includes(word));
  const sameWord = (a: string, b: string) =>
    a === b || ((sharesAWord || Math.min(a.length, b.length) >= TYPO_LENGTH) && oneLetterMore(a, b));
  return part.every((word) => whole.some((other) => sameWord(word, other)));
}

/**
 * Whether the street that a list gives has the name asked for: whole ("Zavalla" and "DR ZAVALLA"), only a part of it
 * ("Pedro Díaz Colodrero" and "COLODRERO"), or not at all. Stricter than `sameStreet`: only letters that sound alike may differ.
 */
export function streetMatch(asked: string, listed: string): "whole" | "part" | null {
  const wanted = streetName(asked);
  const given = streetName(listed);
  if ([...wanted.numbers].sort().join() !== [...given.numbers].sort().join()) return null;
  const [part, whole] = wanted.words.length <= given.words.length ? [wanted.words, given.words] : [given.words, wanted.words];
  if (part.length === 0) return whole.length === 0 && wanted.numbers.length > 0 ? "whole" : null;
  if (!part.every((word) => whole.includes(word)) || part.every((word) => SAINT_WORDS.has(word))) return null;
  return part.length === whole.length ? "whole" : "part";
}

/**
 * Whether a street that shares only a part of the name may be another person's, by what the text says and the street lacks.
 * Either it has a title that the text does not say: "Marcos Paz" is not "AV GRL PAZ", though "Díaz Colodrero" is
 * "COLODRERO". Or it has initials that are not those of the words it lacks, in their order: "Estanislao López" is not
 * "J P LOPEZ", though "Juan Pablo López" is.
 */
export function mayBeNamesake(asked: string, listed: string): boolean {
  const wanted = streetName(asked);
  const given = streetName(listed);
  const extra = wanted.words.filter((word) => !given.words.includes(word));
  if (extra.length === 0) return false;
  if (given.titles.some((title) => !wanted.titles.includes(title))) return true;
  // The "y" of "AV LOPEZ Y PLANES" joins two names.
  const initials: string[] = normalizePlaceName(listed).match(/(?<![a-z0-9])[a-xz](?![a-z0-9])/g) ?? [];
  if (initials.length === 0) return false;
  // As they are written, since "Cecilia" and "Santiago" start with the same sound.
  const missing = (normalizePlaceName(asked).match(/[a-z]{2,}/g) ?? []).filter((word) => extra.includes(bySound(ABBREVIATIONS.get(word) ?? word)));
  let next = 0;
  return missing.some((word) => {
    next = initials.indexOf(word[0]!, next) + 1;
    return next === 0;
  });
}

/** A street as a text names it, without its kind of way, and whether it is said to be a passage. */
export type AskedStreet = { name: string; isPassage: boolean };
export type ExactPlace = { street: AskedStreet; number: string } | { corner: [AskedStreet, AskedStreet] };

/** "calle 18" is a numbered street's name, which keeps it. */
const KIND_OF_WAY = new RegExp(`^(calles?|avenidas?|avda|av|bulevar|boulevard|bulevard|bvar|bv|peatonal|paseo|diagonal|pasaje|pje)(?!\\p{L})\\.?\\s+(?:del?\\s+)?(?=\\D|${DATE})`, "iu");
/** What a text says before a street's name, all in lower case: "hotel ubicado en la zona de Rivadavia". */
const BEFORE_STREET = new RegExp(`^(?:(?!(?:${WAY}|peatonal)(?!\\p{L}))\\p{Ll}+\\s+)+(?=\\p{Lu}|\\d|(?:${WAY}|peatonal)(?!\\p{L}))`, "u");
/** A name has nothing in lower case but its articles, its "de" and a month: "Lavalle con Candioti" is not one. */
const IS_NAME = new RegExp(`^(?:(?:\\p{Lu}|\\d)[\\p{L}\\d.°º]*|del?|la|las|los|el|y|(?:${MONTH}))(?:\\s+(?:(?:\\p{Lu}|\\d)[\\p{L}\\d.°º]*|del?|la|las|los|el|y|${MONTH}))*$`, "u");
/** How far the place is from the one named next, or where that one only helps to find it: nothing after it is the place. */
const AWAY = /(?<!\p{L})(?:cuadras?|\d+\s+metros|kil[oó]metros?|km|camino\s+a|entre)(?!\p{L})/iu;
/** Whether a text, or what it says before a name, gives a distance or a stretch: the place named only helps to find another one. */
export const isAway = (text: string) => AWAY.test(text);

/** A name's ordinal, which Georef writes as a number: "Primera Junta" and "1ra Junta" are its "1 JUNTA". */
const FIRST = /^(?:primer[oa]?|1\s*(?:ra|ro|er|°|º|ª)\.?)\s+(?=\p{Lu})/iu;

/** The street that a text names, after anything said before it, or null when what is left is no name. */
function askedStreet(text: string): AskedStreet | null {
  const before = BEFORE_STREET.exec(text)?.[0] ?? "";
  if (AWAY.test(before)) return null;
  const street = text.slice(before.length);
  const [kind = ""] = KIND_OF_WAY.exec(street) ?? [];
  const name = street.slice(kind.length).replace(FIRST, "1 ").trim();
  // "Comisaría 3" is no door of a street.
  return IS_NAME.test(name) && !LANDMARK.test(name) && !NO_STREET.test(name) ? { name, isPassage: /^(?:pasaje|pje)/i.test(kind) } : null;
}

/** Whether a part of a text is nothing but a name that may be a town's: "Rosario", but neither "Freyre 2150" nor "Plaza España". */
export const mayBeTown = (part: string) =>
  IS_NAME.test(part) && /^\p{Lu}/u.test(part) && !/\d/.test(part) && !TWO_STREETS.test(part) && ![KIND_OF_WAY, LANDMARK, NO_STREET].some((other) => other.test(part));

function exactPlace(text: string): ExactPlace | null {
  const door = streetAndNumber(text);
  if (door) {
    const street = askedStreet(door.street);
    return street && !TWO_STREETS.test(door.street) ? { street, number: door.number } : null;
  }
  const streets = cornerStreets(text.replace(RING_ROAD_SIDE, "$1"));
  const [one, other] = streets?.map(askedStreet) ?? [];
  return one && other ? { corner: [one, other] } : null;
}

/**
 * The doors and corners that a text gives, the best first: those of its `addressTexts` or, when they give none, those that
 * come after the name of a place, as in "Comisaría 3, Balcarce 1358" or "galería Macarena (San Martín al 2900)". What
 * comes after a distance is no address of the place: "a tres cuadras de la parroquia (Padre Genesio 1644)".
 */
export function exactPlaces(locationText: string, neighborhood: string | null): ExactPlace[] {
  const placesIn = (texts: string[]) => texts.flatMap((text) => exactPlace(text) ?? []);
  const direct = placesIn(addressTexts(locationText, neighborhood));
  if (direct.length > 0) return direct;
  const [place, ...parts] = locationText.split(/[,;()]/);
  if (AWAY.test(place!)) return [];
  return placesIn(parts.map((part) => cleaned(part.trim().replace(/^(?:en|sobre)\s+/i, ""))));
}

/** What a text says before a neighborhood's name: "vivienda en barrio Abasto", "zona del Triángulo". "zona norte" names none. */
const BEFORE_NEIGHBORHOOD = /^.*(?<!\p{L})(?:(?:barrio|sector|distrito|paraje)\s+|b\.?\s*[°º]\s*|zona\s+(?=del?\s)|en\s+(?=(?-i:\p{Lu})))/iu;

const ROMAN_NUMERALS = new Map([["i", "1"], ["ii", "2"], ["iii", "3"], ["iv", "4"], ["v", "5"]]);

/**
 * A neighborhood's name as it is compared: with no title, and its abbreviations and numbers written one way. It keeps its
 * article, without which "La Guardia" would be a hospital's "guardia".
 */
function neighborhoodKey(name: string): string {
  const plain = neighborhoodName(name).replace(/^del\s+/, "el ").replace(/^de\s+/, "");
  const words = (plain.match(/[a-z]+|\d+/g) ?? []).map((word) => NUMBER_WORDS.get(word) ?? ROMAN_NUMERALS.get(word) ?? ABBREVIATIONS.get(word) ?? word);
  return withoutTitles(words).join(" ");
}

/**
 * Whether the text names that very neighborhood, alone or as a part of it set off by a comma: "Club La Salle, Cabaña
 * Leiva". Unlike a street (see `sameStreet`), a part of the name is not enough, since it tells one neighborhood from the
 * next: "Barranquitas Oeste" is not "Barranquitas", nor is "Candioti" only "Candioti Norte".
 */
export function namesNeighborhood(text: string, name: string): boolean {
  const key = neighborhoodKey(name);
  return key !== "" && text.split(/[,;()]/).some((part) => [part, part.replace(BEFORE_NEIGHBORHOOD, "")].some((asked) => neighborhoodKey(asked) === key));
}

/** Whether the text names the neighborhood anywhere in it, not only as a whole part (see `namesNeighborhood`). */
export function mentionsNeighborhood(text: string, name: string): boolean {
  const key = neighborhoodKey(name);
  return key !== "" && ` ${neighborhoodKey(text)} `.includes(` ${key} `);
}
