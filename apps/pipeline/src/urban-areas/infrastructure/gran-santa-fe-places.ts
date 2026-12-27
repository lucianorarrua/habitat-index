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
    names: ["Favaloro", "Favaloro de Colastiné", "Favaloro de Colastiné Norte"],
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
  {
    // OpenStreetMap has it, but Photon answers La Boca, almost 8 km away.
    kind: "neighborhood",
    names: ["La Guardia"],
    city: "Santa Fe",
    point: { longitude: -60.6226848, latitude: -31.6415782 },
  },
  {
    // OpenStreetMap has it, but Photon answers its northern part, Pro Mejoras.
    kind: "neighborhood",
    names: ["Barranquitas"],
    city: "Santa Fe",
    point: { longitude: -60.7107321, latitude: -31.6268261 },
  },
  {
    // OpenStreetMap's "Solidaridad y Progreso San Lorenzo"; the addresses the notes put in it are around that point.
    kind: "neighborhood",
    names: ["San Lorenzo"],
    city: "Santa Fe",
    point: { longitude: -60.7296419, latitude: -31.6556947 },
  },
  {
    // OpenStreetMap's "Candioti Sud".
    kind: "neighborhood",
    names: ["Candioti Sur"],
    city: "Santa Fe",
    point: { longitude: -60.6938492, latitude: -31.641786 },
  },
  {
    // OpenStreetMap's "República Los Hornos".
    kind: "neighborhood",
    names: ["Los Hornos"],
    city: "Santa Fe",
    point: { longitude: -60.7058079, latitude: -31.6122952 },
  },
  {
    // OpenStreetMap's "Liceo Zona Norte".
    kind: "neighborhood",
    names: ["Liceo Norte"],
    city: "Santa Fe",
    point: { longitude: -60.7195296, latitude: -31.581491 },
  },
  {
    // The notes put "José Gollán al 10.100" in it (Georef).
    kind: "neighborhood",
    names: ["Nuevo Horizonte"],
    city: "Santa Fe",
    point: { longitude: -60.732536, latitude: -31.564677 },
  },
  {
    // Its parish, Santa Rita de Casia (OpenStreetMap), on Florencio Fernández, the street the notes put in it.
    kind: "neighborhood",
    names: ["Santa Rita"],
    city: "Santa Fe",
    point: { longitude: -60.7250185, latitude: -31.5763115 },
  },
  {
    // The notes put "Corrientes al 4100" in it (Georef).
    kind: "neighborhood",
    names: ["Santa Lucía"],
    city: "Santa Fe",
    point: { longitude: -60.728483, latitude: -31.650258 },
  },
  {
    // The notes put "Tacuarí al 8000" in it (Georef).
    kind: "neighborhood",
    names: ["Guadalupe Residencial"],
    city: "Santa Fe",
    point: { longitude: -60.673101, latitude: -31.598715 },
  },
  {
    // The notes put "Pedro Zenteno al 2100" and "Córdoba al 2200" in it, 150 m apart; the point is the first (Georef).
    kind: "neighborhood",
    names: ["El Triángulo", "Triángulo"],
    city: "Santa Fe",
    point: { longitude: -60.695165, latitude: -31.628515 },
  },
  {
    // OpenStreetMap's hospital, the new one. The notes also name the old one, elsewhere: "Viejo Hospital Iturraspe".
    kind: "landmark",
    names: ["Hospital Iturraspe", "Hospital José Bernardo Iturraspe"],
    city: "Santa Fe",
    except: ["viejo", "vieja", "antiguo", "antigua", "ex", "Pellegrini"],
    point: { longitude: -60.7277569, latitude: -31.5837318 },
  },
  {
    // OpenStreetMap's prison.
    kind: "landmark",
    names: ["Cárcel de Las Flores", "Cárcel Las Flores"],
    city: "Santa Fe",
    point: { longitude: -60.730459, latitude: -31.5798699 },
  },
  {
    // OpenStreetMap's "Parque del Sur Manuel Belgrano".
    kind: "landmark",
    names: ["Parque del Sur"],
    city: "Santa Fe",
    point: { longitude: -60.7087437, latitude: -31.6623824 },
  },
  {
    // Colón's stadium (OpenStreetMap).
    kind: "landmark",
    names: ["estadio Brigadier López", "cancha de Colón"],
    city: "Santa Fe",
    point: { longitude: -60.7252465, latitude: -31.6632166 },
  },
  {
    // The former railway station (OpenStreetMap), not the General Belgrano neighborhood.
    kind: "landmark",
    names: ["Estación Belgrano"],
    city: "Santa Fe",
    point: { longitude: -60.6870912, latitude: -31.6376037 },
  },
  {
    // San Juan 2388, as the notes say (Georef).
    kind: "landmark",
    names: ["Casa Cuna", "exCasa Cuna"],
    city: "Santa Fe",
    point: { longitude: -60.721102, latitude: -31.644414 },
  },
  {
    // In the Galería Rivadavia, La Rioja 2441, as the notes say (Georef).
    kind: "landmark",
    names: ["Turismo Oldani", "Oldani Turismo"],
    city: "Santa Fe",
    point: { longitude: -60.704792, latitude: -31.646006 },
  },
];
