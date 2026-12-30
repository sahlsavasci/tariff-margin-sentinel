/**
 * CP-2 — builder staging bersama jalur agen dan fallback (PRD 6 langkah 5,
 * 7.4, 7.5, 8.5, 9.1). Semua angka diambil dari `simulations` (envelope
 * `SimulationResultsEnvelope`), bukan dari teks model.
 *
 * Alur `createStagingProposal`:
 *   1. argumen tervalidasi Zod; `simulation_id` harus milik run berjalan;
 *   2. seleksi harus tepat satu per rute di simulasi;
 *   3. catatan divalidasi ulang (pertahanan berlapis);
 *   4. idempoten: bila staging untuk simulasi ini sudah ada, jangan insert ulang;
 *   5. insert baris baru (satu panggilan bulk) lalu supersede baris
 *      PENDING_APPROVAL milik batch_id lama yang spesifik (bukan sweep global).
 */

import {
  CreateStagingRateProposalArgsSchema,
  type CreateStagingRateProposalArgs,
  type RiskLevel,
  type RiskReasonCode,
  type Selection,
} from '../schemas';

import { AgentInfraError, AgentToolError } from './errors';
import type {
  AgentDataStore,
  ExistingStagingRow,
  StagingInsertRow,
} from './ports';
import { buildRationaleTemplate } from './rationale';
import {
  parseSimulationResults,
  parseStoredCostShocks,
  type SimulationResultsEnvelope,
  type SimulationRouteResult,
} from './simulation-results';
import { NEUTRAL_AGENT_NOTE, validateAgentNote, validateSummaryNote } from './validate-note';

export interface StagingNoteContext {
  agentNoteRejected: Record<string, boolean>;
  summaryNoteRejected: boolean;
}

export interface BuildStagingRowsInput {
  batchId: string;
  simulationId: string;
  costShocks: StagingInsertRow['cost_shocks'];
  results: SimulationResultsEnvelope;
  args: CreateStagingRateProposalArgs;
  context: StagingNoteContext;
}

function toErrorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/** Validasi cakupan seleksi: tepat satu untuk setiap rute di simulasi. */
export function assertSelectionCoverage(
  results: SimulationResultsEnvelope,
  selections: readonly Selection[],
): void {
  const routeIds = results.routes.map((route) => route.evaluation.route_id);
  const routeIdSet = new Set(routeIds);
  const seen = new Set<string>();
  const duplicates: string[] = [];
  for (const selection of selections) {
    if (seen.has(selection.route_id)) duplicates.push(selection.route_id);
    seen.add(selection.route_id);
  }
  if (duplicates.length > 0) {
    throw new AgentToolError(
      `Setiap route_id hanya boleh dipilih satu kali: ${duplicates.join(', ')}.`,
    );
  }
  const missing = routeIds.filter((id) => !seen.has(id));
  const extra = selections
    .map((selection) => selection.route_id)
    .filter((id) => !routeIdSet.has(id));
  if (missing.length > 0 || extra.length > 0) {
    const parts: string[] = [];
    if (missing.length > 0) parts.push(`rute belum dipilih: ${missing.join(', ')}`);
    if (extra.length > 0) parts.push(`rute tidak ada di simulasi: ${extra.join(', ')}`);
    throw new AgentToolError(
      `Seleksi tidak lengkap atau tidak sesuai simulasi (${parts.join('; ')}). ` +
        'Pilih tepat satu opsi untuk setiap rute pada simulation_id ini.',
    );
  }
}

function resolveAgentNote(
  selection: Selection,
  context: StagingNoteContext,
): { note: string; rejected: boolean } {
  const rejected = context.agentNoteRejected[selection.route_id] === true;
  const note = rejected ? NEUTRAL_AGENT_NOTE : selection.agent_note;
  const validation = validateAgentNote(note);
  if (!validation.ok) {
    if (rejected) {
      throw new AgentInfraError(
        `Kalimat netral agent_note untuk ${selection.route_id} tidak lolos validator: ${validation.message}`,
      );
    }
    throw new AgentToolError(
      `agent_note ${selection.route_id} tidak valid: ${validation.message}`,
    );
  }
  return { note, rejected };
}

/**
 * Fungsi murni: envelope simulasi + seleksi → baris `rate_staging`.
 * Tidak ada akses database atau rumus; semua angka diambil dari `results`.
 */
export function buildStagingRows(input: BuildStagingRowsInput): StagingInsertRow[] {
  const { args, results, context } = input;

  const summaryValidation = validateSummaryNote(args.summary_note);
  if (!summaryValidation.ok && !context.summaryNoteRejected) {
    throw new AgentToolError(`summary_note tidak valid: ${summaryValidation.message}`);
  }

  assertSelectionCoverage(results, args.selections);

  const routeResults = new Map<string, SimulationRouteResult>(
    results.routes.map((route) => [route.evaluation.route_id, route]),
  );

  return args.selections.map((selection) => {
    const routeResult = routeResults.get(selection.route_id);
    if (!routeResult) {
      throw new AgentToolError(`Rute ${selection.route_id} tidak ada pada simulasi ini.`);
    }
    const { evaluation } = routeResult;
    const selectedOption = evaluation.options.find(
      (option) => option.option === selection.selected_option,
    );
    if (!selectedOption) {
      throw new AgentToolError(
        `Opsi ${selection.selected_option} tidak tersedia untuk ${selection.route_id}.`,
      );
    }

    const isOverride = selection.selected_option !== evaluation.default_option;
    const riskReasons: RiskReasonCode[] = [...selectedOption.risk_reasons];
    if (isOverride && !riskReasons.includes('AGENT_OVERRIDE_DEFAULT')) {
      riskReasons.push('AGENT_OVERRIDE_DEFAULT');
    }
    const riskLevel: RiskLevel = riskReasons.length > 0 ? 'HIGH_RISK' : 'LOW_RISK';

    const { note, rejected } = resolveAgentNote(selection, context);
    const rationale = buildRationaleTemplate({
      evaluation,
      selectedOption: selection.selected_option,
      oldRate: routeResult.old_rate,
      minMarginBp: routeResult.min_margin_bp,
      maxRateIncreaseBp: routeResult.max_rate_increase_bp,
    });

    return {
      batch_id: input.batchId,
      simulation_id: input.simulationId,
      route_id: selection.route_id,
      cost_shocks: input.costShocks,
      default_option: evaluation.default_option,
      selected_option: selection.selected_option,
      is_agent_override: isOverride,
      evaluated_options: evaluation.options,
      old_rate: routeResult.old_rate,
      projected_cost_per_trip: evaluation.projected_cost_per_trip,
      proposed_rate: selectedOption.rate,
      stressed_margin_bp: evaluation.stressed_margin_bp,
      proposed_margin_bp: selectedOption.margin_bp,
      rate_change_bp: selectedOption.rate_change_bp,
      baseline_monthly_trips: routeResult.baseline_monthly_trips,
      projected_monthly_trips: selectedOption.projected_trips,
      baseline_monthly_gross_profit: evaluation.baseline_monthly_gross_profit,
      stressed_monthly_gross_profit: evaluation.stressed_monthly_gross_profit,
      projected_monthly_gross_profit: selectedOption.monthly_gross_profit,
      risk_level: riskLevel,
      risk_reasons: riskReasons,
      rationale_template: rationale,
      agent_note: note,
      agent_note_rejected: rejected,
      status: 'PENDING_APPROVAL',
    };
  });
}

function summarizeRisk(rows: ReadonlyArray<{ route_id: string; risk_level: RiskLevel }>): {
  lowRiskCount: number;
  highRiskCount: number;
  riskByRoute: Record<string, RiskLevel>;
} {
  const riskByRoute: Record<string, RiskLevel> = {};
  let lowRiskCount = 0;
  let highRiskCount = 0;
  for (const row of rows) {
    riskByRoute[row.route_id] = row.risk_level;
    if (row.risk_level === 'HIGH_RISK') highRiskCount += 1;
    else lowRiskCount += 1;
  }
  return { lowRiskCount, highRiskCount, riskByRoute };
}

export interface CreateStagingProposalOptions {
  store: AgentDataStore;
  runId: string;
  batchId: string;
  args: CreateStagingRateProposalArgs;
  context: StagingNoteContext;
}

export interface CreateStagingProposalResult {
  simulationId: string;
  stagingCount: number;
  lowRiskCount: number;
  highRiskCount: number;
  riskByRoute: Record<string, RiskLevel>;
  summaryNoteRejected: boolean;
  idempotent: boolean;
}

async function supersedeEarlierPendingBatches(
  store: AgentDataStore,
  currentBatchId: string,
): Promise<void> {
  let pendingBatchIds: string[];
  try {
    pendingBatchIds = await store.listPendingStagingBatchIds();
  } catch (error) {
    throw new AgentInfraError(
      `Gagal membaca batch PENDING_APPROVAL: ${toErrorMessage(error)}`,
      { cause: error },
    );
  }
  // Kunci hanya batch lama yang benar-benar ada di daftar; batch berjalan
  // tidak pernah ikut tersupersede.
  const oldBatchIds = pendingBatchIds.filter((id) => id !== currentBatchId);
  if (oldBatchIds.length === 0) return;
  try {
    await store.supersedePendingStagingByBatchIds(oldBatchIds);
  } catch (error) {
    throw new AgentInfraError(
      `Gagal menandai SUPERSEDED batch lama (${oldBatchIds.join(', ')}): ${toErrorMessage(error)}`,
      { cause: error },
    );
  }
}

function summarizeExisting(rows: readonly ExistingStagingRow[]) {
  const riskByRoute: Record<string, RiskLevel> = {};
  let lowRiskCount = 0;
  let highRiskCount = 0;
  for (const row of rows) {
    riskByRoute[row.route_id] = row.risk_level;
    if (row.risk_level === 'HIGH_RISK') highRiskCount += 1;
    else lowRiskCount += 1;
  }
  return { lowRiskCount, highRiskCount, riskByRoute };
}

export async function createStagingProposal(
  options: CreateStagingProposalOptions,
): Promise<CreateStagingProposalResult> {
  const { store, runId, batchId, context } = options;

  const parsedArgs = CreateStagingRateProposalArgsSchema.safeParse(options.args);
  if (!parsedArgs.success) {
    const detail = parsedArgs.error.issues
      .map((issue) => `${issue.path.map(String).join('.') || 'argumen'}: ${issue.message}`)
      .join('; ');
    throw new AgentToolError(`Argumen create_staging_rate_proposal tidak valid: ${detail}`);
  }
  const args = parsedArgs.data;

  let run: { run_id: string; batch_id: string } | null;
  try {
    run = await store.getAgentRun(runId);
  } catch (error) {
    throw new AgentInfraError(`Gagal membaca agent_runs: ${toErrorMessage(error)}`, {
      cause: error,
    });
  }
  if (!run) {
    throw new AgentInfraError(`agent_runs ${runId} tidak ditemukan.`);
  }
  if (run.batch_id !== batchId) {
    throw new AgentInfraError(
      `batch_id ${batchId} tidak cocok dengan agent_runs ${runId} (${run.batch_id}).`,
    );
  }
  const currentBatchId = run.batch_id;

  let simulation;
  try {
    simulation = await store.getSimulation(args.simulation_id);
  } catch (error) {
    throw new AgentInfraError(`Gagal membaca simulations: ${toErrorMessage(error)}`, {
      cause: error,
    });
  }
  if (!simulation) {
    throw new AgentToolError(
      `simulation_id "${args.simulation_id}" tidak ditemukan. Panggil evaluate_route_options lebih dulu.`,
    );
  }
  if (simulation.run_id !== runId) {
    throw new AgentToolError(
      'simulation_id bukan milik run yang sedang berjalan; gunakan simulation_id dari evaluate_route_options pada run ini.',
    );
  }

  const costShocks = parseStoredCostShocks(simulation.cost_shocks);
  const results = parseSimulationResults(simulation.results);

  // Validasi cakupan seleksi + catatan HARUS berjalan juga pada retry
  // idempoten, supaya argumen tidak valid tidak lolos hanya karena staging
  // untuk simulation_id ini sudah pernah tersimpan.
  const rows = buildStagingRows({
    batchId: currentBatchId,
    simulationId: args.simulation_id,
    costShocks,
    results,
    args,
    context,
  });

  // Idempotensi retry: staging untuk simulation_id ini sudah tersimpan.
  let existing: ExistingStagingRow[];
  try {
    existing = await store.listStagingBySimulation(args.simulation_id);
  } catch (error) {
    throw new AgentInfraError(`Gagal membaca rate_staging: ${toErrorMessage(error)}`, {
      cause: error,
    });
  }
  if (existing.length > 0) {
    if (existing.length !== rows.length) {
      throw new AgentInfraError(
        `Jumlah staging tersimpan (${existing.length}) tidak cocok dengan jumlah rute pada simulasi (${rows.length}).`,
      );
    }
    await supersedeEarlierPendingBatches(store, currentBatchId);
    const summary = summarizeExisting(existing);
    return {
      simulationId: args.simulation_id,
      stagingCount: existing.length,
      ...summary,
      summaryNoteRejected: context.summaryNoteRejected,
      idempotent: true,
    };
  }

  // Insert baru dulu (satu panggilan bulk), baru supersede batch lama:
  // kegagalan insert tidak menghilangkan staging lama.
  try {
    await store.insertRateStagingRows(rows);
  } catch (error) {
    throw new AgentInfraError(`Gagal menyimpan rate_staging: ${toErrorMessage(error)}`, {
      cause: error,
    });
  }

  await supersedeEarlierPendingBatches(store, currentBatchId);

  return {
    simulationId: args.simulation_id,
    stagingCount: rows.length,
    ...summarizeRisk(rows),
    summaryNoteRejected: context.summaryNoteRejected,
    idempotent: false,
  };
}
