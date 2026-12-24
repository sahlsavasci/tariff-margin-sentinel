import { ESLint } from "eslint";
import { beforeAll, describe, expect, it } from "vitest";

const eslint = new ESLint();

describe("eslint.config.mjs ignores", () => {
  // Memuat eslint-config-next pertama kali bisa > 5 dtk (timeout default vitest).
  beforeAll(() => eslint.calculateConfigForFile("app/page.tsx"), 60_000);

  it("mengabaikan .next/, node_modules/, coverage/", async () => {
    for (const p of [".next/server/x.js", "node_modules/x/index.js", "coverage/lcov-report/prettify.js"]) {
      expect(await eslint.isPathIgnored(p), p).toBe(true);
    }
  });

  it("positive control: kode sumber tetap di-lint", async () => {
    expect(await eslint.isPathIgnored("app/page.tsx")).toBe(false);
    expect(await eslint.isPathIgnored("tests/eslint.test.ts")).toBe(false);
  });
});
