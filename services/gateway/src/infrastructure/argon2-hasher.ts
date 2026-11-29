import { argon2, randomBytes, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import type { PasswordHasher } from '../application/ports/seller-repository.js';

const derive = promisify(argon2);
// Parameter minimum yang direkomendasikan OWASP untuk argon2id.
const PARAMS = { memory: 19_456, passes: 2, parallelism: 1, tagLength: 32 };

async function compute(password: string, nonce: Buffer): Promise<Buffer> {
  return derive('argon2id', { message: password, nonce, ...PARAMS });
}

export const argon2Hasher: PasswordHasher = {
  async hash(password) {
    const nonce = randomBytes(16);
    const tag = await compute(password, nonce);
    return `argon2id$${nonce.toString('base64')}$${tag.toString('base64')}`;
  },
  async verify(password, stored) {
    const [scheme, nonce, tag] = stored.split('$');
    if (scheme !== 'argon2id' || !nonce || !tag) return false;
    const expected = Buffer.from(tag, 'base64');
    const actual = await compute(password, Buffer.from(nonce, 'base64'));
    return actual.length === expected.length && timingSafeEqual(actual, expected);
  },
};
