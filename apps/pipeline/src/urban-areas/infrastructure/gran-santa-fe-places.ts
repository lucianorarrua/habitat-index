import type { City, KnownPlace } from "../domain/urban-area.ts";

/**
 * What belongs to each city of Gran Santa Fe, under the names Publications use. The neighborhoods are those
 * OpenStreetMap draws in Santa Fe, plus those the stored Publications name (2026-12-30). A name that is also a town
 * elsewhere ("Abasto", "San Lorenzo", "Ciudadela") must be here, so that no Incident is dismissed for it. One of both
 * cities ("Loyola") goes in both.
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
      ...["12 de Octubre", "Abasto", "Acería", "Alfonso", "Altos de Noguera", "Altos de Nogueras", "Alvear", "General Alvear", "Arenales"],
      ...["Barranquitas", "Barranquitas Oeste", "Barranquitas Sur", "Pro Mejoras Barranquitas", "Belgrano", "General Belgrano", "Brigadier López"],
      ...["Cabaña Leiva", "Cabal", "Candioti", "Candioti Norte", "Candioti Sur", "Ceferino Namuncurá", "Centenario", "Centro", "Chalet"],
      ...["Ciudadela", "Ciudadela Norte", "Constituyentes", "Coronel Dorrego", "El Pozo", "El Triángulo", "Escalante", "Estanislao López"],
      ...["Facundo Quiroga", "Facundo Zuviría", "Favaloro", "René Favaloro", "Fomento 9 de Julio", "Fonavi San Jerónimo", "Guadalupe", "Guadalupe Este", "Guadalupe Noreste"],
      ...["Guadalupe Oeste", "Guadalupe Residencial", "Javier de la Rosa", "Juan de Garay", "Judicial", "Judiciales", "Juventud del Norte", "La Esmeralda", "La Loma"],
      ...["La Nueva Tablada", "La Ranita", "Las Delicias", "Las Flores", "Las Flores I", "Las Flores II", "Villa Las Flores", "Las Lomas", "Liceo Norte", "Los Ángeles", "Los Hornos"],
      ...["Los Naranjos", "Los Troncos", "Loyola", "Loyola Norte", "Loyola Sur", "Mariano Comas", "María Selva", "Villa María Selva", "Mayoraz", "Microcentro"],
      ...["Norte Unido", "Nueva Esperanza", "Nueva Pompeya", "Nueva Santa Fe", "Nuevo Horizonte", "Pompeya", "Puerto", "Punta Norte", "Roma", "San Agustín", "San Agustín II", "San Jerónimo", "San José"],
      ...["San Lorenzo", "San Martín", "San Pantaleón", "Santa Lucía", "Santa Marta", "Santa Rita", "Santa Rosa de Lima", "Santo Domingo", "Sargento Cabral"],
      ...["Sarmiento", "Scarafía", "Schneider", "Siete Jefes", "Sur", "Barrio Sur", "Transporte", "Unión y Trabajo", "Varadero Sarsotti"],
      ...["Villa del Parque", "Villa Hipódromo", "Villa Oculta", "Villa Setúbal", "Villa Teresa", "Yapeyú", "Yapeyú Oeste"],
    ],
  },
  {
    name: "Santo Tomé",
    districts: [],
    neighborhoods: [
      ...["Adelina", "Adelina Centro", "Adelina Este", "Adelina Oeste", "Centro", "Chaparral", "Costa Azul", "El Chaparral", "El Paso", "La Tatenguita"],
      ...["Loyola", "San Martín", "Santo Tomás de Aquino", "Sargento Cabral", "Sarmiento", "Villa Luján", "Zaspe", "Zazpe"],
    ],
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
    // OpenStreetMap's prison, the province's Unidad Penitenciaria N° 2.
    kind: "landmark",
    names: ["Cárcel de Las Flores", "Cárcel Las Flores", "Unidad Penitenciaria N° 2 de Las Flores"],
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
  {
    // Its basilica (OpenStreetMap), amid the Guadalupes that OpenStreetMap draws: Central, Este, Oeste and Noreste, where
    // 46 of the 51 addresses that the notes put in it lie.
    kind: "neighborhood",
    names: ["Guadalupe"],
    city: "Santa Fe",
    point: { longitude: -60.6719007, latitude: -31.6042667 },
  },
  {
    // The notes put "Pasaje Santa Fe al 6000" in it (Georef).
    kind: "neighborhood",
    names: ["Villa Hipódromo"],
    city: "Santa Fe",
    point: { longitude: -60.7177992, latitude: -31.6085452 },
  },
  {
    // OpenStreetMap's "Pedro Candioti Sud", where 105 of the 113 addresses the notes put in it lie.
    kind: "neighborhood",
    names: ["Barrio Sur"],
    city: "Santa Fe",
    point: { longitude: -60.7161835, latitude: -31.657696 },
  },
  {
    // The notes put "Gobernador Freyre al 5100" in it (Georef). Ciudadela Norte, 1.3 km away, is another one.
    kind: "neighborhood",
    names: ["Ciudadela"],
    city: "Santa Fe",
    point: { longitude: -60.7107033, latitude: -31.618433 },
  },
  {
    // The notes put "Pasaje Judicial y Piedras" in it (Georef).
    kind: "neighborhood",
    names: ["Judicial", "Judiciales"],
    city: "Santa Fe",
    point: { longitude: -60.671291, latitude: -31.5961677 },
  },
  {
    // The notes put "Manuel Ruiz al 8300" in it (Georef).
    kind: "neighborhood",
    names: ["Los Troncos"],
    city: "Santa Fe",
    point: { longitude: -60.7458033, latitude: -31.5787502 },
  },
  {
    // Its mall, La Ribera (OpenStreetMap), at the Dique 1: the part of the port with homes and shops, which the notes mean.
    kind: "neighborhood",
    names: ["Puerto"],
    city: "Santa Fe",
    point: { longitude: -60.7015072, latitude: -31.6502054 },
  },
  {
    // The notes put "Neuquén y 12 de Octubre" in it (Georef). OpenStreetMap only has Yapeyú Oeste, another one.
    kind: "neighborhood",
    names: ["Yapeyú"],
    city: "Santa Fe",
    point: { longitude: -60.739948, latitude: -31.5709923 },
  },
  {
    // OpenStreetMap's "San Gerónimo"; the corners the notes put in it are around that point.
    kind: "neighborhood",
    names: ["Fonavi San Jerónimo"],
    city: "Santa Fe",
    point: { longitude: -60.727516, latitude: -31.6648349 },
  },
  {
    // OpenStreetMap has it, but Photon answers Villa Las Flores, more than 4 km away.
    kind: "neighborhood",
    names: ["Villa Oculta"],
    city: "Santa Fe",
    point: { longitude: -60.7291393, latitude: -31.633929 },
  },
  {
    // OpenStreetMap's "Nueva Pompeya": the addresses the notes put in one and in the other lie around the same point.
    kind: "neighborhood",
    names: ["Pompeya"],
    city: "Santa Fe",
    point: { longitude: -60.7044135, latitude: -31.5902198 },
  },
  {
    // Approximate: of the 7 addresses and corners the notes put in it (Georef), "Doldán y Azopardo", the point, and two more
    // lie within 250 m, and the other 4 at about 1.3, 1.5, 2.4 and 5.7 km.
    kind: "neighborhood",
    names: ["Punta Norte"],
    city: "Santa Fe",
    point: { longitude: -60.7129193, latitude: -31.5689995 },
  },
  {
    // The notes put "Padre Genesio 4500" in it (Georef), between OpenStreetMap's Las Flores II and Villa Las Flores.
    kind: "neighborhood",
    names: ["Las Flores"],
    city: "Santa Fe",
    point: { longitude: -60.7175398, latitude: -31.5946447 },
  },
  {
    // In OpenStreetMap's "San Ignacio de Loyola Sur"; the notes put "Furlong y Leumann" in it (Georef).
    kind: "neighborhood",
    names: ["Loyola Sur"],
    city: "Santa Fe",
    point: { longitude: -60.7439316, latitude: -31.5745405 },
  },
  {
    // OpenStreetMap's "San Ignacio de Loyola Norte".
    kind: "neighborhood",
    names: ["Loyola Norte"],
    city: "Santa Fe",
    point: { longitude: -60.7458814, latitude: -31.5708341 },
  },
  {
    // The notes put "Alfonsina Storni 6727" in it (Georef), between Loyola Norte and Loyola Sur. Santo Tomé has another one.
    kind: "neighborhood",
    names: ["Loyola"],
    city: "Santa Fe",
    point: { longitude: -60.7418617, latitude: -31.5731338 },
  },
  {
    // The notes put "Gorostiaga al 2000" in it (Georef), near the Villa María Selva club (OpenStreetMap).
    kind: "neighborhood",
    names: ["María Selva", "Villa María Selva"],
    city: "Santa Fe",
    point: { longitude: -60.689561, latitude: -31.6132822 },
  },
  {
    // The notes put "Juan de Garay al 3900" in it (Georef).
    kind: "neighborhood",
    names: ["Alfonso"],
    city: "Santa Fe",
    point: { longitude: -60.7253821, latitude: -31.6494053 },
  },
  {
    // The notes put "Menchaca y Boneo" in it (Georef), in OpenStreetMap's "Las Lomitas".
    kind: "neighborhood",
    names: ["Las Lomas"],
    city: "Santa Fe",
    point: { longitude: -60.7349325, latitude: -31.596309 },
  },
  {
    // The notes put "Necochea al 3500" in it (Georef), by the bulevar Gálvez, between Candioti Norte and Candioti Sur.
    kind: "neighborhood",
    names: ["Candioti"],
    city: "Santa Fe",
    point: { longitude: -60.6943662, latitude: -31.6373579 },
  },
  {
    // The notes put "Ceferino Namuncurá al 7200" in it (Georef).
    kind: "neighborhood",
    names: ["San Agustín II"],
    city: "Santa Fe",
    point: { longitude: -60.7507505, latitude: -31.5677367 },
  },
  {
    // Its square, Plaza Los Constituyentes (OpenStreetMap).
    kind: "neighborhood",
    names: ["Constituyentes"],
    city: "Santa Fe",
    point: { longitude: -60.7099762, latitude: -31.6370942 },
  },
  {
    // OpenStreetMap has it, but Photon answers El Pozo, in Santa Fe.
    kind: "neighborhood",
    names: ["El Paso", "Country El Paso", "Country Privado El Paso", "Club de Campo El Paso"],
    city: "Santo Tomé",
    point: { longitude: -60.7651875, latitude: -31.6362461 },
  },
  {
    // OpenStreetMap's "Barrio El Chaparral".
    kind: "neighborhood",
    names: ["El Chaparral", "Chaparral"],
    city: "Santo Tomé",
    point: { longitude: -60.766316, latitude: -31.6588719 },
  },
  {
    // OpenStreetMap has it, but Photon answers La Costa, more than 7 km away.
    kind: "neighborhood",
    names: ["La Tatenguita", "Country La Tatenguita"],
    city: "Santo Tomé",
    point: { longitude: -60.760947, latitude: -31.6279192 },
  },
  {
    // The Manuel Belgrano bus terminal (OpenStreetMap).
    kind: "landmark",
    names: ["Terminal de Ómnibus", "terminal de Santa Fe"],
    city: "Santa Fe",
    except: ["camino"],
    point: { longitude: -60.7003038, latitude: -31.6432462 },
  },
  {
    // The Brigadier Estanislao López school of Guadalupe (OpenStreetMap), at the General Paz 7200 the notes give. School 809
    // has the same name.
    kind: "landmark",
    names: ["Escuela 38", "Escuela N° 38", "Escuela Nº 38", "Escuela N.º 38"],
    city: "Santa Fe",
    point: { longitude: -60.6759822, latitude: -31.6053522 },
  },
  // The corners of avenida López y Planes that Georef does not find as the notes word them, for the reason given on each.
  // Asked for the avenue alone, Photon answers a stretch of it 4 km away. The points are where both cross in OpenStreetMap.
  {
    // Georef does not have the street.
    kind: "corner",
    names: ["Fray Cayetano Rodríguez"],
    within: "López y Planes",
    city: "Santa Fe",
    point: { longitude: -60.7134785, latitude: -31.6187568 },
  },
  {
    // Georef has the boulevard, but not this corner.
    kind: "corner",
    names: ["Pellegrini"],
    within: "López y Planes",
    city: "Santa Fe",
    point: { longitude: -60.7146813, latitude: -31.6330357 },
  },
  {
    // The notes say "José Quintana", and Georef only "Quintana".
    kind: "corner",
    names: ["Quintana"],
    within: "López y Planes",
    city: "Santa Fe",
    point: { longitude: -60.7134112, latitude: -31.6198066 },
  },
  {
    // The notes say "Pedro Díaz Colodrero", and Georef only "Colodrero".
    kind: "corner",
    names: ["Colodrero"],
    within: "López y Planes",
    city: "Santa Fe",
    point: { longitude: -60.7134866, latitude: -31.6227098 },
  },
  {
    // Georef finds it when the text reads as a corner, as "avenida López y Planes y su intersección con Pujato" does: this
    // is for the wordings that do not.
    kind: "corner",
    names: ["Pujato"],
    within: "López y Planes",
    city: "Santa Fe",
    point: { longitude: -60.7138831, latitude: -31.6315547 },
  },
];
