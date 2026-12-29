import { archive as archiveDomain } from '~/data/livedataServer.json';

const ARCHIVE_EXTENSIONS = new Set(['png', 'jpg', 'jpeg', 'gif', 'webp', 'svg', 'avif']);

/** Only http(s) and protocol-relative sources were archived. */
export function isArchivable(src: string): boolean {
  return /^(https?:)?\/\//i.test(src.trim());
}

/** Trim and complete protocol-relative URLs. http and https stay distinct; case and query are kept. */
export function normalizeImageUrl(src: string): string {
  const trimmed = src.trim();
  return trimmed.startsWith('//') ? `https:${trimmed}` : trimmed;
}

function pathExtension(url: string): string {
  let pathname: string;
  try {
    pathname = new URL(url).pathname;
  } catch {
    return '';
  }
  const match = /\.([A-Za-z0-9]+)$/.exec(pathname);
  const ext = match?.[1].toLowerCase() ?? '';
  return ARCHIVE_EXTENSIONS.has(ext) ? `.${ext}` : '';
}

const cache = new Map<string, Promise<string[]>>();

/**
 * Addresses to try in order. The key is the sha256 of the normalized URL, first 16 bytes as hex.
 * PNG and GIF sources are mostly stored as WebP, a few with their own extension.
 */
export function archiveImageUrls(src: string): Promise<string[]> {
  let found = cache.get(src);
  if (!found) {
    found = computeArchiveUrls(src);
    cache.set(src, found);
  }
  return found;
}

async function computeArchiveUrls(src: string): Promise<string[]> {
  const normalized = normalizeImageUrl(src);
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(normalized));
  const hex = Array.from(new Uint8Array(digest).slice(0, 16), (b) => b.toString(16).padStart(2, '0')).join('');
  const ext = pathExtension(normalized);
  const extensions = ext === '.png' || ext === '.gif' ? ['.webp', ext] : [ext];
  return extensions.map((extension) => `https://${archiveDomain}/img/${hex}${extension}`);
}
