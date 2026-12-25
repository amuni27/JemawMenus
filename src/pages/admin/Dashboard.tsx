import { useCallback, useEffect, useRef, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { Check, CircleAlert, CircleCheck, ExternalLink, Pencil, Plus, QrCode, TriangleAlert } from "lucide-react";
import menuApi from "../../api/menuApi";
import menuViewsApi from "../../api/menuViewsApi";
import specialsApi from "../../api/specialsApi";
import categorySpecialsApi from "../../api/categorySpecialsApi";
import planApi, { type OwnerPlanView, type OwnerRenewal } from "../../api/planApi";
import { useAuth } from "../../app/context/AuthContext";
import MenuStatusBadge from "../../components/menu/MenuStatusBadge";
import PlanCard from "../../components/plan/PlanCard";
import SoldOutDishes, { type SoldOut } from "../../components/dashboard/SoldOutDishes";
import ViewsPart from "../../components/dashboard/ViewsPart";
import { Bones, Box, Failed, Sr } from "../../components/dashboard/parts";
import { dishes, many, specialAlerts, specialTime, viewStats, visible, type Alert, type CheckedMenu, type Dish, type ViewStats } from "../../components/dashboard/dashboardData";
import type { Known } from "../../components/dashboard/dishChange";
import { useNow } from "../../hooks/useNow";
import type { CategorySpecial, Special } from "../../types/special";
import { menuStatus } from "../../utils/menuStatus";
import { DEFAULT_TIME_ZONE, openingStatus } from "../../utils/openingHours";
import { publicMenuUrl } from "../../utils/publicMenuUrl";
import { trialEndDate } from "../../utils/trialDate";
import "../../components/dashboard/dashboard.css";

// AGF-S2-09, S2-24, S2-59 (Concept B+): the owner's home. What guests see and what needs attention in one panel, then how often
// the menu was opened, then menus and specials. Each part loads and fails on its own, and a failed part never reads as "all
// good". Login still lands on Menus (D4).

type OwnMenu = { id: string; name: string; active?: boolean; visibility?: string };
type Checks = Record<string, Pick<CheckedMenu, "dishes" | "categories">>;
type Specials = { dish: Special[]; category: CategorySpecial[] };
type Part<T> = T | "loading" | "failed";
const ready = <T,>(part: Part<T>): part is T => part !== "loading" && part !== "failed";
const listOf = <T,>(res: { data?: unknown }) => (Array.isArray(res.data) ? res.data : []) as T[];

/** The menu as guests see it. The owner preview uses the guest menu's own rule and doesn't count as a view. */
async function check(menuId: string): Promise<Checks[string]> {
    try {
        const { data } = await menuApi.previewMenu(menuId) as { data: { menus?: { categories?: { id: string; items?: Dish[] }[] }[] } };
        const categories = data.menus?.[0]?.categories ?? [];
        return { dishes: categories.flatMap((c) => (c.items ?? []).map(({ id, name, status }) => ({ id, name, status }))), categories: categories.map((c) => c.id) };
    } catch {
        return { dishes: null };
    }
}

const SHOWN_ALERTS = 3;
const SHOWN = 5;

export default function Dashboard() {
    const { tenantSlug = "" } = useParams<{ tenantSlug: string }>();
    const { business } = useAuth();
    const base = `/${tenantSlug}/admin`;
    const menusPath = `${base}/menus`;
    const now = useNow();

    const [menus, setMenus] = useState<Part<OwnMenu[]>>("loading");
    const [checks, setChecks] = useState<Checks>({});
    const [stock, setStock] = useState<Record<string, Known>>({}); // what the server said about a dish since the menus were loaded
    const [views, setViews] = useState<Part<ViewStats>>("loading");
    const [specials, setSpecials] = useState<Part<Specials>>("loading");
    const [plan, setPlan] = useState<OwnerPlanView | null>(null);
    const [tries, setTries] = useState({ menus: 0, views: 0, specials: 0 });

    useEffect(() => {
        let alive = true;
        (async () => {
            const own = listOf<OwnMenu>(await menuApi.listMenus());
            // Without a live menu guests see nothing; the first steps then need to know whether there are dishes to publish
            const live = own.filter((m) => menuStatus(m) === "Live");
            const asked = live.length || own.some((m) => menuStatus(m) === "Private") ? live : own;
            const answers = await Promise.all(asked.map(async (m) => [m.id, await check(m.id)] as const));
            if (!alive) return;
            setChecks(Object.fromEntries(answers));
            setStock({});
            setMenus(own);
        })().catch(() => alive && setMenus("failed"));
        return () => { alive = false; };
    }, [tries.menus]);

    useEffect(() => {
        let alive = true;
        menuViewsApi.get(tenantSlug, 90).then((res) => alive && setViews(res.data.days?.length ? viewStats(res.data.days) : "failed")).catch(() => alive && setViews("failed"));
        return () => { alive = false; };
    }, [tenantSlug, tries.views]);

    useEffect(() => {
        let alive = true;
        Promise.all([specialsApi.list(), categorySpecialsApi.list()]).then(
            ([dish, category]) => alive && setSpecials({ dish: listOf(dish), category: listOf(category) }), () => alive && setSpecials("failed"));
        return () => { alive = false; };
    }, [tries.specials]);

    useEffect(() => {
        let alive = true;
        planApi.get().then((res) => alive && setPlan(res.data), () => { /* hidden, as before */ });
        return () => { alive = false; };
    }, []);

    // "Try again" disappears with its message, so the focus goes to the page's heading
    const heading = useRef<HTMLHeadingElement>(null);
    const retry = (part: keyof typeof tries) => {
        heading.current?.focus();
        ({ menus: setMenus, views: setViews, specials: setSpecials })[part]("loading");
        setTries((t) => ({ ...t, [part]: t[part] + 1 }));
    };
    const recheck = async (menuId: string) => {
        heading.current?.focus();
        const answer = await check(menuId);
        setChecks((c) => ({ ...c, [menuId]: answer }));
    };
    const onKnown = useCallback((id: string, status: Known) => setStock((s) => ({ ...s, [id]: status })), []);

    // ---- what guests see ----
    const checked: CheckedMenu[] = (ready(menus) ? menus : []).map((m) => {
        const { dishes: list, categories } = checks[m.id] ?? {};
        return { id: m.id, name: m.name, status: menuStatus(m), categories, dishes: list && list.map((d) => ({ ...d, status: stock[d.id] ?? d.status })) };
    });
    const live = checked.filter((m) => m.status === "Live");
    const seen = live.filter((m) => visible(m).length > 0);
    const unknown = checked.filter((m) => m.dishes === null);
    const open = seen.length > 0;
    const unpublished = ready(menus) && checked.every((m) => m.status === "Unpublished");
    const waiting = menus === "loading" || (unpublished && views === "loading"); // first steps, or an owner with a history?
    const fresh = !waiting && unpublished && (ready(views) ? !views.first : checked.length === 0);
    const menusFailed = menus === "failed" || (!open && live.some((m) => m.dishes === null));

    const today = new Intl.DateTimeFormat("en-CA", { timeZone: business?.timeZone || DEFAULT_TIME_ZONE, year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
    const date = new Intl.DateTimeFormat("en-US", { timeZone: business?.timeZone || DEFAULT_TIME_ZONE, weekday: "long", month: "long", day: "numeric" }).format(now);

    // ---- what needs attention, most serious first ----
    const broken = open && ready(specials) ? specialAlerts(specials.dish, specials.category, checked) : [];
    const alerts: Alert[] = waiting ? [] : [
        ...(plan?.visible && plan.renewal ? renewalAlert(plan.renewal) : []),
        ...(open ? live.filter((m) => m.dishes && !visible(m).length).map((m): Alert => ({
            key: m.id, title: `Guests can't see ${m.name}`, text: "It is published, but none of its dishes can be seen.", action: "Open menu", about: m.name, to: `menus/${m.id}` })) : []),
        ...(menusFailed ? [] : unknown.map((m): Alert => ({ key: m.id, title: `${m.name} couldn't be checked`, text: "The numbers on this page leave it out.", action: "Try again", about: `to check ${m.name}`, retry: m.id }))),
        ...(specials === "failed" ? [{ key: "specials", title: "Specials couldn't be checked", text: "A problem with a special would not show here.", action: "Try again", about: "to check specials", retry: "specials" }] : []),
        ...broken,
    ];
    const soldOut: SoldOut[] = live.flatMap((m) => (checks[m.id]?.dishes ?? []).filter((d) => d.status === "OUT_OF_STOCK")
        .map((d) => ({ dish: { ...d, status: stock[d.id] ?? d.status }, menuId: m.id, menuName: m.name })));

    return (
        <div className="db-page">
            <div className="db-head">
                <div><h2 ref={heading} tabIndex={-1}>Dashboard</h2><p>{date}</p></div>
                {!fresh && (
                    <div className="db-acts">
                        <Link className="db-btn" to={menusPath}><Pencil aria-hidden="true" />Edit menus</Link>
                        <Link className="db-btn" to={`${base}/qrcode`}><QrCode aria-hidden="true" />QR code</Link>
                        <Link className="db-btn" to={`${menusPath}/new`}><Plus aria-hidden="true" />Create menu</Link>
                    </div>
                )}
            </div>

            {waiting ? (
                <section className="db-s db-panel" aria-label="Guest menu"><p className="db-line" role="status">Loading your dashboard…</p><Bones height={18} /></section>
            ) : (
                <section className="db-s db-panel" aria-labelledby={menusFailed ? undefined : "db-status"} aria-label={menusFailed ? "Guest menu" : undefined}>
                    {menusFailed ? <Failed title="Your menus couldn't be loaded" text="So we can't say what guests see right now, or what is sold out." onRetry={() => retry("menus")} />
                        : open ? <Visible seen={seen} opening={openingStatus({ open24_7: business?.open24_7, hours: business?.businessHours, timeZone: business?.timeZone }, now).label} guestUrl={tenantSlug ? publicMenuUrl(tenantSlug) : null} />
                        : <ComingSoon menus={checked} fresh={fresh} menusPath={menusPath} />}
                    {alerts.length + soldOut.length > 0 ? (
                        <ul className="db-todo" aria-label="Needs attention">
                            <Alerts alerts={alerts} base={base} onRetry={(what) => (what === "specials" ? retry(what) : recheck(what))} />
                            {soldOut.length > 0 && <SoldOutDishes key={tries.menus} rows={soldOut} menusPath={menusPath} onKnown={onKnown} />}
                        </ul>
                    ) : open && ready(specials) && <p className="db-none">Nothing needs attention. No dishes are sold out.</p>}
                </section>
            )}

            <div className={fresh ? "db-pair" : "db-part"}>
                {fresh && <FirstSteps menus={checked} menusPath={menusPath} />}
                <ViewsPart stats={ready(views) ? views : null} failed={views === "failed"} fresh={fresh} qrPath={`${base}/qrcode`} onRetry={() => retry("views")} />
            </div>

            {!fresh && (
                <div className={menus === "failed" ? "db-pair db-one" : "db-pair"}>
                    {waiting ? <Box title="Menus"><Bones height={150} /></Box> : ready(menus) && <Menus menus={checked} source={menus} menusPath={menusPath} />}
                    <RunningSpecials specials={specials} hidden={new Set(broken.map((a) => a.key))} unseen={!menusFailed && !open} today={today} path={`${base}/specials`} onRetry={() => retry("specials")} />
                </div>
            )}
            <PlanCard view={plan} plansHref={`${base}/plans`} />
        </div>
    );
}

function Visible({ seen, opening, guestUrl }: { seen: CheckedMenu[]; opening: string; guestUrl: string | null }) {
    const total = seen.reduce((sum, m) => sum + visible(m).length, 0);
    return (
        <div className="db-line">
            <CircleCheck aria-hidden="true" />
            <div><h3 id="db-status">Guests can see your menu</h3><p>{[`${many(seen.length, "menu")}, ${dishes(total)}`, opening.replace(" · ", ", ")].filter(Boolean).join(" · ")}</p></div>
            {guestUrl ? <a className="db-btn db-sm" href={guestUrl} target="_blank" rel="noopener noreferrer"><ExternalLink aria-hidden="true" />Open guest menu</a>
                : <span>Guest menu link unavailable</span> /* AGF-S2-20: invalid configured address → no link (fail closed) */}
        </div>
    );
}

function ComingSoon({ menus, fresh, menusPath }: { menus: CheckedMenu[]; fresh: boolean; menusPath: string }) {
    const live = menus.filter((m) => m.status === "Live"), hidden = menus.filter((m) => m.status === "Private");
    const why = live.length === 1 ? `${live[0].name} is published, but guests can see none of its dishes.`
        : live.length ? "Your menus are published, but guests can see none of their dishes."
        : hidden.length ? `${hidden.length === 1 ? `${hidden[0].name} is` : "Your published menus are"} private. Guests see only menus that are published and public.`
        : fresh ? "No menu is published yet." : "No menu is published.";
    return (
        <div className="db-line db-off">
            <TriangleAlert aria-hidden="true" />
            <div><h3 id="db-status">Guests see “Menu coming soon”</h3><p>{why}</p></div>
            {!fresh && <Link className="db-btn db-sm db-new" to={live.length === 1 ? `${menusPath}/${live[0].id}` : menusPath}>{live.length === 1 ? "Add or show dishes" : "Go to Menus"}</Link>}
        </div>
    );
}

function Alerts({ alerts, base, onRetry }: { alerts: Alert[]; base: string; onRetry: (what: string) => void }) {
    const [all, setAll] = useState(false);
    const list = useRef<HTMLLIElement>(null);
    const more = alerts.length - SHOWN_ALERTS;
    useEffect(() => { if (all) list.current?.querySelector<HTMLElement>("a, button")?.focus(); }, [all]); // the pressed button is gone
    return (
        <>
            {alerts.slice(0, all ? undefined : SHOWN_ALERTS).map((a, i) => (
                <li key={a.key} ref={i === SHOWN_ALERTS ? list : undefined} className={`db-al ${a.red ? "db-red" : ""}`}>
                    {a.red ? <CircleAlert aria-hidden="true" /> : <TriangleAlert aria-hidden="true" />}
                    <div><b>{a.title}</b><p>{a.text}</p></div>
                    {a.retry ? <button type="button" className="db-btn db-sm" onClick={() => onRetry(a.retry!)}>{a.action}{a.about && <Sr>{a.about}</Sr>}</button>
                        : <Link className="db-btn db-sm" to={`${base}/${a.to}`}>{a.action}{a.about && <Sr>{a.about}</Sr>}</Link>}
                </li>
            ))}
            {!all && more > 0 && <li className="db-al"><button type="button" className="db-link" onClick={() => setAll(true)}>Show {more} more</button></li>}
        </>
    );
}

/** AGF FE-R1: only what needs the owner; dates and wording as on Subscription & Plans */
function renewalAlert(r: OwnerRenewal): Alert[] {
    const row = { key: "plan", action: "Open plan", to: "plans", red: true };
    if (r.state === "PAST_DUE") return [{ ...row, title: "Your last payment didn't go through", text: `Update your card${r.graceUntil ? ` by ${trialEndDate(r.graceUntil, r.timeZone)}` : ""} to keep your plan.` }];
    if (r.state === "ENDED_PAYMENT_FAILED") return [{ ...row, title: "Your plan ended because the payment didn't go through", text: "Your published menus stay online. Choose a plan to continue." }];
    return [];
}

function FirstSteps({ menus, menusPath }: { menus: CheckedMenu[]; menusPath: string }) {
    const filled = menus.find((m) => visible(m).length > 0), menu = filled ?? menus[0];
    const steps = [
        { title: "Create a menu", text: "For example lunch, or everything you serve.", done: Boolean(menu), action: "Create menu", to: `${menusPath}/new` },
        { title: "Add your dishes", text: "A name and a price are enough to start.", done: Boolean(filled), action: "Add dishes", to: `${menusPath}/${menu?.id}` },
        { title: "Publish the menu", text: "Until then guests see “Menu coming soon”.", done: false, action: "Go to menu", to: `${menusPath}/${menu?.id}` },
    ];
    const next = steps.findIndex((s) => !s.done);
    return (
        <Box title="Get your menu online" extra={<p>{next} of 3 done</p>}>
            <ol className="db-steps">
                {steps.map((s, i) => (
                    <li key={s.title} className={s.done ? "db-done" : i === next ? "db-next" : undefined}>
                        <span className="db-num" aria-hidden="true">{s.done ? <Check /> : i + 1}</span>
                        <div><b>{s.title}{s.done && <Sr>(done)</Sr>}</b><p>{s.text}</p></div>
                        {i === next && <Link className="db-btn db-new" to={s.to}>{i === 0 && <Plus aria-hidden="true" />}{s.action}</Link>}
                    </li>
                ))}
            </ol>
        </Box>
    );
}

function Menus({ menus, source, menusPath }: { menus: CheckedMenu[]; source: OwnMenu[]; menusPath: string }) {
    const text = (m: CheckedMenu) => {
        if (m.status !== "Live") return m.status === "Private" ? "Hidden from guests" : "Not published";
        if (m.dishes === null) return "Couldn't be checked";
        const list = visible(m), out = list.filter((d) => d.status === "OUT_OF_STOCK").length;
        return list.length ? `${dishes(list.length)}${out ? `, ${out} sold out` : ""}` : "No dishes guests can see";
    };
    return (
        <Box title="Menus" extra={<Link className="db-link" to={menusPath}>{menus.length > SHOWN ? `All ${menus.length} menus` : "Manage menus"}</Link>}>
            {menus.length === 0 && <p className="db-soft">You have no menus yet.</p>}
            <ul className="db-rows">
                {menus.slice(0, SHOWN).map((m, i) => (
                    <li key={m.id}>
                        <div>
                            <Link className="db-name2" to={`${menusPath}/${m.id}`}>{m.name}</Link>
                            <span className={`db-note ${m.status === "Live" && !visible(m).length ? "db-warn" : ""}`}>{text(m)}</span>
                        </div>
                        <MenuStatusBadge menu={source[i]} />
                    </li>
                ))}
            </ul>
        </Box>
    );
}

function RunningSpecials({ specials, hidden, unseen, today, path, onRetry }: { specials: Part<Specials>; hidden: Set<string>; unseen: boolean; today: string; path: string; onRetry: () => void }) {
    const title = "Specials running now";
    if (specials === "loading") return <Box title={title}><Bones height={70} /></Box>;
    if (specials === "failed") return <Box title={title}><Failed title="Specials couldn't be loaded" onRetry={onRetry} /></Box>;
    const running = [
        ...specials.dish.map((s) => ({ ...s, name: s.itemName })),
        ...specials.category.map((s) => ({ ...s, name: `${s.categoryName}, ${s.discountPercent}% off` })),
    ].filter((s) => s.status === "ACTIVE" && !hidden.has(s.id));
    const any = specials.dish.length + specials.category.length > 0;
    return (
        <Box title={title} extra={<Link className="db-link" to={path}>{any ? "Manage specials" : "Add a special"}</Link>}>
            {unseen && running.length > 0 ? <p className="db-soft">Guests see no specials until they can see a menu.</p>
                : running.length === 0 ? <p className="db-soft">No special is running{hidden.size > 0 && " that guests can see"}.</p>
                : <ul className="db-rows">{running.slice(0, SHOWN).map((s) => <li key={s.id}><b>{s.name}</b><span>{specialTime(s, today)}</span></li>)}</ul>}
            {!unseen && running.length > SHOWN && <p className="db-soft">and {running.length - SHOWN} more</p>}
        </Box>
    );
}
