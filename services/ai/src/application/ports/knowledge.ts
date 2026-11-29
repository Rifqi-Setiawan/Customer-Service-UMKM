export interface KnowledgeDocument {
  id: string;
  source: 'store' | 'product';
  title: string;
  content: string;
}

export interface EmbeddingClient {
  embed(text: string): Promise<number[]>;
}

export interface KnowledgeRepository {
  upsert(document: KnowledgeDocument, embedding: number[]): Promise<void>;
  remove(id: string): Promise<void>;
  nearest(embedding: number[], limit: number): Promise<KnowledgeDocument[]>;
}

export interface KnowledgeSearch {
  search(query: string): Promise<{ title: string; content: string }[]>;
}

export interface UsageMeter {
  usedToday(): Promise<number>;
  record(tokens: number): Promise<void>;
}
