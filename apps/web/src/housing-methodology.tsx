import type { HousingCostLayerExport } from "@habitat/shared";
import { HATCHED_SAMPLE } from "./ground.ts";
import { PriceScale } from "./housing-block.tsx";
import { isPriced, LISTINGS_TEXT, PRICES_LOAD_ERROR_MESSAGE } from "./housing-cost-layer.ts";
import { housingValues } from "./methodology.ts";
import { Limit, MissingValues, missingText, Parameter, Section, Table, Unbanded } from "./methodology-parts.tsx";
import type { Load } from "./use-export.ts";

export const HOUSING_TITLE = "Cómo se calcula el Índice de costo de vivienda";

/** The part of the methodology page about the prices. It reads the same without the Layer: only its values are missing. */
export function HousingMethodology({ layer, onRetry }: { layer: Load<HousingCostLayerExport>; onRetry: () => void }) {
  const data = layer.status === "ready" ? layer.data : undefined;
  const values = data && housingValues(data);
  const missing = missingText(layer);
  // While the values are missing, the page explains the usual case.
  const countsNeighbors = data?.parameters.neighborRingWeights.length !== 0;

  return (
    <>
      <MissingValues message={layer.status === "failed" ? PRICES_LOAD_ERROR_MESSAGE : undefined} onRetry={onRetry} />
      <p>
        El <strong>Índice de costo de vivienda</strong> compara partes de Gran Santa Fe entre sí, según el precio por m² que piden los avisos de
        venta. No dice cuánto vale una vivienda en particular ni si conviene comprarla.
      </p>
      <p>Mes de los datos: {values?.month ?? missing}.</p>

      <Section title="De dónde salen los precios">
        <p>
          De {LISTINGS_TEXT[data?.listingSource ?? "property_search"]}. Una vez por mes se toman los que están activos ese día. De cada{" "}
          <strong>Aviso</strong> se usan el tipo de inmueble, el precio, la superficie cubierta y la ubicación aproximada.
        </p>
        <p>
          La cuenta es pública, pero los avisos no se publican: solo mostramos la mediana y cuántos la respaldan. Por eso cualquiera puede
          revisar cómo se calcula, pero no repetirlo desde el origen solo con lo que hay en el repositorio.
        </p>
        <p>
          Cuentan las casas, los departamentos y los PH en venta, con precio en dólares y superficie cubierta. Los PH cuentan como departamentos.
          No cuentan:
        </p>
        <ul className="flex list-disc flex-col gap-2 pl-5">
          <li>
            <strong>Lo que no es una vivienda,</strong> como los terrenos, las cocheras y los locales, ni los alquileres.
          </li>
          <li>
            <strong>Los que no dicen la superficie cubierta.</strong> Dividir por la total sumaría el terreno.
          </li>
          <li>
            <strong>Los que piden otra moneda.</strong> No la convertimos.
          </li>
          <li>
            <strong>Los repetidos.</strong> Si coinciden el lugar, el precio y la superficie, cuentan una sola vez.
          </li>
          <li>
            <strong>Los de un precio de relleno:</strong> los formados solo por unos, de tres cifras o más, como 111.111, y 123.456 y 1.234.567
            exactos. Los demás cuentan, también 99.999 o 222.222, porque pueden ser reales.
          </li>
          <li>
            <strong>Los de un precio imposible:</strong> menos de {values?.minPrice ?? missing} o más de {values?.maxPrice ?? missing} dólares por m².
            Suelen ser errores de carga.
          </li>
          <li>
            <strong>Los de afuera</strong> del límite de Gran Santa Fe.
          </li>
        </ul>
      </Section>

      <Section title="Cómo se arma el precio de un hexágono">
        <p>
          Los hexágonos son los mismos que los del Índice de seguridad. En cada aviso se divide el precio por los m² cubiertos, y en cada hexágono
          se toma la <strong>mediana ponderada</strong>: el precio que deja a cada lado la mitad del peso de los avisos. Por ejemplo, si cinco avisos
          que pesan lo mismo piden 800, 900, 1.000, 1.200 y 3.000 dólares por m², la mediana es 1.000. Uno muy alto o muy bajo casi no la mueve.
        </p>
        <p>
          Un aviso pesa 1 en su hexágono.{" "}
          {countsNeighbors
            ? `En los de alrededor pesa menos (${values?.neighbors ?? missing}), porque la ubicación es aproximada y los precios no cambian de golpe al cruzar una línea.`
            : "En los de alrededor no cuenta."}{" "}
          Para dar un precio, los pesos tienen que sumar {values?.minListings ?? missing} o más.
        </p>
        <p>
          Para hacer la cuenta, los avisos se ordenan del precio más bajo al más alto y se van sumando sus pesos: la mediana es el primer precio con el
          que la suma pasa la mitad del total. Si la suma da justo la mitad, es el punto medio entre ese precio y el siguiente. El resultado se redondea
          a dólares enteros.
        </p>
      </Section>

      <Section title="Todas, casas y departamentos">
        <p>
          La cuenta se hace tres veces: con todas las viviendas, solo con casas y solo con departamentos. «Todas» mezcla los dos tipos, y el m² de un
          departamento suele costar más que el de una casa. Entonces, donde predominan los departamentos el precio sube también por eso. Para
          comparar el mismo tipo de vivienda, conviene elegirlo en el mapa.
        </p>
      </Section>

      <Section title="Qué es una Franja de precio">
        <p>
          Los hexágonos con precio se ordenan y se reparten en <strong>Franjas</strong>: la 1 reúne los precios más altos, y la última, los más bajos.
          Son {values?.bands ?? missing}. Cada tipo de vivienda tiene las suyas, así que el mismo color no es el mismo precio en los tres mapas. Dos
          hexágonos con el mismo precio llevan siempre la misma Franja.
        </p>
        {data && data.byDwellingType.all.cells.some(isPriced) ? (
          <div className="text-label">
            <PriceScale layer={data} type="all" />
            <p className="mt-2 text-ink-soft">Con todas las viviendas, en dólares por m² cubierto.</p>
          </div>
        ) : (
          <p>Escala de Franjas: {missing}.</p>
        )}
        <p>
          La Franja es <strong>relativa</strong>: compara partes de Gran Santa Fe entre sí. Que un precio sea más alto o más bajo no quiere decir que el
          lugar sea mejor ni peor.
        </p>
      </Section>

      <Section title="Los hexágonos sin precio">
        <p>
          Hoy tienen precio {values?.priced.all ?? missing} hexágonos con todas las viviendas, {values?.priced.house ?? missing} con casas y{" "}
          {values?.priced.apartment ?? missing} con departamentos.
        </p>
        <Unbanded title="Con datos insuficientes" sample={HATCHED_SAMPLE}>
          No hay suficientes avisos cerca. No quiere decir que el precio sea bajo ni alto.
        </Unbanded>
        <Unbanded title="No residenciales">
          Casi no hay viviendas: menos de {values?.minDwellings ?? missing}, según el censo. Son los mismos que en el Índice de seguridad.
          {countsNeighbors && " Sus avisos cuentan igual para los hexágonos vecinos."}
        </Unbanded>
      </Section>

      <Section title="Los límites de los precios">
        <Limit title="Son precios pedidos, no de cierre.">Lo que se termina pagando puede ser menos.</Limit>
        <Limit title="La superficie es la que informa el aviso.">No la verificamos, y no todos miden igual.</Limit>
        <Limit title="La ubicación es aproximada.">Un aviso puede caer en el hexágono de al lado. Contar los vecinos lo suaviza, pero no lo corrige.</Limit>
        <Limit title="Con pocos avisos, el valor puede cambiar mucho de un mes a otro.">
          Alcanza con que entren o salgan algunos. Por eso cada hexágono dice cuántos lo respaldan.
        </Limit>
        <Limit title="No todo lo que se vende está en un aviso.">Donde se publica menos, hay menos hexágonos con precio.</Limit>
      </Section>

      <Section title="Los valores que usamos para los precios">
        <p>
          El mínimo de avisos y los topes se fijaron con la primera lectura completa, la de diciembre de 2026. La tabla sale del mismo archivo que
          colorea el mapa.
        </p>
        <Table caption="Parámetros del Índice de costo de vivienda" head={["Parámetro", "Valor"]}>
          <Parameter name="Tamaño del hexágono" value={values?.cellArea ?? missing}>
            La superficie de cada uno.
          </Parameter>
          <Parameter name="Vecinos" value={values?.neighbors ?? missing}>
            Cuánto pesa un aviso en los hexágonos de alrededor. En el suyo pesa 1.
          </Parameter>
          <Parameter name="Mínimo de avisos" value={values?.minListings ?? missing}>
            Sumando sus pesos. Con menos, no hay precio.
          </Parameter>
          <Parameter name="Precios posibles" value={values ? `${values.minPrice} a ${values.maxPrice}` : missing}>
            En dólares por m² cubierto. Los de afuera no cuentan.
          </Parameter>
          <Parameter name="Franjas" value={values?.bands ?? missing}>
            Cuántas son y cómo se reparten.
          </Parameter>
          <Parameter name="Mínimo de viviendas" value={values?.minDwellings ?? missing}>
            Con menos, el hexágono es no residencial.
          </Parameter>
        </Table>
      </Section>
    </>
  );
}
