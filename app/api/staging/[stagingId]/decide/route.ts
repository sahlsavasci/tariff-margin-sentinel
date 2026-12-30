/**
 * POST /api/staging/[stagingId]/decide — keputusan individual (PRD 9.5,
 * AC-04, AC-05, AC-07, AC-15). Pemilik: Sahl (dari Array, 29 Des 2026).
 *
 * Handler tipis: validasi, hitung ulang metrik dengan `lib/calc`, lalu RPC
 * `resolve_staging_decision`. Status, staleness, perubahan tarif, dan audit log
 * diputuskan RPC dalam satu transaksi.
 */

import { z } from 'zod';

import { supabaseAdmin } from '@/lib/db/server';
import { DecideBodySchema } from '@/lib/schemas';
import {
  adjustedRateError,
  computeFinalMetrics,
  finalRateFor,
  type RouteTerms,
  type StagingFigures,
} from '@/lib/staging/final-metrics';
import {
  databaseError,
  errorResponse,
  jsonResponse,
  readDecisionBody,
  rpcErrorResponse,
  stagingRateLimit,
  validationError,
} from '@/lib/staging/http';

const LABEL = 'staging/decide';

interface StagingRow extends StagingFigures {
  route_id: string;
  risk_level: string;
}

interface DecisionResult {
  result: 'OK' | 'STALE' | 'NOT_PENDING';
  status: string;
}

async function loadStaging(stagingId: string): Promise<StagingRow | null> {
  const { data, error } = await supabaseAdmin
    .from('rate_staging')
    .select(
      'route_id, risk_level, old_rate, proposed_rate, projected_cost_per_trip, baseline_monthly_trips, stressed_monthly_gross_profit',
    )
    .eq('staging_id', stagingId)
    .maybeSingle();
  if (error) throw new Error(`Gagal membaca rate_staging: ${error.message}`);
  if (!data) return null;
  const row = data as unknown as StagingRow;
  return {
    route_id: row.route_id,
    risk_level: row.risk_level,
    old_rate: Number(row.old_rate),
    proposed_rate: Number(row.proposed_rate),
    projected_cost_per_trip: Number(row.projected_cost_per_trip),
    baseline_monthly_trips: Number(row.baseline_monthly_trips),
    stressed_monthly_gross_profit: Number(row.stressed_monthly_gross_profit),
  };
}

async function loadRouteTerms(routeId: string): Promise<RouteTerms> {
  const { data, error } = await supabaseAdmin
    .from('routes')
    .select('max_rate_increase_bp, min_margin_bp, price_elasticity')
    .eq('route_id', routeId)
    .maybeSingle();
  if (error) throw new Error(`Gagal membaca routes: ${error.message}`);
  if (!data) throw new Error(`Rute ${routeId} tidak ditemukan.`);
  const row = data as unknown as RouteTerms;
  return {
    max_rate_increase_bp: Number(row.max_rate_increase_bp),
    min_margin_bp: Number(row.min_margin_bp),
    price_elasticity: Number(row.price_elasticity),
  };
}

/**
 * RPC tidak mengembalikan id audit, jadi barisnya dibaca setelah transaksi
 * selesai. Satu staging hanya punya satu baris audit. Bila pembacaan ini gagal,
 * keputusan tetap sudah tersimpan: jawabannya tetap 200 dengan nilai null,
 * supaya pengguna tidak mengulang keputusan yang sudah berlaku.
 */
async function loadAuditRef(
  stagingId: string,
): Promise<{ audit_log_id: string | null; decided_at: string | null }> {
  try {
    const { data, error } = await supabaseAdmin
      .from('audit_logs')
      .select('log_id, decided_at')
      .eq('staging_id', stagingId)
      .maybeSingle();
    if (error) throw new Error(error.message);
    const row = data as unknown as { log_id: string; decided_at: string } | null;
    return { audit_log_id: row?.log_id ?? null, decided_at: row?.decided_at ?? null };
  } catch (error) {
    console.error(
      `[${LABEL}] keputusan tersimpan, tetapi audit_logs gagal dibaca:`,
      error instanceof Error ? error.message : error,
    );
    return { audit_log_id: null, decided_at: null };
  }
}

export async function POST(
  request: Request,
  { params }: { params: Promise<{ stagingId: string }> },
): Promise<Response> {
  const { stagingId } = await params;
  if (!z.guid().safeParse(stagingId).success) return validationError('stagingId tidak valid.');

  const parsed = await readDecisionBody(request, DecideBodySchema);
  if ('response' in parsed) return parsed.response;
  const body = parsed.data;

  try {
    const limited = await stagingRateLimit(request);
    if (limited) return limited;

    const staging = await loadStaging(stagingId);
    if (!staging) return validationError('Usulan tarif tidak ditemukan.');

    if (staging.risk_level === 'HIGH_RISK' && body.decision_notes === undefined) {
      return validationError('decision_notes: wajib (minimal 10 karakter) untuk usulan HIGH_RISK.');
    }
    if (body.action === 'ADJUSTED' && body.adjusted_rate !== undefined) {
      const message = adjustedRateError(body.adjusted_rate, staging);
      if (message) return validationError(message);
    }

    const metrics = computeFinalMetrics(
      finalRateFor(body, staging),
      staging,
      await loadRouteTerms(staging.route_id),
    );

    const { data, error } = await supabaseAdmin.rpc('resolve_staging_decision', {
      p_staging_id: stagingId,
      p_action: body.action,
      p_final_metrics: metrics,
      p_decision_maker: body.decision_maker,
      p_notes: body.decision_notes ?? null,
    });
    if (error) return rpcErrorResponse(LABEL, error.message);

    const decision = data as DecisionResult;
    if (decision.result === 'STALE') {
      return errorResponse(
        409,
        'STALE',
        'Tarif rute sudah berubah sejak usulan dibuat. Usulan ini tidak berlaku lagi; jalankan simulasi ulang.',
      );
    }
    if (decision.result === 'NOT_PENDING') {
      return errorResponse(409, 'NOT_PENDING', 'Usulan ini sudah diputuskan atau tidak aktif lagi.');
    }
    if (decision.result !== 'OK') {
      return databaseError(LABEL, new Error('Hasil resolve_staging_decision tidak dikenal.'));
    }

    return jsonResponse(
      {
        staging_id: stagingId,
        route_id: staging.route_id,
        status: decision.status,
        old_rate: staging.old_rate,
        final_rate: metrics.final_rate,
        final_margin_pct: metrics.final_margin_bp / 100,
        final_projected_trips: metrics.final_projected_trips,
        final_monthly_gross_profit: metrics.final_monthly_gross_profit,
        final_risk_reasons: metrics.final_risk_reasons,
        ...(await loadAuditRef(stagingId)),
      },
      200,
    );
  } catch (error) {
    return databaseError(LABEL, error);
  }
}
