import { readFile } from 'node:fs/promises';
import { describe, expect, it } from 'vitest';
import { createDeepwideQuantityReader } from './quantityDeepwideReader';

describe('createDeepwideQuantityReader', () => {
  it('instantiates the shipped quantity WebAssembly module', async () => {
    const bytes = new Uint8Array(await readFile('public/item-scanner-v2/wasm/quantity_h32w96_deepwide_400k.wasm'));
    const reader = await createDeepwideQuantityReader(bytes);

    expect(typeof reader).toBe('function');
  });
});
