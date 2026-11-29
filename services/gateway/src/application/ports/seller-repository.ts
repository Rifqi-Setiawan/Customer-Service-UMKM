export interface Seller {
  id: string;
  username: string;
  passwordHash: string | null;
  role: 'owner' | 'demo';
}

export interface SellerRepository {
  findByUsername(username: string): Promise<Seller | undefined>;
  insertIfMissing(seller: Seller): Promise<void>;
  createSession(tokenHash: string, sellerId: string, expiresAt: Date): Promise<void>;
  findSession(tokenHash: string, now: Date): Promise<Seller | undefined>;
  deleteSession(tokenHash: string): Promise<void>;
  deleteExpiredSessions(now: Date): Promise<number>;
}

export interface PasswordHasher {
  hash(password: string): Promise<string>;
  verify(password: string, stored: string): Promise<boolean>;
}
