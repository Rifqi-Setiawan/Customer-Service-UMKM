import { CHAT_MESSAGE_POSTED, chatMessagePostedSchema, type EventEnvelope } from '@toko/contracts';
import type { WhatsAppService } from '../../application/whatsapp-service.js';

export const CHAT_EVENTS = [CHAT_MESSAGE_POSTED];

export const onChatEvent =
  (service: WhatsAppService) =>
  (event: EventEnvelope): Promise<void> =>
    service.onPosted(event.id, chatMessagePostedSchema.parse(event.data));
