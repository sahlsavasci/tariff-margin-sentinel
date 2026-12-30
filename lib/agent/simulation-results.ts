/**
 * Envelope JSONB `simulations.results` (PRD 8.4) — sumber angka tunggal
 * untuk `create_staging_rate_proposal`.
 *
 * `schema_version` dijaga ringan agar baris legacy di DB dev menghasilkan
 * pesan jelas, bukan meledak tanpa konteks. Menaikkan versi berarti
 * menambah parser/migrasi, bukan mengubah arti versi lama.
 */

import { z } from 'zod';

import {
  CostShockInputSchema,
  RouteEvaluationSchema,
  type CostShockInput,
  type RouteEvaluation,
} from '../schemas';

import { SimulationFormatError } from './errors';

export const SIMULATION_SCHEMA_VERSION = 1 as const;

export const SimulationRouteResultSchema = z.object({
  evaluation: RouteEvaluationSchema,
  old_rate: z.number().int().positive(),
  baseline_monthly_trips: z.number().int().min(0),
  min_margin_bp: z.number().int().min(0).max(10000),
  max_rate_increase_bp: z.number().int().min(0).max(10000),
});
export type SimulationRouteResult = z.infer<typeof SimulationRouteResultSchema>;

export const SimulationResultsEnvelopeSchema = z
  .object({
    schema_version: z.literal(SIMULATION_SCHEMA_VERSION),
    routes: z.array(SimulationRouteResultSchema).min(1),
  })
  .refine(
    (envelope) => {
      const ids = envelope.routes.map((route) => route.evaluation.route_id);
      return new Set(ids).size === ids.length;
    },
    { message: 'route_id pada results tidak boleh duplikat.', path: ['routes'] },
  );
export type SimulationResultsEnvelope = z.infer<typeof SimulationResultsEnvelopeSchema>;

/** `cost_shocks` di `simulations` disimpan dalam persen (input mentah). */
export const StoredCostShocksSchema = CostShockInputSchema;

export interface SimulationRecord {
  simulation_id: string;
  run_id: string;
  cost_shocks: unknown;
  results: unknown;
  created_at?: string;
}

export function parseSimulationResults(raw: unknown): SimulationResultsEnvelope {
  const parsed = SimulationResultsEnvelopeSchema.safeParse(raw);
  if (parsed.success) return parsed.data;

  const version =
    typeof raw === 'object' && raw !== null && 'schema_version' in raw
      ? (raw as { schema_version?: unknown }).schema_version
      : undefined;
  const detail = parsed.error.issues
    .map((issue) => `${issue.path.join('.') || 'results'}: ${issue.message}`)
    .join('; ');
  throw new SimulationFormatError(
    `Data simulasi tidak dapat dibaca (schema_version diterima: ${SIMULATION_SCHEMA_VERSION}` +
      (version !== undefined ? `, ditemukan: ${String(version)}` : ', ditemukan: tidak ada') +
      `). ${detail}`,
  );
}

export function parseStoredCostShocks(raw: unknown): CostShockInput {
  const parsed = StoredCostShocksSchema.safeParse(raw);
  if (!parsed.success) {
    throw new SimulationFormatError(
      'Data cost_shocks pada simulasi tidak valid: ' +
        parsed.error.issues.map((issue) => `${issue.path.join('.')}: ${issue.message}`).join('; '),
    );
  }
  return parsed.data;
}

export function getRouteEvaluation(
  envelope: SimulationResultsEnvelope,
  routeId: string,
): RouteEvaluation | undefined {
  return envelope.routes.find((route) => route.evaluation.route_id === routeId)?.evaluation;
}
