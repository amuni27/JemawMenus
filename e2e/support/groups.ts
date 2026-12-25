/**
 * CI runs the browser tests in these groups, each on its own machine with its own backend (E2E_GROUP). Without E2E_GROUP
 * everything runs together. A new test file runs in "other" unless it is listed here; groups.test.ts checks that none is lost.
 */
export const GROUPS = ["super-admin", "scrolling", "own-backends", "other"] as const;
export type Group = (typeof GROUPS)[number];

/** Tests with their own backend: J24, J41 (AGF-S2-41), J25, J26, then J33 (AGF F4) */
export const ADS = /(^|\/)((restaurant-)?ads|menu-palettes|self-service|subscribe-checkout)\.e2e\.ts$/;
/** J28 (AGF FE-2), then J29 (AGF FE-4) */
export const ONBOARDING = /(^|\/)(onboarding|publishing-gate-signoff)\.e2e\.ts$/;

/** They share the plan configuration. "notices" and "page-loading" open the plans page, which exists only once "monetization" has set it. */
const SUPER_ADMIN = /(^|\/)(super-admin[\w-]*|exceptions|grandfathering|monetization|notices|page-loading|plan-prices|plan-requests|publishing-gate|subscriptions|trials)\.e2e\.ts$/;
/** Slow because they wait for scrolling to end */
const SCROLLING = /(^|\/)(active-category|bilingual|category-specials|category-tabs|guest-menu-top)\.e2e\.ts$/;

/** The group to run, or undefined for all tests */
export function chosenGroup(name = process.env.E2E_GROUP): Group | undefined {
    if (!name) return undefined;
    const group = GROUPS.find((g) => g === name);
    if (!group) throw new Error(`Unknown E2E_GROUP "${name}". Use one of: ${GROUPS.join(", ")}`);
    return group;
}

/** Which files the "smoke" project runs in a group */
export function smokeFiles(group: Group | undefined) {
    const others = [/auth\.setup\.e2e\.ts$/, ADS, ONBOARDING];
    if (group === "super-admin") return { testMatch: SUPER_ADMIN, testIgnore: others };
    if (group === "scrolling") return { testMatch: SCROLLING, testIgnore: others };
    return { testIgnore: group === "other" ? [...others, SUPER_ADMIN, SCROLLING] : others };
}
