import { useEffect, useState } from "react";
import { CircleAlert } from "lucide-react";
import SettingsWindow from "./SettingsWindow";
import WeekHoursFields from "./WeekHoursFields";
import { profileApi } from "../../api/profileApi";
import { useToast } from "../ui/ToastContext";
import { BusinessDTO } from "../../services/authService";
import { WEEK_DAYS, blankWeek, fromApiHours, hoursProblems, submittedHours, toApiHours, weekText } from "../../utils/businessHours";
import { isNotFound } from "../../utils/errorMessage";
import { useFieldErrors } from "../../utils/fieldErrors";

interface Props {
  open: boolean;
  onClose: () => void;
  business: BusinessDTO;
  onSaved: () => void;
}

export default function BusinessHoursModal({ open, ...props }: Props) {
  return open ? <BusinessHoursForm {...props} /> : null;
}

function BusinessHoursForm({ onClose, business, onSaved }: Omit<Props, "open">) {
  const toast = useToast();
  const [open247, setOpen247] = useState(business.open24_7 ?? false);
  const [week, setWeek] = useState(blankWeek);
  // AGF-S2-39: hours can be edited and saved only once the current ones are known; a failed load is never a closed week
  const [load, setLoad] = useState<"loading" | "ready" | "failed">("loading");
  const [reload, setReload] = useState(0);
  const [attempt, setAttempt] = useState(0); // refused for hours that can't be saved
  const [failures, setFailures] = useState(0); // refused by the server, or not reached
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const serverErrors = useFieldErrors();

  useEffect(() => {
    if (business.open24_7) {
      setLoad("ready"); // no daily times are stored for 24/7
      return;
    }

    let current = true; // a late answer must not replace a newer one
    setLoad("loading");
    profileApi
      .getBusinessHours(business.id)
      .then((res: any) => {
        if (!current) return;
        const saved = fromApiHours(res.data?.data ?? res.data);
        if (saved) setWeek(saved);
        setLoad(saved ? "ready" : "failed");
      })
      .catch((err: unknown) => {
        if (current) setLoad(isNotFound(err) ? "ready" : "failed"); // 404: none stored yet
      });
    return () => { current = false; };
  }, [business, reload]);

  const handleSave = async () => {
    if (load !== "ready") return;
    setError("");
    if (!open247 && Object.keys(hoursProblems(week)).length > 0) {
      setAttempt((n) => n + 1);
      return;
    }
    setSaving(true);
    try {
      await profileApi.updateBusinessHours(business.id, {
        open24_7: open247,
        businessHours: open247 ? [] : toApiHours(week),
      });
      toast("Business hours updated");
      onSaved();
      onClose();
    } catch (err) {
      setError(serverErrors.apply(err, submittedHours(week), "Failed to update hours") ?? "");
      setFailures((n) => n + 1);
    } finally {
      setSaving(false);
    }
  };

  return (
    <SettingsWindow
      title="Edit business hours"
      action="Save hours"
      busy={saving ? "Saving…" : ""}
      disabled={load !== "ready"}
      onSave={handleSave}
      onClose={onClose}
      error={error}
      attempt={failures}
      wide
    >
      {load === "loading" && (
        <div role="status" className="st-wait"><span className="mf-sr">Loading hours...</span>{WEEK_DAYS.map((d) => <i key={d.key} />)}</div>
      )}

      {load === "failed" && (
        <div role="alert" className="mf-failed">
          <CircleAlert aria-hidden="true" />
          <div>
            <p>We couldn't load your current hours. Try again.</p>
            <button type="button" className="mf-btn" onClick={() => setReload((n) => n + 1)}>Try again</button>
          </div>
        </div>
      )}

      {load === "ready" && (
        <>
          <label className="mf-pick">
            <input type="checkbox" autoFocus checked={open247} aria-labelledby="open-247" aria-describedby="open-247-help" onChange={(e) => setOpen247(e.target.checked)} />
            <span><b id="open-247">Open 24/7</b><small id="open-247-help">Always open, no daily times</small></span>
          </label>
          {!open247 && (
            <WeekHoursFields
              week={week}
              onChange={setWeek}
              attempt={attempt}
              serverError={(field) => serverErrors.errorFor(field, weekText(week))}
            />
          )}
        </>
      )}
    </SettingsWindow>
  );
}
