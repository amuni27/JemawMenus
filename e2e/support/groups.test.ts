import { afterEach, describe, expect, it, vi } from "vitest";
import { readdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { GROUPS } from "./groups";

// CI runs the browser tests in groups on separate machines. These checks read the real Playwright settings and the real
// workflow, so a test file can't get lost, run twice or miss its backend.

type Project = { name: string; testMatch?: RegExp; testIgnore?: RegExp[]; dependencies?: string[]; use?: { baseURL?: string } };
type Config = { testMatch: RegExp; use: { baseURL: string }; projects: Project[]; webServer: { url: string; command: string; env: Record<string, string> }[] };

const dir = resolve(import.meta.dirname, "..");
const files = readdirSync(dir).filter((f) => f.endsWith(".e2e.ts") && f !== "auth.setup.e2e.ts");
const workflow = readFileSync(resolve(dir, "../.github/workflows/ci.yml"), "utf8");

async function configFor(group: string): Promise<Config> {
    vi.resetModules();
    vi.stubEnv("E2E_GROUP", group);
    return (await import("../../playwright.config")).default as unknown as Config;
}
const runs = (c: Config, file: string) => c.projects.filter((p) => (p.testMatch ?? c.testMatch).test(resolve(dir, file)) && !p.testIgnore?.some((r) => r.test(resolve(dir, file)))).map((p) => p.name);

afterEach(() => vi.unstubAllEnvs());

describe("browser test groups", () => {
    it("run every test file exactly once, in the same project as a complete run", async () => {
        const whole = await configFor("");
        const parts = [];
        for (const group of GROUPS) parts.push(await configFor(group));
        for (const file of [...files, "a-file-added-later.e2e.ts"]) {
            expect(runs(whole, file), file).toHaveLength(1);
            expect(parts.flatMap((c) => runs(c, file)), file).toEqual(runs(whole, file));
        }
    });

    it("start the servers their tests use, and wait for no server they don't start", async () => {
        for (const group of GROUPS) {
            const c = await configFor(group);
            const urls = c.webServer.map((s) => new URL(s.url).origin);
            for (const p of c.projects) expect(urls, `${group}: ${p.name}`).toContain(p.use?.baseURL ?? c.use.baseURL);
            for (const s of c.webServer) {
                const needs = [s.command.match(/until curl .*?(http:\/\/127\.0\.0\.1:\d+)/)?.[1], s.env.E2E_BACKEND_URL].filter((u) => u !== undefined);
                for (const url of needs) expect(urls, `${group}: ${s.url}`).toContain(url);
            }
            for (const p of c.projects) for (const d of p.dependencies ?? []) expect(c.projects.map((x) => x.name)).toContain(d);
        }
    });

    it("keep the tests that open the plans page after the one that sets the plan configuration", async () => {
        const c = await configFor("super-admin");
        for (const file of ["monetization.e2e.ts", "notices.e2e.ts", "page-loading.e2e.ts"]) expect(runs(c, file), file).toEqual(["smoke"]);
    });

    it("refuse an unknown name instead of running nothing", async () => {
        await expect(configFor("no-such-group")).rejects.toThrow(/no-such-group/);
    });
});

describe("the workflow", () => {
    it("runs exactly these groups", () => {
        expect(workflow.match(/^ +group: \[(.+)\]$/m)?.[1].split(", ")).toEqual([...GROUPS]);
    });

    it("keeps the names of the three checks that GitHub requires before a merge", () => {
        for (const name of ["Lint, build and test (Node 22)", "E2E smoke (Playwright)", "Secret scan (gitleaks, full history)"]) expect(workflow.split(`\n    name: ${name}\n`), name).toHaveLength(2);
    });

    it("passes the browser check only if every group passed, also when a group was cancelled or skipped", () => {
        const job = workflow.split("\n  e2e-smoke:\n")[1].split(/\n {2}\S/)[0];
        expect(job).toContain("needs: e2e-group");
        expect(job).toContain("if: always()");
        expect(job).toContain("RESULT: ${{ needs.e2e-group.result }}");
        expect(job).toContain('[ "$RESULT" = "success" ]');
    });

    it("gets Maven before the tests, from the cache or with up to five tries", () => {
        const job = workflow.split("\n  e2e-group:\n")[1].split(/\n {2}\S/)[0];
        const at = ["path: ~/.m2/wrapper", "for try in 1 2 3 4 5", "run: npm run e2e"].map((text) => job.indexOf(text));
        expect(at).not.toContain(-1);
        expect(at).toEqual([...at].sort((a, b) => a - b));
        expect(job).toContain("hashFiles('backend/.mvn/wrapper/maven-wrapper.properties')");
    });

    it("cancels an older run only within the same pull request", () => {
        expect(workflow).toContain("group: ci-${{ github.event.pull_request.number || github.run_id }}");
        expect(workflow).toContain("cancel-in-progress: ${{ github.event_name == 'pull_request' }}");
    });
});
