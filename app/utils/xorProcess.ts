const KEY_SIZE = 16;
const KEY_SIZE_1 = 15;

/**
 * Strips the 16-byte key from a `[key][XOR-ed data]` stream and XORs the rest back.
 * The gzip magic bytes (1f 8b) are kept inside the XOR-ed data, so nothing is re-prepended here (the legacy xz
 * format stripped its 6 magic bytes and the reader added them back). Stripping them would need the data encoder
 * and every /w/v2/ file to change together, and hides nothing the XOR does not already hide.
 */
function xorStream(sourceStream: ReadableStream<Uint8Array>): ReadableStream<Uint8Array> {
  let key: Uint8Array | null = null;
  let head = new Uint8Array(0); // bytes received before the full key arrived
  let size: number = 0;
  const reader = sourceStream.getReader();

  return new ReadableStream({
    async start(controller) {
      // Helper function to perform XOR operation
      const xorWithKey = (chunk: Uint8Array): Uint8Array => {
        if (!key) {
          throw new Error('Key is not available for XOR operation.');
        }
        const xoredChunk = new Uint8Array(chunk.length);
        for (let i = 0; i < chunk.length; i++) {
          xoredChunk[i] = chunk[i] ^ key[(i + size) & KEY_SIZE_1];
        }
        size += chunk.length;
        return xoredChunk;
      };

      try {
        let isFirstChunk = true;

        // Loop to read from the source stream
        while (true) {
          const { done, value } = await reader.read();

          if (done) {
            if (isFirstChunk) {
              controller.error(new Error('Stream ended before the 16-byte key.'));
              return;
            }
            controller.close();
            return;
          }

          if (isFirstChunk) {
            // First 16 bytes are the key. The rest are XORed. The key may arrive split across small chunks.
            const merged = new Uint8Array(head.length + value.length);
            merged.set(head);
            merged.set(value, head.length);
            if (merged.length < KEY_SIZE) {
              head = merged;
              continue;
            }

            // Store the key
            key = merged.slice(0, KEY_SIZE);
            const remainingData = merged.slice(KEY_SIZE);

            // XOR the remaining data with the key
            controller.enqueue(xorWithKey(remainingData));
            isFirstChunk = false;
          } else {
            // All subsequent chunks are simply XORed with the key
            const xoredData = xorWithKey(value);

            controller.enqueue(xoredData);
          }
        }
      } catch (error) {
        controller.error(error);
      }
    },
    cancel() {
      void reader.cancel();
    },
  });
}

/** Decodes a `[16-byte XOR key][XOR-ed gzip]` response body into a byte stream. With doXor false the body is plain gzip. */
export function gzipDecodeStream(body: ReadableStream<Uint8Array>, doXor = true): ReadableStream<Uint8Array> {
  const source = doXor ? xorStream(body) : body;
  return source.pipeThrough(new DecompressionStream('gzip') as unknown as TransformStream<Uint8Array, Uint8Array>);
}

/** Fetches a gzip+XOR JSON file and returns the parsed object. */
export async function fetchGzipJson<T>(url: string): Promise<T> {
  const res = await fetch(url);
  if (!res.ok || !res.body) throw new Error(`Failed to fetch ${url}: ${res.status}`);
  return new Response(gzipDecodeStream(res.body)).json<T>();
}
