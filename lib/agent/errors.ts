/**
 * Error domain jalur agen & fallback (CP-2).
 *
 * - `AgentToolError`: kesalahan yang boleh dikembalikan ke model (argumen,
 *   filter kosong, seleksi tidak lengkap, catatan tidak valid). Loop agen
 *   menangkap error ini dan meneruskannya sebagai hasil tool error.
 * - `AgentInfraError`: kegagalan database/infrastruktur. Tidak boleh
 *   ditelan sebagai error argumen; loop harus menggagalkan run
 *   (AGENT_UNAVAILABLE).
 * - `SimulationFormatError`: baris `simulations.results` lama/tidak dikenal.
 *   Pesannya menyebut versi skema yang diharapkan agar legacy row di DB dev
 *   tidak gagal tanpa penjelasan.
 *
 * Catatan integrasi: saat `lib/agent/loop.ts` dari branch SSE digabung,
 * pindahkan `AgentToolError` loop agar mengimpor kelas ini supaya
 * `instanceof AgentToolError` tetap satu kelas.
 */

export class AgentToolError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'AgentToolError';
  }
}

export class AgentInfraError extends Error {
  constructor(message: string, options?: { cause?: unknown }) {
    super(message, options);
    this.name = 'AgentInfraError';
  }
}

export class SimulationFormatError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SimulationFormatError';
  }
}
