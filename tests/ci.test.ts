import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const REQUIRED = ["npm run lint", "npm run typecheck", "npm test", "npm run build", "node-version: 22"];

// Mengembalikan daftar masalah; kosong berarti CI penuh (T-10).
function ciProblems(yml: string): string[] {
  const problems: string[] = [];
  if (yml.includes("hashFiles")) problems.push("hashFiles");
  if (yml.includes("--if-present")) problems.push("--if-present");
  for (const r of REQUIRED) if (!yml.includes(r)) problems.push(`hilang: ${r}`);
  return problems;
}

describe("ci.yml (T-10)", () => {
  it("tanpa guard, semua langkah wajib ada", () => {
    const yml = readFileSync(new URL("../.github/workflows/ci.yml", import.meta.url), "utf8");
    expect(ciProblems(yml)).toEqual([]);
  });

  it("positive control: guard lama dinyatakan gagal", () => {
    const old = [
      "      - uses: actions/setup-node@v4",
      "        if: hashFiles('package-lock.json') != ''",
      "        with:",
      "          node-version: 22",
      "      - run: npm run lint",
      "      - run: npm run typecheck",
      "      - run: npm test --if-present",
      "      - run: npm run build",
    ].join("\n");
    expect(ciProblems(old)).toEqual(["hashFiles", "--if-present"]);
  });
});
