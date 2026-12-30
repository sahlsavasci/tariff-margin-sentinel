import { describe, expect, it } from 'vitest';

import { BASELINE_SHOCKS, POST } from './route';

function post(body?: string): Request {
  return new Request('http://localhost/api/agent/fallback', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    ...(body !== undefined ? { body } : {}),
  });
}

describe('POST /api/agent/fallback — validasi input', () => {
  it('memakai guncangan baseline PRD (solar +20%, tol +15%)', () => {
    expect(BASELINE_SHOCKS).toEqual({
      fuel_pct: 20,
      toll_pct: 15,
      driver_maintenance_pct: 0,
      other_pct: 0,
    });
  });

  it('menolak JSON tidak valid dengan 400 VALIDATION_ERROR', async () => {
    const response = await POST(post('{bukan json'));
    expect(response.status).toBe(400);
    await expect(response.json()).resolves.toMatchObject({ error_code: 'VALIDATION_ERROR' });
  });

  it('menolak preset selain baseline 1', async () => {
    const response = await POST(post(JSON.stringify({ preset: 2 })));
    expect(response.status).toBe(400);
    await expect(response.json()).resolves.toMatchObject({ error_code: 'VALIDATION_ERROR' });
  });
});
