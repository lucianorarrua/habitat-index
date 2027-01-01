import { describe, expect, it } from "vitest";
import { geocodersFor } from "../src/geocoders.ts";
import { locateWith, type LocationPrecision, sameTown } from "../src/incidents/index.ts";
import { GRAN_SANTA_FE } from "../src/urban-areas/index.ts";
import { recorded } from "./contracts/fixtures.ts";
import { fakeHttp, NO_SUCH_PLACE } from "./fake-http.ts";

/** Gran Santa Fe's geocoders, with Georef and Photon finding only what a test serves. */
const http = fakeHttp({ unserved: NO_SUCH_PLACE });
const GEOREF = "https://apis.datos.gob.ar/georef/api/direcciones";
http.serve(
  `${GEOREF}?${new URLSearchParams({ direccion: "Las Baleares", localidad_censal: "Santo Tomé", provincia: "Santa Fe", max: "1" })}`,
  recorded("georef-street-baleares.json"),
);
http.serve(
  `${GEOREF}?${new URLSearchParams({ direccion: "López Planes e Iturraspe", localidad_censal: "Santa Fe", provincia: "Santa Fe", max: "1" })}`,
  recorded("georef-lopez-y-planes-corner.json"),
);
const geocoders = geocodersFor(GRAN_SANTA_FE, { georef: http.client, photon: { http: http.client, baseUrl: "https://photon.test" } });
const locate = (locationText: string, precision: LocationPrecision, neighborhood: string | null = null, locality: string | null = "Santa Fe") =>
  locateWith(geocoders, { locationText, neighborhood, locality, precision });

describe("the places of Gran Santa Fe that notes name", () => {
  // The rounded points are those of the street, the hospital, the police station and the bridge on a map.
  it.each([
    ["vivienda en barrio Abasto", "neighborhood", "Abasto", "Santa Fe", [-60.744, -31.562]],
    ["parada de colectivos en barrio Abasto", "neighborhood", "Abasto", "Santa Fe", [-60.744, -31.562]],
    ["vivienda 122, barrio Favaloro de Colastiné", "neighborhood", "Favaloro", "Colastiné", [-60.605, -31.623]],
    ["casa 122 del barrio Favaloro, Colastiné", "address", "Favaloro", "Santa Fe", [-60.605, -31.623]],
    ["Samco de Santo Tomé", "neighborhood", null, "Santo Tomé", [-60.778, -31.679]],
    ["Comisaría 8ª", "neighborhood", null, "Santa Fe", [-60.675, -31.604]],
    ["letras corpóreas frente al Puente Colgante", "neighborhood", null, "Santa Fe", [-60.683, -31.64]],
    ["Imprenta Oficial, sobre avenida Peñaloza", "street", null, "Santa Fe", [-60.713, -31.616]],
    ["barrio La Guardia", "neighborhood", "La Guardia", "Santa Fe", [-60.623, -31.642]],
    ["vivienda", "neighborhood", null, "La Guardia", [-60.623, -31.642]],
    ["barrio Barranquitas", "neighborhood", "Barranquitas", "Santa Fe", [-60.711, -31.627]],
    ["barrio San Lorenzo", "neighborhood", "San Lorenzo", "Santa Fe", [-60.73, -31.656]],
    ["barrio Candioti Sur", "neighborhood", "Candioti Sur", "Santa Fe", [-60.694, -31.642]],
    ["barrio Los Hornos", "neighborhood", "Los Hornos", "Santa Fe", [-60.706, -31.612]],
    ["barrio Liceo Norte", "neighborhood", "Liceo Norte", "Santa Fe", [-60.72, -31.581]],
    ["barrio Nuevo Horizonte", "neighborhood", "Nuevo Horizonte", "Santa Fe", [-60.733, -31.565]],
    ["barrio Santa Rita", "neighborhood", "Santa Rita", "Santa Fe", [-60.725, -31.576]],
    ["una vivienda de barrio Santa Lucía", "neighborhood", "Santa Lucía", "Santa Fe", [-60.728, -31.65]],
    ["barrio Guadalupe Residencial", "neighborhood", "Guadalupe Residencial", "Santa Fe", [-60.673, -31.599]],
    ["zona del Triángulo", "neighborhood", null, "Santa Fe", [-60.695, -31.629]],
    ["zona de Terapia Intensiva del Hospital Iturraspe", "neighborhood", null, "Santa Fe", [-60.728, -31.584]],
    ["Cárcel de Las Flores", "neighborhood", null, "Santa Fe", [-60.73, -31.58]],
    ["CapiPlaza, Parque del Sur", "neighborhood", null, "Santa Fe", [-60.709, -31.662]],
    ["estadio Brigadier López, cancha de Colón", "neighborhood", null, "Santa Fe", [-60.725, -31.663]],
    ["galpones municipales detrás de la Estación Belgrano", "neighborhood", null, "Santa Fe", [-60.687, -31.638]],
    ["edificio de la exCasa Cuna", "neighborhood", null, "Santa Fe", [-60.721, -31.644]],
    ["vivienda en Abasto", "neighborhood", null, "Santa Fe", [-60.744, -31.562]],
    ["barrio Abasto de Santa Fe", "neighborhood", null, "Santa Fe", [-60.744, -31.562]],
    ["sector Favaloro de Colastiné Norte", "neighborhood", null, "Santa Fe", [-60.605, -31.623]],
    ["Turismo Oldani", "neighborhood", null, "Santa Fe", [-60.705, -31.646]],
    ["La Guardia, cerca de la ruta", "neighborhood", null, "Santa Fe", [-60.623, -31.642]],
    ["una vivienda, cerca de barrio Los Hornos", "neighborhood", "Barranquitas", "Santa Fe", [-60.711, -31.627]],
    ["barrio Barranquitas, a diez cuadras del Parque del Sur", "neighborhood", "Barranquitas", "Santa Fe", [-60.711, -31.627]],
    ["zona comercial cerca de la Comisaría 8ª", "neighborhood", "Guadalupe", "Santa Fe", [-60.675, -31.604]],
    ["Cárcel de Las Flores", "neighborhood", "Las Flores", "Santa Fe", [-60.73, -31.58]],
    ["Parque del Sur", "neighborhood", "Parque del Sur", "Santa Fe", [-60.709, -31.662]],
    ["en inmediaciones de la basílica de Guadalupe", "neighborhood", "Guadalupe", "Santa Fe", [-60.672, -31.604]],
    ["barrio Villa Hipódromo", "neighborhood", "Villa Hipódromo", "Santa Fe", [-60.718, -31.609]],
    ["barrio Sur", "neighborhood", "barrio Sur", "Santa Fe", [-60.716, -31.658]],
    ["bar La Amistad", "neighborhood", "Ciudadela", "Santa Fe", [-60.711, -31.618]],
    ["barrio Judicial", "neighborhood", "Judicial", "Santa Fe", [-60.671, -31.596]],
    ["barrio Judiciales", "neighborhood", "Judiciales", "Santa Fe", [-60.671, -31.596]],
    ["Club Social y Deportivo Los Canarios, barrio Los Troncos", "neighborhood", "Los Troncos", "Santa Fe", [-60.746, -31.579]],
    ["zona del Puerto de Santa Fe", "neighborhood", "Puerto", "Santa Fe", [-60.702, -31.65]],
    ["barrio Yapeyú", "neighborhood", "Yapeyú", "Santa Fe", [-60.74, -31.571]],
    ["manzana 9 del barrio Fonavi San Jerónimo", "neighborhood", "Fonavi San Jerónimo", "Santa Fe", [-60.728, -31.665]],
    ["cerca del Puente Negro de Villa Oculta", "neighborhood", "Villa Oculta", "Santa Fe", [-60.729, -31.634]],
    ["Centro de Salud del barrio Pompeya", "neighborhood", "Pompeya", "Santa Fe", [-60.704, -31.59]],
    ["barrio Punta Norte", "neighborhood", "Punta Norte", "Santa Fe", [-60.713, -31.569]],
    ["monoblocks del barrio Las Flores", "neighborhood", "Las Flores", "Santa Fe", [-60.718, -31.595]],
    ["barrio Loyola Sur", "neighborhood", "Loyola Sur", "Santa Fe", [-60.744, -31.575]],
    ["barrio Loyola Norte", "neighborhood", "Loyola Norte", "Santa Fe", [-60.746, -31.571]],
    ["barrio Loyola", "neighborhood", "Loyola", "Santa Fe", [-60.742, -31.573]],
    ["barrio María Selva", "neighborhood", "María Selva", "Santa Fe", [-60.69, -31.613]],
    ["barrio Villa María Selva", "neighborhood", "Villa María Selva", "Santa Fe", [-60.69, -31.613]],
    ["barrio Alfonso", "neighborhood", "Alfonso", "Santa Fe", [-60.725, -31.649]],
    ["barrio Las Lomas", "neighborhood", "Las Lomas", "Santa Fe", [-60.735, -31.596]],
    ["barrio Candioti", "neighborhood", "Candioti", "Santa Fe", [-60.694, -31.637]],
    ["barrio San Agustín II", "neighborhood", "San Agustín II", "Santa Fe", [-60.751, -31.568]],
    ["barrio San Agustín 2", "neighborhood", "San Agustín 2", "Santa Fe", [-60.751, -31.568]],
    ["vivienda en barrio Constituyentes", "neighborhood", "Constituyentes", "Santa Fe", [-60.71, -31.637]],
    ["country El Paso", "neighborhood", "El Paso", "Santo Tomé", [-60.765, -31.636]],
    ["Country Privado el Paso", "neighborhood", "Country El Paso", "Santo Tomé", [-60.765, -31.636]],
    ["barrio El Chaparral", "neighborhood", "El Chaparral", "Santo Tomé", [-60.766, -31.659]],
    ["Country La Tatenguita", "neighborhood", "Country La Tatenguita", "Santo Tomé", [-60.761, -31.628]],
    ["drugstore de la Terminal de Ómnibus", "neighborhood", null, "Santa Fe", [-60.7, -31.643]],
    ["terminal de Santa Fe", "neighborhood", null, "Santa Fe", [-60.7, -31.643]],
    ["Escuela 38", "neighborhood", null, "Santa Fe", [-60.676, -31.605]],
    ["Escuela N.º 38 “Brigadier Estanislao López”", "neighborhood", null, "Santa Fe", [-60.676, -31.605]],
    ["Unidad Penitenciaria N° 2 de Las Flores", "neighborhood", "Las Flores", "Santa Fe", [-60.73, -31.58]],
    ["Hospital Cullen, la guardia", "neighborhood", null, "Santa Fe", [-60.718, -31.649]],
    ["vereda del Viejo Hospital Iturraspe", "neighborhood", null, "Santa Fe", [-60.715, -31.633]],
    ["Fuente de los Biguás, plaza 25 de Mayo, frente a Casa de Gobierno", "neighborhood", null, "Santa Fe", [-60.711, -31.658]],
    ["inmediaciones del estadio de Colón", "neighborhood", null, "Santa Fe", [-60.725, -31.663]],
    ["zona del Club Unión", "neighborhood", null, "Santa Fe", [-60.716, -31.632]],
    ["domicilio cercano al Parque Garay", "neighborhood", "Parque Garay", "Santa Fe", [-60.72, -31.636]],
    ["zona del Faro, en la costanera santafesina", "neighborhood", null, "Santa Fe", [-60.678, -31.63]],
    ["Circunvalación Oeste, a la altura del rulo de Cilsa", "street", null, "Santa Fe", [-60.734, -31.665]],
    ["escuela N° 1.304 \"Paz, Pan y Trabajo\"", "neighborhood", null, "Santa Fe", [-60.712, -31.66]],
    ["Universidad Católica de Santa Fe", "neighborhood", null, "Santa Fe", [-60.672, -31.607]],
    ["zona del Puerto", "neighborhood", null, "Santa Fe", [-60.702, -31.65]],
    ["asentamiento Los Alisos", "neighborhood", "Los Alisos", "Santa Fe", [-60.658, -31.633]],
    ["barrio Santa Rita 2", "neighborhood", "Santa Rita 2", "Santa Fe", [-60.718, -31.569]],
    ["reunión en la Municipalidad de Santa Fe", "neighborhood", null, "Santa Fe", [-60.712, -31.65]],
    ["inmediaciones del Hospital Cullen", "neighborhood", null, "Santa Fe", [-60.718, -31.649]],
    ["Costanera Oeste, a metros del Puente Colgante", "neighborhood", null, "Santa Fe", [-60.683, -31.64]],
    ["Terminal de Ómnibus, calle Belgrano entre Eva Perón y Suipacha", "neighborhood", null, "Santa Fe", [-60.7, -31.643]],
    ["Hospital Italiano, Santa Fe", "neighborhood", null, "Santa Fe", [-60.717, -31.634]],
    ["zona del Puente Carretero (Alem)", "neighborhood", null, "Santa Fe", [-60.739, -31.665]],
    ["Inmediaciones del rulo de Cilsa, Circunvalación Oeste", "neighborhood", null, "Santa Fe", [-60.734, -31.665]],
    ["bajada del Puente Carretero, entre el ingreso a Varadero Sarsotti y el rulo de Cilsa", "neighborhood", null, "Santa Fe", [-60.739, -31.665]],
    ["Hospital Italiano, guardia", "neighborhood", null, "Santa Fe", [-60.717, -31.634]],
    ["Plaza España, Rivadavia al 2800", "neighborhood", null, "Santa Fe", [-60.702, -31.642]],
    // The bridge's end on the side of the city given.
    ["bajada del Puente Carretero", "neighborhood", null, "Santa Fe", [-60.739, -31.665]],
    ["Puente Carretero, del lado de Santo Tomé", "neighborhood", null, "Santo Tomé", [-60.753, -31.668]],
    ["zona de las Cinco Esquinas", "neighborhood", null, "Santo Tomé", [-60.764, -31.667]],
    ["escuela primaria N°140", "neighborhood", null, "Santo Tomé", [-60.774, -31.681]],
    ["Country El Pinar", "neighborhood", "Country El Pinar", "Santo Tomé", [-60.764, -31.621]],
    ["un comercio del barrio General Paz", "neighborhood", "General Paz", "Santo Tomé", [-60.759, -31.684]],
    // With no locality given, a name of Santa Fe alone, or said to be of Santa Fe.
    ["Terminal de Ómnibus", "neighborhood", null, null, [-60.7, -31.643]],
    ["Terminal de Ómnibus de Santa Fe", "neighborhood", null, null, [-60.7, -31.643]],
    ["Terminal de Ómnibus de la ciudad", "neighborhood", null, null, [-60.7, -31.643]],
    ["barrio Yapeyú", "neighborhood", "Yapeyú", null, [-60.74, -31.571]],
  ] as const)("%s is placed as a neighborhood", async (text, precision, neighborhood, locality, [longitude, latitude]) => {
    const { place } = await locate(text, precision, neighborhood, locality);

    expect(place?.precision).toBe("neighborhood");
    expect(place!.point.longitude).toBeCloseTo(longitude, 2);
    expect(place!.point.latitude).toBeCloseTo(latitude, 2);
  });

  it.each([
    ["Avenida López y Planes y Fray Cayetano Rodríguez", [-60.7135, -31.6188]],
    ["Fray Cayetano Rodríguez y López y Planes", [-60.7135, -31.6188]],
    ["Av. López y Planes y Av. Bulevard Pellegrini", [-60.7147, -31.633]],
    ["Instituto I.P.E.I., sede del Club Unión, avenida López y Planes y bulevar Pellegrini", [-60.7147, -31.633]],
    ["Avenida López y Planes y calle José Quintana", [-60.7135, -31.6198]],
    ["esquina de Av. López y Planes y Pedro Díaz Colodrero", [-60.7135, -31.6227]],
    ["concesionaria ubicada en avenida López y Planes y su intersección con Pedro Díaz Colodrero", [-60.7135, -31.6227]],
    ["López y Planes esquina José Quintana", [-60.7134, -31.6198]],
    ["avenida López y Planes, en la esquina con bulevar Pellegrini", [-60.7147, -31.633]],
    // Pellegrini is only a reference: the corner is Iturraspe's, which Georef finds.
    ["López y Planes e Iturraspe, cerca de bulevar Pellegrini", [-60.7137, -31.6265]],
  ] as const)("%s is placed as a corner", async (text, [longitude, latitude]) => {
    const { place } = await locate(text, "intersection");

    expect(place?.precision).toBe("intersection");
    expect(place!.point.longitude).toBeCloseTo(longitude, 3);
    expect(place!.point.latitude).toBeCloseTo(latitude, 3);
  });

  it.each([
    "López y Planes y Castelli, cerca de bulevar Pellegrini",
    "López y Planes y Castelli a metros de bulevar Pellegrini",
    "Castelli y San Martín, a cinco cuadras de López y Planes y bulevar Pellegrini",
    "López y Planes entre Pellegrini y Quintana",
  ])("does not take the listed corner that %j only mentions", async (text) => {
    expect((await locate(text, "intersection")).place).toBeNull();
  });

  it("does not take a corner mentioned as a reference when Georef has no answer", async () => {
    const text = "López y Planes e Iturraspe, cerca de bulevar Pellegrini";
    const none = fakeHttp({ unserved: NO_SUCH_PLACE });
    const down = { get: async () => Promise.reject(new Error("down")) };
    for (const client of [none.client, down]) {
      const asked = geocodersFor(GRAN_SANTA_FE, { georef: client, photon: { http: none.client, baseUrl: "https://photon.test" } });
      expect((await locateWith(asked, { locationText: text, neighborhood: null, locality: "Santa Fe", precision: "intersection" })).place).toBeNull();
    }
  });

  it("takes a listed corner before the street that Georef answers when it does not find the corner", async () => {
    const services = fakeHttp({ unserved: NO_SUCH_PLACE });
    services.serve(
      `${GEOREF}?${new URLSearchParams({ direccion: "Las Baleares", localidad_censal: "Santa Fe", provincia: "Santa Fe", max: "1" })}`,
      recorded("georef-street-baleares.json"),
    );
    const point = { longitude: -60.7, latitude: -31.6 };
    const places = [{ kind: "corner" as const, names: ["Pellegrini"], within: "Las Baleares", city: "Santa Fe", point }];
    const asked = geocodersFor({ ...GRAN_SANTA_FE, places }, { georef: services.client, photon: { http: services.client, baseUrl: "https://photon.test" } });
    const at = (locationText: string) => locateWith(asked, { locationText, neighborhood: null, locality: "Santa Fe", precision: "intersection" });

    expect(await at("Las Baleares, en la esquina con Pellegrini")).toMatchObject({ geocoder: "known-places", place: { precision: "intersection", point } });
    expect(await at("Las Baleares, en la esquina con Derqui")).toMatchObject({ geocoder: "georef", place: { precision: "street" } });
  });

  it("finds the street named after something that is no street", async () => {
    const place = await locate("complejo para eventos en inmediaciones de calle Las Baleares y el acceso a la autopista Santa Fe-Rosario", "intersection", null, "Santo Tomé");

    expect(place).toMatchObject({ geocoder: "georef", place: { precision: "street" } });
  });

  it.each([
    ["the Abasto of La Plata", "vivienda en Abasto", "Abasto", "Abasto, La Plata"],
    ["the Samco of another town", "Samco de Gálvez", null, "Gálvez"],
    ["a Favaloro with nothing of Colastiné", "barrio Favaloro", "Favaloro", "Santa Fe"],
    ["the Abasto of no named city", "vivienda en Abasto", "Abasto", "Abasto"],
    ["another police station", "Comisaría 18", null, "Santa Fe"],
    ["the emergency room of a hospital", "la guardia del Hospital Mira y López", null, "Santa Fe"],
    ["the emergency room, set off by a comma,", "Hospital Mira y López, la guardia", null, "Santa Fe"],
    ["the emergency room, at the start of the text,", "La guardia, Hospital Mira y López", null, "Santa Fe"],
    ["a neighborhood near the one given", "barrio Candioti Norte, cerca de barrio Barranquitas", "Candioti Norte", "Santa Fe"],
    ["a park near the neighborhood given", "barrio Candioti Norte, a diez cuadras del Parque del Sur", "Candioti Norte", "Santa Fe"],
    ["a park near the neighborhood given, with no comma,", "vivienda de Candioti Norte a diez cuadras del Parque del Sur", "barrio Candioti Norte", "Santa Fe"],
    ["a park near the neighborhood given, abbreviated,", "B° Gral. Alvear, cerca del Parque del Sur", "General Alvear", "Santa Fe"],
    ["the old Iturraspe hospital by its street", "Hospital Iturraspe de bulevar Pellegrini", null, "Santa Fe"],
    ["the old Iturraspe hospital's building", "antigua sede del Hospital Iturraspe", null, "Santa Fe"],
    ["the stadium, for the club's sports ground,", "predio 4 de Junio de Colón", null, "Santa Fe"],
    ["the club's stadium, for its hotel,", "Circunvalación Oeste, en una zona cercana al Hotel de Colón", null, "Santa Fe"],
    ["either end of a bridge", "Puente Carretero Santa Fe - Santo Tomé, zona de trabajo de la junta 24", null, null],
    ["the bridge, for a stretch of the road to it,", "RN168, antes de llegar al Puente Oroño, a la salida de un boliche", null, "Santa Fe"],
    ["a hospital, for a place twenty blocks away,", "a veinte cuadras del Hospital Cullen", null, "Santa Fe"],
    ["a bridge, for the road between it and a shop,", "Ruta 168, entre el Puente Oroño y ChangoMás", null, "Santa Fe"],
    ["the barrio behind a hospital", "barrio ubicado detrás del hospital Sayago", null, "Santa Fe"],
    ["either of two places far apart", "persecución del Hospital Cullen al Hospital Iturraspe", null, "Santa Fe"],
    ["either of two places five blocks apart", "frente a la sede de Cilsa, en la bajada del puente carretero", null, "Santa Fe"],
    ["a neighborhood, for a place ten blocks away,", "a diez cuadras de barrio Barranquitas", null, "Santa Fe"],
    ["the Plaza España of another town", "Plaza España, Rosario", null, null],
    ["the Plaza España of another town, with Santa Fe as the locality,", "Plaza España, Rosario", null, "Santa Fe"],
    ["the Italian hospital of another town", "Hospital Italiano, Buenos Aires", null, null],
    ["the Plaza de Mayo of Buenos Aires", "Plaza de Mayo", null, null],
    ["the government house of no named town", "Casa de Gobierno", null, null],
    ["the town hall of no named town", "Palacio Municipal", null, null],
    ["the theater of no named town", "Teatro Municipal", null, null],
    ["the Plaza San Martín of no named town", "Plaza San Martín", null, null],
    ["the cemetery of no named town", "Cementerio Municipal", null, null],
    ["the bus terminal of a town after a comma", "Terminal de Ómnibus, Rosario", null, null],
    ["the bus terminal of the area's other city after a comma", "Terminal de Ómnibus, Santo Tomé", null, "Santa Fe"],
    ["barrios behind a hospital", "barrios ubicados detrás del hospital Sayago", null, "Santa Fe"],
    ["the school of another town", "escuela primaria N°140", null, "Santa Fe"],
    ["the El Pinar of no city of the area", "El Pinar", "El Pinar", "Paraná"],
    ["La Vieja Tablada, for the new one,", "Barrio La Nueva Tablada", "La Nueva Tablada", "Santa Fe"],
    ["a part of a neighborhood", "barrio Barranquitas Oeste", "Barranquitas Oeste", "Santa Fe"],
    ["the San Lorenzo of no named city", "barrio San Lorenzo", "San Lorenzo", "San Lorenzo"],
    ["the Loyola of Santo Tomé", "barrio Loyola", "Loyola", "Santo Tomé"],
    ["the Las Flores of Rosario", "barrio Las Flores", "Las Flores", "Rosario"],
    ["the El Paso of no city of the area", "barrio El Paso", "El Paso", "Santa Fe"],
    ["the south of the city", "zona sur de la ciudad", null, "Santa Fe"],
    ["the way to the bus terminal", "a seis cuadras de su hogar, camino a la Terminal de Ómnibus", null, "Santa Fe"],
    ["the bus terminal of another town", "Terminal de Ómnibus", null, "Rosario"],
    ["the bus terminal of a town the text names", "Terminal de Ómnibus de Rosario", null, null],
    ["the bus terminal of the area's other city", "Terminal de Ómnibus de Santo Tomé", null, null],
    ["the bus terminal of the area's other city, with Santa Fe as the locality,", "Terminal de Ómnibus de Santo Tomé", null, "Santa Fe"],
    ["the bus terminal of a town worded as a city", "terminal de ómnibus de la ciudad de Esperanza", null, null],
    ["a Loyola with no locality given, which may be of either city,", "barrio Loyola, Santo Tomé", "Loyola", null],
    ["another school", "Escuela 809 Brigadier Estanislao López", null, "Santa Fe"],
    // Two neighborhoods, more than 8 km apart: by route 168 and in the north.
    ["either Nueva Esperanza", "barrio Nueva Esperanza", "Nueva Esperanza", "Santa Fe"],
    ["a corner of another town", "López y Planes y bulevar Pellegrini", null, "Santo Tomé"],
    ["a corner of only one of those streets", "bulevar Pellegrini y San Jerónimo", null, "Santa Fe"],
  ])("does not take %s for one of them", async (_, text, neighborhood, locality) => {
    expect((await locate(text, "neighborhood", neighborhood, locality)).place).toBeNull();
  });
});

describe("whether two localities are one town", () => {
  it.each([
    ["Colastiné", "Santa Fe", true],
    ["COLASTINE", "Alto Verde", true],
    ["Santo Tomé, Santa Fe", "Santo Tomé", true],
    ["Santo Tomé", "Santa Fe", false],
    ["Santo Tomé, Corrientes", "Santo Tomé", false],
    ["Recreo", "Santa Fe", false],
    ["Abasto, La Plata", "Santa Fe", false],
    // A neighborhood of each city.
    ["Loyola", "Santa Fe", true],
    ["Loyola", "Santo Tomé", true],
    ["Loyola", "Recreo", false],
    ["Loyola, Santo Tomé", "Santo Tomé", true],
    ["Loyola, Santo Tomé", "Santa Fe", false],
    ["El Paso", "Santo Tomé", true],
    ["El Paso", "Santa Fe", false],
  ])("%s and %s: %s", (a, b, expected) => {
    expect(sameTown(GRAN_SANTA_FE.cities, a, b)).toBe(expected);
    expect(sameTown(GRAN_SANTA_FE.cities, b, a)).toBe(expected);
  });
});
