import { useState, type ReactNode } from "react";
import { CircleAlert, RotateCcw } from "lucide-react";
import SettingsWindow from "../account/SettingsWindow";
import { useFieldErrors } from "../../utils/fieldErrors";
import { scheduleErrors, type ScheduleDraft } from "../../utils/specialSchedule";
import Field from "./Field";
import ScheduleFields from "./ScheduleFields";
import type { Moment } from "./specialsData";
import "./specials.css";

// AGF-S2-61: what the dish and category special windows share: the note, the schedule, saving and messages. Each window adds
// its own first part, its checks and what it sends. The backend re-checks every rule.

/** What the choices (dishes or categories) are doing; they load when a window opens */
export type Choices = "ready" | "loading" | "failed";
export type WindowProps = { now: Moment; zone?: string | null; choices?: Choices; onRetry?: () => void; onClose: () => void };
export type CommonDraft = { note: string; noteAm: string; schedule: ScheduleDraft };

type Props<D extends CommonDraft> = WindowProps & {
    idPrefix: string;
    what: "dish" | "category";
    /** The special as it was; undefined for a new one */
    paused?: boolean;
    was: D;
    check: (draft: D) => Record<string, string>;
    /** Values by the backend's field names, for its messages */
    sent: (draft: D) => Record<string, unknown>;
    onSave: (draft: D) => Promise<void>;
    children: (draft: D, set: <K extends keyof D>(key: K, value: D[K]) => void, errorFor: (field: string, value: unknown) => string | undefined) => ReactNode;
};

export default function SpecialWindow<D extends CommonDraft>({ idPrefix, what, paused, was, check, sent, onSave, children, now, zone, choices = "ready", onRetry, onClose }: Props<D>) {
    const [draft, setDraft] = useState<D>(was);
    const [start] = useState(() => JSON.stringify(was));
    const [errors, setErrors] = useState<Record<string, string>>({});
    const [failure, setFailure] = useState("");
    const [saving, setSaving] = useState(false);
    const [attempt, setAttempt] = useState(0);
    const server = useFieldErrors();
    const editing = paused !== undefined;
    const set = <K extends keyof D>(key: K, value: D[K]) => setDraft((d) => ({ ...d, [key]: value }));
    const errorFor = (field: string, value: unknown) => errors[field] || server.errorFor(field, value);

    const save = async () => {
        const found = { ...check(draft), ...scheduleErrors(draft.schedule) };
        setErrors(found);
        setFailure("");
        if (Object.keys(found).length > 0) {
            setAttempt((n) => n + 1);
            return;
        }
        setSaving(true);
        try {
            await onSave(draft);
        } catch (err) {
            const { startsOn, endsOn, days, startTime, endTime } = draft.schedule;
            setFailure(server.apply(err, { ...sent(draft), note: draft.note.trim(), noteAm: draft.noteAm.trim(), startsOn, endsOn, daysOfWeek: days, startTime, endTime },
                "Something went wrong. Please try again.") ?? "");
            setSaving(false);
            setAttempt((n) => n + 1);
            return;
        }
        onClose();
    };

    return (
        <SettingsWindow title={`${editing ? "Edit" : "Add"} ${what} special`} action={editing ? "Save changes" : `Add ${what} special`} busy={saving ? "Saving…" : ""} wide
                        keep={JSON.stringify(draft) !== start} onSave={save} onClose={onClose} attempt={attempt}
                        error={failure && <><b className="sp-line">The special couldn't be saved</b>{failure} Your entries are still here.</>}>
            <div className="sp-form">
                {choices === "failed" && (
                    <div role="alert" className="sp-note sp-bad"><CircleAlert aria-hidden="true" /><div>The {what === "dish" ? "dishes" : "categories"} couldn't be loaded.</div>
                        <button type="button" className="sp-btn" onClick={onRetry}><RotateCcw aria-hidden="true" />Try again</button></div>
                )}
                {children(draft, set, errorFor)}
                <ScheduleFields idPrefix={idPrefix} draft={draft.schedule} onChange={(schedule) => set("schedule", schedule)} errorFor={errorFor} now={now} zone={zone} paused={paused} />
                <h3>Note for guests</h3>
                <div className="sp-two">
                    <Field id={`${idPrefix}-note`} label="Note" optional error={errorFor("note", draft.note.trim())}>
                        {(props) => <input {...props} maxLength={255} placeholder={what === "dish" ? "e.g. Happy hour" : "e.g. Sweet hour"} value={draft.note} onChange={(e) => set("note", e.target.value)} />}
                    </Field>
                    <Field id={`${idPrefix}-note-am`} label="Note in Amharic" optional error={errorFor("noteAm", draft.noteAm.trim())}>
                        {(props) => <input {...props} lang="am" maxLength={255} value={draft.noteAm} onChange={(e) => set("noteAm", e.target.value)} />}
                    </Field>
                </div>
            </div>
        </SettingsWindow>
    );
}
