/** Respons API dicocokkan dengan fixtures yang dipakai UI (PRD 9.5, AC-01). */

import { describe, expect, it } from 'vitest';

import routesFixture from '../../fixtures/routes.json';
import stagingFixture from '../../fixtures/staging-pending.json';
import {
  buildRoutesResponse,
  toAuditItem,
  toStagingItem,
  type AuditRecord,
  type StagingRecord,
} from './serialize';

const bp = (pct: number) => Math.round(pct * 100);

const records = routesFixture.routes.map(
  ({ costs, min_margin_pct, max_rate_increase_pct, current_gross_margin_pct, ...route }) => {
    void current_gross_margin_pct;
    return {
      route: {
        ...route,
        min_margin_bp: bp(min_margin_pct),
        max_rate_increase_bp: bp(max_rate_increase_pct),
        price_elasticity: route.price_elasticity.toFixed(2),
      },
      cost: { route_id: route.route_id, ...costs },
    };
  },
);

describe('buildRoutesResponse', () => {
  it('data seed menghasilkan respons yang sama persis dengan fixture UI', () => {
    const response = buildRoutesResponse(
      records.map((r) => r.route),
      records.map((r) => r.cost),
      0,
    );
    expect(response).toEqual(routesFixture);
  });

  it('meneruskan jumlah usulan yang menunggu', () => {
    expect(buildRoutesResponse([], [], 4).kpis).toEqual({
      total_routes: 0,
      avg_gross_margin_pct: 0,
      total_monthly_gross_profit: 0,
      pending_approvals_count: 4,
    });
  });

  it('gagal jelas bila rute tidak punya biaya aktif', () => {
    expect(() => buildRoutesResponse([records[0].route], [], 0)).toThrow(/RT-01/);
  });
});

describe('toStagingItem', () => {
  it('baris database menjadi bentuk yang sama dengan fixture UI', () => {
    for (const item of stagingFixture.items) {
      const { stressed_margin_pct, proposed_margin_pct, rate_change_pct, ...rest } = item;
      const row = {
        ...rest,
        stressed_margin_bp: bp(stressed_margin_pct),
        proposed_margin_bp: bp(proposed_margin_pct),
        rate_change_bp: bp(rate_change_pct),
        projected_monthly_trips: item.projected_monthly_trips.toFixed(4),
      } as unknown as StagingRecord;
      expect(toStagingItem(row)).toEqual(item);
    }
  });
});

describe('toAuditItem', () => {
  const row = {
    log_id: 'log-1',
    route_id: 'RT-01',
    final_margin_bp: 2416,
    final_projected_trips: '26.6560',
  } as unknown as AuditRecord;

  it('mengubah basis poin dan menambah nama rute', () => {
    const item = toAuditItem(row, { route_name: 'Semarang–Surabaya', client_name: 'PT Uji' });
    expect(item).toMatchObject({
      final_margin_pct: 24.16,
      final_projected_trips: 26.656,
      route_name: 'Semarang–Surabaya',
      client_name: 'PT Uji',
    });
    expect(item).not.toHaveProperty('final_margin_bp');
  });

  it('tetap aman bila rute tidak ditemukan', () => {
    expect(toAuditItem(row, undefined)).toMatchObject({ route_name: null, client_name: null });
  });
});
