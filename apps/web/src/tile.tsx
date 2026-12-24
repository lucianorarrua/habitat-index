import type { CrimeType } from "@habitat/shared";
import type { ReactNode } from "react";
import { type CrimeGroupId, groupOf, type SeverityBand, severityBand } from "./crime-groups.ts";
import type { BandCounts } from "./marks.ts";

/** What each figure is drawn with: `figure` is the shape, `ground` the cuts that let the tile show through. */
type Ink = { figure: string; ground: string };

/** One flat silhouette per group on a 24x24 grid, to be understood at 24px without a legend (DESIGN.md, "Baldosa"). */
const FIGURES: Record<CrimeGroupId, (ink: Ink) => ReactNode> = {
  // A cross.
  homicide: ({ figure }) => <path d="M10 3H14V8H19V12H14V21H10V12H5V8H10Z" fill={figure} />,
  // A pistol.
  firearm: ({ figure }) => <path d="M2.5 6H21.5V11H12.5L11.5 14.5H9L7.8 20H2.8L5 11H2.5Z" fill={figure} />,
  // A mask.
  robbery: ({ figure, ground }) => (
    <>
      <path d="M2 8C5 6.6 9 6.8 12 8.8C15 6.8 19 6.6 22 8C22 13.5 19.8 17 16.6 17C14.4 17 13.2 15 12 13.6C10.8 15 9.6 17 7.4 17C4.2 17 2 13.5 2 8Z" fill={figure} />
      <path d="M5 11.6A2.6 2.6 0 0 1 10 11.6A3.4 3.4 0 0 1 5 11.6ZM14 11.6A2.6 2.6 0 0 1 19 11.6A3.4 3.4 0 0 1 14 11.6Z" fill={ground} />
    </>
  ),
  // A fist.
  assault: ({ figure }) => (
    <path
      d="M3 9.2A2 2 0 0 1 7 9.2V12.4H3ZM7.7 6.4A2 2 0 0 1 11.7 6.4V12.4H7.7ZM12.4 6.4A2 2 0 0 1 16.4 6.4V12.4H12.4ZM17.1 8A2 2 0 0 1 21.1 8V13.6H17.1ZM3 13.2H13.2A2.1 2.1 0 0 1 13.2 17.2H9.6V18H14.2A3 3 0 0 0 16.6 14.4H21.1V16.4A6 6 0 0 1 18.4 21.4V23H6.4V20.6A6 6 0 0 1 3 15.6Z"
      fill={figure}
    />
  ),
  // A wallet.
  theft: ({ figure, ground }) => (
    <>
      <path d="M5 3.5L17 2L18 6H5ZM2 7H20V10.4H15.5A3.6 3.6 0 0 0 15.5 17.6H20V21H2ZM15.6 11.8H22.4V16.2H15.6A2.2 2.2 0 0 1 15.6 11.8Z" fill={figure} />
      <circle cx="16.4" cy="14" r="1" fill={ground} />
    </>
  ),
  // A car.
  vehicle: ({ figure, ground }) => (
    <>
      <path d="M6.4 4.5H17.6L20 10.6H22V18.4H20.4V21H16.8V18.4H7.2V21H3.6V18.4H2V10.6H4Z" fill={figure} />
      <path d="M8 6.8H16L17.4 10.6H6.6ZM4.4 13H7.6V15.4H4.4ZM16.4 13H19.6V15.4H16.4Z" fill={ground} />
    </>
  ),
  // A broken pane.
  damage: ({ figure, ground }) => (
    <>
      <path d="M2.5 2.5H21.5V21.5H2.5Z" fill={figure} />
      <path d="M12 5L13.6 9L18.6 6.6L15.8 11.2L19 13.6L14.8 14.4L15 19L11.4 15.4L7 18L8.6 13.2L5 11L9.4 9.8Z" fill={ground} />
    </>
  ),
  // A capsule.
  drugs: ({ figure, ground }) => (
    <g transform="rotate(-45 12 12)">
      <rect x="2" y="7" width="20" height="10" rx="5" fill={figure} />
      <path d="M13.2 9H17A3 3 0 0 1 17 15H13.2Z" fill={ground} />
    </g>
  ),
  other: () => null,
};

const LIGHT = "var(--color-surface)";

const TONES: Record<SeverityBand | "none" | "neutral", Ink> = {
  low: { ground: "var(--color-severity-low)", figure: "var(--color-severity-low-figure)" },
  mid: { ground: "var(--color-severity-mid)", figure: "var(--color-figure-light)" },
  high: { ground: "var(--color-severity-high)", figure: "var(--color-figure-light)" },
  none: { ground: LIGHT, figure: "var(--color-ink-soft)" },
  neutral: { ground: LIGHT, figure: "var(--color-shell)" },
};

function TileSvg({ group, tone, size }: { group: CrimeGroupId; tone: keyof typeof TONES; size: number }) {
  const ink = TONES[tone];
  // The pale tiles need their own edge to stand out from the map; the light joint outside separates neighbours.
  const edge = tone === "low" || tone === "none" ? ink.figure : ink.ground;
  return (
    <svg className="block shrink-0" width={size} height={size} viewBox="-1.5 -1.5 27 27" aria-hidden="true">
      <rect x="-1.5" y="-1.5" width="27" height="27" fill={LIGHT} />
      <rect width="24" height="24" fill={ink.ground} stroke={edge} strokeWidth="1.2" />
      <g transform="translate(1.6 1.6) scale(0.867)">{FIGURES[group](ink)}</g>
    </svg>
  );
}

/** A crime type's tile: the figure says its group and the colour its severity. */
export const IncidentTile = ({ type, size }: { type: CrimeType; size: number }) => (
  <TileSvg group={groupOf(type)} tone={severityBand(type) ?? "none"} size={size} />
);

/**
 * The Incidents of one exact point: the gravest one's tile, with their number at the corner when there are several.
 * It must not look like a cluster, because no zoom takes them apart: pressing it opens the detail.
 */
export const PlaceTile = ({ type, count, size }: { type: CrimeType; count: number; size: number }) => (
  <span className="relative block">
    <IncidentTile type={type} size={size} />
    {count > 1 && (
      <span className="absolute -top-2.5 -right-2.5 grid h-5 min-w-5 place-items-center rounded-full border-[1.5px] border-surface bg-ink px-1 text-credit leading-none font-bold text-surface tabular-nums">
        {count}
      </span>
    )}
  </span>
);

/** A group's tile where no severity applies, as in the filters: a group holds types of different severities. */
export const GroupTile = ({ group, size }: { group: CrimeGroupId; size: number }) => <TileSvg group={group} tone="neutral" size={size} />;

export const clusterLook = (count: number) =>
  count < 10 ? { size: 34, fontSize: 14 } : count < 50 ? { size: 42, fontSize: 16 } : { size: 50, fontSize: 17 };

/** Several Incidents in one mark. The ground stays neutral whatever the count: it counts reports, it does not judge the area. */
export function ClusterTile({ count, bands }: { count: number; bands: BandCounts }) {
  const { size, fontSize } = clusterLook(count);
  return (
    <span
      className="flex flex-col border-[1.5px] border-ink bg-surface text-ink outline-2 outline-surface"
      style={{ width: size, height: size, minWidth: size, fontSize }}
    >
      <span className="grid flex-1 place-items-center leading-none font-bold tabular-nums">{count}</span>
      <span className="flex h-2 border-t border-ink">
        <span className="bg-severity-low" style={{ flexGrow: bands.low }} />
        <span className="bg-severity-mid" style={{ flexGrow: bands.mid }} />
        <span className="bg-severity-high" style={{ flexGrow: bands.high }} />
      </span>
    </span>
  );
}
