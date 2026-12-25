/// <reference types="node" />
import { describe, expect, it } from "vitest";
import { existsSync, readFileSync, statSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";

// AGF-S2-40 (AC2, AC8): guests download only what src/main.tsx reaches through ordinary imports. Pages behind import()
// arrive when opened. This walks those imports, so an owner or admin page can't slip back into the guest download.

const SRC = resolve(__dirname, "../..");
const OWNER_OR_ADMIN = [/^pages\/(admin|billing|menus|public|superadmin)\//, /^components\/(account|layout)\//, /^api\/adminApi/];
const OWNER_PACKAGES = ["@dnd-kit/core", "@dnd-kit/sortable", "react-phone-number-input", "react-qr-code"];

function resolveFile(from: string, spec: string): string | null {
    const base = resolve(dirname(from), spec);
    return [base, `${base}.ts`, `${base}.tsx`, join(base, "index.ts"), join(base, "index.tsx")]
        .find((p) => existsSync(p) && statSync(p).isFile()) ?? null;
}

/** Specifiers of imports and re-exports that run at load; `import type` and `import()` are left out. */
function staticImports(source: string): string[] {
    const code = source.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
    const found = [...code.matchAll(/^\s*(?:import|export)\s+(?!type\b)(?:[^'";()]*?\sfrom\s*)?["']([^"']+)["']/gm)];
    return found.map((m) => m[1]);
}

function guestDownload() {
    const files = new Set<string>();
    const packages = new Set<string>();
    const visit = (file: string) => {
        if (files.has(file)) return;
        files.add(file);
        if (!/\.tsx?$/.test(file)) return;
        for (const spec of staticImports(readFileSync(file, "utf8"))) {
            if (!spec.startsWith(".")) { packages.add(spec); continue; }
            const target = resolveFile(file, spec);
            if (!target) throw new Error(`Can't resolve ${spec} from ${relative(SRC, file)}`);
            visit(target);
        }
    };
    visit(join(SRC, "main.tsx"));
    return { files: [...files].map((f) => relative(SRC, f).replace(/\\/g, "/")), packages: [...packages] };
}

describe("guest download (AGF-S2-40)", () => {
    const { files, packages } = guestDownload();

    it("has the guest menu and dish details from the start", () => {
        expect(files).toContain("pages/customer/CustomerMenu.tsx");
        expect(files).toContain("pages/customer/MenuItemDetail.tsx");
        expect(files).toContain("components/NotFound.tsx");
        expect(files).toContain("components/RouteError.tsx");
    });

    it("has no owner, sign-in or Super Admin page", () => {
        expect(files.filter((f) => OWNER_OR_ADMIN.some((p) => p.test(f)))).toEqual([]);
    });

    it("has no library that only owner pages use", () => {
        expect(packages.filter((p) => OWNER_PACKAGES.includes(p) || p.startsWith("react-phone-number-input/"))).toEqual([]);
    });
});
