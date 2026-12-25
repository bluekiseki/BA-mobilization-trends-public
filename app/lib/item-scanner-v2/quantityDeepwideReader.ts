import type { RgbaImage } from './gridDetector.ts';
import { decodeQuantityCtc } from './quantityCtcDecoder.ts';
import type { Box, QuantityRecognizer } from './videoRecognition.ts';

const INPUT_WIDTH = 96;
const INPUT_HEIGHT = 32;
const OUTPUT_STEPS = 48;
const SYMBOLS = 13;

type DeepwideWasmExports = WebAssembly.Exports & {
  memory: WebAssembly.Memory;
  get_input: () => number;
  get_output: () => number;
  forward: () => void;
};

function validCell(image: RgbaImage, cell: Box): boolean {
  if (
    cell.empty ||
    cell.partial ||
    !Number.isFinite(cell.x) ||
    !Number.isFinite(cell.y) ||
    !Number.isFinite(cell.w) ||
    !Number.isFinite(cell.h) ||
    cell.w <= 0 ||
    cell.h <= 0 ||
    !Number.isInteger(image.width) ||
    !Number.isInteger(image.height) ||
    image.width <= 0 ||
    image.height <= 0 ||
    image.data.length < image.width * image.height * 4
  )
    return false;
  const width = Math.max(8, cell.w);
  const cropHeight = (width * 104) / 128;
  const cropTop = cell.y + cell.h / 2 - cropHeight / 2;
  return cell.x + (32 * width) / 128 >= 0 && cropTop + (69 * cropHeight) / 104 >= 0 && cell.x + (116 * width) / 128 <= image.width && cropTop + (102 * cropHeight) / 104 <= image.height;
}

function sampleGreen(image: RgbaImage, x: number, y: number): number {
  const left = Math.floor(x);
  const top = Math.floor(y);
  const fx = x - left;
  const fy = y - top;
  const read = (px: number, py: number): number => {
    if (px < 0 || py < 0 || px >= image.width || py >= image.height) return 207;
    return image.data[(py * image.width + px) * 4 + 1];
  };
  const topGreen = read(left, top) * (1 - fx) + read(left + 1, top) * fx;
  const bottomGreen = read(left, top + 1) * (1 - fx) + read(left + 1, top + 1) * fx;
  return topGreen * (1 - fy) + bottomGreen * fy;
}

/** Samples the original frame into the exact 96×32 ROI used by the deepwide trainer. */
export function preprocessDeepwideQuantity(image: RgbaImage, cell: Box, output: Float32Array): boolean {
  if (output.length !== INPUT_WIDTH * INPUT_HEIGHT || !validCell(image, cell)) return false;
  const left = cell.x;
  const top = cell.y;
  const cellWidth = Math.max(8, cell.w);
  const cropHeight = (cellWidth * 104) / 128;
  const cropTop = top + cell.h / 2 - cropHeight / 2;
  const deltaX = ((cellWidth * 84) / (128 * INPUT_WIDTH)) * 0.25;
  const deltaY = ((cropHeight * 33) / (104 * INPUT_HEIGHT)) * 0.25;

  for (let y = 0; y < INPUT_HEIGHT; y++) {
    const cropY = 69 + ((y + 0.5) * 33) / INPUT_HEIGHT;
    const sourceY = cropTop + (cropY * cropHeight) / 104 - 0.5;
    for (let x = 0; x < INPUT_WIDTH; x++) {
      const cropX = 32 + ((x + 0.5) * 84) / INPUT_WIDTH;
      const sourceX = left + (cropX * cellWidth) / 128 - 0.5;
      const green =
        (sampleGreen(image, sourceX - deltaX, sourceY - deltaY) +
          sampleGreen(image, sourceX + deltaX, sourceY - deltaY) +
          sampleGreen(image, sourceX - deltaX, sourceY + deltaY) +
          sampleGreen(image, sourceX + deltaX, sourceY + deltaY)) /
        4;
      output[y * INPUT_WIDTH + x] = (green / 255 - 0.5) * 2;
    }
  }
  return true;
}

/** The bare network: fill `input()` with one 96×32 sample, then `run()` returns softmax probabilities, 48 steps of 13 symbols. */
export interface DeepwideNetwork {
  input: () => Float32Array;
  run: () => Float32Array;
}

export const DEEPWIDE_INPUT_WIDTH = INPUT_WIDTH;
export const DEEPWIDE_INPUT_HEIGHT = INPUT_HEIGHT;
export const DEEPWIDE_OUTPUT_STEPS = OUTPUT_STEPS;

/** Loads the separate H32/W96 e32 network; this never consumes the V2 WASM ABI. */
export async function createDeepwideNetwork(bytes: Uint8Array): Promise<DeepwideNetwork> {
  const instance = await WebAssembly.instantiate(await WebAssembly.compile(new Uint8Array(bytes)), {});
  const exports = instance.exports as DeepwideWasmExports;
  const inputPointer = exports.get_input();
  const outputPointer = exports.get_output();
  const probabilities = new Float32Array(OUTPUT_STEPS * SYMBOLS);
  let memoryBuffer = exports.memory.buffer;
  let input = new Float32Array(memoryBuffer, inputPointer, INPUT_WIDTH * INPUT_HEIGHT);
  let output = new Float32Array(memoryBuffer, outputPointer, OUTPUT_STEPS * SYMBOLS);
  const refreshViews = (): void => {
    if (exports.memory.buffer === memoryBuffer) return;
    memoryBuffer = exports.memory.buffer;
    input = new Float32Array(memoryBuffer, inputPointer, INPUT_WIDTH * INPUT_HEIGHT);
    output = new Float32Array(memoryBuffer, outputPointer, OUTPUT_STEPS * SYMBOLS);
  };

  return {
    input: () => {
      refreshViews();
      return input;
    },
    run: () => {
      exports.forward();
      refreshViews();
      for (let time = 0; time < OUTPUT_STEPS; time++) {
        const offset = time * SYMBOLS;
        let maximum = Number.NEGATIVE_INFINITY;
        for (let symbol = 0; symbol < SYMBOLS; symbol++) maximum = Math.max(maximum, output[offset + symbol]);
        let total = 0;
        for (let symbol = 0; symbol < SYMBOLS; symbol++) {
          const probability = Math.exp(output[offset + symbol] - maximum);
          probabilities[offset + symbol] = probability;
          total += probability;
        }
        for (let symbol = 0; symbol < SYMBOLS; symbol++) probabilities[offset + symbol] /= total;
      }
      return probabilities;
    },
  };
}

/** Reads the "x123" quantity of an item cell. */
export async function createDeepwideQuantityReader(bytes: Uint8Array): Promise<QuantityRecognizer> {
  const network = await createDeepwideNetwork(bytes);
  return (image: RgbaImage, cell: Box): { text: string | null; confidence: number } => {
    if (!preprocessDeepwideQuantity(image, cell, network.input())) return { text: null, confidence: 0 };
    return decodeQuantityCtc(network.run(), OUTPUT_STEPS, true);
  };
}
