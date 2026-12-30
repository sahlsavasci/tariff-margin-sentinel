/**
 * Fixture test CP-2 (nilai seed PRD 10.1 disalin dari supabase/seed.sql).
 * Hanya dipakai berkas *.test.ts; bukan kode produksi.
 */

import type { CostShockInput, StagingStatus } from '../schemas';

import { buildSimulationResults } from './evaluate';
import type {
  AgentDataStore,
  AgentRunBatch,
  ExistingStagingRow,
  RouteCostContext,
  SimulationInsert,
  SimulationRecord,
  StagingInsertRow,
} from './ports';

export const BASELINE_SHOCKS: CostShockInput = {
  fuel_pct: 20,
  toll_pct: 15,
  driver_maintenance_pct: 0,
  other_pct: 0,
};

export const ROUTE_CONTEXTS: RouteCostContext[] = [
  {
    route_id: 'RT-01',
    route_name: 'Semarang–Surabaya',
    service_type: 'FTL',
    client_name: 'PT Baja Pantura Logam',
    client_tier: 'STANDARD',
    contract_renewal_date: '2027-06-30',
    relationship_notes: 'Klien FTL lama, sensitif harga.',
    current_freight_rate: 4500000,
    min_margin_bp: 2500,
    max_rate_increase_bp: 500,
    price_elasticity: -0.8,
    monthly_trips_baseline: 40,
    costs: {
      base_fuel_cost: 1350000,
      toll_and_port_cost: 650000,
      driver_and_maintenance_cost: 1100000,
      other_variable_cost: 150000,
    },
  },
  {
    route_id: 'RT-02',
    route_name: 'Jakarta–Bandung',
    service_type: 'LTL/Box',
    client_name: 'CV Kirim Kilat Priangan',
    client_tier: 'STANDARD',
    contract_renewal_date: '2027-09-30',
    relationship_notes: 'Pengiriman LTL rutin.',
    current_freight_rate: 2800000,
    min_margin_bp: 2400,
    max_rate_increase_bp: 500,
    price_elasticity: -1.1,
    monthly_trips_baseline: 60,
    costs: {
      base_fuel_cost: 750000,
      toll_and_port_cost: 420000,
      driver_and_maintenance_cost: 780000,
      other_variable_cost: 100000,
    },
  },
  {
    route_id: 'RT-03',
    route_name: 'Surabaya–Banyuwangi',
    service_type: 'FTL',
    client_name: 'PT Agro Ujung Timur',
    client_tier: 'STRATEGIC',
    contract_renewal_date: '2027-06-30',
    relationship_notes: 'Klien terbesar di Jawa Timur.',
    current_freight_rate: 5200000,
    min_margin_bp: 2600,
    max_rate_increase_bp: 500,
    price_elasticity: -0.7,
    monthly_trips_baseline: 30,
    costs: {
      base_fuel_cost: 1650000,
      toll_and_port_cost: 500000,
      driver_and_maintenance_cost: 1350000,
      other_variable_cost: 200000,
    },
  },
  {
    route_id: 'RT-04',
    route_name: 'Solo–Semarang',
    service_type: 'Kontainer',
    client_name: 'PT Mebel Jati Solo',
    client_tier: 'STANDARD',
    contract_renewal_date: '2027-12-31',
    relationship_notes: 'Terbiasa menerima penyesuaian tarif kecil.',
    current_freight_rate: 1900000,
    min_margin_bp: 2200,
    max_rate_increase_bp: 500,
    price_elasticity: -1.3,
    monthly_trips_baseline: 80,
    costs: {
      base_fuel_cost: 480000,
      toll_and_port_cost: 220000,
      driver_and_maintenance_cost: 620000,
      other_variable_cost: 80000,
    },
  },
  {
    route_id: 'RT-05',
    route_name: 'Bekasi–Cikarang/Karawang',
    service_type: 'Kontrak Pabrik',
    client_name: 'PT Plastindo Karawang',
    client_tier: 'STRATEGIC',
    contract_renewal_date: '2027-02-01',
    relationship_notes: 'Klien sedang membuka tender vendor.',
    current_freight_rate: 1500000,
    min_margin_bp: 2000,
    max_rate_increase_bp: 400,
    price_elasticity: -1.4,
    monthly_trips_baseline: 100,
    costs: {
      base_fuel_cost: 350000,
      toll_and_port_cost: 180000,
      driver_and_maintenance_cost: 520000,
      other_variable_cost: 70000,
    },
  },
  {
    route_id: 'RT-06',
    route_name: 'Semarang–Yogyakarta',
    service_type: 'Distribusi Ritel',
    client_name: 'PT Ritel Sembako Mataram',
    client_tier: 'STANDARD',
    contract_renewal_date: '2027-08-31',
    relationship_notes: 'Distribusi ritel harian.',
    current_freight_rate: 1650000,
    min_margin_bp: 2300,
    max_rate_increase_bp: 500,
    price_elasticity: -1.0,
    monthly_trips_baseline: 70,
    costs: {
      base_fuel_cost: 420000,
      toll_and_port_cost: 150000,
      driver_and_maintenance_cost: 580000,
      other_variable_cost: 75000,
    },
  },
];

export function baselineResults() {
  const snapshots = ROUTE_CONTEXTS.map((context) => ({
    route_id: context.route_id,
    current_freight_rate: context.current_freight_rate,
    min_margin_bp: context.min_margin_bp,
    max_rate_increase_bp: context.max_rate_increase_bp,
    price_elasticity: context.price_elasticity,
    monthly_trips_baseline: context.monthly_trips_baseline,
    costs: context.costs,
  }));
  return buildSimulationResults(snapshots, BASELINE_SHOCKS);
}

/** Pilihan default untuk 6 rute baseline (mode fallback). */
export const DEFAULT_SELECTIONS = [
  {
    route_id: 'RT-01',
    selected_option: 'CONTRACT_CAPPED' as const,
    agent_note: 'Tarif disesuaikan mengikuti batas kontrak agar margin tetap terjaga.',
  },
  {
    route_id: 'RT-02',
    selected_option: 'CONTRACT_CAPPED' as const,
    agent_note: 'Penyesuaian dibatasi kontrak untuk menjaga hubungan dengan pelanggan.',
  },
  {
    route_id: 'RT-03',
    selected_option: 'CONTRACT_CAPPED' as const,
    agent_note: 'Klausul kontrak mengizinkan penyesuaian tarif dalam batas yang disepakati.',
  },
  {
    route_id: 'RT-04',
    selected_option: 'FULL_RECOVERY' as const,
    agent_note: 'Pemulihan penuh sesuai kebijakan dan masih dalam batas kontrak klien.',
  },
  {
    route_id: 'RT-05',
    selected_option: 'FULL_RECOVERY' as const,
    agent_note: 'Evaluasi default diterapkan tanpa catatan tambahan untuk rute ini.',
  },
  {
    route_id: 'RT-06',
    selected_option: 'FULL_RECOVERY' as const,
    agent_note: 'Pemulihan penuh dipilih karena masih berada dalam batas kontrak.',
  },
];

export const VALID_SUMMARY_NOTE =
  'Semua usulan mengikuti kebijakan default deterministik dan menunggu keputusan manajer.';

export class FakeAgentStore implements AgentDataStore {
  routes: RouteCostContext[] = ROUTE_CONTEXTS;
  runs = new Map<string, AgentRunBatch>();
  simulations = new Map<string, SimulationRecord>();
  staging: Array<Omit<StagingInsertRow, 'status'> & { status: StagingStatus }> = [];
  calls: string[] = [];
  failInsertSimulation = false;
  failUpdateRunSimulation = false;
  failInsertStaging = false;
  failSupersede = false;
  simulationOverride: SimulationRecord | null = null;

  constructor() {
    this.runs.set('run-1', { run_id: 'run-1', batch_id: 'BATCH-1' });
  }

  async listRouteCostContexts(): Promise<RouteCostContext[]> {
    return this.routes;
  }

  async insertSimulation(input: SimulationInsert): Promise<void> {
    this.calls.push('insertSimulation');
    if (this.failInsertSimulation) throw new Error('insert simulations gagal');
    this.simulations.set(input.simulation_id, {
      simulation_id: input.simulation_id,
      run_id: input.run_id,
      cost_shocks: input.cost_shocks,
      results: input.results,
    });
  }

  async updateAgentRunSimulationId(runId: string, simulationId: string): Promise<void> {
    this.calls.push('updateAgentRunSimulationId');
    if (this.failUpdateRunSimulation) throw new Error('update agent_runs gagal');
    const run = this.runs.get(runId);
    if (!run) throw new Error(`run ${runId} tidak ada`);
    void simulationId;
  }

  async getSimulation(simulationId: string): Promise<SimulationRecord | null> {
    if (this.simulationOverride) return this.simulationOverride;
    return this.simulations.get(simulationId) ?? null;
  }

  async getAgentRun(runId: string): Promise<AgentRunBatch | null> {
    return this.runs.get(runId) ?? null;
  }

  async listStagingBySimulation(simulationId: string): Promise<ExistingStagingRow[]> {
    return this.staging
      .filter((row) => row.simulation_id === simulationId)
      .map((row) => ({
        route_id: row.route_id,
        batch_id: row.batch_id,
        risk_level: row.risk_level,
        status: row.status as ExistingStagingRow['status'],
      }));
  }

  async listPendingStagingBatchIds(): Promise<string[]> {
    this.calls.push('listPendingStagingBatchIds');
    const ids = this.staging
      .filter((row) => row.status === 'PENDING_APPROVAL')
      .map((row) => row.batch_id);
    return [...new Set(ids)].sort();
  }

  async supersedePendingStagingByBatchIds(batchIds: string[]): Promise<void> {
    this.calls.push(`supersede:${batchIds.join(',')}`);
    if (this.failSupersede) throw new Error('supersede gagal');
    for (const row of this.staging) {
      if (row.status === 'PENDING_APPROVAL' && batchIds.includes(row.batch_id)) {
        row.status = 'SUPERSEDED';
      }
    }
  }

  async insertRateStagingRows(rows: StagingInsertRow[]): Promise<void> {
    this.calls.push(`insertStaging:${rows.length}`);
    if (this.failInsertStaging) throw new Error('insert staging gagal');
    for (const row of rows) this.staging.push({ ...row, status: row.status });
  }
}
