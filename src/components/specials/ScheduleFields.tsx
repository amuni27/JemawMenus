import { CalendarDays, TriangleAlert } from "lucide-react";
import { WEEK_DAYS } from "../../types/special";
import { scheduleErrors, type ScheduleDraft } from "../../utils/specialSchedule";
import { neverReason, phase, repeatText, scheduleOf, shortDay, spanText, whenText, zoneName, type Moment } from "./specialsData";
import Field, { FieldError } from "./Field";

// AGF-S2-36: the schedule controls shared by the dish and category special windows. AGF-S2-61: in the approved design, with
// the entries repeated in words and a warning when the special could never run (D4). Saving stays possible.

type Props = {
    idPrefix: string;
    draft: ScheduleDraft;
    onChange: (next: ScheduleDraft) => void;
    errorFor: (field: string, value: unknown) => string | undefined;
    now: Moment;
    zone?: string | null;
    /** Undefined for a new special */
    paused?: boolean;
};

export default function ScheduleFields({ idPrefix, draft, onChange, errorFor, now, zone, paused }: Props) {
    const set = <K extends keyof ScheduleDraft>(key: K, value: ScheduleDraft[K]) => onChange({ ...draft, [key]: value });
    const toggleDay = (day: string) => set("days", draft.days.includes(day) ? draft.days.filter((d) => d !== day) : [...draft.days, day]);
    const input = (key: "startTime" | "endTime" | "startsOn" | "endsOn", id: string, label: string) => (
        <Field id={`${idPrefix}-${id}`} label={label} optional error={errorFor(key, draft[key])}>
            {(props) => <input {...props} type={key.endsWith("Time") ? "time" : "date"} value={draft[key]} onChange={(e) => set(key, e.target.value)} />}
        </Field>
    );
    const daysError = errorFor("daysOfWeek", draft.days);

    const plan = scheduleOf(draft), valid = Object.keys(scheduleErrors(draft)).length === 0;
    const never = valid ? neverReason(plan, now) : null;
    const state = phase(plan, now);
    const next = !paused && (state === "ACTIVE" ? !!(draft.endTime || draft.endsOn || draft.days.length) : state === "SCHEDULED") ? whenText(plan, state, now) : "";

    return (
        <>
            <h3>When</h3>
            <p className="mf-help sp-first">Your restaurant's time ({zoneName(zone)}). Leave everything empty to run it all day, every day.</p>
            <fieldset className="mf-field" aria-describedby={`${idPrefix}-days-help${daysError ? ` ${idPrefix}-days-error` : ""}`}>
                <legend>Days</legend>
                <div className="sp-days">
                    {WEEK_DAYS.map((day) => (
                        <label key={day}><input type="checkbox" checked={draft.days.includes(day)} onChange={() => toggleDay(day)} /><span>{shortDay(day)}</span></label>
                    ))}
                </div>
                <p id={`${idPrefix}-days-help`} className="mf-help">None selected means every day.</p>
                <FieldError id={`${idPrefix}-days-error`} message={daysError} />
            </fieldset>
            <div className="sp-four">
                {input("startTime", "from", "From")}
                {input("endTime", "until", "Until")}
                {input("startsOn", "starts", "First day")}
                {input("endsOn", "ends", "Last day")}
            </div>
            <p className="mf-help">The hours apply to each day and can't run past midnight.</p>
            <div role="status">
                {never ? (
                    <div className="sp-note"><TriangleAlert aria-hidden="true" /><div><b>{paused === undefined ? "This special would never run" : "This special has no run left"}</b>{never} Change the days or the dates.</div></div>
                ) : valid && (
                    <div className="sp-sum"><CalendarDays aria-hidden="true" /><p><b>{repeatText(plan)}</b><br />{spanText(plan, now)}{next && `. ${next}`}</p></div>
                )}
            </div>
        </>
    );
}
