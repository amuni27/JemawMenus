import { useEffect, useId, useRef, useState } from "react";
import { HOURS_FIELD, NO_OPEN_DAY, WEEK_DAYS, type DayHours, type WeekHours, closingHint, copyToOpenDays, endField, hoursProblems, startField } from "../../utils/businessHours";

type Props = {
    week: WeekHours;
    onChange: (week: WeekHours) => void;
    /** Raised by the form on every refused save: all problems are shown and the first one gets the focus. */
    attempt: number;
    /** A backend error for an API field, e.g. "businessHours[4].endTime" */
    serverError?: (field: string) => string | undefined;
    /** Registration has its own look (AGF-S2-48, auth.css); the settings window has settings.css (AGF-S2-58). */
    registration?: boolean;
};

const ACCOUNT = {
    list: "st-week", error: "mf-error", hint: "mf-help", day: "st-day", line: "st-line", name: "st-check", box: "", times: "st-times", to: "",
    time: "", dayError: "mf-error", dayHint: "mf-help", copy: "st-link st-copy", copied: "mf-help", closed: "st-closed",
};
const REGISTRATION: Record<keyof typeof ACCOUNT, string> = {
    list: "au-week", error: "au-error", hint: "au-help", day: "au-day", line: "au-line", name: "au-check", box: "", times: "au-times", to: "",
    time: "au-time", dayError: "au-error", dayHint: "au-help", copy: "au-copy", copied: "au-help", closed: "au-closed",
};

/** AGF-S2-39: the seven days of business hours, shared by registration and account settings. */
export default function WeekHoursFields({ week, onChange, attempt, serverError, registration = false }: Props) {
    const id = useId();
    const look = registration ? REGISTRATION : ACCOUNT;
    const root = useRef<HTMLFieldSetElement>(null);
    const [left, setLeft] = useState<ReadonlySet<string>>(new Set()); // fields the owner has filled in or left
    const [copied, setCopied] = useState("");
    const problems = hoursProblems(week);

    const handled = useRef(attempt);
    useEffect(() => {
        if (attempt === handled.current) return;
        handled.current = attempt;
        root.current?.querySelector<HTMLElement>("[aria-invalid=true]")?.focus();
    }, [attempt]);

    const leave = (...fields: string[]) => setLeft((seen) => new Set([...seen, ...fields]));
    const setDay = (key: string, patch: Partial<DayHours>) => {
        setCopied("");
        onChange({ ...week, [key]: { ...week[key], ...patch } });
    };

    /** A problem shows once the owner has left the field, changed the day it conflicts with, or tried to save. */
    const errorFor = (field: string, visible: boolean) => serverError?.(field) ?? (attempt > 0 || visible ? problems[field] : undefined);
    const openDays = WEEK_DAYS.filter((d) => week[d.key].enabled).length;
    const weekError = serverError?.(HOURS_FIELD) ?? (attempt > 0 ? problems[HOURS_FIELD] : undefined);

    return (
        <fieldset ref={root} className={look.list}>
            <legend className="sr-only">Opening hours</legend>
            {weekError
                ? <p id={`${id}-week`} role="alert" className={look.error}>{weekError}</p>
                : openDays === 0 && <p id={`${id}-week`} className={look.hint}>{NO_OPEN_DAY}</p>}

            {WEEK_DAYS.map(({ key, name }, i) => {
                const { enabled, start, end } = week[key];
                const next = (i + 1) % WEEK_DAYS.length;
                const startError = errorFor(startField(i), left.has(startField(i)));
                const endError = errorFor(endField(i), left.has(endField(i)) || (!!end && (left.has(startField(i)) || left.has(startField(next)))));
                const hint = endError ? null : closingHint(week, key);

                return (
                    <div key={key} className={look.day}>
                        <div className={look.line}>
                            <label className={look.name}>
                                <input
                                    type="checkbox"
                                    checked={enabled}
                                    aria-invalid={i === 0 && weekError ? true : undefined}
                                    aria-describedby={i === 0 && (weekError || openDays === 0) ? `${id}-week` : undefined}
                                    onChange={(e) => {
                                        if (e.target.checked && start) leave(startField(i)); // typed earlier: check it against the day before
                                        setDay(key, { enabled: e.target.checked });
                                    }}
                                    className={look.box}
                                />
                                {name}
                            </label>
                            {!enabled && <span className={look.closed}>Closed</span>}
                            <span className={look.times} hidden={!enabled}>
                                <input
                                    type="time"
                                    aria-label={`${name} opening time`}
                                    value={start}
                                    disabled={!enabled}
                                    aria-invalid={startError ? true : undefined}
                                    aria-describedby={startError ? `${id}-${key}-start` : undefined}
                                    onChange={(e) => setDay(key, { start: e.target.value })}
                                    onBlur={() => leave(startField(i))}
                                    className={look.time}
                                />
                                <span className={look.to}>to</span>
                                <input
                                    type="time"
                                    aria-label={`${name} closing time`}
                                    value={end}
                                    disabled={!enabled}
                                    aria-invalid={endError ? true : undefined}
                                    aria-describedby={endError || hint ? `${id}-${key}-end` : undefined}
                                    onChange={(e) => setDay(key, { end: e.target.value })}
                                    onBlur={() => leave(endField(i))}
                                    className={look.time}
                                />
                            </span>
                        </div>
                        {startError && <p id={`${id}-${key}-start`} className={look.dayError}>{startError}</p>}
                        {(endError || hint) && (
                            <p id={`${id}-${key}-end`} className={endError ? look.dayError : look.dayHint}>{endError ?? hint}</p>
                        )}
                        {enabled && start && end && start !== end && openDays > 1 && (
                            <button
                                type="button"
                                onClick={() => {
                                    onChange(copyToOpenDays(week, key));
                                    setCopied(`${name}'s hours copied to all open days.`);
                                }}
                                className={look.copy}
                            >
                                Copy to all
                                <span className="sr-only"> open days ({name} {start}–{end})</span>
                            </button>
                        )}
                    </div>
                );
            })}
            <p role="status" className={look.copied}>{copied}</p>
        </fieldset>
    );
}
