/**
 * lib/schemas.ts — Sumber tunggal kontrak JSON berbasis Zod.
 * Pemilik: Dzulqarnain. Sumber aturan: docs/PRD.md Bagian 9.2 (kontrak tipe),
 * 4.1 (batas input), 7.4 (batas catatan agen), 8.3/8.4 (panjang id),
 * 9.3 (event SSE), 9.5 (validasi endpoint); AGENTS.md Bagian 4 dan 7.
 *
 * Aturan berkas:
 * - Tanpa I/O dan tanpa import server-only, agar bisa dipakai handler
 *   server maupun client (pratinjau Adjust, form).
 * - Semua tipe diturunkan dari skema (z.infer); dilarang menulis interface
 *   paralel yang menyalin bentuk di sini.
 * - Aturan tanpa-digit `agent_note`/`summary_note` BUKAN di sini; itu milik
 *   lib/agent/validate-note.ts (Sahl). Skema hanya memeriksa panjang, dan
 *   batas panjangnya diimpor dari sana agar tidak ada dua sumber angka.
 * - Validasi yang butuh state server (`simulation_id` milik run berjalan,
 *   staleness, HIGH_RISK, ≤115% old_rate) dilarang di sini; ranah handler/RPC.
 * - Ditulis memakai subset API Zod yang sama di v3.23+ dan v4 (tanpa API
 *   terdepresiasi) supaya aman terhadap versi yang dipasang skeleton.
 * - Perubahan kontrak = revisi PRD disetujui tiga anggota (Invariant 8).
 */

import { z } from 'zod';

import { AGENT_NOTE_LIMITS, SUMMARY_NOTE_LIMITS } from './agent/validate-note';

/* ========================================================================== */
/* Enum dan union literal (cermin PRD; dilarang menambah nilai)               */
/* ========================================================================== */

/** Cermin dari OPTION_NAMES di lib/agent/validate-note.ts (pemilik: Sahl). */
export const OPTION_CODES = ['FULL_RECOVERY', 'CONTRACT_CAPPED', 'HOLD_CURRENT'] as const;

export const DECISION_ACTIONS = ['APPROVED', 'ADJUSTED', 'REJECTED'] as const;

export const STAGING_STATUSES = [
  'PENDING_APPROVAL',
  'APPROVED',
  'ADJUSTED',
  'REJECTED',
  'SUPERSEDED',
  'CANCELLED',
] as const;

export const RUN_STATUSES = ['RUNNING', 'COMPLETED', 'FAILED'] as const;

export const AGENT_MODES = ['AGENT', 'FALLBACK'] as const;

export const RISK_LEVELS = ['HIGH_RISK', 'LOW_RISK'] as const;

/** PRD 7.5. AGENT_OVERRIDE_DEFAULT hanya untuk hasil agen, bukan keputusan manusia. */
export const RISK_REASON_CODES = [
  'EXCEEDS_CONTRACT_CAP',
  'RATE_CHANGE_EXCEEDS_5_PCT',
  'BELOW_MIN_MARGIN_TARGET',
  'PROFIT_WORSE_THAN_NO_ACTION',
  'AGENT_OVERRIDE_DEFAULT',
] as const;

/** Hanya 3 tool yang dideklarasikan ke Gemini (PRD 9.1) — tidak ada tambahan. */
export const TOOL_NAMES = [
  'get_route_cost_data',
  'evaluate_route_options',
  'create_staging_rate_proposal',
] as const;

/** PRD 9.5 "Kode error umum" + INSTRUCTION_MISSING_SHOCK (PRD 9.3). */
export const ERROR_CODES = [
  'VALIDATION_ERROR',
  'SIMULATION_IN_PROGRESS',
  'STALE',
  'NOT_PENDING',
  'RATE_LIMITED',
  'AGENT_UNAVAILABLE',
  'AGENT_TIMEOUT',
  'INSTRUCTION_MISSING_SHOCK',
] as const;

export const OptionCodeSchema = z.enum(OPTION_CODES);
export const DecisionActionSchema = z.enum(DECISION_ACTIONS);
export const StagingStatusSchema = z.enum(STAGING_STATUSES);
export const RunStatusSchema = z.enum(RUN_STATUSES);
export const AgentModeSchema = z.enum(AGENT_MODES);
export const RiskLevelSchema = z.enum(RISK_LEVELS);
export const RiskReasonCodeSchema = z.enum(RISK_REASON_CODES);
export const ToolNameSchema = z.enum(TOOL_NAMES);
export const ErrorCodeSchema = z.enum(ERROR_CODES);

export type OptionCode = z.infer<typeof OptionCodeSchema>;
export type DecisionAction = z.infer<typeof DecisionActionSchema>;
export type StagingStatus = z.infer<typeof StagingStatusSchema>;
export type RunStatus = z.infer<typeof RunStatusSchema>;
export type AgentMode = z.infer<typeof AgentModeSchema>;
export type RiskLevel = z.infer<typeof RiskLevelSchema>;
export type RiskReasonCode = z.infer<typeof RiskReasonCodeSchema>;
export type ToolName = z.infer<typeof ToolNameSchema>;
export type ErrorCode = z.infer<typeof ErrorCodeSchema>;

/* ========================================================================== */
/* Aturan angka dan id dasar (PRD 4.1, 7.1, 8.3, 8.4)                         */
/* ========================================================================== */

const PCT_BOUNDS = { min: -50, max: 100 } as const;

/** Maksimal 1 desimal; epsilon meng-cover noise float (mis. 12.3 * 10). */
const isMaxOneDecimal = (value: number): boolean =>
  Number.isFinite(value) && Math.abs(value * 10 - Math.round(value * 10)) < 1e-9;

/** `*_pct` pada cost_shocks: −50..100, maksimal 1 desimal (PRD 4.1). */
const PctSchema = z
  .number()
  .min(PCT_BOUNDS.min, { message: `Besaran kenaikan minimal ${PCT_BOUNDS.min}.` })
  .max(PCT_BOUNDS.max, { message: `Besaran kenaikan maksimal ${PCT_BOUNDS.max}.` })
  .refine(isMaxOneDecimal, { message: 'Besaran kenaikan maksimal satu desimal.' });

/** Uang: integer Rupiah, semua nilai < 2^53 (PRD 7.1). Boleh negatif. */
const MoneySchema = z.number().int();

/** Basis poin integer; boleh negatif untuk hasil Adjust manusia. */
const BpSchema = z.number().int();

/** Tarif Rupiah positif. */
const RateSchema = z.number().int().positive();

const RouteIdSchema = z.string().min(1).max(16); // VARCHAR(16), mis. RT-01
const SimulationIdSchema = z.string().min(1).max(64); // PRD 8.4
const BatchIdSchema = z.string().min(1).max(50); // PRD 8.3

/** PRD 4.1: instruksi manajer 10–500 karakter. */
export const ManagerInstructionSchema = z
  .string()
  .min(10, { message: 'Instruksi minimal 10 karakter.' })
  .max(500, { message: 'Instruksi maksimal 500 karakter.' });

/* ========================================================================== */
/* Kontrak inti PRD 9.2                                                       */
/* ========================================================================== */

export const CostShockInputSchema = z.object({
  fuel_pct: PctSchema,
  toll_pct: PctSchema,
  driver_maintenance_pct: PctSchema,
  other_pct: PctSchema,
});
export type CostShockInput = z.infer<typeof CostShockInputSchema>;

/**
 * Cuplikan `routes` (PRD 8.1) + `route_costs` aktif (PRD 8.2) yang jadi
 * satu-satunya input lib/calc. Ini draf bentuk data `get_route_cost_data`;
 * selaraskan dengan PRD 9.2 saat tool dibangun. Nama kolom sengaja mengikuti
 * DB agar pemetaan lib/db satu banding satu.
 */
export const RouteCostComponentsSchema = z.object({
  base_fuel_cost: MoneySchema,
  toll_and_port_cost: MoneySchema,
  driver_and_maintenance_cost: MoneySchema,
  other_variable_cost: MoneySchema,
});
export type RouteCostComponents = z.infer<typeof RouteCostComponentsSchema>;

export const RouteCostSnapshotSchema = z.object({
  route_id: RouteIdSchema,
  current_freight_rate: RateSchema,
  min_margin_bp: z.number().int().min(0).max(10000),
  max_rate_increase_bp: z.number().int().min(0).max(10000),
  price_elasticity: z.number().max(0), // float; elastisitas selalu negatif (PRD 8.1)
  monthly_trips_baseline: z.number().int().min(0), // INTEGER (PRD 8.1)
  costs: RouteCostComponentsSchema,
});
export type RouteCostSnapshot = z.infer<typeof RouteCostSnapshotSchema>;

export const RouteOptionSchema = z
  .object({
    option: OptionCodeSchema,
    rate: RateSchema,
    rate_change_bp: BpSchema,
    margin_bp: BpSchema,
    projected_trips: z.number().min(0), // satu-satunya float; disimpan 4 desimal (PRD 7.1)
    monthly_gross_profit: MoneySchema,
    risk_reasons: z.array(RiskReasonCodeSchema),
  })
  .refine((option) => !option.risk_reasons.includes('AGENT_OVERRIDE_DEFAULT'), {
    message: 'AGENT_OVERRIDE_DEFAULT tidak boleh ada pada level opsi (PRD 9.2).',
    path: ['risk_reasons'],
  });
export type RouteOption = z.infer<typeof RouteOptionSchema>;

export const RouteEvaluationSchema = z
  .object({
    route_id: RouteIdSchema,
    projected_cost_per_trip: RateSchema,
    stressed_margin_bp: BpSchema,
    baseline_monthly_gross_profit: MoneySchema,
    stressed_monthly_gross_profit: MoneySchema,
    default_option: OptionCodeSchema,
    options: z.array(RouteOptionSchema).length(3, { message: 'Tepat 3 opsi (A, B, H).' }),
  })
  .refine(
    (evaluation) =>
      evaluation.options[0]?.option === 'FULL_RECOVERY' &&
      evaluation.options[1]?.option === 'CONTRACT_CAPPED' &&
      evaluation.options[2]?.option === 'HOLD_CURRENT',
    {
      message: 'options harus urut A (FULL_RECOVERY), B (CONTRACT_CAPPED), H (HOLD_CURRENT).',
      path: ['options'],
    },
  );
export type RouteEvaluation = z.infer<typeof RouteEvaluationSchema>;

/**
 * Aturan tanpa-digit `agent_note` diperiksa lib/agent/validate-note.ts, bukan
 * di sini; skema hanya membatasi panjang (satu sumber dengan validator).
 */
export const SelectionSchema = z.object({
  route_id: RouteIdSchema,
  selected_option: OptionCodeSchema,
  agent_note: z
    .string()
    .min(AGENT_NOTE_LIMITS.min, { message: `agent_note minimal ${AGENT_NOTE_LIMITS.min} karakter.` })
    .max(AGENT_NOTE_LIMITS.max, { message: `agent_note maksimal ${AGENT_NOTE_LIMITS.max} karakter.` }),
});
export type Selection = z.infer<typeof SelectionSchema>;

/* ========================================================================== */
/* Argumen 3 tool yang dideklarasikan ke Gemini (PRD 9.1 dan 9.2)             */
/* ========================================================================== */

/** PRD tidak menetapkan batas panjang route_filter; hanya tolak string kosong. */
const RouteFilterSchema = z.string().min(1);

export const GetRouteCostDataArgsSchema = z.object({
  route_filter: RouteFilterSchema.optional(),
});
export type GetRouteCostDataArgs = z.infer<typeof GetRouteCostDataArgsSchema>;

export const EvaluateRouteOptionsArgsSchema = z.object({
  cost_shocks: CostShockInputSchema,
  route_filter: RouteFilterSchema.optional(),
});
export type EvaluateRouteOptionsArgs = z.infer<typeof EvaluateRouteOptionsArgsSchema>;

export const CreateStagingRateProposalArgsSchema = z
  .object({
    simulation_id: SimulationIdSchema,
    selections: z.array(SelectionSchema).min(1, { message: 'Minimal satu selection.' }),
    summary_note: z
      .string()
      .min(SUMMARY_NOTE_LIMITS.min, {
        message: `summary_note minimal ${SUMMARY_NOTE_LIMITS.min} karakter.`,
      })
      .max(SUMMARY_NOTE_LIMITS.max, {
        message: `summary_note maksimal ${SUMMARY_NOTE_LIMITS.max} karakter.`,
      }),
  })
  .refine(
    (args) => {
      const ids = args.selections.map((selection) => selection.route_id);
      return new Set(ids).size === ids.length;
    },
    { message: 'Setiap route_id hanya boleh dipilih satu kali.', path: ['selections'] },
  );
export type CreateStagingRateProposalArgs = z.infer<typeof CreateStagingRateProposalArgsSchema>;

// Catatan ranah handler (PRD 9.2), sengaja tidak di skema:
// - `simulation_id` harus dibuat oleh run yang sedang berjalan;
// - setiap route_id yang ada di `simulation_id` harus dipilih tepat satu kali;
// - tanpa-digit pada `agent_note`/`summary_note` (validate-note).

/* ========================================================================== */
/* Body dan query endpoint (PRD 9.5)                                          */
/* ========================================================================== */

/**
 * DRAF — PRD 9.5 belum menuliskan body `POST /api/agent/simulate` secara
 * eksplisit. Usulan: kirim tepat satu dari `manager_instruction` atau
 * `preset` (1–3). Konfirmasi ke tim sebelum handler Array bergantung padanya;
 * perubahan kontrak berarti revisi PRD (Invariant 8).
 */
export const SimulateBodySchema = z
  .object({
    manager_instruction: ManagerInstructionSchema.optional(),
    preset: z.number().int().min(1).max(3).optional(),
  })
  .refine(
    (body) => (body.manager_instruction !== undefined) !== (body.preset !== undefined),
    { message: 'Kirim tepat satu: manager_instruction atau preset.' },
  );
export type SimulateBody = z.infer<typeof SimulateBodySchema>;

export const AdjustedRateSchema = z
  .number()
  .int()
  .positive()
  .refine((rate) => rate % 1000 === 0, {
    message: 'adjusted_rate harus kelipatan Rp1.000.',
  });

/**
 * PRD 9.5. Kebijakan yang butuh data staging dari DB — diperiksa handler,
 * bukan di sini: "decision_notes wajib bila staging HIGH_RISK",
 * "adjusted_rate > projected_cost_per_trip", dan "≤115% old_rate".
 */
export const DecideBodySchema = z
  .object({
    action: DecisionActionSchema,
    adjusted_rate: AdjustedRateSchema.optional(),
    decision_maker: z
      .string()
      .min(3, { message: 'decision_maker minimal 3 karakter.' })
      .max(100, { message: 'decision_maker maksimal 100 karakter.' }),
    decision_notes: z
      .string()
      .min(10, { message: 'decision_notes minimal 10 karakter.' })
      .optional(),
  })
  .refine(
    (body) => body.action !== 'ADJUSTED' || body.adjusted_rate !== undefined,
    { message: 'adjusted_rate wajib untuk aksi ADJUSTED.', path: ['adjusted_rate'] },
  )
  .refine(
    (body) =>
      (body.action !== 'ADJUSTED' && body.action !== 'REJECTED') ||
      body.decision_notes !== undefined,
    {
      message: 'decision_notes wajib (minimal 10 karakter) untuk ADJUSTED/REJECTED.',
      path: ['decision_notes'],
    },
  );
export type DecideBody = z.infer<typeof DecideBodySchema>;

export const BulkApproveBodySchema = z.object({
  batch_id: BatchIdSchema,
  decision_maker: z
    .string()
    .min(3, { message: 'decision_maker minimal 3 karakter.' })
    .max(100, { message: 'decision_maker maksimal 100 karakter.' }),
  decision_notes: z
    .string()
    .min(10, { message: 'decision_notes minimal 10 karakter.' })
    .optional(),
});
export type BulkApproveBody = z.infer<typeof BulkApproveBodySchema>;

/** GET /api/staging?status=... (PRD 9.5). */
export const StagingListQuerySchema = z.object({
  status: StagingStatusSchema.default('PENDING_APPROVAL'),
});
export type StagingListQuery = z.infer<typeof StagingListQuerySchema>;

/* ========================================================================== */
/* Event SSE dan trace `agent_runs` (PRD 9.3, 9.5)                            */
/* ========================================================================== */

/**
 * Satu event dalam amplop `{ event, data }` — bentuk yang sama untuk elemen
 * `agent_runs.trace` (PRD 9.5) dan payload wire SSE (`event: <type>`,
 * `data: <payload JSON>`). `summary_note_rejected` hanya dicatat di trace,
 * tidak di-stream ke klien (PRD 9.2, AC-16).
 */
export const SseEventSchema = z.discriminatedUnion('event', [
  z.object({
    event: z.literal('run_started'),
    data: z.object({ run_id: z.string().min(1), batch_id: BatchIdSchema }),
  }),
  z.object({ event: z.literal('plan'), data: z.object({ text: z.string().min(1) }) }),
  z.object({
    event: z.literal('tool_call'),
    data: z.object({
      step: z.number().int().min(1),
      tool_name: ToolNameSchema,
      args: z.record(z.string(), z.unknown()),
    }),
  }),
  z.object({
    event: z.literal('tool_result'),
    data: z.object({
      step: z.number().int().min(1),
      tool_name: ToolNameSchema,
      summary: z.string().min(1),
    }),
  }),
  z.object({
    event: z.literal('staging_created'),
    data: z.object({
      simulation_id: SimulationIdSchema,
      low_risk_count: z.number().int().min(0),
      high_risk_count: z.number().int().min(0),
    }),
  }),
  z.object({
    event: z.literal('summary'),
    data: z.object({ executive_summary: z.string().min(1) }),
  }),
  z.object({
    event: z.literal('run_completed'),
    data: z.object({
      run_id: z.string().min(1),
      duration_ms: z.number().int().min(0),
    }),
  }),
  z.object({
    event: z.literal('run_failed'),
    data: z.object({
      run_id: z.string().min(1),
      error_code: ErrorCodeSchema,
      message: z.string().min(1),
    }),
  }),
  z.object({
    event: z.literal('summary_note_rejected'),
    data: z.object({ message: z.string().min(1).optional() }),
  }),
]);
export type SseEvent = z.infer<typeof SseEventSchema>;
