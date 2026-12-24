import { describe, expect, it } from "vitest";
import { addressText, addressTexts } from "../src/incidents/infrastructure/geocoding/place-text.ts";

describe("the address a geocoder is asked for", () => {
  it.each([
    ["esquina de calles Lamadrid y Jujuy", "Lamadrid y Jujuy"],
    ["esquina de la calle Lamadrid y Jujuy", "Lamadrid y Jujuy"],
    ["esquina de la calle Lamadrid y la calle Jujuy", "Lamadrid y Jujuy"],
    ["intersección de las avenidas Freyre y Mendoza", "Freyre y Mendoza"],
    ["intersección de la avenida Freyre y Mendoza", "avenida Freyre y Mendoza"],
    ["intersección de la Av. Freyre y Mendoza", "Av. Freyre y Mendoza"],
    ["inmediaciones del cruce de Lamadrid y Jujuy", "Lamadrid y Jujuy"],
    ["en inmediaciones de la esquina de las calles Lamadrid y Jujuy", "Lamadrid y Jujuy"],
    ["Esquina Lamadrid y Jujuy", "Lamadrid y Jujuy"],
    ["esquina de Las Heras y Junín", "Las Heras y Junín"],
    ["Las Heras y Junín", "Las Heras y Junín"],
    ["calle Las Heras al 3200", "Las Heras 3200"],
    ["Cruce Arenales 2300", "Cruce Arenales 2300"],
    ["la calle 18", "calle 18"],
    ["Pasaje Mántaras al 2.100", "Pasaje Mántaras 2100"],
  ])("%j is asked as %j", (locationText, asked) => {
    expect(addressText(locationText)).toBe(asked);
  });
});

describe("the texts a geocoder is asked for, in order", () => {
  it.each([
    ["Imprenta Oficial, sobre avenida Peñaloza", ["Imprenta Oficial", "avenida Peñaloza"]],
    ["estación de servicio YPF de inmediaciones de las avenidas del Trabajo y Luján", ["estación de servicio YPF de inmediaciones de las avenidas del Trabajo y Luján", "del Trabajo y Luján"]],
    ["Bv. Gálvez y Rivadavia", ["Bv. Gálvez y Rivadavia"]],
    ["Urquiza al 3026, entre calles Crespo y Suipacha", ["Urquiza 3026"]],
    ["esquina de calles Lamadrid y Jujuy", ["Lamadrid y Jujuy"]],
    ["un galpón sobre calle sin nombre", ["un galpón sobre calle sin nombre"]],
    ["Lamadrid y calle Jujuy", ["Lamadrid y Jujuy"]],
  ])("%j", (locationText, asked) => {
    expect(addressTexts(locationText)).toEqual(asked);
  });
});
