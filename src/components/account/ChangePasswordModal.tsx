import { useState } from "react";
import SettingsWindow from "./SettingsWindow";
import { PasswordField } from "./SettingsFields";
import { PasswordRules } from "../auth/AuthFields";
import { profileApi } from "../../api/profileApi";
import { useToast } from "../ui/ToastContext";
import { useFieldErrors } from "../../utils/fieldErrors";
import { isStrongPassword, PASSWORD_POLICY_MESSAGE } from "../../utils/passwordPolicy";

interface Props {
  open: boolean;
  onClose: () => void;
}

const WRONG_CURRENT = "Current password is incorrect"; // the server names no field for it

export default function ChangePasswordModal({ open, onClose }: Props) {
  return open ? <ChangePasswordForm onClose={onClose} /> : null;
}

function ChangePasswordForm({ onClose }: Pick<Props, "onClose">) {
  const toast = useToast();
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [confirm, setConfirm] = useState("");
  const [problems, setProblems] = useState<{ current?: string; next?: string }>({}); // each goes away once its field changes
  const [attempt, setAttempt] = useState(0);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const serverErrors = useFieldErrors();
  const mismatch = next !== confirm;

  const handleSave = async () => {
    const found = {
      current: current ? undefined : "Current password is required",
      // Same complexity rules as registration (AGF-S1-17)
      next: isStrongPassword(next) ? undefined : PASSWORD_POLICY_MESSAGE,
    };
    setProblems(found);
    setError("");
    if (found.current || found.next || mismatch) { setAttempt((n) => n + 1); return; }

    setSaving(true);
    try {
      await profileApi.changePassword({ currentPassword: current, newPassword: next });
      toast("Password changed");
      onClose();
    } catch (err) {
      const message = serverErrors.apply(err, { currentPassword: current, newPassword: next }, "Failed to change password") ?? "";
      if (message === WRONG_CURRENT) setProblems({ current: message });
      else setError(message);
      setAttempt((n) => n + 1);
    } finally {
      setSaving(false);
    }
  };

  return (
    <SettingsWindow title="Change password" action="Change password" busy={saving ? "Saving…" : ""} onSave={handleSave} onClose={onClose} error={error} attempt={attempt}>
      <PasswordField
        label="Current password"
        autoFocus
        autoComplete="current-password"
        value={current}
        error={problems.current ?? serverErrors.errorFor("currentPassword", current)}
        onChange={(e) => { setCurrent(e.target.value); setProblems((known) => ({ ...known, current: undefined })); }}
      />
      <PasswordField
        label="New password"
        autoComplete="new-password"
        value={next}
        error={problems.next ?? serverErrors.errorFor("newPassword", next)}
        help={<PasswordRules password={next} />}
        onChange={(e) => { setNext(e.target.value); setProblems((known) => ({ ...known, next: undefined })); }}
      />
      <PasswordField
        label="Confirm new password"
        autoComplete="new-password"
        value={confirm}
        error={mismatch && (confirm || attempt > 0) ? "Passwords do not match" : undefined}
        onChange={(e) => setConfirm(e.target.value)}
      />
    </SettingsWindow>
  );
}
