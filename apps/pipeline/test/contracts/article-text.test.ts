import { describe, expect, it } from "vitest";
import { articleText } from "../../src/incidents/index.ts";
import { recorded } from "./fixtures.ts";

describe("a news page's readable text", () => {
  it("reads LT10's note, written outside any <article>, with its accents", () => {
    const text = articleText(recorded("lt10-note-515320.html").toString("utf8"), "Atacaron a tiros a dos hombres");

    expect(text).toContain("este martes por la tarde en Santo Tomé, más precisamente en Pasaje Mántaras al 2.100");
    expect(text).not.toMatch(/&\w+;/);
  });

  it("reads the <article> that holds the headline, however short, not a longer teaser or notice", () => {
    const html = `<main><article><p>Un largo relato de un homicidio ocurrido en otra ciudad hace mucho tiempo.</p></article>
      <article><h1>Robo de una moto</h1><p>Robaron una moto en Mitre 100.</p></article>
      <h2>Boletín</h2><p>Suscribite al boletín para recibir todas las noticias del día en tu correo.</p></main>`;

    expect(articleText(html, null)).toBe("Robo de una moto\n\nRobaron una moto en Mitre 100.");
  });

  it("keeps the whole note when it embeds a teaser <article>", () => {
    const html = `<article><h1>Robo</h1><p>Fue en Mitre 100.</p><article><p>Otra nota.</p></article><p>No hubo heridos.</p></article>`;

    expect(articleText(html, null)).toBe("Robo\n\nFue en Mitre 100.\n\nNo hubo heridos.");
  });
});
