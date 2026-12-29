/**
 * Klien OpenRouter (API OpenAI-compatible: POST /chat/completions).
 * Server-only: memakai OPENROUTER_API_KEY dari environment, tanpa dependency
 * tambahan (fetch bawaan Node 22).
 *
 * Aturan PRD yang dijaga di sini:
 * - temperature 0
 * - tool calling format OpenAI; nama tool tetap divalidasi di loop
 * - satu kali retry khusus error jaringan (bukan error HTTP 4xx/5xx)
 */

import {
  LlmConfigError,
  LlmRequestError,
  type LlmClient,
  type LlmGenerateRequest,
  type LlmGenerateResult,
  type LlmMessage,
  type LlmToolCall,
  type LlmToolDeclaration,
} from './types';

export const DEFAULT_OPENROUTER_BASE_URL = 'https://openrouter.ai/api/v1';
const APP_TITLE = 'Tariff & Margin Sentinel';

export type FetchLike = (input: string | URL | Request, init?: RequestInit) => Promise<Response>;

export interface OpenRouterOptions {
  apiKey: string;
  model: string;
  baseUrl?: string;
  fetchImpl?: FetchLike;
  /** Jumlah retry untuk kegagalan jaringan. Default 1 (PRD 9.3). */
  maxRetries?: number;
}

export interface OpenRouterConfig {
  apiKey: string;
  model: string;
  baseUrl: string;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** Baca konfigurasi OpenRouter dari env; lempar pesan jelas bila belum lengkap. */
export function readOpenRouterConfig(env: NodeJS.ProcessEnv = process.env): OpenRouterConfig {
  const apiKey = env.OPENROUTER_API_KEY?.trim();
  const model = env.OPENROUTER_MODEL?.trim();
  if (!apiKey) {
    throw new LlmConfigError('OPENROUTER_API_KEY belum diisi di environment server.');
  }
  if (!model) {
    throw new LlmConfigError('OPENROUTER_MODEL belum diisi di environment server.');
  }
  const baseUrl = (env.OPENROUTER_BASE_URL?.trim() || DEFAULT_OPENROUTER_BASE_URL).replace(/\/+$/, '');
  return { apiKey, model, baseUrl };
}

function toWireMessage(message: LlmMessage): Record<string, unknown> {
  switch (message.role) {
    case 'system':
      return { role: 'system', content: message.content };
    case 'user':
      return { role: 'user', content: message.content };
    case 'assistant': {
      const wire: Record<string, unknown> = {
        role: 'assistant',
        content: message.content,
      };
      if (message.toolCalls.length > 0) {
        wire.tool_calls = message.toolCalls.map((call) => ({
          id: call.id,
          type: 'function',
          function: {
            name: call.name,
            arguments: JSON.stringify(call.arguments ?? {}),
          },
        }));
      }
      return wire;
    }
    case 'tool':
      return {
        role: 'tool',
        tool_call_id: message.toolCallId,
        content: message.content,
      };
  }
}

function toWireTool(tool: LlmToolDeclaration): Record<string, unknown> {
  return {
    type: 'function',
    function: {
      name: tool.name,
      description: tool.description,
      parameters: tool.parameters,
    },
  };
}

function parseContent(value: unknown): string | null {
  if (typeof value === 'string') return value;
  if (Array.isArray(value)) {
    const parts: string[] = [];
    for (const part of value) {
      if (isRecord(part) && typeof part.text === 'string') parts.push(part.text);
      else if (typeof part === 'string') parts.push(part);
    }
    const joined = parts.join('');
    return joined.length > 0 ? joined : null;
  }
  return null;
}

function parseToolCall(raw: unknown, index: number): LlmToolCall {
  const obj = isRecord(raw) ? raw : {};
  const fn = isRecord(obj.function) ? obj.function : {};
  const name = typeof fn.name === 'string' ? fn.name : '';
  let args: unknown = {};
  if (typeof fn.arguments === 'string') {
    const trimmed = fn.arguments.trim();
    if (trimmed.length === 0) {
      args = {};
    } else {
      try {
        args = JSON.parse(trimmed);
      } catch {
        // Biarkan loop/Zod yang mengembalikan error format ke model.
        args = fn.arguments;
      }
    }
  } else if (fn.arguments !== undefined) {
    args = fn.arguments;
  }
  const id =
    typeof obj.id === 'string' && obj.id.length > 0
      ? obj.id
      : `call_${index + 1}_${name || 'unknown'}`;
  return { id, name, arguments: args };
}

function parseChoicePayload(raw: unknown, fallbackModel: string): LlmGenerateResult {
  if (!isRecord(raw)) {
    throw new LlmRequestError('Respons OpenRouter bukan objek JSON yang valid.');
  }
  const choices = Array.isArray(raw.choices) ? raw.choices : [];
  const first = isRecord(choices[0]) ? choices[0] : null;
  if (!first) {
    throw new LlmRequestError('Respons OpenRouter tidak memuat choices.');
  }
  const message = isRecord(first.message) ? first.message : null;
  if (!message) {
    throw new LlmRequestError('Respons OpenRouter tidak memuat message.');
  }
  const rawToolCalls = Array.isArray(message.tool_calls) ? message.tool_calls : [];
  return {
    text: parseContent(message.content),
    toolCalls: rawToolCalls.map((call, index) => parseToolCall(call, index)),
    model: typeof raw.model === 'string' && raw.model.length > 0 ? raw.model : fallbackModel,
    finishReason: typeof first.finish_reason === 'string' ? first.finish_reason : undefined,
  };
}

function isAbortError(error: unknown): boolean {
  return error instanceof Error && (error.name === 'AbortError' || error.name === 'TimeoutError');
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

export function createOpenRouterClient(options: OpenRouterOptions): LlmClient {
  const apiKey = options.apiKey.trim();
  const model = options.model.trim();
  if (!apiKey) throw new LlmConfigError('OPENROUTER_API_KEY kosong.');
  if (!model) throw new LlmConfigError('OPENROUTER_MODEL kosong.');
  const baseUrl = (options.baseUrl?.trim() || DEFAULT_OPENROUTER_BASE_URL).replace(/\/+$/, '');
  const fetchImpl: FetchLike = options.fetchImpl ?? ((input, init) => fetch(input, init));
  const maxRetries = Math.max(0, options.maxRetries ?? 1);

  async function requestOnce(request: LlmGenerateRequest): Promise<Response> {
    const body: Record<string, unknown> = {
      model,
      temperature: 0,
      messages: request.messages.map(toWireMessage),
    };
    if (request.tools.length > 0) {
      body.tools = request.tools.map(toWireTool);
      body.tool_choice = 'auto';
    }
    const headers: Record<string, string> = {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
      'X-Title': APP_TITLE,
    };
    return fetchImpl(`${baseUrl}/chat/completions`, {
      method: 'POST',
      headers,
      body: JSON.stringify(body),
      signal: request.signal,
    });
  }

  return {
    provider: 'openrouter',
    model,
    async generate(request: LlmGenerateRequest): Promise<LlmGenerateResult> {
      let response: Response | null = null;
      let lastNetworkError: unknown = null;
      for (let attempt = 0; attempt <= maxRetries; attempt += 1) {
        try {
          response = await requestOnce(request);
          break;
        } catch (error) {
          if (isAbortError(error)) throw error;
          lastNetworkError = error;
          if (attempt === maxRetries) break;
        }
      }
      if (!response) {
        throw new LlmRequestError(
          `Gagal menghubungi OpenRouter: ${errorMessage(lastNetworkError)}`,
        );
      }
      if (!response.ok) {
        const detail = await response.text().catch(() => '');
        const snippet = detail.replace(/\s+/g, ' ').trim().slice(0, 300);
        throw new LlmRequestError(
          `OpenRouter membalas HTTP ${response.status}${snippet ? `: ${snippet}` : ''}`,
          { status: response.status },
        );
      }
      let raw: unknown;
      try {
        raw = await response.json();
      } catch (error) {
        throw new LlmRequestError(`Respons OpenRouter bukan JSON: ${errorMessage(error)}`);
      }
      return parseChoicePayload(raw, model);
    },
  };
}
