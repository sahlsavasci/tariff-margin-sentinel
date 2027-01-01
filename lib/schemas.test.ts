/**
 * Unit test lib/schemas.ts (vitest).
 *
 * Berkas ini baru bisa dijalankan setelah skeleton Next.js (PR Array) masuk
 * `main` dan branch ini di-rebase: butuh package.json + zod + vitest.
 * Nilai contoh mengikuti PRD Lampiran A (golden values).
 */

import { describe, expect, it } from 'vitest';

import {
  BulkApproveBodySchema,
  CostShockInputSchema,
  CreateStagingRateProposalArgsSchema,
  DecideBodySchema,
  GetRouteCostDataArgsSchema,
  ManagerInstructionSchema,
  OptionCodeSchema,
  RouteCostSnapshotSchema,
  RouteEvaluationSchema,
  SelectionSchema,
  SimulateBodySchema,
  SseEventSchema,
  StagingListQuerySchema,
  type OptionCode,
} from './schemas';

const ok = (result: { success: boolean }) => expect(result.success).toBe(true);
const fail = (result: { success: boolean }) => expect(result.success).toBe(false);

const BASELINE_SHOCKS = {
  fuel_pct: 20,
  toll_pct: 15,
  driver_maintenance_pct: 0,
  other_pct: 0,
};

function makeOption(option: OptionCode) {
  return {
    option,
    rate: 4_725_000,
    rate_change_bp: 500,
    margin_bp: 2344,
    projected_trips: 38.4,
    monthly_gross_profit: 42_528_000,
    risk_reasons: ['EXCEEDS_CONTRACT_CAP'],
  };
}

function makeEvaluation() {
  return {
    route_id: 'RT-01',
    projected_cost_per_trip: 3_617_500,
    stressed_margin_bp: 1961,
    baseline_monthly_gross_profit: 50_000_000,
    stressed_monthly_gross_profit: 35_300_000,
    default_option: 'CONTRACT_CAPPED',
    options: [
      makeOption('FULL_RECOVERY'),
      makeOption('CONTRACT_CAPPED'),
      makeOption('HOLD_CURRENT'),
    ],
  };
}

describe('CostShockInputSchema (PRD 4.1)', () => {
  it('menerima skenario baseline {20, 15, 0, 0}', () => {
    ok(CostShockInputSchema.safeParse(BASELINE_SHOCKS));
  });

  it('menerima satu desimal dan tepi rentang −50..100', () => {
    ok(CostShockInputSchema.safeParse({ ...BASELINE_SHOCKS, fuel_pct: 8.5 }));
    ok(CostShockInputSchema.safeParse({ ...BASELINE_SHOCKS, fuel_pct: -50 }));
    ok(CostShockInputSchema.safeParse({ ...BASELINE_SHOCKS, fuel_pct: 100 }));
  });

  it('menolak lebih dari satu desimal', () => {
    fail(CostShockInputSchema.safeParse({ ...BASELINE_SHOCKS, fuel_pct: 8.55 }));
    fail(CostShockInputSchema.safeParse({ ...BASELINE_SHOCKS, fuel_pct: 12.34 }));
  });

  it('menolak di luar rentang −50..100', () => {
    fail(CostShockInputSchema.safeParse({ ...BASELINE_SHOCKS, fuel_pct: -50.1 }));
    fail(CostShockInputSchema.safeParse({ ...BASELINE_SHOCKS, fuel_pct: 100.1 }));
  });

  it('menolak komponen yang hilang', () => {
    fail(
      CostShockInputSchema.safeParse({ fuel_pct: 20, toll_pct: 15, driver_maintenance_pct: 0 }),
    );
  });
});

describe('ManagerInstructionSchema (PRD 4.1)', () => {
  const n = (length: number) => 'x'.repeat(length);

  it('menerima 10 dan 500 karakter', () => {
    ok(ManagerInstructionSchema.safeParse(n(10)));
    ok(ManagerInstructionSchema.safeParse(n(500)));
  });

  it('menolak 9 dan 501 karakter', () => {
    fail(ManagerInstructionSchema.safeParse(n(9)));
    fail(ManagerInstructionSchema.safeParse(n(501)));
  });
});

describe('OptionCodeSchema (PRD 7.3)', () => {
  it('hanya menerima tiga kode strategi', () => {
    ok(OptionCodeSchema.safeParse('FULL_RECOVERY'));
    ok(OptionCodeSchema.safeParse('CONTRACT_CAPPED'));
    ok(OptionCodeSchema.safeParse('HOLD_CURRENT'));
    fail(OptionCodeSchema.safeParse('MAX_PROFIT')); // opsi C yang dihapus di v1.6
  });
});

describe('SelectionSchema (PRD 9.2 dan 7.4)', () => {
  const base = { route_id: 'RT-05', selected_option: 'HOLD_CURRENT' as const };
  const n = (length: number) => 'x'.repeat(length);

  it('menerima panjang 20 dan 400', () => {
    ok(SelectionSchema.safeParse({ ...base, agent_note: n(20) }));
    ok(SelectionSchema.safeParse({ ...base, agent_note: n(400) }));
  });

  it('menolak panjang 19 dan 401', () => {
    fail(SelectionSchema.safeParse({ ...base, agent_note: n(19) }));
    fail(SelectionSchema.safeParse({ ...base, agent_note: n(401) }));
  });

  it('skema TIDAK menolak teks berisi angka — itu ranah validate-note', () => {
    ok(
      SelectionSchema.safeParse({
        ...base,
        agent_note: 'Diskusikan addendum biaya BBM 5% dengan klien.',
      }),
    );
  });
});

describe('CreateStagingRateProposalArgsSchema (PRD 9.2)', () => {
  const base = {
    simulation_id: 'sim-123',
    selections: [
      { route_id: 'RT-01', selected_option: 'CONTRACT_CAPPED' as const, agent_note: 'x'.repeat(20) },
      { route_id: 'RT-05', selected_option: 'HOLD_CURRENT' as const, agent_note: 'x'.repeat(20) },
    ],
    summary_note: 'x'.repeat(20),
  };

  it('menerima payload valid', () => {
    ok(CreateStagingRateProposalArgsSchema.safeParse(base));
  });

  it('menolak route_id yang dipilih dua kali', () => {
    fail(
      CreateStagingRateProposalArgsSchema.safeParse({
        ...base,
        selections: [base.selections[0], base.selections[0]],
      }),
    );
  });

  it('menolak selections kosong', () => {
    fail(CreateStagingRateProposalArgsSchema.safeParse({ ...base, selections: [] }));
  });

  it('summary_note 20–600 karakter', () => {
    ok(CreateStagingRateProposalArgsSchema.safeParse({ ...base, summary_note: 'x'.repeat(600) }));
    fail(CreateStagingRateProposalArgsSchema.safeParse({ ...base, summary_note: 'x'.repeat(19) }));
    fail(CreateStagingRateProposalArgsSchema.safeParse({ ...base, summary_note: 'x'.repeat(601) }));
  });
});

describe('RouteCostSnapshotSchema (PRD 8.1)', () => {
  const base = {
    route_id: 'RT-01',
    current_freight_rate: 4_500_000,
    min_margin_bp: 2500,
    max_rate_increase_bp: 500,
    price_elasticity: -0.8,
    monthly_trips_baseline: 40,
    costs: {
      base_fuel_cost: 1_350_000,
      toll_and_port_cost: 650_000,
      driver_and_maintenance_cost: 500_000,
      other_variable_cost: 200_000,
    },
  };

  it('menerima snapshot valid', () => {
    ok(RouteCostSnapshotSchema.safeParse(base));
  });

  it('menolak monthly_trips_baseline bukan integer (PRD 8.1 INTEGER)', () => {
    fail(RouteCostSnapshotSchema.safeParse({ ...base, monthly_trips_baseline: 40.5 }));
  });

  it('menolak price_elasticity positif (elastisitas selalu negatif)', () => {
    fail(RouteCostSnapshotSchema.safeParse({ ...base, price_elasticity: 0.5 }));
  });
});

describe('RouteEvaluationSchema (PRD 9.2)', () => {
  it('menerima evaluasi valid', () => {
    ok(RouteEvaluationSchema.safeParse(makeEvaluation()));
  });

  it('menolak opsi kurang dari 3', () => {
    const evaluation = makeEvaluation();
    evaluation.options = evaluation.options.slice(0, 2);
    fail(RouteEvaluationSchema.safeParse(evaluation));
  });

  it('menolak urutan selain A, B, H', () => {
    const evaluation = makeEvaluation();
    const [a, b, h] = evaluation.options;
    evaluation.options = [b, a, h];
    fail(RouteEvaluationSchema.safeParse(evaluation));
  });

  it('menolak AGENT_OVERRIDE_DEFAULT pada risk_reasons opsi', () => {
    const evaluation = makeEvaluation();
    evaluation.options[0] = { ...evaluation.options[0], risk_reasons: ['AGENT_OVERRIDE_DEFAULT'] };
    fail(RouteEvaluationSchema.safeParse(evaluation));
  });
});

describe('DecideBodySchema (PRD 9.5)', () => {
  const maker = 'Pricing Manager';
  const notes = 'Naik di atas cap sebagai addendum biaya BBM.';

  it('menerima APPROVED tanpa catatan', () => {
    ok(DecideBodySchema.safeParse({ action: 'APPROVED', decision_maker: maker }));
  });

  it('menolak ADJUSTED tanpa adjusted_rate', () => {
    fail(
      DecideBodySchema.safeParse({ action: 'ADJUSTED', decision_maker: maker, decision_notes: notes }),
    );
  });

  it('menerima ADJUSTED lengkap', () => {
    ok(
      DecideBodySchema.safeParse({
        action: 'ADJUSTED',
        adjusted_rate: 4_770_000,
        decision_maker: maker,
        decision_notes: notes,
      }),
    );
  });

  it('menolak adjusted_rate bukan kelipatan Rp1.000 atau negatif', () => {
    fail(
      DecideBodySchema.safeParse({
        action: 'ADJUSTED',
        adjusted_rate: 4_770_001,
        decision_maker: maker,
        decision_notes: notes,
      }),
    );
    fail(
      DecideBodySchema.safeParse({
        action: 'ADJUSTED',
        adjusted_rate: -1000,
        decision_maker: maker,
        decision_notes: notes,
      }),
    );
  });

  it('menolak ADJUSTED/REJECTED tanpa decision_notes', () => {
    fail(DecideBodySchema.safeParse({ action: 'ADJUSTED', adjusted_rate: 4_770_000, decision_maker: maker }));
    fail(DecideBodySchema.safeParse({ action: 'REJECTED', decision_maker: maker }));
  });

  it('HIGH_RISK + APPROVED tanpa catatan tetap lolos skema — cek handler', () => {
    ok(DecideBodySchema.safeParse({ action: 'APPROVED', decision_maker: maker }));
  });

  it('menolak decision_maker di luar 3..100 karakter', () => {
    fail(DecideBodySchema.safeParse({ action: 'APPROVED', decision_maker: 'AB' }));
    fail(DecideBodySchema.safeParse({ action: 'APPROVED', decision_maker: 'x'.repeat(101) }));
  });

  it('menolak decision_notes kurang dari 10 karakter', () => {
    fail(
      DecideBodySchema.safeParse({ action: 'APPROVED', decision_maker: maker, decision_notes: 'x'.repeat(9) }),
    );
  });
});

describe('SimulateBodySchema (DRAF — menunggu konfirmasi tim)', () => {
  it('menerima instruksi saja', () => {
    ok(SimulateBodySchema.safeParse({ manager_instruction: 'Solar naik 20 persen.' }));
  });

  it('menerima preset saja', () => {
    ok(SimulateBodySchema.safeParse({ preset: 2 }));
  });

  it('menolak keduanya sekaligus atau kosong', () => {
    fail(
      SimulateBodySchema.safeParse({ manager_instruction: 'Solar naik 20 persen.', preset: 1 }),
    );
    fail(SimulateBodySchema.safeParse({}));
  });

  it('menolak preset di luar 1..3', () => {
    fail(SimulateBodySchema.safeParse({ preset: 4 }));
  });
});

describe('BulkApproveBodySchema (PRD 9.5)', () => {
  it('menerima payload valid', () => {
    ok(
      BulkApproveBodySchema.safeParse({
        batch_id: 'BATCH-20261221-100000',
        decision_maker: 'Pricing Manager',
      }),
    );
  });

  it('menolak decision_maker terlalu pendek', () => {
    fail(BulkApproveBodySchema.safeParse({ batch_id: 'BATCH-1', decision_maker: 'AB' }));
  });
});

describe('StagingListQuerySchema (PRD 9.5)', () => {
  it('default PENDING_APPROVAL', () => {
    const parsed = StagingListQuerySchema.parse({});
    expect(parsed.status).toBe('PENDING_APPROVAL');
  });

  it('menerima status CANCELLED', () => {
    ok(StagingListQuerySchema.safeParse({ status: 'CANCELLED' }));
  });

  it('menolak status tak dikenal', () => {
    fail(StagingListQuerySchema.safeParse({ status: 'WEIRD' }));
  });
});

describe('GetRouteCostDataArgsSchema (PRD 9.1)', () => {
  it('menerima tanpa filter dan dengan filter', () => {
    ok(GetRouteCostDataArgsSchema.safeParse({}));
    ok(GetRouteCostDataArgsSchema.safeParse({ route_filter: 'Jawa Tengah' }));
  });

  it('menolak filter kosong', () => {
    fail(GetRouteCostDataArgsSchema.safeParse({ route_filter: '' }));
  });
});

describe('SseEventSchema (PRD 9.3, 9.5)', () => {
  it('menerima event plan dalam bentuk { event, data }', () => {
    ok(
      SseEventSchema.safeParse({
        event: 'plan',
        data: { text: 'Rencana tiga langkah.' },
      }),
    );
  });

  it('menerima run_failed dengan error code PRD', () => {
    ok(
      SseEventSchema.safeParse({
        event: 'run_failed',
        data: {
          run_id: 'run-1',
          error_code: 'INSTRUCTION_MISSING_SHOCK',
          message: 'Besaran kenaikan biaya diperlukan.',
        },
      }),
    );
  });

  it('menerima tool_call yang sah', () => {
    ok(
      SseEventSchema.safeParse({
        event: 'tool_call',
        data: {
          step: 1,
          tool_name: 'get_route_cost_data',
          args: { route_filter: 'FTL' },
        },
      }),
    );
  });

  it('menerima summary_note_rejected (trace saja, PRD 9.2)', () => {
    ok(
      SseEventSchema.safeParse({
        event: 'summary_note_rejected',
        data: { message: 'summary_note gagal validasi dua kali dan dibuang.' },
      }),
    );
    ok(SseEventSchema.safeParse({ event: 'summary_note_rejected', data: {} }));
  });

  it('menolak bentuk datar lama (payload di luar data)', () => {
    fail(SseEventSchema.safeParse({ event: 'plan', text: 'Rencana tiga langkah.' }));
  });

  it('menolak tool yang tidak dideklarasikan ke Gemini (PRD 9.1)', () => {
    fail(
      SseEventSchema.safeParse({
        event: 'tool_call',
        data: {
          step: 1,
          tool_name: 'resolve_staging_decision',
          args: {},
        },
      }),
    );
  });

  it('menolak event tak dikenal', () => {
    fail(SseEventSchema.safeParse({ event: 'mystery', data: {} }));
  });
});
