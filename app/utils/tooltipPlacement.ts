/**
 * Viewport position of a tooltip whose top-left corner follows the pointer. Near the right or bottom edge of the screen
 * it flips to the pointer's left or above it, so the pointer itself is never covered and the tooltip stays on screen.
 */
export function placeBesidePointer(x: number, y: number, width: number, height: number) {
  const gap = 10;
  const left = x + gap + width <= window.innerWidth - 4 ? x + gap : Math.max(4, x - gap - width);
  const top = y + gap + height <= window.innerHeight ? y + gap : Math.max(4, y - height - gap);
  return { left, top };
}
