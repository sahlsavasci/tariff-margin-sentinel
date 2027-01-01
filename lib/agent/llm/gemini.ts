/**
 * Klien Google Gemini (`@google/genai`) untuk loop agen.
 * Server-only: membaca GEMINI_API_KEY dan GEMINI_MODEL dari environment.
 *
 * Aturan yang dijaga:
 * - `temperature: 0`, model dikunci dari env (PRD 4, 9.3).
 * - Hanya tool yang diberikan pemanggil yang dideklarasikan (loop selalu
 *   memberi tepat 3 tool resmi).
 * - `candidates[0].content` mentah dipertahankan utuh (`rawContent`) agar
 *   metadata model seperti `thoughtSignature` tidak hilang antar-putaran.
 * - Satu kali retry untuk kegagalan jaringan / status Gemini yang retryable.
 *   Timeout total dikendalikan loop lewat AbortSignal, bukan di sini.
 */

import {
  GoogleGenAI,
  type Content,
  type GenerateContentParameters,
  type GenerateContentResponse,
  type Part,
} from '@google/genai';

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

export type GeminiFetchLike = (
  input: string | URL | Request,
  init?: RequestInit,
) => Promise<Response>;

export interface GeminiOptions {
  apiKey: string;
  model: string;
  /** Client SDK yang sudah dibuat (untuk injeksi pada test). */
  ai?: GoogleGenAI;
  /** Override `models.generateContent` (untuk test tanpa jaringan). */
  generateContent?: (
    params: GenerateContentParameters,
  ) => Promise<GenerateContentResponse>;
  /** Custom fetch untuk SDK (untuk test berbasis HTTP palsu). */
  fetchImpl?: GeminiFetchLike;
  /** Jumlah retry untuk kegagalan jaringan/retryable. Default 1. */
  maxRetries?: number;
}

export interface GeminiConfig {
  apiKey: string;
  model: string;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** Baca konfigurasi Gemini dari env; pesan jelas bila belum lengkap. */
export function readGeminiConfig(env: NodeJS.ProcessEnv = process.env): GeminiConfig {
  const apiKey = env.GEMINI_API_KEY?.trim();
  const model = env.GEMINI_MODEL?.trim();
  if (!apiKey) {
    throw new LlmConfigError('GEMINI_API_KEY belum diisi di environment server.');
  }
  if (!model) {
    throw new LlmConfigError('GEMINI_MODEL belum diisi di environment server.');
  }
  return { apiKey, model };
}

function parseToolResponseContent(content: string): Record<string, unknown> {
  try {
    const parsed: unknown = JSON.parse(content);
    if (isRecord(parsed)) return parsed;
    return { result: parsed };
  } catch {
    return { content };
  }
}

function asFunctionArgs(value: unknown): Record<string, unknown> {
  return isRecord(value) ? value : {};
}

/**
 * Konversi pesan internal → Content Gemini.
 * Pesan assistant dengan `rawContent` dipakai apa adanya (termasuk
 * thoughtSignature/thought parts). Beberapa pesan tool berurutan digabung
 * menjadi satu Content user berisi parts functionResponse.
 */
export function toGeminiContents(
  messages: readonly LlmMessage[],
): { systemInstruction?: string; contents: Content[] } {
  const systemParts: string[] = [];
  const contents: Content[] = [];
  const rawCallIdByToolCallId = new Map<string, string>();

  for (const message of messages) {
    if (message.role === 'system') {
      if (message.content.trim().length > 0) systemParts.push(message.content);
      continue;
    }

    if (message.role === 'user') {
      contents.push({ role: 'user', parts: [{ text: message.content }] });
      continue;
    }

    if (message.role === 'assistant') {
      for (const call of message.toolCalls) {
        if (call.rawId) rawCallIdByToolCallId.set(call.id, call.rawId);
      }

      if (isRecord(message.rawContent) && Array.isArray(message.rawContent.parts)) {
        const raw = message.rawContent as unknown as Content;
        contents.push(raw);
        continue;
      }

      const parts: Part[] = [];
      if (message.content && message.content.length > 0) {
        parts.push({ text: message.content });
      }
      for (const call of message.toolCalls) {
        parts.push({
          functionCall: {
            name: call.name,
            args: asFunctionArgs(call.arguments),
            ...(call.rawId ? { id: call.rawId } : {}),
          },
          ...(call.thoughtSignature ? { thoughtSignature: call.thoughtSignature } : {}),
        });
      }
      if (parts.length > 0) {
        contents.push({ role: 'model', parts });
      }
      continue;
    }

    // role === 'tool'
    const rawId = rawCallIdByToolCallId.get(message.toolCallId);
    const responsePart: Part = {
      functionResponse: {
        name: message.name,
        response: parseToolResponseContent(message.content),
        ...(rawId ? { id: rawId } : {}),
      },
    };
    const previous = contents[contents.length - 1];
    const previousIsToolResponse =
      previous && previous.role === 'user' && previous.parts?.every((part) => part.functionResponse);
    if (previous && previousIsToolResponse) {
      previous.parts = [...(previous.parts ?? []), responsePart];
    } else {
      contents.push({ role: 'user', parts: [responsePart] });
    }
  }

  const systemInstruction =
    systemParts.length > 0 ? systemParts.join('\n\n') : undefined;
  return { ...(systemInstruction ? { systemInstruction } : {}), contents };
}

function toGeminiTools(tools: readonly LlmToolDeclaration[]) {
  if (tools.length === 0) return undefined;
  return [
    {
      functionDeclarations: tools.map((tool) => ({
        name: tool.name,
        description: tool.description,
        parametersJsonSchema: tool.parameters,
      })),
    },
  ];
}

function isAbortError(error: unknown): boolean {
  return (
    error instanceof Error &&
    (error.name === 'AbortError' || error.name === 'TimeoutError')
  );
}

function errorStatus(error: unknown): number | undefined {
  if (!isRecord(error)) return undefined;
  if (typeof error.status === 'number') return error.status;
  if (typeof error.code === 'number') return error.code;
  if (isRecord(error.cause)) return errorStatus(error.cause);
  return undefined;
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function isRetryableError(error: unknown): boolean {
  if (isAbortError(error)) return false;
  const status = errorStatus(error);
  if (status !== undefined) {
    return status === 408 || status === 429 || status >= 500;
  }
  if (error instanceof TypeError) return true;
  const message = errorMessage(error).toLowerCase();
  return /fetch failed|network|econnreset|econnrefused|etimedout|enotfound|socket|terminated|undici/.test(
    message,
  );
}

function parseGeminiResponse(
  response: GenerateContentResponse,
  fallbackModel: string,
): LlmGenerateResult {
  if (!isRecord(response)) {
    throw new LlmRequestError('Respons Gemini bukan objek yang valid.');
  }
  const candidates = Array.isArray(response.candidates) ? response.candidates : [];
  const first = candidates[0];
  if (!first) {
    throw new LlmRequestError('Respons Gemini tidak memuat candidates.');
  }
  const content = first.content;
  const parts = Array.isArray(content?.parts) ? content.parts : [];

  let text = '';
  const toolCalls: LlmToolCall[] = [];
  let callIndex = 0;

  for (const part of parts) {
    if (typeof part.text === 'string' && part.thought !== true) {
      text += part.text;
    }
    if (part.functionCall) {
      callIndex += 1;
      const fn = part.functionCall;
      const name = typeof fn.name === 'string' ? fn.name : '';
      const rawId =
        typeof fn.id === 'string' && fn.id.length > 0 ? fn.id : undefined;
      const id = rawId ?? `call_${callIndex}_${name || 'unknown'}`;
      toolCalls.push({
        id,
        name,
        arguments: fn.args ?? {},
        ...(rawId ? { rawId } : {}),
        ...(typeof part.thoughtSignature === 'string'
          ? { thoughtSignature: part.thoughtSignature }
          : {}),
      });
    }
  }

  return {
    text: text.length > 0 ? text : null,
    toolCalls,
    model: fallbackModel,
    ...(typeof first.finishReason === 'string'
      ? { finishReason: first.finishReason }
      : {}),
    ...(content ? { rawContent: content } : {}),
  };
}

export function createGeminiClient(options: GeminiOptions): LlmClient {
  const apiKey = options.apiKey.trim();
  const model = options.model.trim();
  if (!apiKey) throw new LlmConfigError('GEMINI_API_KEY kosong.');
  if (!model) throw new LlmConfigError('GEMINI_MODEL kosong.');

  const maxRetries = Math.max(0, options.maxRetries ?? 1);
  const ai =
    options.ai ??
    new GoogleGenAI({
      apiKey,
      ...(options.fetchImpl
        ? { httpOptions: { fetch: options.fetchImpl as never } }
        : {}),
    });
  const invoke =
    options.generateContent ??
    ((params: GenerateContentParameters) => ai.models.generateContent(params));

  return {
    provider: 'gemini',
    model,
    async generate(request: LlmGenerateRequest): Promise<LlmGenerateResult> {
      const { systemInstruction, contents } = toGeminiContents(request.messages);
      const params: GenerateContentParameters = {
        model,
        contents,
        config: {
          temperature: 0,
          automaticContinuation: false,
          ...(systemInstruction ? { systemInstruction } : {}),
          ...(toGeminiTools(request.tools)
            ? { tools: toGeminiTools(request.tools) }
            : {}),
          ...(request.signal ? { abortSignal: request.signal } : {}),
        },
      };

      let lastError: unknown;
      for (let attempt = 0; attempt <= maxRetries; attempt += 1) {
        if (request.signal?.aborted) {
          throw request.signal.reason ?? new DOMException('Aborted', 'AbortError');
        }
        try {
          const response = await invoke(params);
          return parseGeminiResponse(response, model);
        } catch (error) {
          if (isAbortError(error)) throw error;
          lastError = error;
          const canRetry = attempt < maxRetries && isRetryableError(error);
          if (!canRetry) break;
        }
      }

      if (isAbortError(lastError)) throw lastError;
      const status = errorStatus(lastError);
      throw new LlmRequestError(
        `Gagal memanggil Gemini: ${errorMessage(lastError)}`,
        status !== undefined ? { status } : {},
      );
    },
  };
}
