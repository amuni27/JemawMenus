import { useId, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { BookOpen, CircleAlert, CircleCheck, Clock, Ellipsis, Eye, EyeOff, History, Info, Layers, Pause, Pencil, Play, Trash2, TriangleAlert, Utensils, type LucideIcon } from "lucide-react";
import { useActionMenu } from "../../hooks/useActionMenu";
import type { SpecialStatus } from "../../types/special";
import { formatPrice } from "../../utils/currency";
import { many } from "../dashboard/dashboardData";
import { ALWAYS, isCategory, keyOf, nameOf, percentLess, repeatText, spanText, whenText, type AnySpecial, type GuestView, type Moment, type Problem } from "./specialsData";

// AGF-S2-61: one special in the list (styles: specials.css). The status (server) and what guests see are two separate facts.

export const Sr = ({ children }: { children: ReactNode }) => <span className="sp-sr">{children}</span>;
export const Kind = ({ special }: { special: AnySpecial }) => <span className="sp-kind">{isCategory(special) ? <Layers aria-hidden="true" /> : <Utensils aria-hidden="true" />}</span>;
export const Place = ({ special: s }: { special: AnySpecial }) => <>{isCategory(s) ? `Whole category · ${s.menuName}` : [s.categoryName, s.menuName].filter(Boolean).join(" · ")}</>;

const STATUS: Record<SpecialStatus, [string, LucideIcon]> = {
    ACTIVE: ["Active now", CircleCheck], SCHEDULED: ["Scheduled", Clock], PAUSED: ["Paused", Pause], ENDED: ["Ended", History], NOT_A_DISCOUNT: ["Not a discount", TriangleAlert],
};

function Status({ status }: { status: SpecialStatus }) {
    const [label, Icon] = STATUS[status] ?? [status, Info];
    return <span className={`sp-st sp-${status}`}><Icon aria-hidden="true" /><span>{label}</span></span>;
}

function Guests({ view }: { view: GuestView }) {
    if (view === "yes") return <span className="sp-seen sp-ok"><Eye aria-hidden="true" /><span>Guests see it</span></span>;
    if (view === "checking" || view === "unchecked") return <span className="sp-seen"><Info aria-hidden="true" /><span>{view === "checking" ? "Checking…" : "Not checked"}</span></span>;
    if (view === "off") return <span className="sp-seen"><EyeOff aria-hidden="true" /><span>Not shown to guests</span></span>;
    return <span className="sp-seen sp-no"><EyeOff aria-hidden="true" /><span>Guests can't see it</span></span>;
}

function Price({ special: s }: { special: AnySpecial }) {
    if (isCategory(s)) return <><b>{s.discountPercent}% off</b> <small>{many(s.eligibleDishes, "dish", "dishes")} with a price</small></>;
    const regular = formatPrice(s.regularPrice, s.currency), less = percentLess(s.regularPrice, s.specialPrice);
    return (
        <>
            <b><Sr>Special price </Sr>{formatPrice(s.specialPrice, s.currency)}</b>{" "}
            {s.specialPrice < s.regularPrice ? <><s><Sr>Regular price </Sr>{regular}</s>{less && <> <small>{less}</small></>}</> : <small>Regular price <span className="sp-one">{regular}</span></small>}
        </>
    );
}

export type RowMessage = { text: string; onRetry?: () => void };
type Props = {
    special: AnySpecial; now: Moment; view: GuestView; problem: Problem | null; base: string; message?: RowMessage;
    onEdit: () => void; onToggle: () => void; onDelete: () => void;
};

export default function SpecialRow({ special: s, now, view, problem, base, message, onEdit, onToggle, onDelete }: Props) {
    const id = useId();
    const { open, setOpen, box, button, list, choose } = useActionMenu("sp-up");
    const when = whenText(s, s.status, now), name = nameOf(s), menuPath = `${base}/menus/${s.menuId}`;
    const about = <Sr> {name}{isCategory(s) && " category"}, {s.menuName}</Sr>;
    const toggle = s.paused ? <><Play aria-hidden="true" />Resume</> : <><Pause aria-hidden="true" />Pause</>;
    const ended = s.status === "ENDED";

    return (
        <li className={`sp-row${problem ? " sp-warn" : ""}`} data-special={keyOf(s)}>
            <div className="sp-c1"><Kind special={s} /><div className="sp-nm"><h4>{name}</h4><p><Place special={s} /></p>{s.note && <p>“{s.note}”</p>}</div></div>
            <p className="sp-c2"><Price special={s} /></p>
            <p className="sp-c3"><b>{when}</b><span className={when === ALWAYS ? "sp-wide" : undefined}>{repeatText(s)}</span><span className={s.startsOn || s.endsOn ? undefined : "sp-wide"}>{spanText(s, now)}</span></p>
            <div className={`sp-c4${s.status === "ACTIVE" || s.status === "NOT_A_DISCOUNT" ? "" : " sp-wide"}`}><Status status={s.status} /><Guests view={view} /></div>
            <div className="sp-c5">
                <button type="button" className="sp-btn sp-wide" onClick={onEdit}><Pencil aria-hidden="true" />Edit{about}</button>
                {!ended && <button type="button" className="sp-btn sp-wide" onClick={onToggle}>{toggle}{about}</button>}
                <div className="sp-more" ref={box}>
                    <button type="button" ref={button} className="sp-btn sp-icon" aria-label={`Actions for ${name}${isCategory(s) ? " category" : ""}, ${s.menuName}`} aria-expanded={open}
                            aria-controls={open ? id : undefined} onClick={() => setOpen((v) => !v)}><Ellipsis aria-hidden="true" /></button>
                    {open && (
                        <div id={id} ref={list} className="sp-pop">
                            <button type="button" className="sp-act sp-narrow" onClick={choose(onEdit)}><Pencil aria-hidden="true" />Edit</button>
                            <button type="button" className={`sp-act${ended ? "" : " sp-narrow"}`} onClick={choose(onToggle)}>{toggle}</button>
                            <Link className="sp-act" to={menuPath}><BookOpen aria-hidden="true" />Open menu</Link>
                            <button type="button" className="sp-act sp-red" onClick={choose(onDelete)}><Trash2 aria-hidden="true" />Delete</button>
                        </div>
                    )}
                </div>
            </div>
            {problem && (
                <p className="sp-fix"><span>{problem.text}</span>{" "}
                    {problem.fix === "edit" ? <button type="button" className="sp-link" onClick={onEdit}>Edit special<Sr> {name}</Sr></button>
                        : <Link className="sp-link" to={problem.fix === "menu" ? menuPath : `${base}/menus`}>{problem.fix === "menu" ? "Open menu" : "Go to Menus"}<Sr> for {name}</Sr></Link>}
                </p>
            )}
            {message && (message.onRetry
                ? <p className="sp-msg sp-bad" role="alert"><CircleAlert aria-hidden="true" /><span>{message.text} <button type="button" className="sp-link" onClick={message.onRetry}>Try again</button></span></p>
                : <p className="sp-msg"><CircleCheck aria-hidden="true" /><span>{message.text}</span></p>)}
        </li>
    );
}
