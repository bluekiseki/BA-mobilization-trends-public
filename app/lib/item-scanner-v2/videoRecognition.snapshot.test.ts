import { describe, expect, it } from 'vitest';
import type { RgbaImage } from './gridDetector';
import { VideoRecognition, type IconRecognizer, type QuantityRecognizer, type VideoCell } from './videoRecognition';

function cell(x: number): VideoCell {
  return {
    x,
    y: 2,
    w: 40,
    h: 40,
    partial: false,
    empty: false,
    cutTop: 0,
    cutBottom: 0,
    cutSide: null,
    card: { aL: null, aR: null, top: null, bottom: null, topFull: null, bottomFull: null, slopeL: null, slopeR: null },
    cardFinal: { aL: null, aR: null, top: null, bottom: null, topFull: null, bottomFull: null, slopeL: null, slopeR: null },
  };
}

const image: RgbaImage = { data: new Uint8Array(100 * 100 * 4).fill(180), width: 100, height: 100 };

describe('VideoRecognition snapshot', () => {
  it('returns the newest tracked cells first and caches OCR per crop', () => {
    let iconCalls = 0;
    let quantityCalls = 0;
    const readIcon: IconRecognizer = (_image, currentCell) => {
      iconCalls++;
      return { icon: `Item_${currentCell.x}`, confidence: 1, score: 1 };
    };
    const readQuantity: QuantityRecognizer = () => {
      quantityCalls++;
      return { text: '5', confidence: 1 };
    };
    const recognition = new VideoRecognition(readIcon, readQuantity, 0.5, 0.5);
    recognition.push(image, 1, [{ id: 1, row: 0, col: 0, cell: cell(2) }]);
    recognition.push(image, 3, [{ id: 2, row: 1, col: 0, cell: cell(48) }]);

    expect(recognition.snapshot(2).map((item) => item.id)).toEqual([2, 1]);
    expect(recognition.snapshot(2).map((item) => item.id)).toEqual([2, 1]);
    expect(iconCalls).toBe(2);
    expect(quantityCalls).toBe(2);
  });

  it('hands crops to an outside reader and shows its readings without reading on the main thread', () => {
    const readIcon: IconRecognizer = () => {
      throw new Error('main-thread icon read');
    };
    const readQuantity: QuantityRecognizer = () => {
      throw new Error('main-thread quantity read');
    };
    const recognition = new VideoRecognition(readIcon, readQuantity, 0.5, 0.5);
    recognition.push(image, 1, [
      { id: 1, row: 0, col: 0, cell: cell(2) },
      { id: 2, row: 0, col: 1, cell: { ...cell(48), partial: true } },
    ]);

    const requests = recognition.previewRequests();
    expect(requests.map((request) => request.id)).toEqual([1]);
    expect(recognition.previewRequests()).toEqual([]);
    expect(recognition.snapshot(24, 0)).toEqual([]);

    recognition.applyPreview(1, { icon: 'Item_5', confidence: 1, score: 1 }, { text: '7', confidence: 1 });
    expect(recognition.snapshot(24, 0).map((item) => [item.id, item.icon, item.text])).toEqual([[1, 'Item_5', '7']]);
    expect(recognition.previewRequests()).toEqual([]);
  });
});
