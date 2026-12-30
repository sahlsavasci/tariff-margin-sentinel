import { describe, expect, it } from "vitest";
import { buildInstruction, canRebuild, type SliderValues } from "@/components/dashboard/build-instruction";
import { NO_SHOCKS, PRESETS } from "@/components/dashboard/presets";
import { CostShockInputSchema, ManagerInstructionSchema } from "@/lib/schemas";

const [preset1, preset2, preset3] = PRESETS;
const ALL_50 = { fuel_pct: 50, toll_pct: 50, driver_maintenance_pct: 50, other_pct: 50 };

describe("buildInstruction", () => {
  it("Preset 2 dan 3 sama persis, Preset 1 diawali hasilnya", () => {
    expect(buildInstruction(preset2.shocks, preset2.scope)).toBe(preset2.instruction);
    expect(buildInstruction(preset3.shocks, preset3.scope)).toBe(preset3.instruction);
    const start = buildInstruction(preset1.shocks, preset1.scope);
    expect(start).toBe("Solar naik 20% dan tol naik 15% di semua rute.");
    expect(preset1.instruction.startsWith(start)).toBe(true);
  });

  it("semua 0 menghasilkan teks kosong", () => {
    expect(buildInstruction(NO_SHOCKS, "all")).toBe("");
    expect(buildInstruction(NO_SHOCKS, "ftl")).toBe("");
  });

  it("tiga dan empat komponen memakai koma dan 'dan'", () => {
    const three = { ...NO_SHOCKS, fuel_pct: 1, toll_pct: 2, other_pct: 4 };
    expect(buildInstruction(three, "ftl")).toBe(
      "Solar naik 1%, tol naik 2%, dan biaya lain naik 4% untuk rute FTL saja.",
    );
    expect(buildInstruction({ ...three, driver_maintenance_pct: 3 }, "all")).toBe(
      "Solar naik 1%, tol naik 2%, biaya kru dan perawatan naik 3%, dan biaya lain naik 4% di semua rute.",
    );
  });

  it("satu desimal tidak dibulatkan", () => {
    expect(buildInstruction({ ...NO_SHOCKS, fuel_pct: 12.5 }, "all")).toBe("Solar naik 12,5% di semua rute.");
  });

  it("hasil terpendek dan terpanjang dari slider lolos ManagerInstructionSchema", () => {
    for (const scope of ["all", "ftl"] as const) {
      for (const field of Object.keys(NO_SHOCKS)) {
        const text = buildInstruction({ ...NO_SHOCKS, [field]: 1 }, scope);
        expect(ManagerInstructionSchema.safeParse(text).success, text).toBe(true);
      }
      expect(ManagerInstructionSchema.safeParse(buildInstruction(ALL_50, scope)).success).toBe(true);
    }
  });

  it("shocks tiap preset lolos CostShockInputSchema", () => {
    for (const preset of PRESETS) {
      expect(CostShockInputSchema.safeParse(preset.shocks).success, preset.id).toBe(true);
    }
  });
});

describe("canRebuild", () => {
  const current: SliderValues = { shocks: { ...NO_SHOCKS, fuel_pct: 12 }, scope: "all" };

  it("teks tulisan tangan tidak boleh ditimpa", () => {
    expect(canRebuild("Solar naik 30% khusus rute Bekasi.", current)).toBe(false);
    expect(canRebuild(`${buildInstruction(current.shocks, current.scope)} Tolong hati-hati.`, current)).toBe(false);
  });

  it("positive control: teks kosong, hasil slider, dan teks preset boleh", () => {
    expect(canRebuild("", current)).toBe(true);
    expect(canRebuild(buildInstruction(current.shocks, current.scope), current)).toBe(true);
    for (const preset of PRESETS) expect(canRebuild(preset.instruction, current), preset.id).toBe(true);
  });
});
