import type { GenerateContentParameters, GenerateContentResponse } from '@google/genai';
import { describe, expect, it, vi } from 'vitest';

import {
  createGeminiClient,
  readGeminiConfig,
  toGeminiContents,
  type GeminiFetchLike,
} from './gemini';
import { createLlmClientFromEnv } from './index';
import { LlmConfigError, LlmRequestError, type LlmToolDeclaration } from './types';

function env(vars: Record<string, string>): NodeJS.ProcessEnv {
  return vars as unknown as NodeJS.ProcessEnv;
}

function response(parts: unknown[], overrides: Record<string, unknown> = {}) {
  return {
    candidates: [
      {
        content: { role: 'model', parts },
        finishReason: 'STOP',
      },
    ],
    ...overrides,
  } as unknown as GenerateContentResponse;
}

const SAMPLE_TOOL: LlmToolDeclaration = {
  name: 'get_route_cost_data',
  description: 'Ambil data rute.',
  parameters: { type: 'object', properties: {}, additionalProperties: false },
};

describe('readGeminiConfig', () => {
  it('membaca GEMINI_API_KEY dan GEMINI_MODEL dari env', () => {
    expect(
      readGeminiConfig(
        env({ GEMINI_API_KEY: ' key-1 ', GEMINI_MODEL: ' gemini-3.6-flash ' }),
      ),
    ).toEqual({ apiKey: 'key-1', model: 'gemini-3.6-flash' });
  });

  it('melempar LlmConfigError bila key atau model kosong', () => {
    expect(() => readGeminiConfig(env({ GEMINI_MODEL: 'm' }))).toThrow(LlmConfigError);
    expect(() => readGeminiConfig(env({ GEMINI_API_KEY: 'k' }))).toThrow(LlmConfigError);
  });

  it('createLlmClientFromEnv membuat klien gemini', () => {
    const client = createLlmClientFromEnv(
      env({ GEMINI_API_KEY: 'k', GEMINI_MODEL: 'gemini-3.6-flash' }),
    );
    expect(client.provider).toBe('gemini');
    expect(client.model).toBe('gemini-3.6-flash');
  });
});

describe('toGeminiContents', () => {
  it('memakai rawContent assistant apa adanya (thoughtSignature ikut)', () => {
    const rawContent = {
      role: 'model',
      parts: [
        { text: 'rencana', thought: true, thoughtSignature: 'sig-1' },
        {
          functionCall: { name: 'get_route_cost_data', args: {}, id: 'fc-1' },
          thoughtSignature: 'sig-2',
        },
      ],
    };
    const result = toGeminiContents([
      { role: 'system', content: 'Sistem.' },
      { role: 'user', content: 'Solar naik 20%.' },
      {
        role: 'assistant',
        content: 'rencana',
        toolCalls: [
          {
            id: 'fc-1',
            rawId: 'fc-1',
            name: 'get_route_cost_data',
            arguments: {},
            thoughtSignature: 'sig-2',
          },
        ],
        rawContent,
      },
      {
        role: 'tool',
        toolCallId: 'fc-1',
        name: 'get_route_cost_data',
        content: '{"ok":true}',
      },
    ]);

    expect(result.systemInstruction).toBe('Sistem.');
    expect(result.contents).toHaveLength(3);
    expect(result.contents[1]).toBe(rawContent);
    expect(result.contents[2]).toEqual({
      role: 'user',
      parts: [
        {
          functionResponse: {
            name: 'get_route_cost_data',
            response: { ok: true },
            id: 'fc-1',
          },
        },
      ],
    });
  });

  it('menggabungkan beberapa functionResponse berurutan menjadi satu Content', () => {
    const result = toGeminiContents([
      { role: 'user', content: 'x' },
      {
        role: 'assistant',
        content: null,
        toolCalls: [
          { id: 'a', rawId: 'a', name: 'get_route_cost_data', arguments: {} },
          { id: 'b', rawId: 'b', name: 'evaluate_route_options', arguments: {} },
        ],
      },
      { role: 'tool', toolCallId: 'a', name: 'get_route_cost_data', content: '{"a":1}' },
      { role: 'tool', toolCallId: 'b', name: 'evaluate_route_options', content: '{"b":2}' },
    ]);
    expect(result.contents).toHaveLength(3);
    expect(result.contents[2]?.parts).toHaveLength(2);
  });
});

describe('createGeminiClient', () => {
  it('mengirim temperature 0, tools parametersJsonSchema, dan mempertahankan rawContent', async () => {
    const raw = response([
      { text: 'Rencana:', thought: true },
      { text: 'Ambil data.' },
      {
        functionCall: { id: 'fc-1', name: 'get_route_cost_data', args: { route_filter: 'FTL' } },
        thoughtSignature: 'sig-1',
      },
    ]);
    const generateContent = vi.fn(async (params: GenerateContentParameters) => {
      void params;
      return raw;
    });
    const client = createGeminiClient({
      apiKey: 'k',
      model: 'gemini-3.6-flash',
      generateContent,
    });

    const result = await client.generate({
      messages: [
        { role: 'system', content: 'Sistem.' },
        { role: 'user', content: 'Solar naik 20%.' },
      ],
      tools: [SAMPLE_TOOL],
    });

    expect(result.text).toBe('Ambil data.');
    expect(result.toolCalls).toEqual([
      {
        id: 'fc-1',
        rawId: 'fc-1',
        name: 'get_route_cost_data',
        arguments: { route_filter: 'FTL' },
        thoughtSignature: 'sig-1',
      },
    ]);
    expect(result.rawContent).toBe(raw.candidates?.[0]?.content);
    expect(result.model).toBe('gemini-3.6-flash');

    const params = generateContent.mock.calls[0][0];
    expect(params.model).toBe('gemini-3.6-flash');
    expect(params.config?.temperature).toBe(0);
    expect(params.config?.systemInstruction).toBe('Sistem.');
    expect(params.config?.tools).toEqual([
      {
        functionDeclarations: [
          {
            name: 'get_route_cost_data',
            description: 'Ambil data rute.',
            parametersJsonSchema: SAMPLE_TOOL.parameters,
          },
        ],
      },
    ]);
  });

  it('retry sekali untuk kegagalan jaringan lalu berhasil', async () => {
    const generateContent = vi
      .fn<NonNullable<Parameters<typeof createGeminiClient>[0]['generateContent']>>()
      .mockRejectedValueOnce(new TypeError('fetch failed'))
      .mockResolvedValueOnce(response([{ text: 'ok' }]));
    const client = createGeminiClient({
      apiKey: 'k',
      model: 'm',
      generateContent,
    });
    const result = await client.generate({ messages: [], tools: [] });
    expect(result.text).toBe('ok');
    expect(generateContent).toHaveBeenCalledTimes(2);
  });

  it('tidak retry untuk error non-retryable dan membungkus LlmRequestError', async () => {
    const apiError = Object.assign(new Error('permintaan salah'), { status: 400 });
    const generateContent = vi.fn(async () => {
      throw apiError;
    });
    const client = createGeminiClient({
      apiKey: 'k',
      model: 'm',
      generateContent,
    });
    await expect(client.generate({ messages: [], tools: [] })).rejects.toBeInstanceOf(
      LlmRequestError,
    );
    expect(generateContent).toHaveBeenCalledTimes(1);
  });

  it('memakai fetchImpl kustom bila diberikan', async () => {
    const fetchImpl = vi.fn(async () => {
      return new Response(
        JSON.stringify({
          candidates: [{ content: { role: 'model', parts: [{ text: 'halo' }] } }],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );
    });
    const client = createGeminiClient({
      apiKey: 'k',
      model: 'gemini-3.6-flash',
      fetchImpl: fetchImpl as unknown as GeminiFetchLike,
    });
    const result = await client.generate({ messages: [{ role: 'user', content: 'hai' }], tools: [] });
    expect(result.text).toBe('halo');
    expect(fetchImpl).toHaveBeenCalled();
  });
});
