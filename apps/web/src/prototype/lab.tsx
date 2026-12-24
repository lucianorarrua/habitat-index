// PROTOTYPE (#45), never on main. Nine variants of the security Layer (3 Cell sizes × 3 smoothings) on the real map,
// with the minimum of data and the dwellings threshold on top. Everything chosen is in the URL.
import type { SecurityLayerExport } from "@habitat/shared";
import { useEffect, useMemo, useState } from "react";
import type { Load } from "../use-export.ts";
import { type Choice, computeLayer, computeStats, type Data, loadData, type Stats } from "./compute.ts";

const SIZES = [9, 8, 7];
const SIZE_LABEL: Record<number, string> = { 9: "9 · 0,1 km²", 8: "8 · 0,7 km²", 7: "7 · 5 km²" };
const RINGS = [0, 1, 2];
const RING_LABEL = ["sin vecinas", "1 anillo", "2 anillos"];
const VARIANTS = SIZES.flatMap((size) => RINGS.map((rings) => ({ size, rings })));
const DWELLINGS = [0, 2, 5, 10, 20, 35, 50, 100, 200];

function choiceFromUrl(): Choice & { paint: boolean } {
  const url = new URLSearchParams(location.search);
  const number = (key: string, fallback: number, valid: (n: number) => boolean) => {
    const value = Number(url.get(key) ?? fallback);
    return valid(value) ? value : fallback;
  };
  return {
    size: number("size", 8, (n) => SIZES.includes(n)),
    rings: number("rings", 1, (n) => RINGS.includes(n)),
    min: number("min", 2, (n) => n > 0),
    dwellings: number("dwellings", 10, (n) => n >= 0),
    paint: url.get("paint") === "1",
  };
}

export function useLab(urbanArea: string) {
  const [data, setData] = useState<Data>();
  const [choice, setChoice] = useState(choiceFromUrl);
  const [layer, setLayer] = useState<Load<SecurityLayerExport>>({ status: "loading" });
  const [stats, setStats] = useState<Stats[]>([]);
  const { size, rings, min, dwellings, paint } = choice;

  useEffect(() => void loadData(urbanArea).then(setData), [urbanArea]);
  useEffect(() => {
    const url = new URL(location.href);
    for (const [key, value] of Object.entries({ size, rings, min, dwellings, paint: Number(paint) })) url.searchParams.set(key, String(value));
    history.replaceState(history.state, "", url);
  }, [size, rings, min, dwellings, paint]);
  useEffect(() => {
    if (!data) return;
    let cancelled = false;
    computeLayer(data, { size, rings, min, dwellings }).then(
      (computed) => !cancelled && setLayer({ status: "ready", data: computed }),
      (error: unknown) => {
        console.error(error);
        if (!cancelled) setLayer({ status: "failed" });
      },
    );
    return () => {
      cancelled = true;
    };
  }, [data, size, rings, min, dwellings]);
  useEffect(() => {
    if (!data) return;
    let cancelled = false;
    void Promise.all(VARIANTS.map((variant) => computeStats(data, { ...variant, min, dwellings }))).then((all) => !cancelled && setStats(all));
    return () => {
      cancelled = true;
    };
  }, [data, min, dwellings]);

  // The map draws these in blue: `cellFeatures` leaves them out.
  const painted = useMemo(
    () => (layer.status === "ready" ? { ...layer, data: Object.assign({ ...layer.data }, { paintsNonResidential: paint }) } : layer),
    [layer, paint],
  );
  return { layer: painted, lab: { choice, setChoice, stats } };
}

type LabProps = ReturnType<typeof useLab>["lab"];

const percent = (part: number, whole: number) => (whole === 0 ? "–" : `${Math.round((part / whole) * 100)} %`);
const day = (iso: string) => iso.split("-").reverse().join("/");

export function LabBar({ choice, setChoice, stats }: LabProps) {
  const [isOpen, setIsOpen] = useState(false);
  const at = VARIANTS.findIndex(({ size, rings }) => size === choice.size && rings === choice.rings);
  const set = (change: Partial<typeof choice>) => setChoice((previous) => ({ ...previous, ...change }));
  const go = (step: number) => set(VARIANTS[(at + step + VARIANTS.length) % VARIANTS.length]!);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const step = { ArrowLeft: -1, ArrowRight: 1 }[event.key];
      // On the map the arrows move it.
      if (!step || (document.activeElement as HTMLElement | null)?.matches("input, textarea, select, canvas, [contenteditable]")) return;
      go(step);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  });

  const now = stats[at];
  const arrow = "grid size-8 place-items-center rounded bg-white/15 text-lg hover:bg-white/30";
  return (
    <div className="fixed bottom-7 left-[calc(50%+174px)] z-40 max-h-[60vh] w-max max-w-[calc(100vw-372px)] -translate-x-1/2 overflow-auto rounded-xl border-2 border-fuchsia-400 bg-neutral-950 px-3 py-2 text-[13px] text-white tabular-nums shadow-2xl max-desktop:left-1/2 max-desktop:max-w-[96vw]">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <div className="flex items-center gap-2">
          <button type="button" className={arrow} onClick={() => go(-1)} aria-label="Variante anterior">←</button>
          <strong className="w-44 text-center">{SIZE_LABEL[choice.size]}, {RING_LABEL[choice.rings]}</strong>
          <button type="button" className={arrow} onClick={() => go(1)} aria-label="Variante siguiente">→</button>
        </div>
        <label className="flex items-center gap-2">
          Mínimo de datos
          <input type="range" min={0.25} max={8} step={0.25} value={choice.min} onChange={(event) => set({ min: Number(event.target.value) })} />
          <strong className="w-8">{choice.min.toLocaleString("es")}</strong>
        </label>
        <label className="flex items-center gap-2">
          Viviendas/km²
          <select className="rounded bg-neutral-800 px-1 py-0.5" value={choice.dwellings} onChange={(event) => set({ dwellings: Number(event.target.value) })}>
            {[...new Set([...DWELLINGS, choice.dwellings])].sort((a, b) => a - b).map((value) => <option key={value}>{value}</option>)}
          </select>
        </label>
        <label className="flex items-center gap-1.5">
          <input type="checkbox" className="size-4 appearance-auto accent-fuchsia-500" checked={choice.paint} onChange={(event) => set({ paint: event.target.checked })} />
          <span className="inline-block size-3 rounded-sm bg-[#4a7fd0]" /> No residenciales
        </label>
        <button type="button" className="rounded bg-white/15 px-2 py-1 hover:bg-white/30" onClick={() => setIsOpen(!isOpen)}>{isOpen ? "Ocultar tabla" : "Ver tabla"}</button>
      </div>
      {isOpen && (
        <table className="mt-2 w-full text-right [&_td]:px-2 [&_td]:py-0.5 [&_th]:px-2 [&_th]:font-normal [&_th]:text-neutral-400">
          <thead>
            <tr>
              <th className="text-left">Variante</th>
              <th>Residenciales</th>
              <th>Sin datos suf.</th>
              <th>Con Franja</th>
              <th title="Con Franja y un solo Hecho que aporta">Un solo Hecho</th>
              <th title="Un Hecho aporta más de la mitad de la suma, incluidas las de un solo Hecho">Uno pesa &gt; 50 %</th>
              <th>Zonas</th>
              <th title="Celdas con Franja sin ninguna vecina de su misma Franja">Celdas sueltas</th>
            </tr>
          </thead>
          <tbody>
            {VARIANTS.map(({ size, rings }, i) => {
              const row = stats[i];
              return (
                <tr key={i} className={`cursor-pointer hover:bg-white/15 ${i === at ? "bg-fuchsia-700" : ""} ${i % 3 === 0 ? "border-t border-white/20" : ""}`} onClick={() => set({ size, rings })}>
                  <td className="text-left">{SIZE_LABEL[size]}, {RING_LABEL[rings]}</td>
                  {row ? (
                    <>
                      <td>{row.residential}</td>
                      <td>{percent(row.residential - row.banded, row.residential)}</td>
                      <td>{row.banded}</td>
                      <td>{row.single}</td>
                      <td>{row.dominated} ({percent(row.dominated, row.banded)})</td>
                      <td>{row.zones}</td>
                      <td>{row.alone} ({percent(row.alone, row.banded)})</td>
                    </>
                  ) : (
                    <td colSpan={7}>calculando…</td>
                  )}
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
      {now && (
        <p className="mt-1">
          {percent(now.residential - now.banded, now.residential)} de las {now.residential} residenciales sin datos suficientes · {now.banded} con Franja, {now.single} por un solo Hecho y {now.dominated} con uno que pesa más de la mitad · {now.zones} Zonas, {now.alone} de una sola Celda
        </p>
      )}
      {now && (
        <p className="mt-1 text-neutral-400">
          {now.incidents} Hechos entran al índice, del {day(now.from)} al {day(now.to)}. {now.inNonResidential} caen en alguna de las {now.nonResidential} Celdas no residenciales.
        </p>
      )}
    </div>
  );
}
