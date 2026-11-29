export type ChatErrorCode = 'RATE_LIMITED' | 'CONVERSATION_NOT_FOUND';

export class ChatError extends Error {
  override readonly name = 'ChatError';
  constructor(
    readonly code: ChatErrorCode,
    message: string,
  ) {
    super(message);
  }
}
