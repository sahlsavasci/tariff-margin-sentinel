/** GET /api/routes — KPI dan daftar rute beserta konteks klien (PRD 9.5, AC-01). */

import { connection } from 'next/server';

import { databaseError, jsonResponse } from '@/lib/api/respond';
import { buildRoutesResponse, type RouteCostRecord, type RouteRecord } from '@/lib/api/serialize';
import { supabaseAdmin } from '@/lib/db/server';

export async function GET(): Promise<Response> {
  // `cacheComponents` aktif: tanpa ini, GET dijalankan saat build dan hasilnya dibekukan.
  await connection();
  try {
    const [routes, costs, pending] = await Promise.all([
      supabaseAdmin
        .from('routes')
        .select(
          'route_id, route_name, service_type, client_name, client_tier, contract_renewal_date, relationship_notes, current_freight_rate, min_margin_bp, max_rate_increase_bp, price_elasticity, monthly_trips_baseline',
        )
        .order('route_id'),
      supabaseAdmin
        .from('route_costs')
        .select(
          'route_id, base_fuel_cost, toll_and_port_cost, driver_and_maintenance_cost, other_variable_cost',
        )
        .eq('is_active', true),
      supabaseAdmin
        .from('rate_staging')
        .select('staging_id', { count: 'exact', head: true })
        .eq('status', 'PENDING_APPROVAL'),
    ]);
    const error = routes.error ?? costs.error ?? pending.error;
    if (error) throw new Error(error.message);

    return jsonResponse(
      buildRoutesResponse(
        routes.data as unknown as RouteRecord[],
        costs.data as unknown as RouteCostRecord[],
        pending.count ?? 0,
      ),
    );
  } catch (error) {
    return databaseError('routes', error);
  }
}
