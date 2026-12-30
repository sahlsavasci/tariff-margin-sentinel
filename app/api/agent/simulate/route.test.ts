import { describe, expect, it } from 'vitest';

import { POST } from './route';

function post(body: string): Request {
  return new Request('http://localhost/api/agent/simulate', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body,
  });
}

describe('POST /api/agent/simulate — validasi input', () => {
  it('menolak JSON tidak valid dengan 400 VALIDATION_ERROR', async () => {
    const response = await POST(post('{bukan json'));
    expect(response.status).toBe(400);
    await expect(response.json()).resolves.toMatchObject({ error_code: 'VALIDATION_ERROR' });
  });

  it('menolak manager_instruction di luar 10–500 karakter', async () => {
    const response = await POST(post(JSON.stringify({ manager_instruction: 'pendek' })));
    expect(response.status).toBe(400);
    await expect(response.json()).resolves.toMatchObject({ error_code: 'VALIDATION_ERROR' });
  });

  it('menolak preset tidak dikenal', async () => {
    const response = await POST(post(JSON.stringify({ preset: 4 })));
    expect(response.status).toBe(400);
    await expect(response.json()).resolves.toMatchObject({ error_code: 'VALIDATION_ERROR' });
  });
});
