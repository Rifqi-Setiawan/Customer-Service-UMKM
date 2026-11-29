import type { ChatTurn } from '@toko/contracts';

export interface AssistantAnswer {
  text: string;
  handoff: boolean;
  draftOrderId: string | null;
  degraded: boolean;
}

export interface AssistantGateway {
  reply(
    request: { buyerId: string; turnId: string; history: ChatTurn[] },
    onDelta: (text: string) => void,
  ): Promise<AssistantAnswer>;
}
