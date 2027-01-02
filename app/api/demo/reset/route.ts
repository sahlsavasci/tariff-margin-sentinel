/** POST /api/demo/reset — kembalikan data demo ke seed (PRD 8.8, 9.5). Batas 3 per 10 menit per IP. */

import { resetDemo } from '@/lib/api/reset-demo';
import { databaseError, jsonResponse } from '@/lib/api/respond';
import { checkRateLimits, getIpHash, RATE_LIMITS } from '@/lib/rate-limit';

export async function POST(request: Request): Promise<Response> {
  try {
    const limit = await checkRateLimits({
      ipHash: getIpHash(request),
      endpoint: 'reset',
      rules: RATE_LIMITS.reset,
    });
    if (!limit.allowed) {
      return jsonResponse(
        { error_code: 'RATE_LIMITED', retry_after_seconds: limit.retryAfterSeconds },
        429,
        { 'Retry-After': String(limit.retryAfterSeconds) },
      );
    }
    return jsonResponse(await resetDemo());
  } catch (error) {
    return databaseError('demo/reset', error);
  }
}
