/// <reference types="node" />
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

// Every accessibility check waits for color fades first (support/axe.ts); a check mid-fade measures a color nobody keeps seeing.

describe("E2E accessibility checks", () => {
    it("always go through settledAxe", () => {
        const dir = join(process.cwd(), "e2e");
        const files = readdirSync(dir, { recursive: true, encoding: "utf8" }).filter((f) => /\.e2e\.ts$/.test(f));
        const read = (f: string) => readFileSync(join(dir, f), "utf8");
        expect(files.filter((f) => read(f).includes("settledAxe(page)")).length).toBeGreaterThan(0);
        expect(files.filter((f) => read(f).includes("@axe-core/playwright"))).toEqual([]);
    });
});
