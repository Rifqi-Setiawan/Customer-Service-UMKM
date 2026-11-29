import { createHash, randomBytes, randomUUID } from 'node:crypto';
import type { PasswordHasher, Seller, SellerRepository } from './ports/seller-repository.js';

const SESSION_HOURS = 12;
const MIN_PASSWORD = 12;
const DEMO_USERNAME = 'demo';

const hashToken = (token: string): string => createHash('sha256').update(token).digest('hex');

export function createAuthService(deps: {
  repository: SellerRepository;
  hasher: PasswordHasher;
  clock: () => Date;
}) {
  const { repository, hasher, clock } = deps;
  // Hash palsu supaya login ke user yang tidak ada butuh waktu yang sama (tidak membocorkan username).
  const decoy = hasher.hash(randomUUID());

  async function startSession(seller: Seller): Promise<string> {
    const token = randomBytes(32).toString('base64url');
    const expiresAt = new Date(clock().getTime() + SESSION_HOURS * 3_600_000);
    await repository.createSession(hashToken(token), seller.id, expiresAt);
    return token;
  }

  return {
    async ensureAccounts(options: {
      ownerUsername?: string | undefined;
      ownerPassword?: string | undefined;
    }) {
      await repository.insertIfMissing({
        id: randomUUID(),
        username: DEMO_USERNAME,
        passwordHash: null,
        role: 'demo',
      });
      const { ownerUsername, ownerPassword } = options;
      if (!ownerUsername || !ownerPassword || ownerPassword.length < MIN_PASSWORD) return false;
      await repository.insertIfMissing({
        id: randomUUID(),
        username: ownerUsername,
        passwordHash: await hasher.hash(ownerPassword),
        role: 'owner',
      });
      return true;
    },

    async login(username: string, password: string): Promise<string | null> {
      const seller = await repository.findByUsername(username);
      const valid = await hasher.verify(password, seller?.passwordHash ?? (await decoy));
      if (!seller?.passwordHash || !valid) return null;
      return startSession(seller);
    },

    async demoLogin(): Promise<string> {
      const demo = await repository.findByUsername(DEMO_USERNAME);
      if (!demo) throw new Error('demo account missing');
      return startSession(demo);
    },

    session: async (token: string): Promise<Seller | null> =>
      (await repository.findSession(hashToken(token), clock())) ?? null,

    async logout(token: string): Promise<void> {
      await repository.deleteSession(hashToken(token));
    },

    cleanup: () => repository.deleteExpiredSessions(clock()),
  };
}

export type AuthService = ReturnType<typeof createAuthService>;
