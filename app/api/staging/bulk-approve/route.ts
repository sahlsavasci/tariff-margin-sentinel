/**
 * POST /api/staging/bulk-approve — "Approve Semua Low-Risk" (PRD 6, 9.5,
 * AC-03). Pemilik: Sahl (dari Array, 29 Des 2026).
 *
 * RPC `bulk_approve_low_risk` sendiri yang memilih baris LOW_RISK dan
 * PENDING_APPROVAL, lalu memakai angka usulan yang sudah dihitung `lib/calc`
 * saat staging dibuat. Handler tidak mengirim daftar rute maupun angka, jadi
 * usulan HIGH_RISK tidak bisa ikut disahkan lewat jalur ini.
 */

import { supabaseAdmin } from '@/lib/db/server';
import { BulkApproveBodySchema } from '@/lib/schemas';
import {
  databaseError,
  errorResponse,
  jsonResponse,
  readDecisionBody,
  rpcErrorResponse,
  stagingRateLimit,
} from '@/lib/staging/http';

const LABEL = 'staging/bulk-approve';

interface BulkApproveResult {
  batch_id: string;
  approved: number;
  superseded: number;
  details: Array<{
    route_id: string;
    result: 'APPROVED' | 'SUPERSEDED';
    final_rate?: number;
  }>;
}

export async function POST(request: Request): Promise<Response> {
  const parsed = await readDecisionBody(request, BulkApproveBodySchema);
  if ('response' in parsed) return parsed.response;
  const body = parsed.data;

  try {
    const limited = await stagingRateLimit(request);
    if (limited) return limited;

    const { data, error } = await supabaseAdmin.rpc('bulk_approve_low_risk', {
      p_batch_id: body.batch_id,
      p_decision_maker: body.decision_maker,
      p_notes: body.decision_notes ?? null,
    });
    if (error) return rpcErrorResponse(LABEL, error.message);

    const { batch_id, approved, superseded, details } = data as BulkApproveResult;
    if (approved === 0 && superseded === 0) {
      return errorResponse(
        409,
        'NOT_PENDING',
        'Tidak ada usulan risiko rendah yang menunggu persetujuan di batch ini.',
      );
    }
    return jsonResponse({ batch_id, approved, superseded, details }, 200);
  } catch (error) {
    return databaseError(LABEL, error);
  }
}
