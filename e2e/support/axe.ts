import { AxeBuilder } from "@axe-core/playwright";
import type { Page } from "@playwright/test";

const QUIET_FRAMES = 6; // a fade can start a few frames after a scroll or a closing dialog
const MAX_WAIT_MS = 3_000; // then check anyway: the check itself is never skipped

/** An axe builder for the page once its CSS transitions have finished, so colors are the ones people see. */
export async function settledAxe(page: Page): Promise<AxeBuilder> {
    await page.evaluate(async ({ quietFrames, maxWait }) => {
        const start = performance.now();
        let quiet = 0;
        while (quiet < quietFrames && performance.now() - start < maxWait) {
            await new Promise((resolve) => requestAnimationFrame(resolve));
            const fading = document.getAnimations().some((a) => a instanceof CSSTransition && a.playState === "running");
            quiet = fading ? 0 : quiet + 1;
        }
    }, { quietFrames: QUIET_FRAMES, maxWait: MAX_WAIT_MS });
    return new AxeBuilder({ page });
}
