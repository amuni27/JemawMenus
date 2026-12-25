import { defineConfig, devices, type PlaywrightTestConfig } from "@playwright/test";
import { resolve } from "node:path";
import { randomSecret } from "./e2e/support/runEnv.mjs";
import { ADS, ONBOARDING, chosenGroup, smokeFiles } from "./e2e/support/groups";

// AGF-S2-28: owner → guest smoke suite against the real backend in its demo profile (in-memory data, seeded owner).
// The suite starts its own backend (8081) and production-build frontend (5176), never the PO demo (8080 / 5175).
// Secrets are random per run and travel only through the environment (workers inherit it, so they stay the same).

process.env.E2E_OWNER_PASSWORD ||= randomSecret(24);
process.env.E2E_JWT_SECRET ||= randomSecret(64);
process.env.E2E_RESET_SECRET ||= randomSecret(64);
process.env.E2E_VERIFY_SECRET ||= randomSecret(64); // AGF-S2-22
// AGF E4-M1: the first Super Admin for J18, random per run (never committed)
process.env.E2E_ADMIN_EMAIL ||= `root-${randomSecret(8).toLowerCase().replace(/[^a-z0-9]/g, "x")}@admin.agafari.test`;
process.env.E2E_ADMIN_PASSWORD ||= `Aa1!${randomSecret(24)}`;

const BACKEND_PORT = 8081;
const FRONTEND = "http://127.0.0.1:5176";
// AGF E4-M7: J24 runs against its own demo backend and frontend with entitlements and Agafari ads on, so J1–J23 keep their
// flags (J20 checks that monetization stays inactive). AGF E4-M8: J25 (restaurant ads) runs there too, after J24, with
// restaurant ads also on. AGF Self-Service Phase A: J26 runs there last, with owner plans and self-service also on.
// Local in-memory demo only.
const ADS_BACKEND_PORT = 8082;
const ADS_FRONTEND = "http://127.0.0.1:5177";
// AGF FE-2 J28: plan selection after sign-in runs against its own demo backend and frontend with the BE-5a cut-over set in
// the past (every restaurant there is new), so J1–J27 keep it unset and prove that existing navigation is unchanged.
const ONBOARDING_BACKEND_PORT = 8083;
const ONBOARDING_FRONTEND = "http://127.0.0.1:5178";
const backendDir = resolve(process.env.E2E_BACKEND_DIR ?? "../jemaw-menu-backend-spring");
const CI = !!process.env.CI;
const group = chosenGroup();
const mainBackend = group !== "own-backends"; // whether this run needs the backend on 8081
const ownBackends = !group || group === "own-backends"; // whether it needs those on 8082 and 8083
type Server = Extract<PlaywrightTestConfig["webServer"], { command: string }>;
const only = <T,>(wanted: boolean, items: T[]) => wanted ? items : [];

export default defineConfig({
    testDir: "./e2e",
    testMatch: /.*\.e2e\.ts$/,
    fullyParallel: false,
    workers: 1, // one shared in-memory backend; journeys are independent but run one after another
    forbidOnly: CI,
    retries: CI ? 1 : 0,
    timeout: 60_000,
    expect: { timeout: 10_000 },
    reporter: CI ? [["list"], ["html", { open: "never" }]] : [["list"], ["html", { open: "never" }]],
    use: {
        baseURL: FRONTEND,
        // No traces or videos: they would record typed values such as the owner password (D-S2-28-8)
        trace: "off",
        video: "off",
        screenshot: "only-on-failure",
    },
    projects: [
        ...only(mainBackend, [{ name: "setup", testMatch: /auth\.setup\.e2e\.ts$/ },
        {
            name: "smoke",
            ...smokeFiles(group),
            dependencies: ["setup"],
            use: { ...devices["Desktop Chrome"], channel: process.env.E2E_BROWSER_CHANNEL || undefined },
        }]),
        ...only(ownBackends, [{
            name: "ads",
            testMatch: ADS,
            use: { ...devices["Desktop Chrome"], channel: process.env.E2E_BROWSER_CHANNEL || undefined, baseURL: ADS_FRONTEND },
        },
        {
            name: "onboarding",
            testMatch: ONBOARDING,
            use: { ...devices["Desktop Chrome"], channel: process.env.E2E_BROWSER_CHANNEL || undefined, baseURL: ONBOARDING_FRONTEND },
        }]),
    ],
    webServer: [
        ...only<Server>(mainBackend, [{
            name: "backend (demo profile)",
            cwd: backendDir,
            // Run from an empty working directory so a developer's application-local.yml is never imported
            command: `mkdir -p target/e2e-run && sh ./mvnw -q -B -Pdemo spring-boot:run -Dspring-boot.run.profiles=demo "-Dspring-boot.run.arguments=--server.port=${BACKEND_PORT}" -Dspring-boot.run.workingDirectory=target/e2e-run`,
            url: `http://127.0.0.1:${BACKEND_PORT}/venue/00000000-0000-4000-8000-0000000000b1/menu`,
            timeout: 300_000,
            reuseExistingServer: !CI,
            stdout: "ignore",
            stderr: "pipe",
            env: {
                APP_JWT_SECRET: process.env.E2E_JWT_SECRET,
                APP_PASSWORD_RESET_SECRET: process.env.E2E_RESET_SECRET,
                // AGF-S2-22: verification works through the demo outbox, and the publish gate is on for J17
                APP_EMAIL_VERIFICATION_SECRET: process.env.E2E_VERIFY_SECRET,
                APP_EMAIL_VERIFICATION_LINK_BASE_URL: `${FRONTEND}/auth/verify-email`,
                APP_EMAIL_VERIFICATION_ENFORCE: "true",
                // AGF E4-M1: bootstrap the first Super Admin (the demo profile authorizes it; values random per run)
                APP_ADMIN_BOOTSTRAP_EMAIL: process.env.E2E_ADMIN_EMAIL,
                APP_ADMIN_BOOTSTRAP_PASSWORD: process.env.E2E_ADMIN_PASSWORD,
                APP_MONETIZATION_OWNER_PLANS_VISIBLE: "true", // AGF E4-M4: on for the local in-memory E2E demo (J21 needs it, J1–J17 prove no regression); default false everywhere else
                APP_MONETIZATION_TRIALS_ENABLED: "true", // AGF E4-M5: on for the local in-memory E2E demo (J22 needs it); default false everywhere else
                APP_MONETIZATION_TRANSITIONS_ENABLED: "true", // AGF E4-M6: on for the local in-memory E2E demo (J23 needs it); default false everywhere else
                APP_MONETIZATION_TRIAL_EXPIRY_CRON: "*/5 * * * * *", // AGF E4-M6: the daily job every 5 s in the demo, so J23 sees an end within seconds
                DEMO_OWNER_PASSWORD: process.env.E2E_OWNER_PASSWORD,
                // AGF-S2-21: share pages redirect to the frontend under test
                APP_PUBLIC_MENU_BASE_URL: FRONTEND,
            },
        },
        {
            name: "frontend (production build)",
            command: "npx vite build --mode e2e --outDir dist-e2e && npx vite preview --mode e2e --outDir dist-e2e --host 127.0.0.1 --port 5176 --strictPort",
            url: FRONTEND,
            timeout: 180_000,
            reuseExistingServer: !CI,
            stdout: "ignore",
            stderr: "pipe",
            env: {
                // Same-origin: the preview server proxies /api and /venue to the backend (vite.config.ts, e2e mode)
                VITE_API_BASE_URL: FRONTEND,
                VITE_PUBLIC_MENU_BASE_URL: FRONTEND,
                E2E_BACKEND_URL: `http://127.0.0.1:${BACKEND_PORT}`,
            },
        }]),
        ...only<Server>(ownBackends, [{
            // AGF E4-M7: started once the first backend answers (it has compiled), so the two Maven runs never compile at once
            name: "backend for J24 (demo profile, ads on)",
            cwd: backendDir,
            command: `${mainBackend ? `until curl -sf -o /dev/null http://127.0.0.1:${BACKEND_PORT}/venue/00000000-0000-4000-8000-0000000000b1/menu; do sleep 2; done; ` : ""}mkdir -p target/e2e-run-ads && sh ./mvnw -q -B -Pdemo spring-boot:run -Dspring-boot.run.profiles=demo "-Dspring-boot.run.arguments=--server.port=${ADS_BACKEND_PORT}" -Dspring-boot.run.workingDirectory=target/e2e-run-ads`,
            url: `http://127.0.0.1:${ADS_BACKEND_PORT}/venue/00000000-0000-4000-8000-0000000000b1/menu`,
            timeout: 400_000,
            reuseExistingServer: !CI,
            stdout: "ignore",
            stderr: "pipe",
            env: {
                APP_JWT_SECRET: process.env.E2E_JWT_SECRET,
                APP_PASSWORD_RESET_SECRET: process.env.E2E_RESET_SECRET,
                APP_EMAIL_VERIFICATION_SECRET: process.env.E2E_VERIFY_SECRET,
                APP_ADMIN_BOOTSTRAP_EMAIL: process.env.E2E_ADMIN_EMAIL,
                APP_ADMIN_BOOTSTRAP_PASSWORD: process.env.E2E_ADMIN_PASSWORD,
                APP_MONETIZATION_ENTITLEMENTS_ENABLED: "true", // AGF E4-M7: on only in this J24 demo backend
                APP_MONETIZATION_AGAFARI_ADS_ENABLED: "true", // AGF E4-M7: on only in this J24 demo backend; default false everywhere else
                APP_RATELIMIT_REGISTERPERIP_LIMIT: "30", // the ads journeys register 10 restaurants, the default hourly limit, so a retry would fail the later ones
                APP_MONETIZATION_RESTAURANT_ADS_ENABLED: "true", // AGF E4-M8: on only in this demo backend (J25); default false everywhere else
                APP_MENU_PALETTES_ENABLED: "true", // AGF-S2-41: on only in this demo backend (J41); default false everywhere else
                APP_MONETIZATION_OWNER_PLANS_VISIBLE: "true", // AGF Self-Service Phase A (J26): owner plans in this demo backend
                APP_MONETIZATION_SELF_SERVICE_ENABLED: "true", // AGF Self-Service Phase A: on only in this demo backend (J26); default false everywhere else
                DEMO_OWNER_PASSWORD: process.env.E2E_OWNER_PASSWORD,
                APP_PUBLIC_MENU_BASE_URL: ADS_FRONTEND,
            },
        },
        {
            name: "frontend for J24 (production build)",
            command: "npx vite build --mode e2e --outDir dist-e2e-ads && npx vite preview --mode e2e --outDir dist-e2e-ads --host 127.0.0.1 --port 5177 --strictPort",
            url: ADS_FRONTEND,
            timeout: 180_000,
            reuseExistingServer: !CI,
            stdout: "ignore",
            stderr: "pipe",
            env: {
                VITE_API_BASE_URL: ADS_FRONTEND,
                VITE_PUBLIC_MENU_BASE_URL: ADS_FRONTEND,
                E2E_BACKEND_URL: `http://127.0.0.1:${ADS_BACKEND_PORT}`,
            },
        },
        {
            // AGF FE-2 J28: started once the J24 backend answers, so no two Maven runs compile at once
            name: "backend for J28 (demo profile, plan selection)",
            cwd: backendDir,
            command: `until curl -sf -o /dev/null http://127.0.0.1:${ADS_BACKEND_PORT}/venue/00000000-0000-4000-8000-0000000000b1/menu; do sleep 2; done; mkdir -p target/e2e-run-onboarding && sh ./mvnw -q -B -Pdemo spring-boot:run -Dspring-boot.run.profiles=demo "-Dspring-boot.run.arguments=--server.port=${ONBOARDING_BACKEND_PORT}" -Dspring-boot.run.workingDirectory=target/e2e-run-onboarding`,
            url: `http://127.0.0.1:${ONBOARDING_BACKEND_PORT}/venue/00000000-0000-4000-8000-0000000000b1/menu`,
            timeout: 500_000,
            reuseExistingServer: !CI,
            stdout: "ignore",
            stderr: "pipe",
            env: {
                APP_JWT_SECRET: process.env.E2E_JWT_SECRET,
                APP_PASSWORD_RESET_SECRET: process.env.E2E_RESET_SECRET,
                APP_EMAIL_VERIFICATION_SECRET: process.env.E2E_VERIFY_SECRET,
                APP_EMAIL_VERIFICATION_LINK_BASE_URL: `${ONBOARDING_FRONTEND}/auth/verify-email`,
                APP_ADMIN_BOOTSTRAP_EMAIL: process.env.E2E_ADMIN_EMAIL,
                APP_ADMIN_BOOTSTRAP_PASSWORD: process.env.E2E_ADMIN_PASSWORD,
                APP_MONETIZATION_OWNER_PLANS_VISIBLE: "true",
                APP_MONETIZATION_TRIALS_ENABLED: "true",
                APP_MONETIZATION_SELF_SERVICE_ENABLED: "true",
                // AGF BE-5a: the cut-over, in the past here so every restaurant in this demo is new; empty (unset) everywhere else
                APP_MONETIZATION_PLAN_SELECTION_REQUIRED_FROM: "2020-01-01T00:00:00Z",
                DEMO_OWNER_PASSWORD: process.env.E2E_OWNER_PASSWORD,
                APP_PUBLIC_MENU_BASE_URL: ONBOARDING_FRONTEND,
            },
        },
        {
            name: "frontend for J28 (production build)",
            command: "npx vite build --mode e2e --outDir dist-e2e-onboarding && npx vite preview --mode e2e --outDir dist-e2e-onboarding --host 127.0.0.1 --port 5178 --strictPort",
            url: ONBOARDING_FRONTEND,
            timeout: 180_000,
            reuseExistingServer: !CI,
            stdout: "ignore",
            stderr: "pipe",
            env: {
                VITE_API_BASE_URL: ONBOARDING_FRONTEND,
                VITE_PUBLIC_MENU_BASE_URL: ONBOARDING_FRONTEND,
                E2E_BACKEND_URL: `http://127.0.0.1:${ONBOARDING_BACKEND_PORT}`,
            },
        }]),
    ],
});
