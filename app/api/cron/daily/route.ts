/**
 * GET /api/cron/daily — keep-alive Supabase dan reset harian (PRD 4.1, 9.5).
 *
 * Vercel Cron mengirim `Authorization: Bearer <CRON_SECRET>`. Bila env belum
 * diisi, semua permintaan ditolak. Reset menulis ke database, jadi sekaligus
 * menjaga project Supabase tetap aktif.
 */

import { createHash, timingSafeEqual } from 'node:crypto';

import { resetDemo } from '@/lib/api/reset-demo';
import { databaseError, jsonResponse } from '@/lib/api/respond';

const digest = (value: string) => createHash('sha256').update(value).digest();

function isAuthorized(request: Request): boolean {
  const header = request.headers.get('authorization') ?? '';
  const secret = process.env.CRON_SECRET?.trim();
  if (!secret) {
    console.error('[cron/daily] CRON_SECRET belum diisi.');
    return false;
  }
  return timingSafeEqual(digest(header), digest(`Bearer ${secret}`));
}

export async function GET(request: Request): Promise<Response> {
  if (!isAuthorized(request)) return jsonResponse({ message: 'Tidak diizinkan.' }, 401);
  try {
    return jsonResponse(await resetDemo());
  } catch (error) {
    return databaseError('cron/daily', error);
  }
}
