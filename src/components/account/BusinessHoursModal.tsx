import { useEffect, useState } from "react";
import Modal from "../ui/Modal";
import ModalHeader from "../ui/ModalHeader";
import Button from "../ui/Button";
import WeekHoursFields from "./WeekHoursFields";
import { profileApi } from "../../api/profileApi";
import { useToast } from "../ui/ToastContext";
import { BusinessDTO } from "../../services/authService";
import { blankWeek, fromApiHours, hoursProblems, submittedHours, toApiHours, weekText } from "../../utils/businessHours";
import { isNotFound } from "../../utils/errorMessage";
import { useFieldErrors } from "../../utils/fieldErrors";

interface Props {
  open: boolean;
  onClose: () => void;
  business: BusinessDTO;
  onSaved: () => void;
}

export default function BusinessHoursModal({ open, onClose, business, onSaved }: Props) {
  const toast = useToast();
  const [open247, setOpen247] = useState(business.open24_7 ?? false);
  const [week, setWeek] = useState(blankWeek);
  // AGF-S2-39: hours can be edited and saved only once the current ones are known; a failed load is never a closed week
  const [load, setLoad] = useState<"loading" | "ready" | "failed">("loading");
  const [reload, setReload] = useState(0);
  const [attempt, setAttempt] = useState(0);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const serverErrors = useFieldErrors();
  const { clear: clearServerErrors } = serverErrors;

  useEffect(() => {
    if (!open) return;
    setError("");
    clearServerErrors();
    setAttempt(0);
    setWeek(blankWeek());

    const is247 = business.open24_7 ?? false;
    setOpen247(is247);
    if (is247) {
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
  }, [open, business, reload, clearServerErrors]);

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
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal open={open} onClose={onClose} className="max-w-xl">
      <ModalHeader title="Edit Business Hours" onClose={onClose} />
      <div className="space-y-4">
        {error && (
          <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-600">{error}</p>
        )}

        {load === "loading" && <p className="text-sm text-gray-500">Loading hours...</p>}

        {load === "failed" && (
          <div className="space-y-3">
            <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-600">
              We couldn't load your current hours. Try again.
            </p>
            <Button variant="secondary" onClick={() => setReload((n) => n + 1)}>Try again</Button>
          </div>
        )}

        {load === "ready" && (
          <>
            {/* Open 24/7 toggle */}
            <label className="flex items-center gap-3 cursor-pointer">
              <input
                type="checkbox"
                checked={open247}
                onChange={(e) => setOpen247(e.target.checked)}
                className="h-4 w-4 rounded border-gray-300 accent-brand"
              />
              <span className="text-sm font-medium text-gray-700">Open 24 / 7</span>
            </label>

            {/* Per-day hours */}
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

        <div className="flex justify-end gap-3 pt-2">
          <Button variant="secondary" onClick={onClose} disabled={saving}>Cancel</Button>
          <Button onClick={handleSave} isLoading={saving} disabled={load !== "ready"}>Save Hours</Button>
        </div>
      </div>
    </Modal>
  );
}
