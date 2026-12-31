import { useId } from "react";
import { type PriceWeight, weightsOf } from "./habitability.ts";

/** How much each datum weighs in the score: towards the name of one, that one weighs more. On the shell's green. */
export function WeightSlider({ priceWeight, onPriceWeightChange }: PriceWeight & { onPriceWeightChange: (priceWeight: number) => void }) {
  const id = useId();
  const weights = weightsOf(priceWeight);
  return (
    <div>
      <label htmlFor={id} className="block text-label font-semibold">
        Qué pesa más
      </label>
      <input
        id={id}
        type="range"
        className="h-11 w-full"
        min={0}
        max={100}
        step={5}
        value={priceWeight}
        aria-valuetext={`Hechos ${weights.incidents}, precio ${weights.price}`}
        aria-describedby={`${id}-note`}
        onChange={(event) => onPriceWeightChange(event.target.valueAsNumber)}
      />
      {/* The slider itself already says them. */}
      <div className="flex justify-between text-label tabular-nums" aria-hidden>
        <span>Hechos {weights.incidents}</span>
        <span>Precio {weights.price}</span>
      </div>
      <p id={`${id}-note`} className="mt-2 text-label text-shell-muted">
        Cambia el puntaje de cada hexágono y el orden de la lista. Los colores del mapa no cambian.
      </p>
    </div>
  );
}
