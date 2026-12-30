import { existsSync, readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const root = new URL("../", import.meta.url);
const read = (rel: string) => readFileSync(new URL(rel, root), "utf8");

const envNames = (text: string) => [...text.matchAll(/^([A-Z0-9_]+)=/gm)].map((m) => m[1]);
const hasNextPublic = (text: string) => text.includes("NEXT_PUBLIC_");

function sourceFiles(dir: string): string[] {
  if (!existsSync(new URL(dir, root))) return [];
  return readdirSync(new URL(dir, root), { recursive: true, encoding: "utf8" })
    .filter((f) => /\.tsx?$/.test(f))
    .map((f) => `${dir}${f.replaceAll("\\", "/")}`);
}

describe("rahasia tetap di server (Invariant 7)", () => {
  it(".env.example tanpa NEXT_PUBLIC_ dan memuat nama env resmi", () => {
    const names = envNames(read(".env.example"));
    expect(names.filter(hasNextPublic)).toEqual([]);
    expect([...names].sort()).toEqual(
      [
        "AI_PROVIDER",
        "CRON_SECRET",
        "GEMINI_API_KEY",
        "GEMINI_MODEL",
        "OPENROUTER_API_KEY",
        "OPENROUTER_BASE_URL",
        "OPENROUTER_MODEL",
        "RATE_LIMIT_SALT",
        "SUPABASE_SERVICE_ROLE_KEY",
        "SUPABASE_URL",
      ].sort(),
    );
  });

  it("tidak ada NEXT_PUBLIC_ di app/, components/, lib/", () => {
    const files = ["app/", "components/", "lib/"].flatMap(sourceFiles);
    expect(files.length).toBeGreaterThan(0);
    expect(files.filter((f) => hasNextPublic(read(f)))).toEqual([]);
  });

  it("positive control: pemindai mendeteksi NEXT_PUBLIC_", () => {
    expect(hasNextPublic("process.env.NEXT_PUBLIC_GEMINI_API_KEY")).toBe(true);
    expect(envNames("NEXT_PUBLIC_X=\nGEMINI_API_KEY=")).toEqual(["NEXT_PUBLIC_X", "GEMINI_API_KEY"]);
  });
});
