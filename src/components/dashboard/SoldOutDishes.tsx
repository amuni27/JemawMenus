import { useEffect, useRef, useState, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { ChevronDown, CircleAlert, Info, PackageCheck, PackageX } from "lucide-react";
import { count, dishes, many, type Dish } from "./dashboardData";
import { changeStock, checkStock, type Change, type Known, type Target } from "./dishChange";
import { Sr } from "./parts";

// AGF-S2-59 (UNDO.md): the sold-out dishes guests see, one line until opened. Undo lives on its row: it has no time limit and is
// gone once the owner leaves or the menus load again. The list keeps its rows, so a dish stays in place after a change.

export type SoldOut = { dish: Dish; menuId: string; menuName: string };
const SHOWN = 5;

export default function SoldOutDishes({ rows, menusPath, onKnown }: { rows: SoldOut[]; menusPath: string; onKnown: (id: string, now: Known) => void }) {
    const [news, setNews] = useState("");
    const out = rows.filter((r) => r.dish.status === "OUT_OF_STOCK").map((r) => r.dish.name);
    const rest = rows.slice(SHOWN).filter((r) => r.dish.status === "OUT_OF_STOCK");
    const restMenus = [...new Map(rest.map((r) => [r.menuId, r.menuName]))];
    return (
        <li className="db-so">
            <details>
                <summary>
                    <PackageX aria-hidden="true" />
                    <span>
                        <b>{out.length ? `${dishes(out.length)} sold out` : "No dishes sold out"}</b>
                        <span className="db-names">{out.slice(0, 3).join(", ")}{out.length > 3 && ` and ${count(out.length - 3)} more`}</span>
                    </span>
                    <span className="db-go">Manage<ChevronDown aria-hidden="true" /></span>
                </summary>
                <ul className="db-outs">
                    {rows.slice(0, SHOWN).map((r) => <Row key={r.dish.id} row={r} menuPath={`${menusPath}/${r.menuId}`} onKnown={onKnown} say={setNews} />)}
                </ul>
                {rest.length > 0 && (
                    <p className="db-rest">
                        {many(rest.length, "more dish", "more dishes")} in {restMenus.map(([id, name], i) => (
                            <span key={id}>{i > 0 && ", "}<Link className="db-link" to={`${menusPath}/${id}?stock=sold-out`}>{name}<Sr>sold-out dishes</Sr></Link></span>
                        ))}
                    </p>
                )}
            </details>
            <p className="db-sr" role="status" data-testid="dish-news">{news}</p>
        </li>
    );
}

type RowState = { to: Target; busy?: boolean; result?: Change["result"] };

const HIDDEN = { AVAILABLE: "This dish was hidden after you opened the page. Nothing was changed.", OUT_OF_STOCK: "This dish was hidden in the meantime, so Undo changed nothing." };
const PROBLEM: Partial<Record<Change["result"], Record<Target, string>>> = {
    hidden: HIDDEN,
    gone: { AVAILABLE: "This dish no longer exists.", OUT_OF_STOCK: "This dish no longer exists." },
    failed: { AVAILABLE: "Couldn't be changed. Still sold out.", OUT_OF_STOCK: "Undo didn't work. Still in stock." },
    unread: { AVAILABLE: "Couldn't be checked, so nothing was changed.", OUT_OF_STOCK: "Couldn't be checked, so Undo changed nothing." },
    unsure: { AVAILABLE: "No answer. We don't know yet if it was saved.", OUT_OF_STOCK: "No answer. We don't know yet if Undo was saved." },
};

function Row({ row, menuPath, onKnown, say }: { row: SoldOut; menuPath: string; onKnown: (id: string, now: Known) => void; say: (text: string) => void }) {
    const { dish, menuName } = row;
    const [state, setState] = useState<RowState>({ to: "AVAILABLE" });
    const busy = useRef(false);
    const line = useRef<HTMLLIElement>(null);
    const follow = useRef(false); // the pressed button may give way to another control: the focus stays on the row
    useEffect(() => {
        if (!follow.current || state.busy) return;
        follow.current = false;
        line.current?.querySelector<HTMLElement>("button, a")?.focus();
    }, [state]);

    const run = async (to: Target, act: typeof changeStock) => {
        if (busy.current) return;
        busy.current = true;
        setState({ to, busy: true });
        say("");
        const { result, now } = await act(dish.id, to);
        busy.current = false;
        const inRow = line.current?.contains(document.activeElement);
        follow.current = Boolean(inRow);
        const back = to === "OUT_OF_STOCK" && (result === "done" || result === "already");
        setState(back ? { to: "AVAILABLE" } : { to, result });
        if (now) onKnown(dish.id, now);
        const problem = PROBLEM[result]?.[to];
        say(problem ? `${dish.name}: ${problem}` : `${dish.name} is ${back ? "sold out again" : "back in stock"}.`);
    };

    const { to, result } = state;
    const problem = result && PROBLEM[result]?.[to];
    const button = (label: ReactNode, about: string, target: Target, act: typeof changeStock) => (
        <button type="button" className="db-btn db-sm" aria-disabled={state.busy || undefined} onClick={() => run(target, act)}>{label}<Sr>{about}</Sr></button>
    );
    return (
        <li ref={line}>
            <div>
                <b>{dish.name}</b><span className="db-note">{menuName}</span>
                {problem && <span className="db-bad">{result === "hidden" || result === "gone" ? <Info aria-hidden="true" /> : <CircleAlert aria-hidden="true" />}{problem}</span>}
                {!state.busy && (result === "done" || result === "already") && <span className="db-ok"><PackageCheck aria-hidden="true" />{result === "done" ? "In stock for guests again" : "Already back in stock"}</span>}
            </div>
            {state.busy ? button("Saving…", dish.name, to, changeStock)
                : !result ? button("Back in stock", dish.name, "AVAILABLE", changeStock)
                : result === "done" ? button("Undo", `${dish.name} back in stock`, "OUT_OF_STOCK", changeStock)
                : result === "failed" || result === "unread" ? button("Try again", dish.name, to, changeStock)
                : result === "unsure" ? button("Check again", dish.name, to, checkStock)
                : <Link className="db-btn db-sm" to={menuPath}>Open menu<Sr>{menuName}</Sr></Link>}
        </li>
    );
}
