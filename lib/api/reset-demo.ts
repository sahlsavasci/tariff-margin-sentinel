/** lib/api/reset-demo.ts — panggilan RPC `reset_demo` (PRD 8.8) untuk reset manual dan cron. */

import { supabaseAdmin } from '../db/server';

export interface ResetResult {
  routes_reset: number;
  staging_cancelled: number;
  runs_released: number;
}

/** `audit_logs` tidak disentuh: riwayat keputusan tetap ada setelah reset. */
export async function resetDemo(): Promise<ResetResult> {
  const { data, error } = await supabaseAdmin.rpc('reset_demo');
  if (error) throw new Error(`reset_demo gagal: ${error.message}`);
  const { routes_reset, staging_cancelled, runs_released } = data as ResetResult;
  return { routes_reset, staging_cancelled, runs_released };
}
