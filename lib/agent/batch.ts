/** ID batch & instruksi preset bersama (PRD 6, 8.3, 9.5). */

export const PRESET_INSTRUCTIONS: Record<1 | 2 | 3, string> = {
  1: 'Solar naik 20% dan tol naik 15% di semua rute. Pilihkan strategi tarif teraman.',
  2: 'Solar naik 10% untuk rute FTL saja.',
  3: 'Biaya kru dan perawatan naik 8% di semua rute.',
};

export function makeBatchId(now = new Date()): string {
  const pad = (n: number, len = 2) => String(n).padStart(len, '0');
  return (
    `BATCH-${now.getUTCFullYear()}${pad(now.getUTCMonth() + 1)}${pad(now.getUTCDate())}` +
    `-${pad(now.getUTCHours())}${pad(now.getUTCMinutes())}${pad(now.getUTCSeconds())}`
  );
}
