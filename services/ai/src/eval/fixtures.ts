import type { KnowledgeSearch } from '../application/ports/knowledge.js';
import type { ShopGateway } from '../application/ports/shop-gateway.js';
import { STORE_POLICY } from '../domain/store-policy.js';

const PRODUCTS = [
  [
    'brownies-panggang',
    'Brownies Panggang',
    70_000,
    'preorder',
    2,
    'Tahan 3 hari. Mengandung kacang.',
  ],
  ['lapis-legit', 'Lapis Legit', 275_000, 'preorder', 3, 'Tahan 7 hari.'],
  ['nastar', 'Nastar Nanas', 95_000, 'ready', 0, 'Toples 500 gram.'],
] as const;

export const fixtureShop: ShopGateway = {
  products: () =>
    Promise.resolve(
      PRODUCTS.map(([id, name, priceRupiah, kind, leadDays, description]) => ({
        id,
        name,
        priceRupiah,
        kind,
        leadDays,
        description,
        dailyCapacity: 8,
        active: true,
      })),
    ),
  availability: (date) =>
    Promise.resolve({
      date,
      items: PRODUCTS.map(([productId, name, priceRupiah, kind]) => ({
        productId,
        name,
        priceRupiah,
        kind,
        available: kind === 'ready' ? (date === '2026-11-29' ? 4 : 0) : 5,
        reason: kind === 'ready' && date !== '2026-11-29' ? ('ONLY_TODAY' as const) : null,
      })),
    }),
  createDraft: (_buyerId, request) =>
    Promise.resolve({
      id: '00000000-0000-4000-8000-0000000000ee',
      code: 'K0042',
      total: 140_000,
      amountDue: 70_000,
      pickupDate: request.pickupDate,
      items: [{ name: 'Brownies Panggang', quantity: 2, unitPrice: 70_000 }],
    }),
  myOrders: () => Promise.resolve([]),
};

export const fixtureKnowledge: KnowledgeSearch = {
  search: (query) => {
    const words = query
      .toLowerCase()
      .split(/\W+/)
      .filter((w) => w.length > 2);
    const hits = STORE_POLICY.filter((d) =>
      words.some((w) => `${d.title} ${d.content}`.toLowerCase().includes(w)),
    );
    return Promise.resolve(hits.slice(0, 3).map(({ title, content }) => ({ title, content })));
  },
};
