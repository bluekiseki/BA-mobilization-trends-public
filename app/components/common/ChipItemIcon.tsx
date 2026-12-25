import type { ReactNode } from 'react';

const FILTER_ID = 'chip-item-icon-inner-stroke';

// The rarity-coloured tile behind the icon is dropped; an unpicked icon keeps a grey stroke drawn just inside its own edge over a faint grey copy of the picture
const NO_TILE = '[&_.rounded-md]:!bg-transparent';
// Written out in full (not built from FILTER_ID) so Tailwind can find the class
const OUTLINE_ONLY = '[&_img]:[filter:url(#chip-item-icon-inner-stroke)]';

/** Defines the inner-stroke SVG filter used by ChipItemIcon. Render it once next to the chips. */
export function ChipIconFilter() {
  return (
    <svg width="0" height="0" className="absolute" aria-hidden="true" focusable="false">
      <filter id={FILTER_ID} colorInterpolationFilters="sRGB">
        <feMorphology in="SourceAlpha" operator="erode" radius="1" result="eroded" />
        <feComposite in="SourceAlpha" in2="eroded" operator="out" result="edge" />
        <feFlood floodColor="#a3a3a3" result="grey" />
        <feComposite in="grey" in2="edge" operator="in" result="stroke" />
        <feColorMatrix in="SourceGraphic" type="saturate" values="0" result="mono" />
        <feComponentTransfer in="mono" result="faint">
          <feFuncA type="linear" slope="0.3" />
        </feComponentTransfer>
        <feMerge>
          <feMergeNode in="faint" />
          <feMergeNode in="stroke" />
        </feMerge>
      </filter>
    </svg>
  );
}

/** An item icon inside a filter chip: plain when the chip is picked, an inner outline when it is not (unless `alwaysColored`). */
export function ChipItemIcon({ picked, alwaysColored = false, children }: { picked: boolean; alwaysColored?: boolean; children: ReactNode }) {
  return <span className={`pointer-events-none shrink-0 ${NO_TILE} ${picked || alwaysColored ? '' : OUTLINE_ONLY}`}>{children}</span>;
}
