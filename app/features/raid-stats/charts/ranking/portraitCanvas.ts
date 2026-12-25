import { getCombatStyleGroupRosterIds } from '~/utils/combatStyle';
import type { ReadableSheet } from '~/utils/iconSheet';

const SIZE = 120;

/** A student's portrait on its attack-type color, drawn for a WebGL texture; students with two combat styles get the diagonal pair of CombatStylePortrait. Null when the student is not on the sheet. */
export function drawPortrait({ index, image }: ReadableSheet, studentId: number, background: string): HTMLCanvasElement | null {
  const ids = getCombatStyleGroupRosterIds(studentId);
  const canvas = document.createElement('canvas');
  canvas.width = SIZE;
  canvas.height = SIZE;
  const context = canvas.getContext('2d');
  if (!context || !index.items[String(ids[0])]) return null;
  context.beginPath();
  context.roundRect(0, 0, SIZE, SIZE, SIZE * 0.1);
  context.clip();
  context.fillStyle = background;
  context.fillRect(0, 0, SIZE, SIZE);
  const draw = (id: number, offset: number, size: number) => {
    const cell = index.items[String(id)];
    if (cell) context.drawImage(image, cell[0], cell[1], index.cell[0], index.cell[1], offset, offset, size, size);
  };
  if (ids.length !== 2) {
    draw(ids[0], 0, SIZE);
    return canvas;
  }
  const half = SIZE * 0.72;
  for (const [id, offset, corner] of [
    [ids[0], 0, 0],
    [ids[1], SIZE - half, SIZE],
  ]) {
    context.save();
    context.beginPath();
    context.moveTo(corner, corner);
    context.lineTo(SIZE, 0);
    context.lineTo(0, SIZE);
    context.clip();
    draw(id, offset, half);
    context.restore();
  }
  context.strokeStyle = '#fff';
  context.lineWidth = SIZE / 24;
  context.beginPath();
  context.moveTo(SIZE, 0);
  context.lineTo(0, SIZE);
  context.stroke();
  return canvas;
}
