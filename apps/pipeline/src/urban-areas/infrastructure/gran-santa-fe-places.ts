import type { City, KnownPlace } from "../domain/urban-area.ts";

/**
 * What belongs to each city of Gran Santa Fe, under the names Publications use. The neighborhoods are those
 * OpenStreetMap draws in Santa Fe, plus those the stored Publications name (2026-12-24). A name that is also a town
 * elsewhere ("Abasto", "San Lorenzo", "Ciudadela") must be here, so that no Incident is dismissed for it.
 */
export const GRAN_SANTA_FE_CITIES: City[] = [
  {
    name: "Santa Fe",
    districts: [
      ...["Santa Fe de la Vera Cruz", "Santa Fe Capital", "Ciudad de Santa Fe"],
      // Districts of the coast and the islands.
      ...["Colastiné", "Colastiné Norte", "Colastiné Sur", "Alto Verde", "La Guardia", "La Boca", "La Costa", "Vuelta del Paraguayo"],
    ],
    neighborhoods: [
      ...["12 de Octubre", "Abasto", "Acería", "Altos de Noguera", "Altos de Nogueras", "Alvear", "General Alvear", "Arenales"],
      ...["Barranquitas", "Barranquitas Oeste", "Barranquitas Sur", "Pro Mejoras Barranquitas", "Belgrano", "General Belgrano", "Brigadier López"],
      ...["Cabaña Leiva", "Cabal", "Candioti", "Candioti Norte", "Candioti Sur", "Ceferino Namuncurá", "Centenario", "Centro", "Chalet"],
      ...["Ciudadela", "Ciudadela Norte", "Constituyentes", "Coronel Dorrego", "El Pozo", "El Triángulo", "Escalante", "Estanislao López"],
      ...["Facundo Quiroga", "Facundo Zuviría", "Favaloro", "René Favaloro", "Fomento 9 de Julio", "Guadalupe", "Guadalupe Este", "Guadalupe Noreste"],
      ...["Guadalupe Oeste", "Guadalupe Residencial", "Javier de la Rosa", "Juan de Garay", "Juventud del Norte", "La Esmeralda", "La Loma", "La Ranita"],
      ...["Las Delicias", "Las Flores", "Las Flores I", "Las Flores II", "Villa Las Flores", "Las Lomas", "Liceo Norte", "Los Ángeles", "Los Hornos"],
      ...["Los Naranjos", "Los Troncos", "Loyola", "Loyola Norte", "Loyola Sur", "Mariano Comas", "María Selva", "Villa María Selva", "Mayoraz", "Microcentro"],
      ...["Norte Unido", "Nueva Pompeya", "Nueva Santa Fe", "Nuevo Horizonte", "Pompeya", "Roma", "San Agustín", "San Agustín II", "San Jerónimo", "San José"],
      ...["San Lorenzo", "San Martín", "San Pantaleón", "Santa Lucía", "Santa Marta", "Santa Rita", "Santa Rosa de Lima", "Santo Domingo", "Sargento Cabral"],
      ...["Sarmiento", "Scarafía", "Schneider", "Siete Jefes", "Sur", "Barrio Sur", "Transporte", "Unión y Trabajo", "Varadero Sarsotti"],
      ...["Villa del Parque", "Villa Hipódromo", "Villa Oculta", "Villa Setúbal", "Villa Teresa", "Yapeyú", "Yapeyú Oeste"],
    ],
  },
  {
    name: "Santo Tomé",
    districts: [],
    neighborhoods: ["Adelina", "Adelina Centro", "Adelina Este", "Adelina Oeste", "Costa Azul", "El Chaparral", "Santo Tomás de Aquino", "Villa Luján", "Zaspe", "Zazpe"],
  },
];

/** Places of Gran Santa Fe that no geocoder finds, or finds elsewhere, each with where its point comes from. */
export const GRAN_SANTA_FE_PLACES: KnownPlace[] = [
  {
    // The notes put "Rosatti al 10200" in it; the point is that street's in OpenStreetMap, by the Mercado de Productores.
    kind: "neighborhood",
    names: ["Abasto"],
    city: "Santa Fe",
    point: { longitude: -60.7443169, latitude: -31.5616596 },
  },
  {
    // Not the René Favaloro neighborhood, 11 km away in the north: the notes call it a sector of Colastiné Norte,
    // which gives the point (OpenStreetMap).
    kind: "neighborhood",
    names: ["Favaloro"],
    city: "Santa Fe",
    within: "Colastiné",
    point: { longitude: -60.6049955, latitude: -31.6230417 },
  },
  {
    // OpenStreetMap's "Samco Santo Tomé" hospital.
    kind: "landmark",
    names: ["Samco"],
    city: "Santo Tomé",
    point: { longitude: -60.7777214, latitude: -31.6788087 },
  },
  {
    // Av. General Paz 7374, in Guadalupe (Georef).
    kind: "landmark",
    names: ["Comisaría 8ª", "Comisaría 8", "Comisaría 8va", "Comisaría Octava", "Seccional 8ª", "Seccional Octava"],
    city: "Santa Fe",
    point: { longitude: -60.675187152521545, latitude: -31.604250473122832 },
  },
  {
    // Av. Peñaloza 5300, on the corner of Diagonal Goyena (Georef).
    kind: "landmark",
    names: ["Imprenta Oficial"],
    city: "Santa Fe",
    point: { longitude: -60.7131399793696, latitude: -31.6159483959047 },
  },
  {
    // The bridge's end on the city's side (OpenStreetMap); the "Santa Fe" letters stand at its foot.
    kind: "landmark",
    names: ["Puente Colgante", "letras corpóreas"],
    city: "Santa Fe",
    point: { longitude: -60.6828477, latitude: -31.6397289 },
  },
];
