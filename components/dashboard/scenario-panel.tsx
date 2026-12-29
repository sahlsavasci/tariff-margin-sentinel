"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { formatInteger } from "@/lib/format";
import { ManagerInstructionSchema } from "@/lib/schemas";
import { PRESETS } from "./presets";

// Batas panjang dan pesannya milik lib/schemas.ts, tidak ditulis ulang di sini.
const MAX_LENGTH = ManagerInstructionSchema.maxLength!;

export function instructionError(text: string): string | null {
  const result = ManagerInstructionSchema.safeParse(text);
  return result.success ? null : result.error.issues[0].message;
}

export function ScenarioPanel() {
  const [instruction, setInstruction] = useState("");
  const [error, setError] = useState<string | null>(null);

  const change = (text: string) => {
    setInstruction(text);
    setError(null);
  };

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-2">
        {PRESETS.map((preset) => (
          <Button
            key={preset.id}
            variant="outline"
            className="aria-pressed:border-[#2B4C7E] aria-pressed:bg-[#2B4C7E] aria-pressed:text-white"
            aria-pressed={instruction === preset.instruction}
            onClick={() => change(preset.instruction)}
          >
            {preset.label}
          </Button>
        ))}
      </div>

      <div>
        <label htmlFor="instruksi-skenario" className="text-sm font-medium">
          Instruksi skenario biaya
        </label>
        <textarea
          id="instruksi-skenario"
          rows={3}
          maxLength={MAX_LENGTH}
          value={instruction}
          onChange={(event) => change(event.target.value)}
          // Kolom kosong sudah punya petunjuk sendiri, jadi tidak dianggap salah.
          onBlur={() => setError(instruction === "" ? null : instructionError(instruction))}
          aria-invalid={error !== null}
          aria-describedby={error ? "galat-instruksi jumlah-karakter" : "jumlah-karakter"}
          className="mt-1 block w-full rounded-md border border-[#64748B] bg-white p-2 text-base outline-none focus-visible:border-[#2B4C7E] focus-visible:ring-3 focus-visible:ring-[#2B4C7E]/30 aria-invalid:border-[#B91C1C] sm:text-sm"
        />
        {error && (
          <p id="galat-instruksi" role="alert" className="mt-1 text-sm text-[#B91C1C]">
            {error}
          </p>
        )}
        <p id="jumlah-karakter" className="mt-1 text-right text-xs text-[#475569] tabular-nums">
          {formatInteger(instruction.length)}/{formatInteger(MAX_LENGTH)}
        </p>
      </div>

      {instruction === "" && <p className="text-sm text-[#475569]">Belum ada simulasi, pilih preset</p>}

      <div>
        <Button disabled aria-describedby="bantuan-simulasi">
          Jalankan Simulasi
        </Button>
        <p id="bantuan-simulasi" className="mt-1 text-sm text-[#475569]">
          Simulasi aktif setelah agen tersambung.
        </p>
      </div>
    </div>
  );
}
