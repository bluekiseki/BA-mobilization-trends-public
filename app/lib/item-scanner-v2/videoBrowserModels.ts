import { cdn } from '~/utils/cdn';
import { cutCell } from './pipeline/crop.ts';
import { loadModels, type ModelsManifest } from './pipeline/modelsIO.ts';
import { createRecognizer } from './pipeline/recognize.ts';
import { createDeepwideNetwork, createDeepwideQuantityReader, type DeepwideNetwork } from './quantityDeepwideReader.ts';
import { DEEPWIDE_V2_E96_SELECTED_E91, DeepwideWebGpuQuantityEngine } from './quantityWebGpu.ts';
import { VideoRecognition, type Box, type QuantityRecognition, type IconRecognition, type IconRecognizer, type QuantityRecognizer, type VideoCell, type VideoTimingSink } from './videoRecognition.ts';
import type { CardEdges, RgbaImage } from './gridDetector.ts';
import { lastParts, score as scoreIcon } from './iconMatcher.ts';
import { ICON_DISCARD_THRESHOLD } from './recognitionPolicy';

/** Same value as ICON_DISCARD_THRESHOLD: a crop below it is not accepted on the spot, so the next stored crop of the cell is read. */
const ICON_THRESHOLD = ICON_DISCARD_THRESHOLD;
const QUANTITY_THRESHOLD = 0.994;
const PANEL = [196, 207, 211] as const;
const CARD_ART_URLS = ['n', 'r', 'sr', 'ssr'].map((rarity) => cdn(`/item-scanner-v2/cards/${rarity}.png`));
const WASM_URL = cdn('/item-scanner-v2/wasm/quantity_h32w96_deepwide_400k.wasm');
const GPU_WEIGHTS_URL = cdn('/item-scanner-v2/models/quantity_h32w96_deepwide_400k_v2_e96_selected_e91.gpu.bin');
/** Crops per WebGPU submission; keeps activation buffers near 200 MB. */
const GPU_CHUNK_SIZE = 128;

// Compact browser copy of the note, Blu-ray and choice groups used by the CLI's look-alike extension.
const GROUP_IDS: Record<string, string> = {
  'bd-0': '3000,3010,3020,3030,3040,3050,3060,3070,3080,3090,3100,3120',
  'bd-1': '3001,3011,3021,3031,3041,3051,3061,3071,3081,3091,3101,3121',
  'bd-2': '3002,3012,3022,3032,3042,3052,3062,3072,3082,3092,3102,3122',
  'bd-3': '3003,3013,3023,3033,3043,3053,3063,3073,3083,3093,3103,3123',
  'notes-0':
    '4000,4010,4020,4030,4040,4050,4060,4070,4080,4090,4100,4120,40000,40010,40014,40018,40022,40026,40030,40034,40038,60000,60004,60008,60009,60010,60011,60012,60013,60014,60015,60016,60017,100019,100031,150000,190000,10002004',
  'notes-1': '4001,4011,4021,4031,4041,4051,4061,4071,4081,4091,4101,4121,40001,40011,40015,40019,40023,40027,40031,40035,40039,60001,60005,100020,100032,150001,190001,10002005',
  'notes-2': '4002,4012,4022,4032,4042,4052,4062,4072,4082,4092,4102,4122,40002,40012,40016,40020,40024,40028,40032,40036,40040,60002,60006,100021,100033,150002,190002,10002006',
  'notes-3': '4003,4013,4023,4033,4043,4053,4063,4073,4083,4093,4103,4123,40003,40013,40017,40021,40025,40029,40033,40037,40041,60003,60007,100022,150003,190003,10002007',
  'notes-Piece': '9998',
  'notes-Ultimate': '9999',
  choice: '150028,150029,150030,150031,150032,150033,150041,150045,150048',
};
const ICON_GROUPS = new Map<string, string>(Object.entries(GROUP_IDS).flatMap(([group, ids]) => ids.split(',').map((id) => [`Item_${id}`, group])));

function groupOf(key: string): string | null {
  const known = ICON_GROUPS.get(key);
  if (known) return known;
  if (!key.startsWith('Item_')) return null;
  const id = Number(key.slice(5));
  return id >= 10_000 && id < 27_000 ? 'eleph' : null;
}

/** Downloads and decodes one card-art PNG; the crop needs the manifest, so it is applied later. Works in workers too. */
async function loadCardImage(url: string): Promise<ImageBitmap> {
  // CORS fetch, like a crossOrigin image: the pixels are read back below.
  const response = await fetch(url, { mode: 'cors' });
  if (!response.ok) throw new Error(`Failed to load card art: HTTP ${response.status}`);
  return createImageBitmap(await response.blob());
}

function cropCardArt(images: readonly ImageBitmap[], card: ModelsManifest['typicalCard']): Uint8Array[] {
  const x0 = card.aL - card.bottom * card.slope;
  const y0 = card.top;
  const width = Math.round(card.aR - card.top * card.slope - x0);
  const height = Math.round(card.bottom - card.top);
  const output: Uint8Array[] = [];
  for (const image of images) {
    const canvas = new OffscreenCanvas(128, 104);
    const context = canvas.getContext('2d', { willReadFrequently: true });
    if (!context) throw new Error('2D canvas is unavailable for card-art references.');
    context.fillStyle = `rgb(${PANEL[0]}, ${PANEL[1]}, ${PANEL[2]})`;
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(image, Math.round(x0), Math.round(y0), width, height);
    const rgba = context.getImageData(0, 0, 128, 104).data;
    const rgb = new Uint8Array(128 * 104 * 3);
    for (let i = 0; i < 128 * 104; i++) {
      rgb[i * 3] = rgba[i * 4];
      rgb[i * 3 + 1] = rgba[i * 4 + 1];
      rgb[i * 3 + 2] = rgba[i * 4 + 2];
    }
    output.push(rgb);
    image.close();
  }
  return output;
}

function createIconReader(models: ReturnType<typeof loadModels>, bgImages: Uint8Array[]): (image: RgbaImage, cell: VideoCell) => IconRecognition {
  const recognizer = createRecognizer(models, {
    colorWeight: 1,
    calibrationCells: 0,
    verifyCells: 0,
    prefilter: { enabled: true, multiplier: 1.1, minKeep: 10 },
    refine: { topK: 3, similar: { similarK: 10, group: groupOf } },
    bgImages,
  });
  const noEdges: CardEdges = {
    aL: null,
    aR: null,
    top: null,
    bottom: null,
    topFull: null,
    bottomFull: null,
    slopeL: null,
    slopeR: null,
  };
  const refByKey = new Map(models.refs.map((ref) => [ref.key, ref]));
  return (image, cell) => {
    if (cell.partial || cell.empty || cell.x < 0 || cell.y < 0 || cell.x + cell.w > image.width || cell.y + cell.h > image.height) return { icon: null, confidence: 0 };
    const crop = cutCell(image, cell, cell.cardFinal ?? noEdges);
    const result = recognizer.recognize([crop])[0];
    const top = result?.matches[0];
    if (!top) return { icon: null, confidence: 0 };
    const runnerUp = result.matches[1];
    const margin = top.score - (runnerUp?.score ?? -1);
    const score = Math.max(0, Math.min(1, top.score));
    const confidence = margin < 0.03 ? Math.min(score, ICON_THRESHOLD - 1e-6) : score;
    const ref = refByKey.get(top.key);
    let ncc: number | undefined;
    let colorDistance: number | undefined;
    if (ref) {
      const base = ref.cls === 4 ? models.placements.equipment : models.placements.item;
      const dx = top.dx ?? result.shift?.dx ?? 0;
      const dy = top.dy ?? result.shift?.dy ?? 0;
      scoreIcon(ref, { s: base.s, dx: base.dx + dx, dy: base.dy + dy }, crop.px, 1);
      ncc = lastParts.ncc;
      colorDistance = lastParts.dist;
    }
    return {
      icon: top.key,
      confidence,
      score: top.score,
      runnerUpKey: runnerUp?.key ?? null,
      runnerUpScore: runnerUp?.score ?? null,
      margin,
      ncc,
      colorDistance,
    };
  };
}

export interface BrowserReaders {
  readIcon: IconRecognizer;
  readQuantity: QuantityRecognizer;
}

/** Loads the browser-shipped models/WASM and returns the icon and quantity readers. DOM-free, so a worker can call it. */
export async function loadBrowserReaders(): Promise<BrowserReaders> {
  // Every download starts at once; nothing below waits for one file before requesting the next.
  const cardImages = Promise.all(CARD_ART_URLS.map(loadCardImage));
  const [manifestResponse, modelResponse, wasmResponse] = await Promise.all([fetch(cdn('/item-scanner-v2/models/v2models.json')), fetch(cdn('/item-scanner-v2/models/v2models.bin')), fetch(WASM_URL)]);
  for (const [name, response] of [
    ['model manifest', manifestResponse],
    ['model binary', modelResponse],
    ['quantity WASM', wasmResponse],
  ] as const) {
    if (!response.ok) throw new Error(`Failed to load ${name}: HTTP ${response.status}`);
  }
  const [manifest, modelBinary, wasmBinary, images] = await Promise.all([manifestResponse.json<ModelsManifest>(), modelResponse.arrayBuffer(), wasmResponse.arrayBuffer(), cardImages]);
  const models = loadModels(manifest, modelBinary);
  const bgImages = cropCardArt(images, models.typicalCard);
  const readQuantity = await createDeepwideQuantityReader(new Uint8Array(wasmBinary));
  const readIcon = createIconReader(models, bgImages);
  return { readIcon, readQuantity };
}

/** Loads the bare quantity network for the top bar; the file is already in the HTTP cache after `loadBrowserReaders`. */
export async function loadQuantityNetwork(): Promise<DeepwideNetwork> {
  const response = await fetch(WASM_URL);
  if (!response.ok) throw new Error(`Failed to load quantity WASM: HTTP ${response.status}`);
  return createDeepwideNetwork(new Uint8Array(await response.arrayBuffer()));
}

/** Loads the browser-shipped models/WASM and returns the complete video recognizer. */
export async function createBrowserRecognition(timingSink?: VideoTimingSink): Promise<VideoRecognition> {
  // A failed prefetch is reported again, and handled, when the GPU reader awaits the same promise.
  prefetchGpuWeights()?.catch(() => undefined);
  const { readIcon, readQuantity } = await loadBrowserReaders();
  return new VideoRecognition(readIcon, readQuantity, ICON_THRESHOLD, QUANTITY_THRESHOLD, timingSink);
}

let gpuWeights: Promise<ArrayBuffer> | null = null;

/** Starts the WebGPU weights download early (it is otherwise first requested after the whole video is decoded). */
function prefetchGpuWeights(): Promise<ArrayBuffer> | null {
  if (typeof navigator === 'undefined' || !navigator.gpu) return null;
  gpuWeights ??= fetch(GPU_WEIGHTS_URL)
    .then((response) => {
      if (!response.ok) throw new Error(`Failed to load quantity GPU weights: HTTP ${response.status}`);
      return response.arrayBuffer();
    })
    .catch((error: unknown) => {
      gpuWeights = null;
      throw error;
    });
  return gpuWeights;
}

export interface GpuQuantityBatch {
  read: (crops: readonly { image: RgbaImage; cell: Box }[]) => Promise<(QuantityRecognition | null)[]>;
  destroy: () => void;
}

/** Creates the WebGPU batch reader for the 400k quantity model, or null when WebGPU is unavailable or setup fails. */
export async function createGpuQuantityBatch(): Promise<GpuQuantityBatch | null> {
  if (typeof navigator === 'undefined' || !navigator.gpu) return null;
  try {
    const weights = await prefetchGpuWeights();
    if (!weights) return null;
    const engine = await DeepwideWebGpuQuantityEngine.create(DEEPWIDE_V2_E96_SELECTED_E91, weights, GPU_CHUNK_SIZE);
    return { read: (crops) => engine.recognize(crops), destroy: () => engine.destroy() };
  } catch (error) {
    console.warn('WebGPU quantity reader is unavailable; using the WASM reader.', error);
    return null;
  }
}
