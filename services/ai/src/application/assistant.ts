import type { ReplyRequest } from '@toko/contracts';
import type { LlmClient, LlmMessage, ToolCall } from './ports/llm-client.js';
import type { KnowledgeSearch, UsageMeter } from './ports/knowledge.js';
import type { ShopGateway } from './ports/shop-gateway.js';
import { systemPrompt } from './prompt.js';
import { createTools, type ToolContext } from './tools.js';

export const MAX_ROUNDS = 4;
const GIVE_UP_TEXT = 'Maaf, pertanyaan ini saya teruskan ke penjual ya, mohon ditunggu.';
const ANSWER_NOW =
  'Batas pemanggilan tool sudah habis. Jawab pembeli sekarang hanya dari hasil tool di atas, ' +
  'tanpa memanggil tool lagi. Bila informasinya belum cukup, katakan dengan jujur.';

export class BudgetExceeded extends Error {
  override readonly name = 'BudgetExceeded';
}

export interface AssistantReply {
  text: string;
  handoff: boolean;
  draftOrderId: string | null;
}

const todayInJakarta = (now: Date): string =>
  new Date(now.getTime() + 7 * 3_600_000).toISOString().slice(0, 10);

function toLlmMessages(history: ReplyRequest['history']): LlmMessage[] {
  return history.map((turn) => {
    if (turn.role === 'buyer') return { role: 'user', content: turn.content };
    const prefix = turn.role === 'seller' ? '[Penjual] ' : turn.role === 'system' ? '[Info] ' : '';
    return { role: 'assistant', content: prefix + turn.content };
  });
}

export function createAssistant(deps: {
  llm: LlmClient;
  shop: ShopGateway;
  knowledge: KnowledgeSearch;
  usage: UsageMeter;
  dailyTokenLimit: number;
  clock: () => Date;
}) {
  const tools = createTools({ shop: deps.shop, knowledge: deps.knowledge });

  return {
    async reply(request: ReplyRequest, onDelta: (text: string) => void): Promise<AssistantReply> {
      const context: ToolContext = {
        buyerId: request.buyerId,
        turnId: request.turnId,
        callIndex: 0,
        state: { handoff: false, draftOrderId: null },
      };
      const messages: LlmMessage[] = [
        { role: 'system', content: systemPrompt(todayInJakarta(deps.clock())) },
        ...toLlmMessages(request.history),
      ];

      // Putaran terakhir tanpa tool: model yang terus mencari (mis. produk pengganti) dipaksa
      // menjawab dari yang sudah ia dapat, daripada pembeli langsung dioper ke penjual.
      for (let round = 0; round <= MAX_ROUNDS; round += 1) {
        if ((await deps.usage.usedToday()) >= deps.dailyTokenLimit) {
          throw new BudgetExceeded('daily token budget used up');
        }
        const last = round === MAX_ROUNDS;
        if (last) messages.push({ role: 'system', content: ANSWER_NOW });
        let text = '';
        const calls: ToolCall[] = [];
        for await (const event of deps.llm.stream({
          messages,
          tools: last ? [] : tools.definitions,
        })) {
          if (event.type === 'text') {
            text += event.delta;
            onDelta(event.delta);
          } else if (event.type === 'tool_calls') {
            calls.push(...event.calls);
          } else {
            await deps.usage.record(event.tokens);
          }
        }
        if (last ? text.trim() !== '' : calls.length === 0) return { text, ...context.state };
        if (last) break;

        messages.push({ role: 'assistant', content: text, toolCalls: calls });
        for (const call of calls) {
          context.callIndex += 1;
          messages.push({
            role: 'tool',
            toolCallId: call.id,
            content: await tools.execute(call.name, call.arguments, context),
          });
        }
      }
      // Model tetap tidak menjawab: lebih baik serahkan ke manusia.
      onDelta(GIVE_UP_TEXT);
      return { text: GIVE_UP_TEXT, handoff: true, draftOrderId: context.state.draftOrderId };
    },
  };
}

export type Assistant = ReturnType<typeof createAssistant>;
