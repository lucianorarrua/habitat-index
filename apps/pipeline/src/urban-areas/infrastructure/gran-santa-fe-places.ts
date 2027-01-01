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
      ...["Ciudadela", "Ciudadela Norte", "Constituyentes", "Coronel Dorrego", "Don Bosco", "El Pozo", "El Triángulo", "Entrada Norte", "Escalante", "Estanislao López"],
      ...["Facundo Quiroga", "Facundo Zuviría", "Favaloro", "René Favaloro", "Fomento 9 de Julio", "Fonavi San Jerónimo", "Guadalupe", "Guadalupe Este", "Guadalupe Noreste"],
      ...["Guadalupe Oeste", "Guadalupe Residencial", "Javier de la Rosa", "Juan de Garay", "Judicial", "Judiciales", "Juventud del Norte", "La Esmeralda", "La Loma"],
      ...["La Nueva Tablada", "La Vieja Tablada", "La Ranita", "Las Delicias", "Las Flores", "Las Flores I", "Las Flores II", "Villa Las Flores", "Las Lomas", "Liceo Norte", "Los Ángeles", "Los Hornos"],
      ...["Los Alisos", "Los Jesuitas", "Los Naranjos", "Los Troncos", "Loyola", "Loyola Norte", "Loyola Sur", "Mariano Comas", "María Selva", "Villa María Selva", "Mayoraz", "Microcentro"],
      ...["Norte Unido", "Nueva Esperanza", "Nueva Pompeya", "Nueva Santa Fe", "Nuevo Horizonte", "Playa Norte", "Pompeya", "Puerto", "Punta Norte", "Roma", "San Agustín", "San Agustín II", "San Jerónimo", "San José"],
      ...["San Lorenzo", "San Martín", "San Pantaleón", "Santa Lucía", "Santa Marta", "Santa Rita", "Santa Rita II", "Santa Rosa de Lima", "Santo Domingo", "Sargento Cabral"],
      ...["Sarmiento", "Scarafía", "Schneider", "Siete Jefes", "Sur", "Barrio Sur", "Transporte", "Unión y Trabajo", "Varadero Sarsotti"],
      ...["Villa del Parque", "Villa Elsa", "Villa Hipódromo", "Villa Oculta", "Villa Setúbal", "Villa Teresa", "Yapeyú", "Yapeyú Oeste"],
    ],
    // One avenue under two names: Gálvez to the east of Rivadavia, Pellegrini to the west.
    streets: [{ names: ["Bulevar", "Boulevard", "Bulevard"], georefNames: ["BV GALVEZ", "BV PELLEGRINI"] }],
  },
  {
    name: "Santo Tomé",
    districts: [],
    neighborhoods: [
      ...["Adelina", "Adelina Centro", "Adelina Este", "Adelina Oeste", "Altos de la Ribera", "Centro", "Chaparral", "Costa Azul", "El Chaparral", "El Paso", "El Pinar", "El Tanque"],
      ...["General Paz", "La Tatenguita", "Las Almenas", "Loyola", "San Martín", "Santo Tomás de Aquino", "Sargento Cabral", "Sarmiento", "Villa Luján", "Zaspe", "Zazpe"],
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
    names: ["Parque del Sur", "Parque Sur"],
    city: "Santa Fe",
    point: { longitude: -60.7087437, latitude: -31.6623824 },
  },
  {
    // Colón's stadium (OpenStreetMap).
    kind: "landmark",
    names: ["estadio Brigadier López", "cancha de Colón", "estadio de Colón", "Club Colón"],
    city: "Santa Fe",
    except: ["predio", "hotel"],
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
  // The points below were taken from OpenStreetMap, each from the object given, or from an address of the notes that Georef
  // knows (2026-12-31).
  {
    // way/1052914563.
    kind: "landmark",
    names: ["Hospital Cullen", "Hospital José María Cullen"],
    city: "Santa Fe",
    point: { longitude: -60.7180117, latitude: -31.6488326 },
  },
  {
    // The stop "Unión / Viejo Iturraspe" (relation/9594765). The notes put it on bulevar Pellegrini between Freyre and Perón.
    kind: "landmark",
    names: ["viejo Hospital Iturraspe", "antiguo Hospital Iturraspe", "ex Hospital Iturraspe", "Hospital Iturraspe Viejo"],
    city: "Santa Fe",
    point: { longitude: -60.7150891, latitude: -31.633278 },
  },
  {
    // way/1056604024.
    kind: "landmark",
    names: ["Hospital Alassia"],
    city: "Santa Fe",
    point: { longitude: -60.7279647, latitude: -31.645105 },
  },
  {
    // way/371931374.
    kind: "landmark",
    names: ["Hospital Italiano"],
    city: "Santa Fe",
    isCommonName: true,
    point: { longitude: -60.7171125, latitude: -31.634272 },
  },
  {
    // way/627875221.
    kind: "landmark",
    names: ["Hospital Sayago"],
    city: "Santa Fe",
    point: { longitude: -60.7247105, latitude: -31.5853663 },
  },
  {
    // node/3902948803.
    kind: "landmark",
    names: ["Sanatorio Santa Fe"],
    city: "Santa Fe",
    point: { longitude: -60.7003407, latitude: -31.6415413 },
  },
  {
    // way/205351448.
    kind: "landmark",
    names: ["Parque Federal"],
    city: "Santa Fe",
    point: { longitude: -60.6954666, latitude: -31.6221325 },
  },
  {
    // node/862121013.
    kind: "landmark",
    names: ["Parque Juan de Garay", "Parque Garay"],
    city: "Santa Fe",
    point: { longitude: -60.7200393, latitude: -31.6359834 },
  },
  {
    // way/814128186, the stadium, where the club is. Its sports ground is elsewhere.
    kind: "landmark",
    names: ["estadio 15 de Abril", "Club Unión", "Club Atlético Unión", "estadio de Unión", "cancha de Unión"],
    city: "Santa Fe",
    except: ["predio"],
    point: { longitude: -60.7156423, latitude: -31.6319217 },
  },
  {
    // relation/15267694.
    kind: "landmark",
    names: ["Casa de Gobierno"],
    city: "Santa Fe",
    isCommonName: true,
    point: { longitude: -60.7107227, latitude: -31.658146 },
  },
  {
    // way/205816547.
    kind: "landmark",
    names: ["Plaza 25 de Mayo", "Plaza de Mayo"],
    city: "Santa Fe",
    isCommonName: true,
    point: { longitude: -60.7105072, latitude: -31.6573698 },
  },
  {
    // way/219126276.
    kind: "landmark",
    names: ["Palacio Municipal", "Municipalidad de Santa Fe"],
    city: "Santa Fe",
    isCommonName: true,
    point: { longitude: -60.7122704, latitude: -31.6497558 },
  },
  {
    // way/205519436.
    kind: "landmark",
    names: ["Teatro Municipal"],
    city: "Santa Fe",
    isCommonName: true,
    point: { longitude: -60.7078747, latitude: -31.6523619 },
  },
  {
    // node/7089429086.
    kind: "landmark",
    names: ["Museo Municipal Sor Josefa", "Sor Josefa Díaz y Clucellas"],
    city: "Santa Fe",
    point: { longitude: -60.7080761, latitude: -31.6517081 },
  },
  {
    // way/142953703.
    kind: "landmark",
    names: ["Plaza del Soldado"],
    city: "Santa Fe",
    point: { longitude: -60.709209, latitude: -31.6492783 },
  },
  {
    // way/142957102.
    kind: "landmark",
    names: ["Plaza San Martín"],
    city: "Santa Fe",
    isCommonName: true,
    point: { longitude: -60.7099714, latitude: -31.6466081 },
  },
  {
    // way/179056460.
    kind: "landmark",
    names: ["Plaza España"],
    city: "Santa Fe",
    isCommonName: true,
    point: { longitude: -60.7024357, latitude: -31.6422999 },
  },
  {
    // way/486989919.
    kind: "landmark",
    names: ["Plaza de las Tres Culturas"],
    city: "Santa Fe",
    point: { longitude: -60.7091896, latitude: -31.6591524 },
  },
  {
    // San Martín between Primera Junta and Mendoza, as the notes say; the point is the first corner (Georef).
    kind: "landmark",
    names: ["Galería Garay"],
    city: "Santa Fe",
    point: { longitude: -60.7070165, latitude: -31.6479392 },
  },
  {
    // way/333300489.
    kind: "landmark",
    names: ["Cementerio Municipal", "Crematorio Municipal"],
    city: "Santa Fe",
    isCommonName: true,
    point: { longitude: -60.7193562, latitude: -31.6159634 },
  },
  {
    // way/329881306.
    kind: "landmark",
    names: ["Club Regatas"],
    city: "Santa Fe",
    point: { longitude: -60.6846737, latitude: -31.6421568 },
  },
  {
    // way/190344875.
    kind: "landmark",
    names: ["Club Nuevo Horizonte"],
    city: "Santa Fe",
    point: { longitude: -60.7318747, latitude: -31.5620898 },
  },
  {
    // node/2157978565.
    kind: "landmark",
    names: ["Centro de Alto Rendimiento Deportivo"],
    city: "Santa Fe",
    point: { longitude: -60.7193856, latitude: -31.6696002 },
  },
  {
    // relation/7948976.
    kind: "landmark",
    names: ["Universidad Católica de Santa Fe"],
    city: "Santa Fe",
    point: { longitude: -60.6715172, latitude: -31.606681 },
  },
  {
    // way/205816540. Its sports ground is in Santo Tomé.
    kind: "landmark",
    names: ["Colegio de la Inmaculada Concepción", "Colegio Inmaculada"],
    city: "Santa Fe",
    except: ["campo", "predio", "Ateneo"],
    point: { longitude: -60.7095259, latitude: -31.657651 },
  },
  {
    // way/422879603.
    kind: "landmark",
    names: ["Escuela 1304", "Escuela N° 1304", "Escuela Nº 1304", "Escuela N.º 1304", "Escuela N° 1.304", "Escuela Paz, Pan y Trabajo"],
    city: "Santa Fe",
    point: { longitude: -60.7116866, latitude: -31.6596889 },
  },
  {
    // node/4098236937.
    kind: "landmark",
    names: ["Escuela Almirante Brown"],
    city: "Santa Fe",
    point: { longitude: -60.7012754, latitude: -31.6326677 },
  },
  {
    // way/377690511.
    kind: "landmark",
    names: ["Escuela Macagno", "Escuela Monseñor Macagno"],
    city: "Santa Fe",
    point: { longitude: -60.6844413, latitude: -31.6130712 },
  },
  {
    // node/4214646253, on Gorriti, as the notes say.
    kind: "landmark",
    names: ["Escuela Esperanza Solidaria"],
    city: "Santa Fe",
    point: { longitude: -60.7084743, latitude: -31.5863459 },
  },
  {
    // node/10754820622.
    kind: "landmark",
    names: ["Escuela Especial 2012", "Escuela Especial N° 2012", "Escuela Especial Nº 2012", "Escuela Especial N.º 2012"],
    city: "Santa Fe",
    point: { longitude: -60.6808233, latitude: -31.6251186 },
  },
  {
    // node/2844182356, in Colastiné Norte, as the notes say.
    kind: "landmark",
    names: ["Escuela 869", "Escuela N° 869", "Escuela Nº 869", "Escuela N.º 869"],
    city: "Santa Fe",
    point: { longitude: -60.5935222, latitude: -31.6205445 },
  },
  {
    // node/10769808116, on Beruti, as the notes say.
    kind: "landmark",
    names: ["Escuela Marcos Sastre", "Escuela N° 1.000 Marcos Sastre"],
    city: "Santa Fe",
    point: { longitude: -60.7303928, latitude: -31.5840474 },
  },
  {
    // Its parish, Nuestra Señora de Lourdes (node/10749643626).
    kind: "landmark",
    names: ["Colegio Lourdes", "Escuela Lourdes", "Colegio Nuestra Señora de Lourdes", "Escuela Nuestra Señora de Lourdes"],
    city: "Santa Fe",
    point: { longitude: -60.7156081, latitude: -31.6181176 },
  },
  {
    // node/3552745682.
    kind: "landmark",
    names: ["Parroquia Nuestra Señora de Pompeya", "Parroquia de Nueva Pompeya", "Parroquia Nueva Pompeya"],
    city: "Santa Fe",
    point: { longitude: -60.7111351, latitude: -31.5879573 },
  },
  {
    // way/669637014.
    kind: "landmark",
    names: ["Parroquia Nuestra Señora de Fátima"],
    city: "Santa Fe",
    point: { longitude: -60.7047881, latitude: -31.6271826 },
  },
  {
    // node/14072618286.
    kind: "landmark",
    names: ["Iglesia Santa Rita", "Parroquia Santa Rita"],
    city: "Santa Fe",
    point: { longitude: -60.7250185, latitude: -31.5763115 },
  },
  {
    // The mall at the Dique 1, as the neighborhood Puerto.
    kind: "landmark",
    names: ["shopping La Ribera", "zona del Puerto", "puerto local"],
    city: "Santa Fe",
    point: { longitude: -60.7015072, latitude: -31.6502054 },
  },
  {
    // way/314502910, the only one in the city, on route 168.
    kind: "landmark",
    names: ["ChangoMás"],
    city: "Santa Fe",
    point: { longitude: -60.6564427, latitude: -31.6420126 },
  },
  {
    // way/324251177.
    kind: "landmark",
    names: ["supermercado Makro"],
    city: "Santa Fe",
    point: { longitude: -60.6293491, latitude: -31.6418603 },
  },
  {
    // way/457761934. "Before reaching it" is somewhere on route 168.
    kind: "landmark",
    names: ["Puente Oroño", "Puente Gobernador Oroño", "Viaducto Oroño"],
    city: "Santa Fe",
    except: ["antes"],
    point: { longitude: -60.6812761, latitude: -31.6407152 },
  },
  {
    // node/1899204103.
    kind: "landmark",
    names: ["Puente Palito"],
    city: "Santa Fe",
    point: { longitude: -60.6793428, latitude: -31.6429102 },
  },
  {
    // node/1899235890. A shop has the same name.
    kind: "landmark",
    names: ["Faro"],
    city: "Santa Fe",
    within: "Costanera",
    point: { longitude: -60.6777207, latitude: -31.6296505 },
  },
  {
    // way/179550299.
    kind: "landmark",
    names: ["Espigón I", "Espigón 1"],
    city: "Santa Fe",
    point: { longitude: -60.6650465, latitude: -31.6092344 },
  },
  {
    // Its sports centre (way/576363126), by the interchange that the notes call "rulo de Cilsa".
    kind: "landmark",
    names: ["Cilsa"],
    city: "Santa Fe",
    point: { longitude: -60.7339633, latitude: -31.6652421 },
  },
  {
    // way/353247979.
    kind: "landmark",
    names: ["Mercado de Productores"],
    city: "Santa Fe",
    point: { longitude: -60.747916, latitude: -31.5606025 },
  },
  {
    // way/180639333.
    kind: "landmark",
    names: ["Granja La Esmeralda", "Fauna silvestre La Esmeralda"],
    city: "Santa Fe",
    point: { longitude: -60.6940327, latitude: -31.5861969 },
  },
  {
    // The bridge's end on the city's side (way/195617266). With no city given it may be either end, more than a kilometer apart.
    kind: "landmark",
    names: ["Puente Carretero"],
    city: "Santa Fe",
    except: ["Santa Fe - Santo Tomé"],
    point: { longitude: -60.7392147, latitude: -31.6654134 },
  },
  {
    // The same bridge's end on this city's side (way/1271571987).
    kind: "landmark",
    names: ["Puente Carretero"],
    city: "Santo Tomé",
    point: { longitude: -60.7528679, latitude: -31.6677426 },
  },
  {
    // node/3813294680.
    kind: "landmark",
    names: ["Escuela 140", "Escuela N° 140", "Escuela Nº 140", "Escuela N.º 140", "Escuela primaria 140", "Escuela primaria N° 140", "Escuela primaria Nº 140", "Escuela primaria N.º 140"],
    city: "Santo Tomé",
    point: { longitude: -60.7741463, latitude: -31.6805327 },
  },
  {
    // node/4375091825.
    kind: "landmark",
    names: ["Escuela Pedro Bustamante"],
    city: "Santo Tomé",
    point: { longitude: -60.7642283, latitude: -31.6670466 },
  },
  {
    // node/4379630941.
    kind: "landmark",
    names: ["Escuela República del Perú"],
    city: "Santo Tomé",
    point: { longitude: -60.7720068, latitude: -31.6617043 },
  },
  {
    // node/11014979987.
    kind: "landmark",
    names: ["CEF 33", "CEF N° 33", "CEF Nº 33", "CEF N.º 33", "CEF Nro 33", "Centro de Educación Física 33", "Centro de Educación Física N° 33", "Centro de Educación Física Nº 33", "Centro de Educación Física N.º 33", "Centro de Educación Física Nro 33"],
    city: "Santo Tomé",
    point: { longitude: -60.766022, latitude: -31.678383 },
  },
  {
    // node/10536684853. Its sports ground is elsewhere.
    kind: "landmark",
    names: ["Club Independiente"],
    city: "Santo Tomé",
    except: ["predio"],
    point: { longitude: -60.7561885, latitude: -31.666555 },
  },
  {
    // node/1102191139. Santa Fe has another one.
    kind: "landmark",
    names: ["Comisaría 12"],
    city: "Santo Tomé",
    point: { longitude: -60.7677368, latitude: -31.6677556 },
  },
  {
    // The amphitheater Martín Miguel de Güemes (node/4375091831).
    kind: "landmark",
    names: ["Monumento a Güemes"],
    city: "Santo Tomé",
    point: { longitude: -60.756348, latitude: -31.6646906 },
  },
  {
    // 7 de Marzo and Luján, as the notes say, where both cross in OpenStreetMap.
    kind: "landmark",
    names: ["Cinco Esquinas"],
    city: "Santo Tomé",
    point: { longitude: -60.7640183, latitude: -31.6666327 },
  },
  {
    // The sports ground of the Colegio Inmaculada (way/953621344).
    kind: "landmark",
    names: ["Ateneo Inmaculada"],
    city: "Santo Tomé",
    point: { longitude: -60.7454719, latitude: -31.6246904 },
  },
  {
    // way/756397002.
    kind: "neighborhood",
    names: ["Los Jesuitas"],
    city: "Santa Fe",
    point: { longitude: -60.7518635, latitude: -31.572248 },
  },
  {
    // way/457769863. La Nueva Tablada is another one, with no point.
    kind: "neighborhood",
    names: ["La Vieja Tablada"],
    city: "Santa Fe",
    point: { longitude: -60.763591, latitude: -31.5594303 },
  },
  {
    // The settlement by the beach of that name (way/179387988), in El Pozo, as the notes say.
    kind: "neighborhood",
    names: ["Los Alisos"],
    city: "Santa Fe",
    point: { longitude: -60.6580548, latitude: -31.6329202 },
  },
  {
    // The notes put "Estanislao Zeballos y Castañaduy" in it (Georef), amid the others they give.
    kind: "neighborhood",
    names: ["Cabal"],
    city: "Santa Fe",
    point: { longitude: -60.7262331625489, latitude: -31.5988297757013 },
  },
  {
    // The notes put "Chubut y Larrechea" in it (Georef), amid the others they give.
    kind: "neighborhood",
    names: ["La Ranita"],
    city: "Santa Fe",
    point: { longitude: -60.7444533782696, latitude: -31.5679584589059 },
  },
  {
    // The notes put "Espora y San Juan" in it (Georef).
    kind: "neighborhood",
    names: ["Don Bosco"],
    city: "Santa Fe",
    point: { longitude: -60.7083231086192, latitude: -31.6005491467029 },
  },
  {
    // The notes put "Larguía al 10.000" in it (Georef).
    kind: "neighborhood",
    names: ["Santa Rita II"],
    city: "Santa Fe",
    point: { longitude: -60.7184816167959, latitude: -31.5690810813356 },
  },
  {
    // The notes put "Riobamba al 8400" in it (Georef).
    kind: "neighborhood",
    names: ["Playa Norte"],
    city: "Santa Fe",
    point: { longitude: -60.66471799987045, latitude: -31.59668407040139 },
  },
  {
    // The notes put "1 de Mayo al 7800" in it (Georef).
    kind: "neighborhood",
    names: ["Villa Elsa"],
    city: "Santa Fe",
    point: { longitude: -60.6958834, latitude: -31.5954815 },
  },
  {
    // The notes put "Venezuela al 10.400" in it (Georef).
    kind: "neighborhood",
    names: ["Entrada Norte"],
    city: "Santa Fe",
    point: { longitude: -60.7372447, latitude: -31.5607674 },
  },
  {
    // node/8699586643.
    kind: "neighborhood",
    names: ["El Pinar", "Country El Pinar"],
    city: "Santo Tomé",
    point: { longitude: -60.7637268, latitude: -31.6206601 },
  },
  {
    // node/8699586639.
    kind: "neighborhood",
    names: ["Las Almenas"],
    city: "Santo Tomé",
    point: { longitude: -60.767555, latitude: -31.6241123 },
  },
  {
    // node/8699586637.
    kind: "neighborhood",
    names: ["Altos de la Ribera"],
    city: "Santo Tomé",
    point: { longitude: -60.754016, latitude: -31.6324456 },
  },
  {
    // The notes put "San Juan al 4800" in it (Georef), east of OpenStreetMap's Adelina Centro.
    kind: "neighborhood",
    names: ["Adelina Este"],
    city: "Santo Tomé",
    point: { longitude: -60.7567351210009, latitude: -31.6968355032764 },
  },
  {
    // The notes put "San Martín y 1° de Mayo" in it (Georef).
    kind: "neighborhood",
    names: ["El Tanque"],
    city: "Santo Tomé",
    point: { longitude: -60.7758651935401, latitude: -31.6621624842209 },
  },
  {
    // The notes put "Vélez Sarsfield y República de Chile" in it (Georef).
    kind: "neighborhood",
    names: ["Santo Tomás de Aquino"],
    city: "Santo Tomé",
    point: { longitude: -60.7723707102665, latitude: -31.6546128037984 },
  },
  {
    // The notes put "Uruguay al 1400" in it (Georef), and "Alberdi y Candioti", 160 m away.
    kind: "neighborhood",
    names: ["General Paz"],
    city: "Santo Tomé",
    point: { longitude: -60.758806224742, latitude: -31.6843328694786 },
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
];
