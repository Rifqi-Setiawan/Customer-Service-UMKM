import type { ProductDto } from '@toko/contracts';
import { STORE_POLICY } from '../domain/store-policy.js';
import type { EmbeddingClient, KnowledgeRepository } from './ports/knowledge.js';

const rupiah = (n: number): string => `Rp${n.toLocaleString('id-ID')}`;

export function createKnowledgeService(deps: {
  repository: KnowledgeRepository;
  embedding: EmbeddingClient;
}) {
  const { repository, embedding } = deps;

  const store = async (id: string, source: 'store' | 'product', title: string, content: string) => {
    await repository.upsert(
      { id, source, title, content },
      await embedding.embed(`${title}\n${content}`),
    );
  };

  return {
    async indexStorePolicy(): Promise<void> {
      for (const doc of STORE_POLICY)
        await store(`store:${doc.slug}`, 'store', doc.title, doc.content);
    },

    /** Produk nonaktif dihapus supaya asisten tidak menawarkannya. */
    async indexProduct(product: ProductDto): Promise<void> {
      const id = `product:${product.id}`;
      if (!product.active) {
        await repository.remove(id);
        return;
      }
      const kind =
        product.kind === 'preorder'
          ? `pre-order, pesan minimal H-${String(product.leadDays)}`
          : 'produk siap, hanya bisa diambil hari yang sama';
      await store(
        id,
        'product',
        product.name,
        `${product.name} (${product.id}), ${rupiah(product.priceRupiah)}, ${kind}. ${product.description}`,
      );
    },

    async search(query: string): Promise<{ title: string; content: string }[]> {
      const found = await repository.nearest(await embedding.embed(query), 3);
      return found.map(({ title, content }) => ({ title, content }));
    },
  };
}

export type KnowledgeService = ReturnType<typeof createKnowledgeService>;
