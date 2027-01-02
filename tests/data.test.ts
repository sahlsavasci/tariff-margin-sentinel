import { describe, expect, it } from "vitest";
import { getDashboardData, getPendingStaging } from "@/components/dashboard/data";
import fixture from "@/fixtures/routes.json";
import { OptionCodeSchema, RiskLevelSchema, RiskReasonCodeSchema, RouteOptionSchema } from "@/lib/schemas";
import { uiSources } from "./source-files";

const importsFixture = (text: string) => /fixtures\/[\w-]+\.json/.test(text);

describe("sumber data dashboard", () => {
  it("mengembalikan fixture apa adanya", () => {
    expect(getDashboardData()).toEqual(fixture);
  });

  it("hanya data.ts yang mengimpor fixture", () => {
    const importers = uiSources().filter((s) => importsFixture(s.text));
    expect(importers.map((s) => s.path)).toEqual(["components/dashboard/data.ts"]);
  });

  it("positive control: pemindai mendeteksi impor fixture", () => {
    expect(importsFixture('import data from "@/fixtures/routes.json";')).toBe(true);
    expect(importsFixture('import data from "@/fixtures/staging-pending.json";')).toBe(true);
  });

  // getPendingStaging memakai cast; test ini yang membuktikan isinya sesuai skema.
  it("enum dan opsi staging lolos skema bersama", () => {
    const items = getPendingStaging();
    expect(items).toHaveLength(6);
    for (const item of items) {
      OptionCodeSchema.parse(item.default_option);
      OptionCodeSchema.parse(item.selected_option);
      RiskLevelSchema.parse(item.risk_level);
      RiskReasonCodeSchema.array().parse(item.risk_reasons);
      RouteOptionSchema.array().length(3).parse(item.evaluated_options);
      expect(fixture.routes.map((r) => r.route_id)).toContain(item.route_id);
    }
  });
});
