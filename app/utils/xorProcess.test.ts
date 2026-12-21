import { describe, expect, it } from 'vitest';
import { gzipDecodeStream } from './xorProcess';

async function gzipCompress(data: Uint8Array<ArrayBuffer>): Promise<Uint8Array> {
  const stream = new Blob([data]).stream().pipeThrough(new CompressionStream('gzip') as unknown as TransformStream<Uint8Array, Uint8Array>);
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

/** Builds a `[16-byte key][XOR-ed gzip]` body split into the given chunk sizes. */
async function encodedChunks(text: string, sizes: number[]): Promise<ReadableStream<Uint8Array>> {
  const gz = await gzipCompress(new TextEncoder().encode(text));
  const key = Uint8Array.from({ length: 16 }, (_, i) => (i * 37 + 11) & 0xff);
  const body = new Uint8Array(16 + gz.length);
  body.set(key);
  gz.forEach((byte, i) => (body[16 + i] = byte ^ key[i % 16]));
  const chunks: Uint8Array[] = [];
  let pos = 0;
  for (const size of sizes) {
    chunks.push(body.slice(pos, pos + size));
    pos += size;
  }
  if (pos < body.length) chunks.push(body.slice(pos));
  return new ReadableStream({
    start(controller) {
      chunks.forEach((chunk) => controller.enqueue(chunk));
      controller.close();
    },
  });
}

describe('gzipDecodeStream', () => {
  it('decodes when the key arrives in one chunk', async () => {
    const out = await new Response(gzipDecodeStream(await encodedChunks('{"a":1}', []))).text();
    expect(out).toBe('{"a":1}');
  });

  it('waits for the full key when the first chunks are shorter than 16 bytes', async () => {
    const out = await new Response(gzipDecodeStream(await encodedChunks('{"split":"key"}', [3, 5, 10, 1]))).text();
    expect(out).toBe('{"split":"key"}');
  });

  it('fails when the stream ends before the key', async () => {
    const short = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(new Uint8Array(8));
        controller.close();
      },
    });
    await expect(new Response(gzipDecodeStream(short)).text()).rejects.toThrow();
  });
});
