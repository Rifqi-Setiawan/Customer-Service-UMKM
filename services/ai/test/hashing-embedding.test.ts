import { describe, expect, it } from 'vitest';
import { hashingEmbedding } from '../src/infrastructure/hashing-embedding.js';

const cosine = (a: number[], b: number[]) => a.reduce((sum, v, i) => sum + v * (b[i] ?? 0), 0);

describe('hashingEmbedding', () => {
  const embed = (t: string) => hashingEmbedding.embed(t);

  it('returns unit vectors of a fixed size', async () => {
    const v = await embed('Brownies cokelat');
    expect(v).toHaveLength(256);
    expect(cosine(v, v)).toBeCloseTo(1, 5);
  });

  it('places related texts closer than unrelated ones, despite typos and case', async () => {
    const doc = await embed('Brownies Panggang: brownies cokelat dengan almond, tahan 3 hari');
    const related = await embed('browniesnya tahan brp hari?');
    const unrelated = await embed('jam buka toko hari minggu');
    expect(cosine(doc, related)).toBeGreaterThan(cosine(doc, unrelated));
  });

  it('handles empty text', async () => {
    expect(await embed('')).toHaveLength(256);
  });
});
