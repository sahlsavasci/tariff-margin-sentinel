"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Slider } from "@/components/ui/slider";
import { formatInteger, formatPercent } from "@/lib/format";
import { type CostShockInput, ManagerInstructionSchema } from "@/lib/schemas";
import { buildInstruction, canRebuild, type Scope, type SliderValues } from "./build-instruction";
import { NO_SHOCKS, PRESETS } from "./presets";

// Batas panjang dan pesannya milik lib/schemas.ts, tidak ditulis ulang di sini.
const MAX_LENGTH = ManagerInstructionSchema.maxLength!;

// PRD mengizinkan -50 sampai 100. Nilai di luar 0 sampai 50 tetap bisa ditulis di textarea.
const SLIDER_MAX = 50;

const SLIDERS: [keyof CostShockInput, string][] = [
  ["fuel_pct", "Solar"],
  ["toll_pct", "Tol dan pelabuhan"],
  ["driver_maintenance_pct", "Kru dan perawatan"],
  ["other_pct", "Biaya lain"],
];

const sliderPercent = (value: number) => formatPercent(value, 0);

export function instructionError(text: string): string | null {
  const result = ManagerInstructionSchema.safeParse(text);
  return result.success ? null : result.error.issues[0].message;
}

export function ScenarioPanel() {
  const [instruction, setInstruction] = useState("");
  const [sliders, setSliders] = useState<SliderValues>({ shocks: NO_SHOCKS, scope: "all" });
  const [error, setError] = useState<string | null>(null);

  const sliderText = buildInstruction(sliders.shocks, sliders.scope);
  const isManual = !canRebuild(instruction, sliders);

  const change = (text: string) => {
    setInstruction(text);
    setError(null);
  };

  const moveSliders = (next: SliderValues) => {
    if (!isManual) change(buildInstruction(next.shocks, next.scope));
    setSliders(next);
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
            onClick={() => {
              change(preset.instruction);
              setSliders({ shocks: preset.shocks, scope: preset.scope });
            }}
          >
            {preset.label}
          </Button>
        ))}
      </div>

      <div className="grid gap-x-8 sm:grid-cols-2">
        {SLIDERS.map(([field, label]) => (
          <Slider
            key={field}
            label={label}
            max={SLIDER_MAX}
            value={sliders.shocks[field]}
            formatValue={sliderPercent}
            onValueChange={(value) => moveSliders({ ...sliders, shocks: { ...sliders.shocks, [field]: value } })}
          />
        ))}
      </div>

      <div>
        <label htmlFor="cakupan-skenario" className="text-sm font-medium">
          Cakupan rute
        </label>
        <select
          id="cakupan-skenario"
          value={sliders.scope}
          onChange={(event) => moveSliders({ ...sliders, scope: event.target.value as Scope })}
          className="mt-1 block h-11 w-full rounded-md border border-[#64748B] bg-white px-2 text-base outline-none focus-visible:border-[#2B4C7E] focus-visible:ring-3 focus-visible:ring-[#2B4C7E]/30 sm:w-60 sm:text-sm"
        >
          <option value="all">Semua rute</option>
          <option value="ftl">Rute FTL saja</option>
        </select>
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

      {isManual && (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2 text-sm text-[#475569]">
          <p>Teks ditulis manual, slider tidak mengubahnya.</p>
          {sliderText !== "" && (
            <Button variant="outline" onClick={() => change(sliderText)}>
              Pakai nilai slider
            </Button>
          )}
        </div>
      )}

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
