/** GET /api/staging?status=PENDING_APPROVAL — usulan untuk Approval Gate (PRD 9.5). */

import { databaseError, jsonResponse } from '@/lib/api/respond';
import { toStagingItem, type StagingRecord } from '@/lib/api/serialize';
import { supabaseAdmin } from '@/lib/db/server';
import { StagingListQuerySchema } from '@/lib/schemas';

const MAX_ROWS = 200;

export async function GET(request: Request): Promise<Response> {
  const status = new URL(request.url).searchParams.get('status') ?? undefined;
  const query = StagingListQuerySchema.safeParse({ status });
  if (!query.success) {
    return jsonResponse(
      { error_code: 'VALIDATION_ERROR', message: 'status tidak dikenal.' },
      400,
    );
  }

  try {
    const { data, error } = await supabaseAdmin
      .from('rate_staging')
      .select('*')
      .eq('status', query.data.status)
      .order('batch_id', { ascending: false })
      .order('route_id')
      .limit(MAX_ROWS);
    if (error) throw new Error(error.message);
    return jsonResponse({ items: (data as unknown as StagingRecord[]).map(toStagingItem) });
  } catch (error) {
    return databaseError('staging', error);
  }
}
