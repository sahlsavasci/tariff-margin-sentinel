import { describe, expect, it } from "vitest";
import { getDashboardData } from "@/components/dashboard/data";
import fixture from "@/fixtures/routes.json";
import { uiSources } from "./source-files";

const importsFixture = (text: string) => text.includes("fixtures/routes.json");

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
  });
});
