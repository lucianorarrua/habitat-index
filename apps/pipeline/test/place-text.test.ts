import { describe, expect, it } from "vitest";
import { addressText, addressTexts, cornerStreets, firstStreet, namesNeighborhood, sameStreet } from "../src/incidents/infrastructure/geocoding/place-text.ts";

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
    ["López y Planes e Iturraspe", "López Planes e Iturraspe"],
    ["Bolivia y Avenida Lopez y Planes", "Bolivia y Avenida Lopez Planes"],
    ["avenida López y Planes al 4.700", "avenida López Planes 4700"],
    ["López y Planella", "López y Planella"],
    ["1ro de Mayo al 1600, entre General López y Monseñor Zaspe", "1 de Mayo 1600"],
    ["1ro. de Mayo al 1600", "1 de Mayo 1600"],
    ["1er de Mayo al 1600", "1 de Mayo 1600"],
    ["1° de Mayo al 1600", "1 de Mayo 1600"],
    ["1º de mayo al 1600", "1 de mayo 1600"],
    ["calle Primero de Mayo al 7800", "1 de Mayo 7800"],
    ["calle 1ro de Mayo al 1600", "1 de Mayo 1600"],
    ["General López y 1ro de Mayo", "General López y 1 de Mayo"],
    ["General López y calle 1° de Mayo", "General López y 1 de Mayo"],
    ["Primera Junta y Tucumán", "Primera Junta y Tucumán"],
    ["calle 25 de Mayo al 800", "25 de Mayo 800"],
    ["Calle 9 de julio al 2300", "9 de julio 2300"],
    ["inmediaciones de calle 25 de Mayo al 800", "25 de Mayo 800"],
    ["la calle 4 de Enero y Gorostiaga", "4 de Enero y Gorostiaga"],
    ["General López y calle 9 de Julio", "General López y 9 de Julio"],
    ["General López y la calle 9 de Julio", "General López y 9 de Julio"],
    // A numbered street is named so, also in a corner.
    ["calle 507 al 1700", "calle 507 1700"],
    ["calle  18", "calle 18"],
    ["calle 18 y calle 25", "calle 18 y calle 25"],
    // Wordings of a corner in stored notes.
    ["avenida López y Planes, en la esquina con calle Perú", "avenida López Planes y Perú"],
    ["Avenida López y Planes, a la altura de la intersección con calle Córdoba", "Avenida López Planes y Córdoba"],
    ["Av. Blas Parera, en la intersección con Millán Medina", "Av. Blas Parera y Millán Medina"],
    ["Avenida Freyre en la intersección con Santiago del Estero", "Avenida Freyre y Santiago del Estero"],
    ["Avenida 7 de Marzo y su intersección con calle Moreno", "Avenida 7 de Marzo y Moreno"],
    ["calle Chubut, a la altura del cruce con 25 de Mayo", "Chubut y 25 de Mayo"],
    ["Avenida Peñaloza, en las inmediaciones del cruce con calle Espora", "Avenida Peñaloza y Espora"],
    ["calle Salta, cerca de la esquina con avenida Gobernador Freyre, en cercanías del Hospital Cullen", "Salta y avenida Gobernador Freyre"],
    ["calle Obispo Gelabert, a metros de la esquina con Rivadavia", "Obispo Gelabert y Rivadavia"],
    ["Patricias Argentinas, esquina Trío Midachi", "Patricias Argentinas y Trío Midachi"],
    ["Ruta Provincial N.º 1, en la esquina con calle Vergara", "Ruta Provincial N.º 1 y Vergara"],
    ["calle 18, en la esquina con calle 35", "calle 18 y calle 35"],
    // A door number says more than the corner, a distance is no corner, and two streets are one already.
    ["Rivadavia al 2400, en la esquina con Salta", "Rivadavia 2400"],
    ["Rivadavia 2.400, en la esquina con Salta", "Rivadavia 2400"],
    ["Rivadavia 45, en la esquina con Salta", "Rivadavia 45"],
    ["avenida General Paz, unos metros al sur del cruce con calle Javier de la Rosa", "avenida General Paz"],
    ["Belgrano y Balcarce, cerca de la intersección con Ituzaingó", "Belgrano y Balcarce"],
    ["Hospital Italiano, esquina de Santiago del Estero y Zavalla", "Hospital Italiano"],
    ["Ayacucho al 200 (lugar del hecho); auto hallado en Colastiné Norte", "Ayacucho 200"],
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
    ["vivienda en calle 25 de Mayo al 800", ["vivienda en calle 25 de Mayo 800", "25 de Mayo 800"]],
    ["local, calle 9 de Julio al 2300", ["local", "9 de Julio 2300"]],
    ["depósito de calle 18", ["depósito de calle 18"]],
    ["Patricias Argentinas, en la esquina con calle Vergara", ["Patricias Argentinas y Vergara", "Patricias Argentinas", "Vergara"]],
    ["local, avenida Freyre, en la esquina con Suipacha", ["local", "avenida Freyre y Suipacha", "avenida Freyre"]],
  ])("%j", (locationText, asked) => {
    expect(addressTexts(locationText)).toEqual(asked);
  });
});

describe("the two streets of a corner", () => {
  it.each([
    ["López Planes e Iturraspe", ["López Planes", "Iturraspe"]],
    ["Peñaloza casi Derqui", ["Peñaloza", "Derqui"]],
    ["Salta y Junín a metros de Mitre", ["Salta", "Junín"]],
    ["San Juan entre Zeballos y Gobernador Freire", null],
    ["avenida Entre Ríos y Arenales", ["avenida Entre Ríos", "Arenales"]],
    ["Salta y Junín y Mitre", null],
    ["avenida López Planes", null],
  ])("of %j", (text, streets) => {
    expect(cornerStreets(text)).toEqual(streets);
  });
});

describe("the first street of a corner", () => {
  it.each([
    ["Bv. Gálvez y Rivadavia", "Bv. Gálvez"],
    ["Peñaloza casi Derqui", "Peñaloza"],
    ["San Juan entre Zeballos y Gobernador Freire", "San Juan"],
    ["San Juan esquina Salta", "San Juan"],
    ["San Martín e/ Salta y Junín", "San Martín"],
    ["avenida Entre Ríos y Arenales", "avenida Entre Ríos"],
  ])("of %j is %j", (text, street) => {
    expect(firstStreet(text)).toBe(street);
  });
});

// Unless noted, pairs of what was asked and what Photon answered on 2026-12-26.
describe("whether a street found is the one asked for", () => {
  it.each([
    ["Larguía", "Larguia"],
    ["General López", "Avenida General López"],
    ["Mitre", "Pasaje Mitre"],
    ["Carranza", "Adolfo S. Carranza"],
    ["Arijón", "Avenida Manuel Arijón"],
    ["Juan José Valle", "General Juan José Valle"],
    ["Francisco de Aroca", "Fray de Aroca"],
    ["avenida de los Quinteros", "Avenida Los Quinteros"],
    ["Monseñor Zazpe", "Monseñor Zaspe"],
    ["José Gollán", "Doctor Josue Gollan"],
    ["Edmundo J. Rosa", "Edmundo Rosas"],
    ["Vieiyes", "Pasaje Vieytes"],
    ["Pasaje 78 bis", "Pasaje 78 bis"],
    // The street within a longer text, and one asked with its door number.
    ["cochera en Rivadavia", "Bernardino Rivadavia"],
    ["a pie del Puente Colgante", "Puente Colgante (Ingeniero Marcial Candioti)"],
    ["La Rioja 2400", "La Rioja"],
    // Not recorded: the variations the issue lists.
    ["Av. Gral. Paz", "Avenida General Paz"],
    ["Bv. Gálvez", "Bulevar Gálvez"],
    ["Mons. Zaspe", "Monseñor Zaspe"],
    ["López", "Estanislao López"],
    ["J. J. Paso", "Juan José Paso"],
    ["1ro de Mayo", "1° de Mayo"],
    ["9 de Julio", "Nueve de Julio"],
    ["Ruta 11", "Ruta Nacional 11"],
    ["RN 11", "Ruta Nacional 11"],
    ["Ruta Prov. 1", "Ruta Provincial 1"],
    ["Sta. Rosa", "Santa Rosa"],
    ["Vivienda en Rivadavia", "Bernardino Rivadavia"],
    ["Vivienda en Rivadavia en barrio Sur", "Bernardino Rivadavia"],
    ["Rivadavia 2400 en barrio Sur", "Avenida Rivadavia"],
    ["Rivadavia en el barrio Sur", "Avenida Rivadavia"],
    ["1 de Mayo en Barrio Sur", "1 de Mayo"],
    ["Rivadavia en Barrio 12 de Octubre", "Avenida Rivadavia"],
    ["República de Siria", "RCA DE SIRIA"],
    ["Ruta 11 en Recreo", "Ruta Nacional 11"],
    ["san Martín", "Avenida San Martín"],
    ["pasillo de calle santa Rosa", "Santa Rosa"],
    ["nueve de Julio", "9 de Julio"],
    ["siete Jefes", "Avenida 7 Jefes"],
    ["a dos cuadras de Rivadavia", "Bernardino Rivadavia"],
    ["Ob. Gelabert", "Obispo Gelabert"],
    ["Card. Fasolino", "Cardenal Fasolino"],
    ["Arz. Fasolino", "Arzobispo Fasolino"],
    ["Crio. Pérez", "Comisario Pérez"],
    ["Vte. López", "Vicente López"],
    ["Hnos. Madeo", "Pasaje Hermanos Madeo"],
    ["Ntra. Sra. de Guadalupe", "Nuestra Señora de Guadalupe"],
    ["Sgo. del Estero", "Santiago del Estero"],
    ["JJ Paso", "Avenida Juan José Paso"],
    ["JB Alberdi", "Juan Bautista Alberdi"],
    ["R.N. 11", "Ruta Nacional 11"],
    ["R. P. N° 1", "Ruta Provincial 1"],
    ["Paulo VI", "PAULO VI"],
  ])("%j is %j", (asked, found) => {
    expect(sameStreet(asked, found)).toBe(true);
  });

  it.each([
    ["1ro de Mayo", "25 de Mayo"],
    ["Mayo", "25 de Mayo"],
    ["11 de Septiembre", "Avenida General López"],
    ["Pasaje Lasaga", "Pasaje Bariloche"],
    ["Pasaje Público", "Pasaje Fraga"],
    ["pasaje Público 163", "Pasaje Publico"],
    ["pensión de Lisboa", "Avenida José de San Martín"],
    ["San Juan", "San Lorenzo"],
    ["J. J. Paso 3600", "Pasaje J. M. Cullen"],
    ["a la vera de la Ruta 1", "1 de Mayo"],
    ["kilómetro 17", "Calle 17 y medio"],
    ["hotel ubicado en ruta provincial número 40", "Ruta Nacional 11 Juan de Garay"],
    // Not recorded from Photon: Georef answers the first so.
    ["Tomás", "Tobas"],
    ["Santa Marta", "Santa María"],
    ["Hernández", "Fernández"],
    ["Ruta Provincial 1", "Ruta Nacional 1"],
    ["Pasaje 78 bis", "Pasaje 78"],
    ["Calle 1", "Ruta 1"],
    ["Alberti", "Pasaje Alberdi bis"],
    ["Castelli", "Castello"],
    ["Pedro de Vega", "Pedro de Vera"],
    ["Rivadavia 2400 en barrio Sur", "Sur"],
    ["Ruta 11 en Recreo", "Recreo"],
    ["san Martín", "Martín Zapata"],
    ["santa Rosa", "Rosa Luxemburgo"],
    ["nueve de Julio", "Julio Roca"],
    ["R.N. 11", "Ruta Provincial 11"],
    ["Pío IX", "Pío XII"],
  ])("%j is not %j", (asked, found) => {
    expect(sameStreet(asked, found)).toBe(false);
  });

  it("leaves out the neighborhood or the locality the Publication names apart", () => {
    expect(sameStreet("Rivadavia en Recreo", "Rivadavia", ["Recreo"])).toBe(true);
    expect(sameStreet("Rivadavia en Recreo", "Recreo", ["Recreo"])).toBe(false);
    // Unless nothing else is a name: the city of Santa Fe has a street of its own name.
    expect(sameStreet("cochera en Santa Fe", "Santa Fe", ["Santa Fe"])).toBe(true);
  });
});

describe("whether a text names a neighborhood", () => {
  it.each([
    ["Roma", "Roma"],
    ["barrio Roma", "Roma"],
    ["B° Roma", "Roma"],
    ["Barrio Transporte", "Transporte"],
    ["vivienda en barrio Abasto", "Abasto"],
    ["Club La Salle, Cabaña Leiva", "Cabaña Leiva"],
    ["CABANA LEIVA", "Cabaña Leiva"],
    ["barrio Roma (zona oeste)", "Roma"],
    ["Alvear", "General Alvear"],
    ["Gral. Belgrano", "General Belgrano"],
    ["Sta. Rosa de Lima", "Santa Rosa de Lima"],
    ["7 Jefes", "Siete Jefes"],
    ["B°Abasto", "Abasto"],
    ["vivienda en Abasto", "Abasto"],
    ["zona del Triángulo", "El Triángulo"],
    ["Las Flores 2", "Las Flores II"],
    ["Liceo Zona Norte", "Liceo Zona Norte"],
    ["Pro-Mejoras Barrio Barranquitas", "Pro-Mejoras Barrio Barranquitas"],
  ])("%j names %j", (text, name) => {
    expect(namesNeighborhood(text, name)).toBe(true);
  });

  // The first ones are what Photon answered on 2026-12-26 and 2026-12-27.
  it.each([
    ["La Guardia", "La Boca"],
    ["Santa Lucía", "Santa Marta"],
    ["La Loma", "Santa Rosa de Lima"],
    ["Guadalupe Residencial", "Central Guadalupe"],
    ["Colastiné", "Colastiné Sur"],
    ["edificio de la exCasa Cuna", "San Ignacio de Loyola Sur"],
    ["galpones municipales detrás de la Estación Belgrano", "General Belgrano"],
    ["estadio Brigadier López, cancha de Colón", "Estanislao López"],
    ["Cárcel de Las Flores", "Piquete y Las Flores"],
    ["Candioti", "Candioti Norte"],
    ["Barranquitas Oeste", "Barranquitas"],
    ["Las Flores II", "Las Flores"],
    ["Las Flores II", "Las Flores I"],
    ["Santa Rita", "Santa Marta"],
    ["la guardia del Hospital Cullen", "La Guardia"],
    ["Hospital Cullen (guardia)", "La Guardia"],
    ["Hospital Cullen, Guardia", "La Guardia"],
    ["zona norte", "Liceo Zona Norte"],
    ["zona sur", "Barrio Sur"],
    ["Barranquitas", "Pro-Mejoras Barrio Barranquitas"],
    ["", "Roma"],
  ])("%j does not name %j", (text, name) => {
    expect(namesNeighborhood(text, name)).toBe(false);
  });
});
