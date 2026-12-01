import { randomUUID } from 'node:crypto';
import { writeOutbox, type Pool } from '@toko/platform';
import type pg from 'pg';
import type {
  ChatRepository,
  StoredConversation,
  StoredMessage,
} from '../application/ports/chat-repository.js';

interface ConversationRow {
  id: string;
  buyer_id: string;
  mode: StoredConversation['mode'];
  updated_at: Date;
  last_message?: string | null;
}
interface MessageRow {
  id: string;
  conversation_id: string;
  role: StoredMessage['role'];
  content: string;
  draft_order_id: string | null;
  created_at: Date;
}

const toConversation = (r: ConversationRow): StoredConversation => ({
  id: r.id,
  buyerId: r.buyer_id,
  mode: r.mode,
  updatedAt: r.updated_at,
});
const toMessage = (r: MessageRow): StoredMessage => ({
  id: r.id,
  conversationId: r.conversation_id,
  role: r.role,
  content: r.content,
  draftOrderId: r.draft_order_id,
  createdAt: r.created_at,
});

async function insertMessage(db: Pool | pg.PoolClient, m: StoredMessage): Promise<void> {
  await db.query(
    `INSERT INTO messages (id, conversation_id, role, content, draft_order_id, created_at)
     VALUES ($1, $2, $3, $4, $5, $6)`,
    [m.id, m.conversationId, m.role, m.content, m.draftOrderId, m.createdAt],
  );
  await db.query('UPDATE conversations SET updated_at = $2 WHERE id = $1', [
    m.conversationId,
    m.createdAt,
  ]);
}

async function inTransaction<T>(pool: Pool, work: (c: pg.PoolClient) => Promise<T>): Promise<T> {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const result = await work(client);
    await client.query('COMMIT');
    return result;
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}

export function postgresChatRepository(pool: Pool): ChatRepository {
  return {
    async findOrCreate(buyerId, now) {
      await pool.query(
        `INSERT INTO conversations (id, buyer_id, mode, updated_at) VALUES ($1, $2, 'bot', $3)
         ON CONFLICT (buyer_id) DO NOTHING`,
        [randomUUID(), buyerId, now],
      );
      const result = await pool.query<ConversationRow>(
        'SELECT * FROM conversations WHERE buyer_id = $1',
        [buyerId],
      );
      const row = result.rows[0];
      if (!row) throw new Error('conversation disappeared');
      return toConversation(row);
    },
    async find(id) {
      const r = await pool.query<ConversationRow>('SELECT * FROM conversations WHERE id = $1', [
        id,
      ]);
      return r.rows[0] && toConversation(r.rows[0]);
    },
    async findByBuyer(buyerId) {
      const r = await pool.query<ConversationRow>(
        'SELECT * FROM conversations WHERE buyer_id = $1',
        [buyerId],
      );
      return r.rows[0] && toConversation(r.rows[0]);
    },
    async messages(conversationId, limit) {
      const r = await pool.query<MessageRow>(
        `SELECT * FROM (SELECT * FROM messages WHERE conversation_id = $1
           ORDER BY seq DESC LIMIT $2) recent ORDER BY seq`,
        [conversationId, limit],
      );
      return r.rows.map(toMessage);
    },
    async countBuyerMessagesSince(conversationId, since) {
      const r = await pool.query<{ n: number }>(
        `SELECT count(*)::int AS n FROM messages
         WHERE conversation_id = $1 AND role = 'buyer' AND created_at > $2`,
        [conversationId, since],
      );
      return r.rows[0]?.n ?? 0;
    },
    async addMessage(message, event) {
      if (!event) return insertMessage(pool, message);
      await inTransaction(pool, async (client) => {
        await insertMessage(client, message);
        await writeOutbox(client, [event]);
      });
    },
    async setMode(conversationId, mode, now, event) {
      await inTransaction(pool, async (client) => {
        await client.query('UPDATE conversations SET mode = $2, updated_at = $3 WHERE id = $1', [
          conversationId,
          mode,
          now,
        ]);
        if (event) await writeOutbox(client, [event]);
      });
    },
    addMessageOnce: (eventId, message, event) =>
      inTransaction(pool, async (client) => {
        const fresh = await client.query(
          'INSERT INTO processed_events (event_id) VALUES ($1) ON CONFLICT DO NOTHING',
          [eventId],
        );
        if (fresh.rowCount !== 1) return false;
        await insertMessage(client, message);
        if (event) await writeOutbox(client, [event]);
        return true;
      }),
    deleteIdleBefore: (before) =>
      inTransaction(pool, async (client) => {
        await client.query(
          `DELETE FROM messages WHERE conversation_id IN
             (SELECT id FROM conversations WHERE updated_at < $1)`,
          [before],
        );
        return (
          (await client.query('DELETE FROM conversations WHERE updated_at < $1', [before]))
            .rowCount ?? 0
        );
      }),
    async listRecent(buyerId) {
      const r = await pool.query<ConversationRow>(
        `SELECT c.*, (SELECT content FROM messages m WHERE m.conversation_id = c.id
           ORDER BY seq DESC LIMIT 1) AS last_message
                  FROM conversations c WHERE $1::text IS NULL OR c.buyer_id = $1
         ORDER BY (c.mode = 'human') DESC, c.updated_at DESC LIMIT 100`,
        [buyerId ?? null],
      );
      return r.rows.map((row) => ({
        ...toConversation(row),
        lastMessage: row.last_message ?? null,
      }));
    },
  };
}
