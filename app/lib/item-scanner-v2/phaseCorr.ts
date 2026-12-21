// Copy of the v1 phase correlator (app/features/scanner/video/math.ts), used as the motion-estimation baseline.
// Only change: constructor parameter properties are written out as fields so Node's type-stripping mode can run it.

export interface MotionEstimate {
  dx: number;
  dy: number;
  confidence: number;
}

export const PROXY_WIDTH = 160;
export const PROXY_HEIGHT = 100;

export const median = (values: number[]): number => {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
};

const nextPower = (n: number): number => 2 ** Math.ceil(Math.log2(n));

/** Iterative radix-2 complex FFT over interleaved [re, im] arrays; the inverse is scaled by 1/n. */
class Fft {
  private readonly cos: Float64Array;
  private readonly sin: Float64Array;
  private readonly rev: Uint32Array;

  readonly size: number;

  constructor(size: number) {
    this.size = size;
    this.cos = new Float64Array(size / 2);
    this.sin = new Float64Array(size / 2);
    for (let k = 0; k < size / 2; k++) {
      this.cos[k] = Math.cos((2 * Math.PI * k) / size);
      this.sin[k] = Math.sin((2 * Math.PI * k) / size);
    }
    const bits = Math.log2(size);
    this.rev = new Uint32Array(size);
    for (let i = 0; i < size; i++) {
      let r = 0;
      for (let b = 0; b < bits; b++) r |= ((i >> b) & 1) << (bits - 1 - b);
      this.rev[i] = r;
    }
  }

  run(out: Float64Array, input: Float64Array, inverse: boolean): void {
    const n = this.size;
    for (let i = 0; i < n; i++) {
      const j = this.rev[i];
      out[i * 2] = input[j * 2];
      out[i * 2 + 1] = input[j * 2 + 1];
    }
    for (let len = 2; len <= n; len <<= 1) {
      const half = len >> 1;
      const step = n / len;
      for (let i = 0; i < n; i += len) {
        for (let k = 0; k < half; k++) {
          const wr = this.cos[k * step];
          const wi = inverse ? this.sin[k * step] : -this.sin[k * step];
          const a = i + k;
          const b = a + half;
          const xr = out[b * 2] * wr - out[b * 2 + 1] * wi;
          const xi = out[b * 2] * wi + out[b * 2 + 1] * wr;
          out[b * 2] = out[a * 2] - xr;
          out[b * 2 + 1] = out[a * 2 + 1] - xi;
          out[a * 2] += xr;
          out[a * 2 + 1] += xi;
        }
      }
    }
    if (inverse) for (let i = 0; i < n * 2; i++) out[i] /= n;
  }
}

// Separable 2D FFT phase correlation.
export class PhaseCorrelator {
  private readonly w: number;
  private readonly h: number;
  private readonly fftX: Fft;
  private readonly fftY: Fft;
  private readonly row: Float64Array;
  private readonly rowOut: Float64Array;
  private readonly col: Float64Array;
  private readonly colOut: Float64Array;
  private cachedImage: Uint8Array | null = null;
  private cachedSpectrum: Float64Array | null = null;

  private readonly width: number;
  private readonly height: number;

  constructor(width = PROXY_WIDTH, height = PROXY_HEIGHT) {
    this.width = width;
    this.height = height;
    this.w = nextPower(width);
    this.h = nextPower(height);
    this.fftX = new Fft(this.w);
    this.fftY = new Fft(this.h);
    this.row = new Float64Array(this.w * 2);
    this.rowOut = new Float64Array(this.w * 2);
    this.col = new Float64Array(this.h * 2);
    this.colOut = new Float64Array(this.h * 2);
  }

  private transform(data: Float64Array, inverse = false): Float64Array {
    const result = new Float64Array(data);
    const { w, h, row, rowOut, col, colOut } = this;
    for (let y = 0; y < h; y++) {
      row.set(result.subarray(y * w * 2, (y + 1) * w * 2));
      this.fftX.run(rowOut, row, inverse);
      result.set(rowOut, y * w * 2);
    }
    for (let x = 0; x < w; x++) {
      for (let y = 0; y < h; y++) {
        col[y * 2] = result[(y * w + x) * 2];
        col[y * 2 + 1] = result[(y * w + x) * 2 + 1];
      }
      this.fftY.run(colOut, col, inverse);
      for (let y = 0; y < h; y++) {
        result[(y * w + x) * 2] = colOut[y * 2];
        result[(y * w + x) * 2 + 1] = colOut[y * 2 + 1];
      }
    }
    return result;
  }

  private spectrum(gray: Uint8Array): Float64Array {
    let sum = 0;
    for (const value of gray) sum += value;
    const mean = sum / gray.length;
    const data = new Float64Array(this.w * this.h * 2);
    for (let y = 0; y < this.height; y++) {
      for (let x = 0; x < this.width; x++) data[(y * this.w + x) * 2] = gray[y * this.width + x] - mean;
    }
    return this.transform(data);
  }

  estimate(previous: Uint8Array, current: Uint8Array): MotionEstimate {
    const a = previous === this.cachedImage && this.cachedSpectrum ? this.cachedSpectrum : this.spectrum(previous);
    const b = this.spectrum(current);
    this.cachedImage = current;
    this.cachedSpectrum = b;
    const cross = new Float64Array(a.length);
    for (let i = 0; i < a.length; i += 2) {
      const real = a[i] * b[i] + a[i + 1] * b[i + 1];
      const imag = a[i] * b[i + 1] - a[i + 1] * b[i];
      const magnitude = Math.max(1e-12, Math.hypot(real, imag));
      cross[i] = real / magnitude;
      cross[i + 1] = imag / magnitude;
    }
    const correlation = this.transform(cross, true);
    let peak = 0;
    for (let i = 2; i < correlation.length; i += 2) if (correlation[i] > correlation[peak]) peak = i;
    const px = (peak / 2) % this.w;
    const py = Math.floor(peak / 2 / this.w);
    let confidence = 0;
    let sumX = 0;
    let sumY = 0;
    for (let y = py - 2; y <= py + 2; y++) {
      for (let x = px - 2; x <= px + 2; x++) {
        const value = correlation[(((y + this.h) % this.h) * this.w + ((x + this.w) % this.w)) * 2];
        confidence += value;
        sumX += value * x;
        sumY += value * y;
      }
    }
    let dx = Math.abs(confidence) > 1e-8 ? sumX / confidence : px;
    let dy = Math.abs(confidence) > 1e-8 ? sumY / confidence : py;
    if (dx > this.w / 2) dx -= this.w;
    if (dy > this.h / 2) dy -= this.h;
    return { dx, dy, confidence };
  }
}
