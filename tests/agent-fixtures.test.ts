import { describe, expect, it } from 'vitest';

import { validateAgentNote } from '@/lib/agent/validate-note';
import staging from '@/fixtures/staging-pending.json';
import latest from '@/fixtures/agent-run-latest.json';
import failed from '@/fixtures/agent-run-failed.json';

// Contoh respons untuk UI selagi backend belum ada (PRD 9.3 dan 9.5, usulan 25 Des).
// Semua angka di bawah disalin literal dari PRD Lampiran A dan Bagian 7.4.
// Dilarang menghitung apa pun di sini (Invariant 3).

// [proposed_rate, rate_change_pct, proposed_margin_pct, projected_monthly_trips, projected_monthly_gross_profit]
const A2_SELECTED: Record<string, [number, number, number, number, number]> = {
  'RT-01': [4725000, 5.0, 23.44, 38.4, 42528000],
  'RT-02': [2940000, 5.0, 23.03, 56.7, 38385900],
  'RT-03': [5460000, 5.0, 24.82, 28.95, 39227250],
  'RT-04': [1961000, 3.21, 22.03, 76.6611, 33117575],
  'RT-05': [1500000, 0.0, 18.87, 100, 28300000],
  'RT-06': [1730000, 4.85, 23.03, 66.6061, 26542515],
};

// [projected_cost_per_trip, stressed_margin_pct, stressed_monthly_gross_profit] (A.1)
const A1: Record<string, [number, number, number]> = {
  'RT-01': [3617500, 19.61, 35300000],
  'RT-02': [2263000, 19.18, 32220000],
  'RT-03': [4105000, 21.06, 32850000],
  'RT-04': [1529000, 19.53, 29680000],
  'RT-05': [1217000, 18.87, 28300000],
  'RT-06': [1331500, 19.3, 22295000],
};

// A.3
const A3: Record<string, [string, string, boolean, string, string[]]> = {
  'RT-01': ['CONTRACT_CAPPED', 'CONTRACT_CAPPED', false, 'HIGH_RISK', ['BELOW_MIN_MARGIN_TARGET']],
  'RT-02': ['CONTRACT_CAPPED', 'CONTRACT_CAPPED', false, 'HIGH_RISK', ['BELOW_MIN_MARGIN_TARGET']],
  'RT-03': ['CONTRACT_CAPPED', 'CONTRACT_CAPPED', false, 'HIGH_RISK', ['BELOW_MIN_MARGIN_TARGET']],
  'RT-04': ['FULL_RECOVERY', 'FULL_RECOVERY', false, 'LOW_RISK', []],
  'RT-05': ['FULL_RECOVERY', 'HOLD_CURRENT', true, 'HIGH_RISK', ['BELOW_MIN_MARGIN_TARGET', 'AGENT_OVERRIDE_DEFAULT']],
  'RT-06': ['FULL_RECOVERY', 'FULL_RECOVERY', false, 'LOW_RISK', []],
};

// Tarif tiga opsi A, B, H (A.2)
const A2_RATES: Record<string, [number, number, number]> = {
  'RT-01': [4824000, 4725000, 4500000],
  'RT-02': [2978000, 2940000, 2800000],
  'RT-03': [5548000, 5460000, 5200000],
  'RT-04': [1961000, 1995000, 1900000],
  'RT-05': [1522000, 1560000, 1500000],
  'RT-06': [1730000, 1732000, 1650000],
};

// Contoh template PRD 7.4, persis.
const PRD_74_RT01 =
  'Rekomendasi CONTRACT_CAPPED: tarif Rp4.725.000 (+5,00%). Margin 23,44% (target 25,00%). Proyeksi 38,4 trip/bulan, laba kotor Rp42.528.000/bulan, dibanding Rp35.300.000 bila tarif ditahan. FULL_RECOVERY (Rp4.824.000, +7,20%) melewati batas kontrak 5,00% dan menurunkan laba menjadi Rp29.107.343/bulan.';
const PRD_74_RT05 =
  'Agen memilih HOLD_CURRENT menggantikan default FULL_RECOVERY. Tarif tetap Rp1.500.000. Margin 18,87% (target 20,00%). Laba kotor Rp28.300.000/bulan, dibanding Rp29.873.733/bulan pada FULL_RECOVERY (selisih Rp1.573.733/bulan).';

const byRoute = Object.fromEntries(staging.items.map((item) => [item.route_id, item]));

describe('fixtures/staging-pending.json', () => {
  it('6 item, satu batch, semua PENDING_APPROVAL', () => {
    expect(staging.items.map((i) => i.route_id)).toEqual(['RT-01', 'RT-02', 'RT-03', 'RT-04', 'RT-05', 'RT-06']);
    expect(new Set(staging.items.map((i) => i.batch_id)).size).toBe(1);
    expect(staging.items.every((i) => i.status === 'PENDING_APPROVAL')).toBe(true);
  });

  it('opsi terpilih sama dengan Lampiran A.2', () => {
    for (const item of staging.items) {
      const actual = [
        item.proposed_rate,
        item.rate_change_pct,
        item.proposed_margin_pct,
        item.projected_monthly_trips,
        item.projected_monthly_gross_profit,
      ];
      expect(actual, item.route_id).toEqual(A2_SELECTED[item.route_id]);
    }
  });

  it('kondisi tertekan sama dengan Lampiran A.1', () => {
    for (const item of staging.items) {
      const actual = [item.projected_cost_per_trip, item.stressed_margin_pct, item.stressed_monthly_gross_profit];
      expect(actual, item.route_id).toEqual(A1[item.route_id]);
    }
  });

  it('default, pilihan, override, dan risiko sama dengan Lampiran A.3 (2 LOW / 4 HIGH)', () => {
    for (const item of staging.items) {
      const actual = [item.default_option, item.selected_option, item.is_agent_override, item.risk_level, item.risk_reasons];
      expect(actual, item.route_id).toEqual(A3[item.route_id]);
    }
    expect(staging.items.filter((i) => i.risk_level === 'LOW_RISK').map((i) => i.route_id)).toEqual(['RT-04', 'RT-06']);
  });

  it('evaluated_options selalu 3 opsi urutan A, B, H dengan tarif Lampiran A.2, tanpa AGENT_OVERRIDE_DEFAULT', () => {
    for (const item of staging.items) {
      expect(item.evaluated_options.map((o) => o.option)).toEqual(['FULL_RECOVERY', 'CONTRACT_CAPPED', 'HOLD_CURRENT']);
      expect(item.evaluated_options.map((o) => o.rate), item.route_id).toEqual(A2_RATES[item.route_id]);
      expect(item.evaluated_options.flatMap((o) => o.risk_reasons)).not.toContain('AGENT_OVERRIDE_DEFAULT');
    }
  });

  it('rationale_template RT-01 dan RT-05 persis contoh PRD 7.4', () => {
    expect(byRoute['RT-01'].rationale_template).toBe(PRD_74_RT01);
    expect(byRoute['RT-05'].rationale_template).toBe(PRD_74_RT05);
  });

  it('semua agent_note lolos validator dan tidak ditolak', () => {
    for (const item of staging.items) {
      expect(validateAgentNote(item.agent_note), item.route_id).toEqual({ ok: true });
      expect(item.agent_note_rejected).toBe(false);
    }
  });

  it('uang integer', () => {
    const money = staging.items.flatMap((i) => [
      i.old_rate,
      i.projected_cost_per_trip,
      i.proposed_rate,
      i.baseline_monthly_gross_profit,
      i.stressed_monthly_gross_profit,
      i.projected_monthly_gross_profit,
      ...i.evaluated_options.flatMap((o) => [o.rate, o.monthly_gross_profit]),
    ]);
    expect(money.filter((v) => !Number.isInteger(v))).toEqual([]);
  });
});

describe('fixtures/agent-run-*.json', () => {
  const EVENTS = ['run_started', 'plan', 'tool_call', 'tool_result', 'staging_created', 'summary', 'run_completed', 'run_failed'];

  it('run sukses: urutan event PRD 9.3 dan 3 tool call berurutan', () => {
    const { run } = latest;
    expect(run.status).toBe('COMPLETED');
    expect(run.parsed_cost_shocks).toEqual({ fuel_pct: 20, toll_pct: 15, driver_maintenance_pct: 0, other_pct: 0 });
    expect(run.trace.every((e) => EVENTS.includes(e.event))).toBe(true);
    expect(run.trace[0].event).toBe('run_started');
    expect(run.trace.at(-1)?.event).toBe('run_completed');
    const tools = run.trace.filter((e) => e.event === 'tool_call').map((e) => (e.data as { tool_name: string }).tool_name);
    expect(tools).toEqual(['get_route_cost_data', 'evaluate_route_options', 'create_staging_rate_proposal']);
    expect(run.trace.find((e) => e.event === 'staging_created')?.data).toMatchObject({ low_risk_count: 2, high_risk_count: 4 });
    expect(run.batch_id).toBe(staging.items[0].batch_id);
  });

  it('run sukses: tanpa ip_hash, summary_note di args lolos validator', () => {
    expect(latest.run).not.toHaveProperty('ip_hash');
    const call = latest.run.trace.find(
      (e) => e.event === 'tool_call' && (e.data as { tool_name: string }).tool_name === 'create_staging_rate_proposal',
    );
    const summaryNote = (call?.data as { args: { summary_note: string } }).args.summary_note;
    expect(validateAgentNote(summaryNote, { max: 600 })).toEqual({ ok: true });
  });

  it('run gagal: INSTRUCTION_MISSING_SHOCK tanpa tool call (AC-11)', () => {
    const { run } = failed;
    expect(run.status).toBe('FAILED');
    expect(run.error_code).toBe('INSTRUCTION_MISSING_SHOCK');
    expect(run.trace.some((e) => e.event === 'tool_call')).toBe(false);
    expect(run.trace.at(-1)?.event).toBe('run_failed');
  });
});
