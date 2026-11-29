import type { Pool } from '@toko/platform';
import type { KnowledgeDocument, KnowledgeRepository } from '../application/ports/knowledge.js';

const literal = (vector: number[]): string => `[${vector.join(',')}]`;

export function postgresKnowledgeRepository(pool: Pool): KnowledgeRepository {
  return {
    async upsert(doc, embedding) {
      await pool.query(
        `INSERT INTO documents (id, source, title, content, embedding, updated_at)
         VALUES ($1, $2, $3, $4, $5::vector, now())
         ON CONFLICT (id) DO UPDATE SET title = $3, content = $4, embedding = $5::vector,
           updated_at = now()`,
        [doc.id, doc.source, doc.title, doc.content, literal(embedding)],
      );
    },
    async remove(id) {
      await pool.query('DELETE FROM documents WHERE id = $1', [id]);
    },
    async nearest(embedding, limit) {
      const result = await pool.query<KnowledgeDocument>(
        `SELECT id, source, title, content FROM documents
         ORDER BY embedding <=> $1::vector LIMIT $2`,
        [literal(embedding), limit],
      );
      return result.rows;
    },
  };
}
