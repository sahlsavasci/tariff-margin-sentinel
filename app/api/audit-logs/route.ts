/**
 * GET /api/audit-logs — riwayat keputusan, terbaru di atas (PRD 9.5, AC-05).
 *
 * Bentuk respons (usulan, belum ada di PRD): `{ items: AuditItem[] }`, kolom
 * `audit_logs` dengan persen desimal, ditambah nama rute dan klien untuk UI.
 */

import { connection } from 'next/server';

import { databaseError, jsonResponse } from '@/lib/api/respond';
import { toAuditItem, type AuditRecord, type RouteRecord } from '@/lib/api/serialize';
import { supabaseAdmin } from '@/lib/db/server';

const MAX_ROWS = 200;

type RouteName = Pick<RouteRecord, 'route_id' | 'route_name' | 'client_name'>;

export async function GET(): Promise<Response> {
  // `cacheComponents` aktif: tanpa ini, GET dijalankan saat build dan hasilnya dibekukan.
  await connection();
  try {
    const [logs, routes] = await Promise.all([
      supabaseAdmin
        .from('audit_logs')
        .select('*')
        .order('decided_at', { ascending: false })
        .order('route_id')
        .limit(MAX_ROWS),
      supabaseAdmin.from('routes').select('route_id, route_name, client_name'),
    ]);
    const error = logs.error ?? routes.error;
    if (error) throw new Error(error.message);

    const names = new Map(
      (routes.data as unknown as RouteName[]).map((route) => [route.route_id, route]),
    );
    return jsonResponse({
      items: (logs.data as unknown as AuditRecord[]).map((row) =>
        toAuditItem(row, names.get(row.route_id)),
      ),
    });
  } catch (error) {
    return databaseError('audit-logs', error);
  }
}
