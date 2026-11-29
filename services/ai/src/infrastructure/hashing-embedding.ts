import type { EmbeddingClient } from '../application/ports/knowledge.js';

const DIMENSIONS = 256;
const SUFFIXES = ['nya', 'lah', 'kah', 'pun'];

function fnv1a(text: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i += 1) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

function stem(word: string): string {
  for (const suffix of SUFFIXES) {
    if (word.length > suffix.length + 3 && word.endsWith(suffix))
      return word.slice(0, -suffix.length);
  }
  return word;
}

/**
 * Embedding sederhana tanpa model: kata dan potongan 3 huruf di-hash ke vektor tetap.
 * Cukup untuk katalog kecil dan tahan typo ringan; bisa diganti adapter embedding sungguhan.
 */
export const hashingEmbedding: EmbeddingClient = {
  embed(text) {
    const vector = new Array<number>(DIMENSIONS).fill(0);
    const add = (feature: string, weight: number) => {
      const hash = fnv1a(feature);
      const index = hash % DIMENSIONS;
      vector[index] = (vector[index] ?? 0) + ((hash & 0x100) === 0 ? weight : -weight);
    };
    for (const raw of text
      .toLowerCase()
      .normalize('NFKD')
      .split(/[^a-z0-9]+/)) {
      if (raw.length < 2) continue;
      const word = stem(raw);
      add(`w:${word}`, 2);
      const padded = `#${word}#`;
      for (let i = 0; i + 3 <= padded.length; i += 1) add(`t:${padded.slice(i, i + 3)}`, 1);
    }
    const norm = Math.hypot(...vector);
    if (norm === 0) {
      vector[0] = 1;
      return Promise.resolve(vector);
    }
    return Promise.resolve(vector.map((v) => v / norm));
  },
};
