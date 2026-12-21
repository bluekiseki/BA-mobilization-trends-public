import type { RgbaImage } from './gridDetector.ts';
import { decodeQuantityCtc, type CtcReading } from './quantityCtcDecoder.ts';
import { preprocessDeepwideQuantity } from './quantityDeepwideReader.ts';
import type { Box } from './videoRecognition.ts';

/** Shape of one deepwide H32/W96 model. The 400k and 800k models differ only in these numbers. */
export interface DeepwideModelConfig {
  readonly name: string;
  readonly conv1: number;
  readonly conv2: number;
  readonly contextUnits: number;
}

export const DEEPWIDE_400K: DeepwideModelConfig = { name: '400k', conv1: 41, conv2: 82, contextUnits: 246 };
export const DEEPWIDE_V2_E96_SELECTED_E91: DeepwideModelConfig = { name: '400k v2 e96 selected e91', conv1: 41, conv2: 82, contextUnits: 246 };
export const DEEPWIDE_800K: DeepwideModelConfig = { name: '800k', conv1: 58, conv2: 116, contextUnits: 348 };

const INPUT_HEIGHT = 32;
const INPUT_WIDTH = 96;
const INPUT_SIZE = INPUT_HEIGHT * INPUT_WIDTH;
const STEPS = 48;
const SYMBOLS = 13;
const LOGIT_SIZE = STEPS * SYMBOLS;
const WORKGROUP_SIZE = 64;
const MAX_GROUPS_PER_DIM = 65535;
const DISPATCH_SLOTS = 8;
const MAX_AUTO_CHUNK = 256;
const TILE = 8;

// WebGPU enum values (GPUBufferUsage / GPUMapMode globals are not in every TypeScript DOM lib).
const USAGE_MAP_READ = 0x0001;
const USAGE_COPY_SRC = 0x0004;
const USAGE_COPY_DST = 0x0008;
const USAGE_UNIFORM = 0x0040;
const USAGE_STORAGE = 0x0080;
const USAGE_QUERY_RESOLVE = 0x0200;
const MAP_MODE_READ = 0x0001;

function blobSizes(model: DeepwideModelConfig): number[] {
  const { conv1, conv2, contextUnits } = model;
  const features = conv2 * 4;
  return [9 * 1 * conv1, conv1, 9 * conv1 * conv2, conv2, 9 * conv2 * conv2, conv2, 9 * conv2 * conv2, conv2, 3 * features * contextUnits, contextUnits, SYMBOLS * contextUnits, SYMBOLS];
}

/** Shared WGSL prelude: linear index from a 2D dispatch so more than 65535 workgroups stay addressable. */
const LINEAR_INDEX = /* wgsl */ `
fn linear_index(gid: vec3<u32>, groups: vec3<u32>) -> u32 {
  return gid.y * groups.x * ${WORKGROUP_SIZE}u + gid.x;
}
`;

interface ConvShape {
  readonly height: number;
  readonly width: number;
  readonly inChannels: number;
  readonly outChannels: number;
  readonly relu: boolean;
  readonly residual: boolean;
}

/**
 * Layer-specialized 3×3 convolution. Each workgroup computes an 8×8 output tile for one sample and one block of
 * 8 output channels, so output-channel blocks run in parallel. Input and weight tiles are staged in workgroup memory.
 * Accumulators are vec4 pairs and every shape constant is baked into the shader. Input channels are processed in
 * blocks of min(8, IC), so Conv1 (IC = 1) loads a single input channel per tile.
 */
function convWgsl(shape: ConvShape): string {
  const { height: H, width: W, inChannels: IC, outChannels: OC } = shape;
  const CB = Math.min(8, IC);
  const IC_BLOCKS = Math.ceil(IC / CB);
  const TILES_X = W / TILE;
  const biasInit = Array.from({ length: 8 }, (_, j) => {
    const target = j < 4 ? `acc0[${j}]` : `acc1[${j - 4}]`;
    return `  if (ob_base + ${j}u < ${OC}u) { ${target} = bias[ob_base + ${j}u]; }`;
  }).join('\n');
  const writes = Array.from({ length: 8 }, (_, j) => {
    const source = j < 4 ? `acc0[${j}]` : `acc1[${j - 4}]`;
    return `  if (ob_base + ${j}u < ${OC}u) {
    let idx = ((n * ${H}u + y) * ${W}u + x) * ${OC}u + ob_base + ${j}u;
    var value = ${source};
    ${shape.residual ? 'value += skip[idx];' : ''}
    ${shape.relu ? 'value = max(value, 0.0);' : ''}
    dst[idx] = value;
  }`;
  }).join('\n');
  return /* wgsl */ `
const TILE: u32 = ${TILE}u;
const H: u32 = ${H}u;
const W: u32 = ${W}u;
const IC: u32 = ${IC}u;
const OC: u32 = ${OC}u;
const CB: u32 = ${CB}u;
const IC_BLOCKS: u32 = ${IC_BLOCKS}u;
const TILES_X: u32 = ${TILES_X}u;

@group(0) @binding(0) var<storage, read> src: array<f32>;
@group(0) @binding(1) var<storage, read> weights: array<f32>;
@group(0) @binding(2) var<storage, read> bias: array<f32>;
${shape.residual ? '@group(0) @binding(3) var<storage, read> skip: array<f32>;' : ''}
@group(0) @binding(${shape.residual ? 4 : 3}) var<storage, read_write> dst: array<f32>;

var<workgroup> tile_in: array<f32, ${CB * (TILE + 2) * (TILE + 2)}>;
var<workgroup> tile_w: array<f32, ${CB * 9 * 8}>;

@compute @workgroup_size(8, 8, 1)
fn conv3x3(@builtin(local_invocation_id) lid: vec3<u32>, @builtin(workgroup_id) wid: vec3<u32>) {
  let tid = lid.y * 8u + lid.x;
  let ob_base = (wid.x / TILES_X) * 8u;
  let tile_x = wid.x % TILES_X;
  let x = tile_x * 8u + lid.x;
  let y = wid.y * 8u + lid.y;
  let n = wid.z;
  let origin_x = i32(tile_x * 8u) - 1;
  let origin_y = i32(wid.y * 8u) - 1;

  var acc0 = vec4<f32>(0.0);
  var acc1 = vec4<f32>(0.0);
${biasInit}

  for (var ib = 0u; ib < IC_BLOCKS; ib++) {
    for (var k = tid; k < CB * 100u; k += 64u) {
      let icl = k / 100u;
      let p = k % 100u;
      let ic = ib * CB + icl;
      let gy = origin_y + i32(p / 10u);
      let gx = origin_x + i32(p % 10u);
      var v = 0.0;
      if (ic < IC && gy >= 0 && gy < i32(H) && gx >= 0 && gx < i32(W)) {
        v = src[((n * H + u32(gy)) * W + u32(gx)) * IC + ic];
      }
      tile_in[k] = v;
    }
    for (var k = tid; k < CB * 72u; k += 64u) {
      let icl = k / 72u;
      let r = k % 72u;
      let kk = r / 8u;
      let o = r % 8u;
      let ic = ib * CB + icl;
      let oc = ob_base + o;
      var w = 0.0;
      if (ic < IC && oc < OC) {
        w = weights[((ic * 3u + kk / 3u) * 3u + kk % 3u) * OC + oc];
      }
      tile_w[k] = w;
    }
    workgroupBarrier();
    for (var icl = 0u; icl < CB; icl++) {
      for (var kk = 0u; kk < 9u; kk++) {
        let v = vec4<f32>(tile_in[(icl * 10u + lid.y + kk / 3u) * 10u + lid.x + kk % 3u]);
        let base = (icl * 9u + kk) * 8u;
        let w0 = vec4<f32>(tile_w[base], tile_w[base + 1u], tile_w[base + 2u], tile_w[base + 3u]);
        let w1 = vec4<f32>(tile_w[base + 4u], tile_w[base + 5u], tile_w[base + 6u], tile_w[base + 7u]);
        acc0 = fma(v, w0, acc0);
        acc1 = fma(v, w1, acc1);
      }
    }
    workgroupBarrier();
  }

${writes}
}
`;
}

const POOL_WGSL = /* wgsl */ `
struct PoolParams {
  batch: u32,
  height: u32,
  width: u32,
  channels: u32,
  pool_y: u32,
  pool_x: u32,
  total: u32,
  pad: u32,
}

@group(0) @binding(0) var<storage, read> src: array<f32>;
@group(0) @binding(1) var<storage, read_write> dst: array<f32>;
@group(0) @binding(2) var<uniform> pool: PoolParams;

${LINEAR_INDEX}

@compute @workgroup_size(${WORKGROUP_SIZE})
fn max_pool(@builtin(global_invocation_id) gid: vec3<u32>, @builtin(num_workgroups) groups: vec3<u32>) {
  let idx = linear_index(gid, groups);
  if (idx >= pool.total) { return; }
  let out_h = pool.height / pool.pool_y;
  let out_w = pool.width / pool.pool_x;
  let c = idx % pool.channels;
  var rest = idx / pool.channels;
  let ox = rest % out_w;
  rest = rest / out_w;
  let oy = rest % out_h;
  let n = rest / out_h;
  var best = -3.4e38;
  for (var py = 0u; py < pool.pool_y; py++) {
    for (var px = 0u; px < pool.pool_x; px++) {
      let iy = oy * pool.pool_y + py;
      let ix = ox * pool.pool_x + px;
      best = max(best, src[((n * pool.height + iy) * pool.width + ix) * pool.channels + c]);
    }
  }
  dst[idx] = best;
}
`;

function contextWgsl(model: DeepwideModelConfig): string {
  const features = model.conv2 * 4;
  return /* wgsl */ `
struct ContextParams {
  batch: u32,
  total: u32,
  pad0: u32,
  pad1: u32,
}

@group(0) @binding(0) var<storage, read> pool2: array<f32>;
@group(0) @binding(1) var<storage, read> weights: array<f32>;
@group(0) @binding(2) var<storage, read> bias: array<f32>;
@group(0) @binding(3) var<storage, read_write> context: array<f32>;
@group(0) @binding(4) var<uniform> params: ContextParams;

${LINEAR_INDEX}

// Temporal conv1d (kernel 3, padding 1) over the 48 steps, then ReLU.
// pool2 layout: [batch][row 4][time ${STEPS}][channel ${model.conv2}], feature = channel * 4 + row.
@compute @workgroup_size(${WORKGROUP_SIZE})
fn temporal_context(@builtin(global_invocation_id) gid: vec3<u32>, @builtin(num_workgroups) groups: vec3<u32>) {
  let idx = linear_index(gid, groups);
  if (idx >= params.total) { return; }
  let unit = idx % ${model.contextUnits}u;
  var rest = idx / ${model.contextUnits}u;
  let t = rest % ${STEPS}u;
  let n = rest / ${STEPS}u;
  var sum = bias[unit];
  for (var feature = 0u; feature < ${features}u; feature++) {
    let channel = feature / 4u;
    let row = feature - channel * 4u;
    for (var k = 0u; k < 3u; k++) {
      let it = i32(t) + i32(k) - 1;
      if (it < 0 || it >= ${STEPS}) { continue; }
      let value = pool2[((n * 4u + row) * ${STEPS}u + u32(it)) * ${model.conv2}u + channel];
      sum += value * weights[(k * ${features}u + feature) * ${model.contextUnits}u + unit];
    }
  }
  context[idx] = max(sum, 0.0);
}
`;
}

const OUTPUT_WGSL = (model: DeepwideModelConfig): string => /* wgsl */ `
struct OutputParams {
  batch: u32,
  total: u32,
  pad0: u32,
  pad1: u32,
}

@group(0) @binding(0) var<storage, read> context: array<f32>;
@group(0) @binding(1) var<storage, read> weights: array<f32>;
@group(0) @binding(2) var<storage, read> bias: array<f32>;
@group(0) @binding(3) var<storage, read_write> logits: array<f32>;
@group(0) @binding(4) var<uniform> params: OutputParams;

${LINEAR_INDEX}

@compute @workgroup_size(${WORKGROUP_SIZE})
fn output_linear(@builtin(global_invocation_id) gid: vec3<u32>, @builtin(num_workgroups) groups: vec3<u32>) {
  let idx = linear_index(gid, groups);
  if (idx >= params.total) { return; }
  let symbol = idx % ${SYMBOLS}u;
  let step_index = idx / ${SYMBOLS}u;
  var sum = bias[symbol];
  for (var unit = 0u; unit < ${model.contextUnits}u; unit++) {
    sum += context[step_index * ${model.contextUnits}u + unit] * weights[symbol * ${model.contextUnits}u + unit];
  }
  logits[idx] = sum;
}
`;

/** Splits a 1D item count across x/y so that no dimension exceeds the dispatch limit. */
function linearGroups(items: number): [number, number, number] {
  const groups = Math.ceil(items / WORKGROUP_SIZE);
  const groupsX = Math.min(groups, MAX_GROUPS_PER_DIM);
  return [groupsX, Math.ceil(groups / groupsX), 1];
}

/** One compute dispatch with its bind group and uniform slot, created once per engine. */
interface Pass {
  readonly pipeline: GPUComputePipeline;
  readonly bindGroup: GPUBindGroup;
  /** Uniform slot and its contents; absent for passes whose shape is baked into the shader. */
  readonly uniform?: GPUBuffer;
  /** Workgroup grid for a given batch size. */
  readonly groups: (batch: number) => [number, number, number];
  readonly params?: (batch: number) => Uint32Array;
}

export type QuantityCropReading = CtcReading;

export interface GpuTiming {
  /** Wall time from submit to mapped readback on the CPU, in ms. */
  readonly cpuMs: number;
  /** GPU time from timestamp queries, in ms; null when the adapter lacks `timestamp-query`. */
  readonly gpuMs: number | null;
}

export interface GpuForwardTiming extends GpuTiming {
  /** Number of submitted chunks in the forward call. */
  readonly chunks: number;
}

/**
 * WebGPU forward pass for one deepwide quantity model.
 * Weights stay resident on the GPU; crops are processed in chunks of `chunkSize`.
 */
export class DeepwideWebGpuQuantityEngine {
  readonly model: DeepwideModelConfig;
  private readonly device: GPUDevice;
  private readonly chunkSize: number;
  private readonly input: GPUBuffer;
  private readonly logits: GPUBuffer;
  private readonly readback: GPUBuffer;
  private readonly passes: Pass[];
  private readonly querySet: GPUQuerySet | null;
  private readonly resolveBuffer: GPUBuffer | null;
  private readonly timestampReadback: GPUBuffer | null;
  private readonly probabilities = new Float32Array(LOGIT_SIZE);
  private lastTiming: GpuForwardTiming | null = null;
  private chunkTiming: GpuTiming | null = null;

  private constructor(device: GPUDevice, model: DeepwideModelConfig, weights: Float32Array, chunkSize: number) {
    this.device = device;
    this.model = model;
    this.chunkSize = chunkSize;
    const { conv1: c1, conv2: c2, contextUnits: ctx } = model;

    const upload = (data: Float32Array): GPUBuffer => {
      const buffer = device.createBuffer({ size: data.byteLength, usage: USAGE_STORAGE, mappedAtCreation: true });
      new Float32Array(buffer.getMappedRange()).set(data);
      buffer.unmap();
      return buffer;
    };
    const sizes = blobSizes(model);
    const offsets: number[] = [];
    let cursor = 0;
    for (const size of sizes) {
      offsets.push(cursor);
      cursor += size;
    }
    const slice = (index: number): GPUBuffer => upload(weights.subarray(offsets[index], offsets[index] + sizes[index]));
    const convW = [slice(0), slice(2), slice(4), slice(6)];
    const convB = [slice(1), slice(3), slice(5), slice(7)];
    const contextW = slice(8);
    const contextB = slice(9);
    const outputW = slice(10);
    const outputB = slice(11);

    // Activation buffers sized for one chunk.
    const bytes = (floats: number): number => floats * chunkSize * 4;
    const input = device.createBuffer({ size: bytes(INPUT_SIZE), usage: USAGE_STORAGE | USAGE_COPY_DST });
    const conv1Out = device.createBuffer({ size: bytes(INPUT_SIZE * c1), usage: USAGE_STORAGE });
    const pool1Out = device.createBuffer({ size: bytes(16 * 48 * c1), usage: USAGE_STORAGE });
    const act2 = device.createBuffer({ size: bytes(16 * 48 * c2), usage: USAGE_STORAGE });
    const act3 = device.createBuffer({ size: bytes(16 * 48 * c2), usage: USAGE_STORAGE });
    const pool2Out = device.createBuffer({ size: bytes(4 * STEPS * c2), usage: USAGE_STORAGE });
    const contextOut = device.createBuffer({ size: bytes(STEPS * ctx), usage: USAGE_STORAGE });
    const logits = device.createBuffer({ size: bytes(LOGIT_SIZE), usage: USAGE_STORAGE | USAGE_COPY_SRC });
    const dummy = device.createBuffer({ size: 16, usage: USAGE_STORAGE });
    this.input = input;
    this.logits = logits;
    this.readback = device.createBuffer({ size: bytes(LOGIT_SIZE), usage: USAGE_MAP_READ | USAGE_COPY_DST });

    const poolModule = device.createShaderModule({ code: POOL_WGSL });
    const contextModule = device.createShaderModule({ code: contextWgsl(model) });
    const outputModule = device.createShaderModule({ code: OUTPUT_WGSL(model) });
    const poolPipeline = device.createComputePipeline({ layout: 'auto', compute: { module: poolModule, entryPoint: 'max_pool' } });
    const contextPipeline = device.createComputePipeline({ layout: 'auto', compute: { module: contextModule, entryPoint: 'temporal_context' } });
    const outputPipeline = device.createComputePipeline({ layout: 'auto', compute: { module: outputModule, entryPoint: 'output_linear' } });

    const uniforms = Array.from({ length: DISPATCH_SLOTS }, () => device.createBuffer({ size: 32, usage: USAGE_UNIFORM | USAGE_COPY_DST }));
    const bind = (pipeline: GPUComputePipeline, buffers: GPUBuffer[], slot: number): GPUBindGroup =>
      device.createBindGroup({
        layout: pipeline.getBindGroupLayout(0),
        entries: [...buffers.map((buffer, binding) => ({ binding, resource: { buffer } })), { binding: buffers.length, resource: { buffer: uniforms[slot] } }],
      });

    const passes: Pass[] = [];
    const conv = (layer: number, src: GPUBuffer, skip: GPUBuffer, dst: GPUBuffer, shape: ConvShape): void => {
      const module = device.createShaderModule({ code: convWgsl(shape) });
      const pipeline = device.createComputePipeline({ layout: 'auto', compute: { module, entryPoint: 'conv3x3' } });
      const bindGroup = device.createBindGroup({
        layout: pipeline.getBindGroupLayout(0),
        // The skip binding exists only when the shader declares it; `layout: 'auto'` drops unused bindings.
        entries: (shape.residual ? [src, convW[layer], convB[layer], skip, dst] : [src, convW[layer], convB[layer], dst]).map((buffer, binding) => ({ binding, resource: { buffer } })),
      });
      const tilesPerRow = (shape.width / TILE) * Math.ceil(shape.outChannels / 8);
      passes.push({ pipeline, bindGroup, groups: (batch) => [tilesPerRow, shape.height / TILE, batch] });
    };
    const pool = (slot: number, src: GPUBuffer, dst: GPUBuffer, height: number, width: number, channels: number, poolY: number, poolX: number): void => {
      const perSample = (height / poolY) * (width / poolX) * channels;
      passes.push({
        pipeline: poolPipeline,
        bindGroup: bind(poolPipeline, [src, dst], slot),
        uniform: uniforms[slot],
        groups: (batch) => linearGroups(batch * perSample),
        params: (batch) => new Uint32Array([batch, height, width, channels, poolY, poolX, batch * perSample, 0]),
      });
    };

    conv(0, input, dummy, conv1Out, { height: 32, width: 96, inChannels: 1, outChannels: c1, relu: true, residual: false });
    pool(1, conv1Out, pool1Out, 32, 96, c1, 2, 2);
    conv(1, pool1Out, dummy, act2, { height: 16, width: 48, inChannels: c1, outChannels: c2, relu: true, residual: false });
    // Residual block 1: a2 = relu(a + conv3(a)); add and ReLU are fused into the conv epilogue.
    conv(2, act2, act2, act3, { height: 16, width: 48, inChannels: c2, outChannels: c2, relu: true, residual: true });
    // Residual block 2: a3 = relu(a2 + conv4(a2)); conv1's buffer is free after pool1 and large enough.
    conv(3, act3, act3, conv1Out, { height: 16, width: 48, inChannels: c2, outChannels: c2, relu: true, residual: true });
    pool(5, conv1Out, pool2Out, 16, 48, c2, 4, 1);
    passes.push({
      pipeline: contextPipeline,
      bindGroup: bind(contextPipeline, [pool2Out, contextW, contextB, contextOut], 6),
      uniform: uniforms[6],
      groups: (batch) => linearGroups(batch * STEPS * ctx),
      params: (batch) => new Uint32Array([batch, batch * STEPS * ctx, 0, 0]),
    });
    passes.push({
      pipeline: outputPipeline,
      bindGroup: bind(outputPipeline, [contextOut, outputW, outputB, logits], 7),
      uniform: uniforms[7],
      groups: (batch) => linearGroups(batch * LOGIT_SIZE),
      params: (batch) => new Uint32Array([batch, batch * LOGIT_SIZE, 0, 0]),
    });
    this.passes = passes;

    const timed = device.features.has('timestamp-query');
    this.querySet = timed ? device.createQuerySet({ type: 'timestamp', count: 2 }) : null;
    this.resolveBuffer = timed ? device.createBuffer({ size: 16, usage: USAGE_QUERY_RESOLVE | USAGE_COPY_SRC }) : null;
    this.timestampReadback = timed ? device.createBuffer({ size: 16, usage: USAGE_MAP_READ | USAGE_COPY_DST }) : null;
  }

  /**
   * Requests a WebGPU device (with timestamp queries when offered) and builds the engine.
   * `chunkSize` defaults to the largest batch whose conv1 activation fits the storage binding limit (capped at 256).
   */
  static async create(model: DeepwideModelConfig, weightsBytes: ArrayBuffer, chunkSize?: number): Promise<DeepwideWebGpuQuantityEngine> {
    if (!navigator.gpu) throw new Error('WebGPU is not available in this browser.');
    const adapter = await navigator.gpu.requestAdapter();
    if (!adapter) throw new Error('No WebGPU adapter was found.');
    const requiredFeatures: GPUFeatureName[] = adapter.features.has('timestamp-query') ? ['timestamp-query'] : [];
    const requiredLimits = {
      maxStorageBufferBindingSize: adapter.limits.maxStorageBufferBindingSize,
      maxBufferSize: adapter.limits.maxBufferSize,
    };
    const device = await adapter.requestDevice({ requiredFeatures, requiredLimits });
    const largestActivation = INPUT_SIZE * model.conv1 * 4;
    const fitting = Math.floor(device.limits.maxStorageBufferBindingSize / largestActivation);
    const chunk = Math.max(1, Math.min(chunkSize ?? MAX_AUTO_CHUNK, fitting));
    const expected = blobSizes(model).reduce((sum, size) => sum + size, 0);
    if (weightsBytes.byteLength !== expected * 4) {
      throw new Error(`${model.name} weight blob has ${weightsBytes.byteLength} bytes; expected ${expected * 4}.`);
    }
    return new DeepwideWebGpuQuantityEngine(device, model, new Float32Array(weightsBytes), chunk);
  }

  /** Totals of the most recent `forward` call (all of its chunks). */
  get timing(): GpuForwardTiming | null {
    return this.lastTiming;
  }

  /** Logits for `count` crops laid out as [count][32][96]; the result is [count][48][13]. */
  async forward(inputs: Float32Array, count: number): Promise<Float32Array> {
    const output = new Float32Array(count * LOGIT_SIZE);
    const started = performance.now();
    let gpuMs: number | null = this.querySet ? 0 : null;
    let chunks = 0;
    for (let start = 0; start < count; start += this.chunkSize) {
      const batch = Math.min(this.chunkSize, count - start);
      const chunk = inputs.subarray(start * INPUT_SIZE, (start + batch) * INPUT_SIZE);
      output.set(await this.forwardChunk(chunk, batch), start * LOGIT_SIZE);
      chunks++;
      const chunkTiming = this.chunkTiming;
      if (gpuMs !== null && chunkTiming?.gpuMs != null) gpuMs += chunkTiming.gpuMs;
    }
    this.lastTiming = { cpuMs: performance.now() - started, gpuMs, chunks };
    return output;
  }

  /** Preprocess valid crops only, run batched logits, then CTC. Invalid crops yield null and cost no inference. */
  async recognize(crops: readonly { image: RgbaImage; cell: Box }[]): Promise<(QuantityCropReading | null)[]> {
    const valid: number[] = [];
    const inputs = new Float32Array(crops.length * INPUT_SIZE);
    crops.forEach((crop, index) => {
      const slot = inputs.subarray(valid.length * INPUT_SIZE, (valid.length + 1) * INPUT_SIZE);
      if (!preprocessDeepwideQuantity(crop.image, crop.cell, slot)) return;
      valid.push(index);
    });
    const packed = inputs.subarray(0, valid.length * INPUT_SIZE);
    const logits = await this.forward(packed, valid.length);
    const readings: (QuantityCropReading | null)[] = crops.map(() => null);
    valid.forEach((cropIndex, position) => {
      readings[cropIndex] = this.decodeSample(logits, position);
    });
    return readings;
  }

  /** Softmax per time step, then the shared guarded CTC decoder (same as the WASM reader). */
  private decodeSample(logits: Float32Array, index: number): QuantityCropReading {
    const base = index * LOGIT_SIZE;
    for (let time = 0; time < STEPS; time++) {
      const offset = time * SYMBOLS;
      let maximum = Number.NEGATIVE_INFINITY;
      for (let symbol = 0; symbol < SYMBOLS; symbol++) maximum = Math.max(maximum, logits[base + offset + symbol]);
      let total = 0;
      for (let symbol = 0; symbol < SYMBOLS; symbol++) {
        const probability = Math.exp(logits[base + offset + symbol] - maximum);
        this.probabilities[offset + symbol] = probability;
        total += probability;
      }
      for (let symbol = 0; symbol < SYMBOLS; symbol++) this.probabilities[offset + symbol] /= total;
    }
    return decodeQuantityCtc(this.probabilities, STEPS, true);
  }

  private async forwardChunk(chunk: Float32Array, batch: number): Promise<Float32Array> {
    const device = this.device;
    const started = performance.now();
    device.queue.writeBuffer(this.input, 0, chunk);
    for (const pass of this.passes) {
      if (pass.uniform && pass.params) device.queue.writeBuffer(pass.uniform, 0, pass.params(batch));
    }

    const encoder = device.createCommandEncoder();
    const compute = encoder.beginComputePass({
      timestampWrites: this.querySet ? { querySet: this.querySet, beginningOfPassWriteIndex: 0, endOfPassWriteIndex: 1 } : undefined,
    });
    for (const pass of this.passes) {
      const [gx, gy, gz] = pass.groups(batch);
      compute.setPipeline(pass.pipeline);
      compute.setBindGroup(0, pass.bindGroup);
      compute.dispatchWorkgroups(gx, gy, gz);
    }
    compute.end();

    const logitBytes = batch * LOGIT_SIZE * 4;
    encoder.copyBufferToBuffer(this.logits, 0, this.readback, 0, logitBytes);
    if (this.querySet && this.resolveBuffer && this.timestampReadback) {
      encoder.resolveQuerySet(this.querySet, 0, 2, this.resolveBuffer, 0);
      encoder.copyBufferToBuffer(this.resolveBuffer, 0, this.timestampReadback, 0, 16);
    }
    device.queue.submit([encoder.finish()]);

    const timestampMapped = this.timestampReadback ? this.timestampReadback.mapAsync(MAP_MODE_READ, 0, 16) : null;
    await Promise.all([this.readback.mapAsync(MAP_MODE_READ, 0, logitBytes), timestampMapped]);
    const result = new Float32Array(this.readback.getMappedRange(0, logitBytes).slice(0));
    this.readback.unmap();

    let gpuMs: number | null = null;
    if (this.timestampReadback) {
      const [begin, end] = new BigUint64Array(this.timestampReadback.getMappedRange(0, 16));
      gpuMs = Number(end - begin) / 1e6;
      this.timestampReadback.unmap();
    }
    this.chunkTiming = { cpuMs: performance.now() - started, gpuMs };
    return result;
  }

  destroy(): void {
    this.device.destroy();
  }
}
