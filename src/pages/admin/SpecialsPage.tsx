import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { useParams } from "react-router-dom";
import { BadgePercent, CircleAlert, CircleCheck, Clock, Layers, Plus, RotateCcw, TriangleAlert, Utensils } from "lucide-react";
import categoryApi from "../../api/categoriesApi";
import categorySpecialsApi from "../../api/categorySpecialsApi";
import menuApi from "../../api/menuApi";
import specialsApi from "../../api/specialsApi";
import { useAuth } from "../../app/context/AuthContext";
import { checkMenu } from "../../components/dashboard/checkMenu";
import { many } from "../../components/dashboard/dashboardData";
import CategorySpecialDialog from "../../components/specials/CategorySpecialDialog";
import DeleteSpecial from "../../components/specials/DeleteSpecial";
import SpecialDialog from "../../components/specials/SpecialDialog";
import SpecialRow, { Sr, type RowMessage } from "../../components/specials/SpecialRow";
import type { Choices } from "../../components/specials/SpecialWindow";
import { afterDelete, guestView, isCategory, keyOf, localMoment, momentText, nameOf, nextRun, phase, problemOf, zoneName, type AnySpecial, type Checked, type Moment } from "../../components/specials/specialsData";
import { useNow } from "../../hooks/useNow";
import type { CategoryOption, CategorySpecial, CategorySpecialPayload, DishOption, Special, SpecialPayload, SpecialStatus } from "../../types/special";
import { errorMessage, isNotFound } from "../../utils/errorMessage";
import { menuStatus } from "../../utils/menuStatus";
import "../../components/specials/specials.css";

// AGF-S2-25, S2-36, S2-61 (Concept B): the owner's specials in one list by status: what runs, what comes next and what guests
// really see. The status is the server's; saving, refreshing and checking what guests see succeed or fail on their own.

type Lists = { dish: Special[]; category: CategorySpecial[] };
type OwnMenu = { id: string; name: string; currency?: string; active?: boolean; visibility?: string };
type Filter = "all" | "ACTIVE" | "SCHEDULED" | "PAUSED" | "ENDED" | "attention";
type Open = { kind: "dish"; special?: Special } | { kind: "category"; special?: CategorySpecial } | { kind: "delete"; special: AnySpecial };
type Message = RowMessage & { key: string; name: string };

const GROUPS: [SpecialStatus, string][] = [["ACTIVE", "Active now"], ["NOT_A_DISCOUNT", "Not a discount"], ["SCHEDULED", "Scheduled"], ["PAUSED", "Paused"], ["ENDED", "Ended"]];
const FILTERS: [Filter, string, string][] = [["all", "All", ""], ["ACTIVE", "Active now", "active specials"], ["SCHEDULED", "Scheduled", "scheduled specials"],
    ["PAUSED", "Paused", "paused specials"], ["ENDED", "Ended", "ended specials"], ["attention", "Needs attention", "specials that need attention"]];
const TICK = 20_000;

const listFrom = <T,>(res: { data?: unknown } | null | undefined) => (Array.isArray(res?.data) ? res.data : []) as T[];
/** The server's status no longer fits the restaurant's clock: a start or an end has passed */
const outdated = (s: AnySpecial, now: Moment) => (s.status === "NOT_A_DISCOUNT" ? phase(s, now) === "ENDED" : phase(s, now) !== s.status);
const startOf = (s: AnySpecial, now: Moment) => `${nextRun(s, now) ?? "never"} ${s.startTime ?? ""}`;

function Note({ title, action, onAction, bad, good, alert, children }: { title?: string; action?: string; onAction?: () => void; bad?: boolean; good?: boolean; alert?: boolean; children?: ReactNode }) {
    const Icon = bad ? CircleAlert : good ? CircleCheck : TriangleAlert;
    return (
        <div className={`sp-note${bad ? " sp-bad" : good ? " sp-good" : ""}`} role={alert ? "alert" : undefined}>
            <Icon aria-hidden="true" />
            <div>{title && <b>{title}</b>}{children}</div>
            {action && <button type="button" className="sp-btn" onClick={onAction}>{action !== "Show them" && <RotateCcw aria-hidden="true" />}{action}</button>}
        </div>
    );
}

export default function SpecialsPage() {
    const { tenantSlug = "" } = useParams<{ tenantSlug: string }>();
    const { business } = useAuth();
    const base = `/${tenantSlug}/admin`;
    const zone = business?.timeZone;
    const tick = useNow(TICK);
    const now = localMoment(tick, zone);

    const [lists, setLists] = useState<Lists | "loading" | "failed">("loading");
    const [loadError, setLoadError] = useState("");
    const [stale, setStale] = useState(""); // what the list may not show, because it couldn't be refreshed
    const [checked, setChecked] = useState<Checked>();
    const [checkTry, setCheckTry] = useState(0);
    const [filter, setFilter] = useState<Filter>("all");
    const [message, setMessage] = useState<Message | null>(null);
    const [open, setOpen] = useState<Open | null>(null);
    const [deleting, setDeleting] = useState<{ busy: boolean; error: string }>({ busy: false, error: "" });
    const [options, setOptions] = useState<{ state: Choices; dishes: DishOption[]; categories: CategoryOption[]; currency?: string }>({ state: "loading", dishes: [], categories: [] });

    // ---- the list ----
    const request = useRef(0); // only the newest answer counts, and none that was asked before a change
    const refresh = useCallback(async (done = "") => {
        const mine = ++request.current;
        try {
            const [dish, category] = await Promise.all([specialsApi.list(), categorySpecialsApi.list()]);
            if (mine !== request.current) return;
            setLists({ dish: listFrom(dish), category: listFrom(category) });
            setStale("");
        } catch (err) {
            if (mine !== request.current) return;
            setLoadError(errorMessage(err, "Please try again."));
            setLists((l) => (typeof l === "string" ? "failed" : l));
            setStale((was) => (done ? `${done}, but the list couldn't be refreshed` : was || "The list couldn't be refreshed"));
        }
    }, []);
    useEffect(() => {
        void refresh();
    }, [refresh]);

    const ready = typeof lists === "string" ? null : lists;
    const all: AnySpecial[] = ready ? [...ready.dish, ...ready.category] : [];

    // D2: ask again when a special starts or ends, at most three times for the same change in case the clocks differ
    const asked = useRef<{ change: string; times: number; tick?: Date }>({ change: "", times: 0 });
    const change = all.filter((s) => outdated(s, now)).map((s) => `${keyOf(s)} ${phase(s, now)}`).join();
    useEffect(() => {
        if (asked.current.change !== change) asked.current = { change, times: 0 };
        if (!change || asked.current.times >= 3 || asked.current.tick === tick) return;
        asked.current.times++;
        asked.current.tick = tick;
        void refresh();
    }, [change, tick, refresh]);

    useEffect(() => {
        const onReturn = () => {
            if (document.hidden) return;
            void refresh();
            setCheckTry((n) => n + 1);
        };
        document.addEventListener("visibilitychange", onReturn);
        return () => document.removeEventListener("visibilitychange", onReturn);
    }, [refresh]);

    // ---- what guests see (D6) ----
    const menuIds = [...new Set(all.map((s) => s.menuId))].sort().join();
    useEffect(() => {
        if (!menuIds) return;
        let alive = true;
        (async () => {
            const own = listFrom<OwnMenu>(await menuApi.listMenus());
            const result = await Promise.all(menuIds.split(",").map(async (id) => {
                const menu = own.find((m) => m.id === id), status = menu ? menuStatus(menu) : "Live";
                return { id, name: menu?.name ?? "", status, ...(!menu ? { dishes: null } : status === "Live" ? await checkMenu(id) : {}) };
            }));
            if (alive) setChecked(result);
        })().catch(() => alive && setChecked("failed"));
        return () => { alive = false; };
    }, [menuIds, checkTry]);

    // ---- focus: a row moves to another group, or leaves the list, together with the button that had the focus ----
    const heading = useRef<HTMLHeadingElement>(null);
    const page = useRef<HTMLDivElement>(null);
    const focusNext = useRef("");
    useLayoutEffect(() => {
        if (open || !focusNext.current) return;
        if (document.activeElement === document.body || !document.activeElement) {
            const buttons = Array.from(page.current?.querySelectorAll<HTMLElement>(`[data-special="${focusNext.current}"] .sp-c5 button`) ?? []);
            (buttons.reverse().find((b) => b.offsetParent) ?? heading.current)?.focus();
        }
        focusNext.current = "";
    }, [open, lists, message]);

    // ---- changes: each is finished once the server has answered; refreshing the list comes after it (D1) ----
    const put = (s: AnySpecial | undefined) => {
        request.current++; // an answer on its way is older than this change
        if (!s?.id) return;
        const into = <T extends { id: string }>(list: T[], item: T) => (list.some((x) => x.id === item.id) ? list.map((x) => (x.id === item.id ? item : x)) : [item, ...list]);
        setLists((l) => (typeof l === "string" ? l : isCategory(s) ? { ...l, category: into(l.category, s) } : { ...l, dish: into(l.dish, s) }));
    };
    const saved = (answer: { data?: unknown } | undefined, was: AnySpecial | undefined) => {
        const s = answer?.data as AnySpecial | undefined;
        put(s);
        if (!was) setFilter("all");
        if (s?.id) {
            focusNext.current = keyOf(s);
            setMessage({ key: keyOf(s), name: nameOf(s), text: was ? "Changes saved." : "Special added." });
        }
        void refresh(was ? "Special saved" : "Special added");
    };
    const saveDish = async (payload: SpecialPayload, was?: Special) => saved(await (was ? specialsApi.update(was.id, payload) : specialsApi.create(payload)), was);
    const saveCategory = async (payload: CategorySpecialPayload, was?: CategorySpecial) => saved(await (was ? categorySpecialsApi.update(was.id, payload) : categorySpecialsApi.create(payload)), was);

    const busy = useRef(new Set<string>());
    const setPaused = async (s: AnySpecial, paused: boolean) => {
        const key = keyOf(s), name = nameOf(s);
        if (busy.current.has(key)) return;
        busy.current.add(key);
        setMessage(null);
        try {
            const answer = await (isCategory(s) ? categorySpecialsApi : specialsApi).update(s.id, { paused });
            put((answer as { data?: AnySpecial } | undefined)?.data);
            setMessage({ key, name, text: paused ? (s.status === "ACTIVE" ? "Paused. Guests no longer see this special." : "Paused. It won't run until you resume it.") : "Resumed. It follows its schedule again." });
            void refresh(paused ? "Special paused" : "Special resumed");
        } catch (err) {
            const text = errorMessage(err, "Please try again.");
            setMessage({ key, name, text: `Couldn't ${paused ? "pause" : "resume"} this special. ${text}`, onRetry: () => void setPaused(s, paused) });
            if (isNotFound(err)) void refresh();
        } finally {
            focusNext.current = key;
            busy.current.delete(key);
        }
    };

    const confirmDelete = async (s: AnySpecial) => {
        setDeleting({ busy: true, error: "" });
        try {
            await (isCategory(s) ? categorySpecialsApi : specialsApi).remove(s.id);
        } catch (err) {
            setDeleting({ busy: false, error: errorMessage(err, "Please try again.") });
            if (isNotFound(err)) void refresh();
            return;
        }
        request.current++;
        focusNext.current = keyOf(s); // gone, so the heading gets the focus
        setLists((l) => (typeof l === "string" ? l : isCategory(s) ? { ...l, category: l.category.filter((x) => x.id !== s.id) } : { ...l, dish: l.dish.filter((x) => x.id !== s.id) }));
        setMessage({ key: keyOf(s), name: nameOf(s), text: "Special deleted." });
        setOpen(null);
        void refresh("Special deleted");
    };

    // ---- the dishes and categories to choose from load with the window (D3) ----
    const choice = useRef(0);
    const loadOptions = async () => {
        const mine = ++choice.current;
        setOptions((o) => ({ ...o, state: "loading" }));
        try {
            const menus = listFrom<OwnMenu>(await menuApi.listMenus());
            const each = <T,>(ask: (id: string) => Promise<unknown>) => Promise.all(menus.map(async (m) => listFrom<T>(await ask(m.id) as { data?: unknown }).map((x) => ({ ...x, menuId: m.id, menuName: m.name }))));
            const [items, categories] = await Promise.all([
                each<Omit<DishOption, "menuId" | "menuName">>((id) => menuApi.listItems(id)), each<{ id: string; name: string }>((id) => categoryApi.getCategories(id)),
            ]);
            if (mine !== choice.current) return;
            setOptions({
                state: "ready", currency: menus[0]?.currency, categories: categories.flat().map(({ id, name, menuId, menuName }) => ({ id, name, menuId, menuName })),
                dishes: items.flat().map(({ id, name, price, menuId, menuName, categoryId, status }) => ({ id, name, price: Number(price), menuId, menuName, categoryId, status })),
            });
        } catch {
            if (mine === choice.current) setOptions((o) => ({ ...o, state: "failed" }));
        }
    };
    const openWindow = (next: Open) => {
        setMessage(null);
        if (next.kind === "delete") setDeleting({ busy: false, error: "" });
        else void loadOptions();
        setOpen(next);
    };
    const edit = (s: AnySpecial) => openWindow(isCategory(s) ? { kind: "category", special: s } : { kind: "dish", special: s });
    const close = () => setOpen(null);

    // ---- what is shown ----
    const problems = new Map(all.map((s) => [keyOf(s), problemOf(s, checked, now)]));
    const broken = all.filter((s) => problems.get(keyOf(s)));
    const kept = (f: Filter) => (f === "all" ? all : f === "attention" ? broken : all.filter((s) => s.status === f));
    const shown = kept(filter);
    const unchecked = all.some((s) => guestView(s, checked) === "unchecked");
    const choose = (f: Filter) => {
        setMessage(null);
        setFilter(f);
    };
    const showBroken = () => {
        choose("attention");
        page.current?.querySelector<HTMLElement>("[data-filter=attention]")?.focus();
    };
    const again = (action: () => void) => () => {
        heading.current?.focus(); // the button disappears with its message
        action();
    };
    const elsewhere = message && !shown.some((s) => keyOf(s) === message.key) ? message : null; // its special isn't in view
    const currency = ready?.dish[0]?.currency ?? options.currency;
    const frame = { now, zone, choices: options.state, onRetry: () => void loadOptions(), onClose: close };

    return (
        <div className="sp-page" ref={page}>
            <div className="sp-head">
                <div>
                    <h2 ref={heading} tabIndex={-1}>Specials</h2>
                    <p>Lower prices for a dish or a whole category, for as long as you like.</p>
                </div>
                <div className="sp-adds">
                    <button type="button" className="sp-btn sp-new" onClick={() => openWindow({ kind: "dish" })}><Plus aria-hidden="true" />Add dish special</button>
                    <button type="button" className="sp-btn" onClick={() => openWindow({ kind: "category" })}><Plus aria-hidden="true" />Add category special</button>
                </div>
            </div>

            <p role="status" className="sp-sr">{lists === "loading" ? "Loading specials…" : message && !message.onRetry ? `${message.name}: ${message.text}` : filter === "all" ? "" : `${many(shown.length, "special")} shown`}</p>
            {ready && stale && <Note title={stale} action="Refresh" onAction={again(() => void refresh())} alert>What you see below may be out of date.{stale.startsWith("Special") && " You don't need to do it again."}</Note>}
            {elsewhere && <Note good={!elsewhere.onRetry} bad={!!elsewhere.onRetry} alert={!!elsewhere.onRetry} action={elsewhere.onRetry && "Try again"} onAction={elsewhere.onRetry}>{elsewhere.name}: {elsewhere.text}</Note>}

            {lists === "loading" ? (
                <div className="sp-box sp-wait" aria-hidden="true">{[1, 2, 3, 4, 5].map((n) => <div key={n}><i /><i /><i /><i /></div>)}</div>
            ) : lists === "failed" ? (
                <Note bad alert title="Your specials couldn't be loaded" action="Try again" onAction={again(() => { setLists("loading"); void refresh(); })}>{loadError} Running specials aren't affected.</Note>
            ) : all.length === 0 ? (
                <div className="sp-box sp-empty">
                    <span className="sp-big"><BadgePercent aria-hidden="true" /></span>
                    <h3>No specials yet</h3>
                    <p>Choose what to offer at a lower price. You decide the days and hours.</p>
                    <ul>
                        <li><button type="button" onClick={() => openWindow({ kind: "dish" })}><span className="sp-kind"><Utensils aria-hidden="true" /></span><span><b>Add dish special</b> One dish at a lower price</span></button></li>
                        <li><button type="button" onClick={() => openWindow({ kind: "category" })}><span className="sp-kind"><Layers aria-hidden="true" /></span><span><b>Add category special</b> A percentage off a whole category</span></button></li>
                    </ul>
                </div>
            ) : (
                <>
                    {unchecked && <Note title="What guests see couldn't be checked" action="Try again" onAction={again(() => { setChecked(undefined); setCheckTry((n) => n + 1); })}>The specials below are up to date, but a hidden dish or menu wouldn't show here.</Note>}
                    {broken.length > 0 && filter !== "attention" && <Note title={`${many(broken.length, "special")} ${broken.length === 1 ? "needs" : "need"} attention`} action="Show them" onAction={showBroken}>Guests don't get {broken.length === 1 ? "this lower price" : "these lower prices"}, although you may expect it.</Note>}
                    <div className="sp-tools">
                        <div className="sp-filters" role="group" aria-label="Show specials">
                            {FILTERS.map(([f, label]) => <button key={f} type="button" data-filter={f} aria-pressed={filter === f} onClick={() => choose(f)}>{label} <span>{kept(f).length}</span></button>)}
                        </div>
                        <p className="sp-clock"><Clock aria-hidden="true" /><span>All times are your restaurant's time ({zoneName(zone)}). Now: <b>{momentText(now)}</b></span></p>
                    </div>
                    {shown.length > 0 ? (
                        <div className="sp-box sp-list">
                            {GROUPS.map(([status, label]) => {
                                const group = shown.filter((s) => s.status === status);
                                if (status === "SCHEDULED") group.sort((a, b) => startOf(a, now).localeCompare(startOf(b, now)));
                                return group.length > 0 && (
                                    <section key={status} aria-label={label}>
                                        <h3>{label} <span className="sp-count">{group.length}<Sr>{group.length === 1 ? " special" : " specials"}</Sr></span></h3>
                                        <ul aria-label={`${label} specials`}>
                                            {group.map((s) => (
                                                <SpecialRow key={keyOf(s)} special={s} now={now} base={base} view={guestView(s, checked)} problem={problems.get(keyOf(s)) ?? null}
                                                            message={message?.key === keyOf(s) ? message : undefined} onEdit={() => edit(s)}
                                                            onToggle={() => void setPaused(s, !s.paused)} onDelete={() => openWindow({ kind: "delete", special: s })} />
                                            ))}
                                        </ul>
                                    </section>
                                );
                            })}
                        </div>
                    ) : (
                        <div className="sp-box sp-none"><p>No {FILTERS.find(([f]) => f === filter)?.[2]}.</p><button type="button" className="sp-btn" onClick={again(() => choose("all"))}>Show all specials</button></div>
                    )}
                </>
            )}

            {open?.kind === "dish" && <SpecialDialog {...frame} dishes={options.dishes} special={open.special} currency={currency} onSave={(p) => saveDish(p, open.special)} />}
            {open?.kind === "category" && (
                <CategorySpecialDialog {...frame} categories={options.categories} dishes={options.dishes} currency={currency} special={open.special} onSave={(p) => saveCategory(p, open.special)}
                                       ownSpecials={ready?.dish.filter((s) => s.status === "ACTIVE" || s.status === "SCHEDULED").map((s) => s.menuItemId)} />
            )}
            {open?.kind === "delete" && (
                <DeleteSpecial special={open.special} after={afterDelete(open.special, ready?.category ?? [], checked)} busy={deleting.busy} error={deleting.error} onClose={close} onConfirm={() => void confirmDelete(open.special)} />
            )}
        </div>
    );
}
