import { productUpdatedSchema, type EventEnvelope } from '@toko/contracts';
import type { KnowledgeService } from '../../application/knowledge-service.js';

export const PRODUCT_EVENTS = ['product.updated'];

export async function handleProductEvent(
  knowledge: KnowledgeService,
  event: EventEnvelope,
): Promise<void> {
  await knowledge.indexProduct(productUpdatedSchema.parse(event.data));
}
