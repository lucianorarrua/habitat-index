import { CENSUS_SOURCE, CRIME_TYPE_CODES, CRIME_TYPES, type HousingCostLayerExport, type SecurityLayerExport, TAXONOMY_VERSION, type UrbanAreaExport } from "@habitat/shared";
import type { ReactNode } from "react";
import { SEVERITY_STYLE, severityBand } from "./crime-groups.ts";
import { formatDay } from "./dates.ts";
import { ExternalLink } from "./external-link.tsx";
import { CROSSED_SAMPLE, HATCHED_SAMPLE } from "./ground.ts";
import { HABITABILITY_TITLE, HabitabilityMethodology } from "./habitability-methodology.tsx";
import { loadOfBoth } from "./habitability.ts";
import { HOUSING_TITLE, HousingMethodology } from "./housing-methodology.tsx";
import { SecurityScale } from "./layer-legend.tsx";
import { HABITABILITY_PART, HOUSING_PART, SECURITY_PART } from "./methodology-link.tsx";
import { Limit, MissingValues, missingText, Parameter, Part, Section, Source, Subheading, Table, TableCell, Unbanded } from "./methodology-parts.tsx";
import { exampleWeights, formatWeight, layerValues, splitText } from "./methodology.ts";
import { LAYER_LOAD_ERROR_MESSAGE } from "./security-layer.ts";
import { SeverityScale } from "./severity-scale.tsx";
import { UNCOMPARED_INCIDENTS_TEXT } from "./text.ts";
import type { Load } from "./use-export.ts";

type SecurityProps = { layer: Load<SecurityLayerExport>; area: Load<UrbanAreaExport>; onRetry: () => void };

type ArticleProps = SecurityProps & {
  housing: Load<HousingCostLayerExport> | undefined;
  onRetryHousing: () => void;
  /** Asks again for whichever of the two Layers failed. */
  onRetryBoth: () => void;
};

const SECURITY_TITLE = "Cómo se calcula el Índice de seguridad";

/**
 * The text of the methodology page: that of the security index and, when there is a housing cost Layer, also those of the
 * prices and of the crossing of both, each in its part. It reads the same without a Layer that fails to load: only its values are missing.
 */
export const MethodologyArticle = ({ housing, onRetryHousing, onRetryBoth, ...security }: ArticleProps) => (
  <article className="flex flex-col gap-4">
    <h1 tabIndex={-1} className={`${housing ? "text-page-title" : "text-title"} font-semibold outline-none`}>
      {housing ? "Metodología" : SECURITY_TITLE}
    </h1>
    {housing ? (
      <>
        <nav aria-label="Partes de la página">
          <ul className="flex flex-col">
            <PartLink id={SECURITY_PART}>{SECURITY_TITLE}</PartLink>
            <PartLink id={HOUSING_PART}>{HOUSING_TITLE}</PartLink>
            <PartLink id={HABITABILITY_PART}>{HABITABILITY_TITLE}</PartLink>
          </ul>
        </nav>
        <Part id={SECURITY_PART} title={SECURITY_TITLE}>
          <SecurityMethodology {...security} />
        </Part>
        <Part id={HOUSING_PART} title={HOUSING_TITLE}>
          <HousingMethodology layer={housing} onRetry={onRetryHousing} />
        </Part>
        <Part id={HABITABILITY_PART} title={HABITABILITY_TITLE}>
          <HabitabilityMethodology load={loadOfBoth(security.layer, housing)} onRetry={onRetryBoth} />
        </Part>
      </>
    ) : (
      <SecurityMethodology {...security} />
    )}
  </article>
);

const PartLink = ({ id, children }: { id: string; children: ReactNode }) => (
  <li>
    <a href={`#${id}`} className="inline-block py-3 font-semibold underline hover:decoration-2">
      {children}
    </a>
  </li>
);

function SecurityMethodology({ layer, area, onRetry }: SecurityProps) {
  const data = layer.status === "ready" ? layer.data : undefined;
  const values = data && layerValues(data);
  const parameters = data?.parameters;
  const missing = missingText(layer);
  // While the values are missing, the page explains the usual case.
  const isRelative = parameters?.bandScale.kind !== "cuts";
  const countsByNeighborhood = parameters?.neighborhoodRadiusMeters !== 0;
  const countsNeighbors = parameters?.neighborRingWeights.length !== 0;
  const census = data?.sources.find(({ id }) => id === CENSUS_SOURCE.id);
  const otherSources = data?.sources.filter((source) => source !== census) ?? [];
  const areaSource = area.status === "ready" ? area.data.source : undefined;

  return (
    <>
      <MissingValues message={layer.status === "failed" ? LAYER_LOAD_ERROR_MESSAGE : undefined} onRetry={onRetry} />
      <p>
        El <strong>Índice de seguridad</strong> compara partes de Gran Santa Fe (las ciudades de Santa Fe y Santo Tomé) entre sí, según los hechos
        delictivos que publicaron los medios: cuántos hubo cerca, qué tan graves fueron y hace cuánto pasaron. No anticipa qué va a pasar en un
        lugar ni dice si conviene vivir ahí.
      </p>
      <p>Esta página explica la cuenta, para que cualquiera pueda revisarla o discutirla. Fecha del cálculo: {values?.generatedOn ?? missing}.</p>

      <Section title="De dónde salen los Hechos">
        <p>
          Un <strong>Hecho</strong> es un delito que ocurrió en un momento y un lugar determinados. Salen de lo que publican los medios digitales
          de la zona. Un programa con inteligencia artificial lee cada nota y anota el tipo de delito, la fecha y el lugar. Puede equivocarse:
          por eso cada Hecho del mapa enlaza las publicaciones que lo cuentan. Si varios medios cuentan lo mismo, es un solo Hecho.
        </p>
        <p>
          Cuentan los que se pudieron ubicar en una dirección, una esquina o una calle. Si la nota solo dice la calle, el Hecho cuenta en un punto
          de ella, que puede no ser el lugar exacto.
        </p>
        {countsByNeighborhood && (
          <p>
            <strong>Los ubicados solo por Barrio</strong> también cuentan, pero no se sabe en qué parte del barrio pasaron. Por eso cada uno se
            reparte en partes iguales entre los hexágonos cercanos al punto del barrio ({values?.neighborhoodRadius ?? missing} a la redonda). En
            total pesa lo mismo que cualquier otro. Es una aproximación: no tenemos los límites de los barrios.
          </p>
        )}
        <p>No cuentan:</p>
        <ul className="flex list-disc flex-col gap-2 pl-5">
          {!countsByNeighborhood && (
            <li>
              <strong>Los ubicados solo por Barrio.</strong> No se sabe en qué parte del barrio pasaron. Se pueden leer en el mapa, en «Ver los que
              no tienen marcador».
            </li>
          )}
          <li>
            <strong>Los que tienen una altura o una esquina que no encontramos.</strong> Quedan en cualquier punto de su calle, que puede estar
            lejos del lugar. Se pueden leer en el mapa, en «Ver los que no tienen marcador».
          </li>
          <li>
            <strong>Los pendientes de revisión.</strong> Son los que tienen una duda sin resolver: una muerte que pudo ser un accidente, un
            posible repetido, una fecha o un lugar que no se conocen. Tampoco aparecen en el mapa.
          </li>
          <li>
            <strong>Lo que no habla de un lugar de la ciudad,</strong> como los accidentes de tránsito, las estafas virtuales o las lesiones,
            amenazas y abusos entre familiares o parejas.
          </li>
        </ul>
      </Section>

      <Section title="La cuenta, paso a paso">
        <p>
          El mapa se divide en hexágonos iguales. Cada uno es una <strong>Celda</strong>: mide unos {values?.cellArea ?? missing}, más o menos{" "}
          {values?.cellWidth ?? missing} de lado a lado. En cada hexágono se suma lo que aportan los Hechos que pasaron adentro
          {countsNeighbors && " y en los hexágonos vecinos"}. Cada Hecho aporta:
        </p>
        <p className="border-y border-joint py-3 text-center font-semibold">Gravedad × Peso por antigüedad × cercanía</p>
        <ul className="flex list-disc flex-col gap-2 pl-5">
          <li>
            <strong>Gravedad:</strong> un número de 1 a 10 según el tipo de delito. Están todos en la tabla de más abajo.
          </li>
          <li>
            <strong>Peso por antigüedad:</strong> lo reciente pesa más. Un Hecho de hoy pesa 1, y su peso baja a la mitad cada vez que pasa la vida
            media ({values?.halfLife ?? missing}). Después del corte ({values?.cutoff ?? missing}) deja de contar. Si la fecha es aproximada, se
            cuenta desde esa fecha.
          </li>
          <li>
            <strong>Cercanía:</strong> en el hexágono donde pasó, un Hecho pesa 1.{" "}
            {countsNeighbors
              ? `En los de alrededor pesa menos (${values?.neighbors ?? missing}), porque lo que pasa a unas cuadras también importa, aunque caiga del otro lado de una línea.`
              : "En los de alrededor no cuenta."}
          </li>
        </ul>
        <p>
          El total es la <strong>Suma ponderada</strong>. Más alta es más hechos cerca, o más graves. No es una cantidad de delitos ni un
          porcentaje: sirve para comparar un hexágono con otro.
          {values ? values.range && ` En Gran Santa Fe va de ${values.range}.` : ` Cuánto vale en Gran Santa Fe: ${missing}.`}
        </p>
        <Example parameters={parameters} missing={missing} />
      </Section>

      <Section title="La Gravedad de cada Tipo de delito">
        <p>
          Las Gravedades las definimos nosotros (versión {TAXONOMY_VERSION}). Los tipos se inspiran en los del SNIC, el sistema oficial de
          estadísticas criminales, que no les pone un número. Otra persona podría elegir otros: por eso están a la vista.
        </p>
        <SeverityScale />
        <Table caption="Gravedad por Tipo de delito" head={["Tipo de delito", "Gravedad"]}>
          {SEVERITIES.map(({ severity, types }) => (
            <tr key={severity}>
              <TableCell>{types.map((type) => CRIME_TYPES[type].label).join(" · ")}</TableCell>
              <td className="py-2 text-right align-top">
                <span className={`inline-block w-9 py-0.5 text-center font-semibold ${SEVERITY_STYLE[severityBand(types[0]!)!]}`}>{severity}</span>
              </td>
            </tr>
          ))}
        </Table>
        <p>Un Hecho de tipo «{CRIME_TYPES.otro.label}» no tiene Gravedad y no cuenta.</p>
      </Section>

      <Section title="Qué es una Franja">
        <p>
          {splitText(parameters?.bandScale)} Cada grupo es una <strong>Franja</strong> y tiene un color. Va al revés que la suma: la Franja 1 reúne las sumas más altas, y la última,
          las más bajas. Dos hexágonos con la misma suma llevan siempre la misma Franja.
        </p>
        {parameters ? (
          <div className="text-label">
            <SecurityScale bandScale={parameters.bandScale} />
          </div>
        ) : (
          <p>Escala de Franjas: {missing}.</p>
        )}
        <p>
          La Franja es <strong>relativa</strong>: compara partes de Gran Santa Fe entre sí, no con otra ciudad ni con un nivel ideal.
          {isRelative &&
            " Aunque en toda la ciudad pasara mucho menos, igual habría hexágonos en la Franja 1. Y un hexágono puede cambiar de Franja sin que haya pasado nada nuevo ahí, porque cambiaron los demás."}
        </p>
        <p>
          Una <strong>Zona</strong> junta hexágonos vecinos de la misma Franja. No es un barrio ni un límite oficial. Los filtros del mapa no
          cambian las Franjas: siempre cuentan todos los tipos de delito.
        </p>
      </Section>

      <Section title="Los hexágonos sin Franja">
        <p>
          No todos los hexágonos se pueden comparar. Hoy {values?.cells.banded ?? missing} tienen Franja, {values?.cells.insufficient ?? missing}{" "}
          tienen datos insuficientes y {values?.cells.nonResidential ?? missing} son no residenciales.
        </p>
        <Unbanded title="Celda con datos insuficientes" sample={HATCHED_SAMPLE}>
          No hay suficientes hechos publicados cerca para comparar. Para decidirlo se suma el Peso por antigüedad × cercanía de cada Hecho, sin su
          Gravedad. Si el total no llega al mínimo ({values?.minData ?? missing}), el hexágono queda sin Franja y se ve rayado. Como referencia,
          un Hecho de hoy en el mismo hexágono suma 1. No quiere decir que no haya pasado nada: puede que los medios no lo hayan contado.
        </Unbanded>
        <Unbanded title={UNCOMPARED_INCIDENTS_TEXT} sample={CROSSED_SAMPLE}>
          Es un hexágono con datos insuficientes en el que pasó al menos uno de los Hechos que cuentan, no solo cerca. Tampoco lleva Franja, porque el
          mínimo es el mismo para todos. En el mapa se ve con el rayado cruzado, para que no parezca que ahí no se publicó nada.
        </Unbanded>
        <Unbanded title="Celda no residencial">
          Casi no hay viviendas, como en las islas, los bañados y el campo. El censo cuenta las viviendas por <strong>Radio censal</strong>, una
          división chica del territorio. Las de cada radio se reparten en forma pareja sobre su superficie, y si el hexágono queda por debajo del
          mínimo de viviendas ({values?.minDwellings ?? missing}) en la parte que está dentro de Gran Santa Fe, no entra en la comparación. En el
          mapa va sin marca{countsNeighbors && ", y sus Hechos cuentan igual para los hexágonos vecinos"}.
        </Unbanded>
      </Section>

      <Section title="Los límites del índice">
        <Limit title="Solo cuenta lo que publicaron los medios.">
          Muchos delitos no llegan a ser noticia, y los medios no cubren igual todos los barrios. Donde miran más, aparecen más Hechos.
        </Limit>
        <Limit title="Que falten Hechos no quiere decir que no haya pasado nada.">
          Un hexágono en la última Franja es uno del que se publicaron menos Hechos, o más leves. Uno con datos insuficientes, uno del que casi no
          se publicó. Ninguno de los dos es una garantía.
        </Limit>
        <Limit title="Es por superficie, no por cantidad de habitantes.">
          Un hexágono donde vive o circula mucha gente, como en el centro, puede juntar más Hechos que uno con pocas casas, aunque a cada persona
          le pase lo mismo.
        </Limit>
        {countsNeighbors && (
          <Limit title="En el borde, la suma puede quedar algo baja.">
            Los hexágonos del borde de Gran Santa Fe tienen menos vecinos, y lo que pasa del otro lado del límite no se cuenta.
          </Limit>
        )}
        <Limit title="Un parque o una laguna puede figurar como residencial.">
          El censo dice cuántas viviendas hay en cada radio, pero no en qué parte. Si el parque está dentro de una zona poblada, le tocan algunas.
          Lo mismo pasa con una zona industrial.
        </Limit>
      </Section>

      <Section title="Los valores que usamos">
        <p>
          Los elegimos nosotros, probándolos sobre el mapa con dos años de Hechos, y <strong>pueden cambiar</strong>. La tabla sale del mismo archivo que colorea el mapa, así que muestra siempre los que están en uso.
        </p>
        <Table caption="Parámetros del índice" head={["Parámetro", "Valor"]}>
          <Parameter name="Tamaño del hexágono" value={values?.cellArea ?? missing}>
            La superficie de cada uno.
          </Parameter>
          <Parameter name="Vecinos" value={values?.neighbors ?? missing}>
            Cuánto pesa un Hecho en los hexágonos de alrededor. En el suyo pesa 1.
          </Parameter>
          <Parameter name="Vida media" value={values?.halfLife ?? missing}>
            Cada cuánto baja a la mitad el peso de un Hecho.
          </Parameter>
          <Parameter name="Corte" value={values?.cutoff ?? missing}>
            Desde cuándo un Hecho deja de contar.
          </Parameter>
          <Parameter name="Mínimo de datos" value={values?.minData ?? missing}>
            Con menos, faltan datos para dar una Franja.
          </Parameter>
          <Parameter name="Franjas" value={values?.bands ?? missing}>
            Cuántas son y cómo se reparten.
          </Parameter>
          <Parameter name="Ubicados solo por Barrio" value={values ? (values.neighborhoodRadius ?? "No cuentan") : missing}>
            Hasta qué distancia del punto del barrio se reparte cada uno.
          </Parameter>
          <Parameter name="Mínimo de viviendas" value={values?.minDwellings ?? missing}>
            Con menos, el hexágono es no residencial.
          </Parameter>
        </Table>
      </Section>

      <Section title="Fuentes y licencias">
        <Table caption="Fuentes y licencias" head={["Fuente", "Licencia"]}>
          <Source name="Medios digitales de la zona" licence="De cada medio">
            Los Hechos. Mostramos el medio, la fecha y el enlace, nunca el título ni el texto de la nota.
          </Source>
          <Source
            name={census?.name ?? CENSUS_SOURCE.name}
            licence={
              <>
                <ExternalLink href="https://creativecommons.org/licenses/by/4.0/deed.es">CC-BY 4.0</ExternalLink>, según la descripción de los datos
              </>
            }
          >
            Las viviendas por Radio censal del censo 2022. {census?.attribution ?? CENSUS_SOURCE.attribution},{" "}
            <ExternalLink href="https://source.coop/nlebovits/censo-argentino">censo-argentino</ExternalLink>, versión {census?.version ?? missing}. Cambios:
            elegimos los radios que tocan Gran Santa Fe, dejamos solo el código, las viviendas y la forma de cada uno, y redondeamos las
            coordenadas.
          </Source>
          {otherSources.map(({ id, name, attribution, version }) => (
            <Source key={id} name={name} licence="Ver la fuente">
              {attribution}, versión {version}.
            </Source>
          ))}
          <Source
            name={areaSource?.name ?? "IGN"}
            licence={<ExternalLink href="https://www.ign.gob.ar/descargas/tyc1.html">Términos de uso del IGN</ExternalLink>}
          >
            El límite de Gran Santa Fe. {areaSource?.attribution ?? "Instituto Geográfico Nacional de la República Argentina"}. Datos del{" "}
            {areaSource ? formatDay(areaSource.version) : missingText(area)}. Unimos los municipios de Santa Fe y Santo Tomé.
          </Source>
          <Source name="Georef" licence={<ExternalLink href="https://creativecommons.org/licenses/by/4.0/deed.es">CC-BY 4.0</ExternalLink>}>
            La ubicación de las direcciones. <ExternalLink href="https://datosgobar.github.io/georef-ar-api/">API del Estado argentino</ExternalLink>.
          </Source>
          <Source name="OpenStreetMap" licence={<ExternalLink href="https://www.openstreetmap.org/copyright">ODbL</ExternalLink>}>
            Las direcciones que Georef no encuentra y los datos del mapa de fondo. © colaboradores de OpenStreetMap.
          </Source>
        </Table>
      </Section>
    </>
  );
}

/** The severities of the taxonomy, worst first, each with its crime types. `otro` has none. */
const SEVERITIES = [...new Set(CRIME_TYPE_CODES.flatMap((type) => CRIME_TYPES[type].severity ?? []))]
  .sort((a, b) => b - a)
  .map((severity) => ({ severity, types: CRIME_TYPE_CODES.filter((type) => CRIME_TYPES[type].severity === severity) }));

/** Three made-up Incidents, weighted with the parameters in use. The one in a neighboring Cell is left out when neighbors do not count. */
function Example({ parameters, missing }: { parameters: SecurityLayerExport["parameters"] | undefined; missing: string }) {
  const weights = parameters && exampleWeights(parameters);
  const incidents = [
    { type: "robo_con_arma", when: "hoy", where: "en el hexágono", ageWeight: 1, ringWeight: 1 },
    { type: "hurto", when: weights?.old.ageText ?? "hace un tiempo", where: "en el hexágono", ageWeight: weights?.old.ageWeight, ringWeight: 1 },
    { type: "herido_arma_fuego", when: "hoy", where: "en un hexágono vecino", ageWeight: 1, ringWeight: weights?.neighbor.ringWeight },
  ] as const;
  const rows = incidents.filter(({ ringWeight }) => ringWeight !== 0);
  const product = ({ type, ageWeight, ringWeight }: (typeof rows)[number]) =>
    ageWeight === undefined || ringWeight === undefined ? undefined : CRIME_TYPES[type].severity * ageWeight * ringWeight;
  const sum = rows.reduce<number | undefined>((total, row) => {
    const contribution = product(row);
    return total === undefined || contribution === undefined ? undefined : total + contribution;
  }, 0);
  const text = (value: number | undefined) => (value === undefined ? missing : formatWeight(value));

  return (
    <>
      <Subheading>Un ejemplo inventado</Subheading>
      <Table
        caption="Lo que aporta cada Hecho del ejemplo"
        head={["Hecho", "Cuenta", "Aporte"]}
        foot={
          <tr className="font-semibold">
            <th scope="row" colSpan={2} className="py-2 text-left font-semibold">
              Suma ponderada
            </th>
            <td className="py-2 text-right">{text(sum)}</td>
          </tr>
        }
      >
        {rows.map((row) => (
          <tr key={row.type}>
            <TableCell>
              {CRIME_TYPES[row.type].label}{" "}
              <span className="block text-label text-ink-soft">
                {row.when}, {row.where}
              </span>
            </TableCell>
            <TableCell>
              {CRIME_TYPES[row.type].severity} × {text(row.ageWeight)} × {text(row.ringWeight)}
            </TableCell>
            <td className="py-2 text-right align-top">{text(product(row))}</td>
          </tr>
        ))}
      </Table>
    </>
  );
}
