/**
 * Kontrak internal lapisan LLM (provider-agnostik).
 * Loop agen hanya bergantung pada bentuk ini; implementasi Gemini ada di
 * `lib/agent/llm/gemini.ts`.
 *
 * `rawContent` menyimpan `candidates[0].content` mentah dari provider agar
 * metadata model (mis. `thoughtSignature`) tidak hilang saat percakapan
 * dilanjutkan multi-putaran.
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
  /** ID asli dari provider (bila ada) untuk dicocokkan pada functionResponse. */
  rawId?: string;
  /** Metadata provider pada part functionCall (mis. thoughtSignature). */
  thoughtSignature?: string;
}

export type LlmMessage =
  | { role: 'system'; content: string }
  | { role: 'user'; content: string }
  | {
      role: 'assistant';
      content: string | null;
      toolCalls: LlmToolCall[];
      /** Content mentah provider untuk diputar ulang apa adanya. */
      rawContent?: unknown;
    }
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
  /** `candidates[0].content` mentah, dipertahankan utuh antar-putaran. */
  rawContent?: unknown;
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
