/**
 * Factory lapisan LLM. Satu-satunya provider saat ini: Google Gemini
 * (`@google/genai`). Modul lain cukup bergantung pada `LlmClient`.
 */

import {
  createGeminiClient,
  readGeminiConfig,
  type GeminiConfig,
  type GeminiFetchLike,
  type GeminiOptions,
} from './gemini';
import type { LlmClient } from './types';

export * from './types';
export {
  createGeminiClient,
  readGeminiConfig,
  type GeminiConfig,
  type GeminiFetchLike,
  type GeminiOptions,
};

export function createLlmClientFromEnv(env: NodeJS.ProcessEnv = process.env): LlmClient {
  return createGeminiClient(readGeminiConfig(env));
}
