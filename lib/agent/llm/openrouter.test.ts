import { describe, expect, it, vi } from 'vitest';

import { createLlmClientFromEnv } from './index';
import {
  DEFAULT_OPENROUTER_BASE_URL,
  createOpenRouterClient,
  readOpenRouterConfig,
} from './openrouter';
import {
  LlmConfigError,
  LlmRequestError,
  type LlmToolDeclaration,
} from './types';

function env(vars: Record<string, string>): NodeJS.ProcessEnv {
  return vars as unknown as NodeJS.ProcessEnv;
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

const SAMPLE_TOOL: LlmToolDeclaration = {
  name: 'get_route_cost_data',
  description: 'Ambil data rute.',
  parameters: { type: 'object', properties: {} },
};

function okCompletion(overrides: Record<string, unknown> = {}) {
  return {
    model: 'google/gemini-2.5-flash',
    choices: [
      {
        finish_reason: 'stop',
        message: { role: 'assistant', content: 'Rencana kerja.' },
        ...overrides,
      },
    ],
  };
}

describe('readOpenRouterConfig', () => {
  it('membaca API key, model, dan base URL default', () => {
    const config = readOpenRouterConfig(env({
      OPENROUTER_API_KEY: ' sk-or-test ',
      OPENROUTER_MODEL: ' google/gemini-2.5-flash ',
    }));
    expect(config).toEqual({
      apiKey: 'sk-or-test',
      model: 'google/gemini-2.5-flash',
      baseUrl: DEFAULT_OPENROUTER_BASE_URL,
    });
  });

  it('menghapus trailing slash dari OPENROUTER_BASE_URL', () => {
    const config = readOpenRouterConfig(env({
      OPENROUTER_API_KEY: 'sk-or-test',
      OPENROUTER_MODEL: 'openai/gpt-4o-mini',
      OPENROUTER_BASE_URL: 'https://example.test/api/v1/',
    }));
    expect(config.baseUrl).toBe('https://example.test/api/v1');
  });

  it('melempar LlmConfigError bila key atau model kosong', () => {
    expect(() =>
      readOpenRouterConfig(env({ OPENROUTER_MODEL: 'x' })),
    ).toThrow(LlmConfigError);
    expect(() =>
      readOpenRouterConfig(env({ OPENROUTER_API_KEY: 'k' })),
    ).toThrow(LlmConfigError);
  });
});

describe('createLlmClientFromEnv', () => {
  it('default ke openrouter bila AI_PROVIDER tidak diisi', () => {
    const client = createLlmClientFromEnv(env({
      OPENROUTER_API_KEY: 'k',
      OPENROUTER_MODEL: 'm',
    }));
    expect(client.provider).toBe('openrouter');
    expect(client.model).toBe('m');
  });

  it('menolak provider yang belum didukung', () => {
    expect(() =>
      createLlmClientFromEnv(env({ AI_PROVIDER: 'gemini' })),
    ).toThrow(LlmConfigError);
  });
});

describe('createOpenRouterClient', () => {
  it('mengirim request chat/completions dengan temperature 0, tools, dan header auth', async () => {
    const fetchImpl = vi.fn(async () =>
      jsonResponse({
        model: 'google/gemini-2.5-flash',
        choices: [
          {
            finish_reason: 'tool_calls',
            message: {
              role: 'assistant',
              content: null,
              tool_calls: [
                {
                  id: 'call_1',
                  type: 'function',
                  function: {
                    name: 'get_route_cost_data',
                    arguments: '{"route_filter":"FTL"}',
                  },
                },
              ],
            },
          },
        ],
      }),
    );
    const client = createOpenRouterClient({
      apiKey: 'sk-or-test',
      model: 'google/gemini-2.5-flash',
      fetchImpl,
    });

    const result = await client.generate({
      messages: [
        { role: 'system', content: 'Sistem.' },
        { role: 'user', content: 'Solar naik dua puluh persen.' },
        {
          role: 'assistant',
          content: null,
          toolCalls: [{ id: 'call_0', name: 'get_route_cost_data', arguments: {} }],
        },
        {
          role: 'tool',
          toolCallId: 'call_0',
          name: 'get_route_cost_data',
          content: '{"ok":true}',
        },
      ],
      tools: [SAMPLE_TOOL],
    });

    expect(result.text).toBeNull();
    expect(result.model).toBe('google/gemini-2.5-flash');
    expect(result.finishReason).toBe('tool_calls');
    expect(result.toolCalls).toEqual([
      { id: 'call_1', name: 'get_route_cost_data', arguments: { route_filter: 'FTL' } },
    ]);

    expect(fetchImpl).toHaveBeenCalledTimes(1);
    const [url, init] = fetchImpl.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe(`${DEFAULT_OPENROUTER_BASE_URL}/chat/completions`);
    expect(init.method).toBe('POST');
    const headers = init.headers as Record<string, string>;
    expect(headers.Authorization).toBe('Bearer sk-or-test');
    expect(headers['Content-Type']).toBe('application/json');
    expect(headers['X-Title']).toBe('Tariff & Margin Sentinel');

    const body = JSON.parse(String(init.body)) as Record<string, unknown>;
    expect(body.model).toBe('google/gemini-2.5-flash');
    expect(body.temperature).toBe(0);
    expect(body.tool_choice).toBe('auto');
    expect(body.tools).toEqual([
      {
        type: 'function',
        function: {
          name: 'get_route_cost_data',
          description: 'Ambil data rute.',
          parameters: { type: 'object', properties: {} },
        },
      },
    ]);
    const messages = body.messages as Array<Record<string, unknown>>;
    expect(messages[0]).toEqual({ role: 'system', content: 'Sistem.' });
    expect(messages[2]).toEqual({
      role: 'assistant',
      content: null,
      tool_calls: [
        {
          id: 'call_0',
          type: 'function',
          function: { name: 'get_route_cost_data', arguments: '{}' },
        },
      ],
    });
    expect(messages[3]).toEqual({
      role: 'tool',
      tool_call_id: 'call_0',
      content: '{"ok":true}',
    });
  });

  it('mempertahankan argumen JSON rusak sebagai string agar loop dapat menolaknya', async () => {
    const fetchImpl = vi.fn(async () =>
      jsonResponse({
        choices: [
          {
            message: {
              content: 'Rencana.',
              tool_calls: [
                {
                  type: 'function',
                  function: { name: 'evaluate_route_options', arguments: '{rusak' },
                },
              ],
            },
          },
        ],
      }),
    );
    const client = createOpenRouterClient({
      apiKey: 'k',
      model: 'm',
      fetchImpl,
    });
    const result = await client.generate({ messages: [], tools: [] });
    expect(result.text).toBe('Rencana.');
    expect(result.toolCalls[0]?.arguments).toBe('{rusak');
    expect(result.toolCalls[0]?.id).toMatch(/^call_/);
  });

  it('mengurai content berbentuk array teks', async () => {
    const fetchImpl = vi.fn(async () =>
      jsonResponse({
        choices: [
          {
            message: {
              content: [
                { type: 'text', text: 'Halo ' },
                { type: 'text', text: 'manajer.' },
              ],
            },
          },
        ],
      }),
    );
    const client = createOpenRouterClient({ apiKey: 'k', model: 'm', fetchImpl });
    const result = await client.generate({ messages: [], tools: [] });
    expect(result.text).toBe('Halo manajer.');
  });

  it('tidak me-retry error HTTP dan menyertakan status', async () => {
    const fetchImpl = vi.fn(async () =>
      new Response('rate limit', { status: 429 }),
    );
    const client = createOpenRouterClient({ apiKey: 'k', model: 'm', fetchImpl });
    const error = await client.generate({ messages: [], tools: [] }).catch((e) => e);
    expect(error).toBeInstanceOf(LlmRequestError);
    expect((error as LlmRequestError).status).toBe(429);
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });

  it('me-retry sekali error jaringan lalu berhasil', async () => {
    const fetchImpl = vi
      .fn<() => Promise<Response>>()
      .mockRejectedValueOnce(new TypeError('fetch failed'))
      .mockResolvedValueOnce(jsonResponse(okCompletion()));
    const client = createOpenRouterClient({ apiKey: 'k', model: 'm', fetchImpl });
    const result = await client.generate({ messages: [], tools: [] });
    expect(result.text).toBe('Rencana kerja.');
    expect(fetchImpl).toHaveBeenCalledTimes(2);
  });

  it('gagal setelah retry jaringan habis', async () => {
    const fetchImpl = vi.fn(async () => {
      throw new TypeError('fetch failed');
    });
    const client = createOpenRouterClient({ apiKey: 'k', model: 'm', fetchImpl });
    await expect(client.generate({ messages: [], tools: [] })).rejects.toThrow(
      LlmRequestError,
    );
    expect(fetchImpl).toHaveBeenCalledTimes(2);
  });

  it('tidak me-retry AbortError', async () => {
    const abort = new Error('aborted');
    abort.name = 'AbortError';
    const fetchImpl = vi.fn(async () => {
      throw abort;
    });
    const client = createOpenRouterClient({ apiKey: 'k', model: 'm', fetchImpl });
    await expect(client.generate({ messages: [], tools: [] })).rejects.toThrow('aborted');
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });
});
