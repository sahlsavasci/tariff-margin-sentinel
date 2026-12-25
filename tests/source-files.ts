import { readdirSync, readFileSync } from "node:fs";

const root = new URL("../", import.meta.url);

/** Semua berkas .ts/.tsx di app/ dan components/ beserta isinya. */
export function uiSources(): { path: string; text: string }[] {
  return ["app/", "components/"].flatMap((dir) =>
    readdirSync(new URL(dir, root), { recursive: true, encoding: "utf8" })
      .filter((file) => /\.tsx?$/.test(file))
      .map((file) => {
        const path = dir + file.replaceAll("\\", "/");
        return { path, text: readFileSync(new URL(path, root), "utf8") };
      }),
  );
}
