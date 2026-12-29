/**
 * Kontrak internal lapisan LLM (provider-agnostik).
 * Semua provider (OpenRouter dan provider lain di masa depan) harus
 * mengembalikan bentuk yang sama agar loop agen tidak bergantung vendor.
 */

export interface LlmToolDeclaration {
  name: string;
  description: string;
  parameters: Record<string, unknown>;
}

export interface LlmToolCall {
  id: string;
  name: string;
  /** Argumen mentah hasil parse JSON; validasi Zod dilakukan di loop. */
  arguments: unknown;
}

export type LlmMessage =
  | { role: 'system'; content: string }
  | { role: 'user'; content: string }
  | { role: 'assistant'; content: string | null; toolCalls: LlmToolCall[] }
  | { role: 'tool'; toolCallId: string; name: string; content: string };

export interface LlmGenerateRequest {
  messages: readonly LlmMessage[];
  tools: readonly LlmToolDeclaration[];
  signal?: AbortSignal;
}

export interface LlmGenerateResult {
  text: string | null;
  toolCalls: LlmToolCall[];
  model: string;
  finishReason?: string;
}

export interface LlmClient {
  readonly provider: string;
  readonly model: string;
  generate(request: LlmGenerateRequest): Promise<LlmGenerateResult>;
}

export class LlmConfigError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'LlmConfigError';
  }
}

export class LlmRequestError extends Error {
  readonly status?: number;

  constructor(message: string, options: { status?: number } = {}) {
    super(message);
    this.name = 'LlmRequestError';
    this.status = options.status;
  }
}
