import { isoDateSchema, orderLineSchema, productIdSchema } from '@toko/contracts';
import { z } from 'zod';
import type { LlmTool } from './ports/llm-client.js';
import type { KnowledgeSearch } from './ports/knowledge.js';
import { ShopError, type ShopGateway } from './ports/shop-gateway.js';

/** Hal yang diketahui sistem, bukan model: siapa pembelinya dan giliran percakapan yang mana. */
export interface ToolContext {
  buyerId: string;
  turnId: string;
  callIndex: number;
  state: { handoff: boolean; draftOrderId: string | null };
}

interface Tool<S extends z.ZodType> {
  description: string;
  schema: S;
  run(args: z.infer<S>, context: ToolContext): Promise<unknown>;
}

const define = <S extends z.ZodType>(tool: Tool<S>): Tool<z.ZodType> => tool;

export function createTools(deps: { shop: ShopGateway; knowledge: KnowledgeSearch }) {
  const { shop, knowledge } = deps;

  const tools: Record<string, Tool<z.ZodType>> = {
    searchProducts: define({
      description: 'Cari produk yang dijual beserta harga, jenis (siap/pre-order), dan deskripsi.',
      schema: z.object({ query: z.string().max(100).default('') }),
      async run({ query }) {
        const words = query.toLowerCase().split(/\s+/).filter(Boolean);
        const products = (await shop.products()).filter((p) => p.active);
        const matches = products.filter((p) =>
          words.some((w) => `${p.name} ${p.description}`.toLowerCase().includes(w)),
        );
        return (matches.length > 0 ? matches : products).map((p) => ({
          productId: p.id,
          name: p.name,
          priceRupiah: p.priceRupiah,
          kind: p.kind,
          minDaysAhead: p.leadDays,
          description: p.description,
        }));
      },
    }),
    getProductDetail: define({
      description: 'Detail satu produk berdasarkan productId.',
      schema: z.object({ productId: productIdSchema }),
      async run({ productId }) {
        const product = (await shop.products()).find((p) => p.id === productId && p.active);
        return product ?? { error: 'produk tidak ditemukan' };
      },
    }),
    checkAvailability: define({
      description: 'Sisa stok/kuota semua produk untuk satu tanggal ambil (YYYY-MM-DD).',
      schema: z.object({ date: isoDateSchema }),
      run: ({ date }) => shop.availability(date),
    }),
    searchStoreInfo: define({
      description: 'Cari aturan toko: jam buka, lokasi, pembayaran/DP, pembatalan, alergen.',
      schema: z.object({ query: z.string().min(1).max(200) }),
      run: ({ query }) => knowledge.search(query),
    }),
    createOrderDraft: define({
      description:
        'Buat DRAFT pesanan. Pembeli masih harus menekan Konfirmasi dan Bayar sendiri di layar.',
      schema: z.object({
        pickupDate: isoDateSchema,
        items: z.array(orderLineSchema).min(1).max(10),
      }),
      async run(args, context) {
        const draft = await shop.createDraft(
          context.buyerId,
          { pickupDate: args.pickupDate, items: args.items },
          `${context.turnId}:${String(context.callIndex)}`,
        );
        context.state.draftOrderId = draft.id;
        return { ...draft, note: 'Minta pembeli menekan tombol Konfirmasi pada kartu draft.' };
      },
    }),
    getMyOrders: define({
      description: 'Daftar pesanan milik pembeli ini beserta statusnya.',
      schema: z.object({}),
      run: (_args, context) => shop.myOrders(context.buyerId),
    }),
    requestHandoff: define({
      description: 'Teruskan percakapan ke penjual manusia.',
      schema: z.object({ reason: z.string().max(200) }),
      run(_args, context) {
        context.state.handoff = true;
        return Promise.resolve({ ok: true });
      },
    }),
  };

  const definitions: LlmTool[] = Object.entries(tools).map(([name, tool]) => ({
    name,
    description: tool.description,
    parameters: z.toJSONSchema(tool.schema, { io: 'input' }),
  }));

  /** Tidak pernah melempar: kesalahan dikembalikan ke model supaya ia bisa menjelaskannya. */
  async function execute(
    name: string,
    rawArguments: string,
    context: ToolContext,
  ): Promise<string> {
    const tool = tools[name];
    if (!tool) return JSON.stringify({ error: `unknown tool ${name}` });
    let parsed: unknown;
    try {
      parsed = tool.schema.parse(JSON.parse(rawArguments || '{}'));
    } catch {
      return JSON.stringify({ error: 'argumen tidak valid', expected: tool.description });
    }
    try {
      return JSON.stringify(await tool.run(parsed, context));
    } catch (error) {
      if (error instanceof ShopError) return JSON.stringify({ error: error.message });
      throw error;
    }
  }

  return { definitions, execute };
}
