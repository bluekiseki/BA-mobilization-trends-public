// Models <-> one JSON manifest + one binary blob (what the browser downloads). Pure JS (typed arrays only), no Node APIs.
// Reference points are integers (offsets from the icon centre, RGB bytes), so they are stored as Int8/Uint8 without loss.
import type { Ref } from '../iconMatcher.ts';
import type { CellFeat } from './prefilter.ts';
import type { Models } from './types.ts';

interface RefMeta {
  key: string;
  cls: number;
  mean: [number, number, number];
  region: Ref['region'] | null;
  n: number;
  off: number;
  feat: { n: number; histOff: number; meanOff: number } | null;
}
export interface ModelsManifest {
  version: 1;
  placements: Models['placements'];
  rarityCentroids: number[][];
  raritySigmaInv?: number[][];
  rarityOfKey: Record<string, number>;
  typicalCard: Models['typicalCard'];
  refs: RefMeta[];
  histLen: number;
  meanLen: number;
}

/** JSON turns Infinity into null, so unbounded region sides are stored as +-1e9 (every comparison against a crop coordinate comes out the same). */
const finite = (v: number): number => (v === Infinity ? 1e9 : v === -Infinity ? -1e9 : v);
const finiteRegion = (r: Ref['region'] | undefined): Ref['region'] | null => (r ? { ...r, u0: finite(r.u0), u1: finite(r.u1), v0: finite(r.v0), v1: finite(r.v1) } : null);

export function serializeModels(models: Models, features: Map<string, CellFeat | null>): { manifest: ModelsManifest; blob: Uint8Array } {
  const chunks: Uint8Array[] = [];
  let off = 0;
  const push = (b: Uint8Array): number => {
    const at = off;
    chunks.push(b);
    off += b.length;
    const pad = (4 - (off % 4)) % 4;
    if (pad) {
      chunks.push(new Uint8Array(pad));
      off += pad;
    }
    return at;
  };
  const refs: RefMeta[] = models.refs.map((r) => {
    const n = r.u.length;
    const pts = new Uint8Array(n * 5);
    pts.set(new Uint8Array(Int8Array.from(r.u).buffer), 0);
    pts.set(new Uint8Array(Int8Array.from(r.v).buffer), n);
    pts.set(Uint8Array.from(r.rgb), 2 * n);
    const at = push(pts);
    const f = features.get(r.key);
    let feat: RefMeta['feat'] = null;
    if (f)
      feat = {
        n: f.n,
        histOff: push(new Uint8Array(f.hist.buffer.slice(f.hist.byteOffset, f.hist.byteOffset + f.hist.byteLength))),
        meanOff: push(new Uint8Array(f.mean.buffer.slice(f.mean.byteOffset, f.mean.byteOffset + f.mean.byteLength))),
      };
    return { key: r.key, cls: r.cls, mean: r.mean, region: finiteRegion(r.region), n, off: at, feat };
  });
  const blob = new Uint8Array(off);
  let p = 0;
  for (const c of chunks) {
    blob.set(c, p);
    p += c.length;
  }
  const any = [...features.values()].find((v) => v) as CellFeat;
  return {
    manifest: {
      version: 1,
      placements: models.placements,
      rarityCentroids: models.rarityCentroids,
      raritySigmaInv: models.raritySigmaInv,
      rarityOfKey: models.rarityOfKey,
      typicalCard: models.typicalCard,
      refs,
      histLen: any.hist.length,
      meanLen: any.mean.length,
    },
    blob,
  };
}

export function loadModels(manifest: ModelsManifest, blob: ArrayBuffer): Models {
  const refs: Ref[] = [];
  const refFeatures = new Map<string, { n: number; hist: Float32Array; mean: Float32Array } | null>();
  for (const m of manifest.refs) {
    const n = m.n;
    const u = Float32Array.from(new Int8Array(blob, m.off, n));
    const v = Float32Array.from(new Int8Array(blob, m.off + n, n));
    const rgb = Float32Array.from(new Uint8Array(blob, m.off + 2 * n, 3 * n));
    refs.push({ key: m.key, cls: m.cls as Ref['cls'], mean: m.mean, region: m.region ?? undefined, u, v, rgb });
    refFeatures.set(
      m.key,
      m.feat
        ? {
            n: m.feat.n,
            hist: new Float32Array(blob.slice(m.feat.histOff, m.feat.histOff + manifest.histLen * 4)),
            mean: new Float32Array(blob.slice(m.feat.meanOff, m.feat.meanOff + manifest.meanLen * 4)),
          }
        : null,
    );
  }
  return {
    refs,
    placements: manifest.placements,
    rarityCentroids: manifest.rarityCentroids,
    raritySigmaInv: manifest.raritySigmaInv,
    rarityOfKey: manifest.rarityOfKey,
    typicalCard: manifest.typicalCard,
    refFeatures,
  };
}
