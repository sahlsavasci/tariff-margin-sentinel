import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const pkg = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8")) as {
  engines: Record<string, string>;
  scripts: Record<string, string>;
  dependencies: Record<string, string>;
  devDependencies: Record<string, string>;
};

const isExactVersion = (v: string) => /^\d+\.\d+\.\d+$/.test(v);

describe("package.json", () => {
  it("semua versi dependency exact", () => {
    const all = { ...pkg.dependencies, ...pkg.devDependencies };
    const loose = Object.entries(all).filter(([, v]) => !isExactVersion(v));
    expect(loose).toEqual([]);
  });

  it("positive control: pemeriksa versi menolak range", () => {
    expect(isExactVersion("^16.0.0")).toBe(false);
    expect(isExactVersion("~4.1.0")).toBe(false);
    expect(isExactVersion("16.5.3")).toBe(true);
  });

  it("engines.node dan scripts persis Section B", () => {
    expect(pkg.engines.node).toBe(">=22 <23");
    expect(pkg.scripts).toEqual({
      dev: "next dev",
      build: "next build",
      start: "next start",
      lint: "eslint .",
      typecheck: "tsc --noEmit",
      test: "vitest run",
    });
  });
});
