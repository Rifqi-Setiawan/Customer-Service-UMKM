import type { Pool } from '@toko/platform';
import type { Seller, SellerRepository } from '../application/ports/seller-repository.js';

interface Row {
  id: string;
  username: string;
  password_hash: string | null;
  role: Seller['role'];
}
const toSeller = (r: Row): Seller => ({
  id: r.id,
  username: r.username,
  passwordHash: r.password_hash,
  role: r.role,
});

export function postgresSellerRepository(pool: Pool): SellerRepository {
  return {
    async findByUsername(username) {
      const r = await pool.query<Row>('SELECT * FROM sellers WHERE username = $1', [username]);
      return r.rows[0] && toSeller(r.rows[0]);
    },
    async insertIfMissing(seller) {
      await pool.query(
        `INSERT INTO sellers (id, username, password_hash, role) VALUES ($1, $2, $3, $4)
         ON CONFLICT (username) DO NOTHING`,
        [seller.id, seller.username, seller.passwordHash, seller.role],
      );
    },
    async createSession(tokenHash, sellerId, expiresAt) {
      await pool.query(
        'INSERT INTO sessions (token_hash, seller_id, expires_at) VALUES ($1, $2, $3)',
        [tokenHash, sellerId, expiresAt],
      );
    },
    async findSession(tokenHash, now) {
      const r = await pool.query<Row>(
        `SELECT s.* FROM sessions x JOIN sellers s ON s.id = x.seller_id
         WHERE x.token_hash = $1 AND x.expires_at > $2`,
        [tokenHash, now],
      );
      return r.rows[0] && toSeller(r.rows[0]);
    },
    async deleteSession(tokenHash) {
      await pool.query('DELETE FROM sessions WHERE token_hash = $1', [tokenHash]);
    },
    async deleteExpiredSessions(now) {
      return (await pool.query('DELETE FROM sessions WHERE expires_at <= $1', [now])).rowCount ?? 0;
    },
  };
}
