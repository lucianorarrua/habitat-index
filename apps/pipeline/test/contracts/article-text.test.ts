import { describe, expect, it } from "vitest";
import { articleText } from "../../src/incidents/index.ts";
import { publishedAtIn } from "../../src/publications/index.ts";
import { recorded } from "./fixtures.ts";

describe("a news page's readable text", () => {
  it("reads LT10's note, written outside any <article>, with its accents", () => {
    const text = articleText(recorded("lt10-note-515320.html").toString("utf8"), "Atacaron a tiros a dos hombres");

    expect(text).toContain("este martes por la tarde en Santo Tomé, más precisamente en Pasaje Mántaras al 2.100");
    expect(text).not.toMatch(/&\w+;/);
  });

  it("reads Humanews's short note and dates it by its page", () => {
    const html = recorded("humanews-note.html").toString("utf8");
    const text = articleText(html, null);

    expect(text).toMatch(/^Recuperaron el arbolito de Navidad robado en barrio El Pozo/);
    expect(text).toContain("al trabajo del personal policial de la Comisaría 25ª");
    expect(text.endsWith("celebrar la Navidad.")).toBe(true);
    expect(publishedAtIn(html)).toBe("2026-12-23T18:15:31.000Z");
  });

  it("reads the <article> that holds the headline, however short, not a longer teaser or notice", () => {
    const html = `<main><article><p>Un largo relato de un homicidio ocurrido en otra ciudad hace mucho tiempo.</p></article>
      <article><h1>Robo de una moto</h1><p>Robaron una moto en Mitre 100.</p></article>
      <h2>Boletín</h2><p>Suscribite al boletín para recibir todas las noticias del día en tu correo.</p></main>`;

    expect(articleText(html, null)).toBe("Robo de una moto\n\nRobaron una moto en Mitre 100.");
  });

  it.each([
    ["Aire", "aire-note-681099.html", "se registró en una empresa constructora", "tareas correspondientes en el lugar."],
    ["Uno", "uno-note-10299170.html", "Ocurrió durante la madrugada de este miércoles", "Policía de Investigaciones (PDI) Región I."],
    ["El Litoral", "ellitoral-note-1vf5QKoW3E.html", "quedó al descubierto durante la mañana en barrio Sur", "reconstruir cada movimiento de los responsables."],
  ])("reads %s's note, whole, from its <article>", (_, fixture, start, end) => {
    const text = articleText(recorded(fixture).toString("utf8"), null);

    expect(text).toMatch(/^(Robo|Robaron|Golpe) .*barrio Sur/i);
    expect(text).toContain(start);
    expect(text.endsWith(end)).toBe(true);
  });

  it("starts with El Litoral's kicker, which may be all that names the city", () => {
    const html = recorded("ellitoral-note-qJhWzRDpq7.html").toString("utf8");
    const headline = "Con inteligencia artificial y el sistema Lince, la PDI esclareció un robo y detuvo al sospechoso";

    expect(articleText(html, headline)).toMatch(new RegExp(`^En Rosario\\n\\n${headline}\\n\\nLa investigación .* calle Santa Fe al 2500`));
    expect(articleText(html.replace("En Rosario", ""), headline)).toMatch(new RegExp(`^${headline}\\n\\nLa investigación`));
  });

  it("takes no kicker from a teaser", () => {
    const html = `<article><h1>Robo</h1><p>Fue en Mitre 100.</p></article><div class="volanta-text">En Rosario</div><h2>Otra nota</h2>`;

    expect(articleText(html, null)).toBe("Robo\n\nFue en Mitre 100.");
  });

  it("reads the <article> that holds the paragraphs when the headline sits outside it, not a notice beside it", () => {
    const html = `<main><h1>Robo</h1><article><p>Robaron una moto en Mitre 100.</p></article><h2>Boletín</h2><p>Suscribite.</p></main>`;

    expect(articleText(html, null)).toBe("Robo\n\nRobaron una moto en Mitre 100.");
    expect(articleText(html.replace("<main><h1>Robo</h1>", "<h1>Robo</h1><main>"), null)).toBe("Robo\n\nRobaron una moto en Mitre 100.");
  });

  it("reads a note written straight into <main> under its <h1>, not the teaser <article>s beside it", () => {
    const html = `<main><h1>Robo</h1><p>Robaron una moto en Mitre 100.</p><p>No hubo heridos.</p><article><p>Otra nota.</p></article></main>`;

    expect(articleText(html, null)).toBe("Robo\n\nRobaron una moto en Mitre 100.\n\nNo hubo heridos.");
  });

  it("keeps the whole note when it embeds a teaser <article>", () => {
    const html = `<article><h1>Robo</h1><p>Fue en Mitre 100.</p><article><p>Otra nota.</p></article><p>No hubo heridos.</p></article>`;

    expect(articleText(html, null)).toBe("Robo\n\nFue en Mitre 100.\n\nNo hubo heridos.");
  });
});
