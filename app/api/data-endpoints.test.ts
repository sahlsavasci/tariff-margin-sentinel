/** Tes endpoint pendukung: routes, staging, audit-logs, demo/reset, cron/daily (PRD 4.1, 9.5). */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const db = vi.hoisted(() => ({ from: vi.fn(), rpc: vi.fn() }));
const limiter = vi.hoisted(() => ({ check: vi.fn() }));

vi.mock('next/server', () => ({ connection: async () => {} }));
vi.mock('@/lib/db/server', () => ({ supabaseAdmin: db }));
vi.mock('@/lib/rate-limit', () => ({
  checkRateLimits: limiter.check,
  getIpHash: () => 'hash-uji',
  RATE_LIMITS: { reset: [{ windowSeconds: 600, max: 3 }] },
}));

import { GET as getAudit } from './audit-logs/route';
import { GET as getCron } from './cron/daily/route';
import { POST as postReset } from './demo/reset/route';
import { GET as getRoutes } from './routes/route';
import { GET as getStaging } from './staging/route';

type Reply = { data: unknown; error: { message: string } | null; count?: number };
let tables: Record<string, Reply>;
let filters: Array<[string, string, unknown]>;

const RESET = { routes_reset: 6, staging_cancelled: 4, runs_released: 0 };
const cron = (authorization?: string) =>
  getCron(
    new Request('http://localhost/api/cron/daily', {
      headers: authorization ? { authorization } : {},
    }),
  );
const reset = () =>
  postReset(new Request('http://localhost/api/demo/reset', { method: 'POST' }));

beforeEach(() => {
  vi.resetAllMocks();
  vi.spyOn(console, 'error').mockImplementation(() => {});
  vi.stubEnv('CRON_SECRET', 'rahasia-uji');
  limiter.check.mockResolvedValue({ allowed: true });
  db.rpc.mockResolvedValue({ data: { result: 'OK', ...RESET }, error: null });
  filters = [];
  tables = {
    routes: { data: [], error: null },
    route_costs: { data: [], error: null },
    rate_staging: { data: [], error: null, count: 4 },
    audit_logs: { data: [], error: null },
  };
  db.from.mockImplementation((table: string) => {
    const query = {
      select: () => query,
      order: () => query,
      limit: () => query,
      eq: (column: string, value: unknown) => {
        filters.push([table, column, value]);
        return query;
      },
      then: (resolve: (reply: Reply) => unknown) => resolve(tables[table]),
    };
    return query;
  });
});

afterEach(() => vi.unstubAllEnvs());

describe('GET endpoint baca', () => {
  it('routes hanya memakai biaya aktif dan menghitung usulan PENDING_APPROVAL', async () => {
    const response = await getRoutes();
    expect(response.status).toBe(200);
    expect((await response.json()).kpis.pending_approvals_count).toBe(4);
    expect(filters).toEqual([
      ['route_costs', 'is_active', true],
      ['rate_staging', 'status', 'PENDING_APPROVAL'],
    ]);
  });

  it('staging memakai PENDING_APPROVAL sebagai default dan menolak status asing', async () => {
    const ok = await getStaging(new Request('http://localhost/api/staging'));
    expect(await ok.json()).toEqual({ items: [] });
    expect(filters).toEqual([['rate_staging', 'status', 'PENDING_APPROVAL']]);
    const bad = await getStaging(new Request('http://localhost/api/staging?status=ASAL'));
    expect(bad.status).toBe(400);
    expect((await bad.json()).error_code).toBe('VALIDATION_ERROR');
  });

  it('audit-logs menggabungkan nama rute', async () => {
    tables.audit_logs.data = [{ log_id: 'log-1', route_id: 'RT-01', final_margin_bp: 2303 }];
    tables.routes.data = [{ route_id: 'RT-01', route_name: 'Semarang–Surabaya', client_name: 'PT Uji' }];
    const body = await (await getAudit()).json();
    expect(body.items[0]).toMatchObject({ route_name: 'Semarang–Surabaya', final_margin_pct: 23.03 });
  });

  it('galat database menjadi 502 tanpa membocorkan detail', async () => {
    const broken = { data: null, error: { message: 'permission denied for table rahasia' } };
    tables = { routes: broken, route_costs: broken, rate_staging: broken, audit_logs: broken };
    for (const response of [
      await getRoutes(),
      await getStaging(new Request('http://localhost/api/staging')),
      await getAudit(),
    ]) {
      expect(response.status).toBe(502);
      expect(await response.text()).not.toContain('rahasia');
    }
  });
});

describe('POST /api/demo/reset', () => {
  it('memanggil reset_demo dan mengembalikan ringkasannya', async () => {
    const response = await reset();
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual(RESET);
    expect(db.rpc).toHaveBeenCalledExactlyOnceWith('reset_demo');
  });

  it('429 dengan Retry-After saat batas habis, tanpa mereset', async () => {
    limiter.check.mockResolvedValue({ allowed: false, retryAfterSeconds: 90 });
    const response = await reset();
    expect(response.status).toBe(429);
    expect(response.headers.get('Retry-After')).toBe('90');
    expect(await response.json()).toEqual({ error_code: 'RATE_LIMITED', retry_after_seconds: 90 });
    expect(db.rpc).not.toHaveBeenCalled();
  });
});

describe('GET /api/cron/daily', () => {
  it('menjalankan reset bila rahasianya cocok', async () => {
    const response = await cron('Bearer rahasia-uji');
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual(RESET);
  });

  it.each([
    ['tanpa header', undefined],
    ['rahasia salah', 'Bearer salah'],
    ['tanpa awalan Bearer', 'rahasia-uji'],
  ])('401 %s', async (_name, header) => {
    expect((await cron(header)).status).toBe(401);
    expect(db.rpc).not.toHaveBeenCalled();
  });

  it('401 bila CRON_SECRET belum diisi, termasuk untuk "Bearer "', async () => {
    vi.stubEnv('CRON_SECRET', '');
    expect((await cron('Bearer ')).status).toBe(401);
    expect(db.rpc).not.toHaveBeenCalled();
  });
});
