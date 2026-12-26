# E2E smoke suite (AGF-S2-28)

Fourteen owner → guest journeys in Chromium against the **real backend in its demo profile** (in-memory data, seeded
restaurant "Abol Demo Café" and owner `owner@demo.agafari.test`). It complements the unit and integration tests; it
does not replace real-device or screen-reader checks (S2-27) or production verification.

| Journey | What it protects |
|---|---|
| J1 | Owner sign-in (wrong password stays on login) and sign-out |
| J2 | Create a menu (starts Unpublished), a category and an item |
| J3 | Unpublished menus stay hidden from guests; the owner preview shows them |
| J4 | Published menus reach guests: listed, searchable, item detail |
| J5 | Sold out is shown to guests; "Mark all available" brings items back |
| J6 | Unpublishing hides the menu again; old item links show the friendly not-found; a guest who still had the menu open gets the same message, and the dish is gone after "Back to the menu" (AGF-S2-44) |
| J7 | The QR page shows the configured guest address, and it opens the guest menu |
| J8 | Signed-out admin pages go to login; unknown pages and restaurants show friendly screens |
| J9 | Guest accessibility: axe scan at 375 / 1280 px, waiter dialog focus, keyboard, reflow and zoom (S2-27) |
| J10 | Share previews: crawler tags, redirect to the guest menu, 404 for unknown restaurants (S2-21) |
| J11 | Location by country (S2-12 + CR1): Ethiopian link → "Get Directions", replace but not remove; registration at 375 px (Ethiopia link only, switch to US fields) and desktop (US address, add/remove link); S2-26: US time zone pre-selected from the state, guest "open now" in New York time (fixed clock, winter and summer), also after midnight (AGF-S2-39) |
| J12 | Account page on phones (AGF-S2-35, Defect F2): no sideways scroll at 375/320 px (phone emulation), Edit buttons and Copy link on-screen, profile editor inside the screen; desktop keeps two columns |
| J13 | Bilingual menu (AGF-S2-23): owner adds a dish with an Amharic name; guest at 375 px switches to አማርኛ (field-by-field fallback), choice kept after reload, Amharic search, dish detail in Amharic |
| J14 | Specials (AGF-S2-25): owner adds a special on the Specials page; guest at 375 px sees the Specials section, struck regular price and badge (axe clean); paused → regular price |
| J15 | Category specials (AGF-S2-36): owner adds a 20% Mains category special and a dish special on Beef Tibs; guest at 375 px sees the discounted price, heading badge and one Specials line, the dish special wins (never stacked), axe clean; paused → regular prices |
| J16 | Menu views (AGF-S2-24): a guest opening the menu raises today's count on the owner dashboard; the guest menu footer's "Privacy" link opens the menu-views notice (Escape closes) |
| J17 | Email verification (AGF-S2-22, gate on for the suite backend): a new owner signs in, a draft can't be published, the demo-outbox link verifies the email, then publishing works |
| J18 | Super Admin console (AGF E4-M1): the bootstrapped admin (random per run) signs in at `/super-admin/login`, sees its own sign-in in the audit log, signs out (admin token cleared); an owner token gets 403 on `/api/admin/me` and stays untouched; axe clean at 375 px |
| J19 | Monetization configuration (AGF E4-M2): the admin saves Setting 2 (Models 2 and 4), then Setting 1, each after a confirmation showing old and new; versions appear in the history and `MONETIZATION_CONFIG_CHANGED` in the audit log; Setting 2 needs at least one model; owner tokens get 403 on read and change; axe clean at 375 px |
| J20 | Subscriptions (AGF E4-M3): the admin enables Model 4, records a manual Model 4 subscription for the demo restaurant ("Manual record, no payment verified"), switches to Setting 1 and sees it flagged "Outside current configuration" but unchanged, ends it and finds it in the history; audit shows `SUBSCRIPTION_CREATED`/`SUBSCRIPTION_UPDATED` with `source=MANUAL`; no plan-change action; owner tokens get 403; axe clean at 375 px |
| J21 | Owner plan requests (AGF E4-M4; owner plans visible in the E2E demo only): admin enables Models 2 and 4; the owner sees them on the dashboard card and Subscription & Plans page (ONB Phase 1) without prices, requests Model 4 ("a request, not a purchase"); the admin fulfils it from Plan requests (manual record, no payment verified); the owner sees "Model 4 · Active" with no change action; a second request is withdrawn; audit shows the owner and admin actions; admin/owner tokens refused on each other's plan APIs; axe clean on the plan section, dialog and console (AGF F5, register §87: paid-plan requests are made through the unchanged owner API, since the page shows "Payment not available yet" instead of a paid Request) |
| J22 | Trials (AGF E4-M5; trials and owner plans on in the E2E demo only): admin sets Setting 1; a new restaurant registered through the API gets a 30-day trial; the owner sees "Free trial: 30 days left" on the dashboard and Subscription & Plans page (ONB Phase 1); the admin extends the trial (owner sees the new days left), then converts it to a manual Model 1 record ("no payment verified"); owner sees "Model 1 · Active"; the trial stays in the history; audit shows TRIAL_STARTED/EXTENDED/CONVERTED; axe clean. Expiry is covered by backend tests with a controlled clock |
| J23 | Grandfathering (AGF E4-M6; transitions on and the job every 5 s in the E2E demo only): under Setting 2 (Models 3, 4) two restaurants get Model 3 (one with a period end ~25 s away, one open-ended); the admin switches to Model 4 only and the save dialog previews the change; both are grandfathered; the open-ended one gets a transition date (not offered on the other); the owner sees "no longer offered" and the last-week warning; the job ends the first at its period end; the owner sees the ended plan, requests Model 4 and the admin fulfils it; axe clean. The transition date's own end is covered by backend tests with a controlled clock Owner plan checks use the Subscription & Plans page (ONB Phase 1). |
| J24 | Agafari ads (AGF E4-M7; runs in its own demo backend on 8082 and frontend on 5177 with entitlements and ads on, so J1–J23 keep their flags): admin sets Setting 2 (Models 2, 4); a Model 2 and a Model 4 restaurant each get a published menu; the admin creates a text-only ad (time zone shown); the Model 2 guest menu shows "Sponsored" before the categories with a new-tab sponsored link (axe clean); the Model 4 menu shows none; pausing removes it; the console shows served impressions. Images and the schedule rules are covered by backend and unit tests (no R2 in the demo) |
| J25 | Restaurant ads (AGF E4-M8; runs after J24 in the same isolated demo backend 8082 / frontend 5177, with restaurant ads also on): admin enables Models 2, 3, 4; two Model 3 restaurants, a Model 2 and a Model 4 restaurant each get a published menu; a Model 3 owner creates an ad in the owner console (restaurant time zone, preview; axe clean); each Model 3 guest menu shows only its own ad with the Model 3 privacy sentence; the Model 2 and Model 4 menus show none and a Model 2 owner gets 403; the Super Admin suspends with a reason (axe clean): the ad disappears, the owner sees the reason, has no Pause or Resume, and archives it. Images are covered by backend and unit tests (no R2 in the demo) |
| J26 | Self-service Free with Ads (AGF Self-Service Phase A; runs after J25 in the same isolated demo backend 8082 / frontend 5177, with owner plans and self-service also on): Setting 2 (Models 2, 3, 4) and an active Agafari ad; owner A starts Free with Ads from Subscription & Plans with the approved wording (axe clean), sees "Started by you", the Super Admin sees "Self-service (owner), no payment", and the guest menu shows the Agafari ad; owner B with a pending Ad-Free request: "Keep my request" (initial focus) changes nothing, "Withdraw request and start free" withdraws it and starts Free with Ads; paid plans can't be started (400) and a Free with Ads request points to self-service (409). Verification is operational in this demo (local outbox), so it is required (SS-2): an unverified owner gets 403 until the outbox link verifies the email (AGF F5, register §87: paid-plan requests are made through the unchanged owner API, since the page shows "Payment not available yet" instead of a paid Request) |
| J28 | Plan selection after sign-in (AGF FE-2, backend BE-5a; its own demo backend 8083 / frontend 5178 with the plan-selection cut-over in the past, so every restaurant there is new, and owner plans, trials and self-service on): Setting 1, a new owner lands on Subscription & Plans with the first-time banner and the trial offer (verification guidance, nothing activated, axe clean), continues to Menus (reminder shown; a draft menu can be created), verifies, starts the trial, and later sign-ins land on Menus without a reminder. Setting 2: the reminder can be dismissed for the session; Free with Ads, or a paid plan request (nothing activated), ends the step. A return page (`next`) wins over the plan step. J1–J27 keep the cut-over unset: existing navigation unchanged (AGF F5, register §87: paid-plan requests are made through the unchanged owner API, since the page shows "Payment not available yet" instead of a paid Request) |
| J29 | Publishing gate dry run and sign-off (AGF FE-4, backend BE-6; runs after J28 in the onboarding backend 8083 / frontend 5178, where the cut-over is configured): the Super Admin opens Publishing gate (ET), sees the backend's counts with the gate read-only "Off" and no blockers, opens Blocked, Published menus without a plan and Needs review, downloads the CSV (file name and header), opens the sign-off dialog (Cancel focused, axe clean, Escape returns focus), confirms and signs off; the facts show the valid sign-off, the gate stays Off, and the Audit log shows PUBLISH_DRY_RUN_SIGNED_OFF. A 375 px axe check of the page |
| J29b | On the main demo backend (8081, no cut-over) the Publishing gate page shows the "Cut-over date not configured" blocker and the sign-off is disabled |
| J30 | Brand button contrast (AGF D-8, register §61): signed in as the demo owner, axe `color-contrast` is clean on the Menus page ("Create Menu") and on the create-menu form, whose shared primary Button ("Save Menu", the same component as FE-3's unpublish "Unpublish") renders brand-dark `#E11D48`; at 1280 and 375 px |
| J33 | Stripe Checkout while billing is off (AGF F4, register §84 D6; ads project after J26, real backend, no stubs): the real plan view has no `prices` and no `checkoutAvailable`, `POST /api/billing/checkouts` answers 404, the Ad-Free card shows the non-interactive "Payment not available yet" (no button or link, described by the card, axe clean) beside "Start free", with no "Request" or "Subscribe" (AGF F5), and `/billing/return` and `/billing/cancelled` show "We couldn't find a payment started in this browser…" with a link back to Subscription & Plans at 1280 and 375 px (axe clean, no horizontal scroll); signed out they send the visitor to login. Checkout flows themselves are Vitest-covered. AGF SA-P1: the card also says "Price not available" (no price shown or invented) |
| J34 | Super Admin plan prices (AGF SA-P1, register §88; smoke project, real backend, no stubs): the Super Admin adds a Model 3 US monthly version (currency USD from the market, a per-run synthetic amount, a synthetic Stripe price ID); it starts "Not active" (axe clean); "Activate" needs a confirmation that says it charges no one, then the version is "In effect"; `GET /api/admin/prices` agrees; the owner's plan view still has no `prices` while the market's price display is off |
| J35 | Super Admin exceptions (AGF EX-F, register §91; smoke project, real backend, no stubs): with billing off no exception can exist, so the summary API is all zeros, the list is empty, the "Exceptions" nav link has no badge, the page shows "No exceptions to review." (and "No exceptions." for All), axe clean with no horizontal scroll at 1280 and 375 px; an owner token gets 403 on the list and summary; an unknown exception's history is 404. Populated states and actions are covered by the backend and Vitest suites |
| J36 | Guest menu opens at the top (AGF-S2-37; smoke project, real backend, no stubs): with a second published menu added by the owner, a guest at 375 px (phone) and 1280 px opens the menu and the page never scrolls by itself, with the restaurant information fully in view; choosing the other menu scrolls to the start of its list. The added menu is deleted at the end |
| J37 | Category tabs land on the right category (AGF-S2-38; smoke project, real backend, no stubs): at 375, 768 and 1280 px, a guest taps every category of two menus; each title shows below the category bar and the tapped tab stays highlighted, also for a short last category; scrolling by hand moves the highlight; choosing another menu shows the start of its list. The added menu is deleted at the end |
| J38 | Business hours past midnight (AGF-S2-39; smoke project, real backend, no stubs): a new owner registers Friday and Saturday 18:00–02:00 and guests (fixed clock, a device in another time zone) see the right status on both sides of midnight; registration starts blank, explains each problem under its day and sends nothing until corrected; settings: overlap corrected, same hours on reopening, and hours that can't be loaded (browser offline) can't be overwritten; at 375 px the Hours step works with the keyboard alone and both forms fit (axe clean). Known limit, a pre-release review item: the US autumn clock change (D7), covered by `openingHours.test.ts` |
| J39 | Page loading (AGF-S2-40): guests get the menu and a dish's own link from one script file at 320, 375, 768, 1024 and 1440 px without sideways scrolling; the guest page's code and styles stay within 135 KB compressed; public, owner and Super Admin pages open from their own address (owner pages also after a reload) |
| J40 | Guest menu width with a Chef's Pick on special (smoke project, real backend, no stubs): with one special at 320 px, then two specials and a category offer at 320, 375, 768, 1024 and 1440 px, the page is exactly as wide as the screen; on phones the Chef's Picks and Specials rows still scroll sideways to the last dish (wheel input; finger swipes need a real phone); the menu picker and waiter list open fully on screen, and category tabs and offers work (axe clean). The specials are deleted at the end |
| J41 | Menu palettes (AGF-S2-41; ads project after J24, the only demo backend with palettes on; real backend, no stubs): the owner opens the choice from the account page, tries Berbere by keyboard on their own menu (guests still see Classic), is asked before leaving, publishes, can't overwrite another tab's choice, and restores Agafari Classic; then all six palettes on the menu and a dish at 320, 375, 768, 1024 and 1440 px: exact colors, axe WCAG A/AA, unchanged special, sold-out, allergen and open colors, no sideways scrolling; Amharic, focus outlines, filters, search and the guest's list in a preset; the page of a dish that isn't on the menu in all six (AGF-S2-45) |
| J42 | Menu palettes off, the default (smoke project): no color choice for owners, publishing refused, no palette in the guest response; a dish that isn't on the menu is shown in Classic's green, an unknown restaurant in the Agafari rose (AGF-S2-46) |
| J43 | Highlighted category while scrolling (AGF-S2-42; smoke project, real backend, no stubs): at 320, 375, 390, 768 and 1440 px, every category is highlighted once and in order while a guest scrolls down and up, also the short last ones; the last at the end of the page and All at the top, also after a jump; a tapped tab stays until the guest scrolls; also with an allergen excluded; the highlighted tab stays visible in its row and the page never scrolls sideways |
| J44 | Guest header (AGF-S2-43; smoke project, real backend, no stubs): at 320, 375, 390 and 768 px the logo, name and the only order-list button stay on screen with the category tabs directly under them (at most 116 px together), on the menu and a dish page, while the rest of the header scrolls away; a tapped title or a control reached by keyboard (English and Amharic) is never covered; long names take two lines at most; at 1440 px the whole header stays; Classic keeps its white header. The palettes' header color is part of J41 |
| J45 | Landing page (AGF-S2-47; smoke project, real backend, no stubs): from 320 to 1920 px no sideways scrolling, cut text or distorted picture; no axe findings on a phone and a computer; tab order, questions, Get started and Log in by keyboard and click; guests opening a menu download none of its files |
| J46 | Login and registration design (AGF-S2-48; smoke project, real backend, no stubs; registers nothing): login, every registration step, password and email pages from 320 to 1920 px without cut fields; no axe findings; keyboard, focus on each new step's heading, links to and from the landing page, no flag pictures from other sites; guests opening a menu download none of its files |
| J47 | Owner sidebar (AGF-S2-49; smoke project, real backend, no stubs): on Dashboard, Menus, menu editor, QR Code, Specials and Account the sidebar stays in place while the page scrolls, from 1920 × 1080 down to a short window and 200% zoom; it scrolls alone only when taller than the window; every control reachable by mouse and keyboard; no axe findings; the phone menu opens and closes as before |
| J48 | Super Admin frame (AGF-S2-50; smoke project, real backend, no stubs): every link opens its page and is marked; the sidebar stays in place and scrolls alone only in a short window; below 1024 px the menu opens, closes and returns the focus; no sideways scrolling from the frame; the sign-in page at eight widths; keyboard and axe |
| J49 | Super Admin Overview (AGF-S2-51; smoke project, real backend, no stubs): figures match the API, the page only reads, a chart read by keyboard and as a table, six widths, axe. J24 also checks an ad's delivery report |
| J50 | Subscriptions, Plan requests and Monetization (AGF-S2-52; smoke project, real backend, no stubs): a manual subscription without an end date appears under "End dates to review" and on the Overview; details beside the list or in its place, Back and focus; request tabs; plan counts match the API; five widths, axe |
| J51 | Prices, Exceptions and the two ad pages (AGF-S2-53; smoke project, real backend, no stubs): the price dialog (errors keep the input, Enter submits, focus returns), figures and tabs match the API, five widths, axe. Populated exceptions: unit tests |
| J53 | Menus page (AGF-S2-56; smoke project, real backend, no stubs; changes only menus it creates): from 320 to 1440 px and at 200% zoom nothing scrolls sideways or is cut off, with very long names, "More" and the windows open; live menus first, newest first; the Delete windows for menu, category and dish and the Duplicate window start on the right control, keep Tab inside and give the focus back; no axe findings. Loading and empty: unit tests |
| J57 | QR Code page (AGF-S2-60; smoke project, real backend, no stubs): from 320 to 1920 px and at 200% zoom nothing scrolls sideways or is cut off, also with a long restaurant name, and the code keeps 200 px and a white margin of four modules; keyboard, copied address and accessibility check; the downloaded PNG and SVG hold the code on the page inside a white border of four modules; the table tent prints on one sheet with the fold in the middle for 28 combinations of names and logos |
| J58 | Specials page (AGF-S2-61; smoke project, real backend, no stubs; changes only the menus it creates): running, hidden, scheduled, never running, paused, ended and private specials are told apart; from 320 to 1920 px and at 200% zoom nothing scrolls sideways, sticks out or is too small to touch, also with long names and both windows open; axe on the list, its menu and its windows; adding, pausing, resuming, editing and deleting with the keyboard only, where the focus goes, and that Escape or a click beside a window keeps what was entered |

## Run locally

Prerequisites: Node 22+, JDK 21, and the backend repository checked out next to this one
(`../jemaw-menu-backend-spring`), or set `E2E_BACKEND_DIR` to its path. Install the browser once:

```bash
npx playwright install chromium
```

```bash
npm run e2e
```

The suite builds the frontend in `e2e` mode and serves it on **5176**, starts the backend on **8081**, runs the
journeys and stops both. It never uses the demo ports (5175 / 8080). The preview server forwards `/api` and `/venue`
to the backend, so the browser stays same-origin and the backend needs no CORS change.

- Secrets (owner password, JWT and reset secrets) are **random per run** and only passed through the environment.
- Optional: `E2E_BROWSER_CHANNEL=chrome` uses an installed Chrome instead of the downloaded Chromium.
- After a failure: `npm run e2e:report` opens the HTML report (screenshots of failed steps). No traces or videos are
  recorded, because they would capture typed values.

## In CI

Frontend CI runs the suite in four groups, each on its own machine (`E2E group (…)`). `support/groups.ts` defines them:

| Group | Tests |
|---|---|
| `super-admin` | Super Admin pages, plans and prices, plus the two that need a plan configuration (J32, J39) |
| `scrolling` | Guest menu tests that wait for scrolling to end, and two short bilingual and specials journeys |
| `own-backends` | Tests with their own backend (8082 and 8083) |
| `other` | Everything else, including any new file |

`E2E smoke (Playwright)` is the check GitHub requires; it passes only if all four groups pass. Without `E2E_GROUP`, `npm run e2e`
runs everything. To run one group locally:

```bash
E2E_GROUP=scrolling npm run e2e
```

Each group checks out the backend: pull requests use the branch named like their base, normally `develop`; manual runs use the
**same-named branch** if it exists, otherwise `develop`. The log prints the branch and commit under test. If a story needs an
unmerged backend branch, merge the backend first or start the workflow by hand.
One retry is allowed in CI; a retried test is marked in the report. On failure the group's report and screenshots are
uploaded as the `e2e-report-<group>` artifact (kept 7 days).

## Adding a journey

- Keep it a smoke path: few steps, high value. Edge cases belong in unit or integration tests.
- Use roles, labels and visible text, as the unit tests do. Never stub network calls (a unit test enforces this).
- Owner steps use `test.use({ storageState: AUTH_FILE })`; guest steps use `guestPage(browser)` (signed out).
- Start accessibility checks with `await settledAxe(page)` (`support/axe.ts`), which waits for color fades to finish (a
  unit test enforces this).
- Give anything you create a `uniqueName(...)`, so runs never depend on each other.
- A new file runs in the group `other`. If it changes or needs the plan configuration, add it to `super-admin` in `support/groups.ts`.
