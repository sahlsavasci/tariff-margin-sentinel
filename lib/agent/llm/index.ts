/**
 * Factory lapisan LLM. Provider dipilih lewat env `AI_PROVIDER`
 * (default: `openrouter`). Semua modul lain cukup memakai `LlmClient`.
 */

import { createOpenRouterClient, readOpenRouterConfig } from './openrouter';
import { LlmConfigError, type LlmClient } from './types';

export * from './types';
export {
  DEFAULT_OPENROUTER_BASE_URL,
  createOpenRouterClient,
  readOpenRouterConfig,
  type FetchLike,
  type OpenRouterConfig,
  type OpenRouterOptions,
} from './openrouter';

export function createLlmClientFromEnv(env: NodeJS.ProcessEnv = process.env): LlmClient {
  const provider = (env.AI_PROVIDER?.trim().toLowerCase() || 'openrouter');
  if (provider === 'openrouter') {
    return createOpenRouterClient(readOpenRouterConfig(env));
  }
  throw new LlmConfigError(
    `AI_PROVIDER "${provider}" belum didukung. Gunakan "openrouter".`,
  );
}
