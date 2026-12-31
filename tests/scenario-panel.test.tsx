import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { PRESETS } from "@/components/dashboard/presets";
import { instructionError, ScenarioPanel } from "@/components/dashboard/scenario-panel";
import { ManagerInstructionSchema } from "@/lib/schemas";

const html = renderToStaticMarkup(<ScenarioPanel />);
const buttons = html.match(/<button[^>]*>[^<]*/g) ?? [];
const button = (label: string) => buttons.find((b) => b.endsWith(`>${label}`));
// Atribut HTML disabled, bukan kelas Tailwind "disabled:...".
const isDisabled = (tag: string | undefined) => / disabled=""/.test(tag ?? "");

describe("ScenarioPanel sebelum diisi", () => {
  it("batas textarea dan penghitung mengikuti skema", () => {
    const max = ManagerInstructionSchema.maxLength;
    expect(max).toBeGreaterThan(0);
    expect(html.match(/<textarea[^>]* maxlength="(\d+)"/i)?.[1]).toBe(String(max));
    expect(html).toContain(`>0/${max}<`);
    expect(html).toContain("Belum ada simulasi, pilih preset");
  });

  it("tiga tombol preset aktif dan belum dipilih", () => {
    for (const label of ["Preset 1: Baseline", "Preset 2: Solar FTL", "Preset 3: Kru dan Perawatan"]) {
      expect(button(label), label).toContain('aria-pressed="false"');
      expect(isDisabled(button(label)), label).toBe(false);
    }
  });

  it("empat slider 0 sampai 50 dengan label yang benar", () => {
    const labelText = (id: string | undefined) => html.match(new RegExp(`id="${id}"[^>]*>([^<]*)<`))?.[1];
    const ranges = html.match(/<input[^>]*type="range"[^>]*>/g) ?? [];
    expect(ranges.map((tag) => labelText(tag.match(/aria-labelledby="([^"]*)"/)?.[1]))).toEqual([
      "Solar",
      "Tol dan pelabuhan",
      "Kru dan perawatan",
      "Biaya lain",
    ]);
    for (const tag of ranges) {
      expect(tag).toContain('min="0"');
      expect(tag).toContain('max="50"');
      expect(tag).toContain('aria-valuetext="0%"');
    }
  });

  it("tombol Jalankan Simulasi nonaktif", () => {
    expect(isDisabled(button("Jalankan Simulasi"))).toBe(true);
  });
});

describe("validasi instruksi", () => {
  it("menolak instruksi terlalu pendek dengan pesan dari skema", () => {
    expect(instructionError("pendek")).toBe("Instruksi minimal 10 karakter.");
  });

  it("positive control: Preset 1 lolos", () => {
    expect(instructionError(PRESETS[0].instruction)).toBeNull();
  });
});
