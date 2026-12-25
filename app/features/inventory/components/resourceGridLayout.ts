import type { CSSProperties } from 'react';

/** Fixed-size icon columns; the space left over goes between them, so both edges line up with the page. */
export const RESOURCE_GRID_CLASS = 'grid justify-between gap-1';
export const resourceGridStyle = (size: number): CSSProperties => ({ gridTemplateColumns: `repeat(auto-fill, calc(${size * 0.25}rem + 4px))` });
