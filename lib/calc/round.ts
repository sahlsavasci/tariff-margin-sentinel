/**
 * lib/calc/round.ts — pembulatan dasar (PRD 7.1).
 * Pemilik: Dzulqarnain. Satu-satunya tempat logika pembulatan; dilarang
 * memakai Math.round/ceil/floor langsung untuk nilai uang, persen, atau
 * trip di luar modul ini.
 */

/**
 * Pembulatan setengah ke atas (PRD 7.1). Untuk nilai positif setara dengan
 * "round half up"; nilai negatif dibulatkan ke atas (arah +∞) agar konsisten.
 * Dipakai untuk uang, basis poin, dan penyimpanan Q.
 */
export function roundHalfUp(value: number): number {
  return Math.floor(value + 0.5);
}

/**
 * Konversi persen desimal ke basis poin integer (PRD 4.1 / 7.1):
 * `bp = Math.round(pct × 100)`. Dipanggil tepat satu kali di tepi
 * (`shocksToBp`), bukan di tengah rumus.
 */
export function percentToBasisPoints(pct: number): number {
  return Math.round(pct * 100);
}

/**
 * Bulatkan rupiah ke kelipatan Rp1.000 (PRD 7.2): `'up'` untuk
 * FULL_RECOVERY (ke atas), `'down'` untuk CONTRACT_CAPPED (ke bawah).
 * `value` harus rupiah integer positif.
 */
export function roundToThousand(value: number, direction: 'up' | 'down'): number {
  const units = direction === 'up' ? Math.ceil(value / 1000) : Math.floor(value / 1000);
  return units * 1000;
}
