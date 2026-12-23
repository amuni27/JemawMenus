import { useEffect, useId, useRef, useState } from "react";
import { HOURS_FIELD, NO_OPEN_DAY, WEEK_DAYS, type DayHours, type WeekHours, closingHint, copyToOpenDays, endField, hoursProblems, startField } from "../../utils/businessHours";

type Props = {
    week: WeekHours;
    onChange: (week: WeekHours) => void;
    /** Raised by the form on every refused save: all problems are shown and the first one gets the focus. */
    attempt: number;
    /** A backend error for an API field, e.g. "businessHours[4].endTime" */
    serverError?: (field: string) => string | undefined;
};

/** AGF-S2-39: the seven days of business hours, shared by registration and account settings. */
export default function WeekHoursFields({ week, onChange, attempt, serverError }: Props) {
    const id = useId();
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
        <fieldset ref={root} className="min-w-0 space-y-3">
            <legend className="sr-only">Opening hours</legend>
            {weekError
                ? <p id={`${id}-week`} role="alert" className="text-sm text-red-600">{weekError}</p>
                : openDays === 0 && <p id={`${id}-week`} className="text-sm text-gray-500">{NO_OPEN_DAY}</p>}

            {WEEK_DAYS.map(({ key, name }, i) => {
                const { enabled, start, end } = week[key];
                const next = (i + 1) % WEEK_DAYS.length;
                const startError = errorFor(startField(i), left.has(startField(i)));
                const endError = errorFor(endField(i), left.has(endField(i)) || (!!end && (left.has(startField(i)) || left.has(startField(next)))));
                const hint = endError ? null : closingHint(week, key);
                const inputClass = "min-w-0 rounded-lg border border-gray-300 px-2 py-1 text-sm disabled:opacity-40 aria-[invalid=true]:border-red-600";

                return (
                    <div key={key}>
                        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                            <label className="flex w-32 items-center gap-2 text-sm font-medium text-gray-700">
                                <input
                                    type="checkbox"
                                    checked={enabled}
                                    aria-invalid={i === 0 && weekError ? true : undefined}
                                    aria-describedby={i === 0 && (weekError || openDays === 0) ? `${id}-week` : undefined}
                                    onChange={(e) => {
                                        if (e.target.checked && start) leave(startField(i)); // typed earlier: check it against the day before
                                        setDay(key, { enabled: e.target.checked });
                                    }}
                                    className="h-4 w-4 rounded border-gray-300 accent-brand"
                                />
                                {name}
                            </label>
                            <span className="flex items-center gap-2">
                                <input
                                    type="time"
                                    aria-label={`${name} opening time`}
                                    value={start}
                                    disabled={!enabled}
                                    aria-invalid={startError ? true : undefined}
                                    aria-describedby={startError ? `${id}-${key}-start` : undefined}
                                    onChange={(e) => setDay(key, { start: e.target.value })}
                                    onBlur={() => leave(startField(i))}
                                    className={inputClass}
                                />
                                <span className="text-xs text-gray-500">to</span>
                                <input
                                    type="time"
                                    aria-label={`${name} closing time`}
                                    value={end}
                                    disabled={!enabled}
                                    aria-invalid={endError ? true : undefined}
                                    aria-describedby={endError || hint ? `${id}-${key}-end` : undefined}
                                    onChange={(e) => setDay(key, { end: e.target.value })}
                                    onBlur={() => leave(endField(i))}
                                    className={inputClass}
                                />
                            </span>
                        </div>
                        {startError && <p id={`${id}-${key}-start`} className="mt-1 text-xs text-red-600">{startError}</p>}
                        {(endError || hint) && (
                            <p id={`${id}-${key}-end`} className={`mt-1 text-xs ${endError ? "text-red-600" : "text-gray-500"}`}>{endError ?? hint}</p>
                        )}
                        {enabled && start && end && start !== end && openDays > 1 && (
                            <button
                                type="button"
                                onClick={() => {
                                    onChange(copyToOpenDays(week, key));
                                    setCopied(`${name}'s hours copied to all open days.`);
                                }}
                                className="mt-1 text-xs font-medium text-brand-dark hover:underline"
                            >
                                Copy these hours to all open days<span className="sr-only"> ({name} {start}–{end})</span>
                            </button>
                        )}
                    </div>
                );
            })}
            <p role="status" className="text-xs text-gray-500">{copied}</p>
        </fieldset>
    );
}
